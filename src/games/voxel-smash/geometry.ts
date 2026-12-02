/**
 * Pure 3D helpers for Voxel Smash (no React / RN imports so scripts can test them).
 *
 * World space: x = column (left → right), y = depth (0 = front), z = height (0 = bottom).
 * Cube (x,y,z) occupies [x,x+1] × [y,y+1] × [z,z+1].
 *
 * The camera is orthographic and orbits the model with `yaw` (around the vertical axis) and
 * `pitch` (tilt up/down). For a camera we derive three unit vectors:
 *   V = toward the viewer, R = screen right, U = screen up   (R × U = V)
 * A point p (relative to the model centre) lands on screen at (p·R, −p·U) and has depth p·V
 * (bigger = closer to the viewer, painted later).
 */

export type Camera = { yaw: number; pitch: number };
export type Basis = { R: Vec; U: Vec; V: Vec };
type Vec = [number, number, number];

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

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const add = (a: Vec, b: Vec, s: number): Vec => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const scale = (a: Vec, s: number): Vec => [a[0] * s, a[1] * s, a[2] * s];
const norm = (a: Vec): Vec => scale(a, 1 / Math.hypot(a[0], a[1], a[2]));
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/**
 * Free trackball orbit with no clamps and no gimbal lock: the camera basis is rotated about its own
 * screen axes by the drag delta. Horizontal drags spin the model around the screen's vertical axis,
 * vertical drags tumble it over its top/bottom, endlessly in every direction.
 * `dx`/`dy` are drag deltas in radians since the previous move.
 */
export function orbit(b: Basis, dx: number, dy: number): Basis {
  let { R, U, V } = b;
  if (dx) {
    // Rotate about U by θ = −dx: the model follows the finger sideways.
    const c = Math.cos(-dx);
    const s = Math.sin(-dx);
    const V2 = add(scale(V, c), R, s);
    const R2 = add(scale(R, c), V, -s);
    V = V2;
    R = R2;
  }
  if (dy) {
    // Rotate about R by φ = dy: dragging down tips the top toward the viewer.
    const c = Math.cos(dy);
    const s = Math.sin(dy);
    const V2 = add(scale(V, c), U, s);
    const U2 = add(scale(U, c), V, -s);
    V = V2;
    U = U2;
  }
  // Re-orthonormalize so floating-point drift never skews the view.
  V = norm(V);
  R = norm(cross(U, V));
  U = cross(V, R);
  return { R, U, V };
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

export function removeCell(g: Grid, idx: number) {
  if (g.cells[idx]) {
    g.cells[idx] = 0;
    g.count--;
  }
}

export function coords(g: Grid, idx: number): [number, number, number] {
  const x = idx % g.w;
  const y = Math.floor(idx / g.w) % g.d;
  const z = Math.floor(idx / (g.w * g.d));
  return [x, y, z];
}

/* ------------------------------------------------------------------ */
/* Faces                                                               */
/* ------------------------------------------------------------------ */

/** The six face normals and their corner offsets (unit cube, counter-clockwise-ish). */
export const NORMALS: { n: Vec; corners: Vec[] }[] = [
  { n: [1, 0, 0], corners: [[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], corners: [[0, 1, 0], [0, 1, 1], [1, 1, 1], [1, 1, 0]] },
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], corners: [[0, 0, 0], [0, 1, 0], [1, 1, 0], [1, 0, 0]] },
];

export type Face = {
  /** Screen-space corners in cube units (x right, y down), relative to the model centre. */
  pts: number[];
  depth: number;
  color: number;
  normal: number;
};

/** Is any of the six neighbours empty? (Visible from *some* camera angle.) */
export function isExposed(g: Grid, x: number, y: number, z: number) {
  return (
    !occupied(g, x - 1, y, z) ||
    !occupied(g, x + 1, y, z) ||
    !occupied(g, x, y - 1, z) ||
    !occupied(g, x, y + 1, z) ||
    !occupied(g, x, y, z - 1) ||
    !occupied(g, x, y, z + 1)
  );
}

/** All exposed, camera-facing faces, sorted back → front. */
export function buildFaces(g: Grid, b: Basis): Face[] {
  const cx = g.w / 2;
  const cy = g.d / 2;
  const cz = g.h / 2;
  const facing = NORMALS.map((f) => dot(f.n, b.V) > 1e-4);
  const faces: Face[] = [];
  for (let z = 0; z < g.h; z++)
    for (let y = 0; y < g.d; y++)
      for (let x = 0; x < g.w; x++) {
        const c = g.cells[x + g.w * (y + g.d * z)];
        if (!c) continue;
        for (let ni = 0; ni < 6; ni++) {
          if (!facing[ni]) continue;
          const { n, corners } = NORMALS[ni];
          if (occupied(g, x + n[0], y + n[1], z + n[2])) continue;
          const pts: number[] = [];
          let depth = 0;
          for (const k of corners) {
            const p: Vec = [x + k[0] - cx, y + k[1] - cy, z + k[2] - cz];
            pts.push(dot(p, b.R), -dot(p, b.U));
            depth += dot(p, b.V);
          }
          faces.push({ pts, depth: depth / 4, color: c - 1, normal: ni });
        }
      }
  faces.sort((a, b2) => a.depth - b2.depth);
  return faces;
}

/* ------------------------------------------------------------------ */
/* Layering: faces in the same layer never overlap, so a layer can be   */
/* drawn as one batched path per fill without breaking painter order.   */
/* ------------------------------------------------------------------ */

function overlaps(a: number[], b: number[]) {
  // Separating-axis test for two convex quads; touching edges don't count as overlap.
  for (const poly of [a, b]) {
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const ax = -(poly[j * 2 + 1] - poly[i * 2 + 1]);
      const ay = poly[j * 2] - poly[i * 2];
      const len = Math.hypot(ax, ay);
      if (len < 1e-6) continue;
      let amin = Infinity;
      let amax = -Infinity;
      let bmin = Infinity;
      let bmax = -Infinity;
      for (let k = 0; k < 4; k++) {
        const pa = (a[k * 2] * ax + a[k * 2 + 1] * ay) / len;
        const pb = (b[k * 2] * ax + b[k * 2 + 1] * ay) / len;
        if (pa < amin) amin = pa;
        if (pa > amax) amax = pa;
        if (pb < bmin) bmin = pb;
        if (pb > bmax) bmax = pb;
      }
      if (amax <= bmin + 1e-3 || bmax <= amin + 1e-3) return false;
    }
  }
  return true;
}

/**
 * layer(F) = 1 + max layer of any earlier (further away) face that F overlaps. Painting layers in
 * order therefore respects every occlusion, while faces inside a layer can be merged freely.
 */
export function layerFaces(faces: Face[]): number[] {
  const layer = new Array<number>(faces.length).fill(0);
  const hash = new Map<number, number[]>();
  const cellKey = (cx: number, cy: number) => (cx + 512) * 1024 + (cy + 512);
  for (let i = 0; i < faces.length; i++) {
    const p = faces[i].pts;
    const x0 = Math.floor(Math.min(p[0], p[2], p[4], p[6]));
    const x1 = Math.floor(Math.max(p[0], p[2], p[4], p[6]));
    const y0 = Math.floor(Math.min(p[1], p[3], p[5], p[7]));
    const y1 = Math.floor(Math.max(p[1], p[3], p[5], p[7]));
    let L = 0;
    const seen = new Set<number>();
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const list = hash.get(cellKey(cx, cy));
        if (!list) continue;
        for (const j of list) {
          if (seen.has(j)) continue;
          seen.add(j);
          if (layer[j] + 1 > L && overlaps(p, faces[j].pts)) L = layer[j] + 1;
        }
      }
    layer[i] = L;
    for (let cx = x0; cx <= x1; cx++)
      for (let cy = y0; cy <= y1; cy++) {
        const k = cellKey(cx, cy);
        const list = hash.get(k);
        if (list) list.push(i);
        else hash.set(k, [i]);
      }
  }
  return layer;
}

/* ------------------------------------------------------------------ */
/* Visibility from the current camera (for aiming)                      */
/* ------------------------------------------------------------------ */

/**
 * Cubes the camera can actually see: at least one exposed, camera-facing face whose centre has a
 * clear line of sight to the viewer (ray-marched through the occupancy grid).
 */
export function visibleCells(g: Grid, b: Basis): Set<number> {
  const out = new Set<number>();
  const V = b.V;
  const facing = NORMALS.map((f) => dot(f.n, V) > 0.05);
  const STEP = 0.3;
  for (let z = 0; z < g.h; z++)
    for (let y = 0; y < g.d; y++)
      for (let x = 0; x < g.w; x++) {
        const idx = x + g.w * (y + g.d * z);
        if (!g.cells[idx]) continue;
        for (let ni = 0; ni < 6; ni++) {
          if (!facing[ni]) continue;
          const n = NORMALS[ni].n;
          if (occupied(g, x + n[0], y + n[1], z + n[2])) continue;
          // Ray from just outside the face centre toward the viewer.
          let px = x + 0.5 + n[0] * 0.51;
          let py = y + 0.5 + n[1] * 0.51;
          let pz = z + 0.5 + n[2] * 0.51;
          let blocked = false;
          for (let s = 0; s < 200; s++) {
            if (px < 0 || py < 0 || pz < 0 || px >= g.w || py >= g.d || pz >= g.h) break;
            if (g.cells[Math.floor(px) + g.w * (Math.floor(py) + g.d * Math.floor(pz))]) {
              blocked = true;
              break;
            }
            px += V[0] * STEP;
            py += V[1] * STEP;
            pz += V[2] * STEP;
          }
          if (!blocked) {
            out.add(idx);
            break;
          }
        }
      }
  return out;
}

/** Screen position (cube units, relative to centre) and depth of a cube's centre. */
export function projectCell(g: Grid, b: Basis, x: number, y: number, z: number) {
  const p: Vec = [x + 0.5 - g.w / 2, y + 0.5 - g.d / 2, z + 0.5 - g.h / 2];
  return { sx: dot(p, b.R), sy: -dot(p, b.U), depth: dot(p, b.V) };
}

/** Radius of the model's bounding sphere, used to pick a zoom that never clips while orbiting. */
export const boundRadius = (g: Grid) => 0.5 * Math.hypot(g.w, g.d, g.h);
