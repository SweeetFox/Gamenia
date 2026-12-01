import { dealPods, DOCK_SIZE, key, type Model, type Pod, type Voxel } from './models';

/**
 * A cube can be hit once it touches empty space within its own depth layer (left, right, above or
 * below), so every model peels from its silhouette inward, one colour band at a time.
 */
export function isReachable(v: Voxel, set: Map<string, Voxel>) {
  return (
    !set.has(`${v.x - 1},${v.y},${v.z}`) ||
    !set.has(`${v.x + 1},${v.y},${v.z}`) ||
    !set.has(`${v.x},${v.y},${v.z - 1}`) ||
    !set.has(`${v.x},${v.y},${v.z + 1}`)
  );
}

export function reachableOfColor(set: Map<string, Voxel>, color: string, exclude?: Set<string>) {
  const out: Voxel[] = [];
  for (const [k, v] of set) if (v.c === color && !exclude?.has(k) && isReachable(v, set)) out.push(v);
  return out;
}

/**
 * Greedy play-through with the real rules: only front-row pods can be deployed, the dock holds 5,
 * each docked pod fires one shot per tick. The bot only parks a not-yet-useful pod when nothing
 * else can happen.
 */
export function greedySolvable(model: Model, columns: Pod[][], allowPark = true): boolean {
  const set = new Map(model.voxels.map((v) => [key(v), v] as const));
  const cols = columns.map((l) => l.map((c) => ({ ...c })));
  let dock: Pod[] = [];
  for (let guard = 0; guard < 20000; guard++) {
    let fired = false;
    for (const c of dock) {
      const t = reachableOfColor(set, c.color)[0];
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
        .map((f) => ({ ...f, n: reachableOfColor(set, f.c.color).length }))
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
 * "fair" deals where a playable pod is always on the front row (no forced parking of dead pods);
 * falls back to deals that need some parking.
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
