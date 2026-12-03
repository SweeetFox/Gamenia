/**
 * Jewel Mosaic — pure rules (no React / RN imports; also used by verify.ts under Node).
 *
 * REARRANGEMENT RULES
 *  - Every artwork cell ("socket") has a target colour. The grid starts completely filled, every gem in a
 *    wrong socket; the gems are exactly the target colours rearranged (same multiset).
 *  - A gem whose colour matches its socket is LOCKED.
 *  - PICK (tap a misplaced gem): the tapped gem plus orthogonally connected misplaced gems of the same
 *    colour (breadth-first flood fill, at most `batch` gems) leave the grid as ONE batch, pushed onto the
 *    first inventory slot whose stack has room (< `cap` batches). No room → the pick is rejected.
 *  - Only the TOP batch of each slot is active.
 *  - DEPLOY (tap an active batch): its gems drop into EMPTY sockets whose target is the batch colour,
 *    nearest to the last tapped grid cell (or row-major if none). Whatever doesn't fit stays as the top batch.
 *    No matching empty socket → rejected.
 *  - WIN: every socket holds its target colour.
 *  - LOSE: no legal move is left — no top batch can deploy AND no pick is possible (every slot is at its
 *    stack cap, or no misplaced gem remains on the grid).
 */
import type { MosaicLevel, PaletteEntry } from './levels';

export const B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

export type Board = {
  id: string;
  name: string;
  size: number;
  n: number;
  palette: PaletteEntry[];
  /** Target palette index per grid cell, -1 = background (not part of the artwork). */
  color: Int16Array;
  /** Artwork cells in row-major order. */
  cells: number[];
  byColor: number[][];
};

export type Batch = { c: number; n: number };
export type State = {
  /** Current gem colour per grid cell; -1 = empty socket (or background). */
  cur: Int16Array;
  /** Inventory slots; each is a stack of batches, bottom → top. */
  inv: Batch[][];
};

export type Rules = { batch: number; slots: number; cap: number; par: number };
export type Move =
  | { t: 'pick'; cell: number; big?: boolean }
  | { t: 'deploy'; slot: number; anchor: number }
  | { t: 'magnet'; c: number; anchor: number };
export type MoveResult = { ok: true; state: State; cells: number[]; color: number } | { ok: false; reason: string };

export const BOOSTERS = { wand: 3, roller: 2, magnet: 1 } as const;
export type BoosterKind = keyof typeof BOOSTERS;
/** Roller picks use this multiple of the level's batch limit. */
export const ROLLER_FACTOR = 2;

/** Per-level rules, by level id (par = moves used by the reference strategy, proved by verify.ts). */
export const RULES: Record<string, Rules> = {
  strawberry: { batch: 24, slots: 6, cap: 3, par: 88 },
  flower: { batch: 24, slots: 6, cap: 3, par: 144 },
  rocket: { batch: 24, slots: 5, cap: 3, par: 112 },
  mushroom: { batch: 24, slots: 5, cap: 3, par: 94 },
  balloon: { batch: 24, slots: 5, cap: 2, par: 112 },
  penguin: { batch: 30, slots: 5, cap: 2, par: 116 },
  whale: { batch: 30, slots: 5, cap: 2, par: 122 },
  'sleeping-cat': { batch: 30, slots: 5, cap: 2, par: 184 },
  butterfly: { batch: 30, slots: 5, cap: 2, par: 128 },
  owl: { batch: 30, slots: 4, cap: 2, par: 149 },
};
export const rulesFor = (id: string): Rules => RULES[id] ?? { batch: 14, slots: 5, cap: 3, par: 999 };

/* ------------------------------------------------------------------ */
/* Level data                                                          */
/* ------------------------------------------------------------------ */

export function parseLevel(def: MosaicLevel): Board {
  const size = def.size;
  const n = size * size;
  const color = new Int16Array(n).fill(-1);
  if (def.grid.length !== size) throw new Error(`${def.id}: ${def.grid.length} rows, expected ${size}`);
  for (let y = 0; y < size; y++) {
    const row = def.grid[y];
    if (row.length !== size) throw new Error(`${def.id}: row ${y} has ${row.length} cells`);
    for (let x = 0; x < size; x++) {
      let v: number;
      if (typeof row === 'string') {
        const ch = row[x];
        v = ch === '.' ? -1 : B36.indexOf(ch);
        if (ch !== '.' && v < 0) throw new Error(`${def.id}: bad char '${ch}' at ${x},${y}`);
      } else v = row[x];
      if (!Number.isInteger(v) || v < -1 || v >= def.palette.length) throw new Error(`${def.id}: palette index ${v} at ${x},${y}`);
      color[y * size + x] = v;
    }
  }
  const byColor: number[][] = def.palette.map(() => []);
  const cells: number[] = [];
  for (let i = 0; i < n; i++) {
    if (color[i] < 0) continue;
    cells.push(i);
    byColor[color[i]].push(i);
  }
  return { id: def.id, name: def.name, size, n, palette: def.palette, color, cells, byColor };
}

function mulberry(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (s: string) => [...s].reduce((h, ch) => (Math.imul(h, 31) + ch.charCodeAt(0)) | 0, 7);

/**
 * Start layout: every colour's gems form one compact blob, and no gem sits on its own colour.
 *  1. Artwork cells are walked in a serpentine sweep (rows top→bottom, alternating direction).
 *  2. The gems (= the target multiset) are laid along the sweep colour by colour; among 400 seeded colour
 *     orders the one with the fewest gems landing on their own colour is kept.
 *  3. Each remaining conflict is swapped with the nearest gem that fixes it without creating a new one.
 * The layout is a permutation of the target gems, so the multiset is unchanged. Deterministic per level id.
 */
export function startState(b: Board, slots: number): State {
  const rand = mulberry(hash(b.id));
  const sweep: number[] = [];
  for (let y = 0; y < b.size; y++) {
    const row: number[] = [];
    for (let x = 0; x < b.size; x++) if (b.color[y * b.size + x] >= 0) row.push(y * b.size + x);
    sweep.push(...(y % 2 ? row.reverse() : row));
  }
  const colours = b.palette.map((_, c) => c);
  let bestSeq: number[] = [];
  let bestConf = Infinity;
  for (let trial = 0; trial < 400; trial++) {
    for (let i = colours.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [colours[i], colours[j]] = [colours[j], colours[i]];
    }
    const seq = colours.flatMap((c) => new Array<number>(b.byColor[c].length).fill(c));
    let conf = 0;
    for (let j = 0; j < seq.length; j++) if (seq[j] === b.color[sweep[j]]) conf++;
    if (conf < bestConf) {
      bestConf = conf;
      bestSeq = seq;
    }
  }
  const cur = new Int16Array(b.n).fill(-1);
  sweep.forEach((i, j) => (cur[i] = bestSeq[j]));
  const d2 = (i: number, j: number) => ((i % b.size) - (j % b.size)) ** 2 + (Math.floor(i / b.size) - Math.floor(j / b.size)) ** 2;
  for (const i of b.cells) {
    if (cur[i] !== b.color[i]) continue;
    let best = -1;
    for (const j of b.cells) {
      if (cur[j] === cur[i] || b.color[j] === cur[i] || b.color[i] === cur[j]) continue;
      if (best < 0 || d2(i, j) < d2(i, best)) best = j;
    }
    if (best >= 0) [cur[i], cur[best]] = [cur[best], cur[i]];
  }
  return { cur, inv: Array.from({ length: slots }, () => []) };
}

/* ------------------------------------------------------------------ */
/* Rules                                                               */
/* ------------------------------------------------------------------ */

export const cloneState = (s: State): State => ({ cur: s.cur.slice(), inv: s.inv.map((st) => st.map((bt) => ({ ...bt }))) });
export const isLocked = (b: Board, s: State, i: number) => b.color[i] >= 0 && s.cur[i] === b.color[i];
export const correctCount = (b: Board, s: State) => b.cells.reduce((k, i) => k + (s.cur[i] === b.color[i] ? 1 : 0), 0);
export const isWon = (b: Board, s: State) => b.cells.every((i) => s.cur[i] === b.color[i]);
export const freeSlot = (s: State, cap: number) => s.inv.findIndex((st) => st.length < cap);
export const top = (s: State, k: number): Batch | undefined => s.inv[k][s.inv[k].length - 1];

/** Flood-fill batch from `start`: connected (4-neighbour) misplaced gems of the start's colour, BFS order, ≤ limit. */
export function floodPick(b: Board, s: State, start: number, limit: number): number[] {
  const c = s.cur[start];
  if (b.color[start] < 0 || c < 0 || c === b.color[start]) return [];
  const seen = new Set<number>([start]);
  const out: number[] = [];
  const q = [start];
  for (let h = 0; h < q.length && out.length < limit; h++) {
    const i = q[h];
    out.push(i);
    const x = i % b.size;
    for (const nb of [x > 0 ? i - 1 : -1, x < b.size - 1 ? i + 1 : -1, i - b.size, i + b.size]) {
      if (nb < 0 || nb >= b.n || seen.has(nb)) continue;
      if (s.cur[nb] === c && b.color[nb] !== c) {
        seen.add(nb);
        q.push(nb);
      }
    }
  }
  return out;
}

/** Empty sockets wanting colour c, nearest to `anchor` first (row-major when anchor < 0). */
export function emptyTargets(b: Board, s: State, c: number, anchor: number): number[] {
  const list = b.byColor[c].filter((i) => s.cur[i] < 0);
  if (anchor < 0) return list;
  const ax = anchor % b.size;
  const ay = Math.floor(anchor / b.size);
  return list
    .map((i) => ({ i, d: ((i % b.size) - ax) ** 2 + (Math.floor(i / b.size) - ay) ** 2 }))
    .sort((p, q) => p.d - q.d || p.i - q.i)
    .map((e) => e.i);
}

export function applyMove(b: Board, s: State, m: Move, r: Rules): MoveResult {
  if (m.t === 'pick') {
    const i = m.cell;
    if (b.color[i] < 0) return { ok: false, reason: 'background' };
    if (s.cur[i] < 0) return { ok: false, reason: 'empty' };
    if (isLocked(b, s, i)) return { ok: false, reason: 'locked' };
    const slot = freeSlot(s, r.cap);
    if (slot < 0) return { ok: false, reason: 'inventory full' };
    const cells = floodPick(b, s, i, m.big ? r.batch * ROLLER_FACTOR : r.batch);
    const ns = cloneState(s);
    const c = s.cur[i];
    for (const k of cells) ns.cur[k] = -1;
    ns.inv[slot].push({ c, n: cells.length });
    return { ok: true, state: ns, cells, color: c };
  }
  if (m.t === 'deploy') {
    const bt = top(s, m.slot);
    if (!bt) return { ok: false, reason: 'empty slot' };
    const targets = emptyTargets(b, s, bt.c, m.anchor).slice(0, bt.n);
    if (!targets.length) return { ok: false, reason: 'no room' };
    const ns = cloneState(s);
    for (const k of targets) ns.cur[k] = bt.c;
    const nt = top(ns, m.slot)!;
    nt.n -= targets.length;
    if (nt.n === 0) ns.inv[m.slot].pop();
    return { ok: true, state: ns, cells: targets, color: bt.c };
  }
  // magnet: every inventory gem of colour c (any depth, top-most batches first) onto matching empty sockets.
  const total = s.inv.reduce((a, st) => a + st.reduce((q, bt) => q + (bt.c === m.c ? bt.n : 0), 0), 0);
  if (!total) return { ok: false, reason: 'no gems' };
  const targets = emptyTargets(b, s, m.c, m.anchor).slice(0, total);
  if (!targets.length) return { ok: false, reason: 'no room' };
  const ns = cloneState(s);
  for (const k of targets) ns.cur[k] = m.c;
  let left = targets.length;
  for (const st of ns.inv) {
    for (let j = st.length - 1; j >= 0 && left > 0; j--) {
      if (st[j].c !== m.c) continue;
      const take = Math.min(left, st[j].n);
      st[j].n -= take;
      left -= take;
    }
  }
  ns.inv = ns.inv.map((st) => st.filter((bt) => bt.n > 0));
  return { ok: true, state: ns, cells: targets, color: m.c };
}

export function canDeploy(b: Board, s: State, k: number) {
  const bt = top(s, k);
  return !!bt && b.byColor[bt.c].some((i) => s.cur[i] < 0);
}

/** True when no legal move remains (see LOSE in the header). */
export function isStuck(b: Board, s: State, r: Rules): boolean {
  if (isWon(b, s)) return false;
  for (let k = 0; k < s.inv.length; k++) if (canDeploy(b, s, k)) return false;
  if (freeSlot(s, r.cap) < 0) return true;
  return !b.cells.some((i) => s.cur[i] >= 0 && s.cur[i] !== b.color[i]);
}

/* ------------------------------------------------------------------ */
/* Reference strategy (greedy, used for par, the Wand and verify)      */
/* ------------------------------------------------------------------ */

/**
 * One move of the reference strategy:
 *  1. deploy the active batch that can place the most gems;
 *  2. otherwise pick the flood batch that scores best: fully deployable right away ≫ partly deployable ≫
 *     frees sockets that current top batches are waiting for ≫ bigger.
 * `jitter` (0 = deterministic) perturbs pick scores for retries.
 */
export function nextMove(b: Board, s: State, r: Rules, anchor = -1, jitter = 0, rand: () => number = Math.random): Move | null {
  const empties = b.palette.map(() => 0);
  for (const i of b.cells) if (s.cur[i] < 0) empties[b.color[i]]++;
  // Deficit per colour still waiting at the top of a slot (gems in top batches minus matching empty sockets).
  const want = b.palette.map(() => 0);
  let fullK = -1;
  let fullN = 0;
  let partK = -1;
  let partN = 0;
  for (let k = 0; k < s.inv.length; k++) {
    const bt = top(s, k);
    if (!bt) continue;
    const n = Math.min(empties[bt.c], bt.n);
    if (n === bt.n && n > fullN) {
      fullN = n;
      fullK = k;
    }
    if (n > partN) {
      partN = n;
      partK = k;
    }
    want[bt.c] += bt.n;
  }
  // 1. A batch that fits completely goes down at once.
  if (fullK >= 0) return { t: 'deploy', slot: fullK, anchor };
  const room = freeSlot(s, r.cap) >= 0;
  const freeLevels = s.inv.reduce((a, st) => a + (r.cap - st.length), 0);
  // 2. Partial drops only when the inventory is getting tight (or nothing else is possible).
  if (partK >= 0 && (!room || freeLevels <= 1 || partN >= r.batch)) return { t: 'deploy', slot: partK, anchor };
  if (!room) return null;
  for (let c = 0; c < want.length; c++) want[c] = Math.max(0, want[c] - empties[c]);
  // 3. Pick: free sockets the waiting batches need, prefer batches that can land right away, then big ones.
  const seen = new Uint8Array(b.n);
  let best: { cell: number; score: number } | null = null;
  for (const i of b.cells) {
    const c = s.cur[i];
    if (seen[i] || c < 0 || c === b.color[i]) continue;
    const group = floodPick(b, s, i, r.batch);
    for (const g of group) seen[g] = 1;
    const freed = b.palette.map(() => 0);
    for (const g of group) freed[b.color[g]]++;
    let unblock = 0;
    for (let k = 0; k < want.length; k++) unblock += Math.min(want[k], freed[k]);
    const now = Math.min(group.length, empties[c] + (freed[c] ?? 0));
    const score = unblock * 100 + now * 60 + group.length * 25 + (jitter ? rand() * jitter * 100 : 0);
    if (!best || score > best.score) best = { cell: i, score };
  }
  if (best) return { t: 'pick', cell: best.cell };
  return partK >= 0 ? { t: 'deploy', slot: partK, anchor } : null;
}

/** Runs the reference strategy from `from`; returns the move list (replayable) or null if it gets stuck. */
export function solve(b: Board, from: State, r: Rules, jitter = 0, seed = 1): Move[] | null {
  const rand = mulberry(seed);
  let s = from;
  let anchor = -1;
  const moves: Move[] = [];
  for (let guard = 0; guard < b.cells.length * 4; guard++) {
    if (isWon(b, s)) return moves;
    const m = nextMove(b, s, r, anchor, jitter, rand);
    if (!m) return null;
    const res = applyMove(b, s, m, r);
    if (!res.ok) return null;
    if (m.t === 'pick') anchor = m.cell;
    moves.push(m);
    s = res.state;
  }
  return null;
}

/** Stars: 3 within par, 2 within par + 25 %, else 1; any booster use costs a star (min 1). */
export function starsFor(moves: number, par: number, boosters: number): number {
  const s = moves <= par ? 3 : moves <= Math.ceil(par * 1.25) ? 2 : 1;
  return Math.max(1, s - (boosters > 0 ? 1 : 0));
}

/* ------------------------------------------------------------------ */
/* Save format (v2)                                                    */
/* ------------------------------------------------------------------ */

export const SAVE_VERSION = 2;
export type SavedGame = { g: string; i: [number, number][][]; m: number; u: number; w: number; r: number; mg: number };

export function encodeState(b: Board, s: State): Pick<SavedGame, 'g' | 'i'> {
  let g = '';
  for (const i of b.cells) g += s.cur[i] < 0 ? '.' : B36[s.cur[i]];
  return { g, i: s.inv.map((st) => st.map((bt) => [bt.c, bt.n] as [number, number])) };
}

/** Rebuilds a saved state; null if it doesn't fit this board / rules or breaks the gem multiset. */
export function decodeState(b: Board, saved: Pick<SavedGame, 'g' | 'i'>, r: Rules): State | null {
  if (!saved || typeof saved.g !== 'string' || saved.g.length !== b.cells.length || !Array.isArray(saved.i)) return null;
  if (saved.i.length !== r.slots) return null;
  const cur = new Int16Array(b.n).fill(-1);
  const count = b.palette.map(() => 0);
  for (let k = 0; k < b.cells.length; k++) {
    const ch = saved.g[k];
    if (ch === '.') continue;
    const v = B36.indexOf(ch);
    if (v < 0 || v >= b.palette.length) return null;
    cur[b.cells[k]] = v;
    count[v]++;
  }
  const inv: Batch[][] = [];
  for (const st of saved.i) {
    if (!Array.isArray(st) || st.length > r.cap) return null;
    const stack: Batch[] = [];
    for (const e of st) {
      if (!Array.isArray(e) || e.length !== 2) return null;
      const [c, n] = e;
      if (!Number.isInteger(c) || c < 0 || c >= b.palette.length || !Number.isInteger(n) || n <= 0) return null;
      stack.push({ c, n });
      count[c] += n;
    }
    inv.push(stack);
  }
  if (count.some((v, c) => v !== b.byColor[c].length)) return null;
  return { cur, inv };
}
