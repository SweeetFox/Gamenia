import { DEAL_LIMITS, generateDeal, MIN_DECISIONS, type Deal } from './deal';
import { applyMove, canDraw, canMove, canRecycle, decodeMove, encodeMove, evalExpr, initialState, isWon, legalMoves, solve, type Level, type Move, type Place, type State } from './logic';

/** Fixed, deterministic list of seeds the verifier deals. */
export const VERIFY_SEEDS: number[] = Array.from({ length: 200 }, (_, i) => (Math.imul(i + 1, 2654435761) + 12345) >>> 0);

const GEN_MAX_MS = 400; // per deal, in Node
const GEN_MEAN_MS = 40;

function inRange(v: number, r: readonly [number, number]) {
  return v >= r[0] && v <= r[1];
}

/** Structural checks for one deal; returns a list of problems (empty = fine). */
function checkDeal(d: Deal): string[] {
  const lv = d.level;
  const bad: string[] = [];
  lv.cards.forEach((c, id) => {
    const v = evalExpr(c.text);
    if (v === null || !Number.isInteger(v) || v !== c.value) bad.push(`card ${id} "${c.text}" = ${v}, expected ${c.value}`);
    if (c.value < 1) bad.push(`card ${id} value ${c.value} < 1`);
  });
  if (new Set(lv.targets).size !== lv.targets.length) bad.push('duplicate targets');
  if (!inRange(lv.targets.length, DEAL_LIMITS.foundations)) bad.push(`${lv.targets.length} foundations`);
  if (!inRange(lv.columns.length, DEAL_LIMITS.columns)) bad.push(`${lv.columns.length} columns`);
  if (!inRange(lv.stock.length, DEAL_LIMITS.stock)) bad.push(`stock ${lv.stock.length}`);
  if (!inRange(lv.cards.length, DEAL_LIMITS.cards)) bad.push(`${lv.cards.length} cards`);
  lv.targets.forEach((t, i) => {
    if (!inRange(t, DEAL_LIMITS.target)) bad.push(`target ${t} out of range`);
    if (!inRange(lv.quotas[i], DEAL_LIMITS.quota)) bad.push(`quota ${lv.quotas[i]} out of range`);
    // Exactly `quota` cards of each target value: always achievable, and what the solver's
    // forced-home-move reduction relies on.
    const n = lv.cards.filter((c) => c.value === t).length;
    if (n !== lv.quotas[i]) bad.push(`target ${t}: ${n} cards for quota ${lv.quotas[i]}`);
  });
  const all = [...lv.columns.flat(), ...lv.stock];
  if (all.length !== lv.cards.length || new Set(all).size !== lv.cards.length) bad.push('deal does not use every card exactly once');
  if (lv.columns.some((c) => c.length < 2)) bad.push('a column has no face-down card');
  const distract = lv.cards.filter((c) => !lv.targets.includes(c.value)).length;
  if (distract < 8) bad.push(`only ${distract} distractors`);
  if (d.decisions < MIN_DECISIONS) bad.push(`only ${d.decisions} real decisions`);
  return bad;
}

/** Plays `path` through the plain rules, checking each move's legality first. */
function replay(lv: Level, path: Move[]): boolean {
  let s = initialState(lv);
  for (const m of path) {
    const legal = m.k === 'draw' ? canDraw(s) : m.k === 'recycle' ? canRecycle(s) : canMove(lv, s, m.from, m.n, m.to);
    if (!legal) return false;
    s = applyMove(lv, s, m);
  }
  return isWon(lv, s);
}

/** legalMoves(prune=false) must match a brute-force enumeration with canMove(). */
function movesAgree(lv: Level, s: State): boolean {
  const places: Place[] = [{ t: 'waste' }, { t: 'reserve' }, ...s.cols.map((_, i) => ({ t: 'col', i }) as Place), ...lv.targets.map((_, i) => ({ t: 'found', i }) as Place)];
  const brute = new Set<string>();
  for (const from of places)
    for (let n = 1; n <= 12; n++) for (const to of places) if (canMove(lv, s, from, n, to)) brute.add(JSON.stringify({ from, n, to }));
  const fast = new Set(legalMoves(lv, s, false).flatMap((m) => (m.k === 'move' ? [JSON.stringify({ from: m.from, n: m.n, to: m.to })] : [])));
  return brute.size === fast.size && [...brute].every((k) => fast.has(k));
}

const stats = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const mean = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
  return { mean, p50: s[Math.floor(s.length / 2)] ?? 0, p90: s[Math.floor(s.length * 0.9)] ?? 0, max: s[s.length - 1] ?? 0 };
};
const fmt = (a: number[], d = 1) => {
  const t = stats(a);
  return `mean ${t.mean.toFixed(d)} · p50 ${t.p50.toFixed(d)} · p90 ${t.p90.toFixed(d)} · max ${t.max.toFixed(d)}`;
};

/** Deals 200 fixed seeds and proves every deal winnable under the exact game rules. */
export function verifyMathSolitaire(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const t0 = Date.now();
  const genMs: number[] = [];
  const sol: number[] = [];
  const dec: number[] = [];
  const cards: number[] = [];
  const stock: number[] = [];
  const tries: number[] = [];
  const tiers: Record<string, number> = {};
  let failed = 0;

  VERIFY_SEEDS.forEach((seed, idx) => {
    const g0 = performance.now();
    const d = generateDeal(seed);
    const ms = performance.now() - g0;
    genMs.push(ms);
    const problems = checkDeal(d);
    // Independent proof with a large budget (the generator only used a small one).
    const r = solve(d.level, initialState(d.level), 400_000);
    if (r.status !== 'win') problems.push(`solver: ${r.status} after ${r.states} states`);
    else if (!replay(d.level, r.path)) problems.push('solution replay failed');
    if (ms > GEN_MAX_MS) problems.push(`generation took ${ms.toFixed(0)}ms`);
    if (idx < 20) {
      const again = generateDeal(seed);
      if (JSON.stringify(again.level) !== JSON.stringify(d.level)) problems.push('not deterministic');
    }
    if (idx < 25 && r.status === 'win') {
      // Cross-check the fast move generator against the plain rules along the winning line.
      let s = initialState(d.level);
      for (const m of r.path) {
        if (!movesAgree(d.level, s)) {
          problems.push('legalMoves disagrees with canMove');
          break;
        }
        // Saved-game move codes must round-trip exactly.
        if (JSON.stringify(decodeMove(encodeMove(m))) !== JSON.stringify(m)) {
          problems.push(`move code round-trip failed for ${encodeMove(m)}`);
          break;
        }
        s = applyMove(d.level, s, m);
      }
    }
    tiers[d.tier] = (tiers[d.tier] ?? 0) + 1;
    sol.push(r.path.length);
    dec.push(d.decisions);
    cards.push(d.level.cards.length);
    stock.push(d.level.stock.length);
    tries.push(d.tries);
    if (problems.length) {
      ok = false;
      failed++;
      lines.push(`✘ seed ${seed} (${d.tier}): ${problems.join('; ')}`);
    } else if (idx < 6) {
      const lv = d.level;
      lines.push(
        `✔ seed ${seed} ${lv.name} ${d.tier}: targets ${lv.targets.join('/')} quotas ${lv.quotas.join('/')} cols ${lv.columns.length} cards ${lv.cards.length} ` +
          `stock ${lv.stock.length} recycles ${lv.recycles} → win in ${r.path.length} (${d.decisions} decisions, gen ${ms.toFixed(1)}ms)`,
      );
    }
  });

  const mean = stats(genMs).mean;
  if (mean > GEN_MEAN_MS) {
    ok = false;
    lines.push(`✘ mean generation ${mean.toFixed(1)}ms > ${GEN_MEAN_MS}ms`);
  }
  lines.push(`  tiers: ${Object.entries(tiers).map(([k, v]) => `${k} ${v}`).join(', ')}`);
  lines.push(`  generation ms: ${fmt(genMs)}`);
  lines.push(`  candidates tried: ${fmt(tries)}`);
  lines.push(`  solution length: ${fmt(sol)}`);
  lines.push(`  real decisions: ${fmt(dec)}`);
  lines.push(`  cards: ${fmt(cards)} · stock: ${fmt(stock)}`);
  lines.push(`${ok ? '✔' : '✘'} ${VERIFY_SEEDS.length - failed}/${VERIFY_SEEDS.length} deals proven winnable in ${Date.now() - t0}ms`);
  return { ok, lines };
}
