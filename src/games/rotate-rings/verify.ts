import { LEVELS } from './levels';
import { applyRotation, initialState, isWon, movableRings, stateKey, type Level } from './logic';

/** Breadth-first search over ±1 ring steps. Returns the minimal move count, or -1 if unsolvable. */
export function solve(level: Level, maxStates = 2_000_000): { par: number; states: number } {
  const start = initialState(level);
  if (isWon(level, start)) return { par: 0, states: 1 };
  const rings = movableRings(level);
  const seen = new Set<number>([stateKey(level, start)]);
  let frontier = [start];
  let depth = 0;
  while (frontier.length && seen.size < maxStates) {
    depth++;
    const next = [];
    for (const s of frontier) {
      for (const r of rings) {
        for (const d of [1, -1] as const) {
          const res = applyRotation(level, s, r, d);
          if (!res.ok) continue;
          if (isWon(level, res.state)) return { par: depth, states: seen.size };
          const k = stateKey(level, res.state);
          if (seen.has(k)) continue;
          seen.add(k);
          next.push(res.state);
        }
      }
    }
    frontier = next;
  }
  return { par: -1, states: seen.size };
}

/** Solves every level; ok only if all are solvable, par ≥ 1 and matches the stored par. */
export function verifyRings(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = LEVELS.length === 20;
  if (!ok) lines.push(`expected 20 levels, found ${LEVELS.length}`);
  LEVELS.forEach((lv, i) => {
    const t0 = Date.now();
    const { par, states } = solve(lv);
    const good = par >= 1 && par === lv.par;
    if (!good) ok = false;
    lines.push(
      `${good ? 'OK ' : 'BAD'} ${String(i + 1).padStart(2)} ${lv.name.padEnd(18)} rings=${lv.rings.length} slots=${lv.slots} balls=${lv.balls.length} par=${par} (stored ${lv.par}) states=${states} ${Date.now() - t0}ms`,
    );
  });
  return { ok, lines };
}

export const PAR = LEVELS.map((l) => l.par);
