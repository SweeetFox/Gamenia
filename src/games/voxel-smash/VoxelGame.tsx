import { Stack } from 'expo-router';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, ResultOverlay } from '@/design/components';
import { haptics } from '@/design/haptics';
import { rng } from '@/design/random';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { useGameLoop } from '@/design/useGameLoop';
import { colors, darken, lighten, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { basis, boundRadius, cellScreen, DEFAULT_CAMERA, Mesher, NORMALS, orbitInPlace, removeVoxel, Visibility, type Basis, type Surface } from './geometry';
import { solvableDeal, surfaceFor } from './logic';
import { COLUMNS, DOCK_SIZE, MODELS, PALETTE, ROWS, type Model, type Pod } from './models';

const ID = 'voxel';
const FLIGHT = 0.16;
const GAP = 8;
const SLATE = '#2F3340';
const ROTATE_SPEED = 0.011;
/** Fire cadence scales with model size so a 1,000+ cube level still plays in ~1–2 minutes. */
const BASE_RATE = 14;
const REF_CUBES = 350;
const MAX_SHOTS_PER_FRAME = 3;
const SHOT_CAP = 160;
const BIT_CAP = 60;
const BIT_LIFE = 0.5;
/** Throttles: aim-visibility refresh, model redraw for removals only, HUD/dock labels. */
const VIS_INTERVAL = 0.08;
const REDRAW_INTERVAL = 1 / 30;
const HUD_INTERVAL = 0.08;

type DockPod = Pod & { ci: number; cd: number; firedAt: number };
type Shot = { idx: number; ci: number; t0: number; slot: number };
type Bit = { x: number; y: number; vx: number; vy: number; ci: number; t0: number };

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
    v = { fill, stroke: darken(fill, 0.14) };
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
 * Exposed, camera-facing faces only, painted back → front as a few dozen merged <Path>s (one per
 * layer × colour × face direction; see geometry.Mesher). Redraws only when `drawVersion` changes.
 */
const ModelLayer = memo(function ModelLayer({
  mesher,
  cam,
  drawVersion,
  a,
  cx,
  cy,
  w,
  h,
}: {
  mesher: Mesher;
  cam: Basis;
  drawVersion: number;
  a: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}) {
  void drawVersion; // the surface + camera are mutated in place; the counter tells memo when to redraw
  const n = mesher.build(cam, a, cx, cy);
  const light = lightIntensities(cam);
  const names = mesher.S.g.colors;
  const sw = Math.max(0.4, a * 0.05);
  const nodes: ReactNode[] = [];
  for (let i = 0; i < n; i++) {
    const gr = mesher.groups[i];
    const s = shade(PALETTE[names[gr.color]], light[gr.dir]);
    nodes.push(<Path key={i} d={gr.d} fill={s.fill} stroke={s.stroke} strokeWidth={sw} strokeLinejoin="round" />);
  }
  const g = mesher.S.g;
  const shadowW = a * Math.max(g.w, g.d) * 0.6;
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
  const fs = label.length > 3 ? 13 : label.length > 2 ? 17 : 21;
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

type DockView = { pod: Pod; state: PodState; recoil: boolean } | null;

/** 5-slot dock; re-renders only when its coarse signature (pods, shown ammo, states) changes. */
const Dock = memo(function Dock({ slots, sig, slot }: { slots: DockView[]; sig: string; slot: number }) {
  void sig;
  return (
    <>
      {slots.map((d, i) => (
        <View key={i} style={[styles.slot, { width: slot, height: slot }, d?.state === 'live' && styles.slotWait, d?.state === 'risk' && styles.slotIdle]}>
          {d ? <DockedPod key={d.pod.id} pod={d.pod} size={slot - 6} recoil={d.recoil} state={d.state} /> : <Star size={slot * 0.62} />}
        </View>
      ))}
    </>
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

const Hud = memo(function Hud({ stage, progress, count }: { stage: number; progress: number; count: number }) {
  return (
    <StageHud
      stage={stage}
      progress={progress}
      right={
        <View style={styles.cubesPill}>
          <Text style={styles.cubesText}>{count}</Text>
          <Text style={styles.cubesLabel}>cubes</Text>
        </View>
      }
    />
  );
});

const Hint = memo(function Hint({ mode }: { mode: 'drag' | 'wait' | null }) {
  if (mode === 'drag')
    return (
      <View pointerEvents="none" style={styles.hintPill}>
        <Text style={styles.hintText}>↻ Drag to rotate</Text>
      </View>
    );
  if (mode === 'wait')
    return (
      <View pointerEvents="none" style={[styles.hintPill, { backgroundColor: 'rgba(75,224,138,0.9)' }]}>
        <Text style={[styles.hintText, { color: '#0B3D24' }]}>↻ Rotate to bring docked colours into view</Text>
      </View>
    );
  return null;
});

/* ------------------------------------------------------------------ */
/* Board: owns the simulation + rAF loop                                */
/* ------------------------------------------------------------------ */

type World = ReturnType<typeof createWorld>;

function createWorld(model: Model, level: number, attempt: number) {
  const S: Surface = surfaceFor(model);
  const total = model.voxels.length;
  return {
    S,
    mesher: new Mesher(S),
    vis: new Visibility(S),
    /** Cubes with a shot already in flight. */
    taken: new Uint8Array(S.g.cells.length),
    cols: solvableDeal(model, level, attempt),
    dock: Array<DockPod | null>(DOCK_SIZE).fill(null),
    /** Pooled shots / debris (swap-remove, never reallocated). */
    shots: Array.from({ length: SHOT_CAP }, (): Shot => ({ idx: 0, ci: 0, t0: 0, slot: 0 })),
    shotN: 0,
    bits: Array.from({ length: BIT_CAP }, (): Bit => ({ x: 0, y: 0, vx: 0, vy: 0, ci: 0, t0: 0 })),
    bitN: 0,
    /** Seeded so debris is deterministic (and render-pure). */
    rand: rng(level * 7919 + attempt * 31 + 7),
    rate: Math.min(75, Math.max(BASE_RATE, (BASE_RATE * total) / REF_CUBES)),
    /** Free trackball orientation (no pitch clamps — the model can tumble all the way round). */
    cam: basis(DEFAULT_CAMERA) as Basis,
    camVersion: 0,
    lastDrag: { dx: 0, dy: 0 },
    dragged: false,
    t: 0,
    /** Model redraw bookkeeping. */
    drawVersion: 0,
    drawnCam: 0,
    drawnTopo: 0,
    drawAt: 0,
    /** Aim visibility bookkeeping. */
    visCam: -1,
    visTopo: -1,
    visAt: -1,
    inView: '',
    onModel: '',
    onModelTopo: -1,
    /** Coarse HUD state (refreshed at ~12 Hz or on dock events). */
    hudAt: -1,
    hudCount: total,
    dockSig: '',
    dockView: Array<DockView>(DOCK_SIZE).fill(null),
    gridVersion: 0,
    ended: false,
  };
}

function colorList(S: Surface, has: (c: number) => boolean) {
  const out: string[] = [];
  S.g.colors.forEach((name, c) => {
    if (has(c)) out.push(name);
  });
  return out.sort().join(',');
}

/** Refresh aim visibility (throttled) and the colour summaries the pods display. */
function refreshCaches(s: World, force = false) {
  const S = s.S;
  if ((s.visCam !== s.camVersion || s.visTopo !== S.version) && (force || s.t - s.visAt >= VIS_INTERVAL || s.visAt < 0)) {
    s.vis.compute(S, s.cam);
    s.visCam = s.camVersion;
    s.visTopo = S.version;
    s.visAt = s.t;
    s.inView = colorList(S, (c) => s.vis.has(S, c, s.taken) || anyInFlight(s, c));
  }
  if (s.onModelTopo !== S.version) {
    s.onModel = colorList(S, (c) => S.n[c] > 0);
    s.onModelTopo = S.version;
  }
}

/** A colour whose last visible cubes are all targeted still counts as "in view" until they land. */
function anyInFlight(s: World, c: number) {
  for (let i = 0; i < s.shotN; i++) if (s.shots[i].ci === c) return true;
  return false;
}

function refreshHud(s: World) {
  const viewSet = new Set(s.inView.split(','));
  const modelSet = new Set(s.onModel.split(','));
  let sig = '';
  for (let i = 0; i < DOCK_SIZE; i++) {
    const p = s.dock[i];
    if (!p) {
      s.dockView[i] = null;
      sig += '-|';
      continue;
    }
    const state: PodState = viewSet.has(p.color) ? undefined : modelSet.has(p.color) ? 'live' : 'risk';
    const recoil = s.t - p.firedAt < 0.06;
    s.dockView[i] = { pod: { id: p.id, color: p.color, ammo: p.ammo }, state, recoil };
    sig += `${p.id}:${p.ammo}:${state ?? ''}:${recoil ? 1 : 0}|`;
  }
  s.dockSig = sig;
  s.hudCount = s.S.g.count;
  s.hudAt = s.t;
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
  if (!world.current) {
    world.current = createWorld(model, level, attempt);
    refreshCaches(world.current, true);
    refreshHud(world.current);
  }
  const s = world.current;
  const scratch = useRef({ x: 0, y: 0, depth: 0 }).current;

  // Layout
  const W = size.w;
  const cell = Math.min(60, (W - 24 - GAP * (COLUMNS - 1)) / COLUMNS);
  const gridH = ROWS * cell + (ROWS - 1) * 6 + 16;
  const slot = Math.min(60, (W - 24 - GAP * (DOCK_SIZE - 1)) / DOCK_SIZE);
  const dockH = slot + 18;
  const modelH = Math.max(140, size.h - gridH - dockH - 8);
  const dockX0 = (W - (DOCK_SIZE * slot + (DOCK_SIZE - 1) * GAP)) / 2;
  const slotX = (i: number) => dockX0 + i * (slot + GAP) + slot / 2;
  const slotY = modelH + 9 + slot * 0.2;

  // Zoom so the model never clips while orbiting (the bounding sphere is conservative: zoom in a touch).
  const R = boundRadius(s.S.g);
  const a = W ? (Math.min(W * 0.96, modelH - 20) / (2 * R)) * 1.12 : 1;
  const mcx = W / 2;
  const mcy = (modelH - 10) / 2;

  useGameLoop((dt) => {
    const s = world.current!;
    const S = s.S;
    s.t += dt;
    const b = s.cam;

    // Land shots (swap-remove from the pool) and spawn pooled debris.
    let landed = 0;
    for (let i = 0; i < s.shotN; ) {
      const sh = s.shots[i];
      if (s.t - sh.t0 < FLIGHT) {
        i++;
        continue;
      }
      s.taken[sh.idx] = 0;
      if (removeVoxel(S, sh.idx)) {
        landed++;
        if (s.bitN < BIT_CAP && (landed <= 2 || s.rand() < 0.35)) {
          cellScreen(S, b, sh.idx, scratch);
          const bit = s.bits[s.bitN++];
          bit.x = mcx + scratch.x * a;
          bit.y = mcy + scratch.y * a;
          bit.vx = (s.rand() - 0.5) * 170;
          bit.vy = -60 - s.rand() * 130;
          bit.ci = sh.ci;
          bit.t0 = s.t;
        }
      }
      const last = s.shots[--s.shotN];
      s.shots[s.shotN] = sh;
      s.shots[i] = last;
    }
    if (landed) {
      haptics.soft();
      playSound('pop', { volume: 0.3, throttleMs: 60 });
    }
    for (let i = 0; i < s.bitN; ) {
      const bit = s.bits[i];
      if (s.t - bit.t0 >= BIT_LIFE) {
        const last = s.bits[--s.bitN];
        s.bits[s.bitN] = bit;
        s.bits[i] = last;
        continue;
      }
      bit.x += bit.vx * dt;
      bit.y += bit.vy * dt;
      bit.vy += 520 * dt;
      i++;
    }

    refreshCaches(s);

    // Docked pods fire at visible cubes of their colour (nearest first), several per frame on big models.
    let dockChanged = false;
    let fired = false;
    for (let i = 0; i < DOCK_SIZE; i++) {
      const p = s.dock[i];
      if (!p) continue;
      p.cd -= dt;
      let n = 0;
      while (p.cd <= 0 && p.ammo > 0 && n < MAX_SHOTS_PER_FRAME && s.shotN < SHOT_CAP) {
        const idx = s.vis.next(S, p.ci, s.taken);
        if (idx < 0) {
          p.cd = 0;
          break;
        }
        s.taken[idx] = 1;
        const sh = s.shots[s.shotN++];
        sh.idx = idx;
        sh.ci = p.ci;
        sh.t0 = s.t;
        sh.slot = i;
        p.ammo--;
        p.cd += 1 / s.rate;
        p.firedAt = s.t;
        n++;
        fired = true;
      }
      if (p.ammo <= 0) {
        s.dock[i] = null;
        dockChanged = true;
        haptics.light();
      }
    }
    if (fired) playSound('shoot', { volume: 0.12, throttleMs: 70 });

    // Redraw the model at most once per frame for camera moves, ~30 Hz for removals alone.
    if (s.camVersion !== s.drawnCam || (S.version !== s.drawnTopo && s.t - s.drawAt >= REDRAW_INTERVAL)) {
      s.drawVersion++;
      s.drawnCam = s.camVersion;
      s.drawnTopo = S.version;
      s.drawAt = s.t;
    }
    if (dockChanged || s.t - s.hudAt >= HUD_INTERVAL) refreshHud(s);

    if (s.ended) return;
    if (S.g.count === 0 && s.shotN === 0) {
      s.ended = true;
      setTimeout(() => onEnd(true, model.voxels.length), 350);
    } else if (s.shotN === 0 && s.dock.every((p) => p !== null)) {
      // Jam: all 5 slots full and none of the docked colours is left anywhere on the model's surface.
      if (s.dock.every((p) => S.n[p!.ci] === 0)) {
        s.ended = true;
        haptics.error();
        setTimeout(() => onEnd(false, model.voxels.length - S.g.count), 500);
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
          w.lastDrag.dx = 0;
          w.lastDrag.dy = 0;
        },
        onPanResponderMove: (_, g) => {
          const w = world.current!;
          // Incremental trackball: rotate by the delta since the previous move event.
          const ddx = g.dx - w.lastDrag.dx;
          const ddy = g.dy - w.lastDrag.dy;
          w.lastDrag.dx = g.dx;
          w.lastDrag.dy = g.dy;
          if (!ddx && !ddy) return;
          orbitInPlace(w.cam, ddx * ROTATE_SPEED, ddy * ROTATE_SPEED);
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
      s.dock[free] = { ...pod, ci: s.S.g.colors.indexOf(pod.color), cd: 0.18, firedAt: -1 };
      s.gridVersion++;
      refreshHud(s);
      haptics.medium();
      playSound('select');
    },
    [shake],
  );

  // Hint: first teach dragging, then nudge when a docked colour exists but is out of view.
  const viewSet = s.inView;
  const waiting = s.dock.some((p) => p && !viewSet.split(',').includes(p.color) && s.S.n[p.ci] > 0);
  const hint = !s.dragged ? 'drag' : waiting ? 'wait' : null;
  const pct = Math.round((1 - s.hudCount / model.voxels.length) * 100) / 100;

  // Shots & debris: one trail path + one head path per colour, one debris path per colour.
  const fx: ReactNode[] = [];
  if (W) {
    const names = s.S.g.colors;
    const trails: string[] = names.map(() => '');
    const heads: string[] = names.map(() => '');
    for (let i = 0; i < s.shotN; i++) {
      const sh = s.shots[i];
      const k = Math.min(1, (s.t - sh.t0) / FLIGHT);
      cellScreen(s.S, s.cam, sh.idx, scratch);
      const fx0 = slotX(sh.slot);
      const tx = mcx + scratch.x * a;
      const ty = mcy + scratch.y * a;
      const x = fx0 + (tx - fx0) * k;
      const y = slotY + (ty - slotY) * k;
      const k0 = Math.max(0, k - 0.25);
      const px = fx0 + (tx - fx0) * k0;
      const py = slotY + (ty - slotY) * k0;
      trails[sh.ci] += `M${px.toFixed(1)} ${py.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`;
      heads[sh.ci] += `M${(x - 3.5).toFixed(1)} ${(y - 3.5).toFixed(1)}h7v7h-7Z`;
    }
    const debris: string[] = names.map(() => '');
    for (let i = 0; i < s.bitN; i++) {
      const bit = s.bits[i];
      const sz = a * 0.6 * (1 - (s.t - bit.t0) / BIT_LIFE) + 1;
      debris[bit.ci] += `M${(bit.x - sz / 2).toFixed(1)} ${(bit.y - sz / 2).toFixed(1)}h${sz.toFixed(1)}v${sz.toFixed(1)}h${(-sz).toFixed(1)}Z`;
    }
    names.forEach((name, c) => {
      const col = PALETTE[name];
      if (trails[c]) fx.push(<Path key={`t${c}`} d={trails[c]} stroke={col} strokeWidth={3} strokeLinecap="round" opacity={0.55} fill="none" />);
      if (debris[c]) fx.push(<Path key={`b${c}`} d={debris[c]} fill={col} stroke={darken(col, 0.3)} strokeWidth={0.6} />);
      if (heads[c]) fx.push(<Path key={`h${c}`} d={heads[c]} fill={col} stroke={darken(col, 0.35)} strokeWidth={1.2} />);
    });
  }

  return (
    <View style={{ flex: 1 }}>
      <Hud stage={level + 1} progress={pct} count={s.hudCount} />
      <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
        {W ? (
          <>
            <View style={{ height: modelH }} {...pan.panHandlers}>
              <StageBackdrop w={W} h={modelH} />
              <ModelLayer mesher={s.mesher} cam={s.cam} drawVersion={s.drawVersion} a={a} cx={mcx} cy={mcy} w={W} h={modelH} />
              <Hint mode={hint} />
            </View>

            {/* 5-slot recessed dock tray */}
            <Animated.View style={[styles.dock, { height: dockH, transform: [{ translateX: shake }] }]}>
              <Dock slots={s.dockView} sig={s.dockSig} slot={slot} />
            </Animated.View>

            {/* 5 × 3 pod grid: only the front row (top) can be tapped */}
            <PodGrid cols={s.cols} version={s.gridVersion} size={cell} inView={s.inView} onModel={s.onModel} onTap={deploy} />

            {/* Shots & debris */}
            <Svg pointerEvents="none" width={W} height={size.h} style={StyleSheet.absoluteFill}>
              {fx}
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
