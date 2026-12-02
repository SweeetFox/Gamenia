/**
 * Rotate Rings — pure, discrete rules model (no React). Shared by the game screen and the solver.
 *
 * GEOMETRY
 * - A level has `slots` angular positions (8, 12 or 16). Slot 0 is at 12 o'clock; slot numbers
 *   increase clockwise. Every ring in a level uses the same slot count.
 * - Rings are numbered from the inside out: ring 0 is the innermost, ring R-1 the outermost.
 * - Balls live in LAYERS: layer 0 is the centre (inside ring 0), layer k (1 ≤ k < R) is the channel
 *   between ring k-1 and ring k, and layer R means "escaped".
 *
 * ROTATION
 * - Each ring has a rotation `rot[i]` in steps (0..slots-1). A ring feature defined at local slot `g`
 *   is at world slot `(g + rot[i]) mod slots`. A move rotates one ring by ±1 step (+1 = clockwise).
 * - LINKS: rotating ring a by d also rotates ring b by `dir * d` (dir = +1 same way, -1 mirrored).
 *   Links are followed transitively, so a move turns the whole linked group. A `locked` ring cannot
 *   be grabbed directly but still turns when a linked ring is turned.
 *
 * BALLS
 * - Centre balls (layer 0) are fixed in the world at their slot.
 * - A ball in channel k RIDES ring k-1 (the ring it rests on, the floor of its channel): whenever
 *   ring k-1 turns by d, the ball's world slot moves by d too. Because a ball always enters channel k
 *   through a gap of ring k-1, it keeps sitting right on top of that gap until it moves on.
 * - SETTLE: a ball in layer k at world slot s rolls outward to layer k+1 whenever ring k has a gap
 *   at world slot s, unless the destination cell is occupied by another ball or by a pin. Balls are
 *   processed outermost first and settling repeats until nothing moves, so a ball can shoot through
 *   several aligned gaps at once. Passing ring R-1 = escaped. Balls never move inward.
 *
 * PINS
 * - A pin is a stud fixed to ring j at a local slot, sticking inward into layer j (the channel just
 *   inside ring j, or the centre for j = 0). It occupies cell (layer j, world slot) and:
 *   * blocks a ball from entering that cell (so it plugs the gap of ring j-1 underneath it);
 *   * blocks any move that would make a ball and a pin overlap or pass through each other.
 *   A blocked move is illegal and changes nothing.
 *
 * WIN: every ball has escaped.
 */

export type RingDef = {
  /** Local slots that are open. */
  gaps: number[];
  /** Starting rotation (steps). */
  start?: number;
  /** Local slots of pins on the inner face of this ring. */
  pins?: number[];
  /** Cannot be grabbed; only turns through links. */
  locked?: boolean;
};

export type Link = { a: number; b: number; dir: 1 | -1 };
export type BallDef = { layer: number; slot: number };

export type Level = {
  name: string;
  slots: number;
  rings: RingDef[];
  links?: Link[];
  balls: BallDef[];
  /** Minimal number of ±1 ring steps to win (verified by BFS in verify.ts). */
  par: number;
  hint?: string;
};

export type Ball = { layer: number; slot: number };
export type State = { rot: number[]; balls: Ball[] };

export const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Ring index → its signed factor (+1/-1) when `ring` is turned, for every ring in the linked group. */
export function linkGroup(level: Level, ring: number): Map<number, number> {
  const out = new Map<number, number>([[ring, 1]]);
  const queue = [ring];
  const links = level.links ?? [];
  while (queue.length) {
    const r = queue.shift()!;
    const f = out.get(r)!;
    for (const l of links) {
      const other = l.a === r ? l.b : l.b === r ? l.a : -1;
      if (other < 0 || out.has(other)) continue;
      out.set(other, f * l.dir);
      queue.push(other);
    }
  }
  return out;
}

export function hasGapAt(level: Level, rot: number[], ring: number, worldSlot: number): boolean {
  const n = level.slots;
  const local = mod(worldSlot - rot[ring], n);
  return level.rings[ring].gaps.includes(local);
}

/** World cells occupied by pins: key = layer * slots + slot. */
export function pinCells(level: Level, rot: number[]): Set<number> {
  const n = level.slots;
  const cells = new Set<number>();
  level.rings.forEach((r, j) => {
    for (const p of r.pins ?? []) cells.add(j * n + mod(p + rot[j], n));
  });
  return cells;
}

export function initialState(level: Level): State {
  const s: State = {
    rot: level.rings.map((r) => mod(r.start ?? 0, level.slots)),
    balls: level.balls.map((b) => ({ layer: b.layer, slot: mod(b.slot, level.slots) })),
  };
  return settle(level, s).state;
}

export type RollEvent = { ball: number; from: number; to: number; slot: number };

/** Moves balls outward through aligned gaps until stable. Returns a new state + the moves made. */
export function settle(level: Level, state: State): { state: State; rolls: RollEvent[] } {
  const n = level.slots;
  const R = level.rings.length;
  const balls = state.balls.map((b) => ({ ...b }));
  const pins = pinCells(level, state.rot);
  const start = balls.map((b) => b.layer);
  let moved = true;
  while (moved) {
    moved = false;
    const order = balls.map((_, i) => i).sort((x, y) => balls[y].layer - balls[x].layer || x - y);
    for (const i of order) {
      const b = balls[i];
      if (b.layer >= R) continue;
      if (!hasGapAt(level, state.rot, b.layer, b.slot)) continue;
      const to = b.layer + 1;
      if (to < R) {
        if (pins.has(to * n + b.slot)) continue;
        if (balls.some((o, j) => j !== i && o.layer === to && o.slot === b.slot)) continue;
      }
      b.layer = to;
      moved = true;
    }
  }
  const rolls: RollEvent[] = [];
  balls.forEach((b, i) => {
    if (b.layer !== start[i]) rolls.push({ ball: i, from: start[i], to: b.layer, slot: b.slot });
  });
  return { state: { rot: state.rot, balls }, rolls };
}

export type MoveResult =
  | { ok: true; state: State; deltas: Map<number, number>; rolls: RollEvent[] }
  | { ok: false; reason: 'locked' | 'pin' };

/**
 * Rotates `ring` (and its linked group) by `delta` = ±1, carries riding balls, checks pins, then settles.
 * Returns ok:false (state unchanged) for an illegal move.
 */
export function applyRotation(level: Level, state: State, ring: number, delta: 1 | -1, allowLocked = false): MoveResult {
  if (level.rings[ring].locked && !allowLocked) return { ok: false, reason: 'locked' };
  const n = level.slots;
  const R = level.rings.length;
  const group = linkGroup(level, ring);
  const deltas = new Map<number, number>();
  group.forEach((f, r) => deltas.set(r, f * delta));
  const rot = state.rot.map((r, i) => mod(r + (deltas.get(i) ?? 0), n));
  const balls = state.balls.map((b) => {
    if (b.layer >= 1 && b.layer < R) {
      const d = deltas.get(b.layer - 1) ?? 0;
      return { layer: b.layer, slot: mod(b.slot + d, n) };
    }
    return { ...b };
  });
  // Pin collisions: overlap after the move, or a ball and a pin swapping cells during it.
  const oldPins = pinCells(level, state.rot);
  const newPins = pinCells(level, rot);
  for (let i = 0; i < balls.length; i++) {
    const L = balls[i].layer;
    if (L >= R) continue;
    const before = L * n + state.balls[i].slot;
    const after = L * n + balls[i].slot;
    if (newPins.has(after)) return { ok: false, reason: 'pin' };
    if (before !== after && oldPins.has(after) && newPins.has(before)) {
      // Only a real swap if that same pin went from `after` to `before`.
      for (let j = 0; j < level.rings.length; j++) {
        for (const p of level.rings[j].pins ?? []) {
          if (j !== L) continue;
          const pOld = L * n + mod(p + state.rot[j], n);
          const pNew = L * n + mod(p + rot[j], n);
          if (pOld === after && pNew === before) return { ok: false, reason: 'pin' };
        }
      }
    }
  }
  const settled = settle(level, { rot, balls });
  return { ok: true, state: settled.state, deltas, rolls: settled.rolls };
}

export function isWon(level: Level, state: State): boolean {
  return state.balls.every((b) => b.layer >= level.rings.length);
}

/** Rings the player may grab. */
export function movableRings(level: Level): number[] {
  return level.rings.map((r, i) => (r.locked ? -1 : i)).filter((i) => i >= 0);
}

/** Compact numeric key for BFS. */
export function stateKey(level: Level, s: State): number {
  const n = level.slots;
  const cell = (level.rings.length + 1) * n;
  let k = 0;
  for (const r of s.rot) k = k * n + r;
  for (const b of s.balls) k = k * cell + (b.layer >= level.rings.length ? level.rings.length * n : b.layer * n + b.slot);
  return k;
}

/** Star rating: 3 at or under par, 2 up to par × 1.6 + 2, else 1. */
export function starsFor(moves: number, par: number): number {
  if (moves <= par) return 3;
  if (moves <= par * 1.6 + 2) return 2;
  return 1;
}
