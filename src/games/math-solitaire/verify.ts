import { generateDeal, MIN_DECISIONS, MODE_PARAMS, MODES, type Deal, type Mode } from './deal';
import { applyMove, canMove, decodeMove, encodeMove, evalExpr, initialState, isLegal, isWon, legalMoves, solve, type Level, type Move, type Place, type State } from './logic';

/** Fixed, deterministic seeds dealt in every mode. */
export const VERIFY_SEEDS: number[] = Array.from({ length: 100 }, (_, i) => (Math.imul(i + 1, 2654435761) + 12345) >>> 0);

const GEN_MAX_MS = 300; // per deal, in Node
const GEN_MEAN_MS = 30;

const inRange = (v: number, r: readonly [number, number]) => v >= r[0] && v <= r[1];

/** Structural checks for one deal; returns a list of problems (empty = fine). */
function checkDeal(d: Deal, mode: Mode): string[] {
  const p = MODE_PARAMS[mode];
  const lv = d.level;
  const bad: string[] = [];
  lv.cards.forEach((c, id) => {
    const v = evalExpr(c.text);
    if (v === null || !Number.isInteger(v) || v !== c.value) bad.push(`card ${id} "${c.text}" = ${v}, expected ${c.value}`);
  });
  if (lv.targets.length !== p.foundations) bad.push(`${lv.targets.length} foundations, want ${p.foundations}`);
  if (new Set(lv.targets).size !== lv.targets.length) bad.push('duplicate targets');
  lv.quotas.forEach((q) => {
    if (!inRange(q, p.quota)) bad.push(`quota ${q} outside ${p.quota.join('–')}`);
  });
  const total = lv.quotas.reduce((a, b) => a + b, 0);
  if (!inRange(total, p.total)) bad.push(`total ${total} outside ${p.total.join('–')}`);
  // 100 % usage: every card is a target card, each target has exactly `quota` cards, all are dealt.
  if (lv.cards.length !== total) bad.push(`${lv.cards.length} cards ≠ quota sum ${total}`);
  lv.cards.forEach((c, id) => {
    if (!lv.targets.includes(c.value)) bad.push(`card ${id} value ${c.value} matches no target`);
  });
  lv.targets.forEach((t, i) => {
    const n = lv.cards.filter((c) => c.value === t).length;
    if (n !== lv.quotas[i]) bad.push(`target ${t}: ${n} cards for quota ${lv.quotas[i]}`);
  });
  const dealt = [...lv.columns.flat(), ...lv.stock];
  if (dealt.length !== total || new Set(dealt).size !== total || dealt.some((id) => id < 0 || id >= total)) bad.push('tableau + deck ≠ every card exactly once');
  if (lv.columns.length !== p.columns) bad.push(`${lv.columns.length} columns`);
  if (lv.columns.some((c) => c.length < 2)) bad.push('a column has no face-down card');
  if (!inRange(lv.stock.length, p.deck)) bad.push(`deck ${lv.stock.length} outside ${p.deck.join('–')}`);
  if ((lv.maxStack ?? 99) > p.maxStack + 2) bad.push(`stack cap ${lv.maxStack}`);
  if (d.decisions < MIN_DECISIONS[mode]) bad.push(`only ${d.decisions} real decisions`);
  return bad;
}

/** Plays `path` through the plain rules, checking each move's legality first. */
function replay(lv: Level, path: Move[]): boolean {
  let s = initialState(lv);
  for (const m of path) {
    if (!isLegal(lv, s, m)) return false;
    s = applyMove(lv, s, m);
  }
  return isWon(lv, s);
}

/** legalMoves(prune=false) must match a brute-force enumeration with canMove(). */
function movesAgree(lv: Level, s: State): boolean {
  const places: Place[] = [{ t: 'waste' }, { t: 'reserve' }, ...s.cols.map((_, i) => ({ t: 'col', i }) as Place), ...lv.targets.map((_, i) => ({ t: 'found', i }) as Place)];
  const brute = new Set<string>();
  for (const from of places)
    for (let n = 1; n <= 10; n++) for (const to of places) if (canMove(lv, s, from, n, to)) brute.add(JSON.stringify({ from, n, to }));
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

/** Deals 100 fixed seeds per mode and proves every deal winnable under the exact game rules. */
export function verifyMathSolitaire(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const t0 = Date.now();
  for (const mode of MODES) {
    const genMs: number[] = [];
    const sol: number[] = [];
    const dec: number[] = [];
    const cards: number[] = [];
    const deck: number[] = [];
    let failed = 0;
    let relaxed = 0;
    VERIFY_SEEDS.forEach((seed, idx) => {
      const g0 = performance.now();
      const d = generateDeal(seed, mode);
      const ms = performance.now() - g0;
      genMs.push(ms);
      const problems = checkDeal(d, mode);
      const r = solve(d.level, initialState(d.level), 400_000);
      if (r.status !== 'win') problems.push(`solver: ${r.status} after ${r.states} states`);
      else if (!replay(d.level, r.path)) problems.push('solution replay failed');
      if (ms > GEN_MAX_MS) problems.push(`generation took ${ms.toFixed(0)}ms`);
      if (idx < 15 && JSON.stringify(generateDeal(seed, mode).level) !== JSON.stringify(d.level)) problems.push('not deterministic');
      if (idx < 10 && r.status === 'win') {
        let s = initialState(d.level);
        for (const m of r.path) {
          if (!movesAgree(d.level, s)) {
            problems.push('legalMoves disagrees with canMove');
            break;
          }
          if (JSON.stringify(decodeMove(encodeMove(m))) !== JSON.stringify(m)) {
            problems.push(`move code round-trip failed for ${encodeMove(m)}`);
            break;
          }
          s = applyMove(d.level, s, m);
        }
      }
      if ((d.level.maxStack ?? 0) > MODE_PARAMS[mode].maxStack) relaxed++;
      sol.push(r.path.length);
      dec.push(d.decisions);
      cards.push(d.level.cards.length);
      deck.push(d.level.stock.length);
      if (problems.length) {
        ok = false;
        failed++;
        lines.push(`✘ ${mode} seed ${seed}: ${problems.join('; ')}`);
      } else if (idx < 2) {
        const lv = d.level;
        lines.push(
          `✔ ${mode} ${lv.name}: targets ${lv.targets.join('/')} quotas ${lv.quotas.join('/')} cols ${lv.columns.length} deck ${lv.stock.length} ` +
            `recycles ${lv.recycles} stack≤${lv.maxStack} → win in ${r.path.length} (${d.decisions} decisions, gen ${ms.toFixed(1)}ms)`,
        );
      }
    });
    const mean = stats(genMs).mean;
    if (mean > GEN_MEAN_MS) {
      ok = false;
      lines.push(`✘ ${mode}: mean generation ${mean.toFixed(1)}ms > ${GEN_MEAN_MS}ms`);
    }
    lines.push(`${failed ? '✘' : '✔'} ${mode.toUpperCase()}: ${VERIFY_SEEDS.length - failed}/${VERIFY_SEEDS.length} deals proven winnable (${relaxed} with loosened stack cap)`);
    lines.push(`    generation ms: ${fmt(genMs)}`);
    lines.push(`    solution length: ${fmt(sol, 0)} · real decisions: ${fmt(dec, 0)}`);
    lines.push(`    cards: ${fmt(cards, 0)} · deck: ${fmt(deck, 0)}`);
  }
  lines.push(`${ok ? '✔' : '✘'} Math Solitaire: ${MODES.length}×${VERIFY_SEEDS.length} deals checked in ${Date.now() - t0}ms`);
  return { ok, lines };
}
