import { applyMove, initialState, searchMoves, solve, type Card, type Level, type Op } from './logic';

/**
 * Endless Math Solitaire deals in three player-selected modes. `generateDeal(seed, mode)` is fully
 * deterministic: it builds random candidates from a seeded stream, asks the exact solver to prove
 * each one winnable within a small state budget, and keeps the first one whose winning line also
 * needs enough real decisions. Every card belongs to a foundation (no fillers): the deck + tableau
 * hold exactly `quota` cards of each target value.
 */

export type Mode = 'easy' | 'medium' | 'hard';
export const MODES: Mode[] = ['easy', 'medium', 'hard'];

export type Deal = {
  seed: number;
  mode: Mode;
  level: Level;
  /** Candidates built before one was accepted. */
  tries: number;
  /** Length of the solver's winning line. */
  solution: number;
  /** Steps on that line where more than one sensible move existed. */
  decisions: number;
  /** Solver states explored over all candidates. */
  states: number;
};

type Params = {
  foundations: number;
  quota: [number, number];
  total: [number, number];
  columns: number;
  deck: [number, number];
  maxDown: number;
  recycles: [number, number];
  /** Targets are drawn from [lo, hi] inside a window this wide (similar values are harder). */
  range: [number, number];
  window: number;
  ops: Op[];
  plain: number;
  bigOperands: boolean;
  minDecisions: number;
  /** Max face-up equal cards per column stack. */
  maxStack: number;
};

export const MODE_PARAMS: Record<Mode, Params> = {
  easy: {
    foundations: 4,
    quota: [5, 5],
    total: [20, 20],
    columns: 6,
    deck: [8, 8],
    maxDown: 3,
    recycles: [1, 1],
    range: [6, 24],
    window: 12,
    ops: ['+', '−', '×'],
    plain: 0.08,
    bigOperands: false,
    minDecisions: 6,
    maxStack: 4,
  },
  medium: {
    foundations: 5,
    quota: [6, 6],
    total: [30, 30],
    columns: 6,
    deck: [12, 14],
    maxDown: 4,
    recycles: [0, 0],
    range: [10, 40],
    window: 16,
    ops: ['+', '−', '×', '÷'],
    plain: 0.04,
    bigOperands: false,
    minDecisions: 10,
    maxStack: 3,
  },
  hard: {
    foundations: 6,
    quota: [6, 8],
    total: [42, 48],
    columns: 7,
    deck: [18, 22],
    maxDown: 6,
    recycles: [0, 0],
    range: [12, 60],
    window: 22,
    ops: ['+', '−', '×', '÷'],
    plain: 0,
    bigOperands: true,
    minDecisions: 14,
    maxStack: 3,
  },
};

const SOLVE_BUDGET: Record<Mode, number> = { easy: 1200, medium: 1200, hard: 1200 };
const MAX_TRIES = 30;
/** Total solver states before the generator settles / loosens (bounds time on device). */
const STATE_CAP = 3000;
/** Absolute floor on real choices along the winning line (also checked by verify.ts). */
export const MIN_DECISIONS: Record<Mode, number> = { easy: 4, medium: 6, hard: 8 };

/* ------------------------------------------------------------------ */
/* PRNG                                                                */
/* ------------------------------------------------------------------ */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rnd = () => number;
const ri = (rnd: Rnd, lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
function shuffle<T>(rnd: Rnd, a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ------------------------------------------------------------------ */
/* Expressions                                                         */
/* ------------------------------------------------------------------ */

function exprFor(v: number, op: Op, rnd: Rnd, big: boolean): string | null {
  switch (op) {
    case '+': {
      if (v < 2) return null;
      const a = ri(rnd, 1, v - 1);
      return `${a} + ${v - a}`;
    }
    case '−': {
      const b = ri(rnd, 1, big ? 30 : v < 10 ? 9 : 15);
      return `${v + b} − ${b}`;
    }
    case '×': {
      const pairs: [number, number][] = [];
      for (let a = 2; a <= 12; a++) if (v % a === 0 && v / a >= 2 && v / a <= 12) pairs.push([a, v / a]);
      if (!pairs.length) return null;
      const [a, b] = pairs[ri(rnd, 0, pairs.length - 1)];
      return `${a} × ${b}`;
    }
    case '÷': {
      const maxB = Math.max(2, Math.min(9, Math.floor((big ? 180 : 100) / v)));
      const b = ri(rnd, 2, maxB);
      return `${v * b} ÷ ${b}`;
    }
  }
}

function makeCard(v: number, rnd: Rnd, p: Params): Card {
  if (rnd() < p.plain) return { text: String(v), value: v, op: null };
  const order = shuffle(rnd, [...p.ops]);
  for (const op of order) {
    const text = exprFor(v, op, rnd, p.bigOperands);
    if (text) return { text, value: v, op };
  }
  return { text: String(v), value: v, op: null };
}

/* ------------------------------------------------------------------ */
/* Candidate deal                                                      */
/* ------------------------------------------------------------------ */

/** `n` distinct targets inside one window — close values (and shared factors) make it harder. */
function pickTargets(rnd: Rnd, p: Params): number[] {
  const n = p.foundations;
  const lo = ri(rnd, p.range[0], p.range[1] - p.window);
  const hi = lo + p.window;
  const pool: number[] = [];
  for (let v = lo; v <= hi; v++) {
    pool.push(v);
    // Numbers with many factor pairs get extra weight: their cards are the hardest to tell apart.
    let pairs = 0;
    for (let a = 2; a * a <= v; a++) if (v % a === 0) pairs++;
    for (let k = 0; k < Math.min(2, pairs); k++) pool.push(v);
  }
  const out = new Set<number>();
  while (out.size < n) out.add(pool[ri(rnd, 0, pool.length - 1)]);
  return [...out].sort((a, b) => a - b);
}

function pickQuotas(rnd: Rnd, p: Params): number[] {
  for (;;) {
    const q = Array.from({ length: p.foundations }, () => ri(rnd, p.quota[0], p.quota[1]));
    const sum = q.reduce((a, b) => a + b, 0);
    if (sum >= p.total[0] && sum <= p.total[1]) return q;
  }
}

function candidate(rnd: Rnd, p: Params, name: string): Level {
  const targets = pickTargets(rnd, p);
  const quotas = pickQuotas(rnd, p);
  const values: number[] = [];
  targets.forEach((t, i) => {
    for (let k = 0; k < quotas[i]; k++) values.push(t);
  });
  const cards = values.map((v) => makeCard(v, rnd, p));
  const ids = shuffle(
    rnd,
    cards.map((_, i) => i),
  );
  // Every column gets 1 face-up card and ≥1 face-down; the rest goes to the deck.
  const C = p.columns;
  const total = cards.length;
  const deck = Math.min(total - C * 2, ri(rnd, p.deck[0], p.deck[1]));
  const down = new Array(C).fill(1);
  let extra = total - deck - C * 2;
  while (extra > 0) {
    const i = ri(rnd, 0, C - 1);
    if (down[i] < p.maxDown) {
      down[i]++;
      extra--;
    }
  }
  let pos = 0;
  const columns = down.map((d) => {
    const col = ids.slice(pos, pos + d + 1);
    pos += d + 1;
    return col;
  });
  return { name, targets, quotas, cards, columns, stock: ids.slice(pos), recycles: ri(rnd, p.recycles[0], p.recycles[1]), maxStack: p.maxStack };
}

/** Steps on a winning line where the solver had a real choice (not forced, not the only move). */
export function countDecisions(level: Level, path: ReturnType<typeof solve>['path']): number {
  let s = initialState(level);
  let n = 0;
  for (const m of path) {
    if (searchMoves(level, s).filter((x) => x.k === 'move').length >= 2) n++;
    s = applyMove(level, s, m);
  }
  return n;
}

export function dealName(seed: number): string {
  return (seed >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-5);
}

const MODE_SALT: Record<Mode, number> = { easy: 0x1e5, medium: 0x3d1, hard: 0x7a9 };

export function generateDeal(seed: number, mode: Mode): Deal {
  const p = MODE_PARAMS[mode];
  const rnd = mulberry32((seed ^ Math.imul(MODE_SALT[mode], 0x9e3779b1)) >>> 0);
  const name = `Deal #${dealName(seed)}`;
  let states = 0;
  let best: { level: Level; solution: number; decisions: number } | null = null;
  for (let tries = 1; tries <= MAX_TRIES * 4; tries++) {
    // Over the solver budget without any acceptable deal: loosen the stack cap / recycles a notch
    // (still within the mode's card rules) so generation time stays bounded on device.
    const relax = states > STATE_CAP ? 1 + Math.floor((states - STATE_CAP) / STATE_CAP) : 0;
    const q = relax ? { ...p, maxStack: p.maxStack + relax, recycles: [p.recycles[0] + Math.min(1, relax), p.recycles[1] + Math.min(1, relax)] as [number, number] } : p;
    const level = candidate(rnd, q, name);
    const r = solve(level, initialState(level), SOLVE_BUDGET[mode]);
    states += r.states;
    if (r.status === 'win') {
      const decisions = countDecisions(level, r.path);
      if (decisions >= p.minDecisions) return { seed, mode, level, tries, solution: r.path.length, decisions, states };
      if (decisions >= MIN_DECISIONS[mode] && (!best || decisions > best.decisions)) best = { level, solution: r.path.length, decisions };
    }
    // Out of tries or solver budget: settle for the best proven-winnable candidate seen so far.
    if (best && (tries >= MAX_TRIES || states > STATE_CAP)) return { seed, mode, level: best.level, tries, solution: best.solution, decisions: best.decisions, states };
  }
  // Practically unreachable (verify.ts would flag it): keep the last candidate.
  const level = best?.level ?? candidate(rnd, p, name);
  return { seed, mode, level, tries: MAX_TRIES * 4, solution: best?.solution ?? 0, decisions: best?.decisions ?? 0, states };
}

/** A fresh, non-deterministic seed for "New Deal". */
export function randomSeed(): number {
  return (Math.floor(Math.random() * 0x7fffffff) ^ (Date.now() & 0x7fffffff)) >>> 0;
}
