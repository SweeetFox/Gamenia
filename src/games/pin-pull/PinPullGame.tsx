import { memo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, G, Line, LinearGradient, Path, Pattern, Polygon, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, ResultOverlay } from '@/design/components';
import type { GameProps } from '@/games';
import { HELP } from '@/games/help';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { fourStarPath, Hills, makeStars, Moon, NIGHT, Palm, SkyRect, StarField } from '@/design/sky';
import { playSound } from '@/design/sound';
import { useGameLoop } from '@/design/useGameLoop';
import { colors, darken, lighten, radius } from '@/design/theme';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { LEVELS } from './levels';
import { createWorld, pullPin, step, type Body, type LevelDef, type Pin, type World } from './physics';

const ID = 'pinpull';
const PULL_TIME = 0.3;
/** World is 100 × 150 (the dungeon); the view adds sky above, desert at the sides and sand below. */
const VB = { x: -22, y: -34, w: 144, h: 200 };
const GROUND_Y = 150;
const CHARCOAL = '#2A2D35';
const HOUND = '#7B46B8';

const STARS = makeStars(7, 46, VB.x, VB.y, VB.w, 120, 0.22);
const TWINKLES = [
  { x: -12, y: -20, r: 2.6 },
  { x: 30, y: -26, r: 2 },
  { x: 72, y: -14, r: 2.2 },
  { x: 116, y: 40, r: 2.4 },
  { x: -16, y: 70, r: 2 },
];

/* ------------------------------------------------------------------ */
/* Static scene (memoized per level: never re-renders during play)      */
/* ------------------------------------------------------------------ */

const StaticScene = memo(function StaticScene({ level }: { level: LevelDef }) {
  return (
    <G>
      <Defs>
        <Pattern id="ppBrick" width="10" height="5" patternUnits="userSpaceOnUse">
          <Rect width="10" height="5" fill="#C39058" />
          <Rect x="0.3" y="0.5" width="4.4" height="0.7" fill="#DDB077" />
          <Rect x="5.3" y="3" width="4.4" height="0.7" fill="#DDB077" />
          <Rect x="0" y="1.9" width="10" height="0.5" fill="#A87843" />
          <Rect x="0" y="4.4" width="10" height="0.5" fill="#A87843" />
          <Path d="M0 0.2H10M0 2.7H10M5 0V2.5M0 2.5V5M10 2.5V5" stroke="#6E4C28" strokeWidth={0.55} />
        </Pattern>
        <Pattern id="ppStone" width="9" height="6" patternUnits="userSpaceOnUse">
          <Rect width="9" height="6" fill="#7D93AD" />
          <Rect x="0.4" y="0.5" width="3.8" height="0.6" fill="#93A8C0" />
          <Rect x="4.9" y="3.5" width="3.8" height="0.6" fill="#93A8C0" />
          <Path d="M0 0.2H9M0 3.2H9M4.5 0V3M0 3V6M9 3V6" stroke="#62778F" strokeWidth={0.5} />
        </Pattern>
        <LinearGradient id="ppGoldH" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFF0B0" />
          <Stop offset="0.45" stopColor="#F7BC34" />
          <Stop offset="1" stopColor="#B4700E" />
        </LinearGradient>
        <LinearGradient id="ppGoldV" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#FFF0B0" />
          <Stop offset="0.45" stopColor="#F7BC34" />
          <Stop offset="1" stopColor="#B4700E" />
        </LinearGradient>
        <LinearGradient id="ppSilver" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#FFFFFF" />
          <Stop offset="0.5" stopColor="#C6CDD8" />
          <Stop offset="1" stopColor="#7E8796" />
        </LinearGradient>
        <LinearGradient id="ppLava" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFD23F" />
          <Stop offset="0.35" stopColor="#FF7A1A" />
          <Stop offset="1" stopColor="#B8260A" />
        </LinearGradient>
        <RadialGradient id="ppGlow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#FFB347" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#FFB347" stopOpacity={0} />
        </RadialGradient>
        <LinearGradient id="ppSand" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#D9B97E" />
          <Stop offset="1" stopColor="#A9854D" />
        </LinearGradient>
      </Defs>

      {/* Twilight desert */}
      <SkyRect id="ppSky" x={VB.x} y={VB.y} w={VB.w} h={VB.h} top="#141C33" mid="#2C3560" bottom="#6A6290" />
      <StarField stars={STARS} />
      <Moon id="ppMoon" x={106} y={-17} r={9} />
      <Hills x0={VB.x} x1={VB.x + VB.w} baseY={GROUND_Y} height={42} color="#3A3E68" seed={3} />
      <Hills x0={VB.x} x1={VB.x + VB.w} baseY={GROUND_Y} height={22} color="#2A2D52" seed={9} />
      <Palm x={-14} y={GROUND_Y} s={30} color="#1D2040" />
      <Palm x={-6} y={GROUND_Y} s={19} color="#1D2040" />
      <Palm x={112} y={GROUND_Y} s={27} color="#1D2040" />
      <Rect x={VB.x} y={GROUND_Y} width={VB.w} height={VB.y + VB.h - GROUND_Y} fill="url(#ppSand)" />
      <Rect x={VB.x} y={GROUND_Y} width={VB.w} height={1.2} fill="#EBD29E" />
      <Path d={Array.from({ length: 16 }, (_, i) => `M${VB.x + i * 9 + 2} ${GROUND_Y + 9}h5v4h-5Z`).join('')} fill="#8E6C3C" opacity={0.45} />

      {/* Cool stone interior */}
      <Rect x={0} y={0} width={100} height={150} fill="url(#ppStone)" />
      {/* Torch glow & iron bowl sconces */}
      {(level.torches ?? []).map((t, i) => (
        <G key={`t${i}`}>
          <Circle cx={t.x} cy={t.y - 4} r={15} fill="url(#ppGlow)" />
          <Rect x={t.x - 0.7} y={t.y + 1.2} width={1.4} height={4} fill="#2E323B" />
          <Path d={`M${t.x - 3.6} ${t.y} Q${t.x} ${t.y + 4.2} ${t.x + 3.6} ${t.y} Z`} fill="#3B404B" />
          <Rect x={t.x - 3.9} y={t.y - 0.6} width={7.8} height={1.2} rx={0.6} fill="#5D6474" />
          <Rect x={t.x - 2.6} y={t.y + 5} width={5.2} height={1} rx={0.5} fill="#2E323B" />
        </G>
      ))}
      {/* Drop shadows onto the stone, then the warm brick walls */}
      {level.walls.map((r, i) => (
        <Rect key={`s${i}`} x={r.x + 1} y={r.y + 1.2} width={r.w} height={r.h} fill="rgba(10,16,30,0.28)" />
      ))}
      {level.walls.map((r, i) => (
        <G key={`w${i}`}>
          <Rect x={r.x} y={r.y} width={r.w} height={r.h} fill="url(#ppBrick)" />
          <Rect x={r.x} y={r.y} width={r.w} height={r.h} fill="none" stroke="#5E3F1F" strokeWidth={0.6} />
        </G>
      ))}
    </G>
  );
});

/* ------------------------------------------------------------------ */
/* Sprites                                                             */
/* ------------------------------------------------------------------ */

function StickHero({ b, t, won }: { b: Body; t: number; won: boolean }) {
  const cx = b.x + b.w / 2;
  const top = b.y;
  const p = b.walking ? Math.sin(t * 14) : 0;
  const sh = { x: cx, y: top + 6.8 };
  const hip = { x: cx, y: top + 11 };
  const handL = won ? { x: cx - 3.4, y: top + 1.6 } : { x: cx - 2.6 - p * 0.6, y: top + 10.6 };
  const handR = won ? { x: cx + 3.4, y: top + 1.6 } : { x: cx + 2.6 + p * 0.6, y: top + 10.6 };
  const footL = { x: cx - 2 + p * 1.8, y: top + 16 };
  const footR = { x: cx + 2 - p * 1.8, y: top + 16 };
  const limb = (a: { x: number; y: number }, c: { x: number; y: number }, w = 1.5) => (
    <Line x1={a.x} y1={a.y} x2={c.x} y2={c.y} stroke={CHARCOAL} strokeWidth={w} strokeLinecap="round" />
  );
  const g = (
    <G>
      <Circle cx={cx} cy={top + 2.9} r={2.7} fill={CHARCOAL} />
      {limb({ x: cx, y: top + 5.2 }, hip, 2)}
      {limb(sh, handL)}
      {limb(sh, handR)}
      {limb(hip, footL, 1.6)}
      {limb(hip, footR, 1.6)}
      <Circle cx={sh.x} cy={sh.y} r={0.95} fill={CHARCOAL} />
      <Circle cx={hip.x} cy={hip.y} r={1.05} fill={CHARCOAL} />
      <Circle cx={cx - 0.9} cy={top + 2.1} r={0.6} fill="#FFFFFF" opacity={0.25} />
    </G>
  );
  // A fallen hero lies on their side.
  return b.alive ? g : <G transform={`rotate(-90 ${cx} ${top + 15})`}>{g}</G>;
}

const HOUND_BODY =
  'M2.6 5.4 Q1.2 3.6 0.2 1.6 Q1.9 2.7 3.2 4.5 L8.9 4.3 L10.2 2.5 L10.7 0 L11.8 1.9 L12.7 0.2 L13.1 2.5 L14 3.4 L13.7 4.7 L11.9 5.1 L11.4 7.5 Q10.2 8.7 8.1 8.6 L4.2 8.6 Q2.5 8.4 2.6 5.4 Z';

function Hound({ b, t }: { b: Body; t: number }) {
  const sw = b.walking ? Math.sin(t * 18) * 0.9 : 0;
  const bob = b.walking ? Math.abs(Math.sin(t * 18)) * 0.5 : Math.sin(t * 3) * 0.15;
  const legs = `M3.7 8 L${3.6 + sw} 12 M5 8 L${5 - sw} 12 M9.4 8 L${9.4 - sw} 12 M10.6 8 L${10.6 + sw} 12`;
  const flip = b.facing < 0 ? `translate(${b.x + b.w} ${b.y - bob}) scale(-1 1)` : `translate(${b.x} ${b.y - bob})`;
  return (
    <G transform={flip}>
      <Ellipse cx={7} cy={12.1 + bob} rx={6} ry={0.7} fill="rgba(0,0,0,0.25)" />
      <Path d={legs} stroke={HOUND} strokeWidth={1.25} strokeLinecap="round" />
      <Path d={HOUND_BODY} fill={HOUND} />
      <Path d="M4 5.2 Q7 4.6 9.2 5" stroke={lighten(HOUND, 0.25)} strokeWidth={0.6} fill="none" strokeLinecap="round" />
      <Circle cx={12.1} cy={3.1} r={0.5} fill="#FFE14D" />
    </G>
  );
}

/** Faceted boulder: unit-radius facets, lit from the upper left. */
const BOULDER_PTS = [
  [-0.95, -0.25],
  [-0.55, -0.88],
  [0.25, -0.98],
  [0.9, -0.5],
  [1, 0.25],
  [0.62, 0.9],
  [-0.2, 1],
  [-0.85, 0.62],
];
const BOULDER_FACETS = BOULDER_PTS.map((p, i) => {
  const q = BOULDER_PTS[(i + 1) % BOULDER_PTS.length];
  const mx = (p[0] + q[0]) / 2;
  const my = (p[1] + q[1]) / 2;
  const light = -(mx * 0.6 + my * 0.8); // dot with light from the upper left
  const base = '#8B7B67';
  const fill = light > 0 ? lighten(base, light * 0.32) : darken(base, -light * 0.38);
  return { pts: `-0.12,-0.16 ${p[0]},${p[1]} ${q[0]},${q[1]}`, fill };
});

const Boulder = memo(function Boulder({ cx, cy, r }: { cx: number; cy: number; r: number }) {
  return (
    <G transform={`translate(${cx} ${cy}) scale(${r})`}>
      <Ellipse cx={0.05} cy={1.02} rx={0.9} ry={0.12} fill="rgba(0,0,0,0.3)" />
      {BOULDER_FACETS.map((f, i) => (
        <Polygon key={i} points={f.pts} fill={f.fill} stroke="#5A4E40" strokeWidth={0.04} strokeLinejoin="round" />
      ))}
      <Polygon points={BOULDER_PTS.map((p) => p.join(',')).join(' ')} fill="none" stroke="#4A3F33" strokeWidth={0.07} strokeLinejoin="round" />
    </G>
  );
});

const GEM_COLORS = ['coin', '#2ED3F2', 'coin', '#F24FB3', '#2FCB72', 'coin', '#FF5A5A', '#9B6BFF'];
const GEMS = (() => {
  const out: { dx: number; dy: number; r: number; c: string }[] = [];
  const rows = [7, 5, 3, 1];
  let k = 0;
  rows.forEach((n, ri) => {
    for (let i = 0; i < n; i++) out.push({ dx: (i - (n - 1) / 2) * 2.15, dy: -1.4 - ri * 1.95, r: ri === 3 ? 1.45 : 1.25, c: GEM_COLORS[k++ % GEM_COLORS.length] });
  });
  return out;
})();

const GemHeap = memo(function GemHeap({ cx, base }: { cx: number; base: number }) {
  return (
    <G>
      <Ellipse cx={cx} cy={base - 0.6} rx={8.4} ry={1.6} fill="#C88B16" />
      {GEMS.map((g, i) =>
        g.c === 'coin' ? (
          <G key={i}>
            <Circle cx={cx + g.dx} cy={base + g.dy} r={g.r} fill="#F6C33A" stroke="#A9750F" strokeWidth={0.35} />
            <Circle cx={cx + g.dx} cy={base + g.dy} r={g.r * 0.55} fill="none" stroke="#FFE07A" strokeWidth={0.3} />
          </G>
        ) : (
          <G key={i}>
            <Circle cx={cx + g.dx} cy={base + g.dy} r={g.r} fill={g.c} stroke={darken(g.c, 0.35)} strokeWidth={0.35} />
            <Circle cx={cx + g.dx - g.r * 0.35} cy={base + g.dy - g.r * 0.38} r={g.r * 0.32} fill="#FFFFFF" opacity={0.9} />
          </G>
        ),
      )}
    </G>
  );
});

function handlePos(p: Pin) {
  switch (p.handle) {
    case 'left':
      return { x: p.x - 3.6, y: p.y + p.h / 2 };
    case 'right':
      return { x: p.x + p.w + 3.6, y: p.y + p.h / 2 };
    case 'top':
      return { x: p.x + p.w / 2, y: p.y - 3.6 };
    case 'bottom':
      return { x: p.x + p.w / 2, y: p.y + p.h + 3.6 };
  }
}

function pinOffset(p: Pin, t: number) {
  if (p.pulledAt === null) return { dx: 0, dy: 0, alpha: 1 };
  const k = Math.min(1, (t - p.pulledAt) / PULL_TIME);
  const d = k * k * (Math.max(p.w, p.h) + 14);
  const dir = { left: [-1, 0], right: [1, 0], top: [0, -1], bottom: [0, 1] }[p.handle];
  return { dx: dir[0] * d, dy: dir[1] * d, alpha: 1 - k };
}

function PinSprite({ p, t }: { p: Pin; t: number }) {
  const o = pinOffset(p, t);
  if (o.alpha <= 0) return null;
  const hp = handlePos(p);
  const horizontal = p.w > p.h;
  // Rods are drawn slimmer than their collision box so they read as metal bars.
  const rod = horizontal ? { x: p.x, y: p.y + p.h * 0.22, w: p.w, h: p.h * 0.56 } : { x: p.x + p.w * 0.12, y: p.y, w: p.w * 0.76, h: p.h };
  let collar = null;
  if (p.handle === 'top' && horizontal) {
    collar = <Rect x={hp.x - 0.7} y={hp.y + 2} width={1.4} height={rod.y - hp.y - 2} fill="url(#ppGoldV)" />;
  } else {
    const c =
      p.handle === 'right'
        ? { x: rod.x + rod.w - 2.4, y: rod.y - 0.9, w: 1.8, h: rod.h + 1.8 }
        : p.handle === 'left'
          ? { x: rod.x + 0.6, y: rod.y - 0.9, w: 1.8, h: rod.h + 1.8 }
          : p.handle === 'top'
            ? { x: rod.x - 0.9, y: rod.y + 0.6, w: rod.w + 1.8, h: 1.8 }
            : { x: rod.x - 0.9, y: rod.y + rod.h - 2.4, w: rod.w + 1.8, h: 1.8 };
    collar = <Rect x={c.x} y={c.y} width={c.w} height={c.h} rx={0.7} fill="url(#ppSilver)" stroke="#6C7380" strokeWidth={0.3} />;
  }
  return (
    <G opacity={o.alpha} transform={`translate(${o.dx} ${o.dy})`}>
      <Rect x={rod.x} y={rod.y} width={rod.w} height={rod.h} rx={0.9} fill={horizontal ? 'url(#ppGoldH)' : 'url(#ppGoldV)'} stroke="#8A5A0E" strokeWidth={0.35} />
      {collar}
      <Circle cx={hp.x} cy={hp.y} r={3} fill="none" stroke="#7A4E0B" strokeWidth={2.4} />
      <Circle cx={hp.x} cy={hp.y} r={3} fill="none" stroke="#FFC93C" strokeWidth={1.4} />
      <Path d={`M${hp.x - 2.1} ${hp.y - 1.6} A2.6 2.6 0 0 1 ${hp.x + 0.6} ${hp.y - 2.9}`} stroke="#FFF4C4" strokeWidth={0.6} fill="none" strokeLinecap="round" />
    </G>
  );
}

/** White cartoon glove; the fingertip is at the local origin. */
const GLOVE =
  'M0 0 Q1.2 0 1.2 1.2 V5 L2 4.8 Q3.2 4.7 3.3 5.6 L4.1 5.5 Q5.2 5.5 5.3 6.5 L5.9 6.5 Q7 6.6 7 7.8 V10 Q7 13 4 13.5 H2 Q-0.4 13.5 -1.4 11.5 L-2.8 8.6 Q-3.3 7.4 -2.2 7.1 Q-1.4 6.9 -1.2 7.6 V1.2 Q-1.2 0 0 0 Z';

function TapHand({ x, y, t }: { x: number; y: number; t: number }) {
  const k = (Math.sin(t * 5) + 1) / 2;
  return (
    <G transform={`translate(${x + 1.2 + k * 2.4} ${y + 1.6 + k * 2.4}) rotate(-28) scale(0.85)`}>
      <Path d={GLOVE} fill="#FFFFFF" stroke={CHARCOAL} strokeWidth={0.7} strokeLinejoin="round" />
      <Path d="M2.1 6.2 V8.4 M4.4 6.6 V8.6" stroke="#B9BFCB" strokeWidth={0.5} strokeLinecap="round" />
    </G>
  );
}

/* ------------------------------------------------------------------ */
/* Board: owns the simulation + rAF loop so only it re-renders per frame */
/* ------------------------------------------------------------------ */

function Board({
  level,
  stage,
  size,
  onEnd,
  paused,
}: {
  level: LevelDef;
  stage: number;
  size: number;
  onEnd: (status: 'won' | 'lost', reason?: string) => void;
  paused?: boolean;
}) {
  const world = useRef<World>(createWorld(level));
  const ended = useRef(false);
  const s = size / VB.w;

  useGameLoop((dt) => {
    const w = world.current;
    const before = w.status;
    step(w, dt / 2);
    const ev = w.events;
    step(w, dt / 2);
    for (const e of [...ev, ...w.events]) {
      if (e === 'crush') {
        haptics.heavy();
        playSound('boom');
      } else if (e === 'land') haptics.light();
      else if (e === 'sizzle') {
        haptics.medium();
        playSound('whoosh');
      } else if (e === 'coin') playSound('coin');
      else if (e === 'bite' || e === 'burn' || e === 'melt') haptics.error();
    }
    if (before === 'playing' && w.status !== 'playing' && !ended.current) {
      ended.current = true;
      const st = w.status;
      const reason = w.reason;
      setTimeout(() => onEnd(st, reason), st === 'won' ? 700 : 900);
    }
  }, !paused);

  const w = world.current;
  const won = w.status === 'won';
  const pulled = w.pins.filter((p) => p.pulledAt !== null).length;
  const progress = won ? 1 : (pulled / Math.max(1, w.pins.length)) * 0.9;
  const hint = level.hintPin && pulled === 0 && w.status === 'playing' ? w.pins.find((p) => p.id === level.hintPin) : undefined;

  return (
    <View style={{ width: size }}>
      <StageHud stage={stage} progress={progress} />
      <View style={[styles.frame, { width: size, height: (size * VB.h) / VB.w }]}>
        <Svg width={size} height={(size * VB.h) / VB.w} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`}>
          <StaticScene level={level} />
          {TWINKLES.map((st, i) => (
            <Path key={`tw${i}`} d={fourStarPath(st.x, st.y, st.r * (0.7 + 0.3 * Math.sin(w.t * 2.2 + i * 1.7)))} fill={NIGHT.star} opacity={0.5 + 0.4 * Math.sin(w.t * 2.2 + i * 1.7)} />
          ))}
          {/* Lava pools / cooled rock */}
          {w.lava.map((l, i) =>
            l.rock ? (
              <Rect key={`l${i}`} x={l.x} y={l.y} width={l.w} height={l.h} fill="#6B6670" stroke="#4A4652" strokeWidth={0.6} />
            ) : (
              <G key={`l${i}`}>
                <Rect x={l.x} y={l.y} width={l.w} height={l.h} fill="url(#ppLava)" />
                {Array.from({ length: Math.ceil(l.w / 5) }, (_, k) => (
                  <Circle key={k} cx={l.x + 2.5 + k * 5} cy={l.y + 1 + Math.sin(w.t * 4 + k) * 0.8} r={1.4} fill="#FFE066" opacity={0.85} />
                ))}
              </G>
            ),
          )}
          {/* Layered teardrop flames */}
          {(level.torches ?? []).map((t, i) => {
            const f = 1 + 0.12 * Math.sin(w.t * 13 + i * 1.7) + 0.06 * Math.sin(w.t * 23 + i);
            const sway = Math.sin(w.t * 7 + i) * 0.5;
            const drop = (wd: number, h: number, c: string) => {
              const b = t.y - 0.4;
              const tipX = t.x + sway;
              return <Path d={`M${tipX} ${b - h} C${t.x + wd * 0.9} ${b - h * 0.45} ${t.x + wd} ${b} ${t.x} ${b} C${t.x - wd} ${b} ${t.x - wd * 0.9} ${b - h * 0.45} ${tipX} ${b - h} Z`} fill={c} />;
            };
            return (
              <G key={`f${i}`}>
                {drop(2.9, 8.2 * f, '#F0531C')}
                {drop(2.1, 6 * f, '#FF9A2E')}
                {drop(1.2, 3.8 * f, '#FFE27A')}
              </G>
            );
          })}
          {w.bodies.map((b) => {
            if (b.kind === 'boulder') return b.alive ? <Boulder key={b.id} cx={b.x + b.w / 2} cy={b.y + b.h / 2} r={b.w / 2} /> : null;
            if (b.kind === 'monster') return b.alive ? <Hound key={b.id} b={b} t={w.t} /> : null;
            if (b.kind === 'gold') return b.alive ? <GemHeap key={b.id} cx={b.x + b.w / 2} base={b.y + b.h} /> : null;
            return <StickHero key={b.id} b={b} t={w.t} won={won} />;
          })}
          {w.bodies.map((b) =>
            b.kind === 'gold' && b.alive ? (
              <Path key={`sp${b.id}`} d={fourStarPath(b.x + b.w / 2 + 3.5, b.y - 1.2, 1.4 + Math.sin(w.t * 5) * 0.6)} fill="#FFFFFF" opacity={0.85} />
            ) : null,
          )}
          {w.pins.map((p) => (
            <PinSprite key={p.id} p={p} t={w.t} />
          ))}
          {w.poofs.map((p, i) => {
            const k = (w.t - p.t) / 0.6;
            const color = p.kind === 'steam' ? '#ffffff' : p.kind === 'sparkle' ? '#FFD23F' : '#C9B89A';
            return <Circle key={`p${i}`} cx={p.x} cy={p.y - k * 8} r={3 + k * 9} fill={color} opacity={(1 - k) * 0.6} />;
          })}
          {hint ? <TapHand x={handlePos(hint).x} y={handlePos(hint).y} t={w.t} /> : null}
        </Svg>

        {/* Generous tap targets over each pin and its ring */}
        {w.pins.map((p) => {
          if (p.pulledAt !== null) return null;
          const hp = handlePos(p);
          const x0 = Math.min(p.x, hp.x - 4) - 3;
          const y0 = Math.min(p.y, hp.y - 4) - 3;
          const x1 = Math.max(p.x + p.w, hp.x + 4) + 3;
          const y1 = Math.max(p.y + p.h, hp.y + 4) + 3;
          return (
            <Pressable
              key={`t${p.id}`}
              accessibilityRole="button"
              accessibilityLabel={`Pull pin ${p.id}`}
              onPress={() => {
                if (pullPin(w, p.id)) {
                  haptics.rigid();
                  playSound('whoosh', { volume: 0.6 });
                }
              }}
              style={{ position: 'absolute', left: (x0 - VB.x) * s, top: (y0 - VB.y) * s, width: (x1 - x0) * s, height: (y1 - y0) * s }}
            />
          );
        })}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function PinPullGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  useThemeMode(); // scene art is fixed; overlays/modals read theme tokens at render
  const { width, height } = useWindowDimensions();
  const [level, setLevel] = useState(() => Math.min(initialLevel ?? progress.level, LEVELS.length - 1));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<null | { status: 'won' | 'lost'; reason?: string }>(null);
  const [paused, setPaused] = useState(false);
  const fails = useRef(0);

  const restart = () => {
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const goLevel = (lv: number) => {
    fails.current = 0;
    setLevel(lv);
    restart();
  };
  const onEnd = (status: 'won' | 'lost', reason?: string) => {
    setResult({ status, reason });
    if (status === 'won') {
      recordWin(ID, { unlockLevel: level + 1, score: level + 1 });
      recordLevelStars(ID, level, 3 - Math.min(2, fails.current));
    } else fails.current += 1;
  };

  const def = LEVELS[level];
  const boardW = Math.min(width - 12, ((height - 300) * VB.w) / VB.h, 520);

  return (
    <GameScreen
      bg="#141C33"
      header={
        <GameHeader
          dark
          title="Pin Pull Rescue"
          subtitle={def.name}
          right={<IconPill dark glyph="↻" label="Restart stage" onPress={restart} />}
          help={HELP.pinpull}
          onHelpToggle={setPaused}
        />
      }
    >
      <View style={{ alignItems: 'center', marginTop: 4 }}>
        <Board key={`${level}:${attempt}`} level={def} stage={level + 1} size={boardW} onEnd={onEnd} paused={paused} />
        <View style={styles.hintRow}>
          <Text style={{ fontSize: 16 }}>💡</Text>
          <Text style={styles.hint}>Tap a pin to pull it. {def.hint}</Text>
        </View>
      </View>

      <ResultOverlay
        visible={result !== null}
        kind={result?.status === 'won' ? 'win' : 'lose'}
        title={result?.status === 'won' ? 'Treasure secured!' : 'Oops!'}
        message={result?.status === 'won' ? `${def.name} cleared.` : result?.reason}
        stats={[{ label: 'Stage', value: `${level + 1}/${LEVELS.length}` }]}
        primary={
          result?.status === 'won'
            ? level < LEVELS.length - 1
              ? { label: 'Next stage', onPress: () => goLevel(level + 1) }
              : { label: 'Play again', onPress: restart }
            : { label: 'Retry', onPress: restart, color: colors.orange }
        }
        secondary={result?.status === 'won' ? { label: 'Replay', onPress: restart } : undefined}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: '#141C33' },
  hintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radius.pill,
    backgroundColor: 'rgba(255,255,255,0.08)',
    marginHorizontal: 14,
  },
  hint: { color: 'rgba(255,255,255,0.85)', fontWeight: '700', fontSize: 13, flexShrink: 1 },
});
