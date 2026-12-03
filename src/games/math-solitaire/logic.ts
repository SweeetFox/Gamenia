/**
 * Math Solitaire — pure rules + exact solver (no React / RN imports; also used by verify.ts).
 *
 * Rules
 * - Foundations: each has a target number and a quota. A single face-up card (column top, waste top
 *   or the reserve card) whose expression equals the target goes there while the quota is not full.
 *   ONE PILE AT A TIME: once a pile has cards it is "open" and must be filled to its quota before
 *   any other pile may receive a card. (Every card belongs to some pile, so without this rule every
 *   uncovered card could always go straight home and there would be nothing to decide.)
 * - Tableau: only the top card of a column starts face-up. A face-up run (equal-valued cards on
 *   top of a column, or any suffix of it) may move onto another column whose top card has the SAME
 *   value, or into an empty column. When a column's last face-up card leaves, the card under it flips.
 *   Levels may cap a stack's height (`maxStack`): a column never holds more face-up cards than that.
 * - Reserve: one temporary slot holding a single card. Its card plays like a column top.
 * - Stock: tap to deal one card onto the waste; the waste top plays like a column top. When the stock
 *   is empty, tapping turns the waste back over (limited number of recycles per deal).
 * - Win: every foundation reaches its quota.
 */

export type Op = '+' | '−' | '×' | '÷';
export type Card = { text: string; value: number; op: Op | null };

export type Level = {
  name: string;
  targets: number[];
  quotas: number[];
  /** All cards by id. */
  cards: Card[];
  /** Card ids, bottom → top. Only the top card starts face-up. */
  columns: number[][];
  /** Card ids; the LAST element is the top (dealt first). */
  stock: number[];
  /** How many times the waste may be turned back into the stock. */
  recycles: number;
  /** Most face-up equal cards a column may hold in one stack (default: unlimited). */
  maxStack?: number;
  tip?: string;
};

export type Place = { t: 'col'; i: number } | { t: 'waste' } | { t: 'reserve' } | { t: 'found'; i: number };
export type Move = { k: 'draw' } | { k: 'recycle' } | { k: 'move'; from: Place; n: number; to: Place };

export type State = {
  cols: number[][];
  /** Number of face-down cards at the bottom of each column. */
  down: number[];
  /** Card id or -1. */
  reserve: number;
  stock: number[];
  waste: number[];
  /** Card ids resting on each foundation. */
  found: number[][];
  recyclesLeft: number;
};

/* ------------------------------------------------------------------ */
/* Expressions                                                         */
/* ------------------------------------------------------------------ */

/** Evaluates "a op b" or "n". Returns null for anything that isn't a clean integer. */
export function evalExpr(text: string): number | null {
  const t = text.trim();
  if (/^\d+$/.test(t)) return Number(t);
  const m = /^(\d+)\s*([+\-−×x*÷/])\s*(\d+)$/.exec(t);
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[3]);
  switch (m[2]) {
    case '+':
      return a + b;
    case '-':
    case '−':
      return a - b;
    case '×':
    case 'x':
    case '*':
      return a * b;
    default:
      return b !== 0 && a % b === 0 ? a / b : null;
  }
}

/* ------------------------------------------------------------------ */
/* State helpers                                                       */
/* ------------------------------------------------------------------ */

export function initialState(level: Level): State {
  return {
    cols: level.columns.map((c) => [...c]),
    down: level.columns.map((c) => Math.max(0, c.length - 1)),
    reserve: -1,
    stock: [...level.stock],
    waste: [],
    found: level.targets.map(() => []),
    recyclesLeft: level.recycles,
  };
}

const val = (level: Level, id: number) => level.cards[id].value;

export function isWon(level: Level, s: State): boolean {
  return level.quotas.every((q, i) => s.found[i].length >= q);
}

/** Length of the movable face-up equal-valued run on top of column `i`. */
export function runLength(level: Level, s: State, i: number): number {
  const c = s.cols[i];
  if (c.length === 0) return 0;
  const v = val(level, c[c.length - 1]);
  let n = 0;
  for (let k = c.length - 1; k >= s.down[i] && val(level, c[k]) === v; k--) n++;
  return n;
}

/** Ids of the top `n` cards at a place (n=1 for waste/reserve). */
export function cardsAt(s: State, p: Place, n: number): number[] {
  if (p.t === 'col') return s.cols[p.i].slice(s.cols[p.i].length - n);
  if (p.t === 'waste') return s.waste.length ? [s.waste[s.waste.length - 1]] : [];
  if (p.t === 'reserve') return s.reserve >= 0 ? [s.reserve] : [];
  return [];
}

export function samePlace(a: Place, b: Place): boolean {
  if (a.t !== b.t) return false;
  if (a.t === 'col' || a.t === 'found') return a.i === (b as { i: number }).i;
  return true;
}

/** Full legality check for moving the top `n` cards of `from` to `to`. */
export function canMove(level: Level, s: State, from: Place, n: number, to: Place): boolean {
  if (n < 1 || from.t === 'found' || to.t === 'waste' || samePlace(from, to)) return false;
  if (from.t === 'col') {
    if (n > runLength(level, s, from.i)) return false;
  } else if (n !== 1 || cardsAt(s, from, 1).length === 0) return false;
  const ids = cardsAt(s, from, n);
  const v = val(level, ids[0]);
  if (to.t === 'found') return n === 1 && pileAccepts(level, s, to.i, v);
  if (to.t === 'reserve') return n === 1 && s.reserve < 0;
  const dst = s.cols[to.i];
  if (dst.length === 0) return n <= (level.maxStack ?? Infinity);
  return val(level, dst[dst.length - 1]) === v && runLength(level, s, to.i) + n <= (level.maxStack ?? Infinity);
}

export function canDraw(s: State) {
  return s.stock.length > 0;
}
export function canRecycle(s: State) {
  return s.stock.length === 0 && s.waste.length > 0 && s.recyclesLeft > 0;
}

/** The pile currently being filled (has cards but is not full), or -1 if none is open. */
export function openPile(level: Level, s: State): number {
  for (let i = 0; i < s.found.length; i++) if (s.found[i].length > 0 && s.found[i].length < level.quotas[i]) return i;
  return -1;
}

/** Whether pile `i` takes a card of value `v` right now (target match, room, one-pile-at-a-time). */
export function pileAccepts(level: Level, s: State, i: number, v: number): boolean {
  if (level.targets[i] !== v || s.found[i].length >= level.quotas[i]) return false;
  const o = openPile(level, s);
  return o < 0 || o === i;
}

/** Index of a foundation that accepts card `id`, or -1. */
export function foundationFor(level: Level, s: State, id: number): number {
  const v = val(level, id);
  return level.targets.findIndex((_, i) => pileAccepts(level, s, i, v));
}

export function applyMove(level: Level, s: State, m: Move): State {
  if (m.k === 'draw') {
    const stock = s.stock.slice(0, -1);
    return { ...s, stock, waste: [...s.waste, s.stock[s.stock.length - 1]] };
  }
  if (m.k === 'recycle') {
    return { ...s, stock: [...s.waste].reverse(), waste: [], recyclesLeft: s.recyclesLeft - 1 };
  }
  const ids = cardsAt(s, m.from, m.n);
  const next: State = { ...s };
  // Remove from source
  if (m.from.t === 'col') {
    const i = m.from.i;
    const c = s.cols[i].slice(0, s.cols[i].length - m.n);
    next.cols = s.cols.slice();
    next.cols[i] = c;
    if (c.length > 0 && s.down[i] >= c.length) {
      next.down = s.down.slice();
      next.down[i] = c.length - 1;
    }
  } else if (m.from.t === 'waste') next.waste = s.waste.slice(0, -1);
  else if (m.from.t === 'reserve') next.reserve = -1;
  // Add to destination
  if (m.to.t === 'col') {
    if (next.cols === s.cols) next.cols = s.cols.slice();
    next.cols[m.to.i] = [...next.cols[m.to.i], ...ids];
  } else if (m.to.t === 'reserve') next.reserve = ids[0];
  else if (m.to.t === 'found') {
    next.found = s.found.slice();
    next.found[m.to.i] = [...s.found[m.to.i], ids[0]];
  }
  return next;
}

/**
 * Every legal move. With `prune`, moves that only lead to a symmetric copy of another move's result
 * (whole column into an empty column; a second empty column) are skipped — safe for exact search
 * because states are compared with column order ignored.
 */
export function legalMoves(level: Level, s: State, prune = true): Move[] {
  // Same rules as canMove(), unrolled for speed (this is the solver's inner loop).
  const out: Move[] = [];
  const C = s.cols.length;
  const tops: number[] = new Array(C);
  const runs: number[] = new Array(C);
  const cap = level.maxStack ?? Infinity;
  let firstEmpty = -1;
  for (let i = 0; i < C; i++) {
    const c = s.cols[i];
    tops[i] = c.length ? level.cards[c[c.length - 1]].value : -1;
    runs[i] = runLength(level, s, i);
    if (!c.length && firstEmpty < 0) firstEmpty = i;
  }
  const open = openPile(level, s);
  const emit = (p: Place, v: number, n: number, srcCol: number) => {
    if (n === 1) {
      for (let f = 0; f < level.targets.length; f++)
        if (level.targets[f] === v && s.found[f].length < level.quotas[f] && (open < 0 || open === f))
          out.push({ k: 'move', from: p, n, to: { t: 'found', i: f } });
      if (s.reserve < 0 && p.t !== 'reserve') out.push({ k: 'move', from: p, n, to: { t: 'reserve' } });
    }
    for (let j = 0; j < C; j++) {
      if (j === srcCol) continue;
      if (tops[j] < 0) {
        if (n > cap) continue;
        if (prune && j !== firstEmpty) continue;
        if (prune && srcCol >= 0 && s.down[srcCol] === 0 && n === s.cols[srcCol].length) continue;
        out.push({ k: 'move', from: p, n, to: { t: 'col', i: j } });
      } else if (tops[j] === v && runs[j] + n <= cap) out.push({ k: 'move', from: p, n, to: { t: 'col', i: j } });
    }
  };
  for (let i = 0; i < C; i++) {
    for (let n = 1; n <= runs[i]; n++) emit({ t: 'col', i }, tops[i], n, i);
  }
  if (s.waste.length) emit({ t: 'waste' }, level.cards[s.waste[s.waste.length - 1]].value, 1, -1);
  if (s.reserve >= 0) emit({ t: 'reserve' }, level.cards[s.reserve].value, 1, -1);
  if (canDraw(s)) out.push({ k: 'draw' });
  else if (canRecycle(s)) out.push({ k: 'recycle' });
  return out;
}

/** Canonical key: values only (card identity never matters) and column order ignored. */
export function stateKey(level: Level, s: State): string {
  // One character per card value keeps keys short and cheap to build.
  const c = (id: number) => String.fromCharCode(48 + level.cards[id].value);
  const cols: string[] = [];
  for (let i = 0; i < s.cols.length; i++) {
    const col = s.cols[i];
    let k = '';
    for (let j = 0; j < col.length; j++) k += (j === s.down[i] ? '|' : '') + c(col[j]);
    cols.push(k);
  }
  cols.sort();
  let k = cols.join('/') + '#' + (s.reserve < 0 ? '' : c(s.reserve)) + '#';
  for (const id of s.stock) k += c(id);
  k += '#';
  for (const id of s.waste) k += c(id);
  k += '#';
  for (const f of s.found) k += f.length + ',';
  return k + s.recyclesLeft;
}

const mixA = (h: number, x: number) => {
  h = Math.imul(h ^ x, 0x5bd1e995);
  return (h ^ (h >>> 13)) >>> 0;
};
const mixB = (h: number, x: number) => {
  h = Math.imul(h ^ (x * 0x27d4eb2d), 0x165667b1);
  return (h ^ (h >>> 15)) >>> 0;
};

/**
 * Same canonical position as stateKey() (values only, column order ignored) as a 53-bit number:
 * two independent 32/21-bit hashes, columns combined by addition so their order doesn't matter.
 * Much cheaper than building strings; a false match is ~1e-6 likely even at 100k positions, and a
 * found win is always replayed through the real rules anyway.
 */
export function stateHash(level: Level, s: State): number {
  const v = (id: number) => level.cards[id].value;
  let sa = 0;
  let sb = 0;
  for (let i = 0; i < s.cols.length; i++) {
    const col = s.cols[i];
    let a = 0x811c9dc5;
    let b = 0x9747b28c;
    for (let j = 0; j < col.length; j++) {
      const x = v(col[j]) + (j >= s.down[i] ? 512 : 0) + 1;
      a = mixA(a, x);
      b = mixB(b, x);
    }
    a = mixA(a, col.length + 7777);
    b = mixB(b, col.length + 7777);
    sa = (sa + a) >>> 0;
    sb = (sb + b) >>> 0;
  }
  let a = mixA(sa, 0x1234);
  let b = mixB(sb, 0x4321);
  a = mixA(a, s.reserve < 0 ? 0 : v(s.reserve) + 1);
  b = mixB(b, s.reserve < 0 ? 0 : v(s.reserve) + 1);
  a = mixA(a, 9001);
  b = mixB(b, 9001);
  for (const id of s.stock) {
    a = mixA(a, v(id) + 1);
    b = mixB(b, v(id) + 1);
  }
  a = mixA(a, 9002);
  b = mixB(b, 9002);
  for (const id of s.waste) {
    a = mixA(a, v(id) + 1);
    b = mixB(b, v(id) + 1);
  }
  a = mixA(a, 9003);
  b = mixB(b, 9003);
  for (const f of s.found) {
    a = mixA(a, f.length + 1);
    b = mixB(b, f.length + 1);
  }
  a = mixA(a, s.recyclesLeft + 100);
  b = mixB(b, s.recyclesLeft + 100);
  return a * 2097152 + (b & 0x1fffff);
}

/* ------------------------------------------------------------------ */
/* Solver                                                              */
/* ------------------------------------------------------------------ */

/** Per foundation: true when the deal holds exactly `quota` cards of its target value. */
const exactCache = new WeakMap<Level, boolean[]>();
function exactTargets(level: Level): boolean[] {
  let e = exactCache.get(level);
  if (!e) {
    e = level.targets.map((t, i) => level.cards.filter((c) => c.value === t).length === level.quotas[i]);
    exactCache.set(level, e);
  }
  return e;
}

/**
 * Moves the solver explores. Sound reductions (they never discard the only way to win):
 * - If a card can go home to the OPEN pile (already started, not full) and that pile's value appears
 *   exactly `quota` times in the deal, the move is forced: every such card must go there before any
 *   other pile can progress, and its presence elsewhere only blocks. (Starting a new pile is a real
 *   choice and is never forced.)
 * - Splitting an equal-valued run (moving only part of it) anywhere but home is skipped: the column
 *   keeps the same top value, so the split only spends a parking spot. (Not applied when the level
 *   caps stack height — then a split can be necessary.)
 */
export function searchMoves(level: Level, s: State): Move[] {
  const all = legalMoves(level, s, true);
  const exact = exactTargets(level);
  const open = openPile(level, s);
  if (open >= 0 && exact[open]) {
    const forced = all.find((m) => m.k === 'move' && m.to.t === 'found' && m.to.i === open);
    if (forced) return [forced];
  }
  // With a stack-height cap, splitting a stack can be the only way to fit it somewhere: keep splits.
  if (level.maxStack !== undefined) return all;
  return all.filter((m) => m.k !== 'move' || m.to.t === 'found' || m.from.t !== 'col' || m.n === runLength(level, s, m.from.i));
}

/** How ready a pile is to be started: its face-up cards count for, its face-down cards against. */
function pileReadiness(level: Level, s: State, v: number): number {
  let r = 0;
  for (let i = 0; i < s.cols.length; i++) {
    const col = s.cols[i];
    for (let j = 0; j < col.length; j++) if (level.cards[col[j]].value === v) r += j >= s.down[i] ? 1 : -0.5;
  }
  if (s.reserve >= 0 && level.cards[s.reserve].value === v) r += 1;
  if (s.waste.length && level.cards[s.waste[s.waste.length - 1]].value === v) r += 1;
  return r;
}

function moveScore(level: Level, s: State, m: Move, open: number): number {
  if (m.k === 'draw') return 4;
  if (m.k === 'recycle') return 5;
  // Starting a pile: try the most uncovered one first (negative scores sort before everything).
  if (m.to.t === 'found') return open >= 0 ? -100 : -pileReadiness(level, s, level.targets[m.to.i]) / 100;
  const reveals = m.from.t === 'col' && s.down[m.from.i] > 0 && m.n === s.cols[m.from.i].length - s.down[m.from.i];
  if (reveals) return m.to.t === 'col' && s.cols[m.to.i].length > 0 ? 1 : 2;
  if (m.from.t !== 'col' && m.to.t === 'col' && s.cols[m.to.i].length > 0) return 3;
  if (m.to.t === 'col' && s.cols[m.to.i].length > 0) return 6;
  return 7;
}

export function orderedMoves(level: Level, s: State): Move[] {
  const open = openPile(level, s);
  return searchMoves(level, s)
    .map((m, i) => ({ m, sc: moveScore(level, s, m, open) * 1000 + i }))
    .sort((a, b) => a.sc - b.sc)
    .map((x) => x.m);
}

export type SolveResult = { status: 'win' | 'dead' | 'unknown'; path: Move[]; states: number };

/**
 * Exact depth-first search with a visited set over canonical states. `dead` means it is proven that
 * no sequence of legal moves wins from `start`; `unknown` means the state budget ran out.
 */
export function solve(level: Level, start: State, maxStates = 300_000): SolveResult {
  if (isWon(level, start)) return { status: 'win', path: [], states: 1 };
  const seen = new Set<number>([stateHash(level, start)]);
  const stack: { s: State; moves: Move[]; i: number }[] = [{ s: start, moves: orderedMoves(level, start), i: 0 }];
  const path: Move[] = [];
  while (stack.length) {
    const f = stack[stack.length - 1];
    if (f.i >= f.moves.length) {
      stack.pop();
      path.pop();
      continue;
    }
    const m = f.moves[f.i++];
    const ns = applyMove(level, f.s, m);
    const k = stateHash(level, ns);
    if (seen.has(k)) continue;
    seen.add(k);
    if (isWon(level, ns)) {
      path.push(m);
      return { status: 'win', path, states: seen.size };
    }
    if (seen.size >= maxStates) return { status: 'unknown', path: [], states: seen.size };
    path.push(m);
    stack.push({ s: ns, moves: orderedMoves(level, ns), i: 0 });
  }
  return { status: 'dead', path: [], states: seen.size };
}

/* ------------------------------------------------------------------ */
/* UI helpers                                                          */
/* ------------------------------------------------------------------ */

export type CardLoc =
  | { where: 'col'; i: number; index: number; faceUp: boolean; n: number }
  | { where: 'waste'; index: number; top: boolean }
  | { where: 'reserve' }
  | { where: 'stock'; index: number }
  | { where: 'found'; i: number; index: number };

export function locate(level: Level, s: State, id: number): CardLoc | null {
  for (let i = 0; i < s.cols.length; i++) {
    const index = s.cols[i].indexOf(id);
    if (index >= 0) {
      const faceUp = index >= s.down[i];
      // A face-up card is pickable only as part of the equal-valued top run.
      const n = s.cols[i].length - index;
      return { where: 'col', i, index, faceUp, n: faceUp && n <= runLength(level, s, i) ? n : 0 };
    }
  }
  const w = s.waste.indexOf(id);
  if (w >= 0) return { where: 'waste', index: w, top: w === s.waste.length - 1 };
  if (s.reserve === id) return { where: 'reserve' };
  const st = s.stock.indexOf(id);
  if (st >= 0) return { where: 'stock', index: st };
  for (let i = 0; i < s.found.length; i++) {
    const index = s.found[i].indexOf(id);
    if (index >= 0) return { where: 'found', i, index };
  }
  return null;
}

/** Every legal destination for the top `n` cards of `from` (unpruned — what the player may do). */
export function destinations(level: Level, s: State, from: Place, n: number): Place[] {
  const all: Place[] = [
    ...level.targets.map((_, i) => ({ t: 'found', i }) as Place),
    { t: 'reserve' },
    ...s.cols.map((_, i) => ({ t: 'col', i }) as Place),
  ];
  return all.filter((to) => canMove(level, s, from, n, to));
}

/* ------------------------------------------------------------------ */
/* Compact move codes (for saving a deal in progress)                  */
/* ------------------------------------------------------------------ */

const placeCode = (p: Place) => (p.t === 'col' ? `c${p.i}` : p.t === 'found' ? `f${p.i}` : p.t === 'waste' ? 'w' : 'r');
function parsePlace(c: string): Place | null {
  if (c === 'w') return { t: 'waste' };
  if (c === 'r') return { t: 'reserve' };
  const i = Number(c.slice(1));
  if (!Number.isInteger(i) || i < 0) return null;
  if (c[0] === 'c') return { t: 'col', i };
  if (c[0] === 'f') return { t: 'found', i };
  return null;
}

/** "d" = draw, "R" = recycle, "c2.1.f0" = move 1 card from column 2 to foundation 0. */
export function encodeMove(m: Move): string {
  if (m.k === 'draw') return 'd';
  if (m.k === 'recycle') return 'R';
  return `${placeCode(m.from)}.${m.n}.${placeCode(m.to)}`;
}

export function decodeMove(code: string): Move | null {
  if (code === 'd') return { k: 'draw' };
  if (code === 'R') return { k: 'recycle' };
  const [a, n, b] = code.split('.');
  const from = a ? parsePlace(a) : null;
  const to = b ? parsePlace(b) : null;
  const k = Number(n);
  return from && to && Number.isInteger(k) && k >= 1 ? { k: 'move', from, n: k, to } : null;
}

/** True if `m` is legal in `s` under the plain rules. */
export function isLegal(level: Level, s: State, m: Move): boolean {
  if (m.k === 'draw') return canDraw(s);
  if (m.k === 'recycle') return canRecycle(s);
  if (m.from.t === 'col' && m.from.i >= s.cols.length) return false;
  if (m.to.t === 'col' && m.to.i >= s.cols.length) return false;
  if (m.to.t === 'found' && m.to.i >= level.targets.length) return false;
  return canMove(level, s, m.from, m.n, m.to);
}
