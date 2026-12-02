/**
 * Pure 2048 rules. Tiles are objects with stable ids so the UI can animate each tile
 * from its previous cell to its new one. No React / RN imports — testable with tsx.
 */

export type Dir = 'up' | 'down' | 'left' | 'right';
export type Mode = 'classic' | 'quick';
export type Rng = () => number;

export type Tile = {
  id: number;
  value: number;
  row: number;
  col: number;
  /** Spawned by the last move (UI pops it in). */
  isNew?: boolean;
  /** Produced by a merge in the last move (UI pulses it). */
  merged?: boolean;
  /** Ids of the two tiles that merged into this one (survivor id is kept as `id`). */
  mergedFrom?: [number, number];
};

export type GameState = {
  size: number;
  tiles: Tile[];
  score: number;
  moves: number;
  nextId: number;
  /** The goal tile has been reached at least once. */
  won: boolean;
  /** Player chose to continue after winning (classic). */
  keepPlaying: boolean;
  /** No legal move remains. */
  over: boolean;
};

export type MoveResult = {
  state: GameState;
  gained: number;
  moved: boolean;
  /** Tiles that were absorbed by a merge, positioned at the cell they slid into. */
  consumed: Tile[];
  /** Largest value created by a merge this move (0 if none). */
  bestMerge: number;
};

export const SIZE = 4;
export const GOAL: Record<Mode, number> = { classic: 2048, quick: 512 };

export function emptyState(size = SIZE): GameState {
  return { size, tiles: [], score: 0, moves: 0, nextId: 1, won: false, keepPlaying: false, over: false };
}

export function grid(state: GameState): (Tile | null)[][] {
  const g: (Tile | null)[][] = Array.from({ length: state.size }, () => Array<Tile | null>(state.size).fill(null));
  for (const t of state.tiles) g[t.row][t.col] = t;
  return g;
}

export function emptyCells(state: GameState): { row: number; col: number }[] {
  const g = grid(state);
  const out: { row: number; col: number }[] = [];
  for (let r = 0; r < state.size; r++) for (let c = 0; c < state.size; c++) if (!g[r][c]) out.push({ row: r, col: c });
  return out;
}

/** Adds a random tile (90% 2 / 10% 4) to an empty cell. Returns the same state if the board is full. */
export function spawnTile(state: GameState, rng: Rng = Math.random): GameState {
  const empty = emptyCells(state);
  if (!empty.length) return state;
  const cell = empty[Math.min(empty.length - 1, Math.floor(rng() * empty.length))];
  const value = rng() < 0.9 ? 2 : 4;
  const tile: Tile = { id: state.nextId, value, row: cell.row, col: cell.col, isNew: true };
  return { ...state, tiles: [...state.tiles, tile], nextId: state.nextId + 1 };
}

export function newGame(rng: Rng = Math.random, size = SIZE): GameState {
  return spawnTile(spawnTile(emptyState(size), rng), rng);
}

/** Builds a state from a row-major value matrix (0 = empty). Handy for tests and debugging. */
export function fromValues(values: number[][]): GameState {
  const s = emptyState(values.length);
  let id = 1;
  const tiles: Tile[] = [];
  values.forEach((row, r) => row.forEach((v, c) => v && tiles.push({ id: id++, value: v, row: r, col: c })));
  return { ...s, tiles, nextId: id };
}

export function toValues(state: GameState): number[][] {
  return grid(state).map((row) => row.map((t) => (t ? t.value : 0)));
}

/** Cells of each line, ordered starting from the wall the tiles slide toward. */
function lines(dir: Dir, size: number): { row: number; col: number }[][] {
  const out: { row: number; col: number }[][] = [];
  for (let i = 0; i < size; i++) {
    const line: { row: number; col: number }[] = [];
    for (let j = 0; j < size; j++) {
      const k = dir === 'right' || dir === 'down' ? size - 1 - j : j;
      line.push(dir === 'left' || dir === 'right' ? { row: i, col: k } : { row: k, col: i });
    }
    out.push(line);
  }
  return out;
}

/** Slides every tile in `dir`. Does NOT spawn a new tile — see `step`. */
export function move(state: GameState, dir: Dir): MoveResult {
  const g = grid(state);
  const tiles: Tile[] = [];
  const consumed: Tile[] = [];
  let gained = 0;
  let moved = false;
  let bestMerge = 0;

  for (const line of lines(dir, state.size)) {
    let write = 0;
    let last: Tile | null = null; // tile most recently placed in this line that may still merge
    for (const cell of line) {
      const t = g[cell.row][cell.col];
      if (!t) continue;
      if (last && last.value === t.value) {
        const value = last.value * 2;
        const merged: Tile = { ...last, value, merged: true, mergedFrom: [last.id, t.id] };
        tiles[tiles.indexOf(last)] = merged;
        consumed.push({ id: t.id, value: t.value, row: last.row, col: last.col });
        gained += value;
        bestMerge = Math.max(bestMerge, value);
        moved = true;
        last = null; // a tile merges at most once per move
        continue;
      }
      const dest = line[write++];
      if (dest.row !== t.row || dest.col !== t.col) moved = true;
      const placed: Tile = { id: t.id, value: t.value, row: dest.row, col: dest.col };
      tiles.push(placed);
      last = placed;
    }
  }

  if (!moved) return { state, gained: 0, moved: false, consumed: [], bestMerge: 0 };
  return {
    state: { ...state, tiles, score: state.score + gained, moves: state.moves + 1 },
    gained,
    moved,
    consumed,
    bestMerge,
  };
}

export function canMove(state: GameState): boolean {
  const g = grid(state);
  for (let r = 0; r < state.size; r++) {
    for (let c = 0; c < state.size; c++) {
      const t = g[r][c];
      if (!t) return true;
      if (c + 1 < state.size && g[r][c + 1]?.value === t.value) return true;
      if (r + 1 < state.size && g[r + 1][c]?.value === t.value) return true;
    }
  }
  return false;
}

export function hasWon(state: GameState, goal = GOAL.classic): boolean {
  return state.tiles.some((t) => t.value >= goal);
}

export function maxTile(state: GameState): number {
  return state.tiles.reduce((m, t) => Math.max(m, t.value), 0);
}

/** A full turn: slide, spawn, and update won / over flags. */
export function step(state: GameState, dir: Dir, goal: number, rng: Rng = Math.random): MoveResult & { justWon: boolean } {
  const res = move(state, dir);
  if (!res.moved) return { ...res, justWon: false };
  let next = spawnTile(res.state, rng);
  const reached = hasWon(next, goal);
  const justWon = reached && !state.won;
  next = { ...next, won: state.won || reached, over: !canMove(next) };
  return { ...res, state: next, justWon };
}

/** Light validation for states restored from storage. */
export function isValidState(x: unknown): x is GameState {
  if (!x || typeof x !== 'object') return false;
  const s = x as GameState;
  return (
    typeof s.size === 'number' &&
    Array.isArray(s.tiles) &&
    typeof s.score === 'number' &&
    typeof s.nextId === 'number' &&
    s.tiles.every((t) => t && typeof t.id === 'number' && typeof t.value === 'number' && t.row >= 0 && t.row < s.size && t.col >= 0 && t.col < s.size)
  );
}
