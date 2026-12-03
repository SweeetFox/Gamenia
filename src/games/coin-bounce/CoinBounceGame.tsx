import { memo, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, AppState, Easing, StyleSheet, Text, useWindowDimensions, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GameHeader, GameScreen, PressableScale, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StagePill } from '@/design/hud';
import { playSound } from '@/design/sound';
import { colors, darken, lighten } from '@/design/theme';
import { useGameLoop } from '@/design/useGameLoop';
import type { GameProps } from '@/games';
import { getProgress, recordPlay, recordWin, updateProgress } from '@/storage/store';
import {
  MAX_COINS,
  MAX_PAD,
  MAX_WHEEL,
  buyCoin,
  buyPad,
  buyWheel,
  canBuyCoin,
  canBuyPad,
  canBuyWheel,
  canMerge,
  coinCost,
  createGame,
  fmtCash,
  gemBonus,
  merge,
  mergeCost,
  mergeableTier,
  nextUnlockLevel,
  padCost,
  parseSave,
  stageThreshold,
  stepGame,
  tap,
  toSave,
  unlocksFor,
  wheelCost,
  wheelMult,
  type Game,
} from './economy';
import { HELP_COINBOUNCE } from './help';
import { CHUTE_VALUES, CHUTE_X, DISPENSER, H, LIVE, QUEUED, TIERS, TUBE, TUBE_X, W, buildLayout, tubePoint, type Disc } from './physics';

const ID = 'coinbounce';
/** SVG viewBox around the chamber: room for the metal frame, hopper and the return tube on the right. */
const VB = { x: -20, y: -30, w: W + 50, h: H + 44 };
const ACCENTS = ['#2EF2FF', '#FF4FD8', '#7CFF4F', '#FFB02E', '#9D8BFF', '#FF5470', '#3DFFB8'];
const accentFor = (stage: number) => ACCENTS[(stage - 1) % ACCENTS.length];
const POP_CAP = 14;
const SAVE_MS = 2500;

/* ------------------------------------------------------------------ */
/* Visual effects (mutable, pooled; lives beside the game object)      */
/* ------------------------------------------------------------------ */

type Pop = { active: boolean; x: number; y: number; t0: number; amount: number; el: number; text: string; color: string };
type Fx = {
  pops: Pop[];
  bursts: { x: number; y: number; t0: number; color: string }[];
  ripples: { x: number; y: number; t0: number }[];
};

const makeFx = (): Fx => ({
  pops: Array.from({ length: POP_CAP }, () => ({ active: false, x: 0, y: 0, t0: 0, amount: 0, el: 0, text: '', color: '#fff' })),
  bursts: [],
  ripples: [],
});

function spawnPop(fx: Fx, now: number, x: number, y: number, amount: number, el: number, text: string | null, color: string) {
  // Coalesce rapid hits on the same element into one growing pop-up.
  if (text === null) {
    for (const p of fx.pops) {
      if (p.active && p.el === el && now - p.t0 < 0.3) {
        p.amount += amount;
        p.text = `+$${fmtCash(p.amount)}`;
        return;
      }
    }
  }
  let slot = fx.pops.find((p) => !p.active);
  if (!slot) slot = fx.pops.reduce((a, b) => (a.t0 <= b.t0 ? a : b));
  slot.active = true;
  slot.x = x;
  slot.y = y;
  slot.t0 = now;
  slot.amount = amount;
  slot.el = el;
  slot.text = text ?? `+$${fmtCash(amount)}`;
  slot.color = color;
}

function addRipple(fx: Fx, x: number, y: number, now: number) {
  if (fx.ripples.length >= 4) fx.ripples.shift();
  fx.ripples.push({ x, y, t0: now });
}

function addBurst(fx: Fx, x: number, y: number, now: number, color: string) {
  if (fx.bursts.length >= 4) fx.bursts.shift();
  fx.bursts.push({ x, y, t0: now, color });
}

/**
 * One animation frame: advances the simulation, turns its hit events into pooled pop-ups and prunes
 * expired effects. Returns true when a pad / bumper was hit (for the throttled bounce sound).
 */
function frameStep(game: Game, fx: Fx, dt: number, accent: string): boolean {
  stepGame(game, dt);
  const w = game.world;
  let hit = false;
  for (const h of w.hits) {
    if (h.kind === 0) {
      hit = true;
      spawnPop(fx, w.time, h.x, h.y - 8, h.amount, h.el, null, '#FFE66B');
    } else if (h.kind === 1) {
      spawnPop(fx, w.time, h.x, h.y - 10, h.amount, h.el, null, accent);
    } else {
      spawnPop(fx, w.time, h.x, h.y - 10, 0, h.el, `×${w.wheelMult}`, '#FFC93C');
    }
  }
  w.hits.length = 0;
  pruneFx(fx, w.time);
  return hit;
}

/** Drops expired effects (called from the frame loop, never during render). */
function pruneFx(fx: Fx, now: number) {
  fx.ripples = fx.ripples.filter((r) => now - r.t0 < 0.45);
  fx.bursts = fx.bursts.filter((b) => now - b.t0 < 0.7);
  for (const p of fx.pops) if (p.active && (now - p.t0 > 0.85 || now < p.t0)) p.active = false;
}

/* ------------------------------------------------------------------ */
/* Static machine art (re-renders only when the layout / accent change) */
/* ------------------------------------------------------------------ */

const WELL_PATH = `M0 0 H${W} V320 L${CHUTE_X[3]} 400 V${H} H${CHUTE_X[0]} V400 L0 320 Z`;
const TUBE_PATH = `M${W / 2} ${H + 4} H${TUBE_X} V-11 H${DISPENSER.x}`;

function rivets(): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const x0 = VB.x + 8;
  const x1 = VB.x + VB.w - 8;
  const y0 = VB.y + 8;
  const y1 = VB.y + VB.h - 8;
  for (let i = 0; i <= 6; i++) {
    const y = y0 + ((y1 - y0) * i) / 6;
    out.push({ x: x0, y }, { x: x1, y });
  }
  for (const x of [x0 + 40, x1 - 40]) out.push({ x, y: y0 }, { x, y: y1 });
  return out;
}
const RIVETS = rivets();

const StaticArt = memo(function StaticArt({ unlocks, accent, pw, ph }: { unlocks: number; accent: string; pw: number; ph: number }) {
  const layout = useMemo(() => buildLayout(unlocks), [unlocks]);
  return (
    <Svg width={pw} height={ph} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}>
      <Defs>
        <LinearGradient id="cbMetal" x1="0" y1="0" x2="1" y2="0.15">
          <Stop offset="0" stopColor="#7F8998" />
          <Stop offset="0.18" stopColor="#C3CBD6" />
          <Stop offset="0.36" stopColor="#8E98A7" />
          <Stop offset="0.55" stopColor="#B7C0CC" />
          <Stop offset="0.75" stopColor="#848E9D" />
          <Stop offset="1" stopColor="#A9B2BF" />
        </LinearGradient>
        <LinearGradient id="cbWell" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#141B2B" />
          <Stop offset="0.6" stopColor="#0E1422" />
          <Stop offset="1" stopColor="#090D17" />
        </LinearGradient>
        <RadialGradient id="cbRivet" cx="0.35" cy="0.3" r="0.8">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.5" stopColor="#B8C1CD" />
          <Stop offset="1" stopColor="#5A6372" />
        </RadialGradient>
        <RadialGradient id="cbBumper" cx="0.4" cy="0.35" r="0.7">
          <Stop offset="0" stopColor={lighten(accent, 0.55)} />
          <Stop offset="0.55" stopColor={darken(accent, 0.35)} />
          <Stop offset="1" stopColor={darken(accent, 0.7)} />
        </RadialGradient>
      </Defs>

      {/* Brushed-metal cabinet */}
      <Rect x={VB.x + 1} y={VB.y + 1} width={VB.w - 2} height={VB.h - 2} rx={16} fill="url(#cbMetal)" stroke="#3C4450" strokeWidth={2} />
      {Array.from({ length: 22 }, (_, i) => (
        <Line
          key={`br${i}`}
          x1={VB.x + 4}
          x2={VB.x + VB.w - 4}
          y1={VB.y + 6 + i * (VB.h / 22)}
          y2={VB.y + 6 + i * (VB.h / 22)}
          stroke={i % 2 ? '#FFFFFF' : '#000000'}
          strokeOpacity={0.06}
          strokeWidth={1}
        />
      ))}
      {RIVETS.map((r, i) => (
        <G key={`rv${i}`}>
          <Circle cx={r.x} cy={r.y + 0.6} r={3.3} fill="#2E3540" opacity={0.6} />
          <Circle cx={r.x} cy={r.y} r={3} fill="url(#cbRivet)" />
        </G>
      ))}

      {/* Return tube (glass) */}
      <Path d={TUBE_PATH} stroke="#20262F" strokeWidth={15} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Path d={TUBE_PATH} stroke="#0C111B" strokeWidth={12} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <Path d={TUBE_PATH} stroke={accent} strokeOpacity={0.22} strokeWidth={2} fill="none" strokeLinejoin="round" />

      {/* Chamber well */}
      <Path d={WELL_PATH} fill="url(#cbWell)" />
      {Array.from({ length: 9 }, (_, i) => (
        <Line key={`gl${i}`} x1={(W / 10) * (i + 1)} x2={(W / 10) * (i + 1)} y1={4} y2={300} stroke={accent} strokeOpacity={0.05} strokeWidth={1} />
      ))}
      <Path d={WELL_PATH} fill="none" stroke={accent} strokeOpacity={0.35} strokeWidth={4} />

      {/* Chutes */}
      {[0, 1, 2].map((i) => {
        const x0 = CHUTE_X[i];
        const x1 = CHUTE_X[i + 1];
        return (
          <G key={`ch${i}`}>
            <Rect x={x0 + 3} y={418} width={x1 - x0 - 6} height={H - 418} fill={accent} opacity={i === 1 ? 0.2 : 0.1} />
            <SvgText x={(x0 + x1) / 2} y={448} fontSize={14} fontWeight="900" fill={accent} fillOpacity={0.85} textAnchor="middle">
              {`+${CHUTE_VALUES[i]}`}
            </SvgText>
          </G>
        );
      })}

      {/* Walls */}
      {layout.segs
        .filter((s) => s.kind === 'wall')
        .map((s) => (
          <G key={`w${s.id}`}>
            <Line x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke="#252B36" strokeWidth={7} strokeLinecap="round" />
            <Line x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke="#B3BDCA" strokeWidth={3} strokeLinecap="round" />
          </G>
        ))}

      {/* Spring pads with coil springs underneath */}
      {layout.segs
        .filter((s) => s.kind === 'pad')
        .map((s) => {
          const len = Math.sqrt(s.len2);
          let nx = s.dy / len;
          let ny = -s.dx / len;
          if (ny > 0) {
            nx = -nx;
            ny = -ny;
          }
          const springs = [0.25, 0.75].map((f) => {
            const px = s.ax + s.dx * f;
            const py = s.ay + s.dy * f;
            const tx = s.dx / len;
            const ty = s.dy / len;
            let d = `M${px} ${py}`;
            for (let k = 1; k <= 4; k++) {
              const side = k % 2 ? 3 : -3;
              d += ` L${px - nx * k * 2.6 + tx * side} ${py - ny * k * 2.6 + ty * side}`;
            }
            return d;
          });
          return (
            <G key={`p${s.id}`}>
              {springs.map((d, i) => (
                <Path key={i} d={d} stroke="#9AA5B4" strokeWidth={1.6} fill="none" />
              ))}
              <Line x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke={accent} strokeOpacity={0.25} strokeWidth={13} strokeLinecap="round" />
              <Line x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke="#161B26" strokeWidth={8} strokeLinecap="round" />
              <Line x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke={accent} strokeWidth={4} strokeLinecap="round" />
              <Line x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke="#FFFFFF" strokeOpacity={0.85} strokeWidth={1.1} strokeLinecap="round" />
            </G>
          );
        })}

      {/* Bumpers and pegs */}
      {layout.discs.map((d) =>
        d.kind === 'bumper' ? (
          <G key={`d${d.id}`}>
            <Circle cx={d.x} cy={d.y} r={d.r + 4} fill={accent} opacity={0.18} />
            <Circle cx={d.x} cy={d.y} r={d.r} fill="url(#cbBumper)" stroke={accent} strokeWidth={2.4} />
            <Circle cx={d.x} cy={d.y} r={d.r * 0.45} fill="none" stroke="#FFFFFF" strokeOpacity={0.6} strokeWidth={1.2} />
            <Circle cx={d.x - d.r * 0.35} cy={d.y - d.r * 0.4} r={d.r * 0.18} fill="#FFFFFF" opacity={0.8} />
          </G>
        ) : d.kind === 'peg' ? (
          <G key={`d${d.id}`}>
            <Circle cx={d.x} cy={d.y + 1} r={d.r} fill="#000000" opacity={0.4} />
            <Circle cx={d.x} cy={d.y} r={d.r} fill="url(#cbRivet)" stroke="#3A414D" strokeWidth={0.8} />
          </G>
        ) : (
          <Circle key={`d${d.id}`} cx={d.x} cy={d.y} r={d.r + 3.5} fill="#05080F" stroke={accent} strokeOpacity={0.5} strokeWidth={1.5} />
        ),
      )}

      {/* Dispenser hopper */}
      <Path d={`M${DISPENSER.x - 30} -24 H${DISPENSER.x + 30} L${DISPENSER.x + 14} 6 H${DISPENSER.x - 14} Z`} fill="url(#cbMetal)" stroke="#353C48" strokeWidth={2} />
      <Rect x={DISPENSER.x - 13} y={2} width={26} height={6} rx={2} fill="#0A0E16" />
      <Rect x={DISPENSER.x - 22} y={-20} width={44} height={4} rx={2} fill={accent} opacity={0.75} />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Spinning multiplier wheel (native-driven rotation)                  */
/* ------------------------------------------------------------------ */

const Wheel = memo(function Wheel({ disc, scale, mult, accent, paused }: { disc: Disc; scale: number; mult: number; accent: string; paused: boolean }) {
  const [rot] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (paused) return;
    const anim = Animated.loop(Animated.timing(rot, { toValue: 1, duration: 1500, easing: Easing.linear, useNativeDriver: true }));
    anim.start();
    return () => anim.stop();
  }, [paused, rot]);
  const size = disc.r * 2 * scale;
  const dir = disc.spin >= 0 ? 1 : -1;
  const rotate = rot.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${360 * dir}deg`] });
  const left = (disc.x - disc.r - VB.x) * scale;
  const top = (disc.y - disc.r - VB.y) * scale;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top, width: size, height: size }}>
      <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
        <Svg width={size} height={size} viewBox="-1 -1 2 2">
          <Circle r={0.98} fill="#1A2030" stroke="#C9D1DB" strokeWidth={0.08} />
          {Array.from({ length: 8 }, (_, i) => {
            const a0 = (i / 8) * Math.PI * 2;
            const a1 = ((i + 1) / 8) * Math.PI * 2;
            return (
              <Path
                key={i}
                d={`M0 0 L${0.9 * Math.cos(a0)} ${0.9 * Math.sin(a0)} A0.9 0.9 0 0 1 ${0.9 * Math.cos(a1)} ${0.9 * Math.sin(a1)} Z`}
                fill={i % 2 ? accent : '#FFC93C'}
                opacity={i % 2 ? 0.75 : 0.9}
              />
            );
          })}
          <Circle r={0.5} fill="#121826" stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={0.05} />
        </Svg>
      </Animated.View>
      <View style={StyleSheet.absoluteFill}>
        <Text style={[styles.wheelText, { fontSize: Math.max(9, size * 0.3), lineHeight: size }]}>×{mult}</Text>
      </View>
    </View>
  );
});

/* ------------------------------------------------------------------ */
/* Chamber — leaf component that owns the frame loop                   */
/* ------------------------------------------------------------------ */

const COIN_DEFS = (
  <Defs>
    {TIERS.map((t, i) => (
      <RadialGradient key={i} id={`cbCoin${i}`} cx="0.35" cy="0.3" r="0.8">
        <Stop offset="0" stopColor={t.hi} />
        <Stop offset="0.5" stopColor={t.face} />
        <Stop offset="1" stopColor={t.rim} />
      </RadialGradient>
    ))}
  </Defs>
);

type Handlers = { onTick: () => void; onTap: (x: number, y: number) => void };

const Chamber = memo(function Chamber({
  game,
  fx,
  paused,
  unlocks,
  wheelMult: wMult,
  accent,
  width,
  height,
  handlers,
}: {
  game: Game;
  fx: Fx;
  paused: boolean;
  unlocks: number;
  wheelMult: number;
  accent: string;
  width: number;
  height: number;
  handlers: { current: Handlers };
}) {
  const scale = Math.min(width / VB.w, height / VB.h);
  const pw = VB.w * scale;
  const ph = VB.h * scale;
  const tickAcc = useRef(0);
  const wheels = useMemo(() => buildLayout(unlocks).discs.filter((d) => d.kind === 'wheel'), [unlocks]);

  useGameLoop((dt) => {
    if (frameStep(game, fx, dt, accent)) playSound('coin', { volume: 0.18, throttleMs: 110 });
    tickAcc.current += dt;
    if (tickAcc.current >= 0.1) {
      tickAcc.current = 0;
      handlers.current.onTick();
    }
  }, !paused);

  const w = game.world;
  const now = w.time;
  const nodes: ReactNode[] = [];

  // Hit flashes on pads / bumpers / wheels.
  for (const s of w.layout.segs) {
    if (s.kind !== 'pad') continue;
    const age = now - w.flash[s.id];
    if (age < 0.2) {
      nodes.push(
        <Line key={`f${s.id}`} x1={s.ax} y1={s.ay} x2={s.bx} y2={s.by} stroke="#FFFFFF" strokeOpacity={1 - age / 0.2} strokeWidth={9} strokeLinecap="round" />,
      );
    }
  }
  for (const d of w.layout.discs) {
    if (d.kind === 'peg') continue;
    const age = now - w.flash[d.id];
    if (age < 0.25) {
      nodes.push(<Circle key={`f${d.id}`} cx={d.x} cy={d.y} r={d.r + 3 + age * 24} fill="none" stroke={d.kind === 'wheel' ? '#FFC93C' : '#FFFFFF'} strokeOpacity={1 - age / 0.25} strokeWidth={3} />);
    }
  }

  // Coins: in the tube, waiting in the hopper, and in play.
  let queued = 0;
  for (const c of w.coins) {
    if (c.state === TUBE) {
      const p = tubePoint(c.ex, c.t);
      nodes.push(<Circle key={`c${c.id}`} cx={p.x} cy={p.y} r={4.6} fill={`url(#cbCoin${c.tier})`} stroke={TIERS[c.tier].rim} strokeWidth={0.8} />);
    } else if (c.state === QUEUED) {
      if (queued < 4) {
        nodes.push(
          <Circle key={`c${c.id}`} cx={DISPENSER.x - 15 + queued * 10} cy={-10} r={4.4} fill={`url(#cbCoin${c.tier})`} stroke={TIERS[c.tier].rim} strokeWidth={0.8} />,
        );
      }
      queued++;
    }
  }
  for (const c of w.coins) {
    if (c.state !== LIVE) continue;
    const t = TIERS[c.tier];
    nodes.push(
      <G key={`c${c.id}`}>
        {c.mult > 1 ? <Circle cx={c.x} cy={c.y} r={c.r + 2.4} fill="none" stroke="#FFC93C" strokeWidth={1.6} strokeOpacity={0.9} /> : null}
        <Circle cx={c.x} cy={c.y} r={c.r} fill={`url(#cbCoin${c.tier})`} stroke={t.rim} strokeWidth={1.1} />
        <Circle cx={c.x} cy={c.y} r={c.r * 0.6} fill="none" stroke={t.rim} strokeOpacity={0.55} strokeWidth={0.9} />
      </G>,
    );
  }
  if (queued > 4) {
    nodes.push(
      <SvgText key="q" x={DISPENSER.x + 26} y={-6} fontSize={9} fontWeight="900" fill="#FFFFFF" textAnchor="start">
        {`+${queued - 4}`}
      </SvgText>,
    );
  }

  // Tap ripples.
  for (let i = 0; i < fx.ripples.length; i++) {
    const r = fx.ripples[i];
    const k = Math.min(1, (now - r.t0) / 0.45);
    nodes.push(<Circle key={`r${i}`} cx={r.x} cy={r.y} r={10 + k * 75} fill="none" stroke={accent} strokeOpacity={0.8 * (1 - k)} strokeWidth={3 * (1 - k) + 0.5} />);
  }

  // Merge bursts.
  for (let i = 0; i < fx.bursts.length; i++) {
    const b = fx.bursts[i];
    const k = Math.min(1, (now - b.t0) / 0.7);
    const e = 1 - (1 - k) * (1 - k);
    nodes.push(<Circle key={`bR${i}`} cx={b.x} cy={b.y} r={8 + e * 34} fill="none" stroke={b.color} strokeOpacity={1 - k} strokeWidth={3} />);
    for (let j = 0; j < 10; j++) {
      const a = (j / 10) * Math.PI * 2 + i;
      const dist = 6 + e * 44;
      nodes.push(<Circle key={`b${i}-${j}`} cx={b.x + Math.cos(a) * dist} cy={b.y + Math.sin(a) * dist} r={2.6 * (1 - k) + 0.6} fill={j % 2 ? b.color : '#FFFFFF'} opacity={1 - k} />);
    }
  }

  // Floating cash pop-ups (pooled).
  for (let i = 0; i < fx.pops.length; i++) {
    const p = fx.pops[i];
    if (!p.active) continue;
    const age = now - p.t0;
    if (age > 0.85 || age < 0) continue;
    const k = age / 0.85;
    nodes.push(
      <SvgText
        key={`p${i}`}
        x={p.x}
        y={p.y - k * 22}
        fontSize={10}
        fontWeight="900"
        fill={p.color}
        fillOpacity={k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4}
        stroke="#05080F"
        strokeWidth={0.6}
        textAnchor="middle"
      >
        {p.text}
      </SvgText>,
    );
  }

  return (
    <View
      style={{ width: pw, height: ph }}
      onStartShouldSetResponder={() => true}
      onResponderGrant={(e) => {
        const x = e.nativeEvent.locationX / scale + VB.x;
        const y = e.nativeEvent.locationY / scale + VB.y;
        handlers.current.onTap(x, y);
      }}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <StaticArt unlocks={unlocks} accent={accent} pw={pw} ph={ph} />
      </View>
      {wheels.map((d) => (
        <Wheel key={d.id} disc={d} scale={scale} mult={wMult} accent={accent} paused={paused} />
      ))}
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width={pw} height={ph} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}>
          {COIN_DEFS}
          {nodes}
        </Svg>
      </View>
    </View>
  );
});

/* ------------------------------------------------------------------ */
/* HUD + upgrade buttons                                               */
/* ------------------------------------------------------------------ */

type Snap = {
  cash: number;
  stage: number;
  earned: number;
  need: number;
  gems: number;
  pad: number;
  wheel: number;
  coins: number;
  mergeTier: number;
  rate: number;
  canPad: boolean;
  canCoin: boolean;
  canMerge: boolean;
  canWheel: boolean;
};

function makeSnap(g: Game, rate: number): Snap {
  return {
    cash: g.cash,
    stage: g.stage,
    earned: g.stageEarned,
    need: stageThreshold(g.stage),
    gems: g.gems,
    pad: g.pad,
    wheel: g.wheel,
    coins: g.world.coins.length,
    mergeTier: mergeableTier(g),
    rate,
    canPad: canBuyPad(g),
    canCoin: canBuyCoin(g),
    canMerge: canMerge(g),
    canWheel: canBuyWheel(g),
  };
}

/** Below this window width the four upgrades wrap into a 2×2 grid. */
const GRID_BELOW = 340;
const BAR_PAD = 8;
const BAR_GAP = 6;

/**
 * Compact upgrade button with an explicit pixel width (never relies on flex shrinking): icon + short
 * title + one-line sub (auto-shrinks) + cost pill. `label` is the full spoken name.
 */
function UpgradeButton({
  icon,
  title,
  label,
  sub,
  cost,
  enabled,
  maxed,
  color,
  width,
  minHeight,
  onPress,
}: {
  icon: string;
  title: string;
  label: string;
  sub: string;
  cost: string;
  enabled: boolean;
  maxed?: boolean;
  color: string;
  width: number;
  minHeight: number;
  onPress: () => void;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={!enabled}
      haptic="none"
      containerStyle={{ width, minHeight }}
      style={styles.btnInner}
      accessibilityLabel={`${label}, ${sub}, ${maxed ? 'maxed' : `costs ${cost}`}${enabled ? '' : ', not available yet'}`}
    >
      <View style={[styles.btn, { minHeight, borderColor: enabled ? color : '#3A4352' }]}>
        <View style={[styles.btnGlow, { backgroundColor: color, opacity: enabled ? 0.22 : 0 }]} />
        <View style={styles.btnHead}>
          <Text style={styles.btnIcon}>{icon}</Text>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={styles.btnTitle}>
            {title}
          </Text>
        </View>
        <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={styles.btnSub}>
          {sub}
        </Text>
        <View style={[styles.btnCost, { backgroundColor: enabled ? color : '#2A313D' }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={[styles.btnCostText, { color: enabled ? '#0B0F18' : '#8892A2' }]}>
            {maxed ? 'MAX' : cost}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function CoinBounceGame(_props: GameProps) {
  const [game] = useState(() => createGame(parseSave(getProgress(ID).extra)));
  const [fx] = useState(makeFx);
  const rateHist = useRef<number[]>([]);
  const [snap, setSnap] = useState<Snap>(() => makeSnap(game, 0));
  const [helpOpen, setHelpOpen] = useState(false);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active' || AppState.currentState == null);
  const [area, setArea] = useState<{ w: number; h: number } | null>(null);
  const toast = useToast();
  const { width: winW } = useWindowDimensions();
  const paused = helpOpen || !appActive;
  const accent = accentFor(snap.stage);

  const saveNow = () => {
    const data = toSave(game);
    updateProgress(ID, (p) => ({ extra: { ...p.extra, cb: data }, best: Math.max(p.best, game.stage), lastPlayed: Date.now() }));
  };
  const saveRef = useRef(saveNow);
  saveRef.current = saveNow;

  const refreshSnap = () => {
    const h = rateHist.current;
    h.push(game.lifetime);
    if (h.length > 50) h.shift();
    const rate = h.length > 1 ? ((h[h.length - 1] - h[0]) / (h.length - 1)) * 10 : 0;
    setSnap(makeSnap(game, rate));
  };

  const handlers = useRef<Handlers>({ onTick: () => {}, onTap: () => {} });
  handlers.current = {
    onTick: () => {
      while (game.events.length) {
        const e = game.events.shift()!;
        haptics.success();
        playSound('win', { volume: 0.8 });
        toast.show(`Stage ${e.stage}!  +${e.gems} 💎`, darken(accentFor(e.stage), 0.25), 1800);
        recordWin(ID, { score: e.stage });
        saveRef.current();
      }
      refreshSnap();
    },
    onTap: (x, y) => {
      if (paused) return;
      if (x < 0 || x > W || y < 0 || y > H) return;
      const r = tap(game, x, y);
      if (!r) return;
      const now = game.world.time;
      addRipple(fx, x, y, now);
      if (r.bonus > 0) {
        spawnPop(fx, now, x, y - 12, r.bonus, -100, `+$${fmtCash(r.bonus)}`, '#FFFFFF');
        haptics.light();
        playSound('whoosh', { volume: 0.35, throttleMs: 150 });
      } else haptics.select();
    },
  };

  // Persistence: periodic + on unmount + when the app goes to the background.
  useEffect(() => {
    recordPlay(ID);
    const iv = setInterval(() => saveRef.current(), SAVE_MS);
    const sub = AppState.addEventListener('change', (s) => {
      setAppActive(s === 'active');
      if (s !== 'active') saveRef.current();
    });
    return () => {
      clearInterval(iv);
      sub.remove();
      saveRef.current();
    };
  }, []);

  const afterBuy = () => refreshSnap();

  const onPad = () => {
    const r = buyPad(game);
    if (!r) return;
    haptics.medium();
    playSound('coin', { volume: 0.7 });
    if (r.unlocked) {
      haptics.success();
      toast.show('New part installed! 🔩', darken(accent, 0.3));
    }
    afterBuy();
  };
  const onCoin = () => {
    if (!buyCoin(game)) return;
    haptics.light();
    playSound('coin', { volume: 0.8 });
    afterBuy();
  };
  const onMerge = () => {
    const m = merge(game);
    if (!m) return;
    const color = TIERS[m.tier].face;
    const x = m.live ? m.x : DISPENSER.x;
    const y = m.live ? m.y : 14;
    addBurst(fx, x, y, game.world.time, color);
    spawnPop(fx, game.world.time, x, y - 16, 0, -200, `${TIERS[m.tier].name}!`, color);
    haptics.heavy();
    playSound('pop', { volume: 0.9 });
    afterBuy();
  };
  const onWheel = () => {
    if (!buyWheel(game)) return;
    haptics.medium();
    playSound('success', { volume: 0.7 });
    toast.show(`Wheels now ×${wheelMult(game.wheel)}`, darken(accent, 0.3));
    afterBuy();
  };

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!area || Math.abs(area.w - width) > 1 || Math.abs(area.h - height) > 1) setArea({ w: width, h: height });
  };

  const progress = Math.max(0, Math.min(1, snap.earned / snap.need));
  const mt = snap.mergeTier;
  const unlocks = unlocksFor(snap.pad);
  const nextPart = nextUnlockLevel(snap.pad);
  const grid = winW < GRID_BELOW;
  const cols = grid ? 2 : 4;
  const btnW = Math.floor((winW - BAR_PAD * 2 - BAR_GAP * (cols - 1)) / cols);
  const btnH = grid ? 64 : 78;

  return (
    <GameScreen bg={colors.bg} header={<GameHeader title="Coin Bounce" subtitle="Idle coin machine" help={HELP_COINBOUNCE} onHelpToggle={setHelpOpen} />}>
      {/* HUD */}
      <View style={styles.hud}>
        <View style={styles.hudRow}>
          <StagePill stage={snap.stage} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={styles.cash} numberOfLines={1}>
              ${fmtCash(snap.cash)}
            </Text>
            <Text style={styles.rate}>${fmtCash(snap.rate)}/s</Text>
          </View>
          <View style={styles.gemPill}>
            <Text style={styles.gemText}>💎 {snap.gems}</Text>
            <Text style={styles.gemSub}>+{Math.round((gemBonus(snap.gems) - 1) * 100)}%</Text>
          </View>
        </View>
        <View style={styles.bar}>
          <View style={[styles.barFill, { width: `${progress * 100}%`, backgroundColor: accent }]} />
          <Text style={styles.barText} numberOfLines={1}>
            ${fmtCash(snap.earned)} / ${fmtCash(snap.need)} → Stage {snap.stage + 1}
          </Text>
        </View>
      </View>

      {/* Machine */}
      <View style={styles.area} onLayout={onLayout}>
        {area ? (
          <Chamber
            game={game}
            fx={fx}
            paused={paused}
            unlocks={unlocks}
            wheelMult={wheelMult(snap.wheel)}
            accent={accent}
            width={area.w}
            height={area.h}
            handlers={handlers}
          />
        ) : null}
      </View>
      <Text style={[styles.tip, { color: colors.inkSoft }]}>Tap the chamber to boost coins!</Text>

      {/* Upgrades — 4 across on ≥ 340pt, otherwise a 2×2 grid. GameScreen already pads for the home indicator. */}
      <View style={[styles.bottom, grid && styles.bottomGrid]}>
        <UpgradeButton
          icon="⚡"
          title="Pad"
          label={`Enhance Pad${nextPart !== null && snap.pad < MAX_PAD ? `, new part at level ${nextPart}` : ''}`}
          sub={snap.pad >= MAX_PAD ? `Lv ${snap.pad}` : `Lv ${snap.pad} → ${snap.pad + 1}`}
          cost={`$${fmtCash(padCost(snap.pad))}`}
          enabled={snap.canPad}
          maxed={snap.pad >= MAX_PAD}
          color="#2EF2FF"
          width={btnW}
          minHeight={btnH}
          onPress={onPad}
        />
        <UpgradeButton
          icon="🪙"
          title="Coin"
          label="Add Coin"
          sub={`${snap.coins}/${MAX_COINS}`}
          cost={`$${fmtCash(coinCost(game.bought))}`}
          enabled={snap.canCoin}
          maxed={snap.coins >= MAX_COINS}
          color="#FFC93C"
          width={btnW}
          minHeight={btnH}
          onPress={onCoin}
        />
        <UpgradeButton
          icon="✨"
          title="Merge"
          label={mt >= 0 ? `Merge 3 ${TIERS[mt].name} into 1 ${TIERS[mt + 1].name}` : 'Merge, needs 3 coins of the same kind'}
          sub={mt >= 0 ? `3× ${TIERS[mt].name}` : 'Need 3'}
          cost={mt >= 0 ? `$${fmtCash(mergeCost(mt))}` : '—'}
          enabled={snap.canMerge}
          color="#B884FF"
          width={btnW}
          minHeight={btnH}
          onPress={onMerge}
        />
        <UpgradeButton
          icon="🎡"
          title="Wheels"
          label="Upgrade wheels"
          sub={`×${wheelMult(snap.wheel)}${snap.wheel < MAX_WHEEL ? ` → ×${wheelMult(snap.wheel + 1)}` : ''}`}
          cost={`$${fmtCash(wheelCost(snap.wheel))}`}
          enabled={snap.canWheel}
          maxed={snap.wheel >= MAX_WHEEL}
          color="#FF7A45"
          width={btnW}
          minHeight={btnH}
          onPress={onWheel}
        />
      </View>
      {toast.node}
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  hud: {
    marginHorizontal: 10,
    padding: 8,
    paddingBottom: 9,
    borderRadius: 16,
    backgroundColor: '#1A2030',
    borderWidth: 2,
    borderColor: '#5C6676',
    gap: 7,
  },
  hudRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  cash: { color: '#FFE66B', fontSize: 24, fontWeight: '900', letterSpacing: 0.3, fontVariant: ['tabular-nums'] },
  rate: { color: 'rgba(255,255,255,0.6)', fontSize: 11, fontWeight: '800', marginTop: -2 },
  gemPill: {
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  gemText: { color: '#FFFFFF', fontWeight: '900', fontSize: 14 },
  gemSub: { color: '#7CFFB8', fontWeight: '800', fontSize: 10 },
  bar: {
    height: 18,
    borderRadius: 9,
    backgroundColor: '#0A0E16',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.25)',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  barFill: { position: 'absolute', left: 0, top: 0, bottom: 0, opacity: 0.85 },
  barText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
  // flex: 1 + minHeight: 0 lets the machine shrink to whatever the HUD and button bar leave over
  // (the chamber is sized from this view's measured box, so it never pushes the bar off-screen).
  area: { flex: 1, minHeight: 0, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', marginTop: 6, marginHorizontal: 6 },
  tip: { textAlign: 'center', fontSize: 11, fontWeight: '800', marginTop: 2, marginBottom: 4 },
  bottom: { flexDirection: 'row', gap: BAR_GAP, paddingHorizontal: BAR_PAD, flexShrink: 0 },
  bottomGrid: { flexWrap: 'wrap' },
  btnInner: { width: '100%', flexGrow: 1, alignSelf: 'stretch' },
  btn: {
    width: '100%',
    flexGrow: 1,
    alignSelf: 'stretch',
    alignItems: 'stretch',
    justifyContent: 'space-between',
    paddingTop: 6,
    paddingBottom: 6,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 2,
    backgroundColor: '#1A2030',
    overflow: 'hidden',
  },
  btnGlow: { position: 'absolute', left: 0, right: 0, top: 0, height: '45%' },
  btnHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  btnIcon: { fontSize: 15 },
  btnTitle: { flexShrink: 1, color: '#FFFFFF', fontSize: 12, fontWeight: '900' },
  btnSub: { color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: '800', textAlign: 'center', marginTop: 2 },
  btnCost: { marginTop: 4, borderRadius: 8, paddingVertical: 3, paddingHorizontal: 3, alignItems: 'center' },
  btnCostText: { fontSize: 12, fontWeight: '900', textAlign: 'center' },
  wheelText: {
    color: '#FFFFFF',
    fontWeight: '900',
    textAlign: 'center',
    textShadowColor: '#000',
    textShadowRadius: 2,
    textShadowOffset: { width: 0, height: 1 },
  },
});
