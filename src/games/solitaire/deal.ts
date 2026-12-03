/**
 * Seeded deck shuffling for Klondike. Pure — no React / RN imports (used by verify.ts in Node).
 * Cards are numbers 0..51: suit = floor(c / 13) (0 ♠, 1 ♥, 2 ♦, 3 ♣), rank = c % 13 + 1 (A=1 … K=13).
 */

/** Small, fast, well-distributed 32-bit PRNG. Returns floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh 52-card deck shuffled deterministically from `seed` (Fisher–Yates). */
export function shuffledDeck(seed: number): number[] {
  const rnd = mulberry32(seed);
  const deck = Array.from({ length: 52 }, (_, i) => i);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const t = deck[i];
    deck[i] = deck[j];
    deck[j] = t;
  }
  return deck;
}

/** A random 32-bit seed for a new deal. */
export function randomSeed(): number {
  return Math.floor(Math.random() * 4294967296) >>> 0;
}
