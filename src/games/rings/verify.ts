import { LEVELS } from './levels';
import {
  LINK_DIST,
  N,
  applyTurn,
  dirVec,
  gapOf,
  group,
  initialState,
  isWon,
  kindOf,
  outerOf,
  radiusOf,
  releasable,
  settle,
  slotBetween,
  stateKey,
  turnCheck,
  type Level,
  type State,
} from './logic';

/**
 * Breadth-first search under the exact game rules: one move = turning one grippable ring (with its
 * coupled group) by 1..N-1 steps, followed by the automatic release cascade.
 * Returns the minimal number of moves (or -1) and the number of states explored.
 */
export function solve(
  level: Level,
  maxStates = 3_000_000,
  origin: State = initialState(level),
): { par: number; states: number; path: string[]; moves: [number, number][] } {
  const start = origin;
  if (isWon(start)) return { par: 0, states: 1, path: [], moves: [] };
  const seen = new Map<number, { prev: number; move: [number, number] }>([[stateKey(start), { prev: -1, move: [0, 0] }]]);
  let frontier: State[] = [start];
  let depth = 0;
  const R = level.rings.length;
  // Coupled groups depend only on which rings are gone: cache them per (removed mask, ring).
  const groups = new Map<number, [number, number][] | null>();
  const groupFor = (s: State, r: number) => {
    let mask = 0;
    for (let i = 0; i < R; i++) if (s.removed[i]) mask |= 1 << i;
    const key = mask * R + r;
    let g = groups.get(key);
    if (g === undefined) {
      g = turnCheck(level, s, r) === 'ok' ? [...group(level, s, r).entries()] : null;
      groups.set(key, g);
    }
    return g;
  };
  while (frontier.length && seen.size < maxStates) {
    depth++;
    const next: State[] = [];
    for (const s of frontier) {
      const from = stateKey(s);
      for (let r = 0; r < R; r++) {
        const g = groupFor(s, r);
        if (!g) continue;
        for (let k = 1; k < N; k++) {
          const rot = [...s.rot];
          for (const [gr, f] of g) rot[gr] = (((rot[gr] + k * f) % N) + N) % N;
          const res = settle(level, { rot, removed: s.removed });
          const key = stateKey(res.state);
          if (seen.has(key)) continue;
          seen.set(key, { prev: from, move: [r, k] });
          if (isWon(res.state)) {
            const moves: [number, number][] = [];
            for (let c = key; c !== stateKey(start); c = seen.get(c)!.prev) moves.unshift(seen.get(c)!.move);
            const path = moves.map(([mr, mk]) => `r${mr}${mk <= N / 2 ? '+' + mk : '-' + (N - mk)}`);
            return { par: depth, states: seen.size, path, moves };
          }
          next.push(res.state);
        }
      }
    }
    frontier = next;
  }
  return { par: -1, states: seen.size, path: [], moves: [] };
}

/** Replays a move list through the game's own applyTurn (the exact function the UI calls). */
export function replay(level: Level, moves: [number, number][]): boolean {
  let s = initialState(level);
  for (const [r, k] of moves) {
    const res = applyTurn(level, s, r, k);
    if (!res) return false;
    s = res.state;
  }
  return isWon(s);
}

/** Layout sanity so what the player sees matches the rules. */
export function checkLayout(level: Level): string[] {
  const errs: string[] = [];
  const rings = level.rings;
  const R = rings.length;
  const links = level.links ?? [];
  const linked = (a: number, b: number) => links.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
  const dist = (a: number, b: number) => Math.hypot(rings[a].x - rings[b].x, rings[a].y - rings[b].y);
  const outer = outerOf(level);
  const nestedOuter = new Set(outer.filter((o) => o >= 0));

  rings.forEach((r, i) => {
    if (r.small && outer[i] < 0) errs.push(`small ring ${i} has no big ring around it`);
    if (r.small && r.pins?.length) errs.push(`small ring ${i} has pins`);
    if (nestedOuter.has(i) && r.tab === undefined) errs.push(`ring ${i} holds a small ring but has no tab`);
    if (!nestedOuter.has(i) && r.tab !== undefined) errs.push(`ring ${i} has a tab but no small ring`);
    const w = gapOf(r);
    if (w < 1 || w > 3) errs.push(`ring ${i} gap ${w}`);
    if (!Number.isInteger(r.rot)) errs.push(`ring ${i} rot not integer`);
  });
  if (outer.filter((o) => o >= 0).length !== new Set(outer.filter((o) => o >= 0)).size) errs.push('two small rings in one big ring');

  for (let a = 0; a < R; a++) {
    for (let b = a + 1; b < R; b++) {
      const d = dist(a, b);
      const sameCentre = d < 1e-6;
      if (sameCentre) {
        if (!!rings[a].small === !!rings[b].small) errs.push(`rings ${a},${b} share a centre`);
        continue;
      }
      if (rings[a].small || rings[b].small) {
        // A small ring may not touch any other ring than its own big ring.
        const rr = radiusOf(rings[a]) + radiusOf(rings[b]) + 0.3;
        if (d < rr) errs.push(`small ring overlap ${a},${b}`);
        continue;
      }
      if (linked(a, b)) {
        if (Math.abs(d - LINK_DIST) > 1e-6) errs.push(`link ${a}-${b} is not √2 apart`);
        const t = slotBetween(rings[a], rings[b]);
        const v = dirVec(t);
        if (Math.abs(rings[a].x + v.x * d - rings[b].x) > 1e-6 || Math.abs(rings[a].y + v.y * d - rings[b].y) > 1e-6)
          errs.push(`link ${a}-${b} not on a 45° direction`);
        if (nestedOuter.has(a) || nestedOuter.has(b)) errs.push(`link ${a}-${b} touches a nest`);
      } else if (d < 2.3) errs.push(`rings ${a},${b} overlap/touch but are not linked`);
    }
  }
  // No point where three wires meet: every crossing must be clear of other rings.
  for (const [a, b] of links) {
    const t = slotBetween(rings[a], rings[b]);
    for (const s of [t - 1, t + 1]) {
      const v = dirVec(s);
      const px = rings[a].x + v.x;
      const py = rings[a].y + v.y;
      for (let c = 0; c < R; c++) {
        if (c === a || c === b) continue;
        const dd = Math.abs(Math.hypot(px - rings[c].x, py - rings[c].y) - radiusOf(rings[c]));
        if (dd < 0.35) errs.push(`crossing ${a}-${b} touches ring ${c}`);
      }
    }
  }
  // Pins must sit only on their own ring's wire and away from crossings.
  rings.forEach((r, i) => {
    for (const p of r.pins ?? []) {
      const v = dirVec(p);
      const px = r.x + v.x;
      const py = r.y + v.y;
      for (let c = 0; c < R; c++) {
        if (c === i) continue;
        const dc = Math.hypot(px - rings[c].x, py - rings[c].y);
        if (Math.abs(dc - radiusOf(rings[c])) < 0.3 || dc < radiusOf(rings[c])) errs.push(`ring ${i} pin ${p} touches/inside ring ${c}`);
      }
    }
  });
  // Couplings: consistent signs, no self-coupling.
  const s0 = initialState(level);
  for (const [a, b] of level.couples ?? []) if (a === b || a >= R || b >= R) errs.push(`bad coupling ${a}-${b}`);
  for (let i = 0; i < R; i++) {
    const g = group(level, s0, i);
    for (const [a, b, k] of level.couples ?? []) {
      if (g.has(a) && g.has(b) && g.get(b) !== g.get(a)! * k) errs.push(`coupling ${a}-${b} contradicts a loop`);
    }
  }
  rings.forEach((r, i) => {
    if (kindOf(r) === 'driven' && !(level.couples ?? []).some(([a, b]) => a === i || b === i)) errs.push(`driven ring ${i} has no coupling`);
  });
  if (releasable(level, s0).length) errs.push('a ring is releasable at the start');
  return errs;
}

/** Solves every level; ok only if all are solvable, layouts are clean and par ≥ optimum (stored par = optimum). */
export function verifyLinkRings(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = LEVELS.length >= 20;
  if (!ok) lines.push(`✘ expected at least 20 levels, found ${LEVELS.length}`);
  let total = 0;
  LEVELS.forEach((lv, i) => {
    const t0 = Date.now();
    const errs = checkLayout(lv);
    const { par, states, moves } = solve(lv);
    const ms = Date.now() - t0;
    total += ms;
    if (par < 1) errs.push('unsolvable');
    else if (!replay(lv, moves)) errs.push('solution does not replay through applyTurn');
    if (par >= 1 && lv.par !== par) errs.push(`stored par ${lv.par} ≠ optimum ${par}`);
    const good = par >= 1 && lv.par >= par && errs.length === 0;
    if (!good) ok = false;
    lines.push(
      `${good ? '✔' : '✘'} ${String(i + 1).padStart(2)} ${lv.name.padEnd(18)} rings=${lv.rings.length} opt=${par} par=${lv.par} states=${states} ${ms}ms${errs.length ? ' — ' + errs.join('; ') : ''}`,
    );
  });
  lines.push(`${LEVELS.length} levels, total ${total}ms`);
  return { ok, lines };
}
