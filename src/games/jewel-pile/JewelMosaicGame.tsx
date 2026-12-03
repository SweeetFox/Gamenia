import { memo, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactElement } from 'react';
import { Animated, AppState, Easing, Modal, PanResponder, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Path, Polygon, Rect, Stop, Text as SvgText } from 'react-native-svg';
import { GameHeader, GameScreen, IconPill, PressableScale, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { colors, darken, lighten, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { getProgress, recordLevelStars, recordWin, setMuted, setSettings, updateProgress, useHapticsEnabled, useMuted, useProgress, useThemeMode } from '@/storage/store';
import { HELP_JMOSAIC } from './help';
import { LEVELS } from './levels';
import {
  applyMove,
  BOOSTERS,
  correctCount,
  decodeState,
  encodeState,
  isStuck,
  nextMove,
  parseLevel,
  rulesFor,
  SAVE_VERSION,
  starsFor,
  startState,
  top,
  type Board,
  type Move,
  type Rules,
  type SavedGame,
  type State,
} from './logic';
import { playGem, tickHaptic } from './sfx';

const ID = 'jmosaic';
const MAX_ZOOM = 3.5;
const LABEL_MIN_PX = 15;
const POOL = 14;
const HISTORY = 300;

const UI = {
  light: {
    bgTop: '#EEE6FD',
    bgBottom: '#FAF1F8',
    canvas: '#FFFDF9',
    frame: '#E2D5F4',
    tint: 0.28,
    label: '#4F4369',
    wood: '#F3E1C2',
    woodEdge: '#D5B386',
    woodWell: '#FBF0DE',
    ink: '#3E3356',
    soft: '#86799F',
    btn: '#FFFFFF',
    btnLip: '#D9CAEB',
    accent: '#9A6BEF',
    ring: '#FFFFFF',
    ringBack: '#7A4FE0',
  },
  dark: {
    bgTop: '#2B1F35',
    bgBottom: '#1D1726',
    canvas: '#211B2D',
    frame: '#43344F',
    tint: 0.22,
    label: '#E1D3F2',
    wood: '#4B382E',
    woodEdge: '#6E5241',
    woodWell: '#3A2B24',
    ink: '#F4EBFF',
    soft: '#BBA9CF',
    btn: '#3B3049',
    btnLip: '#1F1829',
    accent: '#C29BFF',
    ring: '#FFFFFF',
    ringBack: '#B98CFF',
  },
};
type Ui = (typeof UI)['light'];

const f2 = (n: number) => (Math.round(n * 1000) / 1000).toString();
const lum = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
};

/* ------------------------------------------------------------------ */
/* Path builders (cell units)                                          */
/* ------------------------------------------------------------------ */

function octRel(r: number) {
  const pts: [number, number][] = [];
  for (let k = 0; k < 8; k++) {
    const a = ((22.5 + 45 * k) * Math.PI) / 180;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  let rel = '';
  for (let k = 1; k < 8; k++) rel += `l${f2(pts[k][0] - pts[k - 1][0])} ${f2(pts[k][1] - pts[k - 1][1])}`;
  return { x0: pts[0][0], y0: pts[0][1], rel: `${rel}z` };
}
const BODY_BIG = octRel(0.47);
const TABLE_BIG = octRel(0.28);
const BODY_SMALL = octRel(0.33);
const TABLE_SMALL = octRel(0.19);
const circleD = (cx: number, cy: number, r: number) => `M${f2(cx - r)} ${f2(cy)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
const cxOf = (b: Board, i: number) => (i % b.size) + 0.5;
const cyOf = (b: Board, i: number) => Math.floor(i / b.size) + 0.5;

type GemD = { body: string; table: string; spec: string };
function gemPaths(b: Board, cells: number[], small: boolean): GemD {
  const B = small ? BODY_SMALL : BODY_BIG;
  const T = small ? TABLE_SMALL : TABLE_BIG;
  const k = small ? 0.7 : 1;
  let body = '';
  let table = '';
  let spec = '';
  for (const i of cells) {
    const cx = cxOf(b, i);
    const cy = cyOf(b, i);
    body += `M${f2(cx + B.x0)} ${f2(cy + B.y0)}${B.rel}`;
    table += `M${f2(cx - 0.04 * k + T.x0)} ${f2(cy - 0.05 * k + T.y0)}${T.rel}`;
    spec += circleD(cx - 0.17 * k, cy - 0.2 * k, 0.075 * k);
  }
  return { body, table, spec };
}

/* ------------------------------------------------------------------ */
/* SVG layers                                                          */
/* ------------------------------------------------------------------ */

/** Static sockets: a tinted disc + a ring in the target colour (the ring stays visible around misplaced gems). */
const Sockets = memo(function Sockets({ board, ui }: { board: Board; ui: Ui }) {
  const discs = useMemo(() => board.byColor.map((cells) => cells.map((i) => circleD(cxOf(board, i), cyOf(board, i), 0.44)).join('')), [board]);
  return (
    <G>
      {discs.map((d, c) => (
        <G key={c}>
          <Path d={d} fill={board.palette[c].hex} fillOpacity={ui.tint} />
          <Path d={d} fill="none" stroke={board.palette[c].hex} strokeWidth={0.09} strokeOpacity={0.95} />
        </G>
      ))}
    </G>
  );
});

type Win = { x0: number; y0: number; x1: number; y1: number } | null;

const Labels = memo(function Labels({ board, win, ui }: { board: Board; win: Win; ui: Ui }) {
  if (!win) return null;
  const out: ReactElement[] = [];
  for (let y = Math.max(0, win.y0); y <= Math.min(board.size - 1, win.y1); y++) {
    for (let x = Math.max(0, win.x0); x <= Math.min(board.size - 1, win.x1); x++) {
      const c = board.color[y * board.size + x];
      if (c < 0) continue;
      out.push(
        <SvgText key={y * board.size + x} x={x + 0.5} y={y + 0.66} fontSize={0.44} fontWeight="700" textAnchor="middle" fill={ui.label}>
          {board.palette[c].symbol}
        </SvgText>,
      );
    }
  }
  return <G>{out}</G>;
});

const GemLayer = memo(function GemLayer({ big, small, hex }: { big: GemD; small: GemD; hex: string }) {
  if (!big.body && !small.body) return null;
  const edge = darken(hex, 0.42);
  const face = lighten(hex, 0.32);
  return (
    <G>
      {big.body ? (
        <G>
          <Path d={big.body} fill={hex} stroke={edge} strokeWidth={0.05} />
          <Path d={big.table} fill={face} />
          <Path d={big.spec} fill="#FFFFFF" fillOpacity={0.9} />
        </G>
      ) : null}
      {small.body ? (
        <G>
          <Path d={small.body} fill={hex} stroke={edge} strokeWidth={0.05} />
          <Path d={small.table} fill={face} />
          <Path d={small.spec} fill="#FFFFFF" fillOpacity={0.9} />
        </G>
      ) : null}
    </G>
  );
});

const Highlight = memo(function Highlight({ d, ui, size, W }: { d: string; ui: Ui; size: number; W: number }) {
  return (
    <Svg width={W} height={W} viewBox={`0 0 ${size} ${size}`}>
      <Path d={d} fill="none" stroke={ui.ringBack} strokeWidth={0.16} />
      <Path d={d} fill="none" stroke={ui.ring} strokeWidth={0.07} />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Faceted jewel sprite (tray)                                         */
/* ------------------------------------------------------------------ */

function octPts(cx: number, cy: number, r: number) {
  const p: string[] = [];
  for (let k = 0; k < 8; k++) {
    const a = ((22.5 + 45 * k) * Math.PI) / 180;
    p.push(`${f2(cx + r * Math.cos(a))},${f2(cy + r * Math.sin(a))}`);
  }
  return p.join(' ');
}
const SP_OUT = octPts(50, 50, 46);
const SP_IN = octPts(48, 46, 27);

const Jewel = memo(function Jewel({ hex, size }: { hex: string; size: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      <Polygon points={SP_OUT} fill={hex} stroke={darken(hex, 0.45)} strokeWidth={5} />
      <Polygon points="50,4 82,18 66,30 34,30 18,18" fill={lighten(hex, 0.45)} opacity={0.9} />
      <Polygon points="82,82 50,96 18,82 34,70 66,70" fill={darken(hex, 0.2)} opacity={0.8} />
      <Polygon points={SP_IN} fill={lighten(hex, 0.22)} />
      <Circle cx={34} cy={30} r={7} fill="#FFFFFF" opacity={0.9} />
    </Svg>
  );
});

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */

function Chip({ glyph, label, ui, onPress, disabled }: { glyph: string; label: string; ui: Ui; onPress: () => void; disabled?: boolean }) {
  return (
    <PressableScale onPress={onPress} disabled={disabled} accessibilityLabel={label} style={[styles.chip, { backgroundColor: ui.btn, borderColor: ui.frame, opacity: disabled ? 0.4 : 1 }]}>
      <Text style={{ fontSize: 15, fontWeight: '900', color: ui.ink }}>{glyph}</Text>
    </PressableScale>
  );
}

function ToolBtn({ icon, label, count, ui, onPress, active, disabled }: { icon: string; label: string; count?: number; ui: Ui; onPress: () => void; active?: boolean; disabled?: boolean }) {
  return (
    <PressableScale containerStyle={{ flex: 1 }} onPress={onPress} disabled={disabled} accessibilityLabel={`${label}${count !== undefined ? `, ${count} left` : ''}`}>
      <View style={[styles.tool, { backgroundColor: active ? ui.accent : ui.btn, borderBottomColor: active ? darken(ui.accent, 0.3) : ui.btnLip, borderColor: active ? ui.accent : ui.frame, opacity: disabled ? 0.45 : 1 }]}>
        <Text style={{ fontSize: 21 }}>{icon}</Text>
        <Text style={[styles.toolLbl, { color: active ? '#FFFFFF' : ui.ink }]}>{label}</Text>
        {count !== undefined ? (
          <View style={[styles.badge, { backgroundColor: count > 0 ? colors.red : ui.soft }]}>
            <Text style={styles.badgeTxt}>{count}</Text>
          </View>
        ) : null}
      </View>
    </PressableScale>
  );
}

function Toggle({ label, value, onChange, ui }: { label: string; value: boolean; onChange: (v: boolean) => void; ui: Ui }) {
  return (
    <Pressable onPress={() => onChange(!value)} style={styles.setRow} accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label}>
      <Text style={[styles.setLbl, { color: ui.ink }]}>{label}</Text>
      <View style={[styles.switch, { backgroundColor: value ? ui.accent : ui.frame }]}>
        <View style={[styles.knob, { transform: [{ translateX: value ? 20 : 0 }] }]} />
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ */
/* Save helpers (v2; older formats are ignored)                        */
/* ------------------------------------------------------------------ */

type SaveRoot = { v: number; levels: Record<string, SavedGame> };
function saveRoot(): SaveRoot | null {
  const m = getProgress(ID).extra?.mosaic as SaveRoot | undefined;
  return m && m.v === SAVE_VERSION && m.levels && typeof m.levels === 'object' ? m : null;
}
function readSave(id: string): SavedGame | null {
  return saveRoot()?.levels[id] ?? null;
}
function writeSave(id: string, s: SavedGame | null) {
  updateProgress(ID, (p) => {
    const root = p.extra?.mosaic as SaveRoot | undefined;
    const levels = { ...(root && root.v === SAVE_VERSION ? root.levels : {}) };
    if (s) levels[id] = s;
    else delete levels[id];
    return { extra: { ...p.extra, mosaic: { v: SAVE_VERSION, levels } } };
  });
}

/* ------------------------------------------------------------------ */
/* Play (keyed per level + attempt)                                    */
/* ------------------------------------------------------------------ */

type Zoom = { s: number; x: number; y: number };
type Hist = { s: State; moves: number; anchor: number };
type Charges = { wand: number; roller: number; magnet: number };

function Play({ board, rules, fresh, paused, hints, onWin, onRetry, openSettings }: { board: Board; rules: Rules; fresh: boolean; paused: boolean; hints: boolean; onWin: (moves: number, boosters: number) => void; onRetry: () => void; openSettings: () => void }) {
  const ui = UI[useThemeMode()];
  const { width, height } = useWindowDimensions();
  const toast = useToast();

  /* ---- state (resumed from save) ---- */
  const [init] = useState(() => {
    const saved = fresh ? null : readSave(board.id);
    const st = (saved && decodeState(board, saved, rules)) || null;
    return {
      state: st ?? startState(board, rules.slots),
      moves: st && saved ? saved.m : 0,
      used: st && saved ? saved.u : 0,
      charges: st && saved ? { wand: saved.w, roller: saved.r, magnet: saved.mg } : { ...BOOSTERS },
    };
  });
  const [game, setGame] = useState<State>(init.state);
  const [moves, setMoves] = useState(init.moves);
  const [used, setUsed] = useState(init.used);
  const [charges, setCharges] = useState<Charges>(init.charges);
  const [history, setHistory] = useState<Hist[]>([]);
  const [armed, setArmed] = useState<null | 'roller' | 'magnet'>(null);
  const [won, setWon] = useState(false);
  const [stuck, setStuck] = useState(false);
  const [labelWin, setLabelWin] = useState<Win>(null);
  const anchor = useRef(-1);
  const wonRef = useRef(false);
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  /* ---- layout ---- */
  const trayH = 78 + (rules.cap - 1) * 10;
  const reserved = 300 + trayH;
  const W = Math.floor(Math.max(220, Math.min(width - 24, height - reserved)));
  const cs = W / board.size;

  /* ---- timers / save ---- */
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const snap = useRef({ game, moves, used, charges });
  snap.current = { game, moves, used, charges };
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    if (wonRef.current) return;
    const { game: g, moves: m, used: u, charges: c } = snap.current;
    writeSave(board.id, { ...encodeState(board, g), m, u, w: c.wand, r: c.roller, mg: c.magnet });
  };
  const flushRef = useRef(flushSave);
  flushRef.current = flushSave;
  const scheduleSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => flushRef.current(), 1200);
  };
  // A restart must win over the previous board's unmount flush (which runs before this mount effect).
  useEffect(() => {
    if (fresh) writeSave(board.id, null);
  }, [fresh, board.id]);
  useEffect(() => {
    const list = timers.current;
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active' && saveTimer.current) flushRef.current();
    });
    return () => {
      list.forEach(clearTimeout);
      sub.remove();
      if (saveTimer.current) flushRef.current();
    };
  }, []);

  /* ---- zoom & pan ---- */
  const [anim] = useState(() => ({
    s: new Animated.Value(1),
    x: new Animated.Value(0),
    y: new Animated.Value(0),
    pulse: new Animated.Value(0),
    shimmer: new Animated.Value(0),
    shake: new Animated.Value(0),
    pool: Array.from({ length: POOL }, () => ({ x: new Animated.Value(-999), y: new Animated.Value(-999), t: new Animated.Value(1) })),
  }));
  const zr = useRef<Zoom>({ s: 1, x: 0, y: 0 });
  const dims = useRef({ W, cs });
  dims.current = { W, cs };
  const visibleWin = (z: Zoom): Win => {
    if (cs * z.s < LABEL_MIN_PX) return null;
    const toC = (f: number, t: number) => (W / 2 + (f - W / 2 - t) / z.s) / cs;
    return { x0: Math.floor(toC(0, z.x)) - 1, x1: Math.ceil(toC(W, z.x)) + 1, y0: Math.floor(toC(0, z.y)) - 1, y1: Math.ceil(toC(W, z.y)) + 1 };
  };
  const updateLabels = (z: Zoom) => {
    const w = visibleWin(z);
    setLabelWin((old) => (old && w && old.x0 === w.x0 && old.x1 === w.x1 && old.y0 === w.y0 && old.y1 === w.y1 ? old : w));
  };
  const clampZ = (s: number, x: number, y: number): Zoom => {
    const ss = Math.max(1, Math.min(MAX_ZOOM, s));
    const m = ((ss - 1) * dims.current.W) / 2;
    return { s: ss, x: Math.max(-m, Math.min(m, x)), y: Math.max(-m, Math.min(m, y)) };
  };
  const setZ = (s: number, x: number, y: number, animate = false) => {
    const z = clampZ(s, x, y);
    zr.current = z;
    if (animate) {
      const cfg = { duration: 220, easing: Easing.out(Easing.quad), useNativeDriver: true };
      Animated.parallel([Animated.timing(anim.s, { toValue: z.s, ...cfg }), Animated.timing(anim.x, { toValue: z.x, ...cfg }), Animated.timing(anim.y, { toValue: z.y, ...cfg })]).start();
      updateLabels(z);
    } else {
      anim.s.setValue(z.s);
      anim.x.setValue(z.x);
      anim.y.setValue(z.y);
    }
  };
  const zoomBy = (f: number) => {
    const { s, x, y } = zr.current;
    const ns = Math.max(1, Math.min(MAX_ZOOM, s * f));
    setZ(ns, (x * ns) / s, (y * ns) / s, true);
    haptics.select();
  };
  const [initialLabels] = useState(() => (cs >= LABEL_MIN_PX ? { x0: 0, y0: 0, x1: board.size, y1: board.size } : null));
  const shownLabels = labelWin ?? (zr.current.s === 1 ? initialLabels : null);

  useEffect(() => {
    if (paused) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(anim.pulse, { toValue: 1, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(anim.pulse, { toValue: 0, duration: 650, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [paused, anim.pulse]);

  /* ---- effects ---- */
  const poolIdx = useRef(0);
  const pop = (i: number) => {
    const p = anim.pool[poolIdx.current++ % POOL];
    p.x.setValue(cxOf(board, i) * cs);
    p.y.setValue(cyOf(board, i) * cs);
    p.t.setValue(0);
    Animated.timing(p.t, { toValue: 1, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };
  const shakeTray = () => {
    anim.shake.setValue(0);
    Animated.sequence([
      Animated.timing(anim.shake, { toValue: 1, duration: 45, useNativeDriver: true }),
      Animated.timing(anim.shake, { toValue: -1, duration: 70, useNativeDriver: true }),
      Animated.timing(anim.shake, { toValue: 0.6, duration: 60, useNativeDriver: true }),
      Animated.timing(anim.shake, { toValue: 0, duration: 60, useNativeDriver: true }),
    ]).start();
  };
  const reject = (msg: string, tray = false) => {
    haptics.error();
    playSound('error', { volume: 0.4, throttleMs: 200 });
    if (tray) shakeTray();
    toast.show(msg, colors.red, 1100);
  };

  /* ---- moves ---- */
  const celebrate = (finalMoves: number, finalUsed: number) => {
    wonRef.current = true;
    setWon(true);
    setArmed(null);
    if (saveTimer.current) clearTimeout(saveTimer.current);
    writeSave(board.id, null);
    setZ(1, 0, 0, true);
    anim.shimmer.setValue(0);
    Animated.timing(anim.shimmer, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
    const step = Math.max(1, Math.floor(board.cells.length / 40));
    board.cells.forEach((i, k) => {
      if (k % step === 0) later(() => pop(i), ((i % board.size) + Math.floor(i / board.size)) * 16);
    });
    playSound('win');
    haptics.success();
    later(() => onWin(finalMoves, finalUsed), 1700);
  };

  /** Applies a move; `booster` moves don't count toward the move total. Returns success. */
  const commit = (m: Move, booster: null | keyof Charges = null): boolean => {
    if (wonRef.current || pausedRef.current) return false;
    const res = applyMove(board, game, m, rules);
    if (!res.ok) {
      if (res.reason === 'inventory full') reject('Tray full — place a batch first', true);
      else if (res.reason === 'no room') reject('No empty socket wants that colour yet', true);
      else if (res.reason === 'locked') reject('Already in place ✓');
      return false;
    }
    const nm = moves + (booster ? 0 : 1);
    const nu = used + (booster ? 1 : 0);
    setHistory((h) => [...h.slice(-HISTORY + 1), { s: game, moves, anchor: anchor.current }]);
    setGame(res.state);
    setMoves(nm);
    if (booster) {
      setUsed(nu);
      setCharges((c) => ({ ...c, [booster]: c[booster] - 1 }));
      playSound('coin', { volume: 0.6 });
    }
    if (m.t === 'pick') {
      anchor.current = m.cell;
      playSound('whoosh', { volume: 0.35, throttleMs: 60 });
      tickHaptic();
      res.cells.slice(0, 4).forEach(pop);
    } else {
      res.cells.slice(0, POOL).forEach((i, k) => later(() => pop(i), k * 22));
      [0, 1, 2].slice(0, Math.min(3, res.cells.length)).forEach((k) => later(() => playGem(0.5), k * 50));
      haptics.success();
    }
    scheduleSave();
    if (correctCount(board, res.state) === board.cells.length) celebrate(nm, nu);
    else if (isStuck(board, res.state, rules)) setStuck(true);
    return true;
  };

  const undo = () => {
    if (!history.length || won) return;
    const h = history[history.length - 1];
    setGame(h.s);
    setMoves(h.moves);
    anchor.current = h.anchor;
    setHistory((hs) => hs.slice(0, -1));
    setStuck(false);
    scheduleSave();
    haptics.light();
    playSound('whoosh', { volume: 0.3 });
  };

  const onCell = (i: number) => {
    if (won || stuck) return;
    if (board.color[i] < 0) return;
    if (game.cur[i] < 0) {
      if (hints) toast.show(`Empty socket for colour ${board.palette[board.color[i]].symbol} — tap a batch in the tray`, ui.accent, 1300);
      anchor.current = i;
      haptics.select();
      return;
    }
    if (game.cur[i] === board.color[i]) {
      haptics.light();
      pop(i);
      toast.show('Already in place ✓', ui.accent, 800);
      return;
    }
    if (armed === 'roller') {
      if (commit({ t: 'pick', cell: i, big: true }, 'roller')) setArmed(null);
      return;
    }
    commit({ t: 'pick', cell: i });
  };

  const onBatch = (slot: number, idx: number) => {
    if (won || stuck) return;
    const stack = game.inv[slot];
    const bt = stack[idx];
    if (!bt) return;
    if (armed === 'magnet') {
      if (commit({ t: 'magnet', c: bt.c, anchor: anchor.current }, 'magnet')) setArmed(null);
      return;
    }
    if (idx !== stack.length - 1) {
      reject('Buried — place the batch on top first');
      return;
    }
    commit({ t: 'deploy', slot, anchor: anchor.current });
  };

  const onWand = () => {
    if (won || stuck || charges.wand <= 0) return;
    const m = nextMove(board, game, rules, anchor.current);
    if (!m) return reject('No good move found');
    commit(m, 'wand');
  };
  const toggleArm = (k: 'roller' | 'magnet') => {
    if (won || stuck) return;
    if (armed === k) return setArmed(null);
    if (charges[k] <= 0) return;
    setArmed(k);
    haptics.select();
    toast.show(k === 'roller' ? 'Roller armed: tap a jewel to lift a double batch' : 'Magnet armed: tap any batch in the tray', ui.accent, 1300);
  };

  /* ---- gestures: one finger taps (or pans when zoomed), two fingers pinch/pan ---- */
  const frameRef = useRef<ComponentRef<typeof View>>(null);
  const origin = useRef({ x: 0, y: 0 });
  const measure = () =>
    frameRef.current?.measureInWindow((x: number, y: number) => {
      origin.current = { x, y };
    });
  const gest = useRef({ mode: 'none' as 'none' | 'tap' | 'pan' | 'zoom' | 'wait', s0: 1, x0: 0, y0: 0, d0: 1, mx0: 0, my0: 0, px: 0, py: 0 });
  type Touches = readonly { pageX: number; pageY: number }[];
  const tapRef = useRef((_fx: number, _fy: number) => {});
  tapRef.current = (fx, fy) => {
    const z = zr.current;
    const px = (W / 2 + (fx - W / 2 - z.x) / z.s) / cs;
    const py = (W / 2 + (fy - W / 2 - z.y) / z.s) / cs;
    const x = Math.floor(px);
    const y = Math.floor(py);
    if (x < 0 || y < 0 || x >= board.size || y >= board.size) return;
    onCell(y * board.size + x);
  };
  const api = useRef({ grant: (_t: Touches) => {}, move: (_t: Touches) => {}, release: () => {} });
  api.current = {
    grant: (t) => {
      measure();
      const g = gest.current;
      g.mode = t.length >= 2 ? 'none' : 'tap';
      g.px = t[0].pageX;
      g.py = t[0].pageY;
      g.x0 = zr.current.x;
      g.y0 = zr.current.y;
      if (t.length >= 2) api.current.move(t);
    },
    move: (t) => {
      const g = gest.current;
      if (g.mode === 'wait') return;
      if (t.length >= 2) {
        const ax = t[0].pageX - origin.current.x;
        const ay = t[0].pageY - origin.current.y;
        const bx = t[1].pageX - origin.current.x;
        const by = t[1].pageY - origin.current.y;
        const d = Math.max(12, Math.hypot(ax - bx, ay - by));
        const mx = (ax + bx) / 2;
        const my = (ay + by) / 2;
        if (g.mode !== 'zoom') {
          g.mode = 'zoom';
          g.s0 = zr.current.s;
          g.x0 = zr.current.x;
          g.y0 = zr.current.y;
          g.d0 = d;
          g.mx0 = mx;
          g.my0 = my;
        }
        const w = dims.current.W;
        const s = Math.max(1, Math.min(MAX_ZOOM, (g.s0 * d) / g.d0));
        const px = w / 2 + (g.mx0 - w / 2 - g.x0) / g.s0;
        const py = w / 2 + (g.my0 - w / 2 - g.y0) / g.s0;
        setZ(s, mx - w / 2 - s * (px - w / 2), my - w / 2 - s * (py - w / 2));
        return;
      }
      if (g.mode === 'zoom') {
        g.mode = 'wait';
        updateLabels(zr.current);
        return;
      }
      if (!t.length) return;
      const dx = t[0].pageX - g.px;
      const dy = t[0].pageY - g.py;
      if (g.mode === 'tap' && Math.hypot(dx, dy) > 8) g.mode = zr.current.s > 1.01 ? 'pan' : 'wait';
      if (g.mode === 'pan') setZ(zr.current.s, g.x0 + dx, g.y0 + dy);
    },
    release: () => {
      const g = gest.current;
      if (g.mode === 'tap') tapRef.current(g.px - origin.current.x, g.py - origin.current.y);
      if (g.mode === 'zoom' || g.mode === 'pan') updateLabels(zr.current);
      g.mode = 'none';
    },
  };
  const [pan] = useState(() =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => api.current.grant(e.nativeEvent.touches.length ? e.nativeEvent.touches : [e.nativeEvent]),
      onPanResponderMove: (e) => api.current.move(e.nativeEvent.touches),
      onPanResponderRelease: () => api.current.release(),
      onPanResponderTerminate: () => {
        gest.current.mode = 'none';
      },
    }),
  );

  /* ---- derived render data ---- */
  const gems = useMemo(() => {
    const big: number[][] = board.palette.map(() => []);
    const small: number[][] = board.palette.map(() => []);
    for (const i of board.cells) {
      const c = game.cur[i];
      if (c < 0) continue;
      (c === board.color[i] ? big : small)[c].push(i);
    }
    return board.palette.map((_, c) => ({ big: gemPaths(board, big[c], false), small: gemPaths(board, small[c], true) }));
  }, [board, game]);
  // Per-colour memo stability: reuse previous path objects when unchanged so GemLayer skips re-rendering.
  const gemCache = useRef<{ big: GemD; small: GemD }[]>([]);
  const stableGems = gems.map((g, c) => {
    const prev = gemCache.current[c];
    if (prev && prev.big.body === g.big.body && prev.small.body === g.small.body) return prev;
    gemCache.current[c] = g;
    return g;
  });
  const correct = correctCount(board, game);
  const pct = Math.floor((correct / board.cells.length) * 100);
  const activeColours = useMemo(() => {
    const set = new Set<number>();
    game.inv.forEach((_, k) => {
      const bt = top(game, k);
      if (bt) set.add(bt.c);
    });
    return set;
  }, [game]);
  const hiD = useMemo(() => {
    if (!hints || won) return '';
    let d = '';
    for (const c of activeColours) for (const i of board.byColor[c]) if (game.cur[i] < 0) d += circleD(cxOf(board, i), cyOf(board, i), 0.4);
    return d;
  }, [hints, won, activeColours, board, game]);

  /* ---- tray layout ---- */
  const slotW = Math.floor((width - 28 - 20) / rules.slots) - 6;
  const jewel = Math.min(40, slotW - 18);

  return (
    <View style={{ flex: 1 }}>
      {/* progress + zoom row */}
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <View style={[styles.bar, { backgroundColor: ui.frame }]}>
            <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: ui.accent }]} />
          </View>
          <Text style={[styles.pct, { color: ui.ink }]}>
            {pct}% · moves {moves}
            <Text style={{ color: ui.soft }}> / par {rules.par}</Text>
          </Text>
        </View>
        <Chip glyph="−" label="Zoom out" ui={ui} onPress={() => zoomBy(1 / 1.5)} />
        <Chip glyph="+" label="Zoom in" ui={ui} onPress={() => zoomBy(1.5)} />
        <Chip glyph="⤢" label="Fit" ui={ui} onPress={() => setZ(1, 0, 0, true)} />
      </View>

      {/* canvas */}
      <View style={{ alignItems: 'center', marginTop: 6 }}>
        <View style={[styles.frame, { backgroundColor: ui.canvas, borderColor: won ? colors.yellow : ui.frame }]}>
          <View ref={frameRef} onLayout={measure} style={{ width: W, height: W, overflow: 'hidden', borderRadius: 12 }} {...pan.panHandlers}>
            <Animated.View pointerEvents="none" style={{ width: W, height: W, transform: [{ translateX: anim.x }, { translateY: anim.y }, { scale: anim.s }] }}>
              <Svg width={W} height={W} viewBox={`0 0 ${board.size} ${board.size}`}>
                <Sockets board={board} ui={ui} />
                <Labels board={board} win={shownLabels} ui={ui} />
                {stableGems.map((g, c) => (
                  <GemLayer key={c} big={g.big} small={g.small} hex={board.palette[c].hex} />
                ))}
              </Svg>
              {hiD ? (
                <Animated.View style={[StyleSheet.absoluteFill, { opacity: anim.pulse.interpolate({ inputRange: [0, 1], outputRange: [0.95, 0.35] }) }]}>
                  <Highlight d={hiD} ui={ui} size={board.size} W={W} />
                </Animated.View>
              ) : null}
              {anim.pool.map((p, k) => (
                <Animated.View
                  key={k}
                  style={[
                    styles.pop,
                    {
                      width: cs * 2.4,
                      height: cs * 2.4,
                      marginLeft: -cs * 1.2,
                      marginTop: -cs * 1.2,
                      borderRadius: cs * 1.2,
                      borderWidth: Math.max(1.5, cs * 0.16),
                      opacity: p.t.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                      transform: [{ translateX: p.x }, { translateY: p.y }, { scale: p.t.interpolate({ inputRange: [0, 1], outputRange: [0.25, 1.15] }) }],
                    },
                  ]}
                >
                  <Text style={[styles.popStar, { fontSize: Math.max(8, cs * 0.9) }]}>✦</Text>
                </Animated.View>
              ))}
            </Animated.View>
            {won ? (
              <Animated.View
                pointerEvents="none"
                style={[styles.shimmer, { width: W * 0.45, height: W * 1.8, top: -W * 0.4, transform: [{ translateX: anim.shimmer.interpolate({ inputRange: [0, 1], outputRange: [-W * 0.6, W * 1.2] }) }, { rotate: '20deg' }] }]}
              >
                <Svg width="100%" height="100%">
                  <Defs>
                    <LinearGradient id="jmShim" x1="0" y1="0" x2="1" y2="0">
                      <Stop offset="0" stopColor="#FFFFFF" stopOpacity={0} />
                      <Stop offset="0.5" stopColor="#FFFFFF" stopOpacity={0.75} />
                      <Stop offset="1" stopColor="#FFFFFF" stopOpacity={0} />
                    </LinearGradient>
                  </Defs>
                  <Rect width="100%" height="100%" fill="url(#jmShim)" />
                </Svg>
              </Animated.View>
            ) : null}
          </View>
        </View>
      </View>

      {/* inventory tray */}
      <Animated.View style={[styles.tray, { backgroundColor: ui.wood, borderColor: armed === 'magnet' ? ui.accent : ui.woodEdge, transform: [{ translateX: anim.shake.interpolate({ inputRange: [-1, 1], outputRange: [-9, 9] }) }] }]}>
        {game.inv.map((stack, k) => (
          <View key={k} style={[styles.slot, { width: slotW, height: trayH - 16, backgroundColor: ui.woodWell, borderColor: stack.length >= rules.cap ? colors.orange : ui.woodEdge, borderStyle: stack.length ? 'solid' : 'dashed' }]}>
            {stack.length === 0 ? <Text style={{ color: ui.soft, fontWeight: '900', fontSize: 18 }}>+</Text> : null}
            {stack.map((bt, idx) => {
              const isTop = idx === stack.length - 1;
              const depth = stack.length - 1 - idx;
              const hex = board.palette[bt.c].hex;
              const sz = isTop ? jewel : jewel * 0.72;
              return (
                <Pressable
                  key={idx}
                  onPress={() => onBatch(k, idx)}
                  accessibilityLabel={`${board.palette[bt.c].name} batch of ${bt.n}${isTop ? '' : ', buried'}`}
                  style={[styles.batch, { bottom: 4 + depth * 11, zIndex: 10 - depth, opacity: isTop || armed === 'magnet' ? 1 : 0.5 }]}
                >
                  <View>
                    <Jewel hex={hex} size={sz} />
                    <View style={StyleSheet.absoluteFill} pointerEvents="none">
                      <Text style={[styles.sym, { fontSize: Math.max(9, sz * 0.32), color: lum(hex) > 0.6 ? '#2E2440' : '#FFFFFF' }]}>{board.palette[bt.c].symbol}</Text>
                    </View>
                  </View>
                  <View style={[styles.cnt, { backgroundColor: isTop ? ui.ink : ui.soft }]}>
                    <Text style={styles.cntTxt}>{isTop ? bt.n : '🔒'}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        ))}
      </Animated.View>

      {/* toolbar */}
      <View style={styles.toolRow}>
        <ToolBtn icon="↶" label="Undo" ui={ui} onPress={undo} disabled={!history.length || won} />
        <ToolBtn icon="🪄" label="Wand" count={charges.wand} ui={ui} onPress={onWand} disabled={charges.wand <= 0 || won} />
        <ToolBtn icon="🖌️" label="Roller" count={charges.roller} ui={ui} onPress={() => toggleArm('roller')} active={armed === 'roller'} disabled={(charges.roller <= 0 && armed !== 'roller') || won} />
        <ToolBtn icon="🧲" label="Magnet" count={charges.magnet} ui={ui} onPress={() => toggleArm('magnet')} active={armed === 'magnet'} disabled={(charges.magnet <= 0 && armed !== 'magnet') || won} />
        <ToolBtn icon="⚙️" label="Settings" ui={ui} onPress={openSettings} />
      </View>
      {toast.node}

      <ResultOverlay
        visible={stuck}
        kind="lose"
        title="Out of moves!"
        message="The tray is full and no top batch fits any empty socket. Undo a move or start over."
        primary={{ label: 'Undo', onPress: undo, color: colors.blue }}
        secondary={{ label: 'Retry', onPress: onRetry }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

export default function JewelMosaicGame({ initialLevel }: GameProps) {
  const progress = useProgress(ID);
  const ui = UI[useThemeMode()];
  const muted = useMuted();
  const hapticsOn = useHapticsEnabled();
  const [levelIdx, setLevelIdx] = useState(() => Math.max(0, Math.min(initialLevel ?? progress.level, LEVELS.length - 1)));
  const [attempt, setAttempt] = useState(0);
  const [fresh, setFresh] = useState(false);
  const [paused, setPaused] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [result, setResult] = useState<null | { stars: number; moves: number; boosters: number }>(null);
  const hints = (progress.extra?.hints as boolean | undefined) ?? true;
  const board = useMemo(() => parseLevel(LEVELS[levelIdx]), [levelIdx]);
  const rules = rulesFor(board.id);

  const restart = () => {
    writeSave(board.id, null);
    setFresh(true);
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const goLevel = (lv: number) => {
    setLevelIdx(lv);
    setFresh(false);
    setResult(null);
    setAttempt((a) => a + 1);
  };
  const onWin = (moves: number, boosters: number) => {
    const stars = starsFor(moves, rules.par, boosters);
    setResult({ stars, moves, boosters });
    recordWin(ID, { unlockLevel: levelIdx + 1, score: levelIdx + 1 });
    recordLevelStars(ID, levelIdx, stars);
  };

  return (
    <GameScreen
      bg={ui.bgTop}
      header={<GameHeader title="Jewel Mosaic" subtitle={`${levelIdx + 1}. ${board.name}`} right={<IconPill glyph="↻" label="Restart picture" onPress={restart} />} help={HELP_JMOSAIC} onHelpToggle={setPaused} />}
    >
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="jmBg" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={ui.bgTop} />
            <Stop offset="1" stopColor={ui.bgBottom} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#jmBg)" />
      </Svg>
      <Play
        key={`${levelIdx}:${attempt}`}
        board={board}
        rules={rules}
        fresh={fresh}
        paused={paused || settingsOpen}
        hints={hints}
        onWin={onWin}
        onRetry={restart}
        openSettings={() => setSettingsOpen(true)}
      />

      <Modal visible={settingsOpen} transparent animationType="fade" onRequestClose={() => setSettingsOpen(false)}>
        <Pressable style={styles.scrim} onPress={() => setSettingsOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: ui.canvas, borderColor: ui.frame }]} onPress={() => {}}>
            <Text style={[styles.sheetTitle, { color: ui.ink }]}>Settings</Text>
            <Toggle label="Sound effects" value={!muted} onChange={(v) => setMuted(!v)} ui={ui} />
            <Toggle label="Haptics" value={hapticsOn} onChange={(v) => setSettings({ haptics: v })} ui={ui} />
            <Toggle label="Colour highlight hints" value={hints} onChange={(v) => updateProgress(ID, (p) => ({ extra: { ...p.extra, hints: v } }))} ui={ui} />
            <PressableScale onPress={() => setSettingsOpen(false)} style={[styles.sheetBtn, { backgroundColor: ui.accent }]}>
              <Text style={{ color: '#FFFFFF', fontWeight: '900', fontSize: 15 }}>DONE</Text>
            </PressableScale>
          </Pressable>
        </Pressable>
      </Modal>

      <ResultOverlay
        visible={result !== null}
        kind="win"
        title={result?.stars === 3 ? 'Dazzling!' : 'Masterpiece!'}
        message={`${board.name} is complete${result?.boosters ? ` · ${result.boosters} booster${result.boosters > 1 ? 's' : ''} used` : ''}.`}
        stats={[
          { label: 'Moves', value: result?.moves ?? 0 },
          { label: 'Par', value: rules.par },
          { label: 'Stars', value: '★'.repeat(result?.stars ?? 1) + '☆'.repeat(3 - (result?.stars ?? 1)) },
        ]}
        primary={levelIdx < LEVELS.length - 1 ? { label: 'Next picture', onPress: () => goLevel(levelIdx + 1) } : { label: 'Play again', onPress: restart }}
        secondary={{ label: 'Replay', onPress: restart }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  topRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, marginTop: 2 },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  pct: { fontSize: 12, fontWeight: '800', marginTop: 3 },
  chip: { width: 34, height: 34, borderRadius: 17, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  frame: { padding: 5, borderRadius: radius.md, borderWidth: 2.5 },
  pop: { position: 'absolute', left: 0, top: 0, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  popStar: { color: '#FFF3B0', fontWeight: '900', textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: 2 },
  shimmer: { position: 'absolute', left: 0 },
  tray: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10, marginHorizontal: 14, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.lg, borderWidth: 3, borderBottomWidth: 6 },
  slot: { borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  batch: { position: 'absolute', alignItems: 'center' },
  sym: { position: 'absolute', left: 0, right: 0, top: '28%', textAlign: 'center', fontWeight: '900' },
  cnt: { position: 'absolute', right: -10, bottom: -2, minWidth: 20, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  cntTxt: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  toolRow: { flexDirection: 'row', gap: 7, paddingHorizontal: 14, marginTop: 10 },
  tool: { alignItems: 'center', justifyContent: 'center', paddingVertical: 7, borderRadius: 16, borderWidth: 2, borderBottomWidth: 5 },
  toolLbl: { fontSize: 10, fontWeight: '900', letterSpacing: 0.3, marginTop: 1 },
  badge: { position: 'absolute', top: -7, right: -4, minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, borderWidth: 2, borderColor: '#FFFFFF' },
  badgeTxt: { color: '#FFFFFF', fontSize: 11, fontWeight: '900' },
  scrim: { flex: 1, backgroundColor: 'rgba(20,14,30,0.55)', justifyContent: 'center', padding: 24 },
  sheet: { borderRadius: radius.xl, padding: 20, borderWidth: 2, gap: 6, maxWidth: 420, width: '100%', alignSelf: 'center' },
  sheetTitle: { fontSize: 20, fontWeight: '900', textAlign: 'center', marginBottom: 6 },
  setRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  setLbl: { fontSize: 16, fontWeight: '800' },
  switch: { width: 48, height: 28, borderRadius: 14, padding: 3 },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  sheetBtn: { marginTop: 8, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center' },
});
