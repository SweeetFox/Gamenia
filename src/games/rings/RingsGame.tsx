import { Stack, useRouter } from 'expo-router';
import { memo, useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, PanResponder, StyleSheet, Text, useWindowDimensions, View, type GestureResponderEvent } from 'react-native';
import Svg, { Circle, Defs, G, Line, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, PressableScale, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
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

/** Vivid glossy ring colours: sky blue, emerald, orange, crimson, purple, golden yellow. */
const PALETTE = ['#29B6F0', '#2FC46F', '#FF9330', '#EE4258', '#9B64E6', '#FFC533'];
const BOLT = '#9C9790';
/** "Will release" glow. */
const FREE = '#4BE08A';
/** Clip colours when its ring's gap is aligned on it (clip pops open). */
const CLIP_ON = '#34C877';

const UI = {
  light: {
    screen: '#F7F5F0',
    card: '#F7EBD2',
    cardEdge: '#E4CFA6',
    cardShade: '#8A6A35',
    ink: '#6A5A44',
    soft: 'rgba(106,90,68,0.70)',
    tick: 'rgba(138,106,53,0.28)',
    badge: '#FFF9EC',
    shadow: '#5A3D12',
    shadowK: 1.15,
    pill: 'rgba(138,106,53,0.10)',
    title: '#2F80ED',
    titleShadow: '#1A4E9A',
    close: '#FFFFFF',
  },
  dark: {
    screen: '#121316',
    card: '#3A322A',
    cardEdge: '#4D4237',
    cardShade: '#000000',
    ink: '#EDE3D2',
    soft: 'rgba(237,227,210,0.68)',
    tick: 'rgba(237,227,210,0.20)',
    badge: '#4A4036',
    shadow: '#000000',
    shadowK: 2.2,
    pill: 'rgba(255,255,255,0.08)',
    title: '#5AA9FF',
    titleShadow: '#0C2E5E',
    close: '#2A2520',
  },
};
type Ui = (typeof UI)['light'];

/** Wire thickness (units, big ring radius = 1): chunky glossy rings. */
const T = 0.27;
/** Half-extent of a ring sprite in units (big ring + wire + glow). */
const E = 1 + T / 2 + 0.18;
/** How far (in slots) the visible opening extends either side of the covered slots. */
const GAP_H_BIG = 0.42;
const GAP_H_SMALL = 0.56;
/** Half-span (slots) of a weave patch drawn over a crossing. */
const PATCH = 0.27;
/** Ring drop-shadow offset (units): light from the upper left. */
const SHADOW_DX = 0.05;
const SHADOW_DY = 0.1;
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

/**
 * Tubular shading for a ring wire: a radial gradient centred on the ring, so the light/dark edges stay
 * put while the sprite rotates (inner edge shaded, a bright band just inside the centre line, a darker
 * outer flank). Defined once per sprite (ids are unique per sprite for web, where SVG ids are global).
 */
function TubeGradient({ id, color, R }: { id: string; color: string; R: number }) {
  const ro = R + T / 2 + 0.012;
  const f = (r: number) => Math.max(0, Math.min(1, r / ro)).toFixed(4);
  return (
    <RadialGradient id={id} cx={0} cy={0} r={ro} fx={0} fy={0} gradientUnits="userSpaceOnUse">
      <Stop offset={f(R - T / 2 - 0.012)} stopColor={darken(color, 0.3)} />
      <Stop offset={f(R - T * 0.28)} stopColor={lighten(color, 0.42)} />
      <Stop offset={f(R - T * 0.05)} stopColor={lighten(color, 0.08)} />
      <Stop offset={f(R + T * 0.25)} stopColor={color} />
      <Stop offset="1" stopColor={darken(color, 0.38)} />
    </RadialGradient>
  );
}

/**
 * One glossy wire: dark rim, flat base (fallback if gradients are unsupported), tube gradient, a broad
 * soft sheen and a crisp specular highlight line just inside the centre line.
 */
function Wire({ d, color, grad, cap }: { d: (r: number) => string; color: string; grad: string; cap: 'round' | 'butt' }) {
  return (
    <G>
      <Path d={d(0)} stroke={darken(color, 0.5)} strokeOpacity={0.6} strokeWidth={T + 0.04} strokeLinecap={cap} fill="none" />
      <Path d={d(0)} stroke={color} strokeWidth={T} strokeLinecap={cap} fill="none" />
      <Path d={d(0)} stroke={`url(#${grad})`} strokeWidth={T} strokeLinecap={cap} fill="none" />
      <Path d={d(-T * 0.17)} stroke="#FFFFFF" strokeOpacity={0.28} strokeWidth={T * 0.3} strokeLinecap={cap} fill="none" />
      <Path d={d(-T * 0.2)} stroke="#FFFFFF" strokeOpacity={0.85} strokeWidth={T * 0.09} strokeLinecap={cap} fill="none" />
    </G>
  );
}

/** Drop shadow of a ring on the board (sprite is offset down-right and rotates with the ring). */
const RingShadowArt = memo(function RingShadowArt({ def, size, shadow, strength }: { def: RingDef; size: number; shadow: string; strength: number }) {
  const R = radiusOf(def);
  const [a0, a1] = wireRange(def);
  const d = arc(R, a0, a1);
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Path d={d} stroke={shadow} strokeOpacity={0.07 * strength} strokeWidth={T + 0.2} strokeLinecap="round" fill="none" />
      <Path d={d} stroke={shadow} strokeOpacity={0.12 * strength} strokeWidth={T + 0.08} strokeLinecap="round" fill="none" />
      <Path d={d} stroke={shadow} strokeOpacity={0.1 * strength} strokeWidth={T - 0.04} strokeLinecap="round" fill="none" />
    </Svg>
  );
});

const RingArt = memo(function RingArt({ id, def, color, size, glow, active }: { id: string; def: RingDef; color: string; size: number; glow: boolean; active: boolean }) {
  const R = radiusOf(def);
  const [a0, a1] = wireRange(def);
  const d = (dr: number) => arc(R + dr, a0, a1);
  const kind = kindOf(def);
  const c = glow ? FREE : color;
  const back = (gapOf(def) - 1) / 2 + N / 2; // local slot opposite the gap
  const grad = `tube_${id}`;
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Defs>
        <TubeGradient id={grad} color={c} R={R} />
      </Defs>
      {glow || active ? (
        <Path d={d(0)} stroke={glow ? FREE : lighten(color, 0.3)} strokeOpacity={glow ? 0.45 : 0.5} strokeWidth={T + 0.14} strokeLinecap="round" fill="none" />
      ) : null}
      <Wire d={d} color={c} grad={grad} cap="round" />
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

/**
 * Segment of the over-ring at a crossing, so interlocked rings read as woven: it casts a soft shadow
 * band across the ring passing underneath, then redraws the over-ring's shaded wire on top.
 */
const PatchArt = memo(function PatchArt({ id, slot, color, size, shadow, strength }: { id: string; slot: number; color: string; size: number; shadow: string; strength: number }) {
  const grad = `ptube_${id}`;
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Defs>
        <TubeGradient id={grad} color={color} R={1} />
      </Defs>
      {/* Shadow cast sideways onto the ring underneath: same span as the patch, wider across the wire. */}
      <Path d={arc(1, slot - PATCH, slot + PATCH)} stroke={shadow} strokeOpacity={0.1 * strength} strokeWidth={T + 0.14} strokeLinecap="butt" fill="none" />
      <Path d={arc(1, slot - PATCH, slot + PATCH)} stroke={shadow} strokeOpacity={0.16 * strength} strokeWidth={T + 0.06} strokeLinecap="butt" fill="none" />
      <Wire d={(dr) => arc(1 + dr, slot - PATCH, slot + PATCH)} color={color} grad={grad} cap="butt" />
    </Svg>
  );
});

/*
 * Collar clips. Every hold (board pin, nest tab) is drawn as a chunky rounded clip gripping the wire:
 * the clip BLOCK sits under the ring (its lips show on both sides of the wire) and a STRAP wraps over
 * the wire on top, so the ring reads as clamped. When the ring's gap is on the clip it "pops open":
 * the strap splits apart and both parts turn green. Local frame: x = along the wire, y = across it
 * (radial), rotated to the hold's slot.
 */
const CLIP_BW = 0.2; // block half-length along the wire
const CLIP_BH = 0.255; // block half-width across the wire (wire half-thickness is T/2)
const CLIP_SW = 0.09; // strap half-width
const clipTone = (ringCol: string) => darken(ringCol, 0.2);

function ClipBlock({ x, y, angle, color, on, ui }: { x: number; y: number; angle: number; color: string; on: boolean; ui: Ui }) {
  const base = on ? CLIP_ON : color;
  return (
    <G>
      <G transform={`translate(${x + 0.05} ${y + 0.1}) rotate(${angle})`}>
        <Rect x={-CLIP_BW - 0.03} y={-CLIP_BH - 0.03} width={(CLIP_BW + 0.03) * 2} height={(CLIP_BH + 0.03) * 2} rx={0.12} fill={ui.shadow} opacity={0.1 * ui.shadowK} />
        <Rect x={-CLIP_BW} y={-CLIP_BH} width={CLIP_BW * 2} height={CLIP_BH * 2} rx={0.09} fill={ui.shadow} opacity={0.14 * ui.shadowK} />
      </G>
      <G transform={`translate(${x} ${y}) rotate(${angle})`}>
        {on ? <Rect x={-CLIP_BW - 0.07} y={-CLIP_BH - 0.07} width={(CLIP_BW + 0.07) * 2} height={(CLIP_BH + 0.07) * 2} rx={0.15} fill={FREE} opacity={0.45} /> : null}
        <Rect x={-CLIP_BW} y={-CLIP_BH} width={CLIP_BW * 2} height={CLIP_BH * 2} rx={0.09} fill={darken(base, 0.42)} />
        <Rect x={-CLIP_BW + 0.022} y={-CLIP_BH + 0.022} width={(CLIP_BW - 0.022) * 2} height={(CLIP_BH - 0.022) * 2} rx={0.07} fill={base} />
        <Rect x={-CLIP_BW + 0.05} y={-CLIP_BH + 0.04} width={(CLIP_BW - 0.05) * 2} height={0.05} rx={0.025} fill="#FFFFFF" opacity={0.45} />
        <Rect x={-CLIP_BW + 0.05} y={CLIP_BH - 0.07} width={(CLIP_BW - 0.05) * 2} height={0.035} rx={0.017} fill={darken(base, 0.3)} opacity={0.6} />
      </G>
    </G>
  );
}

function ClipStrap({ x, y, angle, color, on, ui, grad }: { x: number; y: number; angle: number; color: string; on: boolean; ui: Ui; grad: string }) {
  const len = CLIP_BH + 0.025;
  const part = (y0: number, h: number, key: string) => (
    <G key={key}>
      <Rect x={-CLIP_SW - 0.025} y={y0 - 0.015} width={(CLIP_SW + 0.025) * 2} height={h + 0.05} rx={0.07} fill={ui.shadow} opacity={0.18 * ui.shadowK} />
      <Rect x={-CLIP_SW} y={y0} width={CLIP_SW * 2} height={h} rx={0.065} fill={darken(on ? CLIP_ON : color, 0.4)} />
      <Rect x={-CLIP_SW + 0.016} y={y0 + 0.016} width={(CLIP_SW - 0.016) * 2} height={h - 0.032} rx={0.05} fill={on ? CLIP_ON : color} />
      <Rect x={-CLIP_SW + 0.016} y={y0 + 0.016} width={(CLIP_SW - 0.016) * 2} height={h - 0.032} rx={0.05} fill={`url(#${grad})`} />
      <Rect x={-CLIP_SW + 0.03} y={y0 + 0.035} width={0.028} height={Math.max(0.01, h - 0.07)} rx={0.014} fill="#FFFFFF" opacity={0.7} />
    </G>
  );
  return (
    <G transform={`translate(${x} ${y}) rotate(${angle})`}>
      {on ? [part(-len - 0.07, len * 0.62, 'a'), part(len * 0.38 + 0.07, len * 0.62, 'b')] : part(-len, len * 2, 'm')}
    </G>
  );
}

function StrapGradient({ id, color, on }: { id: string; color: string; on: boolean }) {
  const c = on ? CLIP_ON : color;
  return (
    <LinearGradient id={id} x1="0" y1="0" x2="1" y2="0">
      <Stop offset="0" stopColor={lighten(c, 0.35)} />
      <Stop offset="0.45" stopColor={c} />
      <Stop offset="1" stopColor={darken(c, on ? 0.35 : 0.3)} />
    </LinearGradient>
  );
}

/** Nest tab, lower part (under the rings, turns with the big ring): a stem and the clip block on the small ring. */
const TabBaseArt = memo(function TabBaseArt({ slot, color, size, on, ui }: { slot: number; color: string; size: number; on: boolean; ui: Ui }) {
  const a = pt(1, slot);
  const b = pt(R_SMALL, slot);
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Line x1={a.x + 0.03} y1={a.y + 0.06} x2={b.x + 0.03} y2={b.y + 0.06} stroke={ui.shadow} strokeOpacity={0.16 * ui.shadowK} strokeWidth={0.17} strokeLinecap="round" />
      <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={darken(color, 0.4)} strokeWidth={0.14} strokeLinecap="round" />
      <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={color} strokeWidth={0.1} strokeLinecap="round" />
      <Line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="#FFFFFF" strokeOpacity={0.5} strokeWidth={0.025} strokeLinecap="round" />
      <ClipBlock x={b.x} y={b.y} angle={(slot * 360) / N} color={color} on={on} ui={ui} />
    </Svg>
  );
});

/** Nest tab, strap over the small ring's wire. */
const TabTopArt = memo(function TabTopArt({ id, slot, color, size, on, ui }: { id: string; slot: number; color: string; size: number; on: boolean; ui: Ui }) {
  const b = pt(R_SMALL, slot);
  const grad = `tstrap_${id}`;
  return (
    <Svg width={size} height={size} viewBox={`${-E} ${-E} ${E * 2} ${E * 2}`}>
      <Defs>
        <StrapGradient id={grad} color={color} on={on} />
      </Defs>
      <ClipStrap x={b.x} y={b.y} angle={(slot * 360) / N} color={color} on={on} ui={ui} grad={grad} />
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

function pinPoints(level: Level) {
  return level.rings.flatMap((r, i) => (r.pins ?? []).map((p) => ({ ring: i, slot: p, ...pt(1, p, r.x, r.y) })));
}

/** Board clip blocks (under the rings). Clips of freed rings disappear with them. */
const ClipBases = memo(function ClipBases({ level, g, removedKey, litKey, colorsKey, ui }: { level: Level; g: Geom; removedKey: string; litKey: string; colorsKey: string; ui: Ui }) {
  const lit = new Set(litKey.split(','));
  const cols = colorsKey.split(',');
  return (
    <Svg width={g.w} height={g.h} viewBox={g.vb} style={StyleSheet.absoluteFill}>
      {pinPoints(level).map(({ ring, slot, x, y }) =>
        removedKey[ring] === '1' ? null : (
          <ClipBlock key={`b${ring}_${slot}`} x={x} y={y} angle={(slot * 360) / N} color={clipTone(cols[ring])} on={lit.has(`${ring}:${slot}`)} ui={ui} />
        ),
      )}
    </Svg>
  );
});

/** Board clip straps (over the rings). `litKey` marks clips inside their ring's gap. */
const ClipTops = memo(function ClipTops({ level, g, removedKey, litKey, colorsKey, ui }: { level: Level; g: Geom; removedKey: string; litKey: string; colorsKey: string; ui: Ui }) {
  const lit = new Set(litKey.split(','));
  const cols = colorsKey.split(',');
  const pts = pinPoints(level);
  return (
    <Svg width={g.w} height={g.h} viewBox={g.vb} style={StyleSheet.absoluteFill}>
      <Defs>
        {level.rings.map((_, i) => (
          <StrapGradient key={i} id={`strap_${i}`} color={clipTone(cols[i])} on={false} />
        ))}
        <StrapGradient id="strap_on" color={CLIP_ON} on />
      </Defs>
      {pts.map(({ ring, slot, x, y }) => {
        if (removedKey[ring] === '1') return null;
        const on = lit.has(`${ring}:${slot}`);
        return <ClipStrap key={`t${ring}_${slot}`} x={x} y={y} angle={(slot * 360) / N} color={clipTone(cols[ring])} on={on} ui={ui} grad={on ? 'strap_on' : `strap_${ring}`} />;
      })}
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
  maxW,
  maxH,
  paused,
  ui,
  onWin,
  onToast,
}: {
  level: Level;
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
  // Nest tabs: lit when the small ring's gap is on its big ring's tab (shown/preview state).
  const tabOn = outer.map((o, i) => {
    if (o < 0 || s.removed[i]) return false;
    const c = all[i].find((cc) => cc.rides);
    return !!c && (shown.removed[i] || contactCovered(level, shown, i, c));
  });
  const colorsKey = colorsOf.join(',');
  // Big rings first so nested small rings sit inside, on top.
  const order = level.rings.map((_, i) => i).sort((a, b) => Number(!!level.rings[a].small) - Number(!!level.rings[b].small));

  return (
    <View style={{ width: g.w }}>
      <View style={styles.hudRow}>
        <View style={[styles.pill, { backgroundColor: ui.pill, gap: 4, alignItems: 'center' }]} accessibilityLabel={`${freed} of ${level.rings.length} rings free`}>
          {colorsOf.map((c, i) => (
            <View key={i} style={[styles.dot, s.removed[i] ? { borderColor: ui.tick, backgroundColor: 'transparent' } : { borderColor: darken(c, 0.3), backgroundColor: c }]} />
          ))}
        </View>
        <View style={{ flex: 1 }} />
        <PressableScale onPress={undo} accessibilityLabel="Undo move" style={[styles.pill, { backgroundColor: ui.pill, opacity: moves ? 1 : 0.4 }]}>
          <Text style={[styles.pillGlyph, { color: ui.ink }]}>↶</Text>
        </PressableScale>
        <View style={[styles.pill, { backgroundColor: ui.pill }]}>
          <Text style={[styles.moveNum, { color: moves > level.par ? '#D9772E' : ui.ink }]}>{moves}</Text>
          <Text style={[styles.moveLbl, { color: ui.soft }]}>PAR {level.par}</Text>
        </View>
      </View>
      <View style={[styles.cardWrap, { shadowColor: ui.cardShade }]}>
      <View
        ref={boardRef}
        collapsable={false}
        style={[styles.board, { width: g.w, height: g.h, backgroundColor: ui.card, borderColor: ui.cardEdge }]}
        {...pan.panHandlers}
      >
        {/* 0. card inner shadow */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <CardShade w={g.w} h={g.h} ui={ui} />
        </View>
        {/* 1. board fixtures: ticks, gear couplings */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <Under level={level} g={g} removedKey={removedKey} ui={ui} />
        </View>
        {/* 2. clip blocks (under the wires) */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <ClipBases level={level} g={g} removedKey={removedKey} litKey={litKey} colorsKey={colorsKey} ui={ui} />
        </View>
        {/* 2b. nest tab stems + blocks (turn with their big ring) */}
        {outer.map((o, i) =>
          o < 0 ? null : (
            <Animated.View key={`tb${o}`} pointerEvents="none" style={[sprite(o), turned(o)]}>
              <TabBaseArt slot={level.rings[o].tab ?? 0} color={clipTone(colorsOf[o])} size={size} on={tabOn[i]} ui={ui} />
            </Animated.View>
          ),
        )}
        {/* 3. ring drop shadows (fall on the card and the clip blocks) */}
        {order.map((i) => (
          <Animated.View key={`s${i}`} pointerEvents="none" style={[sprite(i), { marginLeft: SHADOW_DX * g.k, marginTop: SHADOW_DY * g.k }, turned(i)]}>
            <RingShadowArt def={level.rings[i]} size={size} shadow={ui.shadow} strength={ui.shadowK} />
          </Animated.View>
        ))}
        {/* 4. rings (big first so nested rings sit inside, on top) */}
        {order.map((i) => (
          <Animated.View key={`r${i}`} pointerEvents="none" style={[sprite(i), turned(i)]}>
            <RingArt id={String(i)} def={level.rings[i]} color={colorsOf[i]} size={size} glow={!!preview?.freeing[i]} active={active.includes(i)} />
          </Animated.View>
        ))}
        {/* 5. over-crossings (woven links) */}
        {patches.map((p, j) => (
          <Animated.View key={`w${j}`} pointerEvents="none" style={[sprite(p.ring), moved(p.ring), { opacity: anims.patchOp[j] }]}>
            <PatchArt id={String(j)} slot={p.slot} color={preview?.freeing[p.ring] ? FREE : colorsOf[p.ring]} size={size} shadow={ui.shadow} strength={ui.shadowK} />
          </Animated.View>
        ))}
        {/* 6. nest tab straps over their small rings */}
        {outer.map((o, i) =>
          o < 0 ? null : (
            <Animated.View key={`tt${o}`} pointerEvents="none" style={[sprite(o), turned(o)]}>
              <TabTopArt id={String(o)} slot={level.rings[o].tab ?? 0} color={clipTone(colorsOf[o])} size={size} on={tabOn[i]} ui={ui} />
            </Animated.View>
          ),
        )}
        {/* 7. clip straps on top */}
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          <ClipTops level={level} g={g} removedKey={removedKey} litKey={litKey} colorsKey={colorsKey} ui={ui} />
        </View>
      </View>
      </View>
    </View>
  );
}

/** Soft inner shadow along the card's top/left edges and a faint lift along the bottom (pixel space). */
const CardShade = memo(function CardShade({ w, h, ui }: { w: number; h: number; ui: Ui }) {
  return (
    <Svg width={w} height={h}>
      <Defs>
        <LinearGradient id="cardTop" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={ui.cardShade} stopOpacity={0.16} />
          <Stop offset="1" stopColor={ui.cardShade} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="cardLeft" x1="0" y1="0" x2="1" y2="0">
          <Stop offset="0" stopColor={ui.cardShade} stopOpacity={0.09} />
          <Stop offset="1" stopColor={ui.cardShade} stopOpacity={0} />
        </LinearGradient>
        <LinearGradient id="cardBottom" x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0.22} />
          <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
        </LinearGradient>
      </Defs>
      <Rect x={0} y={0} width={w} height={16} fill="url(#cardTop)" />
      <Rect x={0} y={0} width={12} height={h} fill="url(#cardLeft)" />
      <Rect x={0} y={h - 14} width={w} height={14} fill="url(#cardBottom)" />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function RingsGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const ui = UI[useThemeMode()];
  const router = useRouter();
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
  const boardH = Math.max(240, height - 390);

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
      <View style={{ alignItems: 'center', marginTop: 2 }}>
        <View style={[styles.titleRow, { width: boardW }]}>
          <View style={styles.titleSide} />
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={[styles.levelTitle, { color: ui.title, textShadowColor: ui.titleShadow }]}>Level {level + 1}</Text>
            <Text numberOfLines={1} style={[styles.levelName, { color: ui.soft }]}>
              {def.name}
            </Text>
          </View>
          <View style={[styles.titleSide, { alignItems: 'flex-end' }]}>
            <PressableScale
              accessibilityLabel="Close game"
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
              style={[styles.close, { backgroundColor: ui.close, borderColor: ui.cardEdge }]}
            >
              <Text style={[styles.closeGlyph, { color: ui.ink }]}>✕</Text>
            </PressableScale>
          </View>
        </View>
        <Board
          key={`${level}:${attempt}`}
          level={def}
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
  cardWrap: {
    marginTop: 6,
    borderRadius: radius.xl,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 14,
    elevation: 4,
  },
  board: {
    borderRadius: radius.xl,
    borderWidth: 2,
    overflow: 'hidden',
  },
  hudRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, paddingVertical: 6 },
  dot: { width: 11, height: 11, borderRadius: 6, borderWidth: 2 },
  titleRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 2 },
  titleSide: { width: 44 },
  levelTitle: {
    fontSize: 30,
    fontWeight: '900',
    letterSpacing: 0.3,
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 1,
  },
  levelName: { fontSize: 12, fontWeight: '700', marginTop: -2 },
  close: {
    width: 38,
    height: 38,
    borderRadius: 19,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeGlyph: { fontSize: 16, fontWeight: '900' },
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
