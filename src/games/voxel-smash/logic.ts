import { makeGrid, makeSurface, removeVoxel, type Surface } from './geometry';
import { dealPods, DOCK_SIZE, type Model, type Pod } from './models';

/**
 * A cube is hittable once it's on the surface — any of its six neighbours is empty. The player can
 * orbit the model freely, so every surface cube can be brought into view; the game itself only
 * fires at cubes that are actually visible from the current camera (see geometry.Visibility).
 * `Surface` keeps per-colour exposed lists incrementally, so these checks are O(1).
 */
export const surfaceFor = (model: Model) => makeSurface(makeGrid(model.w, model.depth, model.h, model.voxels));

export const colorIndex = (S: Surface, color: string) => S.g.colors.indexOf(color);

/** Exposed (hittable from some angle) cubes of a colour. */
export function exposedCount(S: Surface, color: string) {
  const c = colorIndex(S, color);
  return c < 0 ? 0 : S.n[c];
}

/**
 * Jam rule: the dock is full and none of the docked colours can be hit from any angle (no
 * remaining cube of that colour is on the surface). With every colour present on the surface this
 * never triggers — rotate the model to bring the right colour into view instead.
 */
export function isJammed(dock: (Pod | null)[], S: Surface) {
  return dock.every((p) => p !== null) && dock.every((p) => exposedCount(S, p!.color) === 0);
}

/**
 * Greedy play-through with the real rules (assuming the player rotates to whatever is exposed):
 * only front-row pods can be deployed, the dock holds 5, each docked pod fires one shot per tick.
 * The bot only parks a not-yet-useful pod when nothing else can happen.
 */
export function greedySolvable(model: Model, columns: Pod[][], allowPark = true): boolean {
  const S = surfaceFor(model);
  const g = S.g;
  const cols = columns.map((l) => l.map((p) => ({ ci: g.colors.indexOf(p.color), ammo: p.ammo })));
  const heads = cols.map(() => 0);
  let dock: { ci: number; ammo: number }[] = [];
  for (let guard = 0; guard < 200000; guard++) {
    let fired = false;
    for (const p of dock) {
      const n = S.n[p.ci];
      if (n > 0) {
        removeVoxel(S, S.list[p.ci][n - 1]);
        p.ammo--;
        fired = true;
      }
    }
    if (fired) dock = dock.filter((p) => p.ammo > 0);
    if (g.count === 0) return true;
    let deployed = false;
    if (dock.length < DOCK_SIZE) {
      let best = -1;
      let bestN = 0;
      let firstFront = -1;
      for (let i = 0; i < cols.length; i++) {
        const p = cols[i][heads[i]];
        if (!p) continue;
        if (firstFront < 0) firstFront = i;
        const n = S.n[p.ci];
        if (n > bestN) {
          bestN = n;
          best = i;
        }
      }
      const pick = best >= 0 ? best : !fired && allowPark ? firstFront : -1;
      if (pick >= 0) {
        dock.push(cols[pick][heads[pick]++]);
        deployed = true;
      }
    }
    if (!fired && !deployed) return false;
  }
  return false;
}

/**
 * First seeded deal (deterministic per level + attempt) that the greedy player can clear. Prefers
 * deals where a playable pod is always on the front row (no forced parking of dead pods).
 */
export function solvableDeal(model: Model, level: number, attempt = 0): Pod[][] {
  const seed = (i: number) => level * 1009 + attempt * 7919 + i * 31 + 1;
  for (let i = 0; i < 300; i++) {
    const cols = dealPods(model, seed(i));
    if (greedySolvable(model, cols, false)) return cols;
  }
  for (let i = 0; i < 400; i++) {
    const cols = dealPods(model, seed(i));
    if (greedySolvable(model, cols)) return cols;
  }
  return dealPods(model, level);
}
