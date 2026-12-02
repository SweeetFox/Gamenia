/**
 * Headless sanity checks for Coin Bounce (run in Node via tsx; no React imports in this graph).
 */
import {
  MAX_COINS,
  MAX_PAD,
  MAX_WHEEL,
  buyCoin,
  buyPad,
  buyWheel,
  canBuyCoin,
  canBuyPad,
  canBuyWheel,
  canMerge,
  coinCost,
  createGame,
  merge,
  mergeCost,
  mergeableTier,
  padCost,
  padMult,
  parseSave,
  stageThreshold,
  stepGame,
  wheelCost,
  fmtCash,
} from './economy';
import { EXIT_Y, LIVE, MAX_TIER, MAX_UNLOCKS, TIERS, TUBE, W, createWorld, stepWorld, type World } from './physics';

function physicsRun(label: string, tiers: number[], unlocks: number, seconds: number, lines: string[]): boolean {
  const w: World = createWorld(tiers, unlocks, 987654 + unlocks);
  w.incomeMult = 1;
  const steps = Math.round(seconds * 120);
  let bad = 0;
  let maxLive = 0;
  const cycled = new Set<number>();
  const prev = new Map<number, number>();
  /** When each live coin was dispensed; the longest single stay in the chamber must stay bounded. */
  const since = new Map<number, number>();
  let maxStay = 0;
  for (let i = 0; i < steps; i++) {
    stepWorld(w);
    w.hits.length = 0;
    let live = 0;
    for (const c of w.coins) {
      if (c.state === LIVE) {
        live++;
        if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || c.x < -1 || c.x > W + 1 || c.y < -12 || c.y > EXIT_Y + 1) bad++;
        if (prev.get(c.id) !== LIVE) since.set(c.id, w.time);
        maxStay = Math.max(maxStay, w.time - (since.get(c.id) ?? w.time));
      } else if (c.state === TUBE && prev.get(c.id) === LIVE) cycled.add(c.id);
      prev.set(c.id, c.state);
    }
    maxLive = Math.max(maxLive, live);
  }
  const ok = bad === 0 && w.stats.escaped === 0 && w.stats.collected >= tiers.length && cycled.size === tiers.length && w.earned > 0 && maxStay < 40;
  lines.push(
    `${ok ? '✔' : '✘'} physics ${label}: ${seconds}s, ${tiers.length} coins, unlocks ${unlocks} — collected ${w.stats.collected}, every coin recycled ${cycled.size}/${tiers.length}, longest stay ${maxStay.toFixed(1)}s, escaped ${w.stats.escaped}, out-of-bounds ${bad}, max live ${maxLive}, hits ${w.stats.hits}, unstuck ${w.stats.unstuck}, earned $${fmtCash(w.earned)}`,
  );
  return ok;
}

function botRun(lines: string[]): boolean {
  const g = createGame(parseSave(undefined), 4242);
  const STEP = 0.5;
  const LIMIT = 25 * 60;
  let t = 0;
  let t5 = Infinity;
  let lastStageT = 0;
  while (t < LIMIT && g.stage < 7) {
    for (let k = 0; k < STEP / (1 / 60); k++) stepGame(g, 1 / 60);
    t += STEP;
    g.world.hits.length = 0;
    // Buy the cheapest affordable upgrade (repeat while anything is affordable).
    for (let guard = 0; guard < 20; guard++) {
      const options: { cost: number; buy: () => unknown }[] = [];
      if (canBuyPad(g)) options.push({ cost: padCost(g.pad), buy: () => buyPad(g) });
      if (canBuyCoin(g)) options.push({ cost: coinCost(g.bought), buy: () => buyCoin(g) });
      if (canBuyWheel(g)) options.push({ cost: wheelCost(g.wheel), buy: () => buyWheel(g) });
      if (canMerge(g)) options.push({ cost: mergeCost(mergeableTier(g)), buy: () => merge(g) });
      if (!options.length) break;
      options.sort((a, b) => a.cost - b.cost);
      options[0].buy();
    }
    while (g.events.length) {
      const e = g.events.shift()!;
      lines.push(
        `  · stage ${e.stage} at ${(t / 60).toFixed(1)} min (+${((t - lastStageT) / 60).toFixed(1)}) — pad ${g.pad}, wheel ${g.wheel}, coins ${g.world.coins.length} [${TIERS.map((tr, i) => `${tr.name[0]}${g.world.coins.filter((c) => c.tier === i).length}`).join(' ')}], gems ${g.gems}`,
      );
      lastStageT = t;
      if (e.stage === 5) t5 = t;
    }
  }
  const ok = t5 <= 20 * 60 && g.world.stats.escaped === 0;
  lines.push(
    `${ok ? '✔' : '✘'} economy bot (cheapest-first): stage 5 after ${Number.isFinite(t5) ? (t5 / 60).toFixed(1) : '—'} simulated min (target ≤ 20), ended at stage ${g.stage} after ${(t / 60).toFixed(1)} min, lifetime $${fmtCash(g.lifetime)}, escaped ${g.world.stats.escaped}`,
  );
  return ok;
}

function monotonic(name: string, f: (i: number) => number, from: number, to: number, lines: string[]): boolean {
  let prev = -Infinity;
  for (let i = from; i <= to; i++) {
    const v = f(i);
    if (!(v > prev) || !Number.isFinite(v)) {
      lines.push(`✘ ${name} not strictly increasing at ${i} (${prev} → ${v})`);
      return false;
    }
    prev = v;
  }
  lines.push(`✔ ${name} strictly increasing over ${from}..${to} (${fmtCash(f(from))} → ${fmtCash(f(to))})`);
  return true;
}

export function verifyCoinBounce(): { ok: boolean; lines: string[] } {
  const lines: string[] = [];
  let ok = true;
  const mixed = Array.from({ length: MAX_COINS }, (_, i) => Math.min(MAX_TIER, Math.floor(i / 7)));
  ok = physicsRun('full layout', mixed, MAX_UNLOCKS, 120, lines) && ok;
  ok = physicsRun('base layout', Array.from({ length: MAX_COINS }, () => 0), 0, 120, lines) && ok;
  ok = physicsRun('few coins', [0, 0, 0], 3, 60, lines) && ok;
  ok = botRun(lines) && ok;
  ok = monotonic('pad cost', padCost, 0, MAX_PAD, lines) && ok;
  ok = monotonic('pad multiplier', padMult, 0, MAX_PAD, lines) && ok;
  ok = monotonic('coin cost', coinCost, 0, 80, lines) && ok;
  ok = monotonic('wheel cost', wheelCost, 0, MAX_WHEEL, lines) && ok;
  ok = monotonic('merge cost', mergeCost, 0, MAX_TIER - 1, lines) && ok;
  ok = monotonic('stage threshold', stageThreshold, 1, 40, lines) && ok;
  ok = monotonic('tier value', (i) => TIERS[i].value, 0, MAX_TIER, lines) && ok;
  return { ok, lines };
}
