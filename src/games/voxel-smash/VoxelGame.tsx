import { memo, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, LevelDots, ResultOverlay } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { useGameLoop } from '@/design/useGameLoop';
import { colors, darken, lighten, radius } from '@/design/theme';
import { recordWin, useProgress } from '@/storage/store';
import { reachableOfColor, solvableDeal } from './logic';
import { COLUMNS, DOCK_SIZE, key, MODELS, PALETTE, ROWS, type Model, type Pod, type Voxel } from './models';

const ID = 'voxel';
const FIRE_INTERVAL = 0.07;
const FLIGHT = 0.2;
/** Oblique projection: each layer of depth shifts the cube up and to the right. */
const DX = 0.45;
const DY = 0.32;
const GAP = 8;

const SHADES = Object.fromEntries(
  Object.entries(PALETTE).map(([k, c]) => [
    k,
    { front: c, top: lighten(c, 0.24), right: darken(c, 0.26), edge: darken(c, 0.28), hi: lighten(c, 0.45), lo: darken(c, 0.16) },
  ]),
);
const SLATE = '#2F3340';

type Geom = { a: number; ox: number; oy: number };
type DockPod = Pod & { cd: number; firedAt: number };
type Shot = { k: string; color: string; t0: number; fx: number; fy: number; tx: number; ty: number };
type Bit = { x: number; y: number; vx: number; vy: number; color: string; t0: number; s: number };

/* ------------------------------------------------------------------ */
/* Voxel model (memoized pieces: only cubes whose neighbours changed redraw) */
/* ------------------------------------------------------------------ */

const P = (g: Geom, X: number, Y: number, Z: number) => `${(g.ox + X * g.a + Y * g.a * DX).toFixed(1)},${(g.oy - Z * g.a - Y * g.a * DY).toFixed(1)}`;

const VoxelFront = memo(function VoxelFront({ x, y, z, c, a, ox, oy }: { x: number; y: number; z: number; c: string; a: number; ox: number; oy: number }) {
  const s = SHADES[c];
  const x0 = ox + x * a + y * a * DX;
  const y0 = oy - (z + 1) * a - y * a * DY;
  const b = Math.max(1, a * 0.14);
  // Bevelled face: lit top/left edge, shaded bottom/right edge, crisp outline.
  return (
    <G>
      <Rect x={x0} y={y0} width={a} height={a} fill={s.front} stroke={s.edge} strokeWidth={0.6} />
      <Path d={`M${(x0 + b * 0.6).toFixed(1)} ${(y0 + a - b * 0.6).toFixed(1)}V${(y0 + b * 0.6).toFixed(1)}H${(x0 + a - b * 0.6).toFixed(1)}`} stroke={s.hi} strokeWidth={b * 0.8} fill="none" opacity={0.75} />
      <Path d={`M${(x0 + a - b * 0.6).toFixed(1)} ${(y0 + b * 1.2).toFixed(1)}V${(y0 + a - b * 0.6).toFixed(1)}H${(x0 + b * 1.2).toFixed(1)}`} stroke={s.lo} strokeWidth={b * 0.8} fill="none" />
    </G>
  );
});

const VoxelSides = memo(function VoxelSides({
  x,
  y,
  z,
  c,
  top,
  right,
  a,
  ox,
  oy,
}: {
  x: number;
  y: number;
  z: number;
  c: string;
  top: boolean;
  right: boolean;
  a: number;
  ox: number;
  oy: number;
}) {
  const s = SHADES[c];
  const g = { a, ox, oy };
  return (
    <G>
      {top ? (
        <Polygon points={`${P(g, x, y, z + 1)} ${P(g, x + 1, y, z + 1)} ${P(g, x + 1, y + 1, z + 1)} ${P(g, x, y + 1, z + 1)}`} fill={s.top} stroke={s.edge} strokeWidth={0.5} />
      ) : null}
      {right ? (
        <Polygon points={`${P(g, x + 1, y, z)} ${P(g, x + 1, y, z + 1)} ${P(g, x + 1, y + 1, z + 1)} ${P(g, x + 1, y + 1, z)}`} fill={s.right} stroke={s.edge} strokeWidth={0.5} />
      ) : null}
    </G>
  );
});

const ModelLayer = memo(function ModelLayer({
  voxels,
  version,
  model,
  a,
  ox,
  oy,
  w,
  h,
}: {
  voxels: Map<string, Voxel>;
  version: number;
  model: Model;
  a: number;
  ox: number;
  oy: number;
  w: number;
  h: number;
}) {
  void version; // the map is mutated in place; `version` tells memo when to redraw
  const geom = { a, ox, oy };
  const has = (x: number, y: number, z: number) => voxels.has(`${x},${y},${z}`);
  const layers: ReactNode[] = [];
  for (let y = model.depth - 1; y >= 0; y--) {
    const sides: ReactNode[] = [];
    const fronts: ReactNode[] = [];
    for (let z = 0; z < model.h; z++)
      for (let x = model.w - 1; x >= 0; x--) {
        const v = voxels.get(`${x},${y},${z}`);
        if (!v) continue;
        const top = !has(x, y, z + 1);
        const right = !has(x + 1, y, z);
        if (top || right) sides.push(<VoxelSides key={`s${x},${y},${z}`} x={x} y={y} z={z} c={v.c} top={top} right={right} {...geom} />);
        if (!has(x, y - 1, z)) fronts.push(<VoxelFront key={`f${x},${y},${z}`} x={x} y={y} z={z} c={v.c} {...geom} />);
      }
    layers.push(...sides, ...fronts);
  }
  const span = (model.w + model.depth * DX) * geom.a;
  return (
    <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
      <Ellipse cx={geom.ox + span / 2} cy={geom.oy + 7} rx={span * 0.5} ry={11} fill="rgba(0,0,0,0.32)" />
      {layers}
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Pods, dock and grid                                                  */
/* ------------------------------------------------------------------ */

type PodState = 'live' | 'risk' | 'idle' | undefined;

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
      {state === 'live' ? <Ellipse cx={30} cy={56.5} rx={27} ry={3.6} fill="#4BE08A" opacity={0.85} /> : null}
      {state === 'risk' ? <Ellipse cx={30} cy={56.5} rx={27} ry={3.6} fill="#FF5A5A" opacity={0.7} /> : null}
      <Rect x={23} y={recoil ? 6 : 2} width={14} height={11} rx={3.5} fill={darken(base, 0.35)} stroke={outline} strokeWidth={1} />
      <Rect x={25.5} y={recoil ? 7 : 3} width={4} height={8} rx={2} fill={lighten(base, 0.2)} opacity={0.5} />
      <Path d="M6 50 Q6 12 30 10 Q54 12 54 50 Q54 56 48 56 H12 Q6 56 6 50 Z" fill={`url(#${gid})`} stroke={outline} strokeWidth={1.4} />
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

function DockedPod({ pod, size, recoil, idle }: { pod: Pod; size: number; recoil: boolean; idle: boolean }) {
  const pop = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    Animated.spring(pop, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 12 }).start();
  }, [pop]);
  return (
    <Animated.View style={{ transform: [{ scale: pop }] }}>
      <PodBody color={pod.color} ammo={pod.ammo} size={size} recoil={recoil} state={idle ? 'idle' : undefined} />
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
 * Front-row pods show their state at a glance: green base glow = has a reachable target now;
 * red base glow + "!" = can't fire yet and the dock is nearly full (docking it risks a jam).
 */
const PodGrid = memo(function PodGrid({
  cols,
  version,
  size,
  live,
  risky,
  onTap,
}: {
  cols: Pod[][];
  version: number;
  size: number;
  live: string;
  risky: boolean;
  onTap: (c: number) => void;
}) {
  void version;
  const liveSet = new Set(live.split(','));
  return (
    <View style={styles.grid}>
      {cols.map((col, ci) => (
        <View key={ci} style={{ width: size, gap: 4 }}>
          {Array.from({ length: ROWS }, (_, ri) => {
            const pod = col[ri];
            if (!pod) return <View key={`e${ri}`} style={[styles.emptyCell, { width: size, height: size }]} />;
            const front = ri === 0;
            const isLive = front && liveSet.has(pod.color);
            const state: PodState = front ? (isLive ? 'live' : risky ? 'risk' : undefined) : undefined;
            return (
              <Pressable
                key={pod.id}
                disabled={!front}
                onPress={() => onTap(ci)}
                accessibilityRole="button"
                accessibilityLabel={`${pod.color} pod with ${pod.ammo} shots${front ? (isLive ? ', can fire' : ', nothing to hit yet') : ' (blocked)'}`}
                style={{ opacity: front ? 1 : 0.5, transform: [{ scale: front ? 1 : 0.9 }, { translateY: isLive ? -2 : 0 }] }}
              >
                <PodBody color={pod.color} ammo={pod.ammo} size={size} state={state} />
                {state === 'risk' ? (
                  <View style={styles.riskBadge}>
                    <Text style={styles.riskText}>!</Text>
                  </View>
                ) : null}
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
    voxels: new Map(model.voxels.map((v) => [key(v), v] as const)),
    cols: solvableDeal(model, level, attempt),
    dock: Array<DockPod | null>(DOCK_SIZE).fill(null),
    shots: [] as Shot[],
    bits: [] as Bit[],
    targeted: new Set<string>(),
    t: 0,
    version: 0,
    gridVersion: 0,
    live: '',
    liveVersion: -1,
    ended: false,
  };
}

function Board({
  level,
  attempt,
  onEnd,
}: {
  level: number;
  attempt: number;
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
  const modelH = Math.max(120, size.h - gridH - dockH - 8);
  const dockX0 = (W - (DOCK_SIZE * slot + (DOCK_SIZE - 1) * GAP)) / 2;
  const slotCenter = (i: number) => ({ x: dockX0 + i * (slot + GAP) + slot / 2, y: modelH + 9 + slot * 0.2 });

  const spanW = model.w + model.depth * DX;
  const spanH = model.h + model.depth * DY;
  const a = W ? Math.min((W * 0.86) / spanW, ((modelH - 28) * 0.92) / spanH) : 1;
  // Z=0, Y=0 is the lowest screen point; centre the whole projected span inside the model area.
  const geom: Geom = { a, ox: (W - spanW * a) / 2, oy: (modelH - 14 + spanH * a) / 2 };
  const cubeCenter = (v: Voxel) => ({ x: geom.ox + (v.x + 0.5) * a + v.y * a * DX, y: geom.oy - (v.z + 0.5) * a - v.y * a * DY });

  useGameLoop((dt) => {
    const s = world.current!;
    s.t += dt;
    let landed = 0;
    s.shots = s.shots.filter((sh) => {
      if (s.t - sh.t0 < FLIGHT) return true;
      const v = s.voxels.get(sh.k);
      if (v) {
        s.voxels.delete(sh.k);
        landed++;
        if (s.bits.length < 120)
          for (let i = 0; i < 3; i++)
            s.bits.push({ x: sh.tx, y: sh.ty, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 120, color: PALETTE[sh.color], t0: s.t, s: a * (0.35 + Math.random() * 0.3) });
      }
      s.targeted.delete(sh.k);
      return false;
    });
    if (landed) {
      s.version++;
      haptics.soft();
      playSound('pop', { volume: 0.3, throttleMs: 60 });
    }
    s.bits = s.bits.filter((b) => s.t - b.t0 < 0.55);
    for (const b of s.bits) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vy += 520 * dt;
    }

    // Docked pods fire at reachable cubes of their colour (front layer first, then nearest).
    s.dock.forEach((p, i) => {
      if (!p) return;
      p.cd -= dt;
      if (p.ammo <= 0 || p.cd > 0) return;
      const targets = reachableOfColor(s.voxels, p.color, s.targeted);
      if (!targets.length) return;
      const from = slotCenter(i);
      let best = targets[0];
      let bestScore = Infinity;
      for (const v of targets) {
        const c = cubeCenter(v);
        const score = v.y * 10000 + Math.abs(c.x - from.x) + (from.y - c.y) * 0.5;
        if (score < bestScore) {
          bestScore = score;
          best = v;
        }
      }
      const k = key(best);
      const to = cubeCenter(best);
      s.targeted.add(k);
      p.ammo--;
      p.cd = FIRE_INTERVAL;
      p.firedAt = s.t;
      s.shots.push({ k, color: p.color, t0: s.t, fx: from.x, fy: from.y, tx: to.x, ty: to.y });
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
    if (s.voxels.size === 0 && s.shots.length === 0) {
      s.ended = true;
      setTimeout(() => onEnd(true, model.voxels.length), 350);
    } else if (s.shots.length === 0 && s.dock.every((p) => p && reachableOfColor(s.voxels, p.color).length === 0)) {
      s.ended = true;
      haptics.error();
      setTimeout(() => onEnd(false, model.voxels.length - s.voxels.size), 500);
    }
  }, size.w > 0);

  // Colours that can be hit right now (recomputed only when the model changes).
  if (s.liveVersion !== s.version) {
    const live = new Set<string>();
    for (const c of Object.keys(PALETTE)) if (reachableOfColor(s.voxels, c).length) live.add(c);
    s.live = [...live].sort().join(',');
    s.liveVersion = s.version;
  }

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

  const pct = 1 - s.voxels.size / model.voxels.length;
  const liveSet = s.live.split(',');
  const freeSlots = s.dock.filter((p) => p === null).length;

  return (
    <View style={{ flex: 1 }}>
      <StageHud
        stage={level + 1}
        progress={pct}
        right={
          <View style={styles.cubesPill}>
            <Text style={styles.cubesText}>{s.voxels.size}</Text>
            <Text style={styles.cubesLabel}>cubes</Text>
          </View>
        }
      />
    <View style={{ flex: 1 }} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}>
      {W ? (
        <>
          <View style={{ height: modelH }}>
            <StageBackdrop w={W} h={modelH} />
            <ModelLayer voxels={s.voxels} version={s.version} model={model} a={geom.a} ox={geom.ox} oy={geom.oy} w={W} h={modelH} />
          </View>

          {/* 5-slot recessed dock tray */}
          <Animated.View style={[styles.dock, { height: dockH, transform: [{ translateX: shake }] }]}>
            {s.dock.map((p, i) => {
              const idle = !!p && !liveSet.includes(p.color);
              return (
                <View key={i} style={[styles.slot, { width: slot, height: slot }, idle && styles.slotIdle]}>
                  {p ? <DockedPod key={p.id} pod={p} size={slot - 6} recoil={s.t - p.firedAt < 0.05} idle={idle} /> : <Star size={slot * 0.62} />}
                </View>
              );
            })}
          </Animated.View>

          {/* 5 × 3 pod grid: only the front row (top) can be tapped */}
          <PodGrid cols={s.cols} version={s.gridVersion} size={cell} live={s.live} risky={freeSlots <= 2} onTap={deploy} />

          {/* Shots & debris */}
          <Svg pointerEvents="none" width={W} height={size.h} style={StyleSheet.absoluteFill}>
            {s.shots.map((sh, i) => {
              const k = Math.min(1, (s.t - sh.t0) / FLIGHT);
              const x = sh.fx + (sh.tx - sh.fx) * k;
              const y = sh.fy + (sh.ty - sh.fy) * k;
              const px = sh.fx + (sh.tx - sh.fx) * Math.max(0, k - 0.25);
              const py = sh.fy + (sh.ty - sh.fy) * Math.max(0, k - 0.25);
              const c = PALETTE[sh.color];
              return (
                <G key={i}>
                  <Line x1={px} y1={py} x2={x} y2={y} stroke={c} strokeWidth={3} strokeLinecap="round" opacity={0.55} />
                  <Rect x={x - 4} y={y - 4} width={8} height={8} rx={2} fill={c} stroke={darken(c, 0.35)} strokeWidth={1.2} />
                </G>
              );
            })}
            {s.bits.map((b, i) => {
              const k = (s.t - b.t0) / 0.55;
              return <Rect key={`b${i}`} x={b.x - b.s / 2} y={b.y - b.s / 2} width={b.s} height={b.s} fill={b.color} stroke={darken(b.color, 0.3)} strokeWidth={0.6} opacity={1 - k} />;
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

export default function VoxelGame() {
  const progress = useProgress(ID);
  const [level, setLevel] = useState(() => Math.min(progress.level, MODELS.length - 1));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<null | { won: boolean; cubes: number }>(null);
  const model = MODELS[level];

  const restart = () => {
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const goLevel = (lv: number) => {
    setLevel(lv);
    restart();
  };
  const onEnd = (won: boolean, cubes: number) => {
    setResult({ won, cubes });
    if (won) {
      playSound('win');
      recordWin(ID, { unlockLevel: Math.min(level + 1, MODELS.length - 1), score: level + 1 });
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
        />
      }
    >
      <LevelDots count={MODELS.length} current={level} unlocked={progress.level} onPick={goLevel} accent={colors.purple} dark />
      <Board key={`${level}:${attempt}`} level={level} attempt={attempt} onEnd={onEnd} />

      <ResultOverlay
        visible={result !== null}
        kind={result?.won ? 'win' : 'lose'}
        title={result?.won ? 'Smashed it!' : 'Dock jammed!'}
        message={
          result?.won
            ? `${model.name} is rubble.`
            : 'All 5 dock slots hold pods with nothing to hit. Peel the outer colours first, and only dock what can fire.'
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
  slotIdle: { borderColor: '#FF5A5A', borderBottomColor: '#FF5A5A' },
  grid: { flexDirection: 'row', justifyContent: 'center', gap: GAP, paddingTop: 10, paddingBottom: 6 },
  emptyCell: { borderRadius: radius.md, borderWidth: 2, borderColor: '#3A3E4B', borderStyle: 'dashed' },
  riskBadge: {
    position: 'absolute',
    top: -3,
    right: -3,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FF5A5A',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  riskText: { color: '#FFFFFF', fontWeight: '900', fontSize: 11, marginTop: -1 },
});
