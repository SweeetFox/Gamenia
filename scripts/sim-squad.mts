// Headless balance check for Squad Runner: a simple bot plays every stage.
// Run: npx tsx scripts/sim-squad.mts
import { createRun, squadY, STAGE_COUNT, stepRun, type Run } from '../src/games/squad-runner/engine.ts';

function botTarget(r: Run): number {
  const sy = squadY(r);
  const ahead = r.ents.filter((e) => e.y + e.h < sy).sort((a, b) => b.y - a.y);
  const gate = ahead.find((e) => e.kind === 'gate' && !e.used);
  if (gate && gate.kind === 'gate' && sy - gate.y < 60) {
    const val = (s: { op: '+' | 'x' | '/'; v: number }) => (s.op === 'x' ? r.squad * s.v : s.op === '/' ? r.squad / s.v : r.squad + s.v);
    return val(gate.left) >= val(gate.right) ? 25 : 75;
  }
  const pickup = ahead.find((e) => e.kind === 'pickup');
  if (pickup && sy - pickup.y < 70) return pickup.x + pickup.w / 2;
  const target = ahead.find((e) => e.kind === 'boss' || e.kind === 'barrel' || e.kind === 'enemy');
  if (target) {
    const cx = target.x + target.w / 2;
    // Dodge big barrels that are about to hit.
    if (target.kind === 'barrel' && sy - target.y < 25 && target.hp > 6) return cx < 50 ? cx + 30 : cx - 30;
    return cx;
  }
  return 50;
}

let steeringLosses = 0;
let lazyLosses = 0;
process.on('exit', () => {
  console.log(`\nSteering bot lost ${steeringLosses}/${STAGE_COUNT}; lazy bot lost ${lazyLosses}/${STAGE_COUNT}.`);
  // Balance contract: a player who steers clears every stage; ignoring the road must fail some.
  if (steeringLosses > 0 || lazyLosses === 0) {
    console.error('✘ Squad Runner balance check failed');
    process.exitCode = 1;
  } else console.log('✔ Squad Runner balance OK');
});
for (const lazy of [false, true]) for (let s = 0; s < STAGE_COUNT; s++) {
  const r = createRun(s, 170);
  const dt = 1 / 60;
  while (r.status === 'playing' && r.t < 300) {
    const tx = lazy ? 50 : botTarget(r);
    r.squadX += Math.max(-2, Math.min(2, tx - r.squadX));
    r.squadX = Math.max(6, Math.min(94, r.squadX));
    stepRun(r, dt);
  }
  if (r.status !== 'won') {
    if (lazy) lazyLosses++;
    else steeringLosses++;
  }
  console.log(`${lazy ? 'lazy bot (no steering)' : 'steering bot          '} Stage ${s + 1}: ${r.status.padEnd(7)} t=${r.t.toFixed(1)}s squad=${r.squad} weapon=${r.weapon} kills=${r.kills}`);
}

