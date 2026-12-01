/**
 * Tiny deterministic 2D world for Pin Pull Rescue. Pure TS (no React) so it can be unit-verified.
 *
 * Coordinate space: 100 × 150 units, y grows downward.
 * Rules:
 *  - Everything falls under gravity and lands on walls, un-pulled pins, cooled lava (rock) and boulders.
 *  - A boulder that lands on a creature crushes it and shatters.
 *  - The hero walks toward the treasure when it's on his level with nothing in the way;
 *    a monster rushes the hero under the same condition. Touching a monster is fatal.
 *  - Lava kills creatures and destroys treasure; a boulder dropped in lava cools it into rock.
 */

export type Rect = { x: number; y: number; w: number; h: number };
export type Handle = 'left' | 'right' | 'top' | 'bottom';
export type PinDef = Rect & { id: string; handle: Handle };
export type Kind = 'hero' | 'monster' | 'boulder' | 'gold';
export type BodyDef = { kind: Kind; x: number; y: number };
export type LevelDef = {
  name: string;
  hint: string;
  walls: Rect[];
  pins: PinDef[];
  bodies: BodyDef[];
  lava?: Rect[];
  /** Decorative wall torches (world coords of the bracket). */
  torches?: { x: number; y: number }[];
  /** Tutorial cue: id of the pin the animated hand points at until the first pull. */
  hintPin?: string;
};

/** hero = stick figure, monster = purple beast, gold = gem & coin pile. */
export const SIZE: Record<Kind, { w: number; h: number }> = {
  hero: { w: 8, h: 16 },
  monster: { w: 14, h: 12 },
  boulder: { w: 14, h: 14 },
  gold: { w: 16, h: 9 },
};

export type Body = {
  id: number;
  kind: Kind;
  x: number;
  y: number;
  w: number;
  h: number;
  vy: number;
  alive: boolean;
  grounded: boolean;
  walking: boolean;
  facing: 1 | -1;
};

export type Pin = PinDef & { pulledAt: number | null };
export type Lava = Rect & { rock: boolean };
export type WorldEvent = 'crush' | 'bite' | 'coin' | 'sizzle' | 'burn' | 'land' | 'melt';
export type Status = 'playing' | 'won' | 'lost';

export type World = {
  t: number;
  walls: Rect[];
  pins: Pin[];
  lava: Lava[];
  bodies: Body[];
  status: Status;
  reason?: string;
  events: WorldEvent[];
  stillFor: number;
  poofs: { x: number; y: number; t: number; kind: 'dust' | 'steam' | 'sparkle' }[];
};

const G = 420;
const MAX_FALL = 240;
const HERO_SPEED = 34;
const MONSTER_SPEED = 44;
const SAME_LEVEL = 3;

export function createWorld(level: LevelDef): World {
  return {
    t: 0,
    walls: level.walls.map((w) => ({ ...w })),
    pins: level.pins.map((p) => ({ ...p, pulledAt: null })),
    lava: (level.lava ?? []).map((l) => ({ ...l, rock: false })),
    bodies: level.bodies.map((b, id) => ({
      id,
      kind: b.kind,
      x: b.x,
      y: b.y,
      ...SIZE[b.kind],
      vy: 0,
      alive: true,
      grounded: false,
      walking: false,
      facing: -1,
    })),
    status: 'playing',
    events: [],
    stillFor: 0,
    poofs: [],
  };
}

export function pullPin(w: World, id: string): boolean {
  const p = w.pins.find((x) => x.id === id);
  if (!p || p.pulledAt !== null || w.status !== 'playing') return false;
  p.pulledAt = w.t;
  return true;
}

const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
const xOverlap = (a: Rect, b: Rect) => a.x < b.x + b.w && a.x + a.w > b.x;

const SOLID_FOR: Record<Kind, Kind[]> = {
  boulder: ['boulder', 'gold'],
  gold: ['boulder', 'gold'],
  hero: ['boulder'],
  monster: ['boulder'],
};

function statics(w: World): Rect[] {
  const out: Rect[] = [...w.walls];
  for (const p of w.pins) if (p.pulledAt === null) out.push(p);
  for (const l of w.lava) if (l.rock) out.push(l);
  return out;
}

function solidsFor(w: World, b: Body, st: Rect[]): Rect[] {
  const kinds = SOLID_FOR[b.kind];
  return [...st, ...w.bodies.filter((o) => o !== b && o.alive && kinds.includes(o.kind))];
}

function pathClear(w: World, from: Body, to: Body, st: Rect[]): boolean {
  const left = Math.min(from.x, to.x);
  const band: Rect = { x: left, y: from.y + 1, w: Math.max(from.x + from.w, to.x + to.w) - left, h: from.h - 2 };
  const blockers = [...st, ...w.bodies.filter((o) => o.alive && o.kind === 'boulder')];
  return !blockers.some((s) => overlaps(band, s) && !overlaps(s, from) && !overlaps(s, to));
}

const bottom = (b: Body) => b.y + b.h;

function kill(w: World, b: Body, ev: WorldEvent) {
  if (!b.alive) return;
  b.alive = false;
  b.walking = false;
  w.events.push(ev);
}

export function step(w: World, dt: number) {
  w.t += dt;
  w.events = [];
  w.poofs = w.poofs.filter((p) => w.t - p.t < 0.6);
  let moved = false;
  const st = statics(w);

  // 1) Gravity, lowest bodies first so stacks settle cleanly.
  const order = w.bodies.filter((b) => b.alive).sort((a, b) => bottom(b) - bottom(a));
  for (const b of order) {
    if (!b.alive) continue;
    const solids = solidsFor(w, b, st);
    const wasAir = !b.grounded;
    b.vy = Math.min(b.vy + G * dt, MAX_FALL);
    let ny = b.y + b.vy * dt;
    let landed = false;
    for (const s of solids) {
      if (!xOverlap(b, s)) continue;
      if (bottom(b) <= s.y + 0.5 && ny + b.h > s.y) {
        ny = s.y - b.h;
        landed = true;
      }
    }
    if (landed) {
      if (wasAir && b.vy > 120) w.events.push('land');
      b.vy = 0;
    }
    if (Math.abs(ny - b.y) > 0.01) moved = true;
    b.y = ny;
    b.grounded = landed;
    if (b.y > 170) {
      kill(w, b, b.kind === 'gold' ? 'melt' : 'burn');
    }
  }

  // 2) Walking AI.
  const hero = w.bodies.find((b) => b.kind === 'hero');
  const gold = w.bodies.find((b) => b.kind === 'gold');
  for (const b of w.bodies) {
    b.walking = false;
    if (!b.alive || !b.grounded || (b.kind !== 'hero' && b.kind !== 'monster')) continue;
    const target = b.kind === 'hero' ? gold : hero;
    if (!target || !target.alive || !target.grounded) continue;
    if (Math.abs(bottom(target) - bottom(b)) > SAME_LEVEL) continue;
    if (!pathClear(w, b, target, st)) continue;
    const dir: 1 | -1 = target.x + target.w / 2 > b.x + b.w / 2 ? 1 : -1;
    const speed = b.kind === 'hero' ? HERO_SPEED : MONSTER_SPEED;
    const nx = b.x + dir * speed * dt;
    const probe: Rect = { x: nx, y: b.y + 1, w: b.w, h: b.h - 2 };
    const blocked = [...st, ...w.bodies.filter((o) => o.alive && o.kind === 'boulder')].some((s) => overlaps(probe, s));
    if (!blocked) {
      b.x = nx;
      b.facing = dir;
      b.walking = true;
      moved = true;
    }
  }

  // 3) Interactions.
  for (const b of w.bodies) {
    if (!b.alive || b.kind !== 'boulder') continue;
    for (const c of w.bodies) {
      if (!c.alive || (c.kind !== 'hero' && c.kind !== 'monster')) continue;
      if (overlaps(b, c) && b.y + b.h / 2 < c.y + c.h / 2) {
        kill(w, c, 'crush');
        b.alive = false; // boulder shatters on impact
        w.poofs.push({ x: c.x + c.w / 2, y: c.y + c.h / 2, t: w.t, kind: 'dust' });
      }
    }
  }
  if (hero?.alive) {
    for (const m of w.bodies) {
      if (m.alive && m.kind === 'monster' && overlaps(hero, m)) kill(w, hero, 'bite');
    }
  }
  if (hero?.alive && gold?.alive && overlaps(hero, gold)) {
    gold.alive = false;
    w.events.push('coin');
    w.poofs.push({ x: gold.x + gold.w / 2, y: gold.y, t: w.t, kind: 'sparkle' });
    w.status = 'won';
  }
  for (const l of w.lava) {
    if (l.rock) continue;
    for (const b of w.bodies) {
      if (!b.alive || !overlaps(b, l)) continue;
      if (b.kind === 'boulder') {
        l.rock = true;
        b.alive = false;
        w.events.push('sizzle');
        w.poofs.push({ x: l.x + l.w / 2, y: l.y, t: w.t, kind: 'steam' });
        break;
      }
      kill(w, b, b.kind === 'gold' ? 'melt' : 'burn');
      w.poofs.push({ x: b.x + b.w / 2, y: l.y, t: w.t, kind: 'steam' });
    }
  }

  // 4) Outcome.
  if (w.status === 'playing') {
    if (hero && !hero.alive) {
      w.status = 'lost';
      w.reason = 'Your hero didn’t make it.';
    } else if (gold && !gold.alive) {
      w.status = 'lost';
      w.reason = 'The treasure was lost!';
    }
  }
  w.stillFor = moved ? 0 : w.stillFor + dt;
  if (w.status === 'playing' && w.stillFor > 1.2 && w.pins.every((p) => p.pulledAt !== null)) {
    w.status = 'lost';
    w.reason = 'No way to reach the treasure.';
  }
}

/** Whether the simulation is at rest (used by the level verifier). */
export const isSettled = (w: World) => w.stillFor > 0.8;
