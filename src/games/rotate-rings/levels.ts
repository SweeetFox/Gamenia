import type { Level } from './logic';

/**
 * 20 handcrafted levels. Structures (gaps, pins, links, balls) were designed by hand; `par` is the
 * BFS-verified minimum number of ±1 ring steps (see verify.ts — it fails if a par drifts).
 * Ring order: index 0 is the innermost ring.
 */
export const LEVELS: Level[] = [
  {
    name: 'First Spin',
    slots: 8,
    rings: [{ gaps: [0], start: 6 }],
    balls: [{ layer: 0, slot: 0 }],
    par: 2,
    hint: 'Drag the ring around until its gap reaches the ball.',
  },
  {
    name: 'Two Doors',
    slots: 8,
    rings: [{ gaps: [0], start: 4 }, { gaps: [0], start: 0 }],
    balls: [{ layer: 0, slot: 0 }],
    par: 4,
    hint: 'Line up both gaps and the ball rolls straight out.',
  },
  {
    name: 'Ride Along',
    slots: 8,
    rings: [{ gaps: [0], start: 0 }, { gaps: [4], start: 7 }],
    balls: [
      { layer: 0, slot: 3 },
      { layer: 1, slot: 6 },
    ],
    par: 5,
    hint: 'A ball between rings rides on the ring under it.',
  },
  {
    name: 'Two Marbles',
    slots: 8,
    rings: [{ gaps: [0], start: 2 }, { gaps: [0], start: 7 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 4 },
    ],
    par: 7,
    hint: 'Only one ball fits in a doorway — clear the first one out.',
  },
  {
    name: 'Triple Ring',
    slots: 12,
    rings: [{ gaps: [0], start: 8 }, { gaps: [0], start: 3 }, { gaps: [0], start: 3 }],
    balls: [{ layer: 0, slot: 0 }],
    par: 7,
    hint: 'Turning an inner ring carries the ball with it.',
  },
  {
    name: 'Chain Link',
    slots: 12,
    rings: [{ gaps: [0], start: 2 }, { gaps: [0, 5], start: 2 }, { gaps: [0], start: 6 }],
    links: [{ a: 0, b: 1, dir: 1 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 4 },
    ],
    par: 8,
    hint: 'Same-colour rings are chained and turn together.',
  },
  {
    name: 'Open Doors',
    slots: 12,
    rings: [{ gaps: [0, 6], start: 10 }, { gaps: [0], start: 0 }, { gaps: [3, 9], start: 9 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 6 },
    ],
    par: 8,
    hint: 'Rings with two gaps can free two balls at once.',
  },
  {
    name: 'Mirror Twins',
    slots: 12,
    rings: [{ gaps: [0], start: 1 }, { gaps: [0], start: 7 }, { gaps: [0, 6], start: 11 }],
    links: [{ a: 1, b: 2, dir: -1 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 6 },
    ],
    par: 8,
    hint: 'Mirrored chains spin the other way.',
  },
  {
    name: 'Pinned',
    slots: 8,
    rings: [{ gaps: [0], start: 4 }, { gaps: [0], pins: [3], start: 5 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 1, slot: 2 },
    ],
    par: 7,
    hint: 'Metal pins block balls — they cannot pass through one.',
  },
  {
    name: 'Four Walls',
    slots: 8,
    rings: [
      { gaps: [0], start: 4 },
      { gaps: [0], start: 4 },
      { gaps: [0], start: 5 },
      { gaps: [0], start: 7 },
    ],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 2, slot: 4 },
    ],
    par: 10,
  },
  {
    name: 'Gear Lock',
    slots: 12,
    rings: [{ gaps: [0], start: 3 }, { gaps: [0, 6], start: 3, locked: true }, { gaps: [0], start: 1 }],
    links: [{ a: 0, b: 1, dir: -1 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 6 },
    ],
    par: 10,
    hint: 'Bolted rings cannot be grabbed — turn the ring chained to them.',
  },
  {
    name: 'Twin Chains',
    slots: 8,
    rings: [
      { gaps: [0], start: 3 },
      { gaps: [0], start: 4 },
      { gaps: [0, 4], start: 0 },
      { gaps: [0], start: 1 },
    ],
    links: [
      { a: 0, b: 2, dir: 1 },
      { a: 1, b: 3, dir: -1 },
    ],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 4 },
    ],
    par: 11,
  },
  {
    name: 'Stud Garden',
    slots: 12,
    rings: [{ gaps: [0, 6], start: 4 }, { gaps: [0], pins: [4, 8], start: 11 }, { gaps: [0], pins: [6], start: 8 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 6 },
    ],
    par: 11,
  },
  {
    name: 'Crowded Core',
    slots: 8,
    rings: [{ gaps: [0], start: 5 }, { gaps: [0, 4], start: 5 }, { gaps: [0], start: 4 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 3 },
      { layer: 0, slot: 6 },
    ],
    par: 11,
  },
  {
    name: 'Gearbox',
    slots: 8,
    rings: [
      { gaps: [0], start: 7 },
      { gaps: [0], start: 5 },
      { gaps: [0, 4], start: 5 },
      { gaps: [0], start: 5, locked: true },
    ],
    links: [
      { a: 0, b: 1, dir: -1 },
      { a: 2, b: 3, dir: 1 },
    ],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 3 },
      { layer: 0, slot: 5 },
    ],
    par: 12,
  },
  {
    name: 'Five Rings',
    slots: 8,
    rings: [
      { gaps: [0], start: 4 },
      { gaps: [0], start: 2 },
      { gaps: [0], start: 4 },
      { gaps: [0], start: 3 },
      { gaps: [0], start: 7 },
    ],
    balls: [{ layer: 0, slot: 0 }],
    par: 12,
  },
  {
    name: 'Iron Studs',
    slots: 8,
    rings: [
      { gaps: [0], start: 5 },
      { gaps: [0], pins: [4], start: 2 },
      { gaps: [0, 4], pins: [2], start: 3 },
      { gaps: [0], pins: [5], start: 3 },
    ],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 1, slot: 4 },
      { layer: 2, slot: 6 },
    ],
    par: 13,
  },
  {
    name: 'Clockwork',
    slots: 8,
    rings: [
      { gaps: [0], start: 7 },
      { gaps: [0], pins: [4], start: 3 },
      { gaps: [0], start: 7 },
      { gaps: [0, 4], start: 2 },
      { gaps: [0], start: 1 },
    ],
    links: [{ a: 1, b: 3, dir: -1 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 4 },
    ],
    par: 14,
  },
  {
    name: 'Orrery',
    slots: 8,
    rings: [
      { gaps: [0], start: 4 },
      { gaps: [0, 4], pins: [2], start: 1 },
      { gaps: [0], start: 3 },
      { gaps: [0], pins: [4], start: 7, locked: true },
      { gaps: [0, 4], start: 6 },
    ],
    links: [
      { a: 2, b: 3, dir: -1 },
      { a: 0, b: 4, dir: 1 },
    ],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 3 },
      { layer: 0, slot: 6 },
    ],
    par: 15,
  },
  {
    name: 'Spiral Vault',
    slots: 12,
    rings: [
      { gaps: [0, 6], start: 1 },
      { gaps: [0], pins: [6], start: 4 },
      { gaps: [0, 4, 8], start: 6 },
      { gaps: [0], pins: [3], start: 11 },
    ],
    links: [{ a: 0, b: 2, dir: -1 }],
    balls: [
      { layer: 0, slot: 0 },
      { layer: 0, slot: 4 },
      { layer: 0, slot: 8 },
    ],
    par: 17,
  },
];
