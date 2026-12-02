/**
 * Coin Bounce — pure economy + game controller (costs, values, stage thresholds, upgrade actions).
 * No React / RN imports: the same code drives the UI and the headless verify bot.
 */
import {
  DT,
  LIVE,
  MAX_TIER,
  MAX_UNLOCKS,
  QUEUED,
  TIERS,
  applyTap,
  buildLayout,
  createWorld,
  makeCoin,
  setTier,
  stepWorld,
  type World,
} from './physics';

export const MAX_COINS = 30;
export const MAX_PAD = 40;
export const MAX_WHEEL = 4;
export const START_COINS = 3;
/** Pad levels at which a new pad / bumper is bolted into the chamber. */
export const UNLOCK_LEVELS = [3, 6, 9, 12, 16, 20, 25];
export const TAP_COOLDOWN = 0.25;

/* ------------------------------------------------------------------ */
/* Formulas                                                            */
/* ------------------------------------------------------------------ */

/** Cash multiplier from the pad level. */
export const padMult = (level: number) => (1 + 0.3 * level) * Math.pow(1.05, level);
/** Spring-pad launch speed (world units / s). */
export const padBoost = (level: number) => 380 + Math.min(level, 20) * 4;
export const padCost = (level: number) => Math.round(50 * Math.pow(1.8, level));
export const coinCost = (bought: number) => Math.round(20 * Math.pow(1.4, bought));
/** Cost to merge three coins of `tier` into one of `tier + 1`. */
export const mergeCost = (tier: number) => Math.round(150 * Math.pow(9, tier));
export const wheelMult = (level: number) => 2 + level;
export const wheelCost = (level: number) => Math.round(2000 * Math.pow(12, level));
export const stageThreshold = (stage: number) => Math.round(1000 * Math.pow(5, stage - 1));
export const gemsForStage = (stage: number) => stage;
/** Every gem adds +5 % to all income. */
export const gemBonus = (gems: number) => 1 + 0.05 * gems;
export const unlocksFor = (padLevel: number) => Math.min(MAX_UNLOCKS, UNLOCK_LEVELS.filter((l) => l <= padLevel).length);
export const nextUnlockLevel = (padLevel: number) => UNLOCK_LEVELS.find((l) => l > padLevel) ?? null;

/* ------------------------------------------------------------------ */
/* Save data                                                           */
/* ------------------------------------------------------------------ */

export type SaveData = {
  v: 1;
  coins: number[];
  pad: number;
  wheel: number;
  cash: number;
  gems: number;
  stage: number;
  stageEarned: number;
  lifetime: number;
  bought: number;
};

const num = (v: unknown, d: number, min = 0, max = Number.MAX_SAFE_INTEGER) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : d;

export function parseSave(extra: Record<string, unknown> | undefined): SaveData {
  const raw = (extra?.cb ?? {}) as Record<string, unknown>;
  const coinsRaw = Array.isArray(raw.coins) ? (raw.coins as unknown[]) : [];
  const coins = coinsRaw
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t))
    .map((t) => Math.max(0, Math.min(MAX_TIER, Math.round(t))))
    .slice(0, MAX_COINS);
  return {
    v: 1,
    coins: coins.length ? coins : Array.from({ length: START_COINS }, () => 0),
    pad: Math.round(num(raw.pad, 0, 0, MAX_PAD)),
    wheel: Math.round(num(raw.wheel, 0, 0, MAX_WHEEL)),
    cash: num(raw.cash, 0),
    gems: Math.round(num(raw.gems, 0)),
    stage: Math.round(num(raw.stage, 1, 1, 999)),
    stageEarned: num(raw.stageEarned, 0),
    lifetime: num(raw.lifetime, 0),
    bought: Math.round(num(raw.bought, 0, 0, 999)),
  };
}

/* ------------------------------------------------------------------ */
/* Game controller                                                     */
/* ------------------------------------------------------------------ */

export type GameEvent = { type: 'stage'; stage: number; gems: number };

export type Game = {
  world: World;
  pad: number;
  wheel: number;
  cash: number;
  gems: number;
  stage: number;
  stageEarned: number;
  lifetime: number;
  bought: number;
  acc: number;
  lastTap: number;
  events: GameEvent[];
};

export function refresh(g: Game) {
  const w = g.world;
  w.incomeMult = padMult(g.pad) * gemBonus(g.gems);
  w.wheelMult = wheelMult(g.wheel);
  w.padBoost = padBoost(g.pad);
  const u = unlocksFor(g.pad);
  if (w.layout.unlocks !== u) w.layout = buildLayout(u);
}

export function createGame(save: SaveData, seed = (Date.now() & 0x7fffffff) | 1): Game {
  const g: Game = {
    world: createWorld(save.coins, unlocksFor(save.pad), seed),
    pad: save.pad,
    wheel: save.wheel,
    cash: save.cash,
    gems: save.gems,
    stage: save.stage,
    stageEarned: save.stageEarned,
    lifetime: save.lifetime,
    bought: save.bought,
    acc: 0,
    lastTap: -10,
    events: [],
  };
  refresh(g);
  return g;
}

export function toSave(g: Game): SaveData {
  return {
    v: 1,
    coins: g.world.coins.map((c) => c.tier),
    pad: g.pad,
    wheel: g.wheel,
    cash: Math.floor(g.cash * 100) / 100,
    gems: g.gems,
    stage: g.stage,
    stageEarned: g.stageEarned,
    lifetime: g.lifetime,
    bought: g.bought,
  };
}

export function addCash(g: Game, amount: number) {
  if (!(amount > 0)) return;
  g.cash += amount;
  g.lifetime += amount;
  g.stageEarned += amount;
  let changed = false;
  while (g.stageEarned >= stageThreshold(g.stage)) {
    g.stageEarned -= stageThreshold(g.stage);
    g.stage += 1;
    const gems = gemsForStage(g.stage);
    g.gems += gems;
    g.events.push({ type: 'stage', stage: g.stage, gems });
    changed = true;
  }
  if (changed) refresh(g);
}

/** Advances the simulation by `dt` seconds of real time (fixed sub-steps, capped to avoid spirals). */
export function stepGame(g: Game, dt: number) {
  g.acc += Math.min(dt, 0.1);
  let n = 0;
  while (g.acc >= DT && n < 12) {
    stepWorld(g.world);
    g.acc -= DT;
    n++;
  }
  if (g.acc > DT) g.acc = 0;
  const e = g.world.earned;
  g.world.earned = 0;
  addCash(g, e);
}

export const coinCount = (g: Game) => g.world.coins.length;

/** Lowest tier that has at least three coins (and can still be upgraded), or -1. */
export function mergeableTier(g: Game): number {
  const counts = new Array(TIERS.length).fill(0);
  for (const c of g.world.coins) counts[c.tier]++;
  for (let t = 0; t < MAX_TIER; t++) if (counts[t] >= 3) return t;
  return -1;
}

export function canBuyPad(g: Game) {
  return g.pad < MAX_PAD && g.cash >= padCost(g.pad);
}
export function canBuyCoin(g: Game) {
  return coinCount(g) < MAX_COINS && g.cash >= coinCost(g.bought);
}
export function canBuyWheel(g: Game) {
  return g.wheel < MAX_WHEEL && g.cash >= wheelCost(g.wheel);
}
export function canMerge(g: Game) {
  const t = mergeableTier(g);
  return t >= 0 && g.cash >= mergeCost(t);
}

export function buyPad(g: Game): { unlocked: boolean } | null {
  if (!canBuyPad(g)) return null;
  const before = unlocksFor(g.pad);
  g.cash -= padCost(g.pad);
  g.pad += 1;
  refresh(g);
  return { unlocked: unlocksFor(g.pad) > before };
}

export function buyCoin(g: Game): boolean {
  if (!canBuyCoin(g)) return false;
  g.cash -= coinCost(g.bought);
  g.bought += 1;
  g.world.coins.push(makeCoin(g.world, 0));
  return true;
}

export function buyWheel(g: Game): boolean {
  if (!canBuyWheel(g)) return false;
  g.cash -= wheelCost(g.wheel);
  g.wheel += 1;
  refresh(g);
  return true;
}

/**
 * Merges three coins of the lowest mergeable tier into one coin of the next tier. Keeps a coin that is in
 * play (so the upgrade happens where the player can see it). Returns the merged coin's position + tier.
 */
export function merge(g: Game): { x: number; y: number; tier: number; live: boolean } | null {
  if (!canMerge(g)) return null;
  const t = mergeableTier(g);
  g.cash -= mergeCost(t);
  const coins = g.world.coins;
  const same = coins.filter((c) => c.tier === t);
  same.sort((a, b) => (a.state === LIVE ? 0 : 1) - (b.state === LIVE ? 0 : 1));
  const keep = same[0];
  const drop = new Set(same.slice(1, 3).map((c) => c.id));
  g.world.coins = coins.filter((c) => !drop.has(c.id));
  setTier(keep, t + 1);
  if (keep.state === LIVE) {
    keep.vy = Math.min(keep.vy, -180);
  }
  return { x: keep.x, y: keep.y, tier: t + 1, live: keep.state === LIVE };
}

/** Tap inside the chamber. Returns the cash bonus (0 if nothing was near) or null when on cooldown. */
export function tap(g: Game, x: number, y: number): { count: number; bonus: number } | null {
  const w = g.world;
  if (w.time - g.lastTap < TAP_COOLDOWN) return null;
  g.lastTap = w.time;
  const r = applyTap(w, x, y);
  const bonus = r.count > 0 ? Math.max(1, r.value * 0.5) * w.incomeMult : 0;
  addCash(g, bonus);
  return { count: r.count, bonus };
}

export const queuedCount = (g: Game) => g.world.coins.filter((c) => c.state === QUEUED).length;

/** Compact money formatting: 950 → "950", 12_345 → "12.3K", 4.2e6 → "4.20M". */
export function fmtCash(v: number): string {
  if (!Number.isFinite(v)) return '0';
  const a = Math.abs(v);
  const units = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
  if (a < 1000) return a < 10 && a % 1 !== 0 ? v.toFixed(1) : String(Math.floor(v));
  let u = 0;
  let x = a;
  while (x >= 1000 && u < units.length - 1) {
    x /= 1000;
    u++;
  }
  const s = x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(1) : x.toFixed(2);
  return `${v < 0 ? '-' : ''}${s}${units[u]}`;
}
