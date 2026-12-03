import { basis, DEFAULT_CAMERA, Mesher, orbitInPlace, removeVoxel, visibleCells, Visibility, type Basis } from './geometry';
import { greedySolvable, solvableDeal, surfaceFor } from './logic';
import { colorCounts, MODELS } from './models';

export const MIN_CUBES = 1000;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

/** Deterministic tumble of orientations for benchmarking (as if the player kept dragging). */
function orbitPath(steps: number): Basis[] {
  const b = basis(DEFAULT_CAMERA);
  const out: Basis[] = [];
  for (let i = 0; i < steps; i++) {
    orbitInPlace(b, 0.11 + 0.05 * Math.sin(i * 0.7), 0.07 * Math.cos(i * 0.31));
    out.push({ R: b.R.slice(), U: b.U.slice(), V: b.V.slice() });
  }
  return out;
}

/** Full mesh rebuild timings (gather faces → layer → merge → path strings) for one model. */
export function benchModel(i: number, frames = 120) {
  const m = MODELS[i];
  const S = surfaceFor(m);
  const mesher = new Mesher(S);
  const vis = new Visibility(S);
  const cams = orbitPath(frames);
  for (let k = 0; k < 20; k++) mesher.build(cams[k], 11, 180, 200); // warm-up (JIT)
  const times: number[] = [];
  let paths = 0;
  let rects = 0;
  for (const b of cams) {
    const t0 = now();
    mesher.build(b, 11, 180, 200);
    times.push(now() - t0);
    paths = Math.max(paths, mesher.stats.groups);
    rects = Math.max(rects, mesher.stats.rects);
  }
  const t1 = now();
  for (let k = 0; k < 20; k++) vis.compute(S, cams[k]);
  const visMs = (now() - t1) / 20;
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  return { avg, p95: times[Math.floor(times.length * 0.95)], max: times[times.length - 1], maxPaths: paths, maxRects: rects, visMs };
}

export function verifyVoxel(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = MODELS.length === 15;
  if (!ok) lines.push(`✘ expected 15 models, found ${MODELS.length}`);
  MODELS.forEach((m, i) => {
    const colors = colorCounts(m);
    let good = m.voxels.length >= MIN_CUBES;
    let pods = '';
    let fair = 0;
    for (let attempt = 0; attempt < 5; attempt++) {
      const cols = solvableDeal(m, i, attempt);
      if (greedySolvable(m, cols, false)) fair++;
      const ammo = new Map<string, number>();
      cols.flat().forEach((p) => ammo.set(p.color, (ammo.get(p.color) ?? 0) + p.ammo));
      const shapeOk = cols.length === 5 && cols.every((c) => c.length === 3);
      const ammoOk = [...colors].every(([c, n]) => ammo.get(c) === n) && ammo.size === colors.size;
      if (!shapeOk || !ammoOk || !greedySolvable(m, cols)) good = false;
      if (attempt === 0) pods = cols.flat().map((p) => `${p.color}:${p.ammo}`).join(' ');
    }
    // 3D: orbiting the camera must be able to expose every cube. Peel the model using only cubes
    // that are visible from a ring of sampled camera angles; it must empty completely.
    const S = surfaceFor(m);
    const cams = [-1.0, 0, 1.0].flatMap((pitch) => Array.from({ length: 8 }, (_, k) => basis({ yaw: (k * Math.PI) / 4 + 0.2, pitch })));
    let rounds = 0;
    while (S.g.count > 0 && rounds < 500) {
      const seen = new Set<number>();
      for (const b of cams) for (const idx of visibleCells(S, b)) seen.add(idx);
      if (!seen.size) break;
      for (const idx of seen) removeVoxel(S, idx);
      rounds++;
    }
    const peelOk = S.g.count === 0;
    if (!peelOk) good = false;
    // Draw cost at the default camera.
    const mesher = new Mesher(surfaceFor(m));
    mesher.build(basis(DEFAULT_CAMERA), 11, 180, 200);
    const st = mesher.stats;
    const bench = benchModel(i, 40);
    if (!good) ok = false;
    lines.push(
      `${good ? '✔' : '✘'} ${String(i + 1).padStart(2)}. ${m.name.padEnd(12)} ${String(m.voxels.length).padStart(4)} cubes (${m.w}×${m.depth}×${m.h})${m.voxels.length < MIN_CUBES ? ` < ${MIN_CUBES}!` : ''}, ${fair}/5 deals need no parking, ${peelOk ? `peels in ${rounds} sweeps` : 'CANNOT be fully exposed'}, ${st.faces} faces → ${st.rects} rects → ${st.groups} paths (${st.layers} layers), rebuild ${bench.avg.toFixed(2)} ms avg / ${bench.max.toFixed(2)} max\n      colors ${[...colors].map(([c, n]) => `${c}:${n}`).join(' ')}\n      pods ${pods}`,
    );
  });
  // Benchmark the biggest model over a long simulated drag.
  let big = 0;
  MODELS.forEach((m, i) => {
    if (m.voxels.length > MODELS[big].voxels.length) big = i;
  });
  const b = benchModel(big, 240);
  const benchOk = b.avg < 4;
  if (!benchOk) ok = false;
  lines.push(
    `${benchOk ? '✔' : '✘'} benchmark: ${MODELS[big].name} (${MODELS[big].voxels.length} cubes) full rebuild over 240 orbit frames: avg ${b.avg.toFixed(2)} ms, p95 ${b.p95.toFixed(2)} ms, max ${b.max.toFixed(2)} ms (target < 4 ms avg), ≤ ${b.maxPaths} paths / ${b.maxRects} rects; visibility refresh ${b.visMs.toFixed(2)} ms`,
  );
  return { ok, lines };
}
