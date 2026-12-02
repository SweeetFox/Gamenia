/**
 * Jewel Pile Match — pure rules (no React / RN imports; also used by verify.ts under Node).
 *
 * A large pixel-art figure is split into PILES: small contiguous clusters of cells that share a target
 * colour. Every pile shows one colour (or is empty). At the start every pile shows a WRONG colour.
 * Colour is what moves; each of these costs exactly 1 move:
 *
 *  - swap   : pile A ↔ pile B exchange colours (B may be empty → A's colour just moves there).
 *  - stash  : pile A's colour → a free tray slot (A becomes empty).
 *  - place  : tray gem → pile. If the pile shows a colour, the two trade places (the pile's old colour
 *             drops into the slot the gem came from).
 *  - supply : loose supply gem → pile. If the pile shows a colour, that colour is pushed into a free
 *             tray slot — no free slot means the move is rejected.
 *
 * A pile showing its target colour is LOCKED (can't be moved or replaced). Win = every pile correct.
 */

export type Color = string;

export type LevelDef = {
  name: string;
  /** Figure id from art.ts. */
  figure: string;
  seed: number;
  /** Max cells per pile (smaller = more piles). */
  pileMax: number;
  /** Fraction of piles scrambled as direct 2-swaps (the rest is a random derangement). */
  pairs: number;
  /** Piles that show an unneeded "impostor" colour; their true gem starts in the tray / supply. */
  impTray?: number;
  impSupply?: number;
  /** Unneeded gems that start in the tray / supply (they just take space). */
  decoyTray?: Color[];
  decoySupply?: Color[];
  /** Tray capacity. */
  tray: number;
  /** Par = move count of the constructive solver (proved by verify.ts). */
  par: number;
  boosters: { wand: number; brush: number; magnet: number };
  hint?: string;
};

export type Pile = { cells: number[]; target: Color; anchor: number };

export type GameState = {
  /** Colour shown by each pile; null = empty. */
  board: (Color | null)[];
  /** Fixed-length tray; null = free slot. */
  tray: (Color | null)[];
  /** Loose supply gems. */
  supply: Color[];
};

export type Level = {
  def: LevelDef;
  w: number;
  h: number;
  /** Target colour per grid cell (null = background). */
  cellColor: (Color | null)[];
  /** Pile index per grid cell (-1 = background). */
  cellPile: number[];
  piles: Pile[];
  /** Target colour per pile. */
  target: Color[];
  start: GameState;
};

export type Move =
  | { t: 'swap'; a: number; b: number }
  | { t: 'stash'; a: number; slot: number }
  | { t: 'place'; slot: number; cell: number }
  | { t: 'supply'; idx: number; cell: number };

export type MoveResult = { ok: true; state: GameState; fixed: number[] } | { ok: false; reason: string };

/* ------------------------------------------------------------------ */
/* RNG                                                                 */
/* ------------------------------------------------------------------ */

export function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ------------------------------------------------------------------ */
/* Piles                                                               */
/* ------------------------------------------------------------------ */

/** Splits same-colour regions into contiguous piles of ≤ pileMax cells (BFS growth + tiny-pile merge). */
export function partition(w: number, h: number, cells: (Color | null)[], pileMax: number) {
  const pileOf = new Array<number>(w * h).fill(-1);
  const groups: number[][] = [];
  const nbrs = (i: number) => {
    const x = i % w;
    const y = (i - x) / w;
    const out: number[] = [];
    if (x > 0) out.push(i - 1);
    if (x < w - 1) out.push(i + 1);
    if (y > 0) out.push(i - w);
    if (y < h - 1) out.push(i + w);
    return out;
  };
  for (let i = 0; i < w * h; i++) {
    if (cells[i] === null || pileOf[i] >= 0) continue;
    const id = groups.length;
    const g: number[] = [i];
    pileOf[i] = id;
    for (let q = 0; q < g.length && g.length < pileMax; q++) {
      for (const n of nbrs(g[q])) {
        if (g.length >= pileMax) break;
        if (pileOf[n] < 0 && cells[n] === cells[i]) {
          pileOf[n] = id;
          g.push(n);
        }
      }
    }
    groups.push(g);
  }
  // Merge tiny piles (1–2 cells) into a same-colour neighbour pile when it stays reasonably small.
  for (let id = 0; id < groups.length; id++) {
    const g = groups[id];
    if (g.length === 0 || g.length > 2) continue;
    let best = -1;
    for (const c of g) {
      for (const n of nbrs(c)) {
        const o = pileOf[n];
        if (o < 0 || o === id || cells[n] !== cells[c]) continue;
        if (groups[o].length + g.length > pileMax + 2) continue;
        if (best < 0 || groups[o].length < groups[best].length) best = o;
      }
    }
    if (best < 0) continue;
    for (const c of g) pileOf[c] = best;
    groups[best].push(...g);
    groups[id] = [];
  }
  const remap = new Map<number, number>();
  const piles: number[][] = [];
  groups.forEach((g, id) => {
    if (!g.length) return;
    remap.set(id, piles.length);
    piles.push(g.sort((a, b) => a - b));
  });
  for (let i = 0; i < pileOf.length; i++) if (pileOf[i] >= 0) pileOf[i] = remap.get(pileOf[i])!;
  return { pileOf, piles };
}

/* ------------------------------------------------------------------ */
/* Level building                                                      */
/* ------------------------------------------------------------------ */

export function buildLevel(def: LevelDef, fig: { w: number; h: number; cells: (Color | null)[] }): Level {
  const { w, h, cells } = fig;
  const { pileOf, piles: groups } = partition(w, h, cells, def.pileMax);
  const piles: Pile[] = groups.map((g) => {
    const target = cells[g[0]]!;
    let sx = 0;
    let sy = 0;
    for (const c of g) {
      sx += c % w;
      sy += Math.floor(c / w);
    }
    const mx = sx / g.length;
    const my = sy / g.length;
    let anchor = g[0];
    let bd = Infinity;
    for (const c of g) {
      const d = (c % w - mx) ** 2 + (Math.floor(c / w) - my) ** 2;
      if (d < bd) {
        bd = d;
        anchor = c;
      }
    }
    return { cells: g, target, anchor };
  });
  const target = piles.map((p) => p.target);
  const n = piles.length;
  const rand = mulberry(def.seed);
  const board: (Color | null)[] = new Array(n).fill(null);
  const colors = [...new Set(target)];
  const order = shuffle(
    piles.map((_, i) => i),
    rand,
  );
  const trayItems: Color[] = [];
  const supply: Color[] = [];

  // Impostors: show some other figure colour; the true gem waits in the tray / supply.
  let k = 0;
  const imp = (where: Color[]) => {
    const i = order[k++];
    const pool = colors.filter((c) => c !== target[i]);
    board[i] = pool[Math.floor(rand() * pool.length)];
    where.push(target[i]);
  };
  for (let j = 0; j < (def.impTray ?? 0); j++) imp(trayItems);
  for (let j = 0; j < (def.impSupply ?? 0); j++) imp(supply);
  let rest = order.slice(k);

  // Direct 2-swaps.
  const pairCount = Math.floor((rest.length * def.pairs) / 2);
  const leftover: number[] = [];
  let made = 0;
  const pool = [...rest];
  while (pool.length) {
    const a = pool.shift()!;
    if (made < pairCount) {
      const j = pool.findIndex((b) => target[b] !== target[a]);
      if (j >= 0) {
        const b = pool.splice(j, 1)[0];
        board[a] = target[b];
        board[b] = target[a];
        made++;
        continue;
      }
    }
    leftover.push(a);
  }
  rest = leftover;

  // Random derangement of the remaining piles' colours (no pile keeps its own colour).
  if (rest.length === 1) throw new Error(`${def.name}: cannot derange a single pile`);
  const perm = shuffle(
    rest.map((i) => target[i]),
    rand,
  );
  for (let pass = 0; pass < 50; pass++) {
    let bad = 0;
    for (let x = 0; x < rest.length; x++) {
      if (perm[x] !== target[rest[x]]) continue;
      bad++;
      const start = Math.floor(rand() * rest.length);
      for (let s = 0; s < rest.length; s++) {
        const y = (start + s) % rest.length;
        if (perm[y] !== target[rest[x]] && perm[x] !== target[rest[y]]) {
          [perm[x], perm[y]] = [perm[y], perm[x]];
          break;
        }
      }
    }
    if (!bad) break;
  }
  rest.forEach((i, x) => (board[i] = perm[x]));
  if (rest.some((i) => board[i] === target[i])) throw new Error(`${def.name}: derangement failed (try another seed)`);

  trayItems.push(...(def.decoyTray ?? []));
  supply.push(...(def.decoySupply ?? []));
  if (trayItems.length > def.tray) throw new Error(`${def.name}: tray overflows at start`);
  const tray: (Color | null)[] = Array.from({ length: def.tray }, (_, i) => trayItems[i] ?? null);
  supply.sort();
  return { def, w, h, cellColor: cells, cellPile: pileOf, piles, target, start: { board, tray, supply } };
}

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

export const isLocked = (lv: Level, s: GameState, i: number) => s.board[i] === lv.target[i];
export const isWon = (lv: Level, s: GameState) => s.board.every((c, i) => c === lv.target[i]);
export const correctCount = (lv: Level, s: GameState) => s.board.reduce((n, c, i) => n + (c === lv.target[i] ? 1 : 0), 0);
export const freeSlot = (s: GameState) => s.tray.indexOf(null);

export function applyMove(lv: Level, s: GameState, m: Move): MoveResult {
  const board = [...s.board];
  const tray = [...s.tray];
  const supply = [...s.supply];
  let touched: number[] = [];
  switch (m.t) {
    case 'swap': {
      if (m.a === m.b) return { ok: false, reason: 'same' };
      if (isLocked(lv, s, m.a) || isLocked(lv, s, m.b)) return { ok: false, reason: 'locked' };
      if (board[m.a] === null) return { ok: false, reason: 'empty' };
      if (board[m.a] === board[m.b]) return { ok: false, reason: 'same colour' };
      [board[m.a], board[m.b]] = [board[m.b], board[m.a]];
      touched = [m.a, m.b];
      break;
    }
    case 'stash': {
      if (isLocked(lv, s, m.a)) return { ok: false, reason: 'locked' };
      if (board[m.a] === null) return { ok: false, reason: 'empty' };
      if (tray[m.slot] !== null) return { ok: false, reason: 'tray full' };
      tray[m.slot] = board[m.a];
      board[m.a] = null;
      touched = [m.a];
      break;
    }
    case 'place': {
      const c = tray[m.slot];
      if (c === null || c === undefined) return { ok: false, reason: 'empty' };
      if (isLocked(lv, s, m.cell)) return { ok: false, reason: 'locked' };
      if (board[m.cell] === c) return { ok: false, reason: 'same colour' };
      tray[m.slot] = board[m.cell];
      board[m.cell] = c;
      touched = [m.cell];
      break;
    }
    case 'supply': {
      const c = supply[m.idx];
      if (c === undefined) return { ok: false, reason: 'empty' };
      if (isLocked(lv, s, m.cell)) return { ok: false, reason: 'locked' };
      const old = board[m.cell];
      if (old === c) return { ok: false, reason: 'same colour' };
      if (old !== null) {
        const f = tray.indexOf(null);
        if (f < 0) return { ok: false, reason: 'tray full' };
        tray[f] = old;
      }
      board[m.cell] = c;
      supply.splice(m.idx, 1);
      touched = [m.cell];
      break;
    }
  }
  const fixed = touched.filter((i) => s.board[i] !== lv.target[i] && board[i] === lv.target[i]);
  return { ok: true, state: { board, tray, supply }, fixed };
}

/* ------------------------------------------------------------------ */
/* Analysis helpers                                                    */
/* ------------------------------------------------------------------ */

type Analysis = {
  wrong: number[];
  /** colour → wrong piles that need it */
  needers: Map<Color, number[]>;
  /** colour → wrong piles currently showing it */
  holders: Map<Color, number[]>;
  /** `${cur}>${target}` → wrong piles */
  pairs: Map<string, number[]>;
  trayCount: Map<Color, number>;
};

function push<K>(m: Map<K, number[]>, k: K, v: number) {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
}

function analyze(lv: Level, s: GameState): Analysis {
  const a: Analysis = { wrong: [], needers: new Map(), holders: new Map(), pairs: new Map(), trayCount: new Map() };
  for (let i = 0; i < s.board.length; i++) {
    const c = s.board[i];
    const t = lv.target[i];
    if (c === t) continue;
    a.wrong.push(i);
    push(a.needers, t, i);
    if (c !== null) {
      push(a.holders, c, i);
      push(a.pairs, `${c}>${t}`, i);
    }
  }
  for (const c of s.tray) if (c !== null) a.trayCount.set(c, (a.trayCount.get(c) ?? 0) + 1);
  return a;
}

/**
 * Exact dead-end test. The level can still be finished iff (1) every colour still needed is available
 * on the board, in the tray or in the supply, and (2) all unneeded gems on the board/tray fit in the tray
 * (they must all end up there). Necessity is plain counting; sufficiency is shown by `nextMove`, which
 * always finds a fixing move whenever both conditions hold (see the step-4 argument there).
 */
export function countsDeadEnd(lv: Level, s: GameState): boolean {
  const a = analyze(lv, s);
  const sup = new Map<Color, number>();
  for (const c of s.supply) sup.set(c, (sup.get(c) ?? 0) + 1);
  const have = (c: Color) => (a.holders.get(c)?.length ?? 0) + (a.trayCount.get(c) ?? 0);
  for (const [c, l] of a.needers) if (have(c) + (sup.get(c) ?? 0) < l.length) return true;
  let excess = 0;
  const cols = new Set<Color>([...a.holders.keys(), ...a.trayCount.keys()]);
  for (const c of cols) excess += Math.max(0, have(c) - (a.needers.get(c)?.length ?? 0));
  return excess > s.tray.length;
}

export const isStuck = (lv: Level, s: GameState) => !isWon(lv, s) && countsDeadEnd(lv, s);

/**
 * Constructive solver step: returns a legal move that fixes ≥ 1 pile, or null if none exists.
 *  1. a swap that fixes two piles (they hold each other's colour);
 *  2. a tray gem onto a pile that needs it (prefer piles that are empty / show an unneeded colour);
 *  3. a swap that fixes one pile, preferring one that sets up a two-pile swap next;
 *  4. a supply gem onto a pile that needs it (only while the board + tray lack that colour).
 * Step 4 can't fail when the counts condition holds: at that point no wrong pile and no tray gem shows a
 * needed colour, so every gem on the board/tray is excess; if the tray is full then (excess ≤ capacity)
 * no excess remains on the board, i.e. every wrong pile is empty and accepts a supply gem directly.
 */
export function nextMove(lv: Level, s: GameState): Move | null {
  const a = analyze(lv, s);
  if (!a.wrong.length) return null;
  const needed = (c: Color | null) => c !== null && (a.needers.get(c)?.length ?? 0) > 0;
  // 1
  for (const x of a.wrong) {
    const c = s.board[x];
    if (c === null) continue;
    const ys = a.pairs.get(`${lv.target[x]}>${c}`);
    if (ys?.length) return { t: 'swap', a: x, b: ys[0] };
  }
  // 2
  for (let k = 0; k < s.tray.length; k++) {
    const c = s.tray[k];
    if (c === null) continue;
    const ys = a.needers.get(c);
    if (!ys?.length) continue;
    const y = ys.find((i) => s.board[i] === null) ?? ys.find((i) => !needed(s.board[i])) ?? ys[0];
    return { t: 'place', slot: k, cell: y };
  }
  // 3
  let fallback: Move | null = null;
  for (const [c, xs] of a.holders) {
    const ys = a.needers.get(c);
    if (!ys?.length) continue;
    for (const x of xs) {
      for (const y of ys) {
        if (y === x) continue;
        const yc = s.board[y];
        if (yc !== null && a.pairs.get(`${lv.target[x]}>${yc}`)?.length) return { t: 'swap', a: x, b: y };
        fallback ??= { t: 'swap', a: x, b: y };
      }
    }
  }
  if (fallback) return fallback;
  // 4
  const free = s.tray.includes(null);
  for (let idx = 0; idx < s.supply.length; idx++) {
    const c = s.supply[idx];
    const ys = a.needers.get(c);
    if (!ys?.length) continue;
    const y = ys.find((i) => s.board[i] === null) ?? (free ? ys[0] : undefined);
    if (y !== undefined) return { t: 'supply', idx, cell: y };
  }
  return null;
}

/** Runs `nextMove` to the end. Returns the move list, or null if it gets stuck. */
export function constructiveSolve(lv: Level, from: GameState): Move[] | null {
  const moves: Move[] = [];
  let s = from;
  for (let guard = 0; guard < s.board.length * 3 + 10; guard++) {
    if (isWon(lv, s)) return moves;
    const m = nextMove(lv, s);
    if (!m) return null;
    const r = applyMove(lv, s, m);
    if (!r.ok || r.fixed.length === 0) return null;
    moves.push(m);
    s = r.state;
  }
  return null;
}

/**
 * Sound lower bound on the moves still needed: a pile can only be fixed together with another pile by a
 * swap of two piles holding each other's colour; an empty pile or one showing a colour no wrong pile needs
 * can only be fixed on its own. So moves ≥ singles + ⌈pairables / 2⌉.
 */
export function lowerBound(lv: Level, s: GameState): number {
  const a = analyze(lv, s);
  let single = 0;
  let pair = 0;
  for (const i of a.wrong) {
    const c = s.board[i];
    if (c === null || !a.needers.has(c)) single++;
    else pair++;
  }
  return single + Math.ceil(pair / 2);
}

/* ------------------------------------------------------------------ */
/* Boosters (each produces ordinary legal moves)                       */
/* ------------------------------------------------------------------ */

/** Brush: fetch the target colour for pile `y` (from the tray, another wrong pile, or the supply). */
export function brushMove(lv: Level, s: GameState, y: number): Move | { error: string } {
  if (isLocked(lv, s, y)) return { error: 'Already correct' };
  const t = lv.target[y];
  const slot = s.tray.indexOf(t);
  if (slot >= 0) return { t: 'place', slot, cell: y };
  const a = analyze(lv, s);
  const xs = a.holders.get(t) ?? [];
  const yc = s.board[y];
  const x = xs.find((i) => yc !== null && lv.target[i] === yc) ?? xs[0];
  if (x !== undefined) return { t: 'swap', a: x, b: y };
  const idx = s.supply.indexOf(t);
  if (idx >= 0) {
    if (yc !== null && !s.tray.includes(null)) return { error: 'Tray full!' };
    return { t: 'supply', idx, cell: y };
  }
  return { error: 'No gem of that colour is free' };
}

/** Magnet: send every tray/supply gem of colour `c` to wrong piles that need it (supply only to cover a shortage). */
export function magnetPlan(lv: Level, s: GameState, c: Color): { moves: Move[]; state: GameState; fixed: number[] } {
  const moves: Move[] = [];
  const fixed: number[] = [];
  let cur = s;
  for (let guard = 0; guard < 200; guard++) {
    const a = analyze(lv, cur);
    const ys = a.needers.get(c) ?? [];
    if (!ys.length) break;
    const needed = (x: Color | null) => x !== null && (a.needers.get(x)?.length ?? 0) > 0;
    const pick = () => ys.find((i) => cur.board[i] === null) ?? ys.find((i) => !needed(cur.board[i])) ?? ys[0];
    let m: Move | null = null;
    const slot = cur.tray.indexOf(c);
    if (slot >= 0) m = { t: 'place', slot, cell: pick() };
    else {
      const idx = cur.supply.indexOf(c);
      const have = (a.holders.get(c)?.length ?? 0) + (a.trayCount.get(c) ?? 0);
      if (idx >= 0 && have < ys.length) {
        const y = ys.find((i) => cur.board[i] === null) ?? (cur.tray.includes(null) ? pick() : undefined);
        if (y !== undefined) m = { t: 'supply', idx, cell: y };
      }
    }
    if (!m) break;
    const r = applyMove(lv, cur, m);
    if (!r.ok) break;
    moves.push(m);
    fixed.push(...r.fixed);
    cur = r.state;
  }
  return { moves, state: cur, fixed };
}

/** Stars: 3 at/under par, 2 within a margin, else 1; using any booster costs one star (min 1). */
export function starsFor(moves: number, par: number, boostersUsed = 0): number {
  let s = moves <= par ? 3 : moves <= par + Math.max(3, Math.ceil(par * 0.2)) ? 2 : 1;
  if (boostersUsed > 0) s -= 1;
  return Math.max(1, s);
}
