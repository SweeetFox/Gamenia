/**
 * Rings — pure puzzle model (no React / RN imports; also used by the Node verifier).
 *
 * Geometry: big rings have radius 1, small (nested) rings radius R_SMALL. Every ring turns about its
 * own centre in N = 8 discrete steps of 45°. Slot 0 = 12 o'clock, slots grow clockwise.
 * A ring's gap covers `gap` consecutive slots starting at its rotation step `rot`.
 *
 * Contacts — the things that hold a ring:
 *   • pin   — a peg on the board at a world slot of the ring's rim (always present);
 *   • link  — two big rings whose centres are √2 apart interlock and cross at two points. At one
 *             crossing ring A lies under B (that crossing holds A while B is on the board), at the
 *             other B lies under A;
 *   • nest  — a small ring sitting inside a big ring with the same centre hangs on a tab of the big
 *             ring (the tab turns with the big ring). The big ring cannot leave while its small ring
 *             is still inside.
 * A ring is released as soon as its gap covers every LIVE contact (contacts whose holder is still on
 * the board). Releasing can free other rings (cascade, repeated until stable).
 *
 * Moves: one drag of a grippable ring by any non-zero number of steps = ONE move (this is exactly
 * what the UI counts: the rotation is committed once, on finger release). Couplings [a, b, k] make
 * b turn k·d when a turns d (through rings still on the board — a released ring breaks the chain).
 * Kinds: 'turn' rings can be dragged, 'driven' rings have no grip and only turn through couplings,
 * 'bolted' rings never turn and jam every ring coupled to them until they are released.
 */

export const N = 8;
export const R_BIG = 1;
export const R_SMALL = 0.56;
/** Centre distance of two linked rings: crossings land exactly 45° either side of the link axis. */
export const LINK_DIST = Math.SQRT2;

export type Kind = 'turn' | 'driven' | 'bolted';

export type RingDef = {
  /** Centre in board units (y grows downward). */
  x: number;
  y: number;
  /** Nested inner ring (shares its centre with a big ring that carries a tab). */
  small?: boolean;
  /** Initial rotation step = first world slot covered by the gap. */
  rot: number;
  /** Gap width in slots (default 1). */
  gap?: number;
  /** Board pins at these world slots on this ring's rim. */
  pins?: number[];
  /** Big ring with a nested small ring: local slot of the tab the small ring hangs on. */
  tab?: number;
  kind?: Kind;
};

/** [a, b, flip] — big rings a and b interlock; `flip` swaps which crossing each lies under. */
export type LinkDef = [number, number, boolean?];
/** [a, b, k] — turning a by d turns b by k·d (and vice versa). */
export type CoupleDef = [number, number, 1 | -1];

export type Level = {
  name: string;
  hint?: string;
  rings: RingDef[];
  links?: LinkDef[];
  couples?: CoupleDef[];
  par: number;
};

export type State = { rot: number[]; removed: boolean[] };

/**
 * slot: world slot (or local slot on the holder when `rides`); null = can never be covered (pure block).
 * by: holder ring index, -1 for a board pin. Contact is live while its holder is on the board.
 */
export type Contact = { slot: number | null; by: number; rides: boolean };

export const mod = (a: number, n: number = N) => ((a % n) + n) % n;
export const kindOf = (d: RingDef): Kind => d.kind ?? 'turn';
export const gapOf = (d: RingDef) => d.gap ?? 1;
export const radiusOf = (d: RingDef) => (d.small ? R_SMALL : R_BIG);

/** Unit vector for a (possibly fractional) slot: 0 = up, clockwise. y grows downward. */
export function dirVec(slot: number) {
  const a = (slot / N) * Math.PI * 2;
  return { x: Math.sin(a), y: -Math.cos(a) };
}

/** Slot direction from ring a's centre towards ring b's centre (rounded). */
export function slotBetween(a: RingDef, b: RingDef): number {
  const ang = Math.atan2(b.x - a.x, -(b.y - a.y));
  return mod(Math.round((ang / (Math.PI * 2)) * N));
}

export type Crossing = {
  /** Ring lying on top at this crossing and the crossing's world slot on it. */
  over: number;
  overSlot: number;
  /** Ring lying underneath (held here) and the crossing's world slot on it. */
  under: number;
  underSlot: number;
};

/** Both crossings of a link. Slots are exact because the centres are √2 apart on a 45° direction. */
export function crossings(level: Level, link: LinkDef): [Crossing, Crossing] {
  const [a, b, flip] = link;
  const t = slotBetween(level.rings[a], level.rings[b]);
  // Crossing P = a:t+1 / b:t+3, crossing Q = a:t-1 / b:t+5.
  const P = { a: mod(t + 1), b: mod(t + 3) };
  const Q = { a: mod(t - 1), b: mod(t + 5) };
  if (!flip) {
    return [
      { over: b, overSlot: P.b, under: a, underSlot: P.a },
      { over: a, overSlot: Q.a, under: b, underSlot: Q.b },
    ];
  }
  return [
    { over: a, overSlot: P.a, under: b, underSlot: P.b },
    { over: b, overSlot: Q.b, under: a, underSlot: Q.a },
  ];
}

/** For every small ring, the index of the big ring it is nested in (-1 for big rings / orphans). */
export function outerOf(level: Level): number[] {
  return level.rings.map((r, i) => {
    if (!r.small) return -1;
    return level.rings.findIndex((o, j) => j !== i && !o.small && Math.abs(o.x - r.x) < 1e-6 && Math.abs(o.y - r.y) < 1e-6);
  });
}

const contactCache = new WeakMap<Level, Contact[][]>();

export function contacts(level: Level): Contact[][] {
  const hit = contactCache.get(level);
  if (hit) return hit;
  const out: Contact[][] = level.rings.map((r) => (r.pins ?? []).map((p) => ({ slot: mod(p), by: -1, rides: false })));
  for (const l of level.links ?? []) {
    for (const c of crossings(level, l)) out[c.under].push({ slot: c.underSlot, by: c.over, rides: false });
  }
  outerOf(level).forEach((o, i) => {
    if (o < 0) return;
    out[i].push({ slot: mod(level.rings[o].tab ?? 0), by: o, rides: true });
    out[o].push({ slot: null, by: i, rides: false });
  });
  contactCache.set(level, out);
  return out;
}

export function initialState(level: Level): State {
  return { rot: level.rings.map((r) => mod(r.rot)), removed: level.rings.map(() => false) };
}

export const isLive = (c: Contact, s: State) => c.by < 0 || !s.removed[c.by];

/** World slot of a contact in state s (null for pure blocks). */
export function contactSlot(c: Contact, s: State): number | null {
  if (c.slot === null) return null;
  return c.rides ? mod(c.slot + s.rot[c.by]) : c.slot;
}

/** Does a gap at rotation `rot` (width w) cover world slot `slot`? */
export const covers = (rot: number, w: number, slot: number) => mod(slot - rot) < w;

export function contactCovered(level: Level, s: State, i: number, c: Contact) {
  const slot = contactSlot(c, s);
  return slot !== null && covers(s.rot[i], gapOf(level.rings[i]), slot);
}

export function isReleasable(level: Level, s: State, i: number) {
  if (s.removed[i]) return false;
  for (const c of contacts(level)[i]) {
    if (isLive(c, s) && !contactCovered(level, s, i, c)) return false;
  }
  return true;
}

/** Rings that can leave the board right now. */
export function releasable(level: Level, s: State): number[] {
  const out: number[] = [];
  for (let i = 0; i < level.rings.length; i++) if (isReleasable(level, s, i)) out.push(i);
  return out;
}

/** Releases every releasable ring, repeatedly. Returns the new state and the freed rings in waves. */
export function settle(level: Level, s: State): { state: State; waves: number[][] } {
  let cur = s;
  const waves: number[][] = [];
  for (;;) {
    const wave = releasable(level, cur);
    if (!wave.length) break;
    const removed = [...cur.removed];
    for (const i of wave) removed[i] = true;
    cur = { rot: cur.rot, removed };
    waves.push(wave);
  }
  return { state: cur, waves };
}

/** Rings that turn together with `ring` mapped to their factor (±1), through rings still on the board. */
export function group(level: Level, s: State, ring: number): Map<number, number> {
  const g = new Map<number, number>([[ring, 1]]);
  const queue = [ring];
  while (queue.length) {
    const r = queue.shift()!;
    const f = g.get(r)!;
    for (const [a, b, k] of level.couples ?? []) {
      const other = a === r ? b : b === r ? a : -1;
      if (other < 0 || s.removed[other] || g.has(other)) continue;
      g.set(other, f * k);
      queue.push(other);
    }
  }
  return g;
}

export type TurnCheck = 'ok' | 'removed' | 'nogrip' | 'jammed';

export function turnCheck(level: Level, s: State, ring: number): TurnCheck {
  if (s.removed[ring]) return 'removed';
  if (kindOf(level.rings[ring]) !== 'turn') return 'nogrip';
  for (const r of group(level, s, ring).keys()) if (kindOf(level.rings[r]) === 'bolted') return 'jammed';
  return 'ok';
}

export type TurnResult = { state: State; waves: number[][] };

/**
 * Turns `ring` (and its coupled group) by `steps` (any integer, clockwise positive) and settles.
 * Returns null if the ring cannot turn. A turn by a multiple of N changes nothing (not a move).
 */
export function applyTurn(level: Level, s: State, ring: number, steps: number): TurnResult | null {
  if (turnCheck(level, s, ring) !== 'ok') return null;
  const rot = [...s.rot];
  group(level, s, ring).forEach((f, r) => {
    rot[r] = mod(rot[r] + steps * f);
  });
  return settle(level, { rot, removed: s.removed });
}

export const isWon = (s: State) => s.removed.every(Boolean);

export function stateKey(s: State): number {
  let k = 0;
  for (let i = 0; i < s.rot.length; i++) k = k * (N + 1) + (s.removed[i] ? N : s.rot[i]);
  return k;
}

export function starsFor(moves: number, par: number) {
  if (moves <= par) return 3;
  if (moves <= par + Math.max(2, Math.ceil(par * 0.5))) return 2;
  return 1;
}

/* ------------------------------------------------------------------ */
/* Gesture math (pure, unit-testable)                                  */
/* ------------------------------------------------------------------ */

/** Wraps an angle difference into (-π, π]. */
export function unwrapDelta(d: number): number {
  let x = d;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x <= -Math.PI) x += Math.PI * 2;
  return x;
}

/** Continuous rotation in steps for an accumulated angle (radians, clockwise positive on screen). */
export const angleToSteps = (rad: number) => (rad / (Math.PI * 2)) * N;

/** Discrete step a drag snaps to — the single source of truth for both the animation and the logic. */
export const snapSteps = (steps: number) => {
  const r = Math.round(steps);
  return r === 0 ? 0 : r; // normalise -0
};
