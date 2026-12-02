import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, PressableScale, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { StageHud } from '@/design/hud';
import { playSound } from '@/design/sound';
import { colors, darken, lighten, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { recordLevelStars, recordWin, useProgress, useThemeMode } from '@/storage/store';
import { figure } from './art';
import { HELP_JPILE } from './help';
import { COLOR_NAMES, LEVELS, PALETTE } from './levels';
import {
  applyMove,
  brushMove,
  buildLevel,
  correctCount,
  freeSlot,
  isLocked,
  isStuck,
  isWon,
  magnetPlan,
  nextMove,
  starsFor,
  type Color,
  type GameState,
  type Level,
  type Move,
} from './logic';

const ID = 'jpile';
const MAX_ZOOM = 3;

const UI = {
  light: {
    bgTop: '#FDEFF6',
    bgBottom: '#ECF0FF',
    canvas: '#FFFFFF',
    canvasDot: '#E3DEF0',
    frame: '#EADFF5',
    card: '#FFFFFF',
    cardBorder: '#EEE5F8',
    well: '#F6F2FC',
    ink: '#3A3150',
    soft: '#7C7394',
    btn: '#FFFFFF',
    btnLip: '#E2D8F0',
    accent: '#A97BEE',
    guide: '#FFB020',
    select: '#2B2340',
  },
  dark: {
    bgTop: '#241F35',
    bgBottom: '#18202F',
    canvas: '#1A1728',
    canvasDot: '#302A46',
    frame: '#3A3352',
    card: '#2A2540',
    cardBorder: '#3A3352',
    well: '#211D33',
    ink: '#F1ECFF',
    soft: '#B3A9CC',
    btn: '#353050',
    btnLip: '#1D192C',
    accent: '#C3A2FF',
    guide: '#FFD15C',
    select: '#FFFFFF',
  },
};
type Ui = (typeof UI)['light'];

const hexOf = (c: Color) => PALETTE[c] ?? '#888888';
const nameOf = (c: Color) => COLOR_NAMES[c] ?? c;

/* ------------------------------------------------------------------ */
/* Geometry (all paths in cell units; the SVG viewBox is w × h)        */
/* ------------------------------------------------------------------ */

type Geom = {
  pileD: string[];
  outline: string[];
  bevelHi: string;
  bevelLo: string;
  seams: string;
  bgDots: string;
  dot: { x: number; y: number }[];
};

const geomCache = new WeakMap<Level, Geom>();
const f2 = (n: number) => (Math.round(n * 100) / 100).toString();

function geomOf(lv: Level): Geom {
  const hit = geomCache.get(lv);
  if (hit) return hit;
  const { w, h, cellPile } = lv;
  const G_ = 0.08;
  const pileAt = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : cellPile[y * w + x]);
  const pileD = lv.piles.map(() => '');
  const outline = lv.piles.map(() => '');
  let hi = '';
  let lo = '';
  let seams = '';
  let bg = '';
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = pileAt(x, y);
      if (p < 0) {
        bg += `M${x + 0.4} ${y + 0.5}a.1 .1 0 1 0 .2 0a.1 .1 0 1 0 -.2 0`;
        continue;
      }
      const L = pileAt(x - 1, y) === p;
      const R = pileAt(x + 1, y) === p;
      const U = pileAt(x, y - 1) === p;
      const D = pileAt(x, y + 1) === p;
      const x0 = x + (L ? 0 : G_);
      const x1 = x + 1 - (R ? 0 : G_);
      const y0 = y + (U ? 0 : G_);
      const y1 = y + 1 - (D ? 0 : G_);
      pileD[p] += `M${f2(x0)} ${f2(y0)}H${f2(x1)}V${f2(y1)}H${f2(x0)}Z`;
      // Per-jewel bevel: a light strip on top, a dark strip on the bottom.
      const bx0 = x + 0.12;
      const bx1 = x + 0.88;
      hi += `M${f2(bx0)} ${f2(y + 0.12)}H${f2(bx1)}V${f2(y + 0.26)}H${f2(bx0)}Z`;
      lo += `M${f2(bx0)} ${f2(y + 0.8)}H${f2(bx1)}V${f2(y + 0.9)}H${f2(bx0)}Z`;
      if (R) seams += `M${x + 1} ${f2(y0 + 0.08)}V${f2(y1 - 0.08)}`;
      if (D) seams += `M${f2(x0 + 0.08)} ${y + 1}H${f2(x1 - 0.08)}`;
      if (!L) outline[p] += `M${x} ${y}V${y + 1}`;
      if (!R) outline[p] += `M${x + 1} ${y}V${y + 1}`;
      if (!U) outline[p] += `M${x} ${y}H${x + 1}`;
      if (!D) outline[p] += `M${x} ${y + 1}H${x + 1}`;
    }
  }
  const dot = lv.piles.map((p) => ({ x: (p.anchor % w) + 0.5, y: Math.floor(p.anchor / w) + 0.5 }));
  const g = { pileD, outline, bevelHi: hi, bevelLo: lo, seams, bgDots: bg, dot };
  geomCache.set(lv, g);
  return g;
}

/* ------------------------------------------------------------------ */
/* Mosaic layers                                                       */
/* ------------------------------------------------------------------ */

const Backdrop = memo(function Backdrop({ geom, ui, w, h }: { geom: Geom; ui: Ui; w: number; h: number }) {
  return (
    <G>
      <Rect x={0} y={0} width={w} height={h} fill={ui.canvas} />
      <Path d={geom.bgDots} fill={ui.canvasDot} />
    </G>
  );
});

const PileFill = memo(function PileFill({
  d,
  color,
  target,
  dot,
  dx,
  dy,
  dark,
}: {
  d: string;
  color: Color | null;
  target: Color;
  dot: boolean;
  dx: number;
  dy: number;
  dark: boolean;
}) {
  const t = hexOf(target);
  return (
    <G>
      {color ? (
        <Path d={d} fill={hexOf(color)} />
      ) : (
        <Path d={d} fill={t} fillOpacity={0.16} stroke={t} strokeWidth={0.1} strokeDasharray="0.3 0.2" />
      )}
      {dot ? <Circle cx={dx} cy={dy} r={0.26} fill={t} stroke={dark ? '#1A1728' : '#FFFFFF'} strokeWidth={0.09} /> : null}
    </G>
  );
});

const Bevel = memo(function Bevel({ geom }: { geom: Geom }) {
  return (
    <G>
      <Path d={geom.seams} stroke="#000000" strokeOpacity={0.12} strokeWidth={0.05} fill="none" />
      <Path d={geom.bevelHi} fill="#FFFFFF" fillOpacity={0.3} />
      <Path d={geom.bevelLo} fill="#000000" fillOpacity={0.14} />
    </G>
  );
});

const Mosaic = memo(function Mosaic({
  level,
  geom,
  board,
  peek,
  dots,
  ui,
  dark,
  W,
  H,
}: {
  level: Level;
  geom: Geom;
  board: (Color | null)[];
  peek: boolean;
  dots: boolean;
  ui: Ui;
  dark: boolean;
  W: number;
  H: number;
}) {
  return (
    <Svg width={W} height={H} viewBox={`0 0 ${level.w} ${level.h}`}>
      <Backdrop geom={geom} ui={ui} w={level.w} h={level.h} />
      {level.piles.map((p, i) => {
        const shown = peek ? p.target : board[i];
        const wrong = !peek && board[i] !== p.target;
        return <PileFill key={i} d={geom.pileD[i]} color={shown} target={p.target} dot={dots && wrong} dx={geom.dot[i].x} dy={geom.dot[i].y} dark={dark} />;
      })}
      <Bevel geom={geom} />
    </Svg>
  );
});

const Highlights = memo(function Highlights({
  level,
  geom,
  selected,
  guide,
  ui,
  W,
  H,
}: {
  level: Level;
  geom: Geom;
  selected: number;
  guide: number[];
  ui: Ui;
  W: number;
  H: number;
}) {
  const guideD = guide.map((i) => geom.outline[i]).join('');
  return (
    <Svg width={W} height={H} viewBox={`0 0 ${level.w} ${level.h}`}>
      {guideD ? <Path d={guideD} stroke={ui.guide} strokeWidth={0.2} strokeLinecap="round" strokeDasharray="0.4 0.22" fill="none" /> : null}
      {selected >= 0 ? (
        <G>
          <Path d={geom.outline[selected]} stroke={ui.select === '#FFFFFF' ? '#000000' : '#FFFFFF'} strokeWidth={0.42} strokeLinecap="round" fill="none" />
          <Path d={geom.outline[selected]} stroke={ui.select} strokeWidth={0.2} strokeLinecap="round" fill="none" />
        </G>
      ) : null}
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Faceted gem                                                         */
/* ------------------------------------------------------------------ */

function octagon(cx: number, cy: number, r: number) {
  const pts: string[] = [];
  for (let i = 0; i < 8; i++) {
    const a = Math.PI / 8 + (i * Math.PI) / 4;
    pts.push(`${f2(cx + r * Math.cos(a))},${f2(cy + r * Math.sin(a))}`);
  }
  return pts.join(' ');
}
const OCT_OUT = octagon(50, 50, 46);
const OCT_IN = octagon(50, 48, 28);

const Gem = memo(function Gem({ color, size }: { color: Color; size: number }) {
  const hex = hexOf(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Polygon points={OCT_OUT} fill={darken(hex, 0.18)} stroke={darken(hex, 0.5)} strokeWidth={4} />
      <Polygon points="50,4 82,18 64,36 36,36 18,18" fill={lighten(hex, 0.35)} />
      <Polygon points="18,18 36,36 36,64 18,82 4,50" fill={lighten(hex, 0.15)} />
      <Polygon points={OCT_IN} fill={hex} />
      <Polygon points="34,34 50,30 46,42 36,44" fill="#FFFFFF" opacity={0.75} />
      <Circle cx={66} cy={66} r={4} fill="#FFFFFF" opacity={0.35} />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Sparkle burst (native-driven, self-animating)                       */
/* ------------------------------------------------------------------ */

type Spark = { id: number; x: number; y: number; color: string };

function Sparkle({ x, y, color, size }: { x: number; y: number; color: string; size: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, duration: 650, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v]);
  const R = size * 2.2;
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left: x - R, top: y - R, width: R * 2, height: R * 2, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          position: 'absolute',
          width: R * 1.4,
          height: R * 1.4,
          borderRadius: R,
          borderWidth: 2.5,
          borderColor: lighten(color, 0.45),
          opacity: v.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 1, 0] }),
          transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.3, 1.4] }) }],
        }}
      />
      {[0, 1, 2, 3, 4, 5].map((k) => {
        const a = (k / 6) * Math.PI * 2;
        return (
          <Animated.Text
            key={k}
            style={{
              position: 'absolute',
              fontSize: 11,
              color: k % 2 ? '#FFE27A' : '#FFFFFF',
              textShadowColor: 'rgba(0,0,0,0.35)',
              textShadowRadius: 2,
              opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
              transform: [
                { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(a) * R] }) },
                { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(a) * R] }) },
              ],
            }}
          >
            ✦
          </Animated.Text>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Booster button                                                      */
/* ------------------------------------------------------------------ */

function BoosterBtn({
  icon,
  label,
  count,
  ui,
  onPress,
  onPressIn,
  onPressOut,
  disabled,
  active,
}: {
  icon: string;
  label: string;
  count?: number;
  ui: Ui;
  onPress?: () => void;
  onPressIn?: () => void;
  onPressOut?: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  const face = (
    <View style={[styles.boostFace, { backgroundColor: active ? ui.accent : ui.btn, borderBottomColor: active ? darken(ui.accent, 0.3) : ui.btnLip, opacity: disabled ? 0.45 : 1 }]}>
      <Text style={{ fontSize: 20 }}>{icon}</Text>
      <Text style={[styles.boostLbl, { color: active ? '#FFFFFF' : ui.ink }]}>{label}</Text>
      {count !== undefined ? (
        <View style={[styles.badge, { backgroundColor: count > 0 ? colors.red : ui.soft }]}>
          <Text style={styles.badgeTxt}>{count}</Text>
        </View>
      ) : null}
    </View>
  );
  if (onPressIn) {
    return (
      <Pressable style={{ flex: 1 }} onPressIn={onPressIn} onPressOut={onPressOut} accessibilityLabel={label} accessibilityRole="button">
        {face}
      </Pressable>
    );
  }
  return (
    <PressableScale containerStyle={{ flex: 1 }} onPress={onPress} disabled={disabled} accessibilityLabel={`${label}${count !== undefined ? `, ${count} left` : ''}`}>
      {face}
    </PressableScale>
  );
}

function ToolChip({ glyph, label, ui, onPress, active }: { glyph: string; label: string; ui: Ui; onPress: () => void; active?: boolean }) {
  return (
    <PressableScale onPress={onPress} accessibilityLabel={label} style={[styles.chip, { backgroundColor: active ? ui.accent : ui.btn, borderColor: active ? ui.accent : ui.cardBorder }]}>
      <Text style={{ fontSize: 14, fontWeight: '900', color: active ? '#FFFFFF' : ui.ink }}>{glyph}</Text>
    </PressableScale>
  );
}

/* ------------------------------------------------------------------ */
/* Play area (keyed per level + attempt)                               */
/* ------------------------------------------------------------------ */

type Sel = { k: 'pile'; i: number } | { k: 'tray'; slot: number } | { k: 'sup'; idx: number } | null;
type Hist = { state: GameState; moves: number };

function Play({ level, stage, onWin, onRetry }: { level: Level; stage: number; onWin: (moves: number, boosters: number) => void; onRetry: () => void }) {
  const mode = useThemeMode();
  const ui = UI[mode];
  const dark = mode === 'dark';
  const { width, height } = useWindowDimensions();
  const toast = useToast();
  const def = level.def;
  const geom = geomOf(level);

  const [game, setGame] = useState<GameState>(level.start);
  const [history, setHistory] = useState<Hist[]>([]);
  const [moves, setMoves] = useState(0);
  const [boostersUsed, setBoostersUsed] = useState(0);
  const [charges, setCharges] = useState(() => ({ ...def.boosters }));
  const [sel, setSel] = useState<Sel>(null);
  const [peek, setPeek] = useState(false);
  const [dots, setDots] = useState(true);
  const [guide, setGuide] = useState(true);
  const [stuck, setStuck] = useState(false);
  const [won, setWon] = useState(false);
  const [sparks, setSparks] = useState<Spark[]>([]);
  const sparkId = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => {
    const list = timers.current;
    return () => list.forEach(clearTimeout);
  }, []);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };

  /* ---- layout ---- */
  const hasSupply = level.start.supply.length > 0;
  const reserved = 410 + (hasSupply ? 44 : 0);
  const cs = Math.max(6, Math.min((width - 28) / level.w, (height - reserved) / level.h));
  const W = Math.round(cs * level.w);
  const H = Math.round(cs * level.h);

  /* ---- zoom & pan ---- */
  const [z] = useState(() => ({ s: new Animated.Value(1), x: new Animated.Value(0), y: new Animated.Value(0), pulse: new Animated.Value(0), reveal: new Animated.Value(0), shake: new Animated.Value(0) }));
  const zr = useRef({ s: 1, x: 0, y: 0 });
  const dims = useRef({ W, H, cs });
  dims.current = { W, H, cs };
  const clampZ = (s: number, x: number, y: number) => {
    const ss = Math.max(1, Math.min(MAX_ZOOM, s));
    const mx = ((ss - 1) * dims.current.W) / 2;
    const my = ((ss - 1) * dims.current.H) / 2;
    return { s: ss, x: Math.max(-mx, Math.min(mx, x)), y: Math.max(-my, Math.min(my, y)) };
  };
  const setZ = (s: number, x: number, y: number, animate = false) => {
    const c = clampZ(s, x, y);
    zr.current = c;
    if (animate) {
      const cfg = { duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true };
      Animated.parallel([Animated.timing(z.s, { toValue: c.s, ...cfg }), Animated.timing(z.x, { toValue: c.x, ...cfg }), Animated.timing(z.y, { toValue: c.y, ...cfg })]).start();
    } else {
      z.s.setValue(c.s);
      z.x.setValue(c.x);
      z.y.setValue(c.y);
    }
  };
  const zoomBy = (f: number) => {
    const { s, x, y } = zr.current;
    const ns = Math.max(1, Math.min(MAX_ZOOM, s * f));
    setZ(ns, (x * ns) / s, (y * ns) / s, true);
    haptics.select();
  };

  // Pulse for the selection outline.
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(z.pulse, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(z.pulse, { toValue: 0, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [z.pulse]);

  const tapRef = useRef((_x: number, _y: number) => {});
  const gest = useRef({ mode: 'none' as 'none' | 'tap' | 'pan' | 'pinch', x0: 0, y0: 0, ox: 0, oy: 0, tx0: 0, ty0: 0, s0: 1, d0: 1, mx0: 0, my0: 0, moved: false });
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        const t = e.nativeEvent;
        const g = gest.current;
        g.mode = 'tap';
        g.moved = false;
        g.x0 = t.locationX;
        g.y0 = t.locationY;
        g.ox = t.pageX - t.locationX;
        g.oy = t.pageY - t.locationY;
        g.tx0 = zr.current.x;
        g.ty0 = zr.current.y;
      },
      onPanResponderMove: (e) => {
        const g = gest.current;
        const touches = e.nativeEvent.touches;
        const { W: w, H: h } = dims.current;
        if (touches.length >= 2) {
          const ax = touches[0].pageX - g.ox;
          const ay = touches[0].pageY - g.oy;
          const bx = touches[1].pageX - g.ox;
          const by = touches[1].pageY - g.oy;
          const d = Math.max(10, Math.hypot(ax - bx, ay - by));
          const mx = (ax + bx) / 2;
          const my = (ay + by) / 2;
          if (g.mode !== 'pinch') {
            g.mode = 'pinch';
            g.moved = true;
            g.s0 = zr.current.s;
            g.tx0 = zr.current.x;
            g.ty0 = zr.current.y;
            g.d0 = d;
            g.mx0 = mx;
            g.my0 = my;
          }
          const s = Math.max(1, Math.min(MAX_ZOOM, (g.s0 * d) / g.d0));
          // Keep the content point under the pinch midpoint fixed.
          const px = w / 2 + (g.mx0 - w / 2 - g.tx0) / g.s0;
          const py = h / 2 + (g.my0 - h / 2 - g.ty0) / g.s0;
          setZ(s, mx - w / 2 - s * (px - w / 2), my - h / 2 - s * (py - h / 2));
          return;
        }
        if (!touches.length) return;
        const cx = touches[0].pageX - g.ox;
        const cy = touches[0].pageY - g.oy;
        if (g.mode === 'pinch') {
          g.mode = 'pan';
          g.x0 = cx;
          g.y0 = cy;
          g.tx0 = zr.current.x;
          g.ty0 = zr.current.y;
          return;
        }
        if (g.mode === 'tap' && Math.hypot(cx - g.x0, cy - g.y0) > 8) {
          g.moved = true;
          g.mode = zr.current.s > 1.01 ? 'pan' : 'none';
        }
        if (g.mode === 'pan') setZ(zr.current.s, g.tx0 + (cx - g.x0), g.ty0 + (cy - g.y0));
      },
      onPanResponderRelease: () => {
        const g = gest.current;
        if (g.mode === 'tap' && !g.moved) tapRef.current(g.x0, g.y0);
        g.mode = 'none';
      },
      onPanResponderTerminate: () => {
        gest.current.mode = 'none';
      },
    }),
  );

  /* ---- derived ---- */
  const correct = correctCount(level, game);
  const total = level.piles.length;
  const usedSlots = game.tray.filter((c) => c !== null).length;
  const selColor: Color | null =
    sel?.k === 'pile' ? game.board[sel.i] : sel?.k === 'tray' ? game.tray[sel.slot] : sel?.k === 'sup' ? (game.supply[sel.idx] ?? null) : null;
  const guidePiles = useMemo(() => {
    if (!guide || !selColor || peek) return [];
    const out: number[] = [];
    game.board.forEach((c, i) => {
      if (c !== level.target[i] && level.target[i] === selColor && !(sel?.k === 'pile' && sel.i === i)) out.push(i);
    });
    return out;
  }, [guide, selColor, peek, game.board, level, sel]);

  /* ---- feedback ---- */
  const reject = (msg: string | null, tray = false) => {
    haptics.error();
    playSound('error', { volume: 0.4, throttleMs: 200 });
    if (tray) {
      z.shake.setValue(0);
      Animated.sequence([
        Animated.timing(z.shake, { toValue: 1, duration: 45, useNativeDriver: true }),
        Animated.timing(z.shake, { toValue: -1, duration: 70, useNativeDriver: true }),
        Animated.timing(z.shake, { toValue: 0.6, duration: 60, useNativeDriver: true }),
        Animated.timing(z.shake, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start();
    }
    if (msg) toast.show(msg, colors.red, 1100);
  };
  const addSparks = (piles: number[], delayStep = 0) => {
    if (!piles.length) return;
    const list = piles.map((p, k) => ({ id: ++sparkId.current, x: geom.dot[p].x * cs, y: geom.dot[p].y * cs, color: hexOf(level.target[p]), delay: k * delayStep }));
    list.forEach((sp) => {
      later(() => setSparks((s) => [...s, sp]), sp.delay);
      later(() => setSparks((s) => s.filter((q) => q.id !== sp.id)), sp.delay + 800);
    });
  };

  /* ---- state transitions ---- */
  const commitState = (next: GameState, fixed: number[], free: boolean) => {
    setHistory((hs) => [...hs, { state: game, moves }]);
    setGame(next);
    if (!free) setMoves((m) => m + 1);
    setSel(null);
    if (fixed.length) {
      addSparks(fixed, 60);
      haptics.success();
      playSound('pop', { volume: 0.8, throttleMs: 40 });
    } else {
      haptics.light();
      playSound('tap', { volume: 0.45, throttleMs: 40 });
    }
    if (isWon(level, next)) {
      setWon(true);
      setZ(1, 0, 0, true);
      const finalMoves = moves + (free ? 0 : 1);
      const finalBoosters = boostersUsed + (free ? 1 : 0);
      const picks = level.piles.map((_, i) => i).filter((_, i) => i % Math.max(1, Math.floor(total / 18)) === 0);
      later(() => addSparks(picks, 45), 250);
      Animated.sequence([Animated.delay(200), Animated.spring(z.reveal, { toValue: 1, useNativeDriver: true, speed: 8, bounciness: 12 })]).start();
      later(() => playSound('success'), 250);
      later(() => onWin(finalMoves, finalBoosters), 1500);
    } else if (isStuck(level, next)) {
      setStuck(true);
    }
  };
  const commit = (m: Move, free = false): boolean => {
    const r = applyMove(level, game, m);
    if (!r.ok) {
      if (r.reason === 'tray full') reject('Tray full!', true);
      else if (r.reason === 'locked') reject('That pile is locked in');
      else reject(null);
      return false;
    }
    commitState(r.state, r.fixed, free);
    return true;
  };

  const undo = () => {
    if (!history.length || won) return;
    const prev = history[history.length - 1];
    setGame(prev.state);
    setMoves(prev.moves);
    setHistory((hs) => hs.slice(0, -1));
    setSel(null);
    setStuck(false);
    haptics.light();
    playSound('whoosh', { volume: 0.4 });
  };

  const select = (s: Sel) => {
    setSel(s);
    haptics.select();
    playSound('select', { volume: 0.4, throttleMs: 40 });
  };

  const onPile = (i: number) => {
    if (won || stuck) return;
    const locked = isLocked(level, game, i);
    if (!sel) {
      if (locked) {
        haptics.light();
        return;
      }
      if (game.board[i] === null) {
        toast.show('Pick a gem for this empty pile first', ui.soft, 1100);
        return;
      }
      select({ k: 'pile', i });
      return;
    }
    if (sel.k === 'pile') {
      if (sel.i === i) {
        setSel(null);
        return;
      }
      if (locked) return reject('That pile is locked in');
      if (game.board[i] === game.board[sel.i]) {
        select({ k: 'pile', i });
        return;
      }
      commit({ t: 'swap', a: sel.i, b: i });
      return;
    }
    if (locked) return reject('That pile is locked in');
    if (sel.k === 'tray') {
      if (game.tray[sel.slot] === game.board[i]) return reject('Same colour already there');
      commit({ t: 'place', slot: sel.slot, cell: i });
      return;
    }
    if (game.supply[sel.idx] === game.board[i]) return reject('Same colour already there');
    commit({ t: 'supply', idx: sel.idx, cell: i });
  };

  tapRef.current = (fx: number, fy: number) => {
    const { s, x, y } = zr.current;
    const px = W / 2 + (fx - W / 2 - x) / s;
    const py = H / 2 + (fy - H / 2 - y) / s;
    const cx = Math.floor(px / cs);
    const cy = Math.floor(py / cs);
    const at = (xx: number, yy: number) => (xx < 0 || yy < 0 || xx >= level.w || yy >= level.h ? -1 : level.cellPile[yy * level.w + xx]);
    let p = at(cx, cy);
    if (p < 0) {
      // Forgiving taps: nearest pile cell among the 8 neighbours.
      let bd = Infinity;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const q = at(cx + dx, cy + dy);
          if (q < 0) continue;
          const d = ((cx + dx + 0.5) * cs - px) ** 2 + ((cy + dy + 0.5) * cs - py) ** 2;
          if (d < bd) {
            bd = d;
            p = q;
          }
        }
      }
    }
    if (p >= 0) onPile(p);
    else if (sel) setSel(null);
  };

  const onTray = (slot: number) => {
    if (won || stuck) return;
    if (sel?.k === 'pile') {
      const target = game.tray[slot] === null ? slot : freeSlot(game);
      if (target < 0) return reject('Tray full!', true);
      commit({ t: 'stash', a: sel.i, slot: target });
      return;
    }
    if (game.tray[slot] === null) {
      if (sel) setSel(null);
      return;
    }
    if (sel?.k === 'tray' && sel.slot === slot) return setSel(null);
    select({ k: 'tray', slot });
  };

  const onSupply = (idx: number) => {
    if (won || stuck) return;
    if (sel?.k === 'sup' && sel.idx === idx) return setSel(null);
    select({ k: 'sup', idx });
  };

  /* ---- boosters ---- */
  const spendBooster = (kind: 'wand' | 'brush' | 'magnet') => {
    setCharges((c) => ({ ...c, [kind]: c[kind] - 1 }));
    setBoostersUsed((b) => b + 1);
    playSound('coin', { volume: 0.6 });
  };
  const onWand = () => {
    if (won || stuck) return;
    if (charges.wand <= 0) return reject('No wands left');
    const m = nextMove(level, game);
    if (!m) return reject('No helpful move found');
    if (commit(m, true)) spendBooster('wand');
  };
  const onBrush = () => {
    if (won || stuck) return;
    if (charges.brush <= 0) return reject('No brushes left');
    if (sel?.k !== 'pile') {
      toast.show('Select a wrong pile, then Brush', ui.accent, 1300);
      return;
    }
    const m = brushMove(level, game, sel.i);
    if ('error' in m) return reject(m.error, m.error === 'Tray full!');
    if (commit(m, true)) spendBooster('brush');
  };
  const onMagnet = () => {
    if (won || stuck) return;
    if (charges.magnet <= 0) return reject('No magnets left');
    const c = sel?.k === 'pile' ? level.target[sel.i] : selColor;
    if (!c) {
      toast.show('Select a gem (or a pile), then Magnet', ui.accent, 1300);
      return;
    }
    const plan = magnetPlan(level, game, c);
    if (!plan.moves.length) return reject(`No free ${nameOf(c).toLowerCase()} gems to pull`);
    commitState(plan.state, plan.fixed, true);
    spendBooster('magnet');
  };

  /* ---- render ---- */
  const selectedPile = sel?.k === 'pile' ? sel.i : -1;
  const slotSize = Math.min(44, Math.floor((width - 120) / Math.max(4, def.tray)) - 6);
  const hint =
    sel?.k === 'pile'
      ? 'Tap a pile to swap, or the tray to stash'
      : sel
        ? 'Tap a pile to place this gem'
        : (def.hint ?? 'Tap a wrong pile, then where its colour belongs');

  return (
    <View style={{ flex: 1 }}>
      <StageHud
        stage={stage}
        progress={correct / total}
        right={
          <View style={[styles.movePill, { backgroundColor: ui.card, borderColor: ui.cardBorder }]}>
            <Text style={[styles.moveNum, { color: moves > def.par ? colors.orange : ui.ink }]}>{moves}</Text>
            <Text style={[styles.moveLbl, { color: ui.soft }]}>PAR {def.par}</Text>
          </View>
        }
      />

      {/* Canvas */}
      <View style={{ alignItems: 'center' }}>
        <Animated.View
          style={[
            styles.frame,
            {
              backgroundColor: ui.canvas,
              borderColor: won ? colors.yellow : ui.frame,
              transform: [{ scale: z.reveal.interpolate({ inputRange: [0, 1], outputRange: [1, 1.03] }) }],
            },
          ]}
        >
          <View style={{ width: W, height: H, overflow: 'hidden', borderRadius: 10 }} {...pan.panHandlers}>
            <Animated.View pointerEvents="none" style={{ width: W, height: H, transform: [{ translateX: z.x }, { translateY: z.y }, { scale: z.s }] }}>
              <Mosaic level={level} geom={geom} board={game.board} peek={peek} dots={dots} ui={ui} dark={dark} W={W} H={H} />
              <Animated.View style={[StyleSheet.absoluteFill, { opacity: z.pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 0.55] }) }]}>
                <Highlights level={level} geom={geom} selected={peek ? -1 : selectedPile} guide={guidePiles} ui={ui} W={W} H={H} />
              </Animated.View>
              {sparks.map((sp) => (
                <Sparkle key={sp.id} x={sp.x} y={sp.y} color={sp.color} size={cs} />
              ))}
            </Animated.View>
          </View>
        </Animated.View>
      </View>

      {/* Tool row */}
      <View style={styles.toolRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.fixedTxt, { color: ui.ink }]}>
            {correct}/{total} piles fixed
          </Text>
          <Text numberOfLines={1} style={[styles.hintTxt, { color: ui.soft }]}>
            {hint}
          </Text>
        </View>
        <ToolChip glyph="•" label={dots ? 'Hide colour dots' : 'Show colour dots'} ui={ui} active={dots} onPress={() => setDots((d) => !d)} />
        <ToolChip glyph="🔍" label={guide ? 'Guide off' : 'Guide on'} ui={ui} active={guide} onPress={() => setGuide((g) => !g)} />
        <ToolChip glyph="−" label="Zoom out" ui={ui} onPress={() => zoomBy(1 / 1.5)} />
        <ToolChip glyph="+" label="Zoom in" ui={ui} onPress={() => zoomBy(1.5)} />
        <ToolChip glyph="⤢" label="Fit" ui={ui} onPress={() => setZ(1, 0, 0, true)} />
      </View>

      {/* Dock */}
      <Animated.View
        style={[
          styles.dock,
          {
            backgroundColor: ui.card,
            borderColor: usedSlots === def.tray ? colors.orange : ui.cardBorder,
            transform: [{ translateX: z.shake.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) }],
          },
        ]}
      >
        <View style={styles.dockRow}>
          <Pressable onPress={() => (sel?.k === 'pile' ? onTray(Math.max(0, freeSlot(game))) : undefined)} style={styles.dockHead}>
            <Text style={[styles.dockLbl, { color: ui.soft }]}>TRAY</Text>
            <Text style={[styles.dockCount, { color: usedSlots === def.tray ? colors.orange : ui.ink }]}>
              {usedSlots}/{def.tray}
            </Text>
          </Pressable>
          <View style={styles.slots}>
            {game.tray.map((c, slot) => {
              const active = sel?.k === 'tray' && sel.slot === slot;
              const drop = sel?.k === 'pile' && c === null;
              return (
                <Pressable key={slot} onPress={() => onTray(slot)} accessibilityLabel={c ? `Tray ${nameOf(c)}` : 'Empty tray slot'}>
                  <View
                    style={[
                      styles.slot,
                      {
                        width: slotSize + 6,
                        height: slotSize + 6,
                        backgroundColor: ui.well,
                        borderColor: active ? ui.select : drop ? ui.accent : ui.cardBorder,
                        borderStyle: c || active ? 'solid' : 'dashed',
                        borderWidth: active ? 3 : 2,
                      },
                    ]}
                  >
                    {c ? <Gem color={c} size={slotSize - 4} /> : <Text style={{ color: drop ? ui.accent : ui.soft, fontWeight: '900', fontSize: 16 }}>{drop ? '↓' : '+'}</Text>}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
        {hasSupply ? (
          <View style={[styles.dockRow, { marginTop: 6 }]}>
            <View style={styles.dockHead}>
              <Text style={[styles.dockLbl, { color: ui.soft }]}>SUPPLY</Text>
            </View>
            <View style={[styles.slots, { justifyContent: 'flex-start' }]}>
              {game.supply.length === 0 ? <Text style={{ color: ui.soft, fontWeight: '700', fontSize: 12 }}>all used</Text> : null}
              {game.supply.map((c, idx) => {
                const active = sel?.k === 'sup' && sel.idx === idx;
                return (
                  <Pressable key={`${idx}:${c}`} onPress={() => onSupply(idx)} accessibilityLabel={`Supply ${nameOf(c)}`} style={[styles.supGem, active && { borderColor: ui.select, backgroundColor: ui.well }]}>
                    <Gem color={c} size={30} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </Animated.View>

      {/* Boosters */}
      <View style={styles.boostRow}>
        <BoosterBtn icon="↶" label="Undo" ui={ui} onPress={undo} disabled={!history.length || won} />
        <BoosterBtn
          icon="👀"
          label="Peek"
          ui={ui}
          active={peek}
          onPressIn={() => {
            setPeek(true);
            haptics.select();
          }}
          onPressOut={() => setPeek(false)}
        />
        <BoosterBtn icon="🪄" label="Wand" count={charges.wand} ui={ui} onPress={onWand} disabled={charges.wand <= 0 || won} />
        <BoosterBtn icon="🖌️" label="Brush" count={charges.brush} ui={ui} onPress={onBrush} disabled={charges.brush <= 0 || won} active={sel?.k === 'pile' && charges.brush > 0} />
        <BoosterBtn icon="🧲" label="Magnet" count={charges.magnet} ui={ui} onPress={onMagnet} disabled={charges.magnet <= 0 || won} active={!!selColor && sel?.k !== 'pile' && charges.magnet > 0} />
      </View>

      {toast.node}

      <ResultOverlay
        visible={stuck}
        kind="lose"
        title="Tray full!"
        message="There's no room left to finish the picture. Undo a move or start over."
        primary={{ label: 'Undo', onPress: undo, color: colors.blue }}
        secondary={{ label: 'Retry', onPress: onRetry }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function JewelPileGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const mode = useThemeMode();
  const ui = UI[mode];
  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, Math.min(initialLevel ?? progress.level, LEVELS.length - 1)));
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<null | { moves: number; stars: number; boosters: number }>(null);
  const level = useMemo(() => buildLevel(LEVELS[levelIdx], figure(LEVELS[levelIdx].figure)), [levelIdx]);
  const def = level.def;

  const restart = () => {
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const goLevel = (lv: number) => {
    setLevelIdx(lv);
    restart();
  };
  const onWin = (moves: number, boosters: number) => {
    const stars = starsFor(moves, def.par, boosters);
    setResult({ moves, stars, boosters });
    recordWin(ID, { unlockLevel: levelIdx + 1, score: levelIdx + 1 });
    recordLevelStars(ID, levelIdx, stars);
  };

  return (
    <GameScreen
      bg={ui.bgTop}
      header={<GameHeader title="Jewel Pile Match" subtitle={def.name} right={<IconPill glyph="↻" label="Restart level" onPress={restart} />} help={HELP_JPILE} />}
    >
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="jpBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={ui.bgTop} />
            <Stop offset="1" stopColor={ui.bgBottom} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#jpBg)" />
      </Svg>
      <Play key={`${levelIdx}:${attempt}`} level={level} stage={levelIdx + 1} onWin={onWin} onRetry={restart} />
      <ResultOverlay
        visible={result !== null}
        kind="win"
        title={result && result.stars === 3 ? 'Picture perfect!' : 'Masterpiece!'}
        message={`${def.name} restored${result && result.moves <= def.par ? ' within par' : ''}${result?.boosters ? ` · ${result.boosters} booster${result.boosters > 1 ? 's' : ''} used` : ''}.`}
        stats={[
          { label: 'Moves', value: result?.moves ?? 0 },
          { label: 'Par', value: def.par },
          { label: 'Stars', value: '★'.repeat(result?.stars ?? 1) + '☆'.repeat(3 - (result?.stars ?? 1)) },
        ]}
        primary={levelIdx < LEVELS.length - 1 ? { label: 'Next level', onPress: () => goLevel(levelIdx + 1) } : { label: 'Play again', onPress: restart }}
        secondary={{ label: 'Replay', onPress: restart }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  movePill: { flexDirection: 'row', alignItems: 'baseline', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, borderWidth: 1.5 },
  moveNum: { fontWeight: '900', fontSize: 17 },
  moveLbl: { fontWeight: '800', fontSize: 10, letterSpacing: 0.5 },
  frame: { padding: 5, borderRadius: radius.md, borderWidth: 2 },
  toolRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, marginTop: 8 },
  fixedTxt: { fontWeight: '900', fontSize: 13 },
  hintTxt: { fontWeight: '700', fontSize: 11, marginTop: 1 },
  chip: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  dock: { marginTop: 8, marginHorizontal: 14, paddingHorizontal: 10, paddingVertical: 8, borderRadius: radius.lg, borderWidth: 2 },
  dockRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dockHead: { minWidth: 46, alignItems: 'center' },
  dockLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  dockCount: { fontSize: 15, fontWeight: '900' },
  slots: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 6 },
  slot: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  supGem: { padding: 2, borderRadius: 10, borderWidth: 2.5, borderColor: 'transparent' },
  boostRow: { flexDirection: 'row', gap: 7, paddingHorizontal: 14, marginTop: 10 },
  boostFace: { alignItems: 'center', justifyContent: 'center', paddingVertical: 7, borderRadius: 14, borderBottomWidth: 4 },
  boostLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 0.4, marginTop: 1 },
  badge: { position: 'absolute', top: -5, right: -3, minWidth: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: '#FFFFFF' },
  badgeTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
});
