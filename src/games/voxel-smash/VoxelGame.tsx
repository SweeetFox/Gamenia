import { Stack } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, ResultOverlay } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { useGameLoop } from '@/design/useGameLoop';
import { colors, darken, lighten, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import {
  basis,
  boundRadius,
  buildFaces,
  colorAt,
  coords,
  DEFAULT_CAMERA,
  isExposed,
  layerFaces,
  makeGrid,
  NORMALS,
  orbit,
  projectCell,
  removeCell,
  visibleCells,
  type Basis,
  type Grid,
} from './geometry';
import { solvableDeal } from './logic';
import { COLUMNS, DOCK_SIZE, MODELS, PALETTE, ROWS, type Model, type Pod } from './models';

const ID = 'voxel';
const FIRE_INTERVAL = 0.07;
const FLIGHT = 0.2;
const GAP = 8;
const SLATE = '#2F3340';
const ROTATE_SPEED = 0.011;

type DockPod = Pod & { cd: number; firedAt: number };
type Shot = { idx: number; color: string; t0: number; slot: number };
type Bit = { x: number; y: number; vx: number; vy: number; color: string; t0: number; s: number };

/* ------------------------------------------------------------------ */
/* 3D model layer                                                       */
/* ------------------------------------------------------------------ */

const fillCache = new Map<string, { fill: string; stroke: string }>();
/** Face colour for a base colour at a quantized light intensity (0.5 … 1). */
function shade(base: string, q: number) {
  const k = `${base}|${q}`;
  let v = fillCache.get(k);
  if (!v) {
    const t = q - 0.8;
    const fill = t >= 0 ? lighten(base, t * 1.3) : darken(base, -t * 1.15);
    v = { fill, stroke: darken(base, 0.42) };
    fillCache.set(k, v);
  }
  return v;
}

/** Light comes from the viewer's upper-left so the model always reads as a lit 3D object. */
function lightIntensities(b: Basis) {
  const L = [-0.35 * b.R[0] + 0.55 * b.U[0] + 0.76 * b.V[0], -0.35 * b.R[1] + 0.55 * b.U[1] + 0.76 * b.V[1], -0.35 * b.R[2] + 0.55 * b.U[2] + 0.76 * b.V[2]];
  const len = Math.hypot(L[0], L[1], L[2]);
  return NORMALS.map(({ n }) => {
    const d = Math.max(0, (n[0] * L[0] + n[1] * L[1] + n[2] * L[2]) / len);
    return Math.round((0.5 + 0.5 * d) * 25) / 25;
  });
}

/**
 * Exposed, camera-facing faces only, painted back → front. Faces are grouped into non-overlapping
 * layers and each layer is drawn as one <Path> per colour, so even big models stay at a few dozen
 * SVG nodes while orbiting.
 */
const ModelLayer = memo(function ModelLayer({
  grid,
  version,
  orient,
  camVersion,
  a,
  cx,
  cy,
  w,
  h,
}: {
  grid: Grid;
  version: number;
  orient: Basis;
  camVersion: number;
  a: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}) {
  void version; // grid is mutated in place; `version` tells memo when to redraw
  void camVersion; // `orient` is replaced on every drag move; the counter keeps memo honest
  const b = orient;
  const faces = buildFaces(grid, b);
  const layers = layerFaces(faces);
  const light = lightIntensities(b);
  const groups = new Map<string, { layer: number; fill: string; stroke: string; d: string[] }>();
  for (let i = 0; i < faces.length; i++) {
    const f = faces[i];
    const base = PALETTE[grid.colors[f.color]];
    const q = light[f.normal];
    const k = `${layers[i]}|${base}|${q}`;
    let gEntry = groups.get(k);
    if (!gEntry) {
      const s = shade(base, q);
      gEntry = { layer: layers[i], fill: s.fill, stroke: s.stroke, d: [] };
      groups.set(k, gEntry);
    }
    const p = f.pts;
    gEntry.d.push(
      `M${(cx + p[0] * a).toFixed(1)} ${(cy + p[1] * a).toFixed(1)}L${(cx + p[2] * a).toFixed(1)} ${(cy + p[3] * a).toFixed(1)}L${(cx + p[4] * a).toFixed(1)} ${(cy + p[5] * a).toFixed(1)}L${(cx + p[6] * a).toFixed(1)} ${(cy + p[7] * a).toFixed(1)}Z`,
    );
  }
  const ordered = [...groups.values()].sort((x, y) => x.layer - y.layer);
  const sw = Math.max(0.5, a * 0.055);
  const shadowW = a * Math.max(grid.w, grid.d) * 0.62;
  const nodes: ReactNode[] = ordered.map((gEntry, i) => (
    <Path key={i} d={gEntry.d.join('')} fill={gEntry.fill} stroke={gEntry.stroke} strokeWidth={sw} strokeLinejoin="round" />
  ));
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill} pointerEvents="none">
      <Ellipse cx={cx} cy={h - 18} rx={shadowW} ry={9} fill="rgba(0,0,0,0.3)" />
      {nodes}
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Pods, dock and grid                                                  */
/* ------------------------------------------------------------------ */

/** view = colour visible right now; live = on the model but out of view; risk = nothing to hit. */
type PodState = 'view' | 'live' | 'risk' | 'idle' | undefined;

/** Glossy dome-shaped cannon pod (60 × 60 viewBox) with an outlined ammo number. */
const PodBody = memo(function PodBody({ color, ammo, size, recoil, state }: { color: string; ammo: number; size: number; recoil?: boolean; state?: PodState }) {
  const base = PALETTE[color];
  const gid = `vxPod-${color}`;
  // Black pods get a lighter rim so they stay legible on the dark slate.
  const outline = color === 'black' ? '#6A7080' : darken(base, 0.55);
  const label = String(ammo);
  const fs = label.length > 2 ? 17 : 21;
  return (
    <Svg width={size} height={size} viewBox="0 0 60 60">
      <Defs>
        <LinearGradient id={gid} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={lighten(base, 0.3)} />
          <Stop offset="0.55" stopColor={base} />
          <Stop offset="1" stopColor={darken(base, 0.25)} />
        </LinearGradient>
      </Defs>
      {state === 'view' ? <Ellipse cx={30} cy={55.5} rx={29} ry={4.6} fill="#4BE08A" /> : null}
      {state === 'live' ? <Ellipse cx={30} cy={56.5} rx={26} ry={3.4} fill="#4BE08A" opacity={0.45} /> : null}
      {state === 'risk' ? <Ellipse cx={30} cy={56.5} rx={27} ry={3.6} fill="#FF5A5A" opacity={0.7} /> : null}
      <Rect x={23} y={recoil ? 6 : 2} width={14} height={11} rx={3.5} fill={darken(base, 0.35)} stroke={outline} strokeWidth={1} />
      <Rect x={25.5} y={recoil ? 7 : 3} width={4} height={8} rx={2} fill={lighten(base, 0.2)} opacity={0.5} />
      <Path d="M6 50 Q6 12 30 10 Q54 12 54 50 Q54 56 48 56 H12 Q6 56 6 50 Z" fill={`url(#${gid})`} stroke={state === 'view' ? '#4BE08A' : outline} strokeWidth={state === 'view' ? 2.6 : 1.4} />
      <Path d="M8 47 H52 Q52 54 47 54.5 H13 Q8 54 8 47 Z" fill={darken(base, 0.18)} opacity={0.75} />
      <Ellipse cx={20} cy={22} rx={8} ry={4.6} fill="#FFFFFF" opacity={0.5} transform="rotate(-25 20 22)" />
      <SvgText x={30} y={42} fontSize={fs} fontWeight="900" fontFamily="Arial" textAnchor="middle" fill={outline} stroke={outline} strokeWidth={5} strokeLinejoin="round">
        {label}
      </SvgText>
      <SvgText x={30} y={42} fontSize={fs} fontWeight="900" fontFamily="Arial" textAnchor="middle" fill="#FFFFFF">
        {label}
      </SvgText>
    </Svg>
  );
});

/** Original stage ornament: a cluster of faceted crystals for the top corners. */
const CornerCrystals = memo(function CornerCrystals({ flip }: { flip?: boolean }) {
  const shard = (x: number, h: number, w: number, tilt: number, c: string) => (
    <G transform={`rotate(${tilt} ${x} 60)`}>
      <Polygon points={`${x},${60 - h} ${x + w},${60 - h + w} ${x + w},60 ${x - w},60 ${x - w},${60 - h + w}`} fill={c} stroke={darken(c, 0.45)} strokeWidth={1} />
      <Polygon points={`${x},${60 - h} ${x + w},${60 - h + w} ${x + w},60 ${x},60`} fill={darken(c, 0.2)} />
      <Path d={`M${x - w * 0.5} ${60 - h + w * 1.4} V${56}`} stroke={lighten(c, 0.5)} strokeWidth={1.2} strokeLinecap="round" opacity={0.8} />
    </G>
  );
  return (
    <Svg width={70} height={64} viewBox="0 0 70 64" style={flip ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Path d="M0 64 Q4 46 18 44 Q30 40 40 50 Q52 52 60 64 Z" fill="#454A5A" stroke="#23262F" strokeWidth={1} />
      <Path d="M6 58 Q14 50 24 50" stroke="#5A6074" strokeWidth={2} fill="none" strokeLinecap="round" />
      {shard(20, 40, 6, -18, '#4FD1C5')}
      {shard(32, 52, 7, 4, '#9F7AEA')}
      {shard(44, 32, 5, 22, '#63B3ED')}
      <Circle cx={12} cy={36} r={1.6} fill="#E9F8FF" opacity={0.8} />
      <Circle cx={52} cy={22} r={1.2} fill="#E9F8FF" opacity={0.7} />
    </Svg>
  );
});

/** Dark slate stage behind the model (memoized on size). */
const StageBackdrop = memo(function StageBackdrop({ w, h }: { w: number; h: number }) {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width={w} height={h}>
        <Defs>
          <RadialGradient id="vxStage" cx="0.5" cy="0.45" r="0.65">
            <Stop offset="0" stopColor="#5A6074" />
            <Stop offset="1" stopColor={SLATE} />
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={w} height={h} fill="url(#vxStage)" />
      </Svg>
      <View style={{ position: 'absolute', left: 0, top: 0 }}>
        <CornerCrystals />
      </View>
      <View style={{ position: 'absolute', right: 0, top: 0 }}>
        <CornerCrystals flip />
      </View>
    </View>
  );
});

function DockedPod({ pod, size, recoil, state }: { pod: Pod; size: number; recoil: boolean; state: PodState }) {
  const pop = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 12 }).start();
  }, [pop]);
  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      <PodBody color={pod.color} ammo={pod.ammo} size={size} recoil={recoil} state={state} />
    </Animated.View>
  );
}

/** Recessed dark star socket for an empty dock slot. */
const Star = memo(function Star({ size }: { size: number }) {
  const pts = Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 ? 0.45 : 1;
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    return `${(50 + Math.cos(ang) * 44 * r).toFixed(1)},${(53 + Math.sin(ang) * 44 * r).toFixed(1)}`;
  }).join(' ');
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Polygon points={pts} fill="#16181E" stroke="#454B5C" strokeWidth={5} strokeLinejoin="round" />
    </Svg>
  );
});

/**
 * Front-row pods show their state at a glance: bright green = that colour is in view right now;
 * soft green = it's on the model, rotate to find it; red = nothing of that colour can be hit.
 */
const PodGrid = memo(function PodGrid({
  cols,
  version,
  size,
  inView,
  onModel,
  onTap,
}: {
  cols: Pod[][];
  version: number;
  size: number;
  inView: string;
  onModel: string;
  onTap: (c: number) => void;
}) {
  void version;
  const viewSet = new Set(inView.split(','));
  const modelSet = new Set(onModel.split(','));
  return (
    <View style={styles.grid}>
      {cols.map((col, ci) => (
        <View key={ci} style={{ width: size, gap: 4 }}>
          {Array.from({ length: ROWS }, (_, ri) => {
            const pod = col[ri];
            if (!pod) return <View key={`e${ri}`} style={[styles.emptyCell, { width: size, height: size }]} />;
            const front = ri === 0;
            const state: PodState = front ? (viewSet.has(pod.color) ? 'view' : modelSet.has(pod.color) ? 'live' : 'risk') : undefined;
            return (
              <Pressable
                key={pod.id}
                disabled={!front}
                onPress={() => onTap(ci)}
                accessibilityRole="button"
                accessibilityLabel={`${pod.color} pod with ${pod.ammo} shots${front ? (state === 'view' ? ', target in view' : state === 'live' ? ', rotate to find its colour' : ', nothing to hit') : ' (blocked)'}`}
                style={{ opacity: front ? 1 : 0.5, transform: [{ scale: front ? 1 : 0.9 }, { translateY: state === 'view' ? -3 : 0 }] }}
              >
                <PodBody color={pod.color} ammo={pod.ammo} size={size} state={state} />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
});

/* ------------------------------------------------------------------ */
/* Board: owns the simulation + rAF loop                                */
/* ------------------------------------------------------------------ */

type World = ReturnType<typeof createWorld>;

function createWorld(model: Model, level: number, attempt: number) {
  return {
    grid: makeGrid(model.w, model.depth, model.h, model.voxels),
    cols: solvableDeal(model, level, attempt),
    dock: Array<DockPod | null>(DOCK_SIZE).fill(null),
    shots: [] as Shot[],
    bits: [] as Bit[],
    targeted: new Set<number>(),
    /** Free trackball orientation (no pitch clamps — the model can tumble all the way round). */
    cam: basis(DEFAULT_CAMERA) as Basis,
    camVersion: 0,
    lastDrag: { dx: 0, dy: 0 },
    dragged: false,
    t: 0,
    version: 0,
    gridVersion: 0,
    /** Cached camera visibility (recomputed when the model or camera changes). */
    vis: new Set<number>(),
    visKey: '',
    /** Colours with at least one surface cube (recomputed per model change). */
    onModel: '',
    onModelVersion: -1,
    ended: false,
  };
}

function refreshCaches(s: World) {
  const key = `${s.version}|${s.camVersion}`;
  if (s.visKey !== key) {
    s.vis = visibleCells(s.grid, s.cam);
    s.visKey = key;
  }
  if (s.onModelVersion !== s.version) {
    const g = s.grid;
    const set = new Set<string>();
    for (let idx = 0; idx < g.cells.length; idx++) {
      if (!g.cells[idx]) continue;
      const c = g.colors[g.cells[idx] - 1];
      if (set.has(c)) continue;
      const [x, y, z] = coords(g, idx);
      if (isExposed(g, x, y, z)) set.add(c);
    }
    s.onModel = [...set].sort().join(',');
    s.onModelVersion = s.version;
  }
}

function Board({
  level,
  attempt,
  paused,
  onEnd,
}: {
  level: number;
  attempt: number;
  paused: boolean;
  onEnd: (won: boolean, cubes: number) => void;
}) {
  const model = MODELS[level];
  const [size, setSize] = useState({ w: 0, h: 0 });
  const shake = useRef(new Animated.Value(0)).current;
  // Mutable game world (rAF-driven), created once per Board mount.
  const world = useRef<World | null>(null);
  if (!world.current) world.current = createWorld(model, level, attempt);
  const s = world.current;

  // Layout
  const W = size.w;
  const cell = Math.min(60, (W - 24 - GAP * (COLUMNS - 1)) / COLUMNS);
  const gridH = ROWS * cell + (ROWS - 1) * 6 + 16;
  const slot = Math.min(60, (W - 24 - GAP * (DOCK_SIZE - 1)) / DOCK_SIZE);
  const dockH = slot + 18;
  const modelH = Math.max(140, size.h - gridH - dockH - 8);
  const dockX0 = (W - (DOCK_SIZE * slot + (DOCK_SIZE - 1) * GAP)) / 2;
  const slotCenter = (i: number) => ({ x: dockX0 + i * (slot + GAP) + slot / 2, y: modelH + 9 + slot * 0.2 });

  // Zoom so the model never clips while orbiting.
  const R = boundRadius(s.grid);
  // The bounding sphere is conservative (box corners rarely all line up), so zoom in a touch.
  const a = W ? (Math.min(W * 0.96, modelH - 20) / (2 * R)) * 1.12 : 1;
  const mcx = W / 2;
  const mcy = (modelH - 10) / 2;
  const toScreen = (b: Basis, idx: number) => {
    const [x, y, z] = coords(s.grid, idx);
    const p = projectCell(s.grid, b, x, y, z);
    return { x: mcx + p.sx * a, y: mcy + p.sy * a, depth: p.depth };
  };

  useGameLoop((dt) => {
    const s = world.current!;
    s.t += dt;
    const b = s.cam;
    let landed = 0;
    s.shots = s.shots.filter((sh) => {
      if (s.t - sh.t0 < FLIGHT) return true;
      if (s.grid.cells[sh.idx]) {
        const at = toScreen(b, sh.idx);
        removeCell(s.grid, sh.idx);
        landed++;
        if (s.bits.length < 120)
          for (let i = 0; i < 3; i++)
            s.bits.push({ x: at.x, y: at.y, vx: (Math.random() - 0.5) * 170, vy: -60 - Math.random() * 130, color: PALETTE[sh.color], t0: s.t, s: a * (0.35 + Math.random() * 0.3) });
      }
      s.targeted.delete(sh.idx);
      return false;
    });
    if (landed) {
      s.version++;
      haptics.soft();
      playSound('pop', { volume: 0.3, throttleMs: 60 });
    }
    s.bits = s.bits.filter((bit) => s.t - bit.t0 < 0.55);
    for (const bit of s.bits) {
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      bit.vy += 520 * dt;
    }

    refreshCaches(s);

    // Docked pods fire only at cubes of their colour that the camera can see (closest first).
    s.dock.forEach((p, i) => {
      if (!p) return;
      p.cd -= dt;
      if (p.ammo <= 0 || p.cd > 0) return;
      const from = slotCenter(i);
      let best = -1;
      let bestScore = Infinity;
      for (const idx of s.vis) {
        if (s.targeted.has(idx) || colorAt(s.grid, idx) !== p.color) continue;
        const c = toScreen(b, idx);
        const score = -c.depth * 1000 + Math.abs(c.x - from.x) + (from.y - c.y) * 0.3;
        if (score < bestScore) {
          bestScore = score;
          best = idx;
        }
      }
      if (best < 0) return;
      s.targeted.add(best);
      p.ammo--;
      p.cd = FIRE_INTERVAL;
      p.firedAt = s.t;
      s.shots.push({ idx: best, color: p.color, t0: s.t, slot: i });
      playSound('shoot', { volume: 0.12, throttleMs: 70 });
    });
    s.dock = s.dock.map((p) => {
      if (p && p.ammo <= 0) {
        haptics.light();
        return null;
      }
      return p;
    });

    if (s.ended) return;
    if (s.grid.count === 0 && s.shots.length === 0) {
      s.ended = true;
      setTimeout(() => onEnd(true, model.voxels.length), 350);
    } else if (s.shots.length === 0 && s.dock.every((p) => p !== null)) {
      // Jam: all 5 slots full and none of the docked colours is left anywhere on the model's surface.
      const onModel = new Set(s.onModel.split(','));
      if (s.dock.every((p) => !onModel.has(p!.color))) {
        s.ended = true;
        haptics.error();
        setTimeout(() => onEnd(false, model.voxels.length - s.grid.count), 500);
      }
    }
  }, size.w > 0 && !paused);

  // Drag anywhere on the model stage to orbit the camera.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          const w = world.current!;
          w.lastDrag = { dx: 0, dy: 0 };
        },
        onPanResponderMove: (_, g) => {
          const w = world.current!;
          // Incremental trackball: rotate by the delta since the previous move event.
          const ddx = g.dx - w.lastDrag.dx;
          const ddy = g.dy - w.lastDrag.dy;
          w.lastDrag = { dx: g.dx, dy: g.dy };
          if (!ddx && !ddy) return;
          w.cam = orbit(w.cam, ddx * ROTATE_SPEED, ddy * ROTATE_SPEED);
          w.camVersion++;
          if (!w.dragged && Math.hypot(g.dx, g.dy) > 8) w.dragged = true;
        },
      }),
    [],
  );

  // Stable identity so the memoized grid only redraws when `gridVersion` changes.
  const deploy = useCallback(
    (ci: number) => {
      const s = world.current!;
      if (s.ended) return;
      const pod = s.cols[ci][0];
      if (!pod) return;
      const free = s.dock.findIndex((p) => p === null);
      if (free < 0) {
        haptics.warning();
        playSound('error');
        Animated.sequence([6, -6, 4, -4, 0].map((v) => Animated.timing(shake, { toValue: v, duration: 45, useNativeDriver: true }))).start();
        return;
      }
      s.cols[ci] = s.cols[ci].slice(1);
      s.dock[free] = { ...pod, cd: 0.18, firedAt: -1 };
      s.gridVersion++;
      haptics.medium();
      playSound('select');
    },
    [shake],
  );

  refreshCaches(s);
  const b = s.cam;
  const inViewSet = new Set<string>();
  for (const idx of s.vis) {
    const c = colorAt(s.grid, idx);
    if (c) inViewSet.add(c);
  }
  const inView = [...inViewSet].sort().join(',');
  const onModelSet = new Set(s.onModel.split(','));
  const pct = 1 - s.grid.count / model.voxels.length;
  const waiting = s.dock.some((p) => p && !inViewSet.has(p.color) && onModelSet.has(p.color));

  return (
    <View style={{ flex: 1 }}>
      <StageHud
        stage={level + 1}
        progress={pct}
        right={
          <View style={styles.cubesPill}>
            <Text style={styles.cubesText}>{s.grid.count}</Text>
            <Text style={styles.cubesLabel}>cubes</Text>
          </View>
        }
      />
      <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {W ? (
          <>
            <View style={{ height: modelH }} {...pan.panHandlers}>
              <StageBackdrop w={W} h={modelH} />
              <ModelLayer grid={s.grid} version={s.version} orient={s.cam} camVersion={s.camVersion} a={a} cx={mcx} cy={mcy} w={W} h={modelH} />
              {!s.dragged ? (
                <View pointerEvents="none" style={styles.hintPill}>
                  <Text style={styles.hintText}>↻ Drag to rotate</Text>
                </View>
              ) : waiting ? (
                <View pointerEvents="none" style={[styles.hintPill, { backgroundColor: 'rgba(75,224,138,0.9)' }]}>
                  <Text style={[styles.hintText, { color: '#0B3D24' }]}>↻ Rotate to bring docked colours into view</Text>
                </View>
              ) : null}
            </View>

            {/* 5-slot recessed dock tray */}
            <Animated.View style={[styles.dock, { height: dockH, transform: [{ translateX: shake }] }]}>
              {s.dock.map((p, i) => {
                const state: PodState = p ? (inViewSet.has(p.color) ? undefined : onModelSet.has(p.color) ? 'live' : 'risk') : undefined;
                return (
                  <View key={i} style={[styles.slot, { width: slot, height: slot }, state === 'live' && styles.slotWait, state === 'risk' && styles.slotIdle]}>
                    {p ? <DockedPod key={p.id} pod={p} size={slot - 6} recoil={s.t - p.firedAt < 0.05} state={state} /> : <Star size={slot * 0.62} />}
                  </View>
                );
              })}
            </Animated.View>

            {/* 5 × 3 pod grid: only the front row (top) can be tapped */}
            <PodGrid cols={s.cols} version={s.gridVersion} size={cell} inView={inView} onModel={s.onModel} onTap={deploy} />

            {/* Shots & debris */}
            <Svg pointerEvents="none" width={W} height={size.h} style={StyleSheet.absoluteFill}>
              {s.shots.map((sh, i) => {
                const k = Math.min(1, (s.t - sh.t0) / FLIGHT);
                const from = slotCenter(sh.slot);
                const to = toScreen(b, sh.idx);
                const x = from.x + (to.x - from.x) * k;
                const y = from.y + (to.y - from.y) * k;
                const px = from.x + (to.x - from.x) * Math.max(0, k - 0.25);
                const py = from.y + (to.y - from.y) * Math.max(0, k - 0.25);
                const c = PALETTE[sh.color];
                return (
                  <G key={i}>
                    <Line x1={px} y1={py} x2={x} y2={y} stroke={c} strokeWidth={3} strokeLinecap="round" opacity={0.55} />
                    <Rect x={x - 4} y={y - 4} width={8} height={8} rx={2} fill={c} stroke={darken(c, 0.35)} strokeWidth={1.2} />
                  </G>
                );
              })}
              {s.bits.map((bit, i) => {
                const k = (s.t - bit.t0) / 0.55;
                return <Rect key={`b${i}`} x={bit.x - bit.s / 2} y={bit.y - bit.s / 2} width={bit.s} height={bit.s} fill={bit.color} stroke={darken(bit.color, 0.3)} strokeWidth={0.6} opacity={1 - k} />;
              })}
            </Svg>
          </>
        ) : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function VoxelGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  useThemeMode(); // scene art is fixed; overlays/modals read theme tokens at render
  const [level, setLevel] = useState(() => Math.min(initialLevel ?? progress.level, MODELS.length - 1));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<null | { won: boolean; cubes: number }>(null);
  const [paused, setPaused] = useState(false);
  const fails = useRef(0);
  const model = MODELS[level];

  const restart = (countFail = true) => {
    if (countFail && !result?.won) fails.current += 1;
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const goLevel = (lv: number) => {
    fails.current = 0;
    setLevel(lv);
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const onEnd = (won: boolean, cubes: number) => {
    setResult({ won, cubes });
    if (won) {
      playSound('win');
      recordWin(ID, { unlockLevel: level + 1, score: level + 1 });
      recordLevelStars(ID, level, 3 - Math.min(2, fails.current));
    } else playSound('lose');
  };

  return (
    <GameScreen
      bg="#23262F"
      header={
        <GameHeader
          dark
          title="Voxel Smash"
          subtitle={`${model.emoji} ${model.name}`}
          right={<IconPill dark glyph="↻" label="Restart stage" onPress={() => restart()} />}
          help={HELP.voxel}
          onHelpToggle={setPaused}
        />
      }
    >
      {/* Horizontal drags rotate the model, so disable the edge-swipe back gesture. */}
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Board key={`${level}:${attempt}`} level={level} attempt={attempt} paused={paused} onEnd={onEnd} />

      <ResultOverlay
        visible={result !== null}
        kind={result?.won ? 'win' : 'lose'}
        title={result?.won ? 'Smashed it!' : 'Dock jammed!'}
        message={
          result?.won
            ? `${model.name} is rubble.`
            : 'All 5 dock slots hold colours that are no longer on the model. Only dock pods whose colour is still showing.'
        }
        stats={[
          { label: 'Cubes', value: result?.cubes ?? 0 },
          { label: 'Stage', value: `${level + 1}/${MODELS.length}` },
        ]}
        primary={
          result?.won && level < MODELS.length - 1
            ? { label: 'Next model', onPress: () => goLevel(level + 1) }
            : { label: result?.won ? 'Play again' : 'Retry', onPress: () => restart(), color: colors.purple }
        }
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  cubesPill: { flexDirection: 'row', alignItems: 'baseline', gap: 4, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill },
  cubesText: { color: '#FFFFFF', fontWeight: '900', fontSize: 15 },
  cubesLabel: { color: 'rgba(255,255,255,0.65)', fontWeight: '800', fontSize: 11 },
  hintPill: {
    position: 'absolute',
    bottom: 6,
    alignSelf: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radius.pill,
  },
  hintText: { color: '#FFFFFF', fontWeight: '800', fontSize: 12 },
  dock: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: GAP,
    marginHorizontal: 10,
    borderRadius: radius.lg,
    backgroundColor: '#1B1D24',
    borderWidth: 3,
    borderColor: '#111217',
    borderBottomColor: '#4A4F5E',
  },
  slot: {
    borderRadius: 12,
    backgroundColor: '#262A34',
    borderWidth: 2,
    borderColor: '#14161C',
    borderBottomColor: '#3E4352',
    alignItems: 'center',
    justifyContent: 'center',
  },
  slotWait: { borderColor: '#4BE08A', borderBottomColor: '#4BE08A', borderStyle: 'dashed' },
  slotIdle: { borderColor: '#FF5A5A', borderBottomColor: '#FF5A5A' },
  grid: { flexDirection: 'row', justifyContent: 'center', gap: GAP, paddingTop: 10, paddingBottom: 6 },
  emptyCell: { borderRadius: radius.md, borderWidth: 2, borderColor: '#3A3E4B', borderStyle: 'dashed' },
});
