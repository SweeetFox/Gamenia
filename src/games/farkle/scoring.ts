/**
 * Farkle scoring, tavern rules (as popularised by medieval RPG dice games):
 *  - single 1 = 100, single 5 = 50
 *  - three of a kind = face × 100 (three 1s = 1000); every extra matching die doubles it
 *  - partial straight 1-5 = 500, 2-6 = 750, full straight 1-6 = 1500
 * A selection is only valid if *every* selected die contributes to the score.
 */

export const STRAIGHTS: { faces: number[]; value: number; name: string }[] = [
  { faces: [1, 2, 3, 4, 5, 6], value: 1500, name: 'Full straight' },
  { faces: [2, 3, 4, 5, 6], value: 750, name: 'Straight 2–6' },
  { faces: [1, 2, 3, 4, 5], value: 500, name: 'Straight 1–5' },
];

const countFaces = (dice: number[]) => {
  const c = [0, 0, 0, 0, 0, 0, 0];
  dice.forEach((d) => c[d]++);
  return c;
};

/** Best score using ALL dice represented by counts, or null if some die can't score. */
function scoreCounts(c: number[]): number | null {
  const total = c.reduce((a, b) => a + b, 0);
  if (total === 0) return 0;
  let best: number | null = null;

  for (const s of STRAIGHTS) {
    if (s.faces.every((f) => c[f] >= 1)) {
      const rest = c.slice();
      s.faces.forEach((f) => rest[f]--);
      const r = scoreCounts(rest);
      if (r !== null) best = Math.max(best ?? 0, r + s.value);
    }
  }

  let sum = 0;
  let ok = true;
  for (let f = 1; f <= 6; f++) {
    const n = c[f];
    if (n >= 3) sum += (f === 1 ? 1000 : f * 100) * 2 ** (n - 3);
    else if (f === 1) sum += n * 100;
    else if (f === 5) sum += n * 50;
    else if (n > 0) ok = false;
  }
  if (ok) best = Math.max(best ?? 0, sum);
  return best;
}

/** Score of a selection; 0 means invalid (contains a non-scoring die) or empty. */
export function scoreSelection(dice: number[]): number {
  if (!dice.length) return 0;
  return scoreCounts(countFaces(dice)) ?? 0;
}

/** Every subset (as index list) of the given values. 2^6 = 64 max, cheap. */
function subsets(n: number): number[][] {
  const out: number[][] = [];
  for (let m = 1; m < 1 << n; m++) {
    const s: number[] = [];
    for (let i = 0; i < n; i++) if (m & (1 << i)) s.push(i);
    out.push(s);
  }
  return out;
}

/** True when a roll contains no scoring dice at all → Farkle (bust). */
export function isFarkle(values: number[]): boolean {
  return !values.some((v) => v === 1 || v === 5) && maxScore(values) === 0;
}

export function maxScore(values: number[]): number {
  let best = 0;
  for (const s of subsets(values.length)) best = Math.max(best, scoreSelection(s.map((i) => values[i])));
  return best;
}

/**
 * AI choice: favour points but value keeping dice to re-roll (and love hot dice).
 * Returns indices into `values`.
 */
export function aiPickSelection(values: number[]): number[] {
  let best: number[] = [];
  let bestValue = -1;
  for (const s of subsets(values.length)) {
    const score = scoreSelection(s.map((i) => values[i]));
    if (!score) continue;
    const left = values.length - s.length;
    const value = score + 55 * (left === 0 ? 6 : left);
    if (value > bestValue) {
      bestValue = value;
      best = s;
    }
  }
  return best;
}

/** Should the AI bank its pot given dice remaining for the next roll? */
export function aiShouldBank(pot: number, diceLeft: number, myScore: number, oppScore: number, target: number): boolean {
  if (myScore + pot >= target) return true;
  const thresholds: Record<number, number> = { 1: 250, 2: 300, 3: 400, 4: 900, 5: 1800, 6: Infinity };
  let t = thresholds[diceLeft] ?? 300;
  // Behind and the opponent is close? Get greedier.
  if (oppScore - myScore > 1200 || target - oppScore < 800) t *= 1.5;
  return pot >= t;
}

/** Human-readable breakdown of what a valid selection is worth (for the scoring hint chip). */
export function describeSelection(dice: number[]): string {
  if (!dice.length) return '';
  const c = countFaces(dice);
  for (const s of STRAIGHTS) if (s.faces.every((f) => c[f] >= 1) && dice.length >= s.faces.length) return s.name;
  const kind = ['', '', '', 'Three', 'Four', 'Five', 'Six'];
  const parts: string[] = [];
  for (let f = 6; f >= 1; f--) {
    if (c[f] >= 3) parts.push(`${kind[c[f]]} ${f}s`);
  }
  for (const f of [1, 5]) {
    if (c[f] && c[f] < 3) parts.push(Array(c[f]).fill(String(f)).join(' + '));
  }
  return parts.join(' + ');
}
