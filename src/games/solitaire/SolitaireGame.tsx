import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import {
  Alert,
  Animated,
  AppState,
  Easing,
  PanResponder,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type PanResponderGestureState,
} from 'react-native';
import { GameHeader, GameScreen, PressableScale, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { colors } from '@/design/theme';
import { getProgress, recordPlay, recordWin, updateProgress, useProgress, useThemeMode } from '@/storage/store';
import { CardView } from './CardView';
import { randomSeed } from './deal';
import { HELP_KLONDIKE } from './help';
import { colX, dropPile, hitTest, layoutCards, makeGeo, type Geo, type Hit, type Slot } from './layout';
import {
  allFaceUp,
  applyMove,
  autoPlan,
  canDraw,
  canMove,
  decodeMoves,
  encodeMoves,
  hints,
  isFound,
  isWon,
  newGame,
  pickAt,
  replay,
  resolveTap,
  sourceCards,
  stockHasPlay,
  type Card,
  type Pick,
  type DrawMode,
  type Move,
  type State,
} from './logic';

const ID = 'klondike';
const DRAG_SLOP = 8;
const MOVE_MS = 190;

/** Felt + chrome per theme (cards look the same in both, faces slightly warmer in Dark). */
const FELT = {
  light: {
    bg: '#1F7A4D',
    slot: 'rgba(255,255,255,0.30)',
    slotFill: 'rgba(0,0,0,0.10)',
    slotText: 'rgba(255,255,255,0.35)',
    chip: 'rgba(0,0,0,0.16)',
    chipOn: '#FFFFFF',
    chipText: 'rgba(255,255,255,0.85)',
    chipTextOn: '#17643E',
    text: '#FFFFFF',
    soft: 'rgba(255,255,255,0.7)',
  },
  dark: {
    bg: '#14302F',
    slot: 'rgba(160,220,210,0.24)',
    slotFill: 'rgba(0,0,0,0.2)',
    slotText: 'rgba(160,220,210,0.3)',
    chip: 'rgba(255,255,255,0.08)',
    chipOn: '#2BD4C3',
    chipText: 'rgba(230,245,242,0.8)',
    chipTextOn: '#0F2423',
    text: '#E9F4F2',
    soft: 'rgba(220,240,236,0.6)',
  },
} as const;

/* ------------------------------- persistence ------------------------------ */

type Saved = { seed: number; draw: DrawMode; m: string; t: number; won?: boolean };
type Extra = {
  draw?: DrawMode;
  current?: Saved;
  streak?: number;
  bestStreak?: number;
  bestTimeSec?: number;
  fewestMoves?: number;
};

type Session = {
  seed: number;
  draw: DrawMode;
  /** history[0] is the deal; the last entry is the current position (undo pops it). */
  history: State[];
  moves: Move[];
  won: boolean;
  /** Bumped on every new deal to trigger the deal animation. */
  deal: number;
  /** Cards that just moved (drawn above everything while they fly). */
  boost: Card[];
};

const readExtra = (): Extra => (getProgress(ID).extra ?? {}) as Extra;

function freshSession(draw: DrawMode, deal: number, seed = randomSeed()): Session {
  return { seed, draw, history: [newGame(seed, draw)], moves: [], won: false, deal, boost: [] };
}

function loadSession(): { s: Session; t: number } {
  const ex = readExtra();
  const draw: DrawMode = ex.draw === 3 ? 3 : 1;
  const cur = ex.current;
  if (cur && typeof cur.seed === 'number' && (cur.draw === 1 || cur.draw === 3) && typeof cur.m === 'string' && !cur.won) {
    const moves = decodeMoves(cur.m);
    if (moves) {
      const r = replay(cur.seed, cur.draw, moves);
      const last = r.states[r.states.length - 1];
      if (!isWon(last)) {
        return {
          s: { seed: cur.seed, draw: cur.draw, history: r.states, moves: moves.slice(0, r.valid), won: false, deal: 0, boost: [] },
          t: typeof cur.t === 'number' && cur.t > 0 ? cur.t : 0,
        };
      }
    }
  }
  return { s: freshSession(draw, 0), t: 0 };
}

/** Card → location code, to find which cards changed piles between two states. */
function locations(s: State): Int16Array {
  const a = new Int16Array(52);
  s.stock.forEach((c, i) => (a[c] = 1000 + i));
  s.waste.forEach((c, i) => (a[c] = 2000 + i));
  s.found.forEach((f, fi) => f.forEach((c, i) => (a[c] = 3000 + fi * 100 + i)));
  s.tab.forEach((col, ci) => col.cards.forEach((c, i) => (a[c] = 4000 + ci * 100 + i)));
  return a;
}
function movedCards(a: State, b: State): Card[] {
  const la = locations(a);
  const lb = locations(b);
  const out: Card[] = [];
  for (let c = 0; c < 52; c++) if (la[c] !== lb[c]) out.push(c);
  return out;
}

/** Wall-clock ms (only ever called from handlers/effects). */
const wallClock = () => Date.now();

const fmtTime = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
};

/* ---------------------------------- game ---------------------------------- */

type Pickup = Pick;
type Drag = Pickup & { base: { x: number; y: number }[]; target: number };
type Touch = { hit: Hit | null; x: number; y: number; drag: Drag | null };
type Src = 'tap' | 'drag' | 'auto';

const pickup = (s: State, hit: Hit): Pickup | null => pickAt(s, hit.pile, hit.index);

export default function SolitaireGame() {
  const router = useRouter();
  const mode = useThemeMode();
  const felt = FELT[mode];
  const progress = useProgress(ID);
  const streak = ((progress.extra as Extra | undefined)?.streak as number | undefined) ?? 0;
  const toast = useToast();

  const [boot] = useState(loadSession);
  const [sess, setSess] = useState<Session>(boot.s);
  const sessRef = useRef(sess);
  const clock = useRef<{ base: number; since: number | null }>({ base: boot.t, since: null });
  const [shownSec, setShownSec] = useState(Math.floor(boot.t / 1000));
  const [geo, setGeo] = useState<Geo | null>(null);
  const [lifted, setLifted] = useState<Card[] | null>(null);
  const [sel, setSel] = useState<Pickup | null>(null);
  const [hint, setHint] = useState<{ cards: Card[] } | null>(null);
  const [autoRunning, setAutoRunning] = useState(false);
  const [celebrating, setCelebrating] = useState(false);
  const [resultVisible, setResultVisible] = useState(false);
  const [result, setResult] = useState<{ moves: number; secs: number; streak: number; bestTime: number; fewest: number } | null>(null);

  const boardRef = useRef<ComponentRef<typeof View>>(null);
  const offRef = useRef({ x: 0, y: 0 });
  const posRef = useRef<Animated.ValueXY[] | null>(null);
  if (!posRef.current) posRef.current = Array.from({ length: 52 }, () => new Animated.ValueXY({ x: 0, y: 0 }));
  const pos = posRef.current;
  const touch = useRef<Touch | null>(null);
  const selRef = useRef<Pickup | null>(null);
  const autoRef = useRef(false);
  const helpOpen = useRef(false);
  const appActive = useRef(true);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hintIdx = useRef({ at: -1, k: 0 });

  const cur = sess.history[sess.history.length - 1];
  const L = useMemo(() => (geo ? layoutCards(cur, geo) : null), [cur, geo]);
  const layoutRef = useRef<Slot[] | null>(L);
  layoutRef.current = L;

  /* ------------------------------ clock & save ------------------------------ */

  const elapsed = () => clock.current.base + (clock.current.since !== null ? wallClock() - clock.current.since : 0);
  const pauseClock = () => {
    clock.current = { base: elapsed(), since: null };
  };
  const runClock = () => {
    const s = sessRef.current;
    if (clock.current.since === null && !s.won && s.moves.length > 0 && !helpOpen.current && appActive.current) clock.current.since = wallClock();
  };

  const flushSave = () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const s = sessRef.current;
    const current: Saved = { seed: s.seed, draw: s.draw, m: encodeMoves(s.moves), t: Math.round(elapsed()), won: s.won };
    updateProgress(ID, (p) => ({ extra: { ...p.extra, current } }));
  };
  const scheduleSave = () => {
    if (saveTimer.current) return;
    saveTimer.current = setTimeout(flushSave, 500);
  };

  const schedule = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };

  const select = (p: Pickup | null) => {
    if (selRef.current === p) return;
    selRef.current = p;
    setSel(p);
  };

  /** Any position change (move, draw, undo, new deal) drops the tap selection. */
  const commit = (ns: Session) => {
    select(null);
    sessRef.current = ns;
    setSess(ns);
    scheduleSave();
  };

  /* --------------------------------- moves --------------------------------- */

  const feedback = (m: Move, before: State, src: Src) => {
    if (m.t === 'draw') {
      if (!before.stock.length) {
        playSound('whoosh');
        haptics.light();
      } else {
        playSound('tap');
        haptics.select();
      }
      return;
    }
    if (isFound(m.to)) {
      if (src === 'auto') {
        playSound('pop', { volume: 0.7 });
        haptics.light();
      } else {
        playSound('success', { volume: 0.6 });
        haptics.success();
      }
    } else {
      playSound('pop');
      haptics.light();
    }
  };

  const celebrate = () => {
    const g = geo;
    const s = sessRef.current.history[sessRef.current.history.length - 1];
    if (!g) {
      setResultVisible(true);
      return;
    }
    setCelebrating(true);
    const order: Card[] = [];
    for (let k = 12; k >= 0; k--) for (const f of s.found) if (f[k] !== undefined) order.push(f[k]);
    playSound('whoosh');
    order.forEach((c, i) => {
      const tx = Math.random() * (g.W - g.cw);
      const ty = g.H - g.ch - Math.random() * g.ch * 0.4;
      Animated.sequence([
        Animated.delay(i * 28),
        Animated.timing(pos[c], { toValue: { x: tx, y: ty }, duration: 1000 + Math.random() * 400, easing: Easing.bounce, useNativeDriver: true }),
      ]).start();
    });
    schedule(() => setResultVisible(true), order.length * 28 + 900);
  };

  const onWin = (ns: Session) => {
    const won: Session = { ...ns, won: true };
    sessRef.current = won;
    setSess(won);
    pauseClock();
    const secs = Math.max(1, Math.round(elapsed() / 1000));
    setShownSec(secs);
    const ex = readExtra();
    const nextStreak = (ex.streak ?? 0) + 1;
    const bestTime = ex.bestTimeSec ? Math.min(ex.bestTimeSec, secs) : secs;
    const fewest = ex.fewestMoves ? Math.min(ex.fewestMoves, ns.moves.length) : ns.moves.length;
    updateProgress(ID, (p) => {
      const x = (p.extra ?? {}) as Extra;
      return {
        extra: { ...p.extra, streak: nextStreak, bestStreak: Math.max(x.bestStreak ?? 0, nextStreak), bestTimeSec: bestTime, fewestMoves: fewest },
      };
    });
    // Store `best` = best win streak.
    recordWin(ID, { score: nextStreak });
    flushSave();
    setResult({ moves: ns.moves.length, secs, streak: nextStreak, bestTime, fewest });
    schedule(celebrate, 380);
  };

  const finishCommit = (ns: Session, before: State, next: State, m: Move, src: Src) => {
    feedback(m, before, src);
    commit(ns);
    runClock();
    setHint(null);
    if (isWon(next)) onWin(ns);
    else if (src !== 'auto' && !next.stock.length && !next.waste.length && allFaceUp(next)) schedule(runAuto, 350);
  };

  const doMove = (m: Move, src: Src): boolean => {
    const s = sessRef.current;
    if (s.won) return false;
    const before = s.history[s.history.length - 1];
    const next = applyMove(before, m);
    if (!next) return false;
    finishCommit({ ...s, history: [...s.history, next], moves: [...s.moves, m], boost: movedCards(before, next) }, before, next, m, src);
    return true;
  };

  function runAuto() {
    if (autoRef.current) return;
    const s = sessRef.current;
    if (s.won) return;
    const plan = autoPlan(s.history[s.history.length - 1]);
    if (!plan) return;
    autoRef.current = true;
    setAutoRunning(true);
    setHint(null);
    playSound('whoosh');
    let i = 0;
    const stop = () => {
      autoRef.current = false;
      setAutoRunning(false);
    };
    const step = () => {
      if (!autoRef.current) return;
      const m = plan[i++];
      if (!m || !doMove(m, 'auto') || sessRef.current.won) {
        stop();
        return;
      }
      schedule(step, m.t === 'draw' ? 80 : 105);
    };
    step();
  }

  const undo = () => {
    const s = sessRef.current;
    if (s.won || autoRef.current || s.history.length < 2) return;
    const shown = s.history[s.history.length - 1];
    const prev = s.history[s.history.length - 2];
    commit({ ...s, history: s.history.slice(0, -1), moves: s.moves.slice(0, -1), boost: movedCards(shown, prev) });
    setHint(null);
    haptics.light();
    playSound('tap');
  };

  const shake = (cards: Card[]) => {
    const Lc = layoutRef.current;
    if (!Lc) return;
    cards.forEach((c) => {
      const { x, y } = Lc[c];
      Animated.sequence([
        Animated.timing(pos[c], { toValue: { x: x + 5, y }, duration: 40, useNativeDriver: true }),
        Animated.timing(pos[c], { toValue: { x: x - 5, y }, duration: 70, useNativeDriver: true }),
        Animated.timing(pos[c], { toValue: { x: x + 3, y }, duration: 60, useNativeDriver: true }),
        Animated.timing(pos[c], { toValue: { x, y }, duration: 40, useNativeDriver: true }),
      ]).start();
    });
  };

  /**
   * Tap = select, then tap a destination. Tapping a face-up card selects it plus the run on top of it;
   * tapping a column/foundation moves the selection there if legal; tapping the selected card again
   * deselects. Illegal targets shake the selection and either re-select the tapped card (if it can be
   * picked up) or clear the selection. The stock always draws.
   */
  const onTap = (hit: Hit | null, x: number, y: number) => {
    const s = sessRef.current;
    const state = s.history[s.history.length - 1];
    const cur = selRef.current;
    // A tap just below a column's last card (or on an empty slot area) still targets that pile.
    const pile = hit ? hit.pile : cur && geo ? dropPile(geo, x, y) : -1;
    const r = resolveTap(state, cur, pile, hit ? hit.index : -1);
    switch (r.kind) {
      case 'draw':
        select(null);
        if (!doMove({ t: 'draw' }, 'tap')) toast.show('Stock is empty', '#2B3245', 900);
        return;
      case 'select':
        select(r.pick);
        haptics.select();
        playSound('tap', { volume: 0.5 });
        return;
      case 'deselect':
        select(null);
        haptics.select();
        return;
      case 'move':
        doMove(r.move, 'tap');
        return;
      case 'reject':
        if (cur) shake(cur.cards);
        haptics.warning();
        select(null);
        return;
      default:
        return;
    }
  };

  const showHint = (h: { cards: Card[] }) => {
    setHint(h);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 2000);
  };

  const onHint = () => {
    const s = sessRef.current;
    if (s.won || autoRef.current) return;
    const state = s.history[s.history.length - 1];
    const hs = hints(state);
    if (hs.length) {
      const k = hintIdx.current.at === s.history.length ? hintIdx.current.k + 1 : 0;
      hintIdx.current = { at: s.history.length, k };
      const m = hs[k % hs.length];
      // Source card only — the destination is left for the player to find.
      select(null);
      showHint({ cards: (sourceCards(state, m.from, m.n) ?? []).slice(0, 1) });
      haptics.select();
      return;
    }
    if (canDraw(state)) {
      showHint({ cards: state.stock.length ? [state.stock[state.stock.length - 1]] : [] });
      toast.show(stockHasPlay(state) ? 'Draw from the stock' : 'No moves — draw on, or try a new game', '#2B3245', 1600);
      return;
    }
    toast.show('No moves left — start a new game', colors.red, 1800);
  };

  /* ------------------------------- new games ------------------------------- */

  const startNew = (draw: DrawMode, keepSeed: boolean) => {
    clearTimers();
    autoRef.current = false;
    setAutoRunning(false);
    const s = sessRef.current;
    const abandoned = s.moves.length > 0 && !s.won;
    if (s.moves.length > 0 || s.won) recordPlay(ID);
    const ns = freshSession(draw, s.deal + 1, keepSeed ? s.seed : randomSeed());
    clock.current = { base: 0, since: null };
    setShownSec(0);
    hintIdx.current = { at: -1, k: 0 };
    setHint(null);
    setResultVisible(false);
    setCelebrating(false);
    setLifted(null);
    commit(ns);
    updateProgress(ID, (p) => ({ extra: { ...p.extra, draw, ...(abandoned ? { streak: 0 } : {}) } }));
    flushSave();
  };

  const askNewGame = () => {
    const s = sessRef.current;
    if (s.moves.length > 0 && !s.won) {
      Alert.alert('Start a new game?', 'This deal will count as a loss and reset your win streak.', [
        { text: 'Keep playing', style: 'cancel' },
        { text: 'New Game', style: 'destructive', onPress: () => startNew(s.draw, false) },
      ]);
    } else startNew(s.draw, false);
  };

  const onDraw = (d: DrawMode) => {
    const s = sessRef.current;
    if (d === s.draw || autoRef.current) return;
    if (s.moves.length > 0 && !s.won) {
      Alert.alert(`Switch to Draw ${d}?`, 'Changing the draw mode starts a new game. This deal will count as a loss.', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'New Game', style: 'destructive', onPress: () => startNew(d, false) },
      ]);
    } else startNew(d, !s.won);
  };

  const onHelpToggle = (open: boolean) => {
    helpOpen.current = open;
    if (open) pauseClock();
    else runClock();
  };

  /* ----------------------------- touch handling ---------------------------- */

  const grant = (e: GestureResponderEvent) => {
    touch.current = null;
    if (!geo || sessRef.current.won || autoRef.current) return;
    const x = e.nativeEvent.pageX - offRef.current.x;
    const y = e.nativeEvent.pageY - offRef.current.y;
    const s = sessRef.current;
    touch.current = { hit: hitTest(s.history[s.history.length - 1], geo, x, y), x, y, drag: null };
  };

  const move = (_e: GestureResponderEvent, g: PanResponderGestureState) => {
    const t = touch.current;
    const Lc = layoutRef.current;
    if (!t || !t.hit || !geo || !Lc) return;
    if (!t.drag) {
      if (Math.hypot(g.dx, g.dy) < DRAG_SLOP) return;
      const s = sessRef.current;
      const src = pickup(s.history[s.history.length - 1], t.hit);
      if (!src) {
        t.hit = null;
        return;
      }
      src.cards.forEach((c) => pos[c].stopAnimation());
      t.drag = { ...src, base: src.cards.map((c) => ({ x: Lc[c].x, y: Lc[c].y })), target: -1 };
      select(null);
      setLifted(src.cards);
      setHint(null);
      haptics.select();
    }
    const d = t.drag;
    d.cards.forEach((c, i) => pos[c].setValue({ x: d.base[i].x + g.dx, y: d.base[i].y + g.dy }));
    const s = sessRef.current.history[sessRef.current.history.length - 1];
    const cx = d.base[0].x + g.dx + geo.cw / 2;
    const cy = d.base[0].y + g.dy + geo.ch / 2;
    let target = -1;
    for (const p of [dropPile(geo, cx, cy), dropPile(geo, t.x + g.dx, t.y + g.dy)]) {
      if (p >= 0 && canMove(s, d.from, p, d.n)) {
        target = p;
        break;
      }
    }
    // Remembered for the drop only — legal targets are deliberately not highlighted.
    d.target = target;
  };

  const end = (g: PanResponderGestureState, cancelled: boolean) => {
    const t = touch.current;
    touch.current = null;
    if (!t) return;
    if (t.drag) {
      const d = t.drag;
      if (!cancelled && d.target >= 0 && doMove({ t: 'move', from: d.from, to: d.target, n: d.n }, 'drag')) {
        setLifted(null);
        return;
      }
      // Invalid drop: fly back, staying on top until it lands.
      const Lc = layoutRef.current;
      if (!Lc) {
        setLifted(null);
        return;
      }
      d.cards.forEach((c, i) => {
        Animated.spring(pos[c], { toValue: { x: Lc[c].x, y: Lc[c].y }, useNativeDriver: true, speed: 20, bounciness: 5 }).start(
          i === 0 ? () => setLifted((l) => (l === d.cards ? null : l)) : undefined,
        );
      });
      if (!cancelled) haptics.light();
      return;
    }
    if (!cancelled && Math.hypot(g.dx, g.dy) < DRAG_SLOP * 1.5) onTap(t.hit, t.x, t.y);
  };

  const handlers = useRef({ grant, move, end });
  handlers.current = { grant, move, end };
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (e) => handlers.current.grant(e),
        onPanResponderMove: (e, g) => handlers.current.move(e, g),
        onPanResponderRelease: (_e, g) => handlers.current.end(g, false),
        onPanResponderTerminate: (_e, g) => handlers.current.end(g, true),
      }),
    [],
  );

  const onBoardLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setGeo((g) => (g && g.W === width && g.H === height ? g : makeGeo(width, height)));
    boardRef.current?.measureInWindow((x: number, y: number) => {
      offRef.current = { x, y };
    });
  };

  /* -------------------------------- effects -------------------------------- */

  // Clock ticker, app background pause + save, cleanup.
  useEffect(() => {
    runClock();
    const iv = setInterval(() => setShownSec(Math.floor(elapsed() / 1000)), 500);
    const sub = AppState.addEventListener('change', (st) => {
      appActive.current = st === 'active';
      if (st === 'active') runClock();
      else {
        pauseClock();
        flushSave();
      }
    });
    const timerList = timers;
    const hintT = hintTimer;
    return () => {
      clearInterval(iv);
      sub.remove();
      timerList.current.forEach(clearTimeout);
      if (hintT.current) clearTimeout(hintT.current);
      autoRef.current = false;
      flushSave();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Animate cards to their slots whenever the position changes (deal: fly out from the stock).
  const prevL = useRef<Slot[] | null>(null);
  const dealSeen = useRef(boot.s.moves.length ? boot.s.deal : -1);
  useEffect(() => {
    if (!L || !geo) return;
    const prev = prevL.current;
    prevL.current = L;
    if (dealSeen.current !== sess.deal && cur.waste.length === 0 && cur.stock.length === 24) {
      dealSeen.current = sess.deal;
      const sx = colX(geo, 0);
      pos.forEach((p) => {
        p.stopAnimation();
        p.setValue({ x: sx, y: geo.topY });
      });
      let i = 0;
      for (let row = 0; row < 7; row++) {
        for (let c = row; c < 7; c++) {
          const card = cur.tab[c].cards[row];
          if (card === undefined) continue;
          Animated.timing(pos[card], {
            toValue: { x: L[card].x, y: L[card].y },
            duration: 260,
            delay: 60 + i++ * 24,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }).start();
        }
      }
      playSound('whoosh');
      return;
    }
    dealSeen.current = sess.deal;
    for (let c = 0; c < 52; c++) {
      const t = L[c];
      if (!prev) {
        pos[c].setValue({ x: t.x, y: t.y });
      } else if (prev[c].x !== t.x || prev[c].y !== t.y) {
        Animated.timing(pos[c], { toValue: { x: t.x, y: t.y }, duration: MOVE_MS, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
      }
    }
  }, [L, geo, sess.deal, cur, pos]);

  /* --------------------------------- render -------------------------------- */

  const dark = mode === 'dark';
  const boostSet = useMemo(() => new Set(sess.boost), [sess.boost]);
  const liftedSet = useMemo(() => (lifted ? new Set(lifted) : null), [lifted]);
  const hintSet = useMemo(() => (hint ? new Set(hint.cards) : null), [hint]);
  const selSet = useMemo(() => (sel ? new Set(sel.cards) : null), [sel]);
  const canAuto = useMemo(() => !sess.won && allFaceUp(cur) && autoPlan(cur) !== null, [cur, sess.won]);
  const busy = autoRunning || sess.won;

  const slotBase = geo
    ? {
        position: 'absolute' as const,
        width: geo.cw,
        height: geo.ch,
        borderRadius: Math.max(4, Math.round(geo.cw * 0.1)),
        borderWidth: 1.5,
        borderColor: felt.slot,
        backgroundColor: felt.slotFill,
        alignItems: 'center' as const,
        justifyContent: 'center' as const,
      }
    : null;
  const slotFont = geo ? Math.round(geo.cw * 0.42) : 12;

  return (
    <GameScreen
      bg={felt.bg}
      header={<GameHeader title="Solitaire" subtitle={`Klondike · Draw ${sess.draw}`} dark help={HELP_KLONDIKE} onHelpToggle={onHelpToggle} />}
    >
      <View style={styles.strip}>
        <View style={[styles.seg, { backgroundColor: felt.chip }]}>
          {([1, 3] as const).map((d) => {
            const on = d === sess.draw;
            return (
              <PressableScale
                key={d}
                haptic="select"
                accessibilityLabel={`Draw ${d}`}
                onPress={() => onDraw(d)}
                style={[styles.segBtn, on && { backgroundColor: felt.chipOn }]}
              >
                <Text style={{ color: on ? felt.chipTextOn : felt.chipText, fontWeight: '900', fontSize: 12 }}>Draw {d}</Text>
              </PressableScale>
            );
          })}
        </View>
        <View style={{ flex: 1 }} />
        <Stat label="MOVES" value={String(sess.moves.length)} fg={felt.text} soft={felt.soft} />
        <Stat label="TIME" value={fmtTime(shownSec)} fg={felt.text} soft={felt.soft} />
        <Stat label="STREAK" value={String(streak)} fg={felt.text} soft={felt.soft} />
      </View>

      <View ref={boardRef} style={styles.board} onLayout={onBoardLayout} {...pan.panHandlers}>
        {geo && L && slotBase ? (
          <>
            <View pointerEvents="none" style={[slotBase, { left: colX(geo, 0), top: geo.topY }]}>
              {!cur.stock.length ? (
                <Text style={{ color: felt.text, fontSize: slotFont, fontWeight: '900', opacity: cur.waste.length ? 0.85 : 0.25 }}>
                  {cur.waste.length ? '↻' : '✕'}
                </Text>
              ) : null}
            </View>
            {[0, 1, 2, 3].map((i) => (
              <View key={`f${i}`} pointerEvents="none" style={[slotBase, { left: colX(geo, 3 + i), top: geo.topY }]}>
                <Text style={{ color: felt.slotText, fontSize: slotFont, fontWeight: '900' }}>A</Text>
              </View>
            ))}
            {[0, 1, 2, 3, 4, 5, 6].map((i) => (
              <View key={`t${i}`} pointerEvents="none" style={[slotBase, { left: colX(geo, i), top: geo.tabY, backgroundColor: 'transparent' }]}>
                <Text style={{ color: felt.slotText, fontSize: slotFont * 0.8, fontWeight: '900' }}>K</Text>
              </View>
            ))}
            {L.map((p, c) => {
              const isLifted = !!liftedSet?.has(c);
              return (
                <CardView
                  key={c}
                  card={c}
                  faceUp={p.up}
                  w={geo.cw}
                  h={geo.ch}
                  z={isLifted ? 2000 + p.z : boostSet.has(c) ? 1000 + p.z : p.z}
                  pos={pos[c]}
                  mark={selSet?.has(c) ? 'sel' : hintSet?.has(c) ? 'hint' : 'none'}
                  buried={p.buried && !isLifted && !celebrating}
                  lifted={isLifted}
                  dark={dark}
                />
              );
            })}
          </>
        ) : null}
      </View>

      <View style={styles.toolbar}>
        <ToolButton icon="🃏" label="New" onPress={askNewGame} />
        <ToolButton icon="↩︎" label="Undo" disabled={busy || sess.history.length < 2} onPress={undo} />
        <ToolButton icon="💡" label="Hint" disabled={busy} onPress={onHint} />
        {canAuto ? <ToolButton icon="⚡" label="Auto" accent disabled={autoRunning} onPress={runAuto} /> : null}
      </View>

      <ResultOverlay
        visible={resultVisible}
        kind="win"
        title="Solved!"
        message={result ? `Best time ${fmtTime(result.bestTime)} · Fewest moves ${result.fewest}` : undefined}
        stats={
          result
            ? [
                { label: 'Moves', value: result.moves },
                { label: 'Time', value: fmtTime(result.secs) },
                { label: 'Streak', value: result.streak },
              ]
            : undefined
        }
        primary={{ label: 'New Game', onPress: () => startNew(sess.draw, false) }}
        secondary={{ label: 'Back to games', onPress: () => (router.canGoBack() ? router.back() : router.replace('/')) }}
      />
      {toast.node}
    </GameScreen>
  );
}

function Stat({ label, value, fg, soft }: { label: string; value: string; fg: string; soft: string }) {
  return (
    <View style={styles.stat}>
      <Text style={{ color: soft, fontSize: 9, fontWeight: '800', letterSpacing: 0.6 }}>{label}</Text>
      <Text style={{ color: fg, fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

function ToolButton({
  icon,
  label,
  onPress,
  disabled,
  accent,
}: {
  icon: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  accent?: boolean;
}) {
  return (
    <PressableScale
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      containerStyle={{ flex: 1 }}
      style={[
        styles.tool,
        { backgroundColor: accent ? colors.yellow : colors.card, borderColor: accent ? colors.yellowDark : colors.line, opacity: disabled ? 0.45 : 1 },
      ]}
    >
      <Text style={{ fontSize: 17, color: accent ? '#3A2A00' : colors.ink }}>{icon}</Text>
      <Text style={{ fontSize: 12, fontWeight: '900', color: accent ? '#3A2A00' : colors.ink, marginTop: 1 }}>{label}</Text>
    </PressableScale>
  );
}

const styles = StyleSheet.create({
  strip: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, paddingBottom: 6, gap: 12 },
  seg: { flexDirection: 'row', borderRadius: 999, padding: 3 },
  segBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  stat: { alignItems: 'center', minWidth: 40 },
  board: { flex: 1 },
  toolbar: { flexDirection: 'row', gap: 8, paddingHorizontal: 10, paddingTop: 6 },
  tool: { alignItems: 'center', justifyContent: 'center', paddingVertical: 7, borderRadius: 14, borderWidth: 2 },
});
