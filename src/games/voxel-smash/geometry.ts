/**
 * Pure 3D helpers for Voxel Smash (no React / RN imports so scripts can test and benchmark them).
 *
 * World space: x = column (left → right), y = depth (0 = front), z = height (0 = bottom).
 * Cube (x,y,z) occupies [x,x+1] × [y,y+1] × [z,z+1].
 *
 * The camera is orthographic and orbits the model as a free trackball basis:
 *   V = toward the viewer, R = screen right, U = screen up   (R × U = V)
 * A point p (relative to the model centre) lands on screen at (p·R, −p·U) and has depth p·V
 * (bigger = closer to the viewer, painted later).
 *
 * Performance model (1,000–2,000 cubes, ~60 fps on a phone):
 *  - `Surface` keeps a 6-bit exposed-face mask per cube plus per-colour lists of exposed cubes,
 *    updated in O(1) per removed cube (only the 6 neighbours change) — nothing rescans the grid.
 *  - `Mesher` draws only exposed, camera-facing faces. Faces are painter-ordered with an integer
 *    bucket sort, grouped into non-overlapping layers (exact parallelogram SAT via a screen hash),
 *    then same-colour coplanar neighbours inside a layer are greedily merged into rectangles, so
 *    the model is a few dozen <Path>s. All scratch buffers are preallocated typed arrays.
 *  - `Visibility` (what the camera can actually see, for aiming) uses exact voxel ray walks
 *    (Amanatides–Woo) from each exposed facing face, and is refreshed on a throttle by the game.
 */

export type Camera = { yaw: number; pitch: number };
/** Mutable 3-vectors so orbiting can update the basis in place. */
export type Basis = { R: number[]; U: number[]; V: number[] };

/** Starting view; after that the camera is a free trackball basis (see `orbit`). */
export const DEFAULT_CAMERA: Camera = { yaw: -0.45, pitch: 0.32 };

export function basis(cam: Camera): Basis {
  const sa = Math.sin(cam.yaw);
  const ca = Math.cos(cam.yaw);
  const sb = Math.sin(cam.pitch);
  const cb = Math.cos(cam.pitch);
  return {
    V: [sa * cb, -ca * cb, sb],
    R: [ca, sa, 0],
    U: [-sa * sb, ca * sb, cb],
  };
}

/**
 * Free trackball orbit with no clamps and no gimbal lock, rotating the basis in place about its
 * own screen axes: horizontal drags spin around the screen's vertical axis, vertical drags tumble
 * the model over its top/bottom. `dx`/`dy` are drag deltas in radians. No allocations.
 */
export function orbitInPlace(b: Basis, dx: number, dy: number) {
  const { R, U, V } = b;
  if (dx) {
    // Rotate about U by θ = −dx: the model follows the finger sideways.
    const c = Math.cos(-dx);
    const s = Math.sin(-dx);
    for (let i = 0; i < 3; i++) {
      const v = V[i] * c + R[i] * s;
      R[i] = R[i] * c - V[i] * s;
      V[i] = v;
    }
  }
  if (dy) {
    // Rotate about R by φ = dy: dragging down tips the top toward the viewer.
    const c = Math.cos(dy);
    const s = Math.sin(dy);
    for (let i = 0; i < 3; i++) {
      const v = V[i] * c + U[i] * s;
      U[i] = U[i] * c - V[i] * s;
      V[i] = v;
    }
  }
  // Re-orthonormalize so floating-point drift never skews the view: V, R = U × V, U = V × R.
  const lv = Math.hypot(V[0], V[1], V[2]);
  V[0] /= lv;
  V[1] /= lv;
  V[2] /= lv;
  const r0 = U[1] * V[2] - U[2] * V[1];
  const r1 = U[2] * V[0] - U[0] * V[2];
  const r2 = U[0] * V[1] - U[1] * V[0];
  const lr = Math.hypot(r0, r1, r2);
  R[0] = r0 / lr;
  R[1] = r1 / lr;
  R[2] = r2 / lr;
  U[0] = V[1] * R[2] - V[2] * R[1];
  U[1] = V[2] * R[0] - V[0] * R[2];
  U[2] = V[0] * R[1] - V[1] * R[0];
}

/** Copying variant of `orbitInPlace`. */
export function orbit(b: Basis, dx: number, dy: number): Basis {
  const out = { R: b.R.slice(), U: b.U.slice(), V: b.V.slice() };
  orbitInPlace(out, dx, dy);
  return out;
}

/* ------------------------------------------------------------------ */
/* Occupancy grid                                                      */
/* ------------------------------------------------------------------ */

export type Grid = {
  w: number;
  d: number;
  h: number;
  /** 0 = empty, otherwise colour index + 1. */
  cells: Uint8Array;
  colors: string[];
  count: number;
};

export function makeGrid(w: number, d: number, h: number, voxels: { x: number; y: number; z: number; c: string }[]): Grid {
  const colors: string[] = [];
  const cells = new Uint8Array(w * d * h);
  for (const v of voxels) {
    let ci = colors.indexOf(v.c);
    if (ci < 0) ci = colors.push(v.c) - 1;
    cells[v.x + w * (v.y + d * v.z)] = ci + 1;
  }
  return { w, d, h, cells, colors, count: voxels.length };
}

export const cellIndex = (g: Grid, x: number, y: number, z: number) => x + g.w * (y + g.d * z);

export function occupied(g: Grid, x: number, y: number, z: number) {
  if (x < 0 || y < 0 || z < 0 || x >= g.w || y >= g.d || z >= g.h) return false;
  return g.cells[x + g.w * (y + g.d * z)] !== 0;
}

export function colorAt(g: Grid, idx: number): string | undefined {
  const c = g.cells[idx];
  return c ? g.colors[c - 1] : undefined;
}

export function coords(g: Grid, idx: number): [number, number, number] {
  const x = idx % g.w;
  const y = Math.floor(idx / g.w) % g.d;
  const z = Math.floor(idx / (g.w * g.d));
  return [x, y, z];
}

/** Radius of the model's bounding sphere, used to pick a zoom that never clips while orbiting. */
export const boundRadius = (g: Grid) => 0.5 * Math.hypot(g.w, g.d, g.h);

/** The six face normals: 0 +x, 1 −x, 2 +y, 3 −y, 4 +z, 5 −z (axis = dir >> 1, negative = dir & 1). */
export const NORMALS: { n: [number, number, number] }[] = [
  { n: [1, 0, 0] },
  { n: [-1, 0, 0] },
  { n: [0, 1, 0] },
  { n: [0, -1, 0] },
  { n: [0, 0, 1] },
  { n: [0, 0, -1] },
];

/* ------------------------------------------------------------------ */
/* Surface: exposed-face masks + per-colour exposed lists (incremental) */
/* ------------------------------------------------------------------ */

export type Surface = {
  g: Grid;
  /** Cube coordinates per cell index (avoids divisions in hot loops). */
  X: Uint8Array;
  Y: Uint8Array;
  Z: Uint8Array;
  /** Bit `dir` set = the neighbour in that direction is empty (face exposed). 0 for empty cells. */
  mask: Uint8Array;
  /** Per colour: exposed cubes (unordered, swap-remove). */
  list: Int32Array[];
  n: Int32Array;
  /** Position of a cell in its colour list, −1 if not listed. */
  pos: Int32Array;
  /** Cubes left per colour. */
  left: Int32Array;
  /** Bumped on every removal. */
  version: number;
};

function neighbourMask(g: Grid, X: Uint8Array, Y: Uint8Array, Z: Uint8Array, idx: number) {
  const { w, d, h, cells } = g;
  const wd = w * d;
  const x = X[idx];
  const y = Y[idx];
  const z = Z[idx];
  let m = 0;
  if (x === w - 1 || !cells[idx + 1]) m |= 1;
  if (x === 0 || !cells[idx - 1]) m |= 2;
  if (y === d - 1 || !cells[idx + w]) m |= 4;
  if (y === 0 || !cells[idx - w]) m |= 8;
  if (z === h - 1 || !cells[idx + wd]) m |= 16;
  if (z === 0 || !cells[idx - wd]) m |= 32;
  return m;
}

export function makeSurface(g: Grid): Surface {
  const N = g.cells.length;
  const X = new Uint8Array(N);
  const Y = new Uint8Array(N);
  const Z = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    X[i] = i % g.w;
    Y[i] = Math.floor(i / g.w) % g.d;
    Z[i] = Math.floor(i / (g.w * g.d));
  }
  const C = g.colors.length;
  const left = new Int32Array(C);
  for (let i = 0; i < N; i++) if (g.cells[i]) left[g.cells[i] - 1]++;
  const list = Array.from({ length: C }, (_, c) => new Int32Array(Math.max(1, left[c])));
  const n = new Int32Array(C);
  const pos = new Int32Array(N).fill(-1);
  const mask = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const c = g.cells[i];
    if (!c) continue;
    const m = neighbourMask(g, X, Y, Z, i);
    mask[i] = m;
    if (m) {
      pos[i] = n[c - 1];
      list[c - 1][n[c - 1]++] = i;
    }
  }
  return { g, X, Y, Z, mask, list, n, pos, left, version: 0 };
}

function unlist(S: Surface, ci: number, idx: number) {
  const p = S.pos[idx];
  if (p < 0) return;
  const last = S.list[ci][--S.n[ci]];
  S.list[ci][p] = last;
  S.pos[last] = p;
  S.pos[idx] = -1;
}

/** Remove a cube and expose its neighbours' shared faces. O(1). Returns false if already empty. */
export function removeVoxel(S: Surface, idx: number) {
  const g = S.g;
  const c = g.cells[idx];
  if (!c) return false;
  unlist(S, c - 1, idx);
  g.cells[idx] = 0;
  g.count--;
  S.left[c - 1]--;
  S.mask[idx] = 0;
  S.version++;
  const { w, d, h } = g;
  const wd = w * d;
  const x = S.X[idx];
  const y = S.Y[idx];
  const z = S.Z[idx];
  // For each neighbour: the face pointing back at the removed cube is now exposed.
  if (x < w - 1) expose(S, idx + 1, 2);
  if (x > 0) expose(S, idx - 1, 1);
  if (y < d - 1) expose(S, idx + w, 8);
  if (y > 0) expose(S, idx - w, 4);
  if (z < h - 1) expose(S, idx + wd, 32);
  if (z > 0) expose(S, idx - wd, 16);
  return true;
}

function expose(S: Surface, idx: number, bit: number) {
  const c = S.g.cells[idx];
  if (!c) return;
  if (!S.mask[idx]) {
    S.pos[idx] = S.n[c - 1];
    S.list[c - 1][S.n[c - 1]++] = idx;
  }
  S.mask[idx] |= bit;
}

/** Legacy helper: drop a cube from a bare grid (no surface bookkeeping). */
export function removeCell(g: Grid, idx: number) {
  if (g.cells[idx]) {
    g.cells[idx] = 0;
    g.count--;
  }
}

/** Screen position (cube units, relative to centre) and depth of a cube's centre, written into `out`. */
export function cellScreen(S: Surface, b: Basis, idx: number, out: { x: number; y: number; depth: number }) {
  const g = S.g;
  const px = S.X[idx] + 0.5 - g.w / 2;
  const py = S.Y[idx] + 0.5 - g.d / 2;
  const pz = S.Z[idx] + 0.5 - g.h / 2;
  out.x = px * b.R[0] + py * b.R[1] + pz * b.R[2];
  out.y = -(px * b.U[0] + py * b.U[1] + pz * b.U[2]);
  out.depth = px * b.V[0] + py * b.V[1] + pz * b.V[2];
  return out;
}

/* ------------------------------------------------------------------ */
/* Visibility from the current camera (for aiming)                      */
/* ------------------------------------------------------------------ */

function facingMask(V: number[], eps: number) {
  return (V[0] > eps ? 1 : 0) | (V[0] < -eps ? 2 : 0) | (V[1] > eps ? 4 : 0) | (V[1] < -eps ? 8 : 0) | (V[2] > eps ? 16 : 0) | (V[2] < -eps ? 32 : 0);
}

/** Walk the voxel grid from (px,py,pz) toward the viewer; true if it leaves the grid unobstructed. */
function rayClear(g: Grid, px: number, py: number, pz: number, vx: number, vy: number, vz: number) {
  const { w, d, h, cells } = g;
  let ix = Math.floor(px);
  let iy = Math.floor(py);
  let iz = Math.floor(pz);
  if (ix < 0 || iy < 0 || iz < 0 || ix >= w || iy >= d || iz >= h) return true;
  const sx = vx > 0 ? 1 : -1;
  const sy = vy > 0 ? 1 : -1;
  const sz = vz > 0 ? 1 : -1;
  const tdx = vx !== 0 ? Math.abs(1 / vx) : Infinity;
  const tdy = vy !== 0 ? Math.abs(1 / vy) : Infinity;
  const tdz = vz !== 0 ? Math.abs(1 / vz) : Infinity;
  let tx = vx > 0 ? (ix + 1 - px) * tdx : vx < 0 ? (px - ix) * tdx : Infinity;
  let ty = vy > 0 ? (iy + 1 - py) * tdy : vy < 0 ? (py - iy) * tdy : Infinity;
  let tz = vz > 0 ? (iz + 1 - pz) * tdz : vz < 0 ? (pz - iz) * tdz : Infinity;
  const wd = w * d;
  for (let guard = 0; guard < 512; guard++) {
    if (tx < ty) {
      if (tx < tz) {
        ix += sx;
        tx += tdx;
      } else {
        iz += sz;
        tz += tdz;
      }
    } else if (ty < tz) {
      iy += sy;
      ty += tdy;
    } else {
      iz += sz;
      tz += tdz;
    }
    if (ix < 0 || iy < 0 || iz < 0 || ix >= w || iy >= d || iz >= h) return true;
    if (cells[ix + w * iy + wd * iz]) return false;
  }
  return true;
}

/** Does any exposed, camera-facing face of this cube have a clear line of sight from its centre? */
function cubeVisible(S: Surface, idx: number, V: number[], fm: number) {
  const m = S.mask[idx] & fm;
  if (!m) return false;
  const x = S.X[idx] + 0.5;
  const y = S.Y[idx] + 0.5;
  const z = S.Z[idx] + 0.5;
  const o = 0.501;
  if (m & 1 && rayClear(S.g, x + o, y, z, V[0], V[1], V[2])) return true;
  if (m & 2 && rayClear(S.g, x - o, y, z, V[0], V[1], V[2])) return true;
  if (m & 4 && rayClear(S.g, x, y + o, z, V[0], V[1], V[2])) return true;
  if (m & 8 && rayClear(S.g, x, y - o, z, V[0], V[1], V[2])) return true;
  if (m & 16 && rayClear(S.g, x, y, z + o, V[0], V[1], V[2])) return true;
  if (m & 32 && rayClear(S.g, x, y, z - o, V[0], V[1], V[2])) return true;
  return false;
}

/** All cubes the camera can actually see (used by tests/verification). */
export function visibleCells(S: Surface, b: Basis): Set<number> {
  const out = new Set<number>();
  const fm = facingMask(b.V, 0.05);
  for (let c = 0; c < S.list.length; c++) {
    const list = S.list[c];
    for (let k = 0; k < S.n[c]; k++) if (cubeVisible(S, list[k], b.V, fm)) out.add(list[k]);
  }
  return out;
}

const IDX_SHIFT = 131072; // 2^17 > any grid cell index

/**
 * Per-colour lists of visible cubes, nearest first. Rebuilt on a throttle (camera moved / cubes
 * removed); between rebuilds `next` hands out targets in O(1) amortized, skipping cubes that were
 * destroyed or already targeted, so aiming never scans the model.
 */
export class Visibility {
  lists: Int32Array[];
  n: Int32Array;
  cursor: Int32Array;
  private keys: Float64Array;
  constructor(S: Surface) {
    const C = S.list.length;
    this.lists = S.list.map((l) => new Int32Array(l.length));
    this.n = new Int32Array(C);
    this.cursor = new Int32Array(C);
    this.keys = new Float64Array(Math.max(1, ...S.list.map((l) => l.length)));
  }
  compute(S: Surface, b: Basis) {
    const V = b.V;
    const fm = facingMask(V, 0.05);
    const g = S.g;
    const hw = g.w / 2;
    const hd = g.d / 2;
    const hh = g.h / 2;
    for (let c = 0; c < S.list.length; c++) {
      const list = S.list[c];
      let cnt = 0;
      for (let k = 0; k < S.n[c]; k++) {
        const idx = list[k];
        if (!cubeVisible(S, idx, V, fm)) continue;
        const depth = (S.X[idx] + 0.5 - hw) * V[0] + (S.Y[idx] + 0.5 - hd) * V[1] + (S.Z[idx] + 0.5 - hh) * V[2];
        this.keys[cnt++] = Math.round((100 - depth) * 64) * IDX_SHIFT + idx;
      }
      const sorted = this.keys.subarray(0, cnt).sort();
      const out = this.lists[c];
      for (let q = 0; q < cnt; q++) out[q] = sorted[q] % IDX_SHIFT;
      this.n[c] = cnt;
      this.cursor[c] = 0;
    }
  }
  /** Nearest visible cube of colour `c` that still exists and isn't `taken`; −1 if none. */
  next(S: Surface, c: number, taken: Uint8Array) {
    const list = this.lists[c];
    let k = this.cursor[c];
    while (k < this.n[c]) {
      const idx = list[k];
      if (S.g.cells[idx] && !taken[idx]) {
        this.cursor[c] = k;
        return idx;
      }
      k++;
    }
    this.cursor[c] = k;
    return -1;
  }
  /** Any target of colour `c` left in the current view? */
  has(S: Surface, c: number, taken: Uint8Array) {
    return this.next(S, c, taken) >= 0;
  }
}

/* ------------------------------------------------------------------ */
/* Mesher: exposed faces → layered, greedily merged per-colour paths    */
/* ------------------------------------------------------------------ */

export type MeshGroup = { layer: number; color: number; dir: number; d: string };

const FACE_EPS = 1e-3;
const SAT_EPS = 1e-3;
const HASH_CELL = 2;
const r1 = (v: number) => Math.round(v * 10) / 10;

/**
 * Painter-order proof sketch: with an orthographic camera, cube A can only hide cube B if every
 * non-zero component of (A − B) has the sign of the view vector V (A and B are disjoint unit cells,
 * so a ray must cross each separating slab in V's direction). Hence the integer key
 * σx·x + σy·y + σz·z (σ = sign of V) is a valid back-to-front order, and equal keys never overlap.
 * A face's layer is 1 + the max layer of earlier faces whose projections overlap it (exact SAT on
 * the projected parallelograms, whose edges are always among the 3 projected axes). Faces within
 * a layer never overlap, so each layer can be drawn as one path per colour × face direction, and
 * neighbouring faces of a (layer, colour, direction, plane) are merged into rectangles.
 */
export class Mesher {
  readonly S: Surface;
  readonly groups: MeshGroup[] = [];
  groupCount = 0;
  stats = { faces: 0, rects: 0, layers: 0, groups: 0 };
  private fCell: Int32Array;
  private fDir: Uint8Array;
  private fKey: Int32Array;
  private order: Int32Array;
  private order2: Int32Array;
  private fx: Float32Array;
  private fy: Float32Array;
  private layer: Int32Array;
  private gk: Int32Array;
  private keyCount: Int32Array;
  private gCount: Int32Array;
  private head: Int32Array;
  private hashDim: number;
  private hashOrg: number;
  private entFace: Int32Array;
  private entNext: Int32Array;
  private packed: Int32Array;
  private rU0: Int32Array;
  private rU1: Int32Array;
  private rV0: Int32Array;
  private rV1: Int32Array;
  private rP: Int32Array;
  private openA: Int32Array;
  private openB: Int32Array;

  constructor(S: Surface) {
    this.S = S;
    const g = S.g;
    if (g.w > 63 || g.d > 63 || g.h > 63) throw new Error('Mesher supports grids up to 63 cubes per side');
    let total = 0;
    for (let i = 0; i < g.cells.length; i++) if (g.cells[i]) total++;
    // At most 3 faces of a cube can face the camera.
    const cap = Math.max(8, total * 3);
    this.fCell = new Int32Array(cap);
    this.fDir = new Uint8Array(cap);
    this.fKey = new Int32Array(cap);
    this.order = new Int32Array(cap);
    this.order2 = new Int32Array(cap);
    this.fx = new Float32Array(cap);
    this.fy = new Float32Array(cap);
    this.layer = new Int32Array(cap);
    this.gk = new Int32Array(cap);
    this.keyCount = new Int32Array(g.w + g.d + g.h + 1);
    this.gCount = new Int32Array(64 * 6 * Math.max(1, g.colors.length) + 1);
    const R = boundRadius(g) + 2;
    this.hashOrg = -R;
    this.hashDim = Math.ceil((2 * R) / HASH_CELL) + 1;
    this.head = new Int32Array(this.hashDim * this.hashDim);
    this.entFace = new Int32Array(cap * 4 + 16);
    this.entNext = new Int32Array(cap * 4 + 16);
    this.packed = new Int32Array(cap);
    this.rU0 = new Int32Array(cap);
    this.rU1 = new Int32Array(cap);
    this.rV0 = new Int32Array(cap);
    this.rV1 = new Int32Array(cap);
    this.rP = new Int32Array(cap);
    this.openA = new Int32Array(cap);
    this.openB = new Int32Array(cap);
  }

  /**
   * Rebuild every path for camera `b`, with `a` pixels per cube and the model centre at (ox, oy).
   * Returns the number of groups written to `this.groups` (painter order: back layers first).
   */
  build(b: Basis, a: number, ox: number, oy: number) {
    const S = this.S;
    const g = S.g;
    const { w, d, h } = g;
    const R = b.R;
    const U = b.U;
    const V = b.V;
    const C = g.colors.length;
    const fm = facingMask(V, FACE_EPS);
    const sx = V[0] >= 0;
    const sy = V[1] >= 0;
    const sz = V[2] >= 0;
    const { fCell, fDir, fKey, order, order2, fx, fy, layer, gk, keyCount } = this;
    const X = S.X;
    const Y = S.Y;
    const Z = S.Z;
    const A = [X, Y, Z];

    // 1. Gather exposed camera-facing faces with their painter key.
    keyCount.fill(0);
    let F = 0;
    for (let c = 0; c < C; c++) {
      const list = S.list[c];
      const n = S.n[c];
      for (let k = 0; k < n; k++) {
        const idx = list[k];
        const m = S.mask[idx] & fm;
        if (!m) continue;
        const x = X[idx];
        const y = Y[idx];
        const z = Z[idx];
        const key = (sx ? x : w - 1 - x) + (sy ? y : d - 1 - y) + (sz ? z : h - 1 - z);
        for (let dir = 0; dir < 6; dir++) {
          if (!(m & (1 << dir))) continue;
          fCell[F] = idx;
          fDir[F] = dir;
          fKey[F] = key;
          keyCount[key]++;
          F++;
        }
      }
    }
    // Counting sort: back → front.
    let acc = 0;
    for (let k = 0; k < keyCount.length; k++) {
      const n = keyCount[k];
      keyCount[k] = acc;
      acc += n;
    }
    for (let f = 0; f < F; f++) order[keyCount[fKey[f]]++] = f;

    // 2. Projected axis steps (screen units per cube along x / y / z) and SAT tables.
    const ex0 = R[0];
    const ex1 = R[1];
    const ex2 = R[2];
    const ey0 = -U[0];
    const ey1 = -U[1];
    const ey2 = -U[2];
    const EX = [ex0, ex1, ex2];
    const EY = [ey0, ey1, ey2];
    const nX = [0, 0, 0];
    const nY = [0, 0, 0];
    const valid = [false, false, false];
    for (let i = 0; i < 3; i++) {
      const len = Math.hypot(EX[i], EY[i]);
      valid[i] = len > 1e-6;
      if (valid[i]) {
        nX[i] = -EY[i] / len;
        nY[i] = EX[i] / len;
      }
    }
    // hext[t*3+i]: half-extent of a face with normal axis t on SAT axis i. hb*: bbox half sizes.
    const hext = [0, 0, 0, 0, 0, 0, 0, 0, 0];
    const hbx = [0, 0, 0];
    const hby = [0, 0, 0];
    for (let t = 0; t < 3; t++) {
      for (let j = 0; j < 3; j++) {
        if (j === t) continue;
        hbx[t] += 0.5 * Math.abs(EX[j]);
        hby[t] += 0.5 * Math.abs(EY[j]);
        for (let i = 0; i < 3; i++) hext[t * 3 + i] += 0.5 * Math.abs(EX[j] * nX[i] + EY[j] * nY[i]);
      }
    }
    const v0 = valid[0];
    const v1 = valid[1];
    const v2 = valid[2];

    // 3. Face centres on screen (cube units, relative to the model centre).
    const hw = w / 2;
    const hd = d / 2;
    const hh = h / 2;
    for (let f = 0; f < F; f++) {
      const idx = fCell[f];
      const px = X[idx] + 0.5 - hw;
      const py = Y[idx] + 0.5 - hd;
      const pz = Z[idx] + 0.5 - hh;
      const dir = fDir[f];
      const ax = dir >> 1;
      const s = dir & 1 ? -0.5 : 0.5;
      fx[f] = px * ex0 + py * ex1 + pz * ex2 + s * EX[ax];
      fy[f] = px * ey0 + py * ey1 + pz * ey2 + s * EY[ax];
    }

    // 4. Layers via a screen-space hash of already-placed (further) faces.
    const { head, entFace, entNext, hashDim: dim, hashOrg: org } = this;
    head.fill(-1);
    let ent = 0;
    let maxL = 0;
    const entCap = entFace.length;
    for (let oi = 0; oi < F; oi++) {
      const f = order[oi];
      const t = fDir[f] >> 1;
      const cx = fx[f];
      const cy = fy[f];
      let gx0 = Math.floor((cx - hbx[t] - org) / HASH_CELL);
      let gx1 = Math.floor((cx + hbx[t] - org) / HASH_CELL);
      let gy0 = Math.floor((cy - hby[t] - org) / HASH_CELL);
      let gy1 = Math.floor((cy + hby[t] - org) / HASH_CELL);
      if (gx0 < 0) gx0 = 0;
      if (gy0 < 0) gy0 = 0;
      if (gx1 >= dim) gx1 = dim - 1;
      if (gy1 >= dim) gy1 = dim - 1;
      let L = 0;
      const t3 = t * 3;
      for (let gy = gy0; gy <= gy1; gy++)
        for (let gx = gx0; gx <= gx1; gx++)
          for (let e = head[gy * dim + gx]; e >= 0; e = entNext[e]) {
            const o = entFace[e];
            const lo = layer[o];
            if (lo < L) continue;
            const o3 = (fDir[o] >> 1) * 3;
            const dx = cx - fx[o];
            const dy = cy - fy[o];
            if (v0 && Math.abs(dx * nX[0] + dy * nY[0]) >= hext[t3] + hext[o3] - SAT_EPS) continue;
            if (v1 && Math.abs(dx * nX[1] + dy * nY[1]) >= hext[t3 + 1] + hext[o3 + 1] - SAT_EPS) continue;
            if (v2 && Math.abs(dx * nX[2] + dy * nY[2]) >= hext[t3 + 2] + hext[o3 + 2] - SAT_EPS) continue;
            L = lo + 1;
          }
      layer[f] = L;
      if (L > maxL) maxL = L;
      for (let gy = gy0; gy <= gy1; gy++)
        for (let gx = gx0; gx <= gx1; gx++) {
          if (ent >= entCap) break;
          const cell = gy * dim + gx;
          entFace[ent] = f;
          entNext[ent] = head[cell];
          head[cell] = ent++;
        }
    }

    // 5. Group by (layer, direction, colour) with a counting sort.
    const G = (maxL + 1) * 6 * C;
    if (this.gCount.length < G + 1) this.gCount = new Int32Array(G * 2 + 1);
    const gCount = this.gCount;
    gCount.fill(0, 0, G + 1);
    for (let f = 0; f < F; f++) {
      const key = (layer[f] * 6 + fDir[f]) * C + (g.cells[fCell[f]] - 1);
      gk[f] = key;
      gCount[key + 1]++;
    }
    for (let k = 1; k <= G; k++) gCount[k] += gCount[k - 1];
    // gCount[k] = start of group k; fill order2 (gCount[k] advances to the next group's start).
    for (let f = 0; f < F; f++) order2[gCount[gk[f]]++] = f;

    // 6. Per group: greedy-merge coplanar neighbours into rectangles, emit one path string.
    const { packed, rU0, rU1, rV0, rV1, rP } = this;
    const half = [hw, hd, hh];
    let groupCount = 0;
    let rectTotal = 0;
    let start = 0;
    for (let key = 0; key < G; key++) {
      const end = gCount[key];
      const n = end - start;
      if (n <= 0) continue;
      const dir = Math.floor(key / C) % 6;
      const color = key % C;
      const L = Math.floor(key / (6 * C));
      const t = dir >> 1;
      const j = t === 0 ? 1 : 0;
      const k2 = t === 2 ? 1 : 2;
      const At = A[t];
      const Aj = A[j];
      const Ak = A[k2];
      for (let q = 0; q < n; q++) {
        const idx = fCell[order2[start + q]];
        packed[q] = (At[idx] * 64 + Ak[idx]) * 64 + Aj[idx];
      }
      const keys = packed.subarray(0, n).sort();
      // Runs along u, merged down v when they line up exactly.
      let rc = 0;
      let prev = this.openA;
      let cur = this.openB;
      let prevN = 0;
      let curN = 0;
      let rowKey = -1;
      let prevRow = -2;
      let ptr = 0;
      let i = 0;
      while (i < n) {
        const k0 = keys[i];
        const row = k0 >> 6;
        let u1 = k0 & 63;
        const u0 = u1;
        i++;
        while (i < n && keys[i] === keys[i - 1] + 1 && keys[i] >> 6 === row) {
          u1++;
          i++;
        }
        if (row !== rowKey) {
          // New row: the current open list becomes the previous one.
          const tmp = prev;
          prev = cur;
          cur = tmp;
          prevN = curN;
          prevRow = rowKey;
          curN = 0;
          rowKey = row;
          ptr = 0;
        }
        let r = -1;
        if (prevRow === row - 1 && (prevRow >> 6) === (row >> 6)) {
          while (ptr < prevN && rU0[prev[ptr]] < u0) ptr++;
          if (ptr < prevN && rU0[prev[ptr]] === u0 && rU1[prev[ptr]] === u1) r = prev[ptr++];
        }
        if (r < 0) {
          r = rc++;
          rP[r] = row >> 6;
          rU0[r] = u0;
          rU1[r] = u1;
          rV0[r] = row & 63;
        }
        rV1[r] = row & 63;
        cur[curN++] = r;
      }
      // Emit rectangles: plane offset, in-plane axes j (u) and k2 (v).
      const pOff = dir & 1 ? 0 : 1;
      const EXj = EX[j] * a;
      const EYj = EY[j] * a;
      const EXk = EX[k2] * a;
      const EYk = EY[k2] * a;
      let dStr = '';
      for (let r = 0; r < rc; r++) {
        const P = rP[r] + pOff - half[t];
        const u = rU0[r] - half[j];
        const v = rV0[r] - half[k2];
        const x0 = ox + a * (P * EX[t]) + u * EXj + v * EXk;
        const y0 = oy + a * (P * EY[t]) + u * EYj + v * EYk;
        const lu = rU1[r] - rU0[r] + 1;
        const lv = rV1[r] - rV0[r] + 1;
        const ux = EXj * lu;
        const uy = EYj * lu;
        const vx = EXk * lv;
        const vy = EYk * lv;
        dStr += `M${r1(x0)} ${r1(y0)}L${r1(x0 + ux)} ${r1(y0 + uy)}L${r1(x0 + ux + vx)} ${r1(y0 + uy + vy)}L${r1(x0 + vx)} ${r1(y0 + vy)}Z`;
      }
      rectTotal += rc;
      const slot = this.groups[groupCount];
      if (slot) {
        slot.layer = L;
        slot.color = color;
        slot.dir = dir;
        slot.d = dStr;
      } else this.groups.push({ layer: L, color, dir, d: dStr });
      groupCount++;
      start = end;
    }
    this.groupCount = groupCount;
    this.stats.faces = F;
    this.stats.rects = rectTotal;
    this.stats.layers = F ? maxL + 1 : 0;
    this.stats.groups = groupCount;
    return groupCount;
  }
}
