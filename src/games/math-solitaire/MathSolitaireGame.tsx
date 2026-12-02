import { memo, useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, Easing, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { ChunkyButton, GameHeader, GameScreen, IconPill, ResultOverlay, useToast } from '@/design/components';
import { haptics } from '@/design/haptics';
import { playSound } from '@/design/sound';
import { colors, radius } from '@/design/theme';
import type { GameProps } from '@/games';
import { getProgress, recordPlay, recordWin, updateProgress, useThemeMode } from '@/storage/store';
import { dealName, generateDeal, randomSeed, type Deal, type Tier } from './deal';
import { HELP_MSOLITAIRE } from './help';
import {
  applyMove,
  canDraw,
  canMove,
  canRecycle,
  cardsAt,
  decodeMove,
  destinations,
  encodeMove,
  foundationFor,
  initialState,
  isLegal,
  isWon,
  legalMoves,
  locate,
  samePlace,
  solve,
  stateKey,
  type Card,
  type Level,
  type Move,
  type Place,
  type SolveResult,
  type State,
} from './logic';

const ID = 'msolitaire';
const HINTS_PER_DEAL = 3;
const MOVE_MS = 260;
const OP_COLORS: Record<string, string> = { '+': '#2BB673', '−': '#1C9BE6', '×': '#F08A00', '÷': '#9B5BD6', n: '#6B7488' };
const TIER_COLORS: Record<Tier, string> = { easy: '#2BB673', medium: '#F08A00', hard: '#E5484D' };
const TIER_LABEL: Record<Tier, string> = { easy: 'Easy', medium: 'Medium', hard: 'Hard' };
const BACK = '#3D4FD0';
const SEL = '#FFC800';
const HINT = '#2BD4C3';
const DEST = '#58CC02';

type Mark = 'sel' | 'hint' | 'dest' | null;
type Sel = { from: Place; n: number } | null;
type Entry = { s: State; moved: number[]; code: string | null };
type Counters = { hintsLeft: number; hintsUsed: number; undos: number };

/** What is persisted in `extra.current` so leaving and coming back resumes the same deal. */
type Saved = { seed: number; moves: string[] } & Counters;
/** Persisted per-game extras. */
type Extra = { current?: Saved; streak?: number; fewest?: number };

const readExtra = (): Extra => (getProgress(ID).extra ?? {}) as Extra;
const writeExtra = (patch: Partial<Extra>) => updateProgress(ID, (p) => ({ extra: { ...(p.extra ?? {}), ...patch } }));

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

type Rect = { x: number; y: number; w: number; h: number };
type Geo = {
  cw: number;
  ch: number;
  found: Rect[];
  stock: Rect;
  waste: Rect;
  fan: number;
  reserve: Rect;
  colX: number[];
  tabY: number;
  tabH: number;
};

function makeGeo(level: Level, W: number, H: number): Geo {
  const C = level.columns.length;
  const pad = C >= 7 ? 6 : 8;
  const gap = C >= 7 ? 4 : 5;
  const cw = Math.floor(Math.min(66, (W - 2 * pad - gap * (C - 1)) / C));
  const ch = Math.round(cw * 1.32);
  const F = level.targets.length;
  const fw = Math.floor(Math.min(86, (W - 2 * pad - 6 * (F - 1)) / F));
  const fh = Math.round(Math.min(74, Math.max(56, ch * 0.86)));
  const fx0 = (W - (F * fw + (F - 1) * 6)) / 2;
  const found = level.targets.map((_, i) => ({ x: fx0 + i * (fw + 6), y: 2, w: fw, h: fh }));
  const rowY = fh + 10;
  const stock = { x: pad + 2, y: rowY, w: cw, h: ch };
  const waste = { x: pad + 2 + cw + 10, y: rowY, w: cw, h: ch };
  const reserve = { x: W - pad - 2 - cw, y: rowY, w: cw, h: ch };
  const tw = C * cw + (C - 1) * gap;
  const colX = level.columns.map((_, i) => (W - tw) / 2 + i * (cw + gap));
  const tabY = rowY + ch + 12;
  return { cw, ch, found, stock, waste, fan: Math.round(cw * 0.32), reserve, colX, tabY, tabH: Math.max(ch, H - tabY - 4) };
}

type Pos = { x: number; y: number; z: number; faceUp: boolean; inFound: boolean };

function layoutCards(level: Level, s: State, g: Geo, lifted: Set<number>, raised: Set<number>): Pos[] {
  const out: Pos[] = new Array(level.cards.length);
  s.stock.forEach((id, k) => (out[id] = { x: g.stock.x, y: g.stock.y, z: 1 + k, faceUp: false, inFound: false }));
  const L = s.waste.length;
  s.waste.forEach((id, k) => {
    const slot = Math.max(0, k - (L - 3));
    out[id] = { x: g.waste.x + slot * g.fan, y: g.waste.y, z: 60 + k, faceUp: true, inFound: false };
  });
  if (s.reserve >= 0) out[s.reserve] = { x: g.reserve.x, y: g.reserve.y, z: 60, faceUp: true, inFound: false };
  s.found.forEach((ids, i) => {
    const f = g.found[i];
    ids.forEach((id) => (out[id] = { x: f.x + (f.w - g.cw) / 2, y: f.y + (f.h - g.ch) / 2, z: 2, faceUp: true, inFound: true }));
  });
  s.cols.forEach((col, i) => {
    const d = s.down[i];
    const u = col.length - d;
    let downOff = Math.max(7, g.ch * 0.14);
    let upOff = g.ch * 0.3;
    const need = d * downOff + Math.max(0, u - 1) * upOff;
    const room = g.tabH - g.ch;
    if (need > room && need > 0) {
      const k = Math.max(0.2, room / need);
      downOff *= k;
      upOff *= k;
    }
    let y = g.tabY;
    col.forEach((id, k) => {
      out[id] = { x: g.colX[i], y, z: 100 + k, faceUp: k >= d, inFound: false };
      y += k < d ? downOff : upOff;
    });
  });
  for (let id = 0; id < out.length; id++) {
    const p = out[id];
    if (!p) continue;
    if (raised.has(id)) p.z += 400;
    if (lifted.has(id)) {
      p.y -= 6;
      p.z += 400;
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Card sprite                                                         */
/* ------------------------------------------------------------------ */

const BACK_GLYPHS = ['+', '×', '−', '÷', '+', '×'];

const CardSprite = memo(function CardSprite({
  id,
  card,
  x,
  y,
  z,
  faceUp,
  inFound,
  cw,
  ch,
  mark,
  interactive,
  dealDelay,
  startX,
  startY,
  faceColor,
  inkColor,
  onPress,
}: {
  id: number;
  card: Card;
  x: number;
  y: number;
  z: number;
  faceUp: boolean;
  inFound: boolean;
  cw: number;
  ch: number;
  mark: Mark;
  interactive: boolean;
  /** Delay of the opening deal animation (from the deck at startX/startY). */
  dealDelay: number;
  startX: number;
  startY: number;
  faceColor: string;
  inkColor: string;
  onPress: (id: number, long: boolean) => void;
}) {
  const [a] = useState(() => ({
    x: new Animated.Value(startX),
    y: new Animated.Value(startY),
    flip: new Animated.Value(0),
    scale: new Animated.Value(1),
    op: new Animated.Value(1),
  }));
  const first = useRef(true);

  useEffect(() => {
    const delay = first.current ? dealDelay : 0;
    if (!inFound) {
      a.op.setValue(1);
      Animated.spring(a.scale, { toValue: 1, useNativeDriver: true, speed: 30, bounciness: 6 }).start();
    }
    const ease = Easing.out(Easing.cubic);
    const dur = inFound ? MOVE_MS + 80 : MOVE_MS;
    Animated.parallel([
      Animated.timing(a.x, { toValue: x, duration: dur, delay, easing: ease, useNativeDriver: true }),
      Animated.timing(a.y, { toValue: y, duration: dur, delay, easing: ease, useNativeDriver: true }),
    ]).start(({ finished }) => {
      if (finished && inFound) {
        Animated.parallel([
          Animated.timing(a.scale, { toValue: 0.55, duration: 180, useNativeDriver: true }),
          Animated.timing(a.op, { toValue: 0, duration: 180, useNativeDriver: true }),
        ]).start();
      }
    });
  }, [a, x, y, inFound, dealDelay]);

  useEffect(() => {
    const isFirst = first.current;
    first.current = false;
    const delay = isFirst ? dealDelay + MOVE_MS : faceUp ? 140 : 0;
    Animated.timing(a.flip, { toValue: faceUp ? 1 : 0, duration: 240, delay, easing: Easing.inOut(Easing.quad), useNativeDriver: true }).start();
  }, [a, faceUp, dealDelay]);

  const scaleX = a.flip.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.02, 1] });
  const backOp = a.flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [1, 1, 0, 0] });
  const faceOp = a.flip.interpolate({ inputRange: [0, 0.5, 0.51, 1], outputRange: [0, 0, 1, 1] });

  const tint = OP_COLORS[card.op ?? 'n'];
  const border = mark === 'sel' ? SEL : mark === 'hint' ? HINT : mark === 'dest' ? DEST : tint;
  const bw = mark ? 3 : 2;
  const strip = Math.max(10, Math.round(cw * 0.2));
  // Size by text length so long equations ("38 − 25") never truncate, even where
  // adjustsFontSizeToFit is unsupported (Android/web).
  const big = Math.max(10, Math.min(Math.round(cw * (card.op ? 0.28 : 0.42)), Math.floor((cw - 10) / (card.text.length * 0.56))));
  const pip = Math.max(12, Math.round(cw * 0.25));

  const body = (
    <>
      <Animated.View style={[StyleSheet.absoluteFill, styles.back, { opacity: backOp }]}>
        <View style={styles.backInner}>
          {BACK_GLYPHS.map((gl, k) => (
            <Text key={k} style={[styles.backGlyph, { fontSize: Math.round(cw * 0.2) }]}>
              {gl}
            </Text>
          ))}
        </View>
      </Animated.View>
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          styles.face,
          { opacity: faceOp, backgroundColor: faceColor, borderColor: border, borderWidth: bw, borderBottomWidth: bw + 3 },
        ]}
      >
        <View style={[styles.strip, { backgroundColor: tint + '22', height: strip + 7 }]}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.6} style={{ color: tint, fontWeight: '900', fontSize: strip }}>
            {card.text}
          </Text>
        </View>
        <View style={styles.faceMid}>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} style={{ color: inkColor, fontWeight: '900', fontSize: big }}>
            {card.text}
          </Text>
        </View>
        <View style={[styles.pip, { backgroundColor: tint, width: pip, height: pip, borderRadius: pip / 2 }]}>
          <Text style={[styles.pipText, { fontSize: Math.round(pip * 0.68) }]}>{card.op ?? '#'}</Text>
        </View>
      </Animated.View>
    </>
  );

  return (
    <Animated.View
      pointerEvents={interactive ? 'auto' : 'none'}
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        width: cw,
        height: ch,
        zIndex: z,
        opacity: a.op,
        transform: [{ translateX: a.x }, { translateY: a.y }, { scale: a.scale }, { scaleX }],
      }}
    >
      {mark ? <View pointerEvents="none" style={[styles.glow, { borderColor: border }]} /> : null}
      {interactive ? (
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => onPress(id, false)}
          onLongPress={() => onPress(id, true)}
          delayLongPress={280}
          accessibilityRole="button"
          accessibilityLabel={`Card ${card.text}`}
        >
          {body}
        </Pressable>
      ) : (
        body
      )}
    </Animated.View>
  );
});

/* ------------------------------------------------------------------ */
/* Foundation slot                                                     */
/* ------------------------------------------------------------------ */

function FoundationSlot({ r, target, count, quota, glow, onPress }: { r: Rect; target: number; count: number; quota: number; glow: boolean; onPress: () => void }) {
  const [pulse] = useState(() => new Animated.Value(1));
  const prev = useRef(count);
  useEffect(() => {
    if (count > prev.current) {
      pulse.setValue(1);
      Animated.sequence([
        Animated.delay(MOVE_MS + 40),
        Animated.timing(pulse, { toValue: 1.14, duration: 110, useNativeDriver: true }),
        Animated.spring(pulse, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 14 }),
      ]).start();
    }
    prev.current = count;
  }, [count, pulse]);
  const full = count >= quota;
  const accent = full ? colors.green : glow ? DEST : '#7C6BF2';
  return (
    <Animated.View style={{ position: 'absolute', left: r.x, top: r.y, width: r.w, height: r.h, transform: [{ scale: pulse }] }}>
      <Pressable
        onPress={onPress}
        accessibilityLabel={`Target ${target}, ${count} of ${quota}`}
        style={[
          styles.found,
          {
            backgroundColor: full ? colors.green : colors.card,
            borderColor: glow ? DEST : full ? colors.greenDark : colors.line,
            borderWidth: glow ? 3 : 2,
            borderBottomWidth: 5,
          },
        ]}
      >
        <Text style={[styles.foundTarget, { color: full ? '#fff' : accent, fontSize: r.h > 64 ? 28 : 24 }]} numberOfLines={1} adjustsFontSizeToFit>
          {full ? '✓' : target}
        </Text>
        <View style={[styles.quota, { backgroundColor: full ? 'rgba(255,255,255,0.25)' : accent }]}>
          <Text style={styles.quotaText}>
            {count}/{quota}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/* ------------------------------------------------------------------ */
/* Board (one deal; re-keyed for every new deal / restart)             */
/* ------------------------------------------------------------------ */

type WinStats = { moves: number; hintsUsed: number; undos: number };

/** Replays saved move codes (stopping at the first one that is not legal). */
function restore(level: Level, saved: Saved | null): { entries: Entry[]; counters: Counters } {
  const entries: Entry[] = [{ s: initialState(level), moved: [], code: null }];
  if (saved) {
    for (const code of saved.moves) {
      const m = decodeMove(code);
      const cur = entries[entries.length - 1].s;
      if (!m || !isLegal(level, cur, m) || isWon(level, cur)) break;
      const moved = m.k === 'move' ? cardsAt(cur, m.from, m.n) : m.k === 'draw' ? [cur.stock[cur.stock.length - 1]] : [...cur.waste];
      entries.push({ s: applyMove(level, cur, m), moved, code });
    }
  }
  const counters = saved
    ? { hintsLeft: Math.max(0, Math.min(HINTS_PER_DEAL, saved.hintsLeft)), hintsUsed: saved.hintsUsed, undos: saved.undos }
    : { hintsLeft: HINTS_PER_DEAL, hintsUsed: 0, undos: 0 };
  return { entries, counters };
}

function Board({
  deal,
  saved,
  paused,
  streak,
  onWin,
  onPersist,
  onNewDeal,
  onRetry,
  onToast,
}: {
  deal: Deal;
  saved: Saved | null;
  paused: boolean;
  streak: number;
  onWin: (s: WinStats) => void;
  onPersist: (s: Saved) => void;
  onNewDeal: (movesMade: number) => void;
  onRetry: () => void;
  onToast: (text: string, color?: string) => void;
}) {
  useThemeMode(); // re-render on theme switch (neutral colours are read at render time)
  const level = deal.level;
  const [boot] = useState(() => restore(level, saved));
  const [hist, setHist] = useState<Entry[]>(boot.entries);
  const [counters, setCounters] = useState<Counters>(boot.counters);
  const [sel, setSel] = useState<Sel>(null);
  const [hint, setHint] = useState<Move | null>(null);
  const [verdict, setVerdict] = useState<null | 'dead' | 'stuck'>(null);
  const [box, setBox] = useState<{ w: number; h: number } | null>(null);

  const s = hist[hist.length - 1].s;
  const histRef = useRef(hist);
  histRef.current = hist;
  const countersRef = useRef(counters);
  countersRef.current = counters;
  const done = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const cache = useRef<{ key: string; r: SolveResult; budget: number } | null>(null);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  const later = (fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  };
  const current = () => histRef.current[histRef.current.length - 1].s;
  const blocked = () => paused || done.current;

  const persist = (entries: Entry[], c: Counters) =>
    onPersist({ seed: deal.seed, moves: entries.slice(1).map((e) => e.code ?? ''), ...c });

  /** Exact solve from `st` (cached per position). Automatic checks use a smaller budget than hints. */
  const analyze = (st: State, budget: number): SolveResult => {
    const key = stateKey(level, st);
    const c = cache.current;
    if (c && c.key === key && (c.r.status !== 'unknown' || c.budget >= budget)) return c.r;
    const r = solve(level, st, budget);
    cache.current = { key, r, budget };
    return r;
  };

  const invalid = (msg?: string) => {
    haptics.warning();
    playSound('error', { volume: 0.4, throttleMs: 250 });
    if (msg) onToast(msg, colors.orange);
  };

  const checkPosition = (st: State) => {
    if (done.current || current() !== st) return;
    const r = analyze(st, 12_000);
    if (r.status !== 'dead') return;
    const stuck = legalMoves(level, st, true).length === 0;
    setVerdict(stuck ? 'stuck' : 'dead');
    if (!stuck) {
      haptics.warning();
      playSound('error', { volume: 0.35 });
    }
  };

  const doMove = (m: Move) => {
    const cur = current();
    const next = applyMove(level, cur, m);
    const moved = m.k === 'move' ? cardsAt(cur, m.from, m.n) : m.k === 'draw' ? [cur.stock[cur.stock.length - 1]] : [...cur.waste];
    const movesNow = histRef.current.length;
    // Update the ref right away so a second tap before the re-render sees the new position.
    histRef.current = [...histRef.current, { s: next, moved, code: encodeMove(m) }];
    setHist(histRef.current);
    setSel(null);
    setHint(null);
    setVerdict(null);

    if (m.k === 'move' && m.to.t === 'found') {
      const full = next.found[m.to.i].length >= level.quotas[m.to.i];
      later(() => {
        if (full) {
          haptics.success();
          playSound('success', { volume: 0.7 });
        } else {
          haptics.medium();
          playSound('coin', { volume: 0.6 });
        }
      }, MOVE_MS);
    } else if (m.k === 'draw') {
      haptics.light();
      playSound('tap', { volume: 0.6 });
    } else if (m.k === 'recycle') {
      haptics.medium();
      playSound('whoosh', { volume: 0.6 });
    } else {
      haptics.light();
      playSound('whoosh', { volume: 0.35, throttleMs: 60 });
    }
    if (next.down.some((d, i) => d < cur.down[i])) {
      later(() => {
        haptics.soft();
        playSound('pop', { volume: 0.45 });
      }, MOVE_MS + 120);
    }
    if (isWon(level, next)) {
      done.current = true;
      later(() => onWin({ moves: movesNow, hintsUsed: countersRef.current.hintsUsed, undos: countersRef.current.undos }), MOVE_MS + 650);
    } else {
      persist(histRef.current, countersRef.current);
      later(() => checkPosition(next), MOVE_MS + 200);
    }
  };

  const tapCard = (id: number, long: boolean) => {
    if (blocked()) return;
    const cur = current();
    const loc = locate(level, cur, id);
    if (!loc || loc.where === 'found') return;
    if (loc.where === 'stock') {
      tapStock();
      return;
    }
    let place: Place;
    let n: number;
    if (loc.where === 'col') {
      place = { t: 'col', i: loc.i };
      n = loc.n;
    } else if (loc.where === 'waste') {
      if (!loc.top) return;
      place = { t: 'waste' };
      n = 1;
    } else {
      place = { t: 'reserve' };
      n = 1;
    }
    // A held card drops onto the column it was tapped on, if that is legal.
    if (sel && !samePlace(sel.from, place) && place.t === 'col' && canMove(level, cur, sel.from, sel.n, place)) {
      doMove({ k: 'move', from: sel.from, n: sel.n, to: place });
      return;
    }
    if (sel && samePlace(sel.from, place) && sel.n === n) {
      setSel(null);
      haptics.select();
      return;
    }
    if (n === 0) {
      if (sel) invalid();
      return;
    }
    if (!long && n === 1) {
      const f = foundationFor(level, cur, cardsAt(cur, place, 1)[0]);
      if (f >= 0) {
        doMove({ k: 'move', from: place, n: 1, to: { t: 'found', i: f } });
        return;
      }
    }
    if (destinations(level, cur, place, n).length === 0) {
      setSel(null);
      invalid(sel ? undefined : 'No spot for that card yet');
      return;
    }
    setSel({ from: place, n });
    setHint(null);
    haptics.select();
    playSound('select', { volume: 0.5, throttleMs: 60 });
  };

  const tapPlace = (to: Place) => {
    if (blocked()) return;
    if (!sel) return;
    const cur = current();
    if (canMove(level, cur, sel.from, sel.n, to)) doMove({ k: 'move', from: sel.from, n: sel.n, to });
    else {
      setSel(null);
      invalid();
    }
  };

  const tapStock = () => {
    if (blocked()) return;
    const cur = current();
    setSel(null);
    if (canDraw(cur)) doMove({ k: 'draw' });
    else if (canRecycle(cur)) doMove({ k: 'recycle' });
    else invalid(cur.waste.length ? 'No recycles left' : 'The deck is empty');
  };

  const undo = () => {
    if (done.current || histRef.current.length <= 1) return;
    histRef.current = histRef.current.slice(0, -1);
    setHist(histRef.current);
    const c = { ...countersRef.current, undos: countersRef.current.undos + 1 };
    countersRef.current = c;
    setCounters(c);
    persist(histRef.current, c);
    setSel(null);
    setHint(null);
    setVerdict(null);
    haptics.light();
    playSound('whoosh', { volume: 0.4, throttleMs: 60 });
  };

  const askHint = () => {
    if (blocked()) return;
    if (countersRef.current.hintsLeft <= 0) {
      invalid('No hints left');
      return;
    }
    const r = analyze(current(), 80_000);
    if (r.status === 'dead') {
      haptics.warning();
      onToast('Undo needed', colors.red);
      return;
    }
    if (r.status !== 'win' || r.path.length === 0) {
      onToast('Try undoing a few moves', colors.orange);
      return;
    }
    setHint(r.path[0]);
    setSel(null);
    const c = { ...countersRef.current, hintsLeft: countersRef.current.hintsLeft - 1, hintsUsed: countersRef.current.hintsUsed + 1 };
    countersRef.current = c;
    setCounters(c);
    persist(histRef.current, c);
    haptics.select();
    playSound('select', { volume: 0.6 });
  };

  const tapRef = useRef(tapCard);
  tapRef.current = tapCard;
  const onCardPress = useCallback((id: number, long: boolean) => tapRef.current(id, long), []);

  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (!box || Math.abs(box.w - width) > 1 || Math.abs(box.h - height) > 1) setBox({ w: width, h: height });
  };

  /* ---------- derived view state ---------- */
  const g = box ? makeGeo(level, box.w, box.h) : null;
  const selIds = new Set(sel ? cardsAt(s, sel.from, sel.n) : []);
  const hintIds = new Set(hint?.k === 'move' ? cardsAt(s, hint.from, hint.n) : []);
  const dests: Place[] = sel ? destinations(level, s, sel.from, sel.n) : hint?.k === 'move' ? [hint.to] : [];
  const destIds = new Set<number>();
  dests.forEach((p) => {
    if (p.t === 'col' && s.cols[p.i].length) destIds.add(s.cols[p.i][s.cols[p.i].length - 1]);
  });
  const glowPlace = (p: Place) => dests.some((d) => samePlace(d, p));
  const raised = new Set(hist[hist.length - 1].moved);
  const pos = g ? layoutCards(level, s, g, selIds, raised) : [];
  const stockGlow = hint?.k === 'draw' || hint?.k === 'recycle';
  const total = level.quotas.reduce((a, b) => a + b, 0);
  const home = s.found.reduce((a, f) => a + f.length, 0);
  const moves = hist.length - 1;

  // Cards mount once per board and fly out of the deck in deal order (a resumed deal skips this).
  const resumed = boot.entries.length > 1;
  const dealOrder = new Map<number, number>();
  let dk = 0;
  if (!resumed) level.columns.forEach((col) => col.forEach((id) => dealOrder.set(id, dk++)));

  const faceColor = colors.card;
  const inkColor = colors.ink;
  const slotBg = 'rgba(127,127,127,0.12)';
  const slotLine = 'rgba(127,127,127,0.35)';
  const tierColor = TIER_COLORS[deal.tier];

  return (
    <View style={{ flex: 1 }}>
      {/* Info row: deal tag · progress · streak · moves */}
      <View style={styles.infoRow}>
        <View style={[styles.dealChip, { backgroundColor: tierColor }]}>
          <Text style={styles.dealChipText}>{TIER_LABEL[deal.tier].toUpperCase()}</Text>
        </View>
        <View style={[styles.progressTrack, { backgroundColor: colors.line }]}>
          <View style={[styles.progressFill, { width: `${Math.round((home / total) * 100)}%` }]} />
          <Text style={[styles.progressText, { color: colors.ink }]}>
            {home}/{total}
          </Text>
        </View>
        {streak > 0 ? (
          <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.line }]}>
            <Text style={[styles.pillNum, { color: colors.orange }]}>🔥{streak}</Text>
          </View>
        ) : null}
        <View style={[styles.pill, { backgroundColor: colors.card, borderColor: colors.line }]}>
          <Text style={[styles.pillNum, { color: colors.ink }]}>{moves}</Text>
          <Text style={[styles.pillLbl, { color: colors.muted }]}>MOVES</Text>
        </View>
      </View>

      <Pressable style={{ flex: 1 }} onPress={() => setSel(null)} onLayout={onLayout} accessible={false}>
        {g ? (
          <>
            {level.targets.map((t, i) => (
              <FoundationSlot
                key={`f${i}`}
                r={g.found[i]}
                target={t}
                count={s.found[i].length}
                quota={level.quotas[i]}
                glow={glowPlace({ t: 'found', i })}
                onPress={() => tapPlace({ t: 'found', i })}
              />
            ))}
            <Pressable
              onPress={tapStock}
              accessibilityLabel="Deal a card"
              style={[
                styles.slot,
                { left: g.stock.x, top: g.stock.y, width: g.cw, height: g.ch, backgroundColor: slotBg, borderColor: stockGlow ? HINT : slotLine, borderWidth: stockGlow ? 3 : 2 },
              ]}
            >
              <Text style={[styles.slotGlyph, { color: colors.muted }]}>{s.recyclesLeft > 0 && s.waste.length ? '↻' : '✕'}</Text>
            </Pressable>
            <View pointerEvents="none" style={[styles.slot, { left: g.waste.x, top: g.waste.y, width: g.cw, height: g.ch, borderColor: slotLine, borderStyle: 'dashed' }]} />
            <Pressable
              onPress={() => tapPlace({ t: 'reserve' })}
              accessibilityLabel="Reserve slot"
              style={[
                styles.slot,
                {
                  left: g.reserve.x,
                  top: g.reserve.y,
                  width: g.cw,
                  height: g.ch,
                  borderStyle: 'dashed',
                  borderWidth: glowPlace({ t: 'reserve' }) ? 3 : 2,
                  borderColor: glowPlace({ t: 'reserve' }) ? DEST : slotLine,
                  backgroundColor: glowPlace({ t: 'reserve' }) ? 'rgba(88,204,2,0.14)' : 'transparent',
                },
              ]}
            >
              <Text style={[styles.plus, { color: glowPlace({ t: 'reserve' }) ? DEST : colors.muted }]}>+</Text>
            </Pressable>
            {level.columns.map((_, i) => {
              const glow = glowPlace({ t: 'col', i });
              const empty = s.cols[i].length === 0;
              return (
                <Pressable
                  key={`c${i}`}
                  onPress={() => tapPlace({ t: 'col', i })}
                  accessibilityLabel={`Column ${i + 1}`}
                  style={{ position: 'absolute', left: g.colX[i], top: g.tabY, width: g.cw, height: g.tabH }}
                >
                  <View
                    style={[
                      styles.colSlot,
                      {
                        height: g.ch,
                        borderColor: glow && empty ? DEST : slotLine,
                        borderWidth: glow && empty ? 3 : 2,
                        backgroundColor: glow && empty ? 'rgba(88,204,2,0.14)' : slotBg,
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
            {level.cards.map((card, id) => {
              const p = pos[id];
              if (!p) return null;
              // Face-down / buried cards let taps fall through to the column, deck or board below.
              const loc = p.inFound ? null : locate(level, s, id);
              const interactive = !!loc && ((loc.where === 'col' && loc.faceUp) || (loc.where === 'waste' && loc.top) || loc.where === 'reserve');
              const mark: Mark = selIds.has(id) ? 'sel' : hintIds.has(id) ? 'hint' : destIds.has(id) ? 'dest' : null;
              return (
                <CardSprite
                  key={id}
                  id={id}
                  card={card}
                  x={p.x}
                  y={p.y}
                  z={p.z}
                  faceUp={p.faceUp}
                  inFound={p.inFound}
                  cw={g.cw}
                  ch={g.ch}
                  mark={mark}
                  interactive={interactive}
                  dealDelay={25 * (dealOrder.get(id) ?? 0)}
                  startX={resumed ? p.x : g.stock.x}
                  startY={resumed ? p.y : g.stock.y}
                  faceColor={faceColor}
                  inkColor={inkColor}
                  onPress={onCardPress}
                />
              );
            })}
            <View pointerEvents="none" style={[styles.stockBadge, { left: g.stock.x + g.cw - 20, top: g.stock.y - 8 }]}>
              <Text style={styles.stockBadgeText}>{s.stock.length}</Text>
            </View>
            <View pointerEvents="none" style={[styles.recycleBadge, { left: g.stock.x - 4, top: g.stock.y + g.ch - 14 }]}>
              <Text style={styles.stockBadgeText}>↻{s.recyclesLeft}</Text>
            </View>
          </>
        ) : null}
      </Pressable>

      {verdict === 'dead' ? (
        <View pointerEvents="none" style={styles.deadBanner}>
          <Text style={styles.deadText}>Dead end — no winning line from here. Undo to back up.</Text>
        </View>
      ) : null}

      <View style={styles.controls}>
        <ChunkyButton label="Undo" icon="↶" size="md" color={colors.blue} onPress={undo} disabled={hist.length <= 1} style={{ flex: 1 }} sound="none" />
        <ChunkyButton label="New" icon="🃏" size="md" color={colors.purple} onPress={() => onNewDeal(done.current ? 0 : histRef.current.length - 1)} style={{ flex: 1 }} />
        <View style={{ flex: 1 }}>
          <ChunkyButton label="Hint" icon="💡" size="md" color={colors.yellow} textColor="#5A4300" onPress={askHint} disabled={counters.hintsLeft <= 0} sound="none" />
          <View style={[styles.hintBadge, { backgroundColor: counters.hintsLeft > 0 ? colors.red : colors.grayDark }]} pointerEvents="none">
            <Text style={styles.hintBadgeText}>{counters.hintsLeft}</Text>
          </View>
        </View>
      </View>

      <ResultOverlay
        visible={verdict === 'stuck'}
        kind="lose"
        title="No moves"
        message="There is nothing left to play. Undo to back up, or restart this deal."
        primary={{ label: 'Undo', onPress: undo, color: colors.blue }}
        secondary={{ label: 'Restart deal', onPress: onRetry }}
      />
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Screen                                                              */
/* ------------------------------------------------------------------ */

type Game = { deal: Deal; saved: Saved | null };

/** Resume the saved deal if there is one, otherwise deal a fresh random one. */
function bootGame(): Game {
  const cur = readExtra().current;
  if (cur && Number.isInteger(cur.seed) && Array.isArray(cur.moves)) return { deal: generateDeal(cur.seed), saved: cur };
  return { deal: generateDeal(randomSeed()), saved: null };
}

export default function MathSolitaireGame(_props: GameProps) {
  useThemeMode();
  const [game, setGame] = useState<Game>(bootGame);
  const [attempt, setAttempt] = useState(0);
  const [streak, setStreak] = useState(() => readExtra().streak ?? 0);
  const [result, setResult] = useState<null | (WinStats & { streak: number; best: boolean })>(null);
  const [paused, setPaused] = useState(false);
  const toast = useToast();

  const startDeal = (seed: number) => {
    const deal = generateDeal(seed);
    writeExtra({ current: { seed, moves: [], hintsLeft: HINTS_PER_DEAL, hintsUsed: 0, undos: 0 } });
    setGame({ deal, saved: null });
    setResult(null);
    setAttempt((a) => a + 1);
  };

  /** New random deal; abandoning a deal with moves made asks first and ends the win streak. */
  const newDeal = (movesMade: number) => {
    const go = (abandon: boolean) => {
      if (abandon && streak > 0) {
        setStreak(0);
        writeExtra({ streak: 0 });
      }
      recordPlay(ID);
      startDeal(randomSeed());
    };
    if (movesMade < 1) {
      go(false);
      return;
    }
    Alert.alert('Start a new deal?', streak > 0 ? `This deal will be abandoned and your 🔥${streak} win streak resets.` : 'This deal will be abandoned.', [
      { text: 'Keep playing', style: 'cancel' },
      { text: 'New deal', style: 'destructive', onPress: () => go(true) },
    ]);
  };

  /** Restart the same deal from the beginning. */
  const restart = () => startDeal(game.deal.seed);

  const onWin = (st: WinStats) => {
    const ex = readExtra();
    const nextStreak = (ex.streak ?? 0) + 1;
    const best = ex.fewest === undefined || st.moves < ex.fewest;
    writeExtra({ current: undefined, streak: nextStreak, fewest: best ? st.moves : ex.fewest });
    // `best` in the store = best win streak (higher is better).
    recordWin(ID, { score: nextStreak });
    setStreak(nextStreak);
    setResult({ ...st, streak: nextStreak, best });
  };

  const onPersist = (s: Saved) => writeExtra({ current: s });
  const { deal } = game;

  return (
    <GameScreen
      bg={colors.bg}
      header={
        <GameHeader
          title="Math Solitaire"
          subtitle={`Deal #${dealName(deal.seed)}`}
          right={<IconPill glyph="↻" label="Restart this deal" onPress={restart} />}
          help={HELP_MSOLITAIRE}
          onHelpToggle={setPaused}
        />
      }
    >
      <Board
        key={`${deal.seed}:${attempt}`}
        deal={deal}
        saved={game.saved}
        paused={paused}
        streak={streak}
        onWin={onWin}
        onPersist={onPersist}
        onNewDeal={newDeal}
        onRetry={restart}
        onToast={toast.show}
      />
      {toast.node}
      <ResultOverlay
        visible={result !== null}
        kind="win"
        title={result && result.hintsUsed === 0 && result.undos === 0 ? 'Flawless deal!' : 'All piles full!'}
        message={result?.best ? `New fewest-moves record! Deal #${dealName(deal.seed)} solved.` : `Deal #${dealName(deal.seed)} solved.`}
        stats={[
          { label: 'Moves', value: result?.moves ?? 0 },
          { label: 'Hints', value: result?.hintsUsed ?? 0 },
          { label: 'Streak', value: `🔥${result?.streak ?? 0}` },
        ]}
        primary={{
          label: 'New deal',
          onPress: () => {
            recordPlay(ID);
            startDeal(randomSeed());
          },
        }}
        secondary={{ label: 'Replay this deal', onPress: restart }}
      />
    </GameScreen>
  );
}

const styles = StyleSheet.create({
  back: {
    borderRadius: 9,
    backgroundColor: BACK,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    padding: 3,
  },
  backInner: {
    flex: 1,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.45)',
    backgroundColor: '#5567E6',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'space-around',
    justifyContent: 'space-around',
    overflow: 'hidden',
  },
  backGlyph: { width: '45%', textAlign: 'center', color: 'rgba(255,255,255,0.4)', fontWeight: '900' },
  face: { borderRadius: 9, overflow: 'hidden' },
  strip: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  faceMid: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  pip: { position: 'absolute', right: 2, bottom: 2, alignItems: 'center', justifyContent: 'center' },
  pipText: { color: '#fff', fontWeight: '900', marginTop: -1 },
  glow: { position: 'absolute', left: -4, top: -4, right: -4, bottom: -4, borderRadius: 12, borderWidth: 3, opacity: 0.45 },
  found: { flex: 1, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingBottom: 3 },
  foundTarget: { fontWeight: '900', letterSpacing: -0.5 },
  quota: { marginTop: 1, paddingHorizontal: 8, paddingVertical: 1, borderRadius: radius.pill },
  quotaText: { color: '#fff', fontWeight: '900', fontSize: 12 },
  slot: { position: 'absolute', borderRadius: 9, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  slotGlyph: { fontSize: 20, fontWeight: '900' },
  plus: { fontSize: 28, fontWeight: '900', marginTop: -2 },
  colSlot: { borderRadius: 9, borderStyle: 'dashed' },
  stockBadge: {
    position: 'absolute',
    minWidth: 24,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: '#1D2333',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2000,
  },
  recycleBadge: {
    position: 'absolute',
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: '#7C6BF2',
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2000,
  },
  stockBadgeText: { color: '#fff', fontWeight: '900', fontSize: 11 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingBottom: 8 },
  dealChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: radius.pill },
  dealChipText: { color: '#fff', fontWeight: '900', fontSize: 11, letterSpacing: 0.6 },
  progressTrack: { flex: 1, height: 18, borderRadius: 9, overflow: 'hidden', justifyContent: 'center' },
  progressFill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 9, backgroundColor: '#58CC02' },
  progressText: { textAlign: 'center', fontSize: 11, fontWeight: '900' },
  pill: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: radius.pill,
    borderWidth: 2,
  },
  pillNum: { fontWeight: '900', fontSize: 15 },
  pillLbl: { fontWeight: '800', fontSize: 9, letterSpacing: 0.5 },
  controls: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingTop: 6 },
  hintBadge: {
    position: 'absolute',
    right: -6,
    top: -8,
    minWidth: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hintBadgeText: { color: '#fff', fontWeight: '900', fontSize: 12 },
  deadBanner: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: 70,
    zIndex: 3000,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: radius.pill,
    backgroundColor: colors.red,
  },
  deadText: { color: '#fff', fontWeight: '800', fontSize: 12, textAlign: 'center' },
});
