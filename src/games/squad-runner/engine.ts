import { rng } from '../../design/random';

/**
 * Squad Runner simulation. World is 100 units wide; height is set by the screen.
 * The squad auto-fires upward. Things scroll toward the squad:
 *  - gate rows: pass through the left or right side to apply +N / ×N (shoot "+" gates to raise their value)
 *  - wooden barrels: shoot their counter down to 0. Some drop a floating pickup (weapon upgrade or extra
 *    soldiers) that must be collected by running through it. Touching an intact barrel costs members
 *  - enemy packs: each one that reaches you takes a member
 *  - boss at the end: destroy it before it reaches the squad
 */

export type Weapon = { name: string; dmg: number; interval: number; color: string; spread: boolean };
export const WEAPONS: Weapon[] = [
  { name: 'Pistol', dmg: 1, interval: 0.26, color: '#FFE066', spread: false },
  { name: 'Assault Rifle', dmg: 2, interval: 0.17, color: '#FFB347', spread: false },
  { name: 'Shotgun', dmg: 2, interval: 0.3, color: '#FF7F50', spread: true },
  { name: 'Minigun', dmg: 2, interval: 0.075, color: '#7DF9FF', spread: false },
  { name: 'Plasma Minigun', dmg: 5, interval: 0.12, color: '#FF6AD5', spread: false },
];

export type GateSide = { op: '+' | 'x' | '/'; v: number };
export type Reward = { type: 'none' } | { type: 'weapon' } | { type: 'squad'; n: number };
/** What a broken barrel leaves floating on the road; collected by running through it. */
export type Pickup = { type: 'weapon'; w: number } | { type: 'squad'; n: number };

export type Ent =
  | { id: number; kind: 'barrel'; x: number; y: number; w: number; h: number; hp: number; max: number; reward: Reward; hitT: number }
  | { id: number; kind: 'gate'; x: number; y: number; w: number; h: number; left: GateSide; right: GateSide; used: boolean; hitT: number; hits: number }
  | { id: number; kind: 'enemy'; x: number; y: number; w: number; h: number; hp: number; max: number; hitT: number }
  | { id: number; kind: 'boss'; x: number; y: number; w: number; h: number; hp: number; max: number; hitT: number }
  | { id: number; kind: 'pickup'; x: number; y: number; w: number; h: number; item: Pickup; born: number };

export type Bullet = { x: number; y: number; vx: number; vy: number; dmg: number; color: string };
export type Floater = { x: number; y: number; text: string; t: number; color: string; big?: boolean };
/** Visual-only explosion / pop rings (renderer decides how to draw them). */
export type Burst = { x: number; y: number; t: number; r: number; color: string };
export type RunEvent = 'shoot' | 'hit' | 'break' | 'kill' | 'streak' | 'gate-good' | 'gate-bad' | 'hurt' | 'upgrade' | 'boss' | 'win' | 'lose';

type Wave = { at: number; kind: 'gates' | 'barrels' | 'enemies' | 'crate' | 'boss' };

export type Run = {
  stage: number;
  h: number;
  t: number;
  scroll: number;
  speed: number;
  squadX: number;
  squad: number;
  weapon: number;
  fireCd: number;
  bullets: Bullet[];
  ents: Ent[];
  floaters: Floater[];
  bursts: Burst[];
  /** Consecutive enemies/barrels destroyed without the squad taking damage. */
  streak: number;
  waves: Wave[];
  waveIdx: number;
  nextId: number;
  status: 'playing' | 'won' | 'lost';
  events: RunEvent[];
  kills: number;
  rand: () => number;
  duration: number;
};

export const STAGE_COUNT = 15;
export const squadY = (r: Run) => r.h - 22;
export const squadWidth = (n: number) => Math.min(34, 6 + Math.sqrt(Math.max(1, n)) * 3.2);

export function createRun(stage: number, h: number): Run {
  // Stages run roughly 60–100 seconds before the boss and get denser as they go.
  const waveCount = 24 + Math.round(stage * 2.2);
  const gap = Math.max(1.7, 2.45 - stage * 0.07);
  const kinds: Wave['kind'][] = ['gates', 'barrels', 'enemies', 'gates', 'crate', 'enemies', 'barrels', 'gates', 'enemies'];
  const waves: Wave[] = [];
  for (let i = 0; i < waveCount; i++) waves.push({ at: 1.2 + i * gap, kind: kinds[i % kinds.length] });
  waves.push({ at: 1.2 + waveCount * gap + 1, kind: 'boss' });
  return {
    stage,
    h,
    t: 0,
    scroll: 0,
    speed: 26 + stage * 3,
    squadX: 50,
    squad: 5 + stage * 3,
    weapon: 0,
    fireCd: 0,
    bullets: [],
    ents: [],
    floaters: [],
    bursts: [],
    streak: 0,
    waves,
    waveIdx: 0,
    nextId: 1,
    status: 'playing',
    events: [],
    kills: 0,
    rand: rng(stage * 1337 + 7),
    duration: waves[waves.length - 1].at,
  };
}

function spawn(r: Run, wave: Wave, i: number) {
  // Each stage eases in: the first waves play like an earlier stage, ramping to full strength by ~60%.
  const ramp = 0.5 + 0.5 * Math.min(1, i / (r.waves.length * 0.6));
  const s = r.stage * ramp;
  const rand = r.rand;
  const id = () => r.nextId++;
  const y = -24;
  switch (wave.kind) {
    case 'gates': {
      // Every row offers one good and one bad door: reading them quickly is the skill.
      const good: GateSide[] = [
        { op: '+', v: Math.round(3 + s + rand() * 4) },
        { op: '+', v: Math.round(5 + s * 2) },
        { op: 'x', v: 2 },
      ];
      const bad: GateSide[] = [
        { op: '+', v: -Math.round(4 + s * 2 + rand() * 5) },
        { op: '+', v: -Math.round(8 + s * 3) },
        { op: '/', v: 2 },
      ];
      const g = good[Math.floor(rand() * (rand() < 0.75 ? 2 : 3))];
      const b = bad[Math.floor(rand() * bad.length)];
      const leftFirst = rand() < 0.5;
      r.ents.push({ id: id(), kind: 'gate', x: 4, y, w: 92, h: 12, left: leftFirst ? g : b, right: leftFirst ? b : g, used: false, hitT: -1, hits: 0 });
      break;
    }
    case 'barrels': {
      const n = 2 + (rand() < 0.4 + s * 0.08 ? 1 : 0);
      const slots = [14, 38, 62, 86].sort(() => rand() - 0.5).slice(0, n);
      for (const x of slots) {
        const hp = Math.round(6 + s * 4 + i * 0.8 + rand() * 6);
        const reward: Reward = rand() < 0.45 ? { type: 'squad', n: 2 + Math.floor(rand() * (3 + s)) } : { type: 'none' };
        r.ents.push({ id: id(), kind: 'barrel', x: x - 7, y, w: 14, h: 15, hp, max: hp, reward, hitT: -1 });
      }
      break;
    }
    case 'crate': {
      const x = 15 + rand() * 70;
      const hp = Math.round(10 + s * 5 + i * 0.5);
      r.ents.push({ id: id(), kind: 'barrel', x: x - 8, y, w: 16, h: 16, hp, max: hp, reward: { type: 'weapon' }, hitT: -1 });
      break;
    }
    case 'enemies': {
      const n = Math.min(14, 2 + Math.floor(s / 2) + Math.floor(i / 5));
      const cx = 20 + rand() * 60;
      for (let k = 0; k < n; k++) {
        const hp = 1 + Math.floor(s / 2) + Math.floor(rand() * 2);
        r.ents.push({
          id: id(),
          kind: 'enemy',
          x: Math.max(4, Math.min(88, cx + (rand() - 0.5) * 34)),
          y: y - rand() * 26,
          w: 8,
          h: 8,
          hp,
          max: hp,
          hitT: -1,
        });
      }
      break;
    }
    case 'boss': {
      const hp = Math.round(200 + s * 320);
      r.ents.push({ id: id(), kind: 'boss', x: 30, y: -50, w: 40, h: 30, hp, max: hp, hitT: -1 });
      r.events.push('boss');
      break;
    }
  }
}

const inRect = (x: number, y: number, e: { x: number; y: number; w: number; h: number }) =>
  x >= e.x && x <= e.x + e.w && y >= e.y && y <= e.y + e.h;

function float(r: Run, x: number, y: number, text: string, color: string, big = false) {
  if (r.floaters.length > 10) r.floaters.shift();
  r.floaters.push({ x, y, text, t: r.t, color, big });
}

function burst(r: Run, x: number, y: number, rad: number, color: string) {
  if (r.bursts.length > 12) r.bursts.shift();
  r.bursts.push({ x, y, t: r.t, r: rad, color });
}

function loseMembers(r: Run, n: number, x: number) {
  r.squad = Math.max(0, r.squad - n);
  r.streak = 0;
  float(r, x, squadY(r) - 10, `−${n}`, '#FF6B6B', true);
  burst(r, x, squadY(r), 10, '#FF5A5A');
  r.events.push('hurt');
}

function addStreak(r: Run, x: number, y: number) {
  r.streak++;
  if (r.streak >= 5 && r.streak % 5 === 0) {
    float(r, x, y - 8, `${r.streak} STREAK!`, '#FFD23F', true);
    r.events.push('streak');
  }
}

export function stepRun(r: Run, dt: number) {
  if (r.status !== 'playing') return;
  r.events = [];
  r.t += dt;
  r.scroll += r.speed * dt;
  r.floaters = r.floaters.filter((f) => r.t - f.t < 0.9);
  r.bursts = r.bursts.filter((b) => r.t - b.t < 0.45);

  // Waves
  while (r.waveIdx < r.waves.length && r.t >= r.waves[r.waveIdx].at) {
    spawn(r, r.waves[r.waveIdx], r.waveIdx);
    r.waveIdx++;
  }

  // Fire
  const wpn = WEAPONS[r.weapon];
  r.fireCd -= dt;
  const sy = squadY(r);
  if (r.fireCd <= 0 && r.squad > 0) {
    r.fireCd = wpn.interval;
    const lanes = Math.max(1, Math.min(8, Math.ceil(r.squad / 3)));
    const dmg = wpn.dmg * (1 + Math.floor(r.squad / 30));
    const sw = squadWidth(r.squad);
    for (let i = 0; i < lanes; i++) {
      const x = lanes === 1 ? r.squadX : r.squadX - sw / 2 + (sw * i) / (lanes - 1);
      if (wpn.spread) {
        for (const vx of [-22, 0, 22]) r.bullets.push({ x, y: sy - 6, vx, vy: -150, dmg, color: wpn.color });
      } else r.bullets.push({ x, y: sy - 6, vx: 0, vy: -170, dmg, color: wpn.color });
    }
    r.events.push('shoot');
  }

  // Move bullets & hit-test
  const alive: Bullet[] = [];
  for (const b of r.bullets) {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.y < -30 || b.x < 0 || b.x > 100) continue;
    let consumed = false;
    for (const e of r.ents) {
      if (e.kind === 'pickup' || !inRect(b.x, b.y, e)) continue;
      consumed = true;
      e.hitT = r.t;
      if (e.kind === 'gate') {
        const side = b.x < 50 ? e.left : e.right;
        // Shooting a + gate slowly raises it (every 4 hits), so even a bad gate can be redeemed.
        if (side.op === '+' && side.v < 15 && !e.used && ++e.hits % 4 === 0) side.v += 1;
      } else {
        e.hp -= b.dmg;
        r.events.push('hit');
      }
      break;
    }
    if (!consumed) alive.push(b);
  }
  r.bullets = alive;

  // Resolve destroyed things (broken barrels release their pickup in place)
  const drops: Ent[] = [];
  r.ents = r.ents.filter((e) => {
    if ((e.kind === 'barrel' || e.kind === 'enemy' || e.kind === 'boss') && e.hp <= 0) {
      if (e.kind === 'barrel') {
        r.events.push('break');
        burst(r, e.x + e.w / 2, e.y + e.h / 2, 16, '#FFB347');
        addStreak(r, e.x + e.w / 2, e.y);
        if (e.reward.type !== 'none') {
          const item: Pickup =
            e.reward.type === 'squad' ? { type: 'squad', n: e.reward.n } : { type: 'weapon', w: Math.min(WEAPONS.length - 1, r.weapon + 1) };
          drops.push({ id: r.nextId++, kind: 'pickup', x: e.x + e.w / 2 - 8, y: e.y, w: 16, h: 14, item, born: r.t });
        }
      } else if (e.kind === 'enemy') {
        r.kills++;
        r.events.push('kill');
        burst(r, e.x + e.w / 2, e.y + e.h / 2, 7, '#FF6B6B');
        addStreak(r, e.x + e.w / 2, e.y);
      } else if (e.kind === 'boss') {
        burst(r, e.x + e.w / 2, e.y + e.h / 2, 40, '#FFD23F');
        r.status = 'won';
        r.events.push('win');
      }
      return false;
    }
    return true;
  });
  r.ents.push(...drops);

  // Advance entities & collisions with the squad
  const sw = squadWidth(r.squad);
  const sq = { x: r.squadX - sw / 2, y: sy - 6, w: sw, h: 12 };
  r.ents = r.ents.filter((e) => {
    if (e.kind === 'boss') e.y += r.speed * (0.3 + r.stage * 0.03) * dt;
    else if (e.kind === 'enemy') {
      e.y += (r.speed + 10) * dt;
      const dx = r.squadX - (e.x + e.w / 2);
      e.x += Math.sign(dx) * Math.min(Math.abs(dx), 12 * dt);
    } else e.y += r.speed * dt;

    if (e.kind === 'gate') {
      if (!e.used && e.y + e.h >= sy) {
        e.used = true;
        const side = r.squadX < 50 ? e.left : e.right;
        const before = r.squad;
        r.squad = side.op === 'x' ? r.squad * side.v : side.op === '/' ? Math.ceil(r.squad / side.v) : Math.max(0, r.squad + side.v);
        r.squad = Math.min(r.squad, 150);
        const delta = r.squad - before;
        float(r, r.squadX, sy - 14, side.op === 'x' ? `×${side.v}` : side.op === '/' ? `÷${side.v}` : `${side.v > 0 ? '+' : ''}${side.v}`, delta >= 0 ? '#7CFFB2' : '#FF6B6B', true);
        burst(r, r.squadX, sy - 4, 22, delta >= 0 ? '#5CC8FF' : '#FF5A5A');
        r.events.push(delta >= 0 ? 'gate-good' : 'gate-bad');
      }
      return e.y < r.h + 20;
    }
    const overlap = e.x < sq.x + sq.w && e.x + e.w > sq.x && e.y < sq.y + sq.h && e.y + e.h > sq.y;
    if (overlap) {
      if (e.kind === 'pickup') {
        if (e.item.type === 'squad') {
          r.squad = Math.min(150, r.squad + e.item.n);
          float(r, e.x + e.w / 2, sy - 12, `+${e.item.n}`, '#7CFFB2');
          r.events.push('gate-good');
        } else {
          r.weapon = Math.max(r.weapon, e.item.w);
          float(r, e.x + e.w / 2, sy - 12, `${WEAPONS[r.weapon].name.toUpperCase()}!`, '#FFE066', true);
          burst(r, e.x + e.w / 2, sy - 4, 20, '#FFE066');
          r.events.push('upgrade');
        }
        return false;
      }
      if (e.kind === 'barrel') loseMembers(r, Math.ceil(e.hp / 4) + 2, e.x + e.w / 2);
      else if (e.kind === 'enemy') loseMembers(r, 2, e.x + e.w / 2);
      else if (e.kind === 'boss') {
        r.squad = 0;
      }
      return false;
    }
    if (e.kind === 'boss' && e.y + e.h >= sy) {
      r.squad = 0;
      return false;
    }
    return e.y < r.h + 20;
  });

  if (r.squad <= 0 && r.status === 'playing') {
    r.status = 'lost';
    r.events.push('lose');
  }
}

/** Positions (relative to squad center) for drawing up to `max` members in rings. */
export function memberOffsets(n: number, max = 36): { x: number; y: number }[] {
  const out = [{ x: 0, y: 0 }];
  let ring = 1;
  while (out.length < Math.min(n, max)) {
    const count = ring * 6;
    for (let k = 0; k < count && out.length < Math.min(n, max); k++) {
      const a = (k / count) * Math.PI * 2 + ring * 0.4;
      out.push({ x: Math.cos(a) * ring * 3.4, y: Math.sin(a) * ring * 2.6 });
    }
    ring++;
  }
  return out;
}
