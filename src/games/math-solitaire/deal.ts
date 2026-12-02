import { initialState, searchMoves, solve, applyMove, type Card, type Level, type Op } from './logic';

/**
 * Endless Math Solitaire deals. `generateDeal(seed)` is fully deterministic for a seed: it builds a
 * random candidate deal, asks the exact solver to prove it winnable within a small state budget and
 * keeps it only if it also needs enough real decisions. Otherwise it tries the next candidate from
 * the same seeded stream. A few relaxed fallbacks guarantee termination.
 */

export type Tier = 'easy' | 'medium' | 'hard';

export type Deal = {
  seed: number;
  tier: Tier;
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
  tier: Tier;
  columns: number;
  foundations: number;
  quotaMin: number;
  quotaMax: number;
  singles: [number, number];
  distractors: [number, number];
  stock: [number, number];
  recycles: [number, number];
  minDecisions: number;
  maxDown: number;
  /** How strongly distractors are pushed into the tableau (1 = no bias). */
  tabBias: number;
};

const PARAMS: Record<Tier, Params> = {
  easy: { tier: 'easy', columns: 6, foundations: 3, quotaMin: 6, quotaMax: 8, singles: [3, 4], distractors: [10, 12], stock: [15, 17], recycles: [1, 1], minDecisions: 8, maxDown: 4, tabBias: 1.8 },
  medium: { tier: 'medium', columns: 7, foundations: 3, quotaMin: 6, quotaMax: 8, singles: [5, 6], distractors: [13, 16], stock: [16, 20], recycles: [0, 1], minDecisions: 12, maxDown: 5, tabBias: 3 },
  hard: { tier: 'hard', columns: 7, foundations: 4, quotaMin: 7, quotaMax: 8, singles: [6, 8], distractors: [15, 18], stock: [18, 22], recycles: [0, 1], minDecisions: 16, maxDown: 6, tabBias: 3 },
};

export const DEAL_LIMITS = {
  columns: [6, 7],
  foundations: [3, 4],
  quota: [5, 8],
  stock: [15, 25],
  target: [6, 60],
  cards: [28, 60],
} as const;

const SOLVE_BUDGET = 1500;
const MAX_TRIES = 24;
/** Total solver states before the generator starts relaxing the deal (keeps device time bounded). */
const STATE_CAP = 4500;
/** Floor on real choices along the winning line, even for relaxed deals. */
export const MIN_DECISIONS = 8;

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

function exprFor(v: number, op: Op, rnd: Rnd, hard: boolean): string | null {
  switch (op) {
    case '+': {
      if (v < 2) return null;
      const a = ri(rnd, 1, v - 1);
      return `${a} + ${v - a}`;
    }
    case '−': {
      const b = ri(rnd, 1, hard ? 25 : v < 10 ? 9 : 15);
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
      const maxB = Math.max(2, Math.min(9, Math.floor((hard ? 160 : 90) / v)));
      const b = ri(rnd, 2, maxB);
      return `${v * b} ÷ ${b}`;
    }
  }
}

const OPS: Op[] = ['+', '−', '×', '÷'];

function makeCard(v: number, rnd: Rnd, hard: boolean): Card {
  if (rnd() < 0.06) return { text: String(v), value: v, op: null };
  // × and ÷ are preferred when they exist so the four operations show up evenly.
  const order = shuffle(rnd, [...OPS]);
  for (const op of order) {
    const text = exprFor(v, op, rnd, hard);
    if (text) return { text, value: v, op };
  }
  return { text: String(v), value: v, op: null };
}

/* ------------------------------------------------------------------ */
/* Candidate deal                                                      */
/* ------------------------------------------------------------------ */

function pickTargets(rnd: Rnd, n: number): number[] {
  const out: number[] = [];
  let guard = 0;
  while (out.length < n && guard++ < 500) {
    const t = ri(rnd, DEAL_LIMITS.target[0], DEAL_LIMITS.target[1]);
    if (out.every((u) => Math.abs(u - t) >= 4)) out.push(t);
  }
  return out.sort((a, b) => a - b);
}

function pickDistractValue(rnd: Rnd, targets: number[], used: Set<number>): number {
  for (let guard = 0; guard < 200; guard++) {
    let v: number;
    const r = rnd();
    const t = targets[ri(rnd, 0, targets.length - 1)];
    if (r < 0.45) v = t + (rnd() < 0.5 ? -1 : 1) * ri(rnd, 1, 2); // near miss
    else if (r < 0.6) v = t + (rnd() < 0.5 ? -10 : 10);
    else v = ri(rnd, 4, 64);
    if (v >= 3 && v <= 70 && !targets.includes(v) && !used.has(v)) return v;
  }
  for (let v = 3; ; v++) if (!targets.includes(v) && !used.has(v)) return v;
}

function candidate(rnd: Rnd, p: Params, name: string, relax: number): Level {
  const F = p.foundations === 3 && p.tier === 'medium' && rnd() < 0.35 ? 4 : p.foundations;
  const targets = pickTargets(rnd, F);
  const quotas = targets.map(() => ri(rnd, p.quotaMin, p.quotaMax));
  const values: number[] = [];
  targets.forEach((t, i) => {
    for (let k = 0; k < quotas[i]; k++) values.push(t);
  });
  // Distractors: some loners, the rest in stackable groups of 2–3.
  const used = new Set<number>();
  const singles = Math.max(0, ri(rnd, p.singles[0], p.singles[1]) - relax);
  const D = Math.max(singles, ri(rnd, p.distractors[0], p.distractors[1]) - relax * 2);
  for (let k = 0; k < singles; k++) {
    const v = pickDistractValue(rnd, targets, used);
    used.add(v);
    values.push(v);
  }
  let left = D - singles;
  while (left > 0) {
    const g = left === 1 ? 1 : left === 4 ? 2 : Math.min(left, ri(rnd, 2, 3));
    const v = pickDistractValue(rnd, targets, used);
    used.add(v);
    for (let k = 0; k < g; k++) values.push(v);
    left -= g;
  }
  const hard = p.tier === 'hard';
  const cards = values.map((v) => makeCard(v, rnd, hard));
  // Tableau sizes: every column gets 1 face-up card and ≥1 face-down; the rest goes to the deck.
  const C = p.columns;
  const total = cards.length;
  const stock = Math.min(total - C * 2, ri(rnd, p.stock[0], p.stock[1]));
  // Distractors lean toward the tableau (where they cover hidden cards and must be dealt with);
  // weighted random order: key = u^(1/w), highest keys fill the tableau.
  const keyed = cards.map((c, i) => ({ i, k: Math.pow(rnd(), 1 / (targets.includes(c.value) ? 1 : p.tabBias)) }));
  keyed.sort((x, y) => y.k - x.k || x.i - y.i);
  const tab = shuffle(
    rnd,
    keyed.slice(0, total - stock).map((x) => x.i),
  );
  const deck = shuffle(
    rnd,
    keyed.slice(total - stock).map((x) => x.i),
  );
  const ids = [...tab, ...deck];
  const down = new Array(C).fill(1);
  let extra = total - stock - C * 2;
  let guard = 0;
  while (extra > 0 && guard++ < 1000) {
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
  return {
    name,
    targets,
    quotas,
    cards,
    columns,
    stock: ids.slice(pos),
    recycles: Math.min(3, ri(rnd, p.recycles[0], p.recycles[1]) + relax),
  };
}

/** Steps on a winning line where the solver had a real choice (not forced, not the only move). */
function countDecisions(level: Level, path: ReturnType<typeof solve>['path']): number {
  let s = initialState(level);
  let n = 0;
  for (const m of path) {
    const options = searchMoves(level, s).filter((x) => x.k === 'move');
    if (options.length >= 2) n++;
    s = applyMove(level, s, m);
  }
  return n;
}

export const tierOf = (seed: number): Tier => {
  const r = mulberry32(seed ^ 0x9e3779b9)();
  return r < 0.3 ? 'easy' : r < 0.75 ? 'medium' : 'hard';
};

export function dealName(seed: number): string {
  return (seed >>> 0).toString(36).toUpperCase().padStart(5, '0').slice(-5);
}

export function generateDeal(seed: number): Deal {
  const tier = tierOf(seed);
  const p = PARAMS[tier];
  const rnd = mulberry32(seed);
  const name = `Deal #${dealName(seed)}`;
  let states = 0;
  let fallback: { level: Level; solution: number; decisions: number } | null = null;
  let relaxFrom = MAX_TRIES;
  for (let tries = 1; tries <= MAX_TRIES + 40; tries++) {
    // Out of tries or solver budget: relax step by step (fewer loners, more recycles) so a deal is
    // always found quickly.
    if (tries <= relaxFrom && states > STATE_CAP) relaxFrom = tries - 1;
    const relax = tries <= relaxFrom ? 0 : Math.min(3, 1 + Math.floor((tries - relaxFrom) / 4));
    const level = candidate(rnd, p, name, relax);
    const r = solve(level, initialState(level), relax ? SOLVE_BUDGET / 2 : SOLVE_BUDGET);
    states += r.states;
    if (r.status !== 'win') continue;
    const decisions = countDecisions(level, r.path);
    const need = relax ? Math.max(MIN_DECISIONS, Math.ceil(p.minDecisions / 2)) : p.minDecisions;
    if (decisions >= need) return { seed, tier, level, tries, solution: r.path.length, decisions, states };
    if (!fallback || decisions > fallback.decisions) fallback = { level, solution: r.path.length, decisions };
  }
  // Practically unreachable; verify.ts would flag it.
  const level = fallback?.level ?? candidate(rnd, p, name, 3);
  return { seed, tier, level, tries: MAX_TRIES + 40, solution: fallback?.solution ?? 0, decisions: fallback?.decisions ?? 0, states };
}

/** A fresh, non-deterministic seed for "New Deal". */
export function randomSeed(): number {
  return (Math.floor(Math.random() * 0x7fffffff) ^ (Date.now() & 0x7fffffff)) >>> 0;
}
