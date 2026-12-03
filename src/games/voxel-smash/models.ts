import { rng, shuffle } from '../../design/random';

/** Base face colors; faces are lit per direction when drawn. */
export const PALETTE: Record<string, string> = {
  orange: '#FF7A1A',
  white: '#F4F4F6',
  black: '#2B2D33',
  blue: '#2F6FE0',
  sky: '#8FD3FF',
  red: '#E23B3B',
  skin: '#FFC9A3',
  pink: '#FF7FA8',
  beige: '#F1DDB3',
  green: '#4CBF5A',
  dark: '#2E7D3A',
  yellow: '#FFD23F',
  brown: '#8B5A2B',
  lime: '#9BD14B',
};

/** x = column (left → right), y = depth (0 = front, facing the camera), z = height (0 = bottom). */
export type Voxel = { x: number; y: number; z: number; c: string };
export type Model = { name: string; emoji: string; w: number; h: number; depth: number; voxels: Voxel[] };

/* ------------------------------------------------------------------ */
/* Sculpting kit: solid shapes are tested at cube centres (X = x + 0.5) */
/* ------------------------------------------------------------------ */

type Test = (X: number, Y: number, Z: number) => boolean;
const sq = (v: number) => v * v;
/** Cheap deterministic per-cube hash for scattered details (seeds, sprinkles, spots). */
const hash = (X: number, Y: number, Z: number) => {
  let h = Math.imul(Math.floor(X) + 101, 73856093) ^ Math.imul(Math.floor(Y) + 37, 19349663) ^ Math.imul(Math.floor(Z) + 7, 83492791);
  h = Math.imul(h ^ (h >>> 13), 0x5bd1e995);
  return ((h ^ (h >>> 15)) >>> 0) % 1000;
};
const ell =
  (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number): Test =>
  (X, Y, Z) =>
    sq((X - cx) / rx) + sq((Y - cy) / ry) + sq((Z - cz) / rz) <= 1;
const ball = (cx: number, cy: number, cz: number, r: number) => ell(cx, cy, cz, r, r, r);
/** Vertical solid of revolution around (cx, cy) between heights z0..z1 with radius r(Z). */
const lathe =
  (cx: number, cy: number, z0: number, z1: number, r: (Z: number) => number): Test =>
  (X, Y, Z) =>
    Z >= z0 && Z <= z1 && sq(X - cx) + sq(Y - cy) <= sq(r(Z));
const box =
  (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Test =>
  (X, Y, Z) =>
    X >= x0 && X <= x1 && Y >= y0 && Y <= y1 && Z >= z0 && Z <= z1;
/** Points within `r` of the segment a → b (tubes for arms, legs, stems, antennae). */
const tube =
  (a: [number, number, number], b: [number, number, number], r: number): Test =>
  (X, Y, Z) => {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const l2 = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
    const t = Math.max(0, Math.min(1, ((X - a[0]) * d[0] + (Y - a[1]) * d[1] + (Z - a[2]) * d[2]) / l2));
    return sq(X - a[0] - d[0] * t) + sq(Y - a[1] - d[1] * t) + sq(Z - a[2] - d[2] * t) <= r * r;
  };

/**
 * A voxel block that shapes are sculpted into. Shapes are written in "design units" (w × d × h);
 * `k` is the resolution in cubes per design unit, so one design can be voxelized finer or coarser.
 */
class Sculpt {
  w: number;
  d: number;
  h: number;
  k: number;
  cells: string[];
  constructor(w: number, d: number, h: number, k = 1) {
    this.k = k;
    this.w = Math.ceil(w * k);
    this.d = Math.ceil(d * k);
    this.h = Math.ceil(h * k);
    this.cells = new Array<string>(this.w * this.d * this.h).fill('');
  }
  private at(x: number, y: number, z: number) {
    return x < 0 || y < 0 || z < 0 || x >= this.w || y >= this.d || z >= this.h ? '' : this.cells[x + this.w * (y + this.d * z)];
  }
  private each(fn: (i: number, x: number, y: number, z: number) => void) {
    for (let z = 0; z < this.h; z++) for (let y = 0; y < this.d; y++) for (let x = 0; x < this.w; x++) fn(x + this.w * (y + this.d * z), x, y, z);
  }
  /** Cube centre → design units. */
  private test(t: Test, x: number, y: number, z: number) {
    return t((x + 0.5) / this.k, (y + 0.5) / this.k, (z + 0.5) / this.k);
  }
  /** Fill every cube whose centre passes `t`. */
  add(c: string, t: Test) {
    this.each((i, x, y, z) => {
      if (this.test(t, x, y, z)) this.cells[i] = c;
    });
    return this;
  }
  /** Recolour existing cubes (optionally only those of colour `only`). */
  paint(c: string, t: Test, only?: string) {
    this.each((i, x, y, z) => {
      const cur = this.cells[i];
      if (cur && (!only || cur === only) && this.test(t, x, y, z)) this.cells[i] = c;
    });
    return this;
  }
  /** Recolour cubes on the outer skin (any neighbour empty) — and `depth` cubes inward. */
  skin(c: string, t: Test, only?: string, depth = 1) {
    const dist = new Map<number, number>();
    this.each((i, x, y, z) => {
      if (!this.cells[i]) return;
      for (let k = 1; k <= depth; k++) {
        if (!this.at(x - k, y, z) || !this.at(x + k, y, z) || !this.at(x, y - k, z) || !this.at(x, y + k, z) || !this.at(x, y, z - k) || !this.at(x, y, z + k)) {
          dist.set(i, k);
          break;
        }
      }
    });
    this.each((i, x, y, z) => {
      const cur = this.cells[i];
      if (cur && dist.has(i) && (!only || cur === only) && this.test(t, x, y, z)) this.cells[i] = c;
    });
    return this;
  }
  carve(t: Test) {
    this.each((i, x, y, z) => {
      if (this.test(t, x, y, z)) this.cells[i] = '';
    });
    return this;
  }
  /** Crop to the occupied bounding box. */
  build(name: string, emoji: string): Model {
    let x0 = Infinity;
    let y0 = Infinity;
    let z0 = Infinity;
    let x1 = -1;
    let y1 = -1;
    let z1 = -1;
    this.each((i, x, y, z) => {
      if (!this.cells[i]) return;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      z0 = Math.min(z0, z);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
      z1 = Math.max(z1, z);
    });
    const voxels: Voxel[] = [];
    this.each((i, x, y, z) => {
      if (this.cells[i]) voxels.push({ x: x - x0, y: y - y0, z: z - z0, c: this.cells[i] });
    });
    return { name, emoji, w: x1 - x0 + 1, depth: y1 - y0 + 1, h: z1 - z0 + 1, voxels };
  }
}

/* ------------------------------------------------------------------ */
/* The 15 models (order matters: level saves map by index)              */
/* ------------------------------------------------------------------ */

function clownfish() {
  const cy = 6;
  const cz = 10.5;
  const s = new Sculpt(32, 12, 22, 0.92);
  s.add('orange', (X, Y, Z) => {
    const k = X > 14 ? 1 - 0.42 * ((X - 14) / 11) : 1;
    return sq((X - 14) / 11.6) + sq((Y - cy) / (5 * k)) + sq((Z - cz) / (7.6 * (X > 14 ? 1 - 0.2 * ((X - 14) / 11) : 1))) <= 1;
  });
  // Tail fan, notched at the back.
  s.add('orange', (X, Y, Z) => X >= 23 && X <= 30 && Math.abs(Y - cy) <= 1.1 && Math.abs(Z - cz) <= 1.4 + (X - 23) * 1.15);
  s.carve((X, Y, Z) => X > 28 && Math.abs(Z - cz) < 1.8);
  // Dorsal fin and belly fin.
  s.add('orange', (X, Y, Z) => X >= 7 && X <= 21 && Math.abs(Y - cy) <= 1.1 && Z >= 15 && Z <= 16.5 + 3.4 * Math.sin((Math.PI * (X - 7)) / 14));
  s.add('orange', (X, Y, Z) => X >= 10 && X <= 19 && Math.abs(Y - cy) <= 1.1 && Z <= 5 && Z >= 4.6 - 3.2 * Math.sin((Math.PI * (X - 10)) / 9));
  // White bands edged in black.
  const bands: [number, number][] = [
    [8.6, 1.25],
    [15.5, 1.5],
    [23.4, 0.8],
  ];
  s.paint('black', (X) => bands.some(([b, w]) => Math.abs(X - b) <= w + 0.8));
  s.paint('white', (X) => bands.some(([b, w]) => Math.abs(X - b) <= w));
  // Black fin tips.
  s.paint('black', (X, Y, Z) => Z >= 18.5 || X >= 29 || Z <= 2.5);
  // Eyes on both flanks.
  s.skin('white', (X, Y, Z) => sq(X - 4.6) + sq(Z - 12.3) <= 4.4 && Math.abs(Y - cy) > 1.2);
  s.skin('black', (X, Y, Z) => sq(X - 4.6) + sq(Z - 12.3) <= 1.7 && Math.abs(Y - cy) > 1.2);
  return s.build('Clownfish', '🐠');
}

function toadstool() {
  const c = 11;
  const s = new Sculpt(22, 22, 21, 0.8);
  const r = (X: number, Y: number) => Math.hypot(X - c, Y - c);
  s.add('green', (X, Y, Z) => Z <= 2 && r(X, Y) <= 10.2);
  s.paint('dark', (X, Y, Z) => hash(X, Y, Z) < 260);
  s.add('beige', lathe(c, c, 2, 11, (Z) => 3.6 + 0.9 * Math.max(0, (6 - Z) / 4)));
  s.add('red', (X, Y, Z) => Z >= 10 && sq(r(X, Y) / 10.3) + sq((Z - 10) / 8.4) <= 1);
  // Pale gills under the cap rim.
  s.paint('beige', (X, Y, Z) => Z < 11 && r(X, Y) > 4.2, 'red');
  // White spots: little balls sitting on the cap skin.
  const spots: [number, number][] = [
    [0, 0.95],
    [0.4, 0.55],
    [1.3, 0.62],
    [2.2, 0.5],
    [2.9, 0.65],
    [3.8, 0.55],
    [4.6, 0.6],
    [5.5, 0.5],
    [1.8, 0.2],
    [4.1, 0.25],
    [5.9, 0.15],
    [0.9, 0.2],
  ];
  const pts = spots.map(([a, e]) => [c + Math.cos(a) * 10.3 * Math.cos(e), c - Math.sin(a) * 10.3 * Math.cos(e), 10 + 8.4 * Math.sin(e)]);
  s.skin('white', (X, Y, Z) => pts.some((p) => sq(X - p[0]) + sq(Y - p[1]) + sq(Z - p[2]) <= 4.4), 'red', 2);
  return s.build('Toadstool', '🍄');
}

function strawberry() {
  const c = 9;
  const s = new Sculpt(18, 18, 23, 0.85);
  const radius = (Z: number) => {
    const t = Z / 17;
    if (t <= 0.72) return 8.4 * Math.pow(Math.sin((Math.PI / 2) * (t / 0.72)), 0.75);
    return 8.4 * Math.sqrt(Math.max(0, 1 - sq((t - 0.72) / 0.36)));
  };
  s.add('red', lathe(c, c, 0, 17, radius));
  s.skin('yellow', (X, Y, Z) => hash(X, Y, Z) < 120 && Z > 1.5 && Z < 15.5, 'red');
  // Leafy crown and stalk.
  s.add('green', (X, Y, Z) => {
    if (Z < 15 || Z > 17) return false;
    const a = Math.atan2(Y - c, X - c);
    const rr = Math.hypot(X - c, Y - c);
    return rr <= (Z < 16 ? 3.2 + 4.6 * Math.abs(Math.cos(2.5 * a)) : 2.2 + 2.4 * Math.abs(Math.cos(2.5 * a + 0.6)));
  });
  s.add('dark', tube([c, c, 16.5], [c + 1, c, 21.5], 1.15));
  s.paint('dark', (X, Y, Z) => Z > 15 && Z < 16 && Math.abs(Math.cos(2.5 * Math.atan2(Y - c, X - c))) > 0.75 && Math.hypot(X - c, Y - c) > 4, 'green');
  return s.build('Strawberry', '🍓');
}

function penguin() {
  const s = new Sculpt(21, 16, 27, 0.78);
  const cx = 10.5;
  s.add('black', ell(cx, 8, 9.5, 7.6, 6.8, 9.5));
  s.add('black', ball(cx, 8, 19.5, 6));
  // Flippers.
  s.add('black', ell(2.4, 8, 10, 1.5, 3.2, 6));
  s.add('black', ell(18.6, 8, 10, 1.5, 3.2, 6));
  // White belly and face mask.
  s.paint('white', (X, Y, Z) => Y < 6.5 && sq((X - cx) / 5.6) + sq((Z - 8.5) / 8.2) <= 1);
  s.paint('white', (X, Y, Z) => Y < 5 && (sq(X - 8) + sq(Z - 20) <= 6.3 || sq(X - 13) + sq(Z - 20) <= 6.3));
  s.skin('black', (X, Y, Z) => Y < 5 && (sq(X - 8.3) + sq(Z - 20.3) <= 1.3 || sq(X - 12.7) + sq(Z - 20.3) <= 1.3));
  // Beak and feet.
  s.add('orange', box(9, 0, 16.5, 12, 3, 18.2));
  s.add('orange', box(10, 0, 15.8, 11, 3, 16.5));
  s.add('orange', (X, Y, Z) => Z < 1.5 && Y < 6 && (Math.abs(X - 7) < 2.4 || Math.abs(X - 14) < 2.4) && Y > 0.5);
  return s.build('Penguin', '🐧');
}

function blueWhale() {
  const s = new Sculpt(34, 15, 18, 0.9);
  const cy = 7.5;
  const cz = 7.5;
  s.add('blue', (X, Y, Z) => {
    const k = X > 13 ? 1 - 0.62 * Math.pow((X - 13) / 14, 1.4) : 1;
    return X <= 28 && sq((X - 13) / 13) + sq((Y - cy) / (5.8 * k)) + sq((Z - cz) / (6.3 * k)) <= 1;
  });
  // Raised horizontal flukes.
  s.add('blue', (X, Y, Z) => X >= 26 && X <= 33.5 && Math.abs(Z - (7.5 + (X - 26) * 0.55)) <= 1 && Math.abs(Y - cy) <= 1 + (X - 25.5) * 0.85);
  s.carve((X, Y) => X > 32 && Math.abs(Y - cy) < 1.4);
  // Pale belly with throat grooves.
  s.paint('sky', (X, Y, Z) => Z < cz - 1.6 + (X - 13) * 0.1);
  s.skin('white', (X, Y, Z) => Z < cz - 2.2 && X < 17 && Math.floor(Z) % 2 === 0, 'sky');
  // Flippers.
  s.add('sky', tube([9, 2.5, 4], [12.5, 0.5, 1], 1.2));
  s.add('sky', tube([9, 12.5, 4], [12.5, 14.5, 1], 1.2));
  // Eyes.
  s.skin('black', (X, Y, Z) => sq(X - 4.5) + sq(Z - 6.8) <= 1.3 && Math.abs(Y - cy) > 2);
  // Spout.
  s.add('white', (X, Y, Z) => Math.abs(Y - cy) < 1.2 && ((Math.abs(X - 6) < 1.2 && Z > 14 && Z < 16) || (Z > 16 && Z < 17.5 && (Math.abs(X - 4) < 1.2 || Math.abs(X - 8) < 1.2))));
  return s.build('Blue Whale', '🐋');
}

function santa() {
  const s = new Sculpt(21, 18, 29, 0.76);
  const cx = 10.5;
  const cy = 9;
  s.add('skin', ball(cx, cy, 12, 7.6));
  // Beard: lower-front half plus a full drape below the chin.
  s.paint('white', (X, Y, Z) => Z < 11 && Y < 12);
  s.add('white', ell(cx, 7, 7, 7.2, 4.6, 7));
  s.add('white', ell(cx, 6, 2.5, 4.2, 3, 3));
  // Moustache, nose, cheeks, eyes and brows.
  s.add('white', ell(7.6, 2.2, 10.8, 2.8, 1.3, 1.2));
  s.add('white', ell(13.4, 2.2, 10.8, 2.8, 1.3, 1.2));
  s.add('pink', ball(cx, 1.6, 12.4, 1.6));
  s.skin('pink', (X, Y, Z) => Y < 6 && (sq(X - 5.8) + sq(Z - 11.8) <= 2.3 || sq(X - 15.2) + sq(Z - 11.8) <= 2.3), 'skin');
  s.skin('black', (X, Y, Z) => Y < 5 && Math.abs(Z - 14.5) < 1 && (Math.abs(X - 7.5) < 0.9 || Math.abs(X - 13.5) < 0.9), 'skin');
  s.skin('white', (X, Y, Z) => Y < 5 && Math.abs(Z - 16.2) < 0.6 && (Math.abs(X - 7.5) < 1.6 || Math.abs(X - 13.5) < 1.6), 'skin');
  // Hat: fur brim, floppy red cone, pompom.
  s.add('white', lathe(cx, cy, 17, 19, () => 8.3));
  s.add('red', (X, Y, Z) => {
    if (Z < 19 || Z > 27) return false;
    const t = (Z - 19) / 8;
    return sq(X - (cx + 3.5 * t * t)) + sq(Y - cy) <= sq(7.4 * (1 - t) + 1);
  });
  s.add('white', ball(cx + 5, cy, 27, 2.2));
  return s.build('Santa Face', '🎅');
}

function heartGem() {
  const s = new Sculpt(22, 14, 21, 0.92);
  const cx = 11;
  const cy = 7;
  const cz = 11;
  const k = 8.4;
  s.add('red', (X, Y, Z) => {
    const x = (X - cx) / k;
    const y = (Y - cy) / k;
    const z = (Z - cz) / k;
    const a = x * x + 2.6 * y * y + z * z - 1;
    return a * a * a - x * x * z * z * z - 0.1 * y * y * z * z * z <= 0;
  });
  // Pink glint on the upper-left lobe, white sparkles.
  s.skin('pink', (X, Y, Z) => sq(X - 6.5) + sq(Z - 15.5) <= 9 && Y < cy, 'red', 2);
  s.skin('white', (X, Y, Z) => Y < cy && (sq(X - 5.8) + sq(Z - 16.2) <= 1.2 || (Math.abs(X - 8.3) < 0.6 && Math.abs(Z - 17.5) < 0.6)), 'pink');
  s.skin('pink', (X, Y, Z) => hash(X, Y, Z) < 40 && Y < cy, 'red');
  return s.build('Heart Gem', '💖');
}

function ladybug() {
  const s = new Sculpt(24, 24, 13, 0.86);
  const cx = 12;
  s.add('black', ell(cx, 13.5, 1, 9.5, 9, 1.2));
  s.add('red', (X, Y, Z) => Z >= 1 && sq((X - cx) / 10.4) + sq((Y - 13.5) / 9.6) + sq((Z - 1) / 8.6) <= 1);
  s.paint('black', (X, Y) => Math.abs(X - cx) < 0.6 && Y > 6, 'red');
  const spots: [number, number, number][] = [
    [6.3, 9.5, 5.8],
    [17.7, 9.5, 5.8],
    [5, 16, 5.2],
    [19, 16, 5.2],
    [8.6, 15, 8.6],
    [15.4, 15, 8.6],
    [7.8, 20.2, 4.8],
    [16.2, 20.2, 4.8],
  ];
  s.skin('black', (X, Y, Z) => spots.some((p) => sq(X - p[0]) + sq(Y - p[1]) + sq(Z - p[2]) <= 5.3), 'red', 2);
  // Head, eyes, antennae, legs.
  s.add('black', ell(cx, 3.6, 3.6, 4.4, 3.4, 3.4));
  s.skin('white', (X, Y, Z) => Y < 3 && Math.abs(Z - 4.7) < 1.1 && Math.abs(Math.abs(X - cx) - 2.2) < 1);
  s.add('black', tube([cx - 1.5, 2.5, 6], [cx - 4.5, 0.5, 10.5], 0.7));
  s.add('black', tube([cx + 1.5, 2.5, 6], [cx + 4.5, 0.5, 10.5], 0.7));
  for (const ly of [8.5, 13.5, 18.5]) {
    s.add('black', tube([4, ly, 1.5], [0.5, ly + 1, 0.5], 0.75));
    s.add('black', tube([20, ly, 1.5], [23.5, ly + 1, 0.5], 0.75));
  }
  return s.build('Ladybug', '🐞');
}

function cactus() {
  const s = new Sculpt(23, 16, 33, 0.86);
  const cx = 11.5;
  const cy = 8;
  // Pot with a rim, a band and soil.
  s.add('orange', lathe(cx, cy, 0, 7, (Z) => 4.6 + Z * 0.3));
  s.add('orange', lathe(cx, cy, 7, 9, () => 7.4));
  s.paint('beige', (X, Y, Z) => Z > 3 && Z < 4.5);
  s.add('brown', lathe(cx, cy, 9, 10, () => 6.4));
  // Column, arms and domes.
  s.add('green', lathe(cx, cy, 9, 28, (Z) => (Z > 25 ? 3.6 * Math.sqrt(Math.max(0, 1 - sq((Z - 25) / 3))) : 3.6)));
  s.add('green', tube([cx, cy, 14], [4.5, cy, 14], 2.3));
  s.add('green', tube([4.5, cy, 14], [4.5, cy, 21.5], 2.3));
  s.add('green', tube([cx, cy, 18], [18.5, cy, 18], 2.1));
  s.add('green', tube([18.5, cy, 18], [18.5, cy, 24.5], 2.1));
  // Dark vertical ribs.
  s.skin('dark', (X, Y) => {
    const a = Math.atan2(Y - cy, X - cx);
    const f = ((a + Math.PI) / (2 * Math.PI)) * 10;
    return f - Math.floor(f) < 0.22;
  }, 'green');
  s.skin('dark', (X, Y, Z) => hash(X, Y, Z) < 70, 'green');
  // Flower on top.
  s.add('pink', (X, Y, Z) => Z > 27.6 && Z < 29.6 && Math.abs(X - cx) + Math.abs(Y - cy) <= 2.6);
  s.add('yellow', box(cx - 0.6, cy - 0.6, 29, cx + 0.6, cy + 0.6, 30.5));
  return s.build('Cactus', '🌵');
}

function watermelon() {
  const s = new Sculpt(30, 7, 16, 0.82);
  const cx = 15;
  const cz = 15.2;
  const r = (X: number, Z: number) => Math.hypot(X - cx, Z - cz);
  s.add('red', (X, Y, Z) => Z <= cz && r(X, Z) <= 14.3 + (Y > 1 && Y < 6 ? 0.4 : 0));
  s.paint('white', (X, Y, Z) => r(X, Z) > 11.1);
  s.paint('green', (X, Y, Z) => r(X, Z) > 12.3);
  s.paint('dark', (X, Y, Z) => r(X, Z) > 13.5 || (r(X, Z) > 12.3 && hash(X, 0, Z) < 300));
  // Teardrop seeds on two arcs.
  const seeds: [number, number][] = [];
  for (let i = 0; i < 7; i++) {
    const a = Math.PI * (0.12 + (0.76 * i) / 6);
    seeds.push([cx + Math.cos(a) * 7.4, cz - Math.sin(a) * 7.4]);
  }
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * (0.25 + (0.5 * i) / 3);
    seeds.push([cx + Math.cos(a) * 3.8, cz - Math.sin(a) * 3.8]);
  }
  s.paint('black', (X, Y, Z) => seeds.some(([sx, sz]) => sq(X - sx) / 0.5 + sq(Z - sz) / 1.1 <= 1), 'red');
  return s.build('Watermelon', '🍉');
}

function rubberDuck() {
  const s = new Sculpt(28, 20, 23, 0.76);
  const cy = 10;
  s.add('sky', (X, Y, Z) => Z < 1.6 && sq((X - 14) / 13.5) + sq((Y - cy) / 9.6) <= 1);
  s.paint('white', (X, Y, Z) => hash(X, Y, Z) < 110);
  s.add('yellow', (X, Y, Z) => Z > 1 && sq((X - 14.5) / 9.6) + sq((Y - cy) / 7.4) + sq((Z - 7.5) / 5.8) <= 1);
  s.add('yellow', ell(22.6, cy, 11, 2.8, 3.4, 3));
  s.add('yellow', ball(8.4, cy, 15.4, 5.3));
  s.add('orange', ell(2.8, cy, 14.4, 2.8, 2.6, 1.4));
  s.paint('black', (X, Y, Z) => X < 3 && Math.abs(Z - 14.5) < 0.6, 'orange');
  s.skin('black', (X, Y, Z) => Math.abs(Y - cy) > 2.5 && sq(X - 6.6) + sq(Z - 16.8) <= 1.9, 'yellow');
  s.skin('white', (X, Y, Z) => Math.abs(Y - cy) > 2.5 && Math.floor(X) === 6 && Math.floor(Z) === 17, 'black');
  // Wings: an orange-tipped fold on each side.
  s.skin('orange', (X, Y, Z) => Math.abs(Y - cy) > 4 && sq((X - 16) / 4.5) + sq((Z - 8.5) / 2.2) <= 1 && sq((X - 14.5) / 4) + sq((Z - 9.2) / 1.8) > 1, 'yellow');
  return s.build('Rubber Duck', '🦆');
}

function rocket() {
  const s = new Sculpt(19, 19, 36, 0.85);
  const c = 9.5;
  // Flame and nozzle.
  s.add('orange', lathe(c, c, 0.5, 5, (Z) => 0.8 + Z * 0.55));
  s.add('yellow', lathe(c, c, 1.6, 5, (Z) => Z * 0.3));
  s.add('black', lathe(c, c, 5, 7, () => 3.4));
  // Body, nose cone, bands.
  s.add('white', lathe(c, c, 7, 26, () => 5.3));
  s.add('red', lathe(c, c, 26, 35, (Z) => 5.3 * Math.sqrt(Math.max(0, 1 - Math.pow((Z - 26) / 9, 1.6)))));
  s.paint('red', (X, Y, Z) => Z < 8.5 || (Z > 23 && Z < 24), 'white');
  // Porthole on the front.
  s.paint('blue', (X, Y, Z) => Y < c - 2 && sq(X - c) + sq(Z - 18) <= 10.5, 'white');
  s.paint('sky', (X, Y, Z) => Y < c - 2 && sq(X - c) + sq(Z - 18) <= 5.3, 'blue');
  s.skin('white', (X, Y, Z) => Y < c && Math.floor(X) === 8 && Math.floor(Z) === 19, 'sky');
  // Four fins.
  const fin = (X: number, Y: number, Z: number) => {
    if (Z < 6 || Z > 15) return false;
    const reach = 9 - (Z - 6) * 0.42;
    const dx = Math.abs(X - c);
    const dy = Math.abs(Y - c);
    return (dy < 0.6 && dx <= reach && dx > 4) || (dx < 0.6 && dy <= reach && dy > 4);
  };
  s.add('red', fin);
  return s.build('Rocket', '🚀');
}

function iceCream() {
  const s = new Sculpt(17, 17, 31, 0.85);
  const c = 8.5;
  s.add('beige', lathe(c, c, 0, 13, (Z) => 0.7 + Z * 0.5));
  s.skin('brown', (X, Y, Z) => {
    const a = Math.floor(((Math.atan2(Y - c, X - c) + Math.PI) / (2 * Math.PI)) * 18);
    const z = Math.floor(Z);
    return (a + z) % 4 === 0 || (a - z + 400) % 4 === 0;
  }, 'beige');
  // Scoop with a drippy rim.
  s.add('pink', (X, Y, Z) => Z >= 12.5 && sq(X - c) + sq(Y - c) + sq(Z - 18.4) <= sq(7.2));
  s.add('pink', (X, Y, Z) => {
    const rr = Math.hypot(X - c, Y - c);
    if (Z < 10 || Z > 14 || rr > 7.6 || rr < 5.3) return false;
    const a = Math.atan2(Y - c, X - c);
    return Z > 13 - 2.6 * Math.max(0, Math.sin(a * 4 + 0.5));
  });
  s.skin('white', (X, Y, Z) => hash(X, Y, Z) < 60 && Z > 14, 'pink');
  s.skin('yellow', (X, Y, Z) => hash(X, Y, Z) > 940 && Z > 14, 'pink');
  s.add('red', ball(c, c, 26.6, 2.3));
  s.add('brown', tube([c, c, 28.5], [c + 1.6, c, 30.6], 0.6));
  return s.build('Ice Cream', '🍦');
}

function owl() {
  const s = new Sculpt(21, 16, 28, 0.77);
  const cx = 10.5;
  const cy = 8;
  s.add('brown', ell(cx, cy, 9.8, 7.6, 6.8, 9.6));
  s.add('brown', ell(cx, cy, 18.5, 7.6, 6.6, 5.8));
  s.add('brown', tube([5, cy, 22], [3.6, cy, 26.5], 1.3));
  s.add('brown', tube([16, cy, 22], [17.4, cy, 26.5], 1.3));
  // Belly with chevrons.
  s.paint('beige', (X, Y, Z) => Y < 5.6 && sq((X - cx) / 5.2) + sq((Z - 8.6) / 6.8) <= 1);
  s.skin('brown', (X, Y, Z) => Math.floor(Z) % 3 === 0 && (Math.floor(X) + Math.floor(Z / 3)) % 3 === 0, 'beige');
  // Big eyes, beak, feet.
  s.add('white', (X, Y, Z) => Y >= 0.5 && Y < 4 && (sq(X - 7.2) + sq(Z - 19) <= 9.6 || sq(X - 13.8) + sq(Z - 19) <= 9.6));
  s.skin('black', (X, Y, Z) => Y < 3 && (sq(X - 7.4) + sq(Z - 19.2) <= 2.2 || sq(X - 13.6) + sq(Z - 19.2) <= 2.2), 'white');
  s.add('orange', box(cx - 1, 0.5, 15.2, cx + 1, 3, 17));
  s.add('orange', box(cx - 0.5, 0, 14.4, cx + 0.5, 3, 15.2));
  s.add('orange', (X, Y, Z) => Z < 1.3 && Y > 0.5 && Y < 5 && (Math.abs(X - 7.5) < 1.6 || Math.abs(X - 13.5) < 1.6));
  return s.build('Owl', '🦉');
}

function frog() {
  const s = new Sculpt(25, 21, 16, 0.85);
  const cx = 12.5;
  // Back legs and front feet.
  s.add('green', ell(3.6, 12.5, 2.6, 3.2, 5.4, 2.6));
  s.add('green', ell(21.4, 12.5, 2.6, 3.2, 5.4, 2.6));
  s.add('green', ell(6.4, 3.2, 0.9, 2.6, 2.2, 1));
  s.add('green', ell(18.6, 3.2, 0.9, 2.6, 2.2, 1));
  s.add('lime', ell(cx, 10.5, 5, 9.6, 8.4, 5.6));
  // Bulging eyes.
  s.add('white', ball(7.8, 5.6, 9.6, 2.9));
  s.add('white', ball(17.2, 5.6, 9.6, 2.9));
  s.skin('black', (X, Y, Z) => Y < 5 && (sq(X - 7.8) + sq(Z - 10) <= 2 || sq(X - 17.2) + sq(Z - 10) <= 2), 'white');
  // Smile and spots.
  s.skin('red', (X, Y, Z) => Y < 6 && Math.abs(X - cx) < 6 && Math.abs(Z - (4.4 + 0.045 * sq(X - cx))) < 0.55, 'lime');
  s.skin('green', (X, Y, Z) => Y > 9 && Z > 5 && hash(Math.floor(X / 2), 0, Math.floor(Y / 2)) < 260, 'lime');
  return s.build('Frog', '🐸');
}

export const MODELS: Model[] = [
  clownfish(),
  toadstool(),
  strawberry(),
  penguin(),
  blueWhale(),
  santa(),
  heartGem(),
  ladybug(),
  cactus(),
  watermelon(),
  rubberDuck(),
  rocket(),
  iceCream(),
  owl(),
  frog(),
];

export const POD_COUNT = 15;
export const COLUMNS = 5;
export const ROWS = 3;
export const DOCK_SIZE = 5;

export type Pod = { id: number; color: string; ammo: number };

export function colorCounts(model: Model) {
  const counts = new Map<string, number>();
  model.voxels.forEach((v) => counts.set(v.c, (counts.get(v.c) ?? 0) + 1));
  return counts;
}

/**
 * Split a colour's cube count into `k` pods. Ammo is per cube, so big models give pods ~100+
 * shots: round to whole fives spread evenly, leftover units go on the last pod.
 */
function splitAmmo(n: number, k: number): number[] {
  const unit = n >= 50 * k ? 5 : 1;
  const units = Math.floor(n / unit);
  const out = Array.from({ length: k }, (_, i) => (Math.floor(units / k) + (i < units % k ? 1 : 0)) * unit);
  out[k - 1] += n - units * unit;
  return out;
}

/** Exactly 15 pods whose ammo per color sums to that color's cube count. */
export function makePods(model: Model): Pod[] {
  const counts = [...colorCounts(model)].sort((a, b) => b[1] - a[1]);
  const total = model.voxels.length;
  const k = counts.map(([, n]) => Math.max(1, Math.round((POD_COUNT * n) / total)));
  let sum = k.reduce((a, b) => a + b, 0);
  // Adjust the biggest colors until there are exactly 15 pods.
  for (let i = 0; sum !== POD_COUNT; i = (i + 1) % k.length) {
    if (sum > POD_COUNT && k[i] > 1) {
      k[i]--;
      sum--;
    } else if (sum < POD_COUNT && k[i] < counts[i][1]) {
      k[i]++;
      sum++;
    }
  }
  const pods: Pod[] = [];
  let id = 1;
  counts.forEach(([color, n], i) => splitAmmo(n, k[i]).forEach((ammo) => pods.push({ id: id++, color, ammo })));
  return pods;
}

/** Shuffle the pods into 5 columns × 3 rows. Index 0 of each column is the front row (next to the dock). */
export function dealPods(model: Model, seed: number): Pod[][] {
  const dealt = shuffle(makePods(model), rng(seed));
  return Array.from({ length: COLUMNS }, (_, c) => dealt.slice(c * ROWS, c * ROWS + ROWS));
}

export const key = (v: { x: number; y: number; z: number }) => `${v.x},${v.y},${v.z}`;
