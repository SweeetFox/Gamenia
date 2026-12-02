import { dealPods, DOCK_SIZE, key, type Model, type Pod, type Voxel } from './models';

/**
 * A cube is hittable once it's on the surface — any of its six neighbours is empty. The player can
 * orbit the model freely, so every surface cube can be brought into view; the game itself only
 * fires at cubes that are actually visible from the current camera (see geometry.visibleCells).
 */
export function isExposed(v: Voxel, set: Map<string, Voxel>) {
  return (
    !set.has(`${v.x - 1},${v.y},${v.z}`) ||
    !set.has(`${v.x + 1},${v.y},${v.z}`) ||
    !set.has(`${v.x},${v.y - 1},${v.z}`) ||
    !set.has(`${v.x},${v.y + 1},${v.z}`) ||
    !set.has(`${v.x},${v.y},${v.z - 1}`) ||
    !set.has(`${v.x},${v.y},${v.z + 1}`)
  );
}

export function exposedOfColor(set: Map<string, Voxel>, color: string) {
  const out: Voxel[] = [];
  for (const v of set.values()) if (v.c === color && isExposed(v, set)) out.push(v);
  return out;
}

/**
 * Jam rule: the dock is full and none of the docked colours can be hit from any angle (no
 * remaining cube of that colour is on the surface). With every colour present on the surface this
 * never triggers — rotate the model to bring the right colour into view instead.
 */
export function isJammed(dock: (Pod | null)[], set: Map<string, Voxel>) {
  return dock.every((p) => p !== null) && dock.every((p) => exposedOfColor(set, p!.color).length === 0);
}

/**
 * Greedy play-through with the real rules (assuming the player rotates to whatever is exposed):
 * only front-row pods can be deployed, the dock holds 5, each docked pod fires one shot per tick.
 * The bot only parks a not-yet-useful pod when nothing else can happen.
 */
export function greedySolvable(model: Model, columns: Pod[][], allowPark = true): boolean {
  const set = new Map(model.voxels.map((v) => [key(v), v] as const));
  const cols = columns.map((l) => l.map((c) => ({ ...c })));
  let dock: Pod[] = [];
  for (let guard = 0; guard < 20000; guard++) {
    let fired = false;
    for (const c of dock) {
      const t = exposedOfColor(set, c.color)[0];
      if (t) {
        set.delete(key(t));
        c.ammo--;
        fired = true;
      }
    }
    dock = dock.filter((c) => c.ammo > 0);
    if (set.size === 0) return true;
    let deployed = false;
    if (dock.length < DOCK_SIZE) {
      const fronts = cols.map((l, i) => ({ c: l[0], i })).filter((f) => f.c);
      const useful = fronts
        .map((f) => ({ ...f, n: exposedOfColor(set, f.c.color).length }))
        .filter((f) => f.n > 0)
        .sort((a, b) => b.n - a.n);
      const pick = useful[0] ?? (!fired && allowPark ? fronts[0] : undefined);
      if (pick) {
        dock.push(cols[pick.i].shift()!);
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
