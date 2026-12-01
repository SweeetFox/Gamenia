/**
 * Tower Climb rules (pure TS, verified by scripts/verify-levels.mts):
 *  - Each tower is climbed bottom → top: only the lowest uncleared room is enterable.
 *  - Enemy: if hero power > enemy power, hero absorbs it (power += enemy). Otherwise the hero falls.
 *  - Modifiers apply immediately (×, +, −, ÷). Power ≤ 0 is fatal.
 *  - Clear every enemy (incl. the boss) to win. Modifiers are optional unless they block a tower.
 */
export type Room =
  | { t: 'enemy'; v: number }
  | { t: 'boss'; v: number }
  | { t: 'mul'; v: number }
  | { t: 'add'; v: number }
  | { t: 'sub'; v: number }
  | { t: 'div'; v: number };

export type Stage = { hero: number; towers: Room[][] };

const e = (v: number): Room => ({ t: 'enemy', v });
const boss = (v: number): Room => ({ t: 'boss', v });
const mul = (v: number): Room => ({ t: 'mul', v });
/** Treasure-chest bonus room; supported by the engine and UI, unused by the current stage set. */
export const add = (v: number): Room => ({ t: 'add', v });
const sub = (v: number): Room => ({ t: 'sub', v });
const div = (v: number): Room => ({ t: 'div', v });

/**
 * Icons: enemies = goblin/monster silhouettes, boss = dragon, mul = silver sword, div = bronze sword,
 * sub = poison bottle, add = treasure chest. Rooms are listed bottom → top.
 */
export const STAGES: Stage[] = [
  { hero: 10, towers: [[e(6), e(14)], [e(9), e(30)]] },
  { hero: 5, towers: [[e(3), mul(4), e(40)], [e(10), e(25)]] },
  { hero: 12, towers: [[e(10), sub(50), e(100)], [e(15), mul(4)], [e(30), e(60)]] },
  { hero: 6, towers: [[e(4), div(2), e(90)], [e(9), mul(12)], [e(20), e(55)]] },
  { hero: 9, towers: [[e(7), div(3), e(150)], [e(14), mul(4), e(60)], [sub(50), e(40)], [e(25), boss(300)]] },
  { hero: 4, towers: [[e(3), mul(4), e(45), div(2)], [e(6), e(20), mul(12)], [sub(50), e(400)], [e(30), boss(900)]] },
  { hero: 15, towers: [[e(12), sub(50), e(80)], [e(20), e(200), div(3)], [mul(12), e(140)], [e(60), boss(900)]] },
  { hero: 8, towers: [[e(6), mul(4), div(2), e(120)], [e(10), e(45), mul(12)], [sub(50), e(35), e(700)], [e(90), boss(2000)]] },
  { hero: 20, towers: [[e(18), div(3), mul(12), e(500)], [e(35), sub(50), e(90)], [e(60), mul(4)], [e(150), e(300), boss(3000)]] },
  { hero: 7, towers: [[e(5), mul(4), e(30), div(2)], [e(11), sub(50), e(900)], [e(20), mul(12), e(66)], [e(50), e(400), boss(5000)]] },
];

export const isEnemy = (r: Room) => r.t === 'enemy' || r.t === 'boss';

/** Returns the new power after entering a room, or null if the hero dies. */
export function enterRoom(power: number, r: Room): number | null {
  switch (r.t) {
    case 'enemy':
    case 'boss':
      return power > r.v ? power + r.v : null;
    case 'mul':
      return power * r.v;
    case 'add':
      return power + r.v;
    case 'sub':
      return power - r.v > 0 ? power - r.v : null;
    case 'div':
      return Math.floor(power / r.v) > 0 ? Math.floor(power / r.v) : null;
  }
}

/** Index of the lowest uncleared room in each tower (or -1 when the tower is done). */
export function frontier(stage: Stage, cleared: Set<string>): number[] {
  return stage.towers.map((rooms, ti) => {
    const j = rooms.findIndex((_, ri) => !cleared.has(`${ti}:${ri}`));
    return j;
  });
}

export function allEnemiesCleared(stage: Stage, cleared: Set<string>) {
  return stage.towers.every((rooms, ti) => rooms.every((r, ri) => !isEnemy(r) || cleared.has(`${ti}:${ri}`)));
}

/** True when every enterable room would kill the hero. */
export function isStuck(stage: Stage, cleared: Set<string>, power: number) {
  const f = frontier(stage, cleared);
  return f.every((ri, ti) => ri === -1 || enterRoom(power, stage.towers[ti][ri]) === null);
}
