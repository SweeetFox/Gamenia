/**
 * Coin Bounce — pure 2D physics for the coin chamber (no React / RN imports; run headless by verify.ts).
 *
 * World units: the chamber interior spans x ∈ [0, W], y ∈ [0, H] (y grows downward). Coins are circles
 * that collide with wall / pad segments, round discs (bumpers, pegs, multiplier wheels) and each other.
 * The simulation runs at a fixed 120 Hz step; callers accumulate frame time and call `stepWorld`.
 */

export const W = 300;
export const H = 470;
/** Coins whose centre passes this line have dropped into a collection chute. */
export const EXIT_Y = 456;
export const DT = 1 / 120;
export const GRAVITY = 720;
export const MAX_SPEED = 660;
/** Seconds a collected coin spends riding the return tube back to the dispenser. */
export const TUBE_TIME = 1.1;
export const DISPENSE_GAP = 0.12;
export const DISPENSER = { x: W / 2, y: 16 };
/** Base cash for landing in the left / centre / right chute. */
export const CHUTE_VALUES = [1, 2, 1];
export const CHUTE_X = [52, 116, 184, 248];

export const TIERS = [
  { name: 'Bronze', value: 1, r: 7, face: '#E3914F', rim: '#8A4A1E', hi: '#FFD9B0' },
  { name: 'Silver', value: 5, r: 7.5, face: '#CBD5E1', rim: '#64707F', hi: '#FFFFFF' },
  { name: 'Gold', value: 25, r: 8, face: '#FFCB3D', rim: '#A3700A', hi: '#FFF4BF' },
  { name: 'Star', value: 125, r: 8.5, face: '#B884FF', rim: '#5427A0', hi: '#EEDDFF' },
  { name: 'Crystal', value: 625, r: 9, face: '#3EEFE0', rim: '#0C8080', hi: '#DBFFFB' },
] as const;
export const MAX_TIER = TIERS.length - 1;

export type SegKind = 'wall' | 'pad';
export type DiscKind = 'bumper' | 'peg' | 'wheel';

export type Seg = {
  id: number;
  kind: SegKind;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  dx: number;
  dy: number;
  len2: number;
  /** Cash value per hit (pads only). */
  value: number;
};

export type Disc = {
  id: number;
  kind: DiscKind;
  x: number;
  y: number;
  r: number;
  value: number;
  /** Surface speed for wheels (positive = clockwise on screen). */
  spin: number;
};

export type Layout = { segs: Seg[]; discs: Disc[]; unlocks: number };

type SegDef = { kind: SegKind; a: [number, number]; b: [number, number]; unlock: number };
type DiscDef = { kind: DiscKind; x: number; y: number; r: number; unlock: number; spin?: number };

/** Element ids are stable across layouts (index into this combined table) so flashes / hits stay keyed. */
const SEG_DEFS: SegDef[] = [
  // Outer frame + angled funnel walls + chute walls.
  { kind: 'wall', a: [0, 0], b: [W, 0], unlock: 0 },
  { kind: 'wall', a: [0, 0], b: [0, 320], unlock: 0 },
  { kind: 'wall', a: [0, 320], b: [CHUTE_X[0], 400], unlock: 0 },
  { kind: 'wall', a: [CHUTE_X[0], 400], b: [CHUTE_X[0], H], unlock: 0 },
  { kind: 'wall', a: [W, 0], b: [W, 320], unlock: 0 },
  { kind: 'wall', a: [W, 320], b: [CHUTE_X[3], 400], unlock: 0 },
  { kind: 'wall', a: [CHUTE_X[3], 400], b: [CHUTE_X[3], H], unlock: 0 },
  { kind: 'wall', a: [CHUTE_X[1], 414], b: [CHUTE_X[1], H], unlock: 0 },
  { kind: 'wall', a: [CHUTE_X[2], 414], b: [CHUTE_X[2], H], unlock: 0 },
  // Spring pads.
  { kind: 'pad', a: [62, 352], b: [112, 368], unlock: 0 },
  { kind: 'pad', a: [238, 352], b: [188, 368], unlock: 0 },
  { kind: 'pad', a: [128, 328], b: [172, 336], unlock: 1 },
  { kind: 'pad', a: [20, 192], b: [58, 206], unlock: 4 },
  { kind: 'pad', a: [280, 192], b: [242, 206], unlock: 4 },
  { kind: 'pad', a: [116, 266], b: [140, 274], unlock: 6 },
  { kind: 'pad', a: [184, 266], b: [160, 274], unlock: 6 },
];

const DISC_DEFS: DiscDef[] = [
  // Wheels sit far enough off the walls (gap > largest coin) that no coin can wedge beside them.
  { kind: 'wheel', x: 41, y: 292, r: 18, unlock: 0, spin: 170 },
  { kind: 'wheel', x: W - 41, y: 292, r: 18, unlock: 0, spin: -170 },
  { kind: 'bumper', x: 150, y: 232, r: 14, unlock: 0 },
  { kind: 'peg', x: 150, y: 92, r: 5, unlock: 0 },
  { kind: 'peg', x: 100, y: 148, r: 5, unlock: 0 },
  { kind: 'peg', x: 200, y: 148, r: 5, unlock: 0 },
  { kind: 'peg', x: 62, y: 232, r: 5, unlock: 0 },
  { kind: 'peg', x: 238, y: 232, r: 5, unlock: 0 },
  { kind: 'bumper', x: 92, y: 290, r: 11, unlock: 2 },
  { kind: 'bumper', x: 208, y: 290, r: 11, unlock: 3 },
  { kind: 'bumper', x: 150, y: 162, r: 11, unlock: 5 },
  { kind: 'bumper', x: 60, y: 104, r: 10, unlock: 7 },
  { kind: 'bumper', x: 240, y: 104, r: 10, unlock: 7 },
];

export const ELEMENT_COUNT = SEG_DEFS.length + DISC_DEFS.length;
export const MAX_UNLOCKS = 7;

/** Cash value of one hit by element kind (before tier / multipliers). */
const PAD_VALUE = 1;
const BUMPER_VALUE = 2;

export function buildLayout(unlocks: number): Layout {
  const segs: Seg[] = [];
  SEG_DEFS.forEach((d, i) => {
    if (d.unlock > unlocks) return;
    const dx = d.b[0] - d.a[0];
    const dy = d.b[1] - d.a[1];
    segs.push({
      id: i,
      kind: d.kind,
      ax: d.a[0],
      ay: d.a[1],
      bx: d.b[0],
      by: d.b[1],
      dx,
      dy,
      len2: dx * dx + dy * dy,
      value: d.kind === 'pad' ? PAD_VALUE : 0,
    });
  });
  const discs: Disc[] = [];
  DISC_DEFS.forEach((d, i) => {
    if (d.unlock > unlocks) return;
    discs.push({
      id: SEG_DEFS.length + i,
      kind: d.kind,
      x: d.x,
      y: d.y,
      r: d.r,
      value: d.kind === 'bumper' ? BUMPER_VALUE : 0,
      spin: d.spin ?? 0,
    });
  });
  return { segs, discs, unlocks };
}

/* ------------------------------------------------------------------ */
/* World                                                               */
/* ------------------------------------------------------------------ */

export const LIVE = 0;
export const TUBE = 1;
export const QUEUED = 2;

export type Coin = {
  id: number;
  tier: number;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Wheel multiplier picked up this run (reset when collected). */
  mult: number;
  state: 0 | 1 | 2;
  /** Tube progress 0..1 while state === TUBE. */
  t: number;
  /** x where the coin left the chamber (start of its tube ride). */
  ex: number;
  lastEl: number;
  lastT: number;
  /** Seconds spent within a small radius of (sx, sy) — used to un-stick coins. */
  still: number;
  sx: number;
  sy: number;
};

/** kind: 0 = pad/bumper hit, 1 = chute collect, 2 = wheel touch. */
export type Hit = { x: number; y: number; amount: number; el: number; kind: 0 | 1 | 2 };

export type World = {
  layout: Layout;
  coins: Coin[];
  time: number;
  seed: number;
  dispenseTimer: number;
  /** Multiplies every cash award (pad level × gem bonus). */
  incomeMult: number;
  wheelMult: number;
  /** Launch speed of spring pads. */
  padBoost: number;
  /** Cash earned since the caller last drained it. */
  earned: number;
  /** Recent hit events for UI pop-ups (capped; the caller clears it). */
  hits: Hit[];
  /** Time of the last hit per element id (for flashes). */
  flash: number[];
  stats: { collected: number; escaped: number; hits: number; unstuck: number };
  nextId: number;
};

export function rand(w: World): number {
  // mulberry32
  let t = (w.seed = (w.seed + 0x6d2b79f5) | 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function makeCoin(w: World, tier: number): Coin {
  const tr = TIERS[Math.max(0, Math.min(MAX_TIER, tier))];
  return {
    id: w.nextId++,
    tier: Math.max(0, Math.min(MAX_TIER, tier)),
    r: tr.r,
    x: DISPENSER.x,
    y: DISPENSER.y,
    vx: 0,
    vy: 0,
    mult: 1,
    state: QUEUED,
    /** While queued, `t` holds the time the coin joined the queue (FIFO order). */
    t: w.time,
    ex: DISPENSER.x,
    lastEl: -1,
    lastT: -1,
    still: 0,
    sx: DISPENSER.x,
    sy: DISPENSER.y,
  };
}

export function createWorld(tiers: number[], unlocks = 0, seed = 12345): World {
  const w: World = {
    layout: buildLayout(unlocks),
    coins: [],
    time: 0,
    seed,
    dispenseTimer: 0.3,
    incomeMult: 1,
    wheelMult: 2,
    padBoost: 380,
    earned: 0,
    hits: [],
    flash: new Array(ELEMENT_COUNT).fill(-10),
    stats: { collected: 0, escaped: 0, hits: 0, unstuck: 0 },
    nextId: 1,
  };
  for (const t of tiers) w.coins.push(makeCoin(w, t));
  return w;
}

export function setTier(c: Coin, tier: number) {
  c.tier = tier;
  c.r = TIERS[tier].r;
}

function pushHit(w: World, x: number, y: number, amount: number, el: number, kind: 0 | 1 | 2) {
  if (w.hits.length < 48) w.hits.push({ x, y, amount, el, kind });
}

function award(w: World, c: Coin, el: number, base: number, x: number, y: number) {
  if (c.lastEl === el && w.time - c.lastT < 0.15) return;
  c.lastEl = el;
  c.lastT = w.time;
  w.flash[el] = w.time;
  if (base <= 0) return;
  const amt = base * TIERS[c.tier].value * c.mult * w.incomeMult;
  w.earned += amt;
  w.stats.hits++;
  pushHit(w, x, y, amt, el, 0);
}

function dispense(w: World) {
  w.dispenseTimer -= DT;
  if (w.dispenseTimer > 0) return;
  // Keep the mouth clear so new coins never spawn inside another coin.
  for (const c of w.coins) {
    if (c.state === LIVE && Math.abs(c.x - DISPENSER.x) < 20 && c.y < DISPENSER.y + 18) {
      w.dispenseTimer = 0.05;
      return;
    }
  }
  // First in, first out: the coin that has waited longest drops next.
  let c: Coin | null = null;
  for (const k of w.coins) if (k.state === QUEUED && (!c || k.t < c.t)) c = k;
  if (c) {
    c.state = LIVE;
    c.x = DISPENSER.x + (rand(w) - 0.5) * 10;
    c.y = DISPENSER.y;
    c.vx = (rand(w) - 0.5) * 150;
    c.vy = 40;
    c.mult = 1;
    c.still = 0;
    c.sx = c.x;
    c.sy = c.y;
    c.lastEl = -1;
    w.dispenseTimer = DISPENSE_GAP;
    return;
  }
}

function collideSeg(w: World, c: Coin, s: Seg) {
  const px = c.x - s.ax;
  const py = c.y - s.ay;
  let t = (px * s.dx + py * s.dy) / s.len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const qx = s.ax + s.dx * t;
  const qy = s.ay + s.dy * t;
  const ex = c.x - qx;
  const ey = c.y - qy;
  const d2 = ex * ex + ey * ey;
  if (d2 >= c.r * c.r || d2 < 1e-9) return;
  const d = Math.sqrt(d2);
  const nx = ex / d;
  const ny = ey / d;
  const pen = c.r - d;
  c.x += nx * pen;
  c.y += ny * pen;
  const vn = c.vx * nx + c.vy * ny;
  if (s.kind === 'pad' && ny < -0.3) {
    // Spring pad: always fires the coin off at (at least) the launch speed.
    const vtx = c.vx - vn * nx;
    const vty = c.vy - vn * ny;
    const out = Math.max(-vn * 0.6, w.padBoost);
    c.vx = vtx * 0.9 + nx * out;
    c.vy = vty * 0.9 + ny * out;
    award(w, c, s.id, s.value, qx, qy);
    return;
  }
  if (vn < 0) {
    const e = s.kind === 'pad' ? 0.8 : 0.42;
    c.vx -= (1 + e) * vn * nx;
    c.vy -= (1 + e) * vn * ny;
    // Light friction along the surface.
    const tx = -ny;
    const ty = nx;
    const vt = c.vx * tx + c.vy * ty;
    c.vx -= vt * 0.02 * tx;
    c.vy -= vt * 0.02 * ty;
    if (s.kind === 'pad' && vn < -30) award(w, c, s.id, s.value, qx, qy);
  }
}

function collideDisc(w: World, c: Coin, k: Disc) {
  const ex = c.x - k.x;
  const ey = c.y - k.y;
  const rr = c.r + k.r;
  if (ex > rr || ex < -rr || ey > rr || ey < -rr) return;
  const d2 = ex * ex + ey * ey;
  if (d2 >= rr * rr) return;
  let nx: number;
  let ny: number;
  let d = Math.sqrt(d2);
  if (d < 1e-6) {
    nx = 0;
    ny = -1;
    d = 0;
  } else {
    nx = ex / d;
    ny = ey / d;
  }
  const pen = rr - d;
  c.x += nx * pen;
  c.y += ny * pen;
  const vn = c.vx * nx + c.vy * ny;
  const hx = k.x + nx * k.r;
  const hy = k.y + ny * k.r;
  if (k.kind === 'bumper') {
    const out = Math.max(-vn * 0.9, 330);
    c.vx += (out - vn) * nx;
    c.vy += (out - vn) * ny;
    award(w, c, k.id, k.value, hx, hy);
    return;
  }
  if (vn < 0) {
    const e = k.kind === 'wheel' ? 0.55 : 0.5;
    c.vx -= (1 + e) * vn * nx;
    c.vy -= (1 + e) * vn * ny;
  }
  if (k.kind === 'wheel') {
    // Spinning rim drags the coin along and charges it with the wheel multiplier.
    const tx = -ny;
    const ty = nx;
    const vt = c.vx * tx + c.vy * ty;
    const dv = (k.spin - vt) * 0.35;
    c.vx += tx * dv + nx * 40;
    c.vy += ty * dv + ny * 40;
    if (c.mult < w.wheelMult) {
      c.mult = w.wheelMult;
      if (w.hits.length < 48) w.hits.push({ x: hx, y: hy, amount: 0, el: k.id, kind: 2 });
    }
    w.flash[k.id] = w.time;
  }
}

function collideCoins(w: World) {
  const cs = w.coins;
  const n = cs.length;
  for (let i = 0; i < n; i++) {
    const a = cs[i];
    if (a.state !== LIVE) continue;
    for (let j = i + 1; j < n; j++) {
      const b = cs[j];
      if (b.state !== LIVE) continue;
      let dx = b.x - a.x;
      const rr = a.r + b.r;
      if (dx > rr || dx < -rr) continue;
      let dy = b.y - a.y;
      if (dy > rr || dy < -rr) continue;
      let d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      if (d2 < 1e-8) {
        dx = rand(w) - 0.5;
        dy = rand(w) - 0.5;
        d2 = dx * dx + dy * dy;
      }
      const d = Math.sqrt(d2);
      const nx = dx / d;
      const ny = dy / d;
      const ima = 1 / (a.r * a.r);
      const imb = 1 / (b.r * b.r);
      const sum = ima + imb;
      const pen = (rr - d) * 0.8;
      a.x -= nx * pen * (ima / sum);
      a.y -= ny * pen * (ima / sum);
      b.x += nx * pen * (imb / sum);
      b.y += ny * pen * (imb / sum);
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const jj = (-(1 + 0.55) * rv) / sum;
        a.vx -= jj * ima * nx;
        a.vy -= jj * ima * ny;
        b.vx += jj * imb * nx;
        b.vy += jj * imb * ny;
      }
    }
  }
}

function requeue(w: World, c: Coin) {
  c.state = QUEUED;
  c.t = w.time;
  c.x = DISPENSER.x;
  c.y = DISPENSER.y;
  c.vx = 0;
  c.vy = 0;
  c.mult = 1;
}

/** Advances the world by one fixed step (DT). */
export function stepWorld(w: World) {
  w.time += DT;
  dispense(w);
  const { segs, discs } = w.layout;
  const cs = w.coins;

  for (const c of cs) {
    if (c.state === TUBE) {
      c.t += DT / TUBE_TIME;
      if (c.t >= 1) {
        c.state = QUEUED;
        c.t = w.time;
      }
      continue;
    }
    if (c.state !== LIVE) continue;
    c.vy += GRAVITY * DT;
    const sp2 = c.vx * c.vx + c.vy * c.vy;
    if (sp2 > MAX_SPEED * MAX_SPEED) {
      const k = MAX_SPEED / Math.sqrt(sp2);
      c.vx *= k;
      c.vy *= k;
    }
    c.x += c.vx * DT;
    c.y += c.vy * DT;
  }

  collideCoins(w);

  for (const c of cs) {
    if (c.state !== LIVE) continue;
    for (const k of discs) collideDisc(w, c, k);
    for (const s of segs) collideSeg(w, c, s);

    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.vx) || !Number.isFinite(c.vy) || c.x < -3 || c.x > W + 3 || c.y < -24) {
      w.stats.escaped++;
      requeue(w, c);
      continue;
    }
    if (c.y > EXIT_Y) {
      const ch = c.x < CHUTE_X[1] ? 0 : c.x < CHUTE_X[2] ? 1 : 2;
      const amt = CHUTE_VALUES[ch] * TIERS[c.tier].value * c.mult * w.incomeMult;
      w.earned += amt;
      w.stats.collected++;
      pushHit(w, c.x, EXIT_Y - 6, amt, -1 - ch, 1);
      c.state = TUBE;
      c.t = 0;
      c.ex = c.x;
      c.mult = 1;
      continue;
    }
    // Un-stick coins that stay in one small spot (resting on a ledge or jittering in a pocket).
    const mx = c.x - c.sx;
    const my = c.y - c.sy;
    if (mx * mx + my * my > 196) {
      c.sx = c.x;
      c.sy = c.y;
      c.still = 0;
    } else {
      c.still += DT;
      if (c.still > 1.6) {
        c.still = 0;
        c.vx += (c.x < W / 2 ? 1 : -1) * (120 + rand(w) * 120);
        c.vy -= 260;
        w.stats.unstuck++;
      }
    }
  }
}

/**
 * Tap-to-boost: kicks live coins near (x, y) up and away. Returns how many coins were boosted and the
 * sum of their tier values (the caller turns that into a cash bonus).
 */
export function applyTap(w: World, x: number, y: number, radius = 85): { count: number; value: number } {
  let count = 0;
  let value = 0;
  for (const c of w.coins) {
    if (c.state !== LIVE) continue;
    const dx = c.x - x;
    const dy = c.y - y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > radius) continue;
    const f = 1 - d / radius;
    const nx = d > 1e-3 ? dx / d : 0;
    const ny = d > 1e-3 ? dy / d : 0;
    c.vx += nx * 260 * f;
    c.vy += ny * 140 * f - 320 * (0.35 + 0.65 * f);
    c.still = 0;
    count++;
    value += TIERS[c.tier].value;
  }
  return { count, value };
}

/** Point along the return tube (chute exit → right side → over the top → dispenser), t ∈ [0, 1]. */
export const TUBE_X = W + 11;
export function tubePoint(ex: number, t: number): { x: number; y: number } {
  const p = [
    [ex, H + 4],
    [TUBE_X, H + 4],
    [TUBE_X, -11],
    [DISPENSER.x, -11],
  ];
  let total = 0;
  const lens: number[] = [];
  for (let i = 1; i < p.length; i++) {
    const l = Math.abs(p[i][0] - p[i - 1][0]) + Math.abs(p[i][1] - p[i - 1][1]);
    lens.push(l);
    total += l;
  }
  let s = Math.max(0, Math.min(1, t)) * total;
  for (let i = 0; i < lens.length; i++) {
    if (s <= lens[i] || i === lens.length - 1) {
      const k = lens[i] > 0 ? Math.min(1, s / lens[i]) : 1;
      return { x: p[i][0] + (p[i + 1][0] - p[i][0]) * k, y: p[i][1] + (p[i + 1][1] - p[i][1]) * k };
    }
    s -= lens[i];
  }
  return { x: DISPENSER.x, y: -11 };
}
