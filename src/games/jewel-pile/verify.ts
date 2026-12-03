/**
 * Jewel Mosaic (`jmosaic`) verifier — pure, runs under Node via tsx.
 * Level integrity (square 32–40 grid, row lengths, palette indices / hex / keys / symbols, gemCounts, no unused
 * colours, required artworks, unique ids, rules present) plus the rearrangement start state (completely
 * filled, every gem misplaced, same multiset) and a winnability proof: the reference strategy is replayed
 * through the real move function under the level's exact batch / slot / stack rules. Also checks pick,
 * deploy, magnet, stuck detection and the v2 save round-trip.
 */
import { LEVELS } from './levels';
import {
  applyMove,
  BOOSTERS,
  canDeploy,
  cloneState,
  decodeState,
  encodeState,
  freeSlot,
  isStuck,
  isWon,
  parseLevel,
  RULES,
  solve,
  startState,
  top,
  type Board,
  type Move,
  type Rules,
  type State,
} from './logic';

const RETRIES = 8;

function startChecks(b: Board, s: State): string | null {
  const count = b.palette.map(() => 0);
  for (const i of b.cells) {
    const c = s.cur[i];
    if (c < 0) return 'start has an empty socket';
    if (c === b.color[i]) return `gem at cell ${i} starts in its own colour`;
    count[c]++;
  }
  for (let i = 0; i < b.n; i++) if (b.color[i] < 0 && s.cur[i] >= 0) return 'gem on background';
  if (count.some((v, c) => v !== b.byColor[c].length)) return 'start gem multiset ≠ target multiset';
  if (s.inv.some((st) => st.length)) return 'inventory not empty at start';
  return null;
}

function ruleChecks(b: Board, s0: State, r: Rules): string | null {
  // Pick: flood batch is connected, same colour, all misplaced, ≤ batch, lands on the first slot with room.
  const start = b.cells[0];
  const res = applyMove(b, s0, { t: 'pick', cell: start }, r);
  if (!res.ok) return `first pick rejected (${res.reason})`;
  const c = s0.cur[start];
  if (res.cells.length < 1 || res.cells.length > r.batch) return 'pick size out of range';
  if (res.cells.some((i) => s0.cur[i] !== c || b.color[i] === c)) return 'pick took a wrong gem';
  if (res.cells.some((i) => res.state.cur[i] !== -1)) return 'picked sockets not emptied';
  if (top(res.state, 0)?.c !== c || top(res.state, 0)?.n !== res.cells.length) return 'batch not on the first slot';
  const big = applyMove(b, s0, { t: 'pick', cell: start, big: true }, r);
  if (!big.ok || big.cells.length < res.cells.length) return 'roller pick smaller than a normal pick';
  // Locked gems can't be picked; stack cap is respected.
  let s = res.state;
  let fills = 0;
  for (const i of b.cells) {
    if (fills >= r.slots * r.cap) break;
    if (s.cur[i] < 0 || s.cur[i] === b.color[i]) continue;
    const p = applyMove(b, s, { t: 'pick', cell: i }, r);
    if (!p.ok) break;
    s = p.state;
    fills++;
  }
  if (s.inv.some((st) => st.length > r.cap)) return 'stack over cap';
  if (freeSlot(s, r.cap) < 0) {
    const anyMis = b.cells.find((i) => s.cur[i] >= 0 && s.cur[i] !== b.color[i]);
    if (anyMis !== undefined && applyMove(b, s, { t: 'pick', cell: anyMis }, r).ok) return 'pick allowed with a full inventory';
  }
  // Deploy: only into empty sockets of the batch colour; remainder stays on top.
  for (let k = 0; k < s.inv.length; k++) {
    const bt = top(s, k);
    if (!bt) continue;
    const d = applyMove(b, s, { t: 'deploy', slot: k, anchor: -1 }, r);
    if (!d.ok) continue;
    if (d.cells.some((i) => s.cur[i] !== -1 || b.color[i] !== bt.c || d.state.cur[i] !== bt.c)) return 'deploy into a wrong socket';
    const after = top(d.state, k);
    const left = bt.n - d.cells.length;
    if (left > 0 ? after?.c !== bt.c || after?.n !== left : d.state.inv[k].length !== s.inv[k].length - 1) return 'deploy remainder wrong';
    break;
  }
  // Magnet pulls a colour from any depth.
  const colours = new Set(s.inv.flatMap((st) => st.map((bt) => bt.c)));
  for (const mc of colours) {
    const m = applyMove(b, s, { t: 'magnet', c: mc, anchor: -1 }, r);
    if (!m.ok) continue;
    if (m.cells.some((i) => b.color[i] !== mc)) return 'magnet placed a wrong gem';
    const before = s.inv.flat().filter((bt) => bt.c === mc).reduce((a, bt) => a + bt.n, 0);
    const afterN = m.state.inv.flat().filter((bt) => bt.c === mc).reduce((a, bt) => a + bt.n, 0);
    if (before - afterN !== m.cells.length) return 'magnet gem count mismatch';
    break;
  }
  // Save round-trip.
  const back = decodeState(b, encodeState(b, s), r);
  if (!back || back.cur.some((v, i) => v !== s.cur[i]) || JSON.stringify(back.inv) !== JSON.stringify(s.inv)) return 'save round-trip failed';
  if (decodeState(b, { g: 'x', i: [] }, r) !== null) return 'decodeState accepted garbage';
  // Stuck detection: the start is not stuck; on the packed state above it matches its definition exactly.
  if (isStuck(b, s0, r)) return 'start reported stuck';
  const deployable = s.inv.some((_, k) => canDeploy(b, s, k));
  const misplaced = b.cells.some((i) => s.cur[i] >= 0 && s.cur[i] !== b.color[i]);
  const expect = !deployable && (freeSlot(s, r.cap) < 0 || !misplaced);
  if (isStuck(b, s, r) !== expect) return 'isStuck disagrees with its definition';
  // A hand-made dead end: full inventory whose top batches have no empty socket anywhere.
  const dead = cloneState(s0);
  dead.inv = dead.inv.map(() => Array.from({ length: r.cap }, () => ({ c: 0, n: 1 })));
  if (!isStuck(b, dead, r)) return 'isStuck missed a full, unplayable inventory';
  return null;
}

export function verifyJewelMosaic(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const ids = new Set<string>();
  const t00 = Date.now();
  LEVELS.forEach((def, li) => {
    const tag = `jmosaic ${String(li + 1).padStart(2)} ${def.name}`;
    const fail = (m: string) => {
      ok = false;
      lines.push(`✘ ${tag}: ${m}`);
    };
    if (!def.id || ids.has(def.id)) return fail(`duplicate / missing id '${def.id}'`);
    ids.add(def.id);
    if (!Number.isInteger(def.size) || def.size < 32 || def.size > 40) return fail(`size ${def.size} outside 32–40`);
    if (def.grid.length !== def.size) return fail(`grid has ${def.grid.length} rows`);
    const badRow = def.grid.findIndex((row) => row.length !== def.size);
    if (badRow >= 0) return fail(`row ${badRow} has length ${def.grid[badRow].length}`);
    if (!def.palette.length) return fail('empty palette');
    const keys = new Set<string>();
    const syms = new Set<string>();
    const hexes = new Set<string>();
    for (const p of def.palette) {
      if (!/^#[0-9A-Fa-f]{6}$/.test(p.hex)) return fail(`bad hex ${p.hex}`);
      if (!p.key || !p.name || !p.symbol) return fail('palette entry missing key/name/symbol');
      if (keys.has(p.key) || syms.has(p.symbol) || hexes.has(p.hex.toUpperCase())) return fail(`duplicate palette key/symbol/hex (${p.key})`);
      keys.add(p.key);
      syms.add(p.symbol);
      hexes.add(p.hex.toUpperCase());
    }
    let b: Board;
    try {
      b = parseLevel(def);
    } catch (e) {
      return fail((e as Error).message);
    }
    if (def.gemCounts.length !== def.palette.length) return fail('gemCounts length ≠ palette length');
    for (let c = 0; c < def.palette.length; c++) {
      if (def.gemCounts[c] !== b.byColor[c].length) return fail(`gemCounts[${c}] = ${def.gemCounts[c]}, grid has ${b.byColor[c].length}`);
      if (b.byColor[c].length === 0) return fail(`palette entry ${def.palette[c].key} is unused`);
    }
    const r = RULES[def.id];
    if (!r) return fail('no RULES entry');
    if (r.batch < 1 || r.slots < 1 || r.cap < 1) return fail('bad rules');

    const t0 = Date.now();
    const s0 = startState(b, r.slots);
    const se = startChecks(b, s0);
    if (se) return fail(se);
    const re = ruleChecks(b, s0, r);
    if (re) return fail(re);

    // Winnability: reference strategy (deterministic, then seeded retries), replayed through applyMove.
    let path: Move[] | null = null;
    let attempt = 0;
    for (; attempt <= RETRIES && !path; attempt++) path = solve(b, s0, r, attempt ? 30 : 0, attempt);
    if (!path) return fail(`strategy got stuck in ${RETRIES + 1} attempts`);
    let s = s0;
    let picks = 0;
    for (const m of path) {
      const res = applyMove(b, s, m, r);
      if (!res.ok) return fail(`replay rejected a ${m.t} (${res.reason})`);
      if (m.t === 'pick') picks++;
      s = res.state;
      if (isStuck(b, s, r)) return fail('replay passed through a stuck state');
    }
    if (!isWon(b, s)) return fail('replay did not finish the picture');
    if (r.par < path.length) return fail(`par ${r.par} < strategy ${path.length}`);
    lines.push(
      `✔ ${tag}: ${def.size}×${def.size}, ${def.palette.length} colours, ${b.cells.length} gems, all misplaced; batch ${r.batch}, ${r.slots} slots × ${r.cap}; ` +
        `strategy ${path.length} moves (${picks} picks)${attempt > 1 ? ` [retry ${attempt - 1}]` : ''}, par ${r.par} [${Date.now() - t0}ms]`,
    );
  });
  for (const word of ['Strawberry', 'Cat', 'Flower']) {
    if (!LEVELS.some((l) => l.name.includes(word))) {
      ok = false;
      lines.push(`✘ jmosaic: no level named with '${word}'`);
    }
  }
  if (LEVELS.length < 3) {
    ok = false;
    lines.push(`✘ jmosaic: only ${LEVELS.length} levels`);
  }
  if (BOOSTERS.wand < 1 || BOOSTERS.roller < 1 || BOOSTERS.magnet < 1) {
    ok = false;
    lines.push('✘ jmosaic: booster charges must be ≥ 1');
  }
  lines.push(`  jmosaic total ${Date.now() - t00}ms`);
  return { ok, lines };
}
