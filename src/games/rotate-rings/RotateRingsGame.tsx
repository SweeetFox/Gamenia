import { Stack } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, ResultOverlay, useToast } from '@/design/components';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { colors, darken, lighten, radius } from '@/design/theme';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { LEVELS } from './levels';
import { applyRotation, initialState, isWon, linkGroup, mod, starsFor, type Ball, type Level, type RingDef, type State } from './logic';

const ID = 'rings';
/** Screen gradient stops per theme (the board art itself is the same in both). */
const SCREEN = {
  light: ['#0C3A40', '#0F5257', '#0B2E3C'],
  dark: ['#072328', '#0A363B', '#071D27'],
} as const;
const RING_COLORS = ['#FF8A3D', '#4FD16A', '#38A8FF', '#B47CFF', '#FF5C93', '#FFC43D'];
const BALL_COLORS = ['#FF4D6D', '#FFD23F', '#2EE6D6', '#FFFFFF'];
const TURN_MS = 150;
const TURN_EASE = Easing.out(Easing.back(1.6));
const ROLL_DELAY = 110;

/* ------------------------------------------------------------------ */
/* Geometry (SVG units; the board's centre is at 0,0)                  */
/* ------------------------------------------------------------------ */

type Geom = {
  n: number;
  R: number;
  /** Half the viewBox size. */
  H: number;
  P: number;
  T: number;
  ballR: number;
  ringR: (k: number) => number;
  layerR: (layer: number) => number;
  stepDeg: number;
};

function makeGeom(level: Level): Geom {
  const n = level.slots;
  const R = level.rings.length;
  const centre = level.balls.filter((b) => b.layer === 0).map((b) => b.slot).sort((a, b) => a - b);
  let minSep = n;
  for (let i = 0; i < centre.length; i++) {
    for (let j = i + 1; j < centre.length; j++) {
      const d = Math.abs(centre[i] - centre[j]);
      minSep = Math.min(minSep, d, n - d);
    }
  }
  const OUT = 86;
  let c0 = 12;
  let P = 24;
  let ballR = 6;
  for (let it = 0; it < 4; it++) {
    P = Math.min(30, (OUT - c0) / (R - 0.5));
    ballR = Math.min(6.2, P * 0.25);
    const need = centre.length > 1 ? (ballR * 1.25) / Math.sin((Math.PI * minSep) / n) : 0;
    c0 = Math.max(ballR * 1.5, need);
  }
  const T = Math.min(10, P * 0.34);
  const ringR = (k: number) => c0 + P * (k + 0.5);
  const outer = ringR(R - 1);
  const layerR = (layer: number) => (layer >= R ? outer + T / 2 + ballR + 10 : c0 + P * layer);
  const H = Math.max(70, outer + T / 2 + 10);
  return { n, R, H, P, T, ballR, ringR, layerR, stepDeg: 360 / n };
}

/** Point on a circle; angle in slots (0 = 12 o'clock, clockwise). */
function pt(r: number, slotAngle: number, n: number) {
  const a = (slotAngle / n) * Math.PI * 2;
  return { x: r * Math.sin(a), y: -r * Math.cos(a) };
}

function arc(r: number, a0: number, a1: number, n: number) {
  const p0 = pt(r, a0, n);
  const p1 = pt(r, a1, n);
  const large = (a1 - a0) / n > 0.5 ? 1 : 0;
  return `M${p0.x.toFixed(2)} ${p0.y.toFixed(2)}A${r} ${r} 0 ${large} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`;
}

/** Visual colour group for every ring (linked rings share a colour) + direction factor within the group. */
function ringStyles(level: Level) {
  const seen = new Map<number, { color: string; factor: number; linked: boolean }>();
  let c = 0;
  level.rings.forEach((_, i) => {
    if (seen.has(i)) return;
    const g = linkGroup(level, i);
    const color = RING_COLORS[c++ % RING_COLORS.length];
    g.forEach((f, r) => seen.set(r, { color, factor: f, linked: g.size > 1 }));
  });
  return level.rings.map((_, i) => seen.get(i)!);
}

/** Local slot on a ring that is farthest from its gaps and pins (where the link badge goes). */
function badgeSlot(def: RingDef, n: number) {
  let best = 0;
  let bestD = -1;
  for (let s = 0; s < n; s++) {
    let d = n;
    for (const g of [...def.gaps, ...(def.pins ?? [])]) {
      const k = Math.abs(s - g);
      d = Math.min(d, k, n - k);
    }
    if (d > bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Static art                                                          */
/* ------------------------------------------------------------------ */

const Backdrop = memo(function Backdrop({ g, size }: { g: Geom; size: number }) {
  const tracks = [];
  for (let k = 1; k < g.R; k++) tracks.push(g.layerR(k));
  const dots = Array.from({ length: g.n }, (_, s) => pt(g.layerR(g.R) - g.ballR * 0.2, s, g.n));
  return (
    <Svg width={size} height={size} viewBox={`${-g.H} ${-g.H} ${g.H * 2} ${g.H * 2}`} style={StyleSheet.absoluteFill}>
      <Defs>
        <RadialGradient id="rrDisc" cx="0.5" cy="0.45" r="0.55">
          <Stop offset="0" stopColor="#1E6F73" />
          <Stop offset="0.7" stopColor="#11474D" />
          <Stop offset="1" stopColor="#0A3035" />
        </RadialGradient>
        <RadialGradient id="rrWell" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#062226" />
          <Stop offset="1" stopColor="#0C3B40" />
        </RadialGradient>
      </Defs>
      <Circle r={g.H - 1} fill="url(#rrDisc)" />
      <Circle r={g.H - 1.5} fill="none" stroke="#FFFFFF" strokeOpacity={0.08} strokeWidth={1.5} />
      {dots.map((d, i) => (
        <Circle key={i} cx={d.x} cy={d.y} r={0.9} fill="#9FF3E8" opacity={0.25} />
      ))}
      {tracks.map((r, i) => (
        <Circle key={i} r={r} fill="none" stroke="#04252A" strokeOpacity={0.45} strokeWidth={g.ballR * 2.3} />
      ))}
      <Circle r={g.ringR(0) - g.T / 2} fill="url(#rrWell)" />
      <Circle r={g.ringR(0) - g.T / 2} fill="none" stroke="#000000" strokeOpacity={0.25} strokeWidth={1.2} />
    </Svg>
  );
});

const RingArt = memo(function RingArt({
  g,
  def,
  index,
  color,
  factor,
  linked,
  active,
  size,
}: {
  g: Geom;
  def: RingDef;
  index: number;
  color: string;
  factor: number;
  linked: boolean;
  active: boolean;
  size: number;
}) {
  const { n, T } = g;
  const r = g.ringR(index);
  // Arc ends sit far enough from the slot centre that the opening (minus round caps) fits a ball.
  const gapHalf = Math.min(0.9, ((g.ballR * 1.3 + T / 2) / r) * (n / (Math.PI * 2)));
  const gaps = [...def.gaps].sort((a, b) => a - b);
  const segs: [number, number][] = [];
  gaps.forEach((gp, i) => {
    const next = i + 1 < gaps.length ? gaps[i + 1] : gaps[0] + n;
    const a0 = gp + gapHalf;
    const a1 = next - gapHalf;
    if (a1 - a0 > 0.05) segs.push([a0, a1]);
  });
  const d = (rr: number) => segs.map(([a0, a1]) => arc(rr, a0, a1, n)).join('');
  const dark = darken(color, 0.42);
  const solidSlots = Array.from({ length: n }, (_, s) => s).filter((s) => !def.gaps.includes(s));
  const badge = linked || def.locked ? badgeSlot(def, n) : -1;
  const bolts = def.locked ? solidSlots.filter((s) => s !== badge && (s - badge + n) % Math.max(2, Math.floor(n / 4)) === 0) : [];
  return (
    <Svg width={size} height={size} viewBox={`${-g.H} ${-g.H} ${g.H * 2} ${g.H * 2}`}>
      <Defs>
        <RadialGradient id={`rrPin${index}`} cx="0.35" cy="0.3" r="0.75">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.45" stopColor="#C9D1DC" />
          <Stop offset="1" stopColor="#6B7686" />
        </RadialGradient>
      </Defs>
      {active ? <Path d={d(r)} stroke={lighten(color, 0.3)} strokeOpacity={0.4} strokeWidth={T + 12} strokeLinecap="round" fill="none" /> : null}
      <Path d={d(r)} stroke={dark} strokeWidth={T + 3} strokeLinecap="round" fill="none" />
      <Path d={d(r)} stroke={def.locked ? darken(color, 0.12) : color} strokeWidth={T} strokeLinecap="round" fill="none" />
      <Path d={d(r - T * 0.24)} stroke={darken(color, 0.22)} strokeOpacity={0.75} strokeWidth={T * 0.32} strokeLinecap="round" fill="none" />
      <Path d={d(r + T * 0.2)} stroke={lighten(color, 0.5)} strokeOpacity={0.85} strokeWidth={T * 0.2} strokeLinecap="round" fill="none" />
      {/* Detent dots — one per slot, so steps are easy to count */}
      {solidSlots.map((s) => {
        if (s === badge || bolts.includes(s)) return null;
        const p = pt(r, s, n);
        return <Circle key={`d${s}`} cx={p.x} cy={p.y} r={T * 0.11} fill={dark} opacity={0.45} />;
      })}
      {/* Bolts on locked rings */}
      {bolts.map((s) => {
        const p = pt(r, s, n);
        return (
          <G key={`b${s}`}>
            <Circle cx={p.x} cy={p.y} r={T * 0.3} fill={`url(#rrPin${index})`} stroke="#4A5260" strokeWidth={0.6} />
            <Line x1={p.x - T * 0.17} y1={p.y} x2={p.x + T * 0.17} y2={p.y} stroke="#4A5260" strokeWidth={0.9} strokeLinecap="round" />
          </G>
        );
      })}
      {/* Pins: metal studs on the ring's inner face reaching into the channel inside it */}
      {(def.pins ?? []).map((p) => {
        const inner = pt(r - T / 2 + 0.5, p, n);
        const headR = g.layerR(index) + g.ballR * 0.15;
        const head = pt(headR, p, n);
        const hr = g.ballR * 0.78;
        return (
          <G key={`p${p}`}>
            <Line x1={inner.x} y1={inner.y} x2={head.x} y2={head.y} stroke="#4A5260" strokeWidth={g.ballR * 0.75} strokeLinecap="round" />
            <Line x1={inner.x} y1={inner.y} x2={head.x} y2={head.y} stroke="#AEB8C6" strokeWidth={g.ballR * 0.4} strokeLinecap="round" />
            <Circle cx={head.x} cy={head.y} r={hr + 0.8} fill="#3A414D" />
            <Circle cx={head.x} cy={head.y} r={hr} fill={`url(#rrPin${index})`} />
            <Circle cx={head.x - hr * 0.3} cy={head.y - hr * 0.3} r={hr * 0.28} fill="#FFFFFF" opacity={0.9} />
          </G>
        );
      })}
      {/* Link / lock badge, with chevrons showing which way this ring turns in its chain */}
      {badge >= 0
        ? (() => {
            const c = pt(r, badge, n);
            const br = T * 0.62;
            const ang = (badge / n) * 360;
            return (
              <G>
                {linked
                  ? [-1, 1].map((side) => {
                      const q = pt(r, badge + side * 0.62, n);
                      const qa = ((badge + side * 0.62) / n) * 360;
                      const s = T * 0.28;
                      return (
                        <G key={side} transform={`translate(${q.x} ${q.y}) rotate(${qa})`}>
                          <Polygon points={factor > 0 ? `${-s * 0.6},${-s} ${s * 0.8},0 ${-s * 0.6},${s}` : `${s * 0.6},${-s} ${-s * 0.8},0 ${s * 0.6},${s}`} fill="#FFFFFF" opacity={0.9} />
                        </G>
                      );
                    })
                  : null}
                <Circle cx={c.x} cy={c.y} r={br + 0.8} fill={dark} />
                <Circle cx={c.x} cy={c.y} r={br} fill="#FFFFFF" />
                <G transform={`translate(${c.x} ${c.y}) rotate(${ang}) scale(${br / 10})`}>
                  {def.locked ? (
                    <G>
                      <Path d="M-3.6 -1 V-3.6 A3.6 3.6 0 0 1 3.6 -3.6 V-1" stroke={dark} strokeWidth={1.9} fill="none" />
                      <Rect x={-5} y={-1.4} width={10} height={7.6} rx={1.6} fill={dark} />
                      <Circle cx={0} cy={2.2} r={1.2} fill="#FFFFFF" />
                    </G>
                  ) : (
                    <G transform="rotate(-45)">
                      <Rect x={-6.6} y={-2.6} width={8} height={5.2} rx={2.6} stroke={dark} strokeWidth={1.9} fill="none" />
                      <Rect x={-1.4} y={-2.6} width={8} height={5.2} rx={2.6} stroke={color} strokeWidth={1.9} fill="none" />
                    </G>
                  )}
                </G>
              </G>
            );
          })()
        : null}
    </Svg>
  );
});

const BallArt = memo(function BallArt({ color, size, id }: { color: string; size: number; id: string }) {
  return (
    <Svg width={size} height={size} viewBox="-1.25 -1.25 2.5 2.5">
      <Defs>
        <RadialGradient id={id} cx="0.38" cy="0.32" r="0.72">
          <Stop offset="0" stopColor={lighten(color, 0.65)} />
          <Stop offset="0.45" stopColor={color} />
          <Stop offset="1" stopColor={darken(color, 0.38)} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={0.08} cy={0.18} rx={1.02} ry={1} fill="#000000" opacity={0.32} />
      <Circle r={1} fill={`url(#${id})`} stroke={darken(color, 0.5)} strokeWidth={0.09} />
      <Ellipse cx={-0.34} cy={-0.42} rx={0.34} ry={0.22} fill="#FFFFFF" opacity={0.9} transform="rotate(-30 -0.34 -0.42)" />
      <Circle cx={0.4} cy={0.42} r={0.1} fill="#FFFFFF" opacity={0.35} />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Ball sprite (fully native-driven transforms)                        */
/* ------------------------------------------------------------------ */

const ZERO = new Animated.Value(0);

type BallAnim = { rad: Animated.Value; off: Animated.Value; pop: Animated.Value };

function BallSprite({
  index,
  local,
  stepDeg,
  size,
  center,
  anim,
  pxPerUnit,
  ringTotal,
}: {
  index: number;
  local: number;
  stepDeg: number;
  size: number;
  center: number;
  anim: BallAnim;
  pxPerUnit: number;
  /** Combined rotation (in steps) of the ring this ball rides, or null when fixed in the world. */
  ringTotal: Animated.AnimatedAddition | null;
}) {
  const t = useMemo(() => {
    const rotate = anim.off.interpolate({ inputRange: [0, 1], outputRange: [`${local * stepDeg}deg`, `${(local + 1) * stepDeg}deg`] });
    const worldSteps = Animated.add(ringTotal ?? ZERO, anim.off);
    const counter = worldSteps.interpolate({ inputRange: [0, 1], outputRange: [`${-local * stepDeg}deg`, `${-(local + 1) * stepDeg}deg`] });
    const scale = anim.pop.interpolate({ inputRange: [0, 1], outputRange: [1, 1.9] });
    const opacity = anim.pop.interpolate({ inputRange: [0, 0.25, 1], outputRange: [1, 0.9, 0] });
    const lift = Animated.multiply(anim.rad, -pxPerUnit);
    return { rotate, counter, scale, opacity, lift };
  }, [anim, local, stepDeg, ringTotal, pxPerUnit]);
  return (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: center - size / 2,
        top: center - size / 2,
        width: size,
        height: size,
        opacity: t.opacity,
        transform: [{ rotate: t.rotate }, { translateY: t.lift }, { scale: t.scale }],
      }}
    >
      <Animated.View style={{ transform: [{ rotate: t.counter }] }}>
        <BallArt color={BALL_COLORS[index % BALL_COLORS.length]} size={size} id={`rrBall${index}`} />
      </Animated.View>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Board                                                               */
/* ------------------------------------------------------------------ */

/** Which ring a ball rides (-1 = fixed in the world: centre or escaped). */
const carrierOf = (b: Ball, R: number) => (b.layer >= 1 && b.layer < R ? b.layer - 1 : -1);

type Drag = { ring: number; x0: number; y0: number; last: number; accum: number; committed: number } | null;

function Board({
  level,
  stage,
  size,
  paused,
  onWin,
  onToast,
}: {
  level: Level;
  stage: number;
  size: number;
  paused: boolean;
  onWin: (moves: number) => void;
  onToast: (text: string, color?: string) => void;
}) {
  const g = useMemo(() => makeGeom(level), [level]);
  const styles_ = useMemo(() => ringStyles(level), [level]);
  const k = size / (g.H * 2); // px per SVG unit
  const center = size / 2;
  const ballPx = g.ballR * 2.5 * k;

  const [game, setGame] = useState<State>(() => initialState(level));
  const [moves, setMoves] = useState(0);
  const [active, setActive] = useState<number[]>([]);

  // Animated values live for the whole board (it is remounted per level / restart).
  const [anims] = useState(() => {
    const s0 = initialState(level);
    const base = s0.rot.map((r) => new Animated.Value(r));
    const wiggle = s0.rot.map(() => new Animated.Value(0));
    const total = base.map((b, i) => Animated.add(b, wiggle[i]));
    const rotate = total.map((t) => t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 / level.slots}deg`] }));
    const balls: BallAnim[] = s0.balls.map((b) => ({
      rad: new Animated.Value(makeGeom(level).layerR(b.layer)),
      off: new Animated.Value(0),
      pop: new Animated.Value(b.layer >= level.rings.length ? 1 : 0),
    }));
    return { base, wiggle, total, rotate, balls, unwrapped: [...s0.rot] };
  });

  const gameRef = useRef(game);
  const movesRef = useRef(0);
  const drag = useRef<Drag>(null);
  const done = useRef(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const winTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinToastShown = useRef(false);
  const blockedOnce = useRef(false);
  const onWinRef = useRef(onWin);
  onWinRef.current = onWin;
  const onToastRef = useRef(onToast);
  onToastRef.current = onToast;

  useEffect(
    () => () => {
      if (winTimer.current) clearTimeout(winTimer.current);
    },
    [],
  );


  /** Applies one ±1 step to `ring`, animates everything, returns false if the move is illegal. */
  const stepRing = (ring: number, d: 1 | -1): boolean => {
    const prev = gameRef.current;
    const res = applyRotation(level, prev, ring, d);
    if (!res.ok) {
      // Buzz once per push against an obstacle (re-armed by the next successful step or grab).
      if (!blockedOnce.current) {
        blockedOnce.current = true;
        haptics.warning();
        playSound('error', { volume: 0.35, throttleMs: 350 });
        if (!pinToastShown.current) {
          pinToastShown.current = true;
          onToastRef.current('A pin is in the way!', colors.orange);
        }
      }
      return false;
    }
    blockedOnce.current = false;
    const next = res.state;
    gameRef.current = next;
    movesRef.current += 1;
    setGame(next);
    setMoves(movesRef.current);
    haptics.light();
    playSound('tap', { volume: 0.25, throttleMs: 45 });

    res.deltas.forEach((dd, r) => {
      anims.unwrapped[r] += dd;
      Animated.timing(anims.base[r], { toValue: anims.unwrapped[r], duration: TURN_MS, easing: TURN_EASE, useNativeDriver: true }).start();
    });

    let lastEnd = 0;
    next.balls.forEach((b, i) => {
      const pb = prev.balls[i];
      if (b.layer === pb.layer) return;
      const a = anims.balls[i];
      const oldC = carrierOf(pb, g.R);
      const newC = carrierOf(b, g.R);
      if (oldC !== newC) {
        // Keep the ball visually continuous while it changes which ring carries it.
        const dOld = oldC >= 0 ? (res.deltas.get(oldC) ?? 0) : 0;
        const dNew = newC >= 0 ? (res.deltas.get(newC) ?? 0) : 0;
        a.off.setValue(dNew - dOld);
        Animated.timing(a.off, { toValue: 0, duration: TURN_MS, easing: TURN_EASE, useNativeDriver: true }).start();
      }
      const layers = b.layer - pb.layer;
      const dur = 200 + 80 * (layers - 1);
      const escaped = b.layer >= g.R;
      lastEnd = Math.max(lastEnd, ROLL_DELAY + dur + (escaped ? 320 : 0));
      Animated.sequence([
        Animated.delay(ROLL_DELAY),
        Animated.timing(a.rad, { toValue: g.layerR(b.layer), duration: dur, easing: Easing.in(Easing.quad), useNativeDriver: true }),
      ]).start(({ finished }) => {
        if (!finished) return;
        if (escaped) {
          haptics.success();
          playSound('pop', { volume: 0.8, throttleMs: 60 });
          Animated.timing(a.pop, { toValue: 1, duration: 320, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
        } else {
          haptics.soft();
        }
      });
      if (!escaped) playSound('roll', { volume: 0.5, throttleMs: 120 });
    });

    if (isWon(level, next)) {
      done.current = true;
      endDrag();
      const m = movesRef.current;
      winTimer.current = setTimeout(() => onWinRef.current(m), lastEnd + 450);
    }
    return true;
  };

  const setWiggle = (ring: number, w: number) => {
    linkGroup(level, ring).forEach((f, r) => anims.wiggle[r].setValue(w * f));
  };

  const endDrag = () => {
    const dr = drag.current;
    if (!dr) return;
    drag.current = null;
    linkGroup(level, dr.ring).forEach((_, r) =>
      Animated.spring(anims.wiggle[r], { toValue: 0, useNativeDriver: true, speed: 28, bounciness: 9 }).start(),
    );
    setActive([]);
  };

  const pickRing = (x: number, y: number) => {
    const r = Math.hypot(x, y) / k;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < g.R; i++) {
      const dd = Math.abs(r - g.ringR(i));
      if (dd < bestD) {
        bestD = dd;
        best = i;
      }
    }
    return best;
  };

  const api = useRef({ grant: (_x: number, _y: number) => {}, move: (_dx: number, _dy: number) => {}, release: () => {} });
  api.current = {
    grant: (lx, ly) => {
      if (done.current || pausedRef.current) return;
      const x = lx - center;
      const y = ly - center;
      const ring = pickRing(x, y);
      if (level.rings[ring].locked) {
        haptics.warning();
        playSound('error', { volume: 0.35, throttleMs: 300 });
        onToastRef.current('Bolted! Turn the ring chained to it.', colors.purpleDark);
        return;
      }
      blockedOnce.current = false;
      drag.current = { ring, x0: x, y0: y, last: Math.atan2(y, x), accum: 0, committed: 0 };
      setActive([...linkGroup(level, ring).keys()]);
      haptics.select();
      playSound('select', { volume: 0.35, throttleMs: 80 });
    },
    move: (dx, dy) => {
      const dr = drag.current;
      if (!dr || done.current) return;
      const x = dr.x0 + dx;
      const y = dr.y0 + dy;
      if (Math.hypot(x, y) < 14) return; // angle is unstable right at the centre
      const a = Math.atan2(y, x);
      let da = a - dr.last;
      if (da > Math.PI) da -= Math.PI * 2;
      if (da < -Math.PI) da += Math.PI * 2;
      dr.last = a;
      dr.accum += da;
      const stepRad = (Math.PI * 2) / level.slots;
      const target = Math.round(dr.accum / stepRad);
      while (dr.committed !== target && drag.current === dr) {
        const s = target > dr.committed ? 1 : -1;
        if (!stepRing(dr.ring, s)) {
          // Hold the ring against the obstacle instead of storing up a big swing.
          dr.accum = (dr.committed + s * 0.45) * stepRad;
          break;
        }
        dr.committed += s;
      }
      if (drag.current === dr) setWiggle(dr.ring, (dr.accum / stepRad - dr.committed) * 0.38);
    },
    release: () => endDrag(),
  };

  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => api.current.grant(e.nativeEvent.locationX, e.nativeEvent.locationY),
      onPanResponderMove: (_e, gs) => api.current.move(gs.dx, gs.dy),
      onPanResponderRelease: () => api.current.release(),
      onPanResponderTerminate: () => api.current.release(),
    }),
  );

  const escapedCount = game.balls.filter((b) => b.layer >= g.R).length;
  const progress = escapedCount / game.balls.length;
  const overPar = moves > level.par;

  // Group balls by the ring that carries them (-1 = world).
  const carriers = Array.from({ length: g.R }, (_, i) => i - 1);

  return (
    <View style={{ width: size }}>
      <StageHud
        stage={stage}
        progress={progress}
        right={
          <View style={styles.movePill}>
            <Text style={[styles.moveNum, overPar && { color: colors.yellow }]}>{moves}</Text>
            <Text style={styles.moveLbl}>PAR {level.par}</Text>
          </View>
        }
      />
      <View style={{ width: size, height: size, marginTop: 6 }} {...pan.panHandlers}>
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Backdrop g={g} size={size} />
        </View>
        {level.rings.map((def, i) => (
          <Animated.View key={`r${i}`} pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: anims.rotate[i] }] }]}>
            <RingArt g={g} def={def} index={i} color={styles_[i].color} factor={styles_[i].factor} linked={styles_[i].linked} active={active.includes(i)} size={size} />
          </Animated.View>
        ))}
        {carriers.map((c) => {
          const children = game.balls.map((b, i) => {
            if (carrierOf(b, g.R) !== c) return null;
            const local = c >= 0 ? mod(b.slot - game.rot[c], g.n) : b.slot;
            return (
              <BallSprite
                key={`b${i}`}
                index={i}
                local={local}
                stepDeg={g.stepDeg}
                size={ballPx}
                center={center}
                anim={anims.balls[i]}
                pxPerUnit={k}
                ringTotal={c >= 0 ? anims.total[c] : null}
              />
            );
          });
          return c >= 0 ? (
            <Animated.View key={`c${c}`} pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: [{ rotate: anims.rotate[c] }] }]}>
              {children}
            </Animated.View>
          ) : (
            <View key="cw" pointerEvents="none" style={StyleSheet.absoluteFill}>
              {children}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function RotateRingsGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const bg = SCREEN[useThemeMode()];
  const { width, height } = useWindowDimensions();
  const [level, setLevel] = useState(() => Math.min(initialLevel ?? progress.level, LEVELS.length - 1));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<null | { moves: number; stars: number }>(null);
  const [paused, setPaused] = useState(false);
  const toast = useToast();

  const restart = () => {
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const goLevel = (lv: number) => {
    setLevel(lv);
    restart();
  };
  const def = LEVELS[level];
  const onWin = (moves: number) => {
    const stars = starsFor(moves, def.par);
    setResult({ moves, stars });
    recordWin(ID, { unlockLevel: level + 1, score: level + 1 });
    recordLevelStars(ID, level, stars);
  };

  const boardW = Math.max(240, Math.min(width - 24, height - 330, 520));

  return (
    <GameScreen
      bg={bg[0]}
      header={
        <GameHeader
          dark
          title="Rotate Rings"
          subtitle={def.name}
          right={<IconPill dark glyph="↻" label="Restart level" onPress={restart} />}
          help={HELP.rings}
          onHelpToggle={setPaused}
        />
      }
    >
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="rrScreen" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={bg[0]} />
            <Stop offset="0.55" stopColor={bg[1]} />
            <Stop offset="1" stopColor={bg[2]} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#rrScreen)" />
      </Svg>
      <View style={{ alignItems: 'center', marginTop: 4 }}>
        <Board key={`${level}:${attempt}`} level={def} stage={level + 1} size={boardW} paused={paused} onWin={onWin} onToast={toast.show} />
        <View style={styles.hintRow}>
          <Text style={{ fontSize: 16 }}>💡</Text>
          <Text style={styles.hint}>{def.hint ?? 'Drag around a ring to spin it. Free every ball!'}</Text>
        </View>
      </View>
      {toast.node}

      <ResultOverlay
        visible={result !== null}
        kind="win"
        title={result && result.stars === 3 ? 'Perfect spin!' : 'All balls free!'}
        message={`${def.name} cleared${result && result.moves <= def.par ? ' at par' : ''}.`}
        stats={[
          { label: 'Moves', value: result?.moves ?? 0 },
          { label: 'Par', value: def.par },
          { label: 'Stars', value: '★'.repeat(result?.stars ?? 1) + '☆'.repeat(3 - (result?.stars ?? 1)) },
        ]}
        primary={level < LEVELS.length - 1 ? { label: 'Next level', onPress: () => goLevel(level + 1) } : { label: 'Play again', onPress: restart }}
        secondary={{ label: 'Replay', onPress: restart }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  movePill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  moveNum: { color: '#FFFFFF', fontWeight: '900', fontSize: 17 },
  moveLbl: { color: 'rgba(255,255,255,0.75)', fontWeight: '800', fontSize: 10, letterSpacing: 0.5 },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.09)',
    marginHorizontal: 14,
  },
  hint: { color: 'rgba(255,255,255,0.88)', fontWeight: '700', fontSize: 13, flexShrink: 1 },
});
