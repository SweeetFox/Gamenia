import { Stack } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, G, Line, Path } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, PressableScale, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { darken, lighten, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { HELP_LINKRINGS } from './help';
import { LEVELS } from './levels';
import {
  N,
  R_SMALL,
  angleToSteps,
  applyTurn,
  contactCovered,
  contacts,
  crossings,
  dirVec,
  gapOf,
  group,
  initialState,
  isWon,
  kindOf,
  mod,
  outerOf,
  radiusOf,
  snapSteps,
  starsFor,
  turnCheck,
  unwrapDelta,
  type Level,
  type RingDef,
  type State,
} from './logic';

const ID = 'linkrings';

/* ------------------------------------------------------------------ */
/* Look                                                                */
/* ------------------------------------------------------------------ */

const PALETTE = ['#8FC1A9', '#E9A68B', '#93AEDB', '#C9A0C4', '#E3C26E', '#7FBFC6'];
const BOLT = '#A9A6A2';
const FREE = '#7DD493';

const UI = {
  light: {
    screen: '#F3F0EA',
    board: '#FBF9F5',
    edge: 'rgba(90,80,70,0.10)',
    ink: '#5E5853',
    soft: 'rgba(94,88,83,0.62)',
    tick: 'rgba(94,88,83,0.20)',
    pin: '#5E5853',
    pinHi: '#FFFFFF',
    badge: '#FFFFFF',
    shadow: '#3B3127',
    pill: 'rgba(94,88,83,0.08)',
  },
  dark: {
    screen: '#14161B',
    board: '#1D2027',
    edge: 'rgba(255,255,255,0.07)',
    ink: '#E2DDD5',
    soft: 'rgba(226,221,213,0.62)',
    tick: 'rgba(226,221,213,0.18)',
    pin: '#E2DDD5',
    pinHi: '#1D2027',
    badge: '#2A2E37',
    shadow: '#000000',
    pill: 'rgba(255,255,255,0.08)',
  },
};
type Ui = (typeof UI)['light'];

/** Wire thickness (units, big ring radius = 1). */
const T = 0.2;
/** Half-extent of a ring sprite in units (big ring + wire + glow). */
const E = 1 + T / 2 + 0.16;
/** How far (in slots) the visible opening extends either side of the covered slots. */
const GAP_H_BIG = 0.36;
const GAP_H_SMALL = 0.44;
/** Half-span (slots) of a weave patch drawn over a crossing. */
const PATCH = 0.24;
const SNAP_MS = 150;
const FREE_MS = 520;
const WAVE_GAP = 240;

const gapH = (d: RingDef) => (d.small ? GAP_H_SMALL : GAP_H_BIG);
const capSlots = (d: RingDef) => (T / 2 / radiusOf(d)) / ((Math.PI * 2) / N);

function ringColor(level: Level, i: number) {
  return kindOf(level.rings[i]) === 'bolted' ? BOLT : PALETTE[i % PALETTE.length];
}

function pt(r: number, slot: number, cx = 0, cy = 0) {
  const v = dirVec(slot);
  return { x: cx + v.x * r, y: cy + v.y * r };
}

/** SVG arc from slot a0 to a1 (clockwise, a1 > a0) at radius r. */
function arc(r: number, a0: number, a1: number, cx = 0, cy = 0) {
  const p0 = pt(r, a0, cx, cy);
  const p1 = pt(r, a1, cx, cy);
  const large = a1 - a0 > N / 2 ? 1 : 0;
  return `M${p0.x.toFixed(4)} ${p0.y.toFixed(4)}A${r} ${r} 0 ${large} 1 ${p1.x.toFixed(4)} ${p1.y.toFixed(4)}`;
}

/** Local wire range of a ring (its gap covers local slots 0..w-1). */
function wireRange(d: RingDef): [number, number] {
  return [gapOf(d) - 1 + gapH(d), N - gapH(d)];
}

function Wire({ d, color, cap }: { d: (r: number) => string; color: string; cap: 'round' | 'butt' }) {
  return (
    <G>
      <Path d={d(0)} stroke={darken(color, 0.3)} strokeWidth={T + 0.035} strokeLinecap={cap} fill="none" />
      <Path d={d(0)} stroke={color} strokeWidth={T} strokeLinecap={cap} fill="none" />
      <Path d={d(T * 0.22)} stroke={lighten(color, 0.5)} strokeOpacity={0.75} strokeWidth={T * 0.2} strokeLinecap={cap} fill="none" />
    </G>
  );
}

const RingArt = memo(function RingArt({ def, color, size, glow, active, shadow }: { def: RingDef; color: string; size: number; glow: boolean; active: boolean; shadow: string }) {
  const R = radiusOf(def);
  const [a0, a1] = wireRange(def);
  const d = (dr: number) => arc(R + dr, a0, a1);
  const kind = kindOf(def);
  const c = glow ? FREE : color;
  const back = (gapOf(def) - 1) / 2 + N / 2; // local slot opposite the gap
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Path d={arc(R, a0, a1, 0.03, 0.06)} stroke={shadow} strokeOpacity={0.12} strokeWidth={T + 0.05} strokeLinecap="round" fill="none" />
      {glow || active ? (
        <Path d={d(0)} stroke={glow ? FREE : lighten(color, 0.3)} strokeOpacity={glow ? 0.45 : 0.5} strokeWidth={T + 0.14} strokeLinecap="round" fill="none" />
      ) : null}
      <Wire d={d} color={c} cap="round" />
      {kind === 'turn'
        ? [-0.22, 0, 0.22].map((o) => {
            const p = pt(R - T * 0.32, back + o);
            const q = pt(R + T * 0.32, back + o);
            return <Line key={o} x1={p.x} y1={p.y} x2={q.x} y2={q.y} stroke={darken(c, 0.35)} strokeOpacity={0.45} strokeWidth={0.026} strokeLinecap="round" />;
          })
        : null}
      {kind === 'driven' ? <Path d={d(0)} stroke="#FFFFFF" strokeOpacity={0.8} strokeWidth={0.04} strokeDasharray="0.05 0.08" strokeLinecap="round" fill="none" /> : null}
      {kind === 'bolted'
        ? [back - 1.2, back + 1.2].map((s) => {
            const p = pt(R, s);
            return (
              <G key={s}>
                <Circle cx={p.x} cy={p.y} r={T * 0.32} fill={darken(BOLT, 0.3)} />
                <Line x1={p.x - 0.035} y1={p.y} x2={p.x + 0.035} y2={p.y} stroke={lighten(BOLT, 0.5)} strokeWidth={0.02} strokeLinecap="round" />
              </G>
            );
          })
        : null}
    </Svg>
  );
});

/** Small wire segment of the over-ring at a crossing, so interlocked rings look woven. */
const PatchArt = memo(function PatchArt({ slot, color, size }: { slot: number; color: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Wire d={(dr) => arc(1 + dr, slot - PATCH, slot + PATCH)} color={color} cap="butt" />
    </Svg>
  );
});

/** Tab of a big ring that its nested small ring hangs on (turns with the big ring). */
const TabArt = memo(function TabArt({ slot, color, size }: { slot: number; color: string; size: number }) {
  const a = pt(1 - T / 2, slot);
  const b = pt(R_SMALL, slot);
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={darken(color, 0.3)} strokeWidth={0.1} strokeLinecap="round" />
      <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={0.065} strokeLinecap="round" />
      <Circle cx={b.x} cy={b.y} r={0.1} fill={darken(color, 0.3)} />
      <Circle cx={b.x} cy={b.y} r={0.075} fill={color} />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Board geometry & static layers                                      */
/* ------------------------------------------------------------------ */

type Geom = { k: number; w: number; h: number; cx: number[]; cy: number[]; vb: string };

function makeGeom(level: Level, maxW: number, maxH: number): Geom {
  const pad = 1.32;
  const minX = Math.min(...level.rings.map((r) => r.x)) - pad;
  const maxX = Math.max(...level.rings.map((r) => r.x)) + pad;
  const minY = Math.min(...level.rings.map((r) => r.y)) - pad;
  const maxY = Math.max(...level.rings.map((r) => r.y)) + pad;
  const k = Math.min(maxW / (maxX - minX), maxH / (maxY - minY), 96);
  const w = maxW;
  const h = Math.max((maxY - minY) * k, 200);
  const ox = w / 2 - ((minX + maxX) / 2) * k;
  const oy = h / 2 - ((minY + maxY) / 2) * k;
  return {
    k,
    w,
    h,
    cx: level.rings.map((r) => ox + r.x * k),
    cy: level.rings.map((r) => oy + r.y * k),
    vb: `${-ox / k} ${-oy / k} ${w / k} ${h / k}`,
  };
}

/** Ticks and gear couplings, under the rings. */
const Under = memo(function Under({ level, g, removedKey, ui }: { level: Level; g: Geom; removedKey: string; ui: Ui }) {
  const removed = removedKey.split('').map((c) => c === '1');
  return (
    <Svg width={g.w} height={g.h} viewBox={g.vb} style={StyleSheet.absoluteFill}>
      {level.rings.map((r, i) =>
        r.small || removed[i]
          ? null
          : Array.from({ length: N }, (_, s) => {
              const p = pt(1 + T / 2 + 0.1, s, r.x, r.y);
              return <Circle key={`t${i}_${s}`} cx={p.x} cy={p.y} r={0.025} fill={ui.tick} />;
            }),
      )}
      {(level.couples ?? []).map(([a, b, kk], i) => {
        if (removed[a] || removed[b]) return null;
        const pa = level.rings[a];
        const pb = level.rings[b];
        const mx = (pa.x + pb.x) / 2;
        const my = (pa.y + pb.y) / 2;
        const ang = (Math.atan2(pb.y - pa.y, pb.x - pa.x) * 180) / Math.PI;
        return (
          <G key={`c${i}`}>
            <Line x1={pa.x} y1={pa.y} x2={pb.x} y2={pb.y} stroke={ui.ink} strokeOpacity={0.25} strokeWidth={0.035} strokeDasharray="0.09 0.08" strokeLinecap="round" />
            <G transform={`translate(${mx} ${my}) rotate(${ang})`}>
              <Circle r={0.19} fill={ui.badge} stroke={ui.ink} strokeOpacity={0.3} strokeWidth={0.025} />
              <Path d="M-0.09 -0.045 L0.07 -0.045 M0.03 -0.085 L0.08 -0.045 L0.03 -0.005" stroke={ui.ink} strokeWidth={0.026} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              {kk > 0 ? (
                <Path d="M-0.09 0.045 L0.07 0.045 M0.03 0.005 L0.08 0.045 L0.03 0.085" stroke={ui.ink} strokeWidth={0.026} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              ) : (
                <Path d="M0.09 0.045 L-0.07 0.045 M-0.03 0.005 L-0.08 0.045 L-0.03 0.085" stroke={ui.ink} strokeWidth={0.026} strokeLinecap="round" strokeLinejoin="round" fill="none" />
              )}
            </G>
          </G>
        );
      })}
    </Svg>
  );
});

/** Board pins (on top of the rings). `litKey` marks pins currently inside their ring's gap. */
const Pins = memo(function Pins({ level, g, removedKey, litKey, ui }: { level: Level; g: Geom; removedKey: string; litKey: string; ui: Ui }) {
  const lit = new Set(litKey.split(','));
  return (
    <Svg width={g.w} height={g.h} viewBox={g.vb} style={StyleSheet.absoluteFill}>
      {level.rings.map((r, i) =>
        removedKey[i] === '1'
          ? null
          : (r.pins ?? []).map((p) => {
              const s = pt(1, p, r.x, r.y);
              const on = lit.has(`${i}:${p}`);
              return (
                <G key={`p${i}_${p}`}>
                  {on ? <Circle cx={s.x} cy={s.y} r={0.21} fill={FREE} opacity={0.35} /> : null}
                  <Circle cx={s.x + 0.02} cy={s.y + 0.04} r={0.12} fill={ui.shadow} opacity={0.16} />
                  <Circle cx={s.x} cy={s.y} r={0.12} fill={on ? '#3E9B58' : ui.pin} />
                  <Circle cx={s.x - 0.035} cy={s.y - 0.04} r={0.035} fill={ui.pinHi} opacity={0.5} />
                </G>
              );
            }),
      )}
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Board (keyed per level + attempt)                                   */
/* ------------------------------------------------------------------ */

type RingAnim = { rot: Animated.Value; shake: Animated.Value; tx: Animated.Value; ty: Animated.Value; op: Animated.Value; rotate: Animated.AnimatedInterpolation<string> };
type Drag = { ring: number; group: [number, number][]; last: number; accum: number; snap: number };
/** A touch waiting for the board's page offset (measured at every touch start). */
type Touch = { id: number; x0: number; y0: number; x: number; y: number; ended: boolean; off: { x: number; y: number } | null };
type Preview = { state: State; freeing: boolean[] } | null;

function Board({
  level,
  stage,
  maxW,
  maxH,
  paused,
  ui,
  onWin,
  onToast,
}: {
  level: Level;
  stage: number;
  maxW: number;
  maxH: number;
  paused: boolean;
  ui: Ui;
  onWin: (moves: number) => void;
  onToast: (text: string, color?: string) => void;
}) {
  const g = useMemo(() => makeGeom(level, maxW, maxH), [level, maxW, maxH]);
  const size = E * 2 * g.k;
  const colorsOf = useMemo(() => level.rings.map((_, i) => ringColor(level, i)), [level]);
  const outer = useMemo(() => outerOf(level), [level]);
  const patches = useMemo(() => (level.links ?? []).flatMap((l) => crossings(level, l).map((c) => ({ ring: c.over, slot: c.overSlot }))), [level]);

  const [view, setView] = useState(() => ({ state: initialState(level), hist: [] as State[] }));
  const [preview, setPreview] = useState<Preview>(null);
  const [active, setActive] = useState<number[]>([]);

  const [anims] = useState(() => {
    const s0 = initialState(level);
    const list: RingAnim[] = s0.rot.map((r) => {
      const rot = new Animated.Value(r);
      const shake = new Animated.Value(0);
      const rotate = Animated.add(rot, shake).interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 / N}deg`] });
      return { rot, shake, tx: new Animated.Value(0), ty: new Animated.Value(0), op: new Animated.Value(1), rotate };
    });
    // Weave patch visibility: hidden whenever the over-ring's gap passes the crossing.
    const patchOp = (level.links ?? []).flatMap((l) =>
      crossings(level, l).map((c) => {
        const d = level.rings[c.over];
        const lo = gapOf(d) - 1 + gapH(d) + capSlots(d) + PATCH;
        const hi = N - gapH(d) - capSlots(d) - PATCH;
        const m = Animated.modulo(Animated.add(Animated.multiply(list[c.over].rot, -1), c.overSlot + N * 1000), N);
        const vis = m.interpolate({ inputRange: [0, lo - 0.1, lo, hi, hi + 0.1, N], outputRange: [0, 0, 1, 1, 0, 0], extrapolate: 'clamp' });
        return Animated.multiply(vis, list[c.over].op);
      }),
    );
    return { list, patchOp };
  });

  /** Unwrapped displayed rotation per ring (steps); always ≡ the logical rot mod N. */
  const disp = useRef<number[]>([...view.state.rot]);
  const stateRef = useRef(view.state);
  const histRef = useRef<State[]>([]);
  const drag = useRef<Drag | null>(null);
  const touch = useRef<Touch | null>(null);
  const touchSeq = useRef(0);
  const boardRef = useRef<ComponentRef<typeof View>>(null);
  const pending = useRef(0);
  const busyUntil = useRef(0);
  const won = useRef(false);
  const alive = useRef(true);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const cb = useRef({ onWin, onToast });
  cb.current = { onWin, onToast };

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const busy = () => pending.current > 0 && Date.now() < busyUntil.current;

  const commit = (state: State, hist: State[]) => {
    stateRef.current = state;
    histRef.current = hist;
    setView({ state, hist });
  };

  /** Nearest ring wire to a board point (px), or -1. */
  const pick = (x: number, y: number) => {
    const s = stateRef.current;
    let best = -1;
    let bestD = Infinity;
    const tol = Math.max(0.42, 24 / g.k);
    level.rings.forEach((def, i) => {
      if (s.removed[i]) return;
      const R = radiusOf(def);
      const d = Math.hypot(x - g.cx[i], y - g.cy[i]) / g.k;
      if (d < R * 0.25) return;
      const off = Math.abs(d - R);
      if (off <= tol && off < bestD) {
        bestD = off;
        best = i;
      }
    });
    return best;
  };

  const shake = (rings: number[]) => {
    for (const r of rings) {
      const v = anims.list[r].shake;
      v.stopAnimation();
      v.setValue(0);
      Animated.sequence([
        Animated.timing(v, { toValue: 0.14, duration: 45, useNativeDriver: true }),
        Animated.timing(v, { toValue: -0.12, duration: 70, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0.06, duration: 60, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 50, useNativeDriver: true }),
      ]).start();
    }
  };

  const begin = (x: number, y: number) => {
    const ring = pick(x, y);
    if (ring < 0) return;
    const s = stateRef.current;
    const check = turnCheck(level, s, ring);
    if (check !== 'ok') {
      shake([ring]);
      haptics.warning();
      playSound('error', { volume: 0.25, throttleMs: 300 });
      if (check === 'nogrip') cb.current.onToast('No grip — turn a ring geared to it', ui.ink);
      else if (kindOf(level.rings[ring]) === 'bolted') cb.current.onToast('Bolted — it never turns', ui.ink);
      else cb.current.onToast('Jammed by a bolted ring', ui.ink);
      return;
    }
    const grp = [...group(level, s, ring).entries()];
    for (const [r] of grp) {
      anims.list[r].rot.stopAnimation();
      anims.list[r].rot.setValue(disp.current[r]);
    }
    drag.current = { ring, group: grp, last: Math.atan2(y - g.cy[ring], x - g.cx[ring]), accum: 0, snap: 0 };
    setActive(grp.map(([r]) => r));
    haptics.light();
  };

  const move = (x: number, y: number) => {
    const dr = drag.current;
    if (!dr) return;
    const vx = x - g.cx[dr.ring];
    const vy = y - g.cy[dr.ring];
    if (Math.hypot(vx, vy) < radiusOf(level.rings[dr.ring]) * g.k * 0.25) return; // unstable angle near the centre
    const a = Math.atan2(vy, vx);
    dr.accum += unwrapDelta(a - dr.last);
    dr.last = a;
    const steps = angleToSteps(dr.accum);
    for (const [r, f] of dr.group) anims.list[r].rot.setValue(disp.current[r] + f * steps);
    const snap = snapSteps(steps);
    if (snap !== dr.snap) {
      dr.snap = snap;
      haptics.select();
      playSound('tap', { volume: 0.14, throttleMs: 40 });
      const s = stateRef.current;
      const res = mod(snap) === 0 ? null : applyTurn(level, s, dr.ring, snap);
      setPreview(res ? { state: res.state, freeing: res.state.removed.map((rm, i) => rm && !s.removed[i]) } : null);
    }
  };

  const releaseRings = (waves: number[][], s: State) => {
    let count = 0;
    waves.forEach((wave, wi) => {
      wave.forEach((r) => {
        count++;
        const def = level.rings[r];
        const v = dirVec(s.rot[r] + (gapOf(def) - 1) / 2);
        const dist = 1.5 * g.k;
        const a = anims.list[r];
        Animated.sequence([
          Animated.delay(SNAP_MS + wi * WAVE_GAP),
          Animated.parallel([
            Animated.timing(a.tx, { toValue: -v.x * dist, duration: FREE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
            Animated.timing(a.ty, { toValue: -v.y * dist, duration: FREE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
            Animated.timing(a.op, { toValue: 0, duration: FREE_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }),
          ]),
        ]).start(() => {
          // Runs whether the animation finished or was interrupted — never leaves input locked.
          pending.current = Math.max(0, pending.current - 1);
          if (pending.current === 0 && alive.current && !won.current && isWon(stateRef.current)) {
            won.current = true;
            cb.current.onWin(histRef.current.length);
          }
        });
      });
    });
    pending.current += count;
    busyUntil.current = Date.now() + SNAP_MS + waves.length * WAVE_GAP + FREE_MS + 600;
  };

  const end = () => {
    const dr = drag.current;
    drag.current = null;
    if (!dr) return;
    setActive([]);
    setPreview(null);
    const snap = snapSteps(angleToSteps(dr.accum));
    for (const [r, f] of dr.group) {
      disp.current[r] += f * snap;
      Animated.timing(anims.list[r].rot, { toValue: disp.current[r], duration: SNAP_MS, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
    }
    if (mod(snap) === 0) return; // back where it started: not a move
    const prev = stateRef.current;
    const res = applyTurn(level, prev, dr.ring, snap);
    if (!res) return; // cannot happen: the turn was checked on grab and the state hasn't changed
    commit(res.state, [...histRef.current, prev]);
    if (res.waves.length) {
      haptics.success();
      playSound('whoosh', { volume: 0.45, throttleMs: 90 });
      releaseRings(res.waves, res.state);
    } else {
      haptics.light();
    }
  };

  const undo = () => {
    if (busy() || won.current || drag.current || !histRef.current.length) return;
    const hist = histRef.current.slice(0, -1);
    const prev = histRef.current[histRef.current.length - 1];
    const cur = stateRef.current;
    level.rings.forEach((_, i) => {
      const a = anims.list[i];
      if (cur.removed[i] && !prev.removed[i]) {
        a.tx.stopAnimation();
        a.ty.stopAnimation();
        a.op.stopAnimation();
        a.tx.setValue(0);
        a.ty.setValue(0);
        a.op.setValue(0);
        Animated.timing(a.op, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      }
      let delta = mod(prev.rot[i] - mod(Math.round(disp.current[i])));
      if (delta > N / 2) delta -= N;
      if (delta !== 0) {
        disp.current[i] += delta;
        Animated.timing(a.rot, { toValue: disp.current[i], duration: 200, easing: Easing.out(Easing.quad), useNativeDriver: true }).start();
      }
    });
    commit(prev, hist);
    haptics.select();
    playSound('tap', { volume: 0.2 });
  };

  /** Starts a touch: measure the board's page offset first, then pick and track. */
  const grant = (e: GestureResponderEvent) => {
    drag.current = null;
    if (busy() || won.current || pausedRef.current) {
      touch.current = null;
      return;
    }
    const id = ++touchSeq.current;
    const { pageX, pageY } = e.nativeEvent;
    touch.current = { id, x0: pageX, y0: pageY, x: pageX, y: pageY, ended: false, off: null };
    const node = boardRef.current;
    if (!node) return;
    // Page coordinates minus the board's page offset (never locationX, which iOS may report relative
    // to a child view). Measured on every touch, so screen transitions can't leave a stale offset.
    node.measure((_x, _y, _w, _h, px, py) => {
      const t = touch.current;
      if (!t || t.id !== id || t.ended || !alive.current) return;
      if (!Number.isFinite(px) || !Number.isFinite(py)) return;
      t.off = { x: px, y: py };
      begin(t.x0 - px, t.y0 - py);
      if (drag.current) move(t.x - px, t.y - py); // catch up with movement made while measuring
    });
  };

  const api = useRef({ grant, move: (_e: GestureResponderEvent) => {}, end: () => {} });
  api.current = {
    grant,
    move: (e) => {
      const t = touch.current;
      if (!t) return;
      t.x = e.nativeEvent.pageX;
      t.y = e.nativeEvent.pageY;
      if (t.off && drag.current) move(t.x - t.off.x, t.y - t.off.y);
    },
    end: () => {
      if (touch.current) touch.current.ended = true;
      touch.current = null;
      end();
    },
  };

  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onShouldBlockNativeResponder: () => true,
      onPanResponderGrant: (e) => api.current.grant(e),
      onPanResponderMove: (e) => api.current.move(e),
      onPanResponderRelease: () => api.current.end(),
      onPanResponderTerminate: () => api.current.end(),
    }),
  );

  const s = view.state;
  const shown = preview?.state ?? s;
  const moves = view.hist.length;
  const freed = s.removed.filter(Boolean).length;
  const removedKey = s.removed.map((r) => (r ? '1' : '0')).join('');
  const all = contacts(level);
  const litKey = level.rings
    .flatMap((r, i) => (r.pins ?? []).filter((p) => !s.removed[i] && all[i].some((c) => c.by < 0 && c.slot === mod(p) && (shown.removed[i] || contactCovered(level, shown, i, c)))).map((p) => `${i}:${p}`))
    .join(',');
  const sprite = (i: number) => ({ position: 'absolute' as const, left: g.cx[i] - size / 2, top: g.cy[i] - size / 2, width: size, height: size });
  const moved = (i: number) => {
    const a = anims.list[i];
    return { opacity: a.op, transform: [{ translateX: a.tx }, { translateY: a.ty }] };
  };
  const turned = (i: number) => {
    const a = anims.list[i];
    return { opacity: a.op, transform: [{ translateX: a.tx }, { translateY: a.ty }, { rotate: a.rotate }] };
  };
  // Big rings first so nested small rings sit inside, on top.
  const order = level.rings.map((_, i) => i).sort((a, b) => Number(!!level.rings[a].small) - Number(!!level.rings[b].small));

  return (
    <View style={{ width: g.w }}>
      <StageHud
        stage={stage}
        progress={freed / level.rings.length}
        right={
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <PressableScale onPress={undo} accessibilityLabel="Undo move" style={[styles.pill, { backgroundColor: ui.pill, opacity: moves ? 1 : 0.4 }]}>
              <Text style={[styles.pillGlyph, { color: ui.ink }]}>↶</Text>
            </PressableScale>
            <View style={[styles.pill, { backgroundColor: ui.pill }]}>
              <Text style={[styles.moveNum, { color: moves > level.par ? '#D08A5A' : ui.ink }]}>{moves}</Text>
              <Text style={[styles.moveLbl, { color: ui.soft }]}>PAR {level.par}</Text>
            </View>
          </View>
        }
      />
      <View
        ref={boardRef}
        collapsable={false}
        style={[styles.board, { width: g.w, height: g.h, backgroundColor: ui.board, borderColor: ui.edge }]}
        {...pan.panHandlers}
      >
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Under level={level} g={g} removedKey={removedKey} ui={ui} />
        </View>
        {order.map((i) => (
          <Animated.View key={`r${i}`} pointerEvents="none" style={[sprite(i), turned(i)]}>
            <RingArt
              def={level.rings[i]}
              color={colorsOf[i]}
              size={size}
              glow={!!preview?.freeing[i]}
              active={active.includes(i)}
              shadow={ui.shadow}
            />
          </Animated.View>
        ))}
        {patches.map((p, j) => (
          <Animated.View key={`w${j}`} pointerEvents="none" style={[sprite(p.ring), moved(p.ring), { opacity: anims.patchOp[j] }]}>
            <PatchArt slot={p.slot} color={preview?.freeing[p.ring] ? FREE : colorsOf[p.ring]} size={size} />
          </Animated.View>
        ))}
        {outer.map((o, i) =>
          o < 0 ? null : (
            <Animated.View key={`tab${o}`} pointerEvents="none" style={[sprite(o), turned(o)]}>
              <TabArt slot={level.rings[o].tab ?? 0} color={preview?.freeing[i] ? FREE : colorsOf[o]} size={size} />
            </Animated.View>
          ),
        )}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Pins level={level} g={g} removedKey={removedKey} litKey={litKey} ui={ui} />
        </View>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function RingsGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const ui = UI[useThemeMode()];
  const { width, height } = useWindowDimensions();
  const [level, setLevel] = useState(() => Math.max(0, Math.min(initialLevel ?? progress.level, LEVELS.length - 1)));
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

  const boardW = Math.max(260, Math.min(width - 24, 560));
  const boardH = Math.max(240, height - 320);

  return (
    <GameScreen
      bg={ui.screen}
      header={
        <GameHeader
          title="Rings"
          subtitle={`${level + 1}. ${def.name}`}
          right={<IconPill glyph="↻" label="Restart level" onPress={restart} />}
          help={HELP_LINKRINGS}
          onHelpToggle={setPaused}
        />
      }
    >
      <Stack.Screen options={{ gestureEnabled: false }} />
      <View style={{ alignItems: 'center', marginTop: 4 }}>
        <Board
          key={`${level}:${attempt}`}
          level={def}
          stage={level + 1}
          maxW={boardW}
          maxH={boardH}
          paused={paused || result !== null}
          ui={ui}
          onWin={onWin}
          onToast={toast.show}
        />
        <Text style={[styles.hint, { color: ui.soft }]}>{def.hint ?? 'Turn each ring until its gap covers everything holding it.'}</Text>
      </View>
      {toast.node}

      <ResultOverlay
        visible={result !== null}
        kind="win"
        title={result && result.stars === 3 ? 'Perfectly untangled' : 'All rings free'}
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
  board: {
    marginTop: 6,
    borderRadius: radius.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  pill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.pill,
  },
  pillGlyph: { fontWeight: '900', fontSize: 17 },
  moveNum: { fontWeight: '800', fontSize: 17 },
  moveLbl: { fontWeight: '700', fontSize: 10, letterSpacing: 0.5 },
  hint: {
    marginTop: 14,
    marginHorizontal: 24,
    textAlign: 'center',
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 18,
  },
});
