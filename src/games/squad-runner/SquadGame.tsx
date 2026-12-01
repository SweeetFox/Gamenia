import { Stack } from 'expo-router';
import { memo, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, Ellipse, G, LinearGradient, Path, Pattern, Polygon, RadialGradient, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { ChunkyButton, GameHeader, GameScreen, LevelDots, ResultOverlay } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { rng } from '@/design/random';
import { playSound } from '@/design/sound';
import { useGameLoop } from '@/design/useGameLoop';
import { colors, radius } from '@/design/theme';
import { recordWin, useProgress } from '@/storage/store';
import { createRun, memberOffsets, squadY, STAGE_COUNT, stepRun, WEAPONS, type Ent, type Run } from './engine';

const ID = 'squad';
const FONT = 'Arial';

/* ------------------------------------------------------------------ */
/* Pseudo-perspective: the far end of the bridge is narrower and compressed */
/* ------------------------------------------------------------------ */

type Proj = ReturnType<typeof makeProj>;

function makeProj(W: number, H: number) {
  const sc = W / 100;
  const wh = H / sc;
  /** Width factor at world-y. */
  const k = (y: number) => 0.6 + 0.4 * (y / wh);
  const X = (x: number, y: number) => W / 2 + (x - 50) * sc * k(y);
  const Y = (y: number) => {
    const t = y / wh;
    return H * t * (0.62 + 0.38 * t);
  };
  return { W, H, sc, wh, k, X, Y };
}

const n1 = (v: number) => Math.round(v * 10) / 10;
const circ = (x: number, y: number, r: number) => `M${n1(x - r)} ${n1(y)}a${n1(r)} ${n1(r)} 0 1 0 ${n1(2 * r)} 0a${n1(r)} ${n1(r)} 0 1 0 ${n1(-2 * r)} 0`;
const oval = (x: number, y: number, rx: number, ry: number) =>
  `M${n1(x - rx)} ${n1(y)}a${n1(rx)} ${n1(ry)} 0 1 0 ${n1(2 * rx)} 0a${n1(rx)} ${n1(ry)} 0 1 0 ${n1(-2 * rx)} 0`;
/** Upper half-disc (a dome) of radius r centred on (x, y). */
const dome = (x: number, y: number, r: number) => `M${n1(x - r)} ${n1(y)}a${n1(r)} ${n1(r)} 0 0 1 ${n1(2 * r)} 0Z`;

/** Text with a dark outline: stroke pass under a fill pass so the outline never eats the glyph. */
function OutlinedText({ x, y, size, fill, outline, children }: { x: number; y: number; size: number; fill: string; outline: string; children: string }) {
  return (
    <G>
      <SvgText x={x} y={y} fontSize={size} fontWeight="900" fontFamily={FONT} textAnchor="middle" fill={outline} stroke={outline} strokeWidth={Math.max(2, size * 0.18)} strokeLinejoin="round">
        {children}
      </SvgText>
      <SvgText x={x} y={y} fontSize={size} fontWeight="900" fontFamily={FONT} textAnchor="middle" fill={fill}>
        {children}
      </SvgText>
    </G>
  );
}

/* ------------------------------------------------------------------ */
/* Static scene: night city flanking the bridge (memoized on size)       */
/* ------------------------------------------------------------------ */

const Bridge = memo(function Bridge({ W, H }: { W: number; H: number }) {
  const p = makeProj(W, H);
  const edge = (x: number) => Array.from({ length: 11 }, (_, i) => p.wh * (-0.05 + (i / 10) * 1.1)).map((y) => `${n1(p.X(x, y))},${n1(p.Y(y))}`);
  const deck = [...edge(3), ...edge(97).reverse()].join(' ');
  const curbL = [...edge(0), ...edge(3).reverse()].join(' ');
  const curbR = [...edge(97), ...edge(100).reverse()].join(' ');
  const r = rng(Math.round(W) + 11);
  const building = (far: boolean) => {
    const w = W * (0.06 + r() * 0.1);
    const x = r() * W - w / 2;
    const top = H * (far ? 0.02 + r() * 0.25 : 0.12 + r() * 0.4);
    return { x, w, top };
  };
  const farB = Array.from({ length: 12 }, () => building(true));
  const nearB = Array.from({ length: 10 }, () => building(false));
  return (
    <G>
      <Defs>
        <LinearGradient id="srCity" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#0E1530" />
          <Stop offset="0.6" stopColor="#1C2550" />
          <Stop offset="1" stopColor="#2A2F5E" />
        </LinearGradient>
        <Pattern id="srWinFar" width="7" height="9" patternUnits="userSpaceOnUse">
          <Rect width="7" height="9" fill="#27325E" />
          <Rect x="1.5" y="2" width="2" height="3" fill="#7FA8FF" opacity={0.35} />
        </Pattern>
        <Pattern id="srWinNear" width="9" height="11" patternUnits="userSpaceOnUse">
          <Rect width="9" height="11" fill="#161D3B" />
          <Rect x="2" y="2" width="2.5" height="4" fill="#FFD27A" opacity={0.55} />
          <Rect x="5.5" y="2" width="2.5" height="4" fill="#FFD27A" opacity={0.15} />
        </Pattern>
        <LinearGradient id="srHaze" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#6A7BC4" stopOpacity={0.35} />
          <Stop offset="1" stopColor="#6A7BC4" stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="srDeck" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#555E72" />
          <Stop offset="1" stopColor="#77819A" />
        </LinearGradient>
        <LinearGradient id="srWood" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#7A4419" />
          <Stop offset="0.35" stopColor="#D49152" />
          <Stop offset="0.6" stopColor="#B9733A" />
          <Stop offset="1" stopColor="#6A3812" />
        </LinearGradient>
        <LinearGradient id="srSteel" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor="#5A616E" />
          <Stop offset="0.4" stopColor="#D5DAE2" />
          <Stop offset="1" stopColor="#4A505C" />
        </LinearGradient>
        <LinearGradient id="srGateBlue" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#8ED8FF" stopOpacity={0.55} />
          <Stop offset="1" stopColor="#1F7BFF" stopOpacity={0.3} />
        </LinearGradient>
        <LinearGradient id="srGateRed" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FFA0A0" stopOpacity={0.5} />
          <Stop offset="1" stopColor="#E53935" stopOpacity={0.3} />
        </LinearGradient>
        <Pattern id="srScan" width="4" height="3" patternUnits="userSpaceOnUse">
          <Rect width="4" height="1" fill="#FFFFFF" opacity={0.18} />
        </Pattern>
        <RadialGradient id="srPickGlow" cx="0.5" cy="0.5" r="0.5">
          <Stop offset="0" stopColor="#7CFF9E" stopOpacity={0.75} />
          <Stop offset="1" stopColor="#7CFF9E" stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect x={0} y={0} width={W} height={H} fill="url(#srCity)" />
      {farB.map((b, i) => (
        <Rect key={`f${i}`} x={b.x} y={b.top} width={b.w} height={H - b.top} fill="url(#srWinFar)" />
      ))}
      <Rect x={0} y={0} width={W} height={H * 0.6} fill="url(#srHaze)" />
      {nearB.map((b, i) => (
        <Rect key={`n${i}`} x={b.x} y={b.top} width={b.w} height={H - b.top} fill="url(#srWinNear)" />
      ))}
      <Polygon points={deck} fill="url(#srDeck)" />
      <Polygon points={curbL} fill="#C9D3DD" />
      <Polygon points={curbR} fill="#C9D3DD" />
    </G>
  );
});

/* ------------------------------------------------------------------ */
/* Weapon silhouettes (40 × 20 box)                                     */
/* ------------------------------------------------------------------ */

const WEAPON_PATHS = [
  'M8 6 H28 V10 H16 L14 16 H10 L11 10 H8 Z',
  'M2 7 H6 V6 H30 V5 H38 V7.5 H30 V9.5 H24 L25.5 15 H21.5 L20 9.5 H14 L12 13 H6 L5 10 H2 Z',
  'M2 7 H10 L12 6 H38 V9 H14 V11 H8 L6 13 H2 Z',
  'M17 4 H38 V6 H17 Z M17 8 H38 V10 H17 Z M17 12 H38 V14 H17 Z M4 3 H18 V15 H12 L11 18 H7 L8 15 H4 Z',
  'M17 4 H38 V6 H17 Z M17 8 H38 V10 H17 Z M17 12 H38 V14 H17 Z M4 3 H18 V15 H12 L11 18 H7 L8 15 H4 Z',
];
/** Outline colour per weapon tier (pickups glow in this colour). */
const WEAPON_GLOW = ['#FFE066', '#7CFF9E', '#FFB347', '#5CE1FF', '#FF6AD5'];

function WeaponIcon({ w, x, y, s, light, glow }: { w: number; x: number; y: number; s: number; light?: boolean; glow?: boolean }) {
  const plasma = w === 4;
  const body = plasma ? '#D14BB0' : light ? '#DDE5EE' : '#343A44';
  return (
    <G transform={`translate(${n1(x - 20 * s)} ${n1(y - 10 * s)}) scale(${n1(s * 100) / 100})`}>
      {glow ? <Path d={WEAPON_PATHS[w]} fill="none" stroke={WEAPON_GLOW[w]} strokeWidth={3.2} strokeLinejoin="round" /> : null}
      <Path d={WEAPON_PATHS[w]} fill={body} stroke={plasma ? '#FFB3EC' : light ? '#FFFFFF' : '#8E98A6'} strokeWidth={0.9} strokeLinejoin="round" />
      {w === 3 || w === 4 ? <Rect x={6} y={5} width={8} height={3} fill={plasma ? '#FF6AD5' : '#3FB6FF'} /> : null}
    </G>
  );
}

/* ------------------------------------------------------------------ */
/* Per-frame drawing helpers (troops batched into a few paths)          */
/* ------------------------------------------------------------------ */

type Troop = { shadow: string[]; body: string[]; arm: string[]; gun: string[]; rim: string[]; helmet: string[]; shine: string[] };
const newTroop = (): Troop => ({ shadow: [], body: [], arm: [], gun: [], rim: [], helmet: [], shine: [] });

/** One chunky soldier seen from behind/above; `dir` −1 aims up the road (player), +1 down (enemy). */
function addSoldier(t: Troop, x: number, y: number, r: number, dir: 1 | -1) {
  t.shadow.push(oval(x, y + r * 1.25, r * 1.35, r * 0.5));
  t.body.push(oval(x, y + r * 0.55, r * 1.2, r * 1.0));
  t.arm.push(circ(x + r * 0.95, y + r * 0.35, r * 0.4), circ(x - r * 0.95, y + r * 0.4, r * 0.38));
  t.gun.push(`M${n1(x + r * 0.7)} ${n1(y + r * 0.2)}V${n1(y + dir * r * 2.1)}`);
  t.rim.push(oval(x, y - r * 0.05, r * 1.02, r * 0.62));
  t.helmet.push(dome(x, y - r * 0.05, r * 0.92));
  t.shine.push(oval(x - r * 0.32, y - r * 0.5, r * 0.32, r * 0.16));
}

function TroopPaths({ t, uniform, helmet, sw }: { t: Troop; uniform: string; helmet: [string, string, string]; sw: number }) {
  return (
    <G>
      <Path d={t.shadow.join('')} fill="rgba(0,0,0,0.3)" />
      <Path d={t.gun.join('')} stroke="#1E1E24" strokeWidth={sw} strokeLinecap="round" />
      <Path d={t.body.join('')} fill={uniform} stroke="rgba(0,0,0,0.4)" strokeWidth={0.7} />
      <Path d={t.arm.join('')} fill="#F1C7A0" stroke="rgba(0,0,0,0.3)" strokeWidth={0.5} />
      <Path d={t.rim.join('')} fill={helmet[2]} />
      <Path d={t.helmet.join('')} fill={helmet[0]} stroke={helmet[2]} strokeWidth={0.6} />
      <Path d={t.shine.join('')} fill={helmet[1]} />
    </G>
  );
}

function gateLabel(op: '+' | 'x' | '/', v: number) {
  return op === 'x' ? `×${v}` : op === '/' ? `÷${v}` : `${v >= 0 ? '+' : ''}${v}`;
}

function drawEnt(e: Ent, p: Proj, r: Run, foes: Troop) {
  const flash = 'hitT' in e && r.t - e.hitT < 0.06;
  const base = e.y + e.h;
  const k = p.k(base);
  const by = p.Y(base);
  switch (e.kind) {
    case 'gate': {
      const ph = 15 * p.sc * k;
      const dash = (r.t * 40) % 12;
      return (
        <G key={e.id} opacity={e.used ? 0.3 : 1}>
          {[
            [e.left, 4, 49.2],
            [e.right, 50.8, 96],
          ].map(([side, x0, x1], i) => {
            const s = side as typeof e.left;
            const good = s.op === 'x' || (s.op === '+' && s.v >= 0);
            const ax = p.X(x0 as number, base);
            const bx = p.X(x1 as number, base);
            const line = good ? '#9FE6FF' : '#FFB0B0';
            return (
              <G key={i}>
                <Rect x={ax} y={by - ph} width={bx - ax} height={ph} rx={3} fill={good ? 'url(#srGateBlue)' : 'url(#srGateRed)'} />
                <Rect x={ax} y={by - ph} width={bx - ax} height={ph} rx={3} fill="url(#srScan)" />
                <Rect x={ax} y={by - ph} width={bx - ax} height={ph} rx={3} fill="none" stroke={line} strokeOpacity={0.35} strokeWidth={5} />
                <Rect x={ax} y={by - ph} width={bx - ax} height={ph} rx={3} fill="none" stroke={line} strokeWidth={1.6} strokeDasharray="7 5" strokeDashoffset={dash} />
                <OutlinedText x={(ax + bx) / 2} y={by - ph * 0.28} size={ph * 0.58} fill="#FFFFFF" outline={good ? '#0B3E86' : '#7A1414'}>
                  {gateLabel(s.op, s.v)}
                </OutlinedText>
              </G>
            );
          })}
        </G>
      );
    }
    case 'barrel': {
      const cx = p.X(e.x + e.w / 2, base);
      const bw = e.w * p.sc * k;
      const bh = e.h * p.sc * k * 1.05;
      const top = by - bh;
      const bulge = bw * 0.08;
      const bob = Math.sin(r.t * 4 + e.id) * bw * 0.05;
      const side = `M${n1(cx - bw / 2)} ${n1(top)}Q${n1(cx - bw / 2 - bulge * 2)} ${n1(top + bh / 2)} ${n1(cx - bw / 2)} ${n1(by)}H${n1(cx + bw / 2)}Q${n1(cx + bw / 2 + bulge * 2)} ${n1(top + bh / 2)} ${n1(cx + bw / 2)} ${n1(top)}Z`;
      const hoop = (yy: number) => (
        <Path d={`M${n1(cx - bw / 2 - bulge * 0.9)} ${n1(yy)}Q${n1(cx)} ${n1(yy + bw * 0.12)} ${n1(cx + bw / 2 + bulge * 0.9)} ${n1(yy)}`} stroke="url(#srSteel)" strokeWidth={Math.max(1.5, bh * 0.08)} fill="none" />
      );
      return (
        <G key={e.id}>
          <Ellipse cx={cx + bw * 0.08} cy={by} rx={bw * 0.62} ry={bw * 0.16} fill="rgba(0,0,0,0.35)" />
          <Path d={side} fill="url(#srWood)" stroke="#4A2509" strokeWidth={0.9} />
          <Path
            d={[-0.3, -0.1, 0.1, 0.3].map((f) => `M${n1(cx + bw * f)} ${n1(top + 2)}Q${n1(cx + bw * f * 1.15)} ${n1(top + bh / 2)} ${n1(cx + bw * f)} ${n1(by - 1)}`).join('')}
            stroke="#5E300E"
            strokeWidth={0.6}
            fill="none"
            opacity={0.55}
          />
          {hoop(top + bh * 0.2)}
          {hoop(top + bh * 0.78)}
          <Ellipse cx={cx} cy={top} rx={bw / 2} ry={bw * 0.17} fill="#D9A066" stroke="#6A3812" strokeWidth={0.9} />
          <Ellipse cx={cx} cy={top} rx={bw * 0.36} ry={bw * 0.11} fill="none" stroke="#9A5F2C" strokeWidth={0.6} />
          {flash ? <Path d={side} fill="#FFFFFF" opacity={0.5} /> : null}
          <OutlinedText x={cx} y={top + bh * 0.64} size={bw * 0.4} fill="#FFFFFF" outline="#3A1C06">
            {String(e.hp)}
          </OutlinedText>
          {e.reward.type === 'weapon' ? (
            <WeaponIcon w={Math.min(WEAPONS.length - 1, r.weapon + 1)} x={cx} y={top - bw * 0.42 + bob} s={(bw / 40) * 1.15} glow />
          ) : e.reward.type === 'squad' ? (
            <OutlinedText x={cx} y={top - bw * 0.2 + bob} size={bw * 0.34} fill="#7CFFB2" outline="#0B3D24">
              {`+${e.reward.n}`}
            </OutlinedText>
          ) : null}
        </G>
      );
    }
    case 'pickup': {
      const cx = p.X(e.x + e.w / 2, base);
      const pw = e.w * p.sc * k;
      const bob = Math.sin((r.t - e.born) * 6) * pw * 0.08;
      const age = Math.min(1, (r.t - e.born) / 0.25);
      return (
        <G key={e.id} opacity={age}>
          <Ellipse cx={cx} cy={by} rx={pw * 0.8} ry={pw * 0.26} fill="url(#srPickGlow)" />
          {e.item.type === 'weapon' ? (
            <G>
              <WeaponIcon w={e.item.w} x={cx} y={by - pw * 0.6 + bob} s={(pw / 40) * 1.5} glow />
              <OutlinedText x={cx} y={by - pw * 1.12 + bob} size={pw * 0.24} fill={WEAPON_GLOW[e.item.w]} outline="#10182E">
                {WEAPONS[e.item.w].name.toUpperCase()}
              </OutlinedText>
            </G>
          ) : (
            <G>
              <Path d={dome(cx - pw * 0.28, by - pw * 0.42 + bob, pw * 0.2)} fill="#3B8CFF" stroke="#1D4FA8" strokeWidth={0.8} />
              <OutlinedText x={cx + pw * 0.16} y={by - pw * 0.32 + bob} size={pw * 0.42} fill="#7CFFB2" outline="#0B3D24">
                {`+${e.item.n}`}
              </OutlinedText>
            </G>
          )}
        </G>
      );
    }
    case 'enemy': {
      addSoldier(foes, p.X(e.x + e.w / 2, base), by - 3 * p.sc * k, 2.5 * p.sc * k, 1);
      return null;
    }
    case 'boss': {
      const cx = p.X(e.x + e.w / 2, base);
      const s = e.w * p.sc * k;
      const cy = by - s * 0.42;
      return (
        <G key={e.id}>
          <Ellipse cx={cx} cy={by} rx={s * 0.5} ry={s * 0.12} fill="rgba(0,0,0,0.35)" />
          <Rect x={cx - s * 0.36} y={cy - s * 0.05} width={s * 0.08} height={s * 0.42} rx={s * 0.02} fill="#1E1E24" />
          <Rect x={cx + s * 0.28} y={cy - s * 0.05} width={s * 0.08} height={s * 0.42} rx={s * 0.02} fill="#1E1E24" />
          <Ellipse cx={cx} cy={cy + s * 0.06} rx={s * 0.44} ry={s * 0.28} fill={flash ? '#FFFFFF' : '#5A1F1F'} stroke="#2A0A0A" strokeWidth={1.2} />
          <Ellipse cx={cx - s * 0.38} cy={cy} rx={s * 0.1} ry={s * 0.09} fill="#F1C7A0" />
          <Ellipse cx={cx + s * 0.38} cy={cy} rx={s * 0.1} ry={s * 0.09} fill="#F1C7A0" />
          <Ellipse cx={cx} cy={cy - s * 0.06} rx={s * 0.26} ry={s * 0.16} fill="#A8231A" />
          <Path d={dome(cx, cy - s * 0.06, s * 0.24)} fill="#E5483B" stroke="#7A1010" strokeWidth={1} />
          <Ellipse cx={cx - s * 0.08} cy={cy - s * 0.2} rx={s * 0.07} ry={s * 0.035} fill="#FFB3A8" />
          <Rect x={cx - s * 0.4} y={cy - s * 0.52} width={s * 0.8} height={s * 0.07} rx={s * 0.035} fill="rgba(0,0,0,0.55)" />
          <Rect x={cx - s * 0.4} y={cy - s * 0.52} width={s * 0.8 * Math.max(0, e.hp / e.max)} height={s * 0.07} rx={s * 0.035} fill="#FF4B4B" />
          <OutlinedText x={cx} y={cy - s * 0.58} size={s * 0.12} fill="#FFFFFF" outline="#2A0A0A">
            {String(Math.max(0, Math.ceil(e.hp)))}
          </OutlinedText>
        </G>
      );
    }
  }
}

/* ------------------------------------------------------------------ */
/* Field: owns the run + rAF loop so only it re-renders per frame       */
/* ------------------------------------------------------------------ */

type EndStats = { squad: number; kills: number };
type Spark = { x: number; y: number; t0: number };

function Field({ stage, running, onEnd }: { stage: number; running: boolean; onEnd: (won: boolean, s: EndStats) => void }) {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const run = useRef<Run | null>(null);
  const drag = useRef({ startX: 50 });
  const ended = useRef(false);
  const sparks = useRef<Spark[]>([]);

  useGameLoop((dt) => {
    const r = run.current;
    if (!r || r.status !== 'playing') return;
    stepRun(r, dt);
    // Visual-only hit sparks: anything flagged as hit this frame gets a burst at its near face.
    const sp = sparks.current;
    for (const e of r.ents) {
      if ('hitT' in e && e.hitT === r.t && sp.length < 28) sp.push({ x: e.x + e.w / 2 + (Math.random() - 0.5) * e.w * 0.6, y: e.y + e.h, t0: r.t });
    }
    sparks.current = sp.filter((s) => r.t - s.t0 < 0.18);
    let hitSound = false;
    for (const e of r.events) {
      if (e === 'break') {
        playSound('boom', { volume: 0.5 });
        haptics.medium();
      } else if (e === 'hit' && !hitSound) {
        hitSound = true;
        playSound('pop', { volume: 0.15, throttleMs: 90 });
      } else if (e === 'shoot') playSound('shoot', { volume: 0.25, throttleMs: 120 });
      else if (e === 'gate-good') {
        haptics.success();
        playSound('success');
      } else if (e === 'gate-bad' || e === 'hurt') {
        haptics.error();
        playSound('error', { throttleMs: 150 });
      } else if (e === 'upgrade') {
        haptics.success();
        playSound('coin');
      } else if (e === 'boss') haptics.heavy();
    }
    const status = r.status as Run['status'];
    if (status !== 'playing' && !ended.current) {
      ended.current = true;
      onEnd(status === 'won', { squad: r.squad, kills: r.kills });
    }
  }, running && size.w > 0);

  const p = size.w ? makeProj(size.w, size.h) : null;

  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          drag.current.startX = run.current?.squadX ?? 50;
        },
        onPanResponderMove: (_, g) => {
          const r = run.current;
          if (!r || !size.w || r.status !== 'playing') return;
          // 1.3× gain keeps one-thumb control snappy on small screens.
          r.squadX = Math.max(6, Math.min(94, drag.current.startX + (g.dx / (size.w / 100)) * 1.3));
        },
      }),
    [size.w],
  );

  const r = run.current;
  let scene = null;
  if (p && r) {
    const foes = newTroop();
    const ents = r.ents.map((e) => drawEnt(e, p, r, foes));
    // Lane dashes & rail posts scroll with the road.
    const dash: string[] = [];
    const posts: string[] = [];
    const period = 24;
    for (let i = -1; i < p.wh / period + 2; i++) {
      const y0 = i * period + (r.scroll % period);
      for (const lx of [33.3, 66.7]) {
        const a = p.X(lx, y0);
        const b = p.X(lx, y0 + 10);
        const w0 = 0.9 * p.sc * p.k(y0);
        const w1 = 0.9 * p.sc * p.k(y0 + 10);
        dash.push(`M${n1(a - w0)} ${n1(p.Y(y0))}L${n1(a + w0)} ${n1(p.Y(y0))}L${n1(b + w1)} ${n1(p.Y(y0 + 10))}L${n1(b - w1)} ${n1(p.Y(y0 + 10))}Z`);
      }
      for (const px of [1.5, 98.5]) {
        const x = p.X(px, y0);
        const pw = 1.4 * p.sc * p.k(y0);
        posts.push(`M${n1(x - pw)} ${n1(p.Y(y0) - pw * 3)}h${n1(pw * 2)}v${n1(pw * 3)}h${n1(-pw * 2)}Z`);
      }
    }
    // Tracer streaks: a soft glow pass and a bright core pass.
    const bullets = r.bullets
      .map((b) => {
        const x = p.X(b.x, b.y);
        const y = p.Y(b.y);
        return `M${n1(x)} ${n1(y)}L${n1(x - b.vx * 0.03 * p.sc)} ${n1(y + 5 * p.sc * p.k(b.y))}`;
      })
      .join('');
    // Squad
    const sy = squadY(r);
    const squad = newTroop();
    const offs = memberOffsets(r.squad, 40);
    const flashes: string[] = [];
    const wpn = WEAPONS[r.weapon];
    const firing = r.squad > 0 && r.fireCd > wpn.interval - 0.045;
    for (let i = offs.length - 1; i >= 0; i--) {
      const o = offs[i];
      const wy = sy + o.y;
      const sx = p.X(r.squadX + o.x, wy);
      const syy = p.Y(wy);
      const rr = 2.05 * p.sc * p.k(wy);
      addSoldier(squad, sx, syy, rr, -1);
      if (firing && i < 8) {
        const tx = sx + rr * 0.7;
        const ty = syy - rr * 2.1;
        flashes.push(`M${n1(tx)} ${n1(ty - rr * 1.3)}L${n1(tx + rr * 0.35)} ${n1(ty)}L${n1(tx)} ${n1(ty + rr * 0.3)}L${n1(tx - rr * 0.35)} ${n1(ty)}Z`);
      }
    }
    const sparkPath = sparks.current
      .map((s) => {
        const x = p.X(s.x, s.y);
        const y = p.Y(s.y);
        const g = 1 + ((r.t - s.t0) / 0.18) * 1.5;
        const L = 3 * g * p.sc * p.k(s.y) * 0.5;
        return `M${n1(x - L)} ${n1(y)}H${n1(x + L)}M${n1(x)} ${n1(y - L)}V${n1(y + L)}M${n1(x - L * 0.7)} ${n1(y - L * 0.7)}L${n1(x + L * 0.7)} ${n1(y + L * 0.7)}M${n1(x + L * 0.7)} ${n1(y - L * 0.7)}L${n1(x - L * 0.7)} ${n1(y + L * 0.7)}`;
      })
      .join('');
    const badgeX = p.X(r.squadX, sy);
    const badgeY = p.Y(sy + 14);
    const sk = p.sc * p.k(sy);
    scene = (
      <G>
        <Path d={dash.join('')} fill="rgba(255,255,255,0.8)" />
        <Path d={posts.join('')} fill="#E6EEF5" stroke="#8E9AA6" strokeWidth={0.5} />
        {ents}
        <TroopPaths t={foes} uniform="#6E2A22" helmet={['#E5483B', '#FFB3A8', '#9E2218']} sw={Math.max(1.2, 0.75 * p.sc)} />
        <Path d={bullets} stroke={wpn.color} strokeOpacity={0.4} strokeWidth={Math.min(9, Math.max(4, 2.2 * p.sc))} strokeLinecap="round" />
        <Path d={bullets} stroke="#FFFBEA" strokeWidth={Math.min(3, Math.max(1.4, 0.7 * p.sc))} strokeLinecap="round" />
        <Path d={sparkPath} stroke="#FFE07A" strokeWidth={Math.max(1, 0.45 * p.sc)} strokeLinecap="round" />
        <TroopPaths t={squad} uniform="#2C4270" helmet={['#3B8CFF', '#B8DBFF', '#1D4FA8']} sw={Math.max(1.2, 0.7 * p.sc)} />
        <Path d={flashes.join('')} fill="#FFE9A0" stroke="#FF9A2E" strokeWidth={0.6} />
        <Rect x={badgeX - 5 * sk} y={badgeY - 2.8 * sk} width={10 * sk} height={5.6 * sk} rx={2.8 * sk} fill="#2F7BEA" stroke="#FFFFFF" strokeWidth={1.5} />
        <SvgText x={badgeX} y={badgeY + 1.6 * sk} fontSize={4.2 * sk} fontWeight="900" fontFamily={FONT} fill="#FFFFFF" textAnchor="middle">
          {r.squad}
        </SvgText>
        {r.floaters.map((f, i) => {
          const t = (r.t - f.t) / 0.9;
          return (
            <G key={i} opacity={1 - t}>
              <OutlinedText x={p.X(f.x, f.y)} y={p.Y(f.y) - t * 30} size={18} fill={f.color} outline="#10182E">
                {f.text}
              </OutlinedText>
            </G>
          );
        })}
      </G>
    );
  }

  const boss = r?.ents.some((e) => e.kind === 'boss');
  const progressPct = r ? Math.min(1, r.t / r.duration) : 0;
  const weapon = r?.weapon ?? 0;

  return (
    <View style={{ flex: 1 }}>
      <StageHud
        stage={stage + 1}
        progress={r?.status === 'won' ? 1 : progressPct}
        right={
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <View style={styles.hudPill}>
              <View style={styles.helmetDot} />
              <Text style={styles.hudText}>{r?.squad ?? 0}</Text>
            </View>
            <View style={styles.hudPill} accessibilityLabel={`Weapon: ${WEAPONS[weapon].name}`}>
              <Svg width={32} height={16} viewBox="0 0 40 20">
                <WeaponIcon w={weapon} x={20} y={10} s={1} light />
              </Svg>
            </View>
          </View>
        }
      />

      <View
        style={styles.field}
        onLayout={(e) => {
          const { width: w, height: h } = e.nativeEvent.layout;
          if (!run.current) run.current = createRun(stage, h / (w / 100));
          setSize({ w, h });
        }}
        {...pan.panHandlers}
      >
        {p ? (
          <Svg width={p.W} height={p.H}>
            <Bridge W={p.W} H={p.H} />
            {scene}
          </Svg>
        ) : null}
        {boss ? <Text style={styles.bossWarn}>BOSS INCOMING</Text> : null}
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function SquadGame() {
  const progress = useProgress(ID);
  const [stage, setStage] = useState(() => Math.min(progress.level, STAGE_COUNT - 1));
  const [phase, setPhase] = useState<'ready' | 'playing' | 'won' | 'lost'>('ready');
  const [attempt, setAttempt] = useState(0);
  const [stats, setStats] = useState<EndStats>({ squad: 0, kills: 0 });

  const begin = (st: number) => {
    setStage(st);
    setAttempt((a) => a + 1);
    setPhase('playing');
    haptics.medium();
  };
  const pickStage = (st: number) => {
    setStage(st);
    setAttempt((a) => a + 1);
  };
  const onEnd = (won: boolean, s: EndStats) => {
    setStats(s);
    if (won) {
      recordWin(ID, { unlockLevel: Math.min(stage + 1, STAGE_COUNT - 1), score: s.squad * 10 + s.kills });
      playSound('win');
    } else playSound('lose');
    setPhase(won ? 'won' : 'lost');
  };

  return (
    <GameScreen bg="#0E1530" header={<GameHeader dark title="Squad Runner" subtitle={`Best ${progress.best}`} />}>
      <Stack.Screen options={{ gestureEnabled: false }} />
      <Field key={`${stage}:${attempt}`} stage={stage} running={phase === 'playing'} onEnd={onEnd} />

      {phase === 'ready' ? (
        <View style={styles.readyCard}>
          <Text style={{ fontSize: 40 }}>👆</Text>
          <Text style={styles.readyTitle}>Drag left & right</Text>
          <Text style={styles.readySub}>
            Your squad fires automatically. Run through blue gates to grow, shoot barrels to 0 and grab the weapons they drop, then take down the boss.
          </Text>
          <ChunkyButton label={`Start stage ${stage + 1}`} onPress={() => begin(stage)} size="lg" style={{ alignSelf: 'stretch', marginTop: 12 }} />
          <View style={{ marginTop: 14 }}>
            <LevelDots count={STAGE_COUNT} current={stage} unlocked={progress.level} onPick={pickStage} accent={colors.blue} />
          </View>
        </View>
      ) : null}

      <ResultOverlay
        visible={phase === 'won' || phase === 'lost'}
        kind={phase === 'won' ? 'win' : 'lose'}
        title={phase === 'won' ? 'Boss destroyed!' : 'Squad wiped out'}
        message={phase === 'won' ? 'Your squad made it across the bridge.' : 'Pick blue gates, grab weapon drops and dodge the big barrels.'}
        stats={[
          { label: 'Squad', value: stats.squad },
          { label: 'Kills', value: stats.kills },
          { label: 'Score', value: stats.squad * 10 + stats.kills },
        ]}
        primary={
          phase === 'won' && stage < STAGE_COUNT - 1
            ? { label: 'Next stage', onPress: () => begin(stage + 1) }
            : { label: 'Play again', onPress: () => begin(stage), color: phase === 'won' ? colors.green : colors.blue }
        }
        secondary={{
          label: 'Stage select',
          onPress: () => {
            pickStage(stage);
            setPhase('ready');
          },
        }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  hudPill: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(0,0,0,0.35)', paddingHorizontal: 8, paddingVertical: 5, borderRadius: radius.pill },
  helmetDot: { width: 12, height: 12, borderRadius: 6, backgroundColor: '#3B8CFF', borderWidth: 1.5, borderColor: '#BFE0FF' },
  hudText: { color: '#fff', fontWeight: '900', fontSize: 13 },
  field: { flex: 1, overflow: 'hidden' },
  bossWarn: { position: 'absolute', top: 8, alignSelf: 'center', color: '#FFD23F', fontWeight: '900', letterSpacing: 2, textShadowColor: '#000', textShadowRadius: 3 },
  readyCard: { position: 'absolute', left: 20, right: 20, top: '22%', backgroundColor: '#fff', borderRadius: radius.xl, padding: 20, alignItems: 'center' },
  readyTitle: { fontSize: 22, fontWeight: '900', color: colors.ink, marginTop: 4 },
  readySub: { fontSize: 14, fontWeight: '600', color: colors.inkSoft, textAlign: 'center', marginTop: 6 },
});
