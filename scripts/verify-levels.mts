// Brute-force verifier for handcrafted levels. Run: npm run verify-levels
// Pin Pull: tries every pin-pull order, letting physics settle between pulls.
import { LEVELS as PIN_LEVELS } from '../src/games/pin-pull/levels.ts';
import { createWorld, pullPin, step, type World } from '../src/games/pin-pull/physics.ts';
import { allEnemiesCleared, enterRoom, frontier, STAGES } from '../src/games/tower-climb/stages.ts';
import { maxScore, scoreSelection } from '../src/games/farkle/scoring.ts';
import { basis, buildFaces, DEFAULT_CAMERA, layerFaces, makeGrid, removeCell, visibleCells } from '../src/games/voxel-smash/geometry.ts';
import { greedySolvable, solvableDeal } from '../src/games/voxel-smash/logic.ts';
import { MODELS } from '../src/games/voxel-smash/models.ts';
import { PUZZLES } from '../src/games/connected/puzzles.ts';
import { THEMES } from '../src/games/wordsearch/generator.ts';
import { STAGE_COUNT as SQUAD_STAGES } from '../src/games/squad-runner/engine.ts';
import { LEVELS as RING_LEVELS } from '../src/games/rotate-rings/levels.ts';
import { verifyRings } from '../src/games/rotate-rings/verify.ts';
import { ARTWORKS } from '../src/games/jewel-coloring/artworks.ts';
import { verifyJewel } from '../src/games/jewel-coloring/verify.ts';
import { GAMES } from '../src/hub/catalog.ts';
import { LEVELS as JPILE_LEVELS } from '../src/games/jewel-pile/levels.ts';
import { verifyJewelPile } from '../src/games/jewel-pile/verify.ts';
import { LEVELS as LINK_LEVELS } from '../src/games/rings/levels.ts';
import { verifyLinkRings } from '../src/games/rings/verify.ts';
import { verifyMathSolitaire } from '../src/games/math-solitaire/verify.ts';
import { verifyCoinBounce } from '../src/games/coin-bounce/verify.ts';

const DT = 1 / 60;
let failures = 0;

function permutations<T>(xs: T[]): T[][] {
  if (xs.length <= 1) return [xs];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

function settle(w: World, maxSeconds = 12) {
  for (let t = 0; t < maxSeconds; t += DT) {
    step(w, DT);
    if (w.status !== 'playing') return;
    if (w.stillFor > 0.8 && t > 0.3) return;
  }
}

console.log('— Pin Pull Rescue —');
PIN_LEVELS.forEach((level, i) => {
  const idle = createWorld(level);
  settle(idle, 4);
  const ids = level.pins.map((p) => p.id);
  const results: { order: string; status: string; reason?: string }[] = [];
  for (const perm of permutations(ids)) {
    const w = createWorld(level);
    settle(w);
    const used: string[] = [];
    for (const id of perm) {
      if (w.status !== 'playing') break;
      pullPin(w, id);
      used.push(id);
      settle(w);
    }
    settle(w, 6);
    results.push({ order: used.join('→'), status: w.status, reason: w.reason });
  }
  const wins = results.filter((r) => r.status === 'won');
  const winOrders = [...new Set(wins.map((r) => r.order))];
  const ok = idle.status === 'playing' && wins.length > 0 && wins.length < results.length;
  if (!ok) failures++;
  console.log(
    `${ok ? '✔' : '✘'} ${i + 1}. ${level.name.padEnd(16)} idle=${idle.status.padEnd(7)} wins ${wins.length}/${results.length}  e.g. ${winOrders.slice(0, 3).join(' | ') || '—'}`,
  );
  if (!ok) {
    const sample = results.slice(0, 6).map((r) => `${r.order}:${r.status}${r.reason ? `(${r.reason})` : ''}`);
    console.log('   ', sample.join('  '));
  }
});

// Tower Climb: exhaustive search over room orders.
console.log('\n— Tower Climb —');
STAGES.forEach((stage, i) => {
  let wins = 0;
  let losses = 0;
  let example = '';
  const dfs = (cleared: Set<string>, power: number, path: string[]) => {
    if (allEnemiesCleared(stage, cleared)) {
      wins++;
      if (!example) example = `${path.join(' ')} ⇒ ${power}`;
      return;
    }
    const f = frontier(stage, cleared);
    let moved = false;
    f.forEach((ri, ti) => {
      if (ri === -1) return;
      const room = stage.towers[ti][ri];
      const next = enterRoom(power, room);
      if (next === null) return;
      moved = true;
      const c2 = new Set(cleared);
      c2.add(`${ti}:${ri}`);
      dfs(c2, next, [...path, `${room.t[0]}${room.v}`]);
    });
    if (!moved) losses++;
  };
  dfs(new Set(), stage.hero, []);
  // Every stage must be solvable; early tutorial stages may have no forced dead ends
  // (you can still lose them by attacking a stronger enemy).
  const ok = wins > 0;
  if (!ok) failures++;
  console.log(`${ok ? '✔' : '✘'} Stage ${String(i + 1).padStart(2)}  winning lines ${wins}, dead ends ${losses}   e.g. ${example || '—'}`);
});

// Farkle scoring rules.
console.log('\n— Farkle scoring —');
const cases: [number[], number][] = [
  [[1], 100], [[5, 5], 100], [[2, 2, 2], 200], [[1, 1, 1], 1000], [[4, 4, 4, 4], 800],
  [[2, 2, 2, 2, 2, 2], 1600], [[1, 2, 3, 4, 5], 500], [[2, 3, 4, 5, 6], 750], [[1, 2, 3, 4, 5, 6], 1500],
  [[1, 2, 3, 4, 5, 5], 550], [[3, 3, 3, 5], 350], [[2, 3], 0], [[1, 6], 0],
];
let farkleFails = 0;
for (const [dice, want] of cases) {
  const got = scoreSelection(dice);
  if (got !== want) {
    farkleFails++;
    console.log(`✘ [${dice}] → ${got}, expected ${want}`);
  }
}
if (maxScore([2, 3, 4, 6, 6, 2]) !== 0) farkleFails++;
if (maxScore([2, 3, 4, 6, 6, 1]) !== 100) farkleFails++;
failures += farkleFails;
console.log(farkleFails ? `✘ ${farkleFails} scoring case(s) failed` : `✔ ${cases.length + 2} scoring cases pass`);

// Voxel Smash: 15 pods in a 5 × 3 grid whose ammo exactly covers each colour, and every deal the
// game hands out (first try + restarts) must be clearable by a greedy front-row player with a 5-slot dock.
console.log('\n— Voxel Smash —');
MODELS.forEach((m, i) => {
  const colors = new Map<string, number>();
  m.voxels.forEach((v) => colors.set(v.c, (colors.get(v.c) ?? 0) + 1));
  let ok = true;
  let pods = '';
  let fair = 0;
  for (let attempt = 0; attempt < 5; attempt++) {
    const cols = solvableDeal(m, i, attempt);
    if (greedySolvable(m, cols, false)) fair++;
    const ammo = new Map<string, number>();
    cols.flat().forEach((p) => ammo.set(p.color, (ammo.get(p.color) ?? 0) + p.ammo));
    const shapeOk = cols.length === 5 && cols.every((c) => c.length === 3);
    const ammoOk = [...colors].every(([c, n]) => ammo.get(c) === n) && ammo.size === colors.size;
    if (!shapeOk || !ammoOk || !greedySolvable(m, cols)) ok = false;
    if (attempt === 0) pods = cols.flat().map((p) => `${p.color}:${p.ammo}`).join(' ');
  }
  // 3D: orbiting the camera must be able to expose every cube. Peel the model using only cubes
  // that are visible from a ring of sampled camera angles; it must empty completely.
  const grid = makeGrid(m.w, m.depth, m.h, m.voxels);
  const cams = [-1.0, 0, 1.0].flatMap((pitch) => Array.from({ length: 8 }, (_, k) => basis({ yaw: (k * Math.PI) / 4 + 0.2, pitch })));
  let rounds = 0;
  while (grid.count > 0 && rounds < 500) {
    const seen = new Set<number>();
    for (const b of cams) for (const idx of visibleCells(grid, b)) seen.add(idx);
    if (!seen.size) break;
    for (const idx of seen) removeCell(grid, idx);
    rounds++;
  }
  const peelOk = grid.count === 0;
  if (!peelOk) ok = false;
  // Draw cost at the default camera: SVG paths = distinct (layer, fill) groups.
  const full = makeGrid(m.w, m.depth, m.h, m.voxels);
  const faces = buildFaces(full, basis(DEFAULT_CAMERA));
  const layers = layerFaces(faces);
  const groups = new Set(faces.map((f, k) => `${layers[k]}|${f.color}|${f.normal}`)).size;
  if (!ok) failures++;
  console.log(
    `${ok ? '✔' : '✘'} ${i + 1}. ${m.name.padEnd(12)} ${String(m.voxels.length).padStart(3)} cubes, ${fair}/5 deals need no parking, ${peelOk ? `peels in ${rounds} rotations-sweeps` : 'CANNOT be fully exposed'}, ${faces.length} faces → ${groups} paths\n      colors ${[...colors].map(([c, n]) => `${c}:${n}`).join(' ')}\n      pods ${pods}`,
  );
});

// New games ship their own pure verifiers.
console.log('\n— Jewel Coloring —');
const jewel = verifyJewel();
jewel.lines.forEach((l) => console.log(l));
if (!jewel.ok) failures++;

console.log('\n— Rotate Rings (BFS par per stage) —');
const rings = verifyRings();
rings.lines.forEach((l) => console.log(l));
if (!rings.ok) failures++;

console.log('\n— Jewel Pile Match (swap & inventory solver) —');
const jpile = verifyJewelPile();
jpile.lines.forEach((l) => console.log(l));
if (!jpile.ok) failures++;

console.log('\n— Rings (BFS par per stage) —');
const linkRings = verifyLinkRings();
linkRings.lines.forEach((l) => console.log(l));
if (!linkRings.ok) failures++;

console.log('\n— Math Solitaire (random deal generator: solver-proved fairness sample) —');
const msol = verifyMathSolitaire();
msol.lines.forEach((l) => console.log(l));
if (!msol.ok) failures++;

console.log('\n— Coin Bounce (physics stability + economy bot) —');
const coin = verifyCoinBounce();
coin.lines.forEach((l) => console.log(l));
if (!coin.ok) failures++;

// Every catalog level count must match the shipped content (and meet the minimum stage count).
console.log('\n— Level counts —');
const counts: [string, number, number][] = [
  ['pinpull', PIN_LEVELS.length, 20],
  ['tower', STAGES.length, 20],
  ['squad', SQUAD_STAGES, 15],
  ['voxel', MODELS.length, 15],
  ['connected', PUZZLES.length, 25],
  ['wordsearch', THEMES.length, 25],
  ['rings', RING_LEVELS.length, 20],
  ['jewel', ARTWORKS.length, 15],
  ['jpile', JPILE_LEVELS.length, 20],
  ['linkrings', LINK_LEVELS.length, 20],
];
for (const [id, n, want] of counts) {
  const meta = GAMES.find((g) => g.id === id);
  const ok = n >= want && meta?.levels === n;
  if (!ok) failures++;
  console.log(`${ok ? '✔' : '✘'} ${id.padEnd(11)} ${n} levels (catalog ${meta?.levels})`);
}

if (failures) {
  console.error(`\n${failures} level(s) failed verification`);
  process.exit(1);
}
console.log('\nAll levels verified.');

