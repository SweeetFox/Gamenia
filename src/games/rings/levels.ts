import type { Level } from './logic';

/**
 * 25 Rings levels. Centres are in board units (big ring radius = 1, linked rings √2 apart on 45°
 * directions, unlinked rings ≥ 2.6 apart). Slots run 0–7 clockwise from 12 o'clock; `rot` is the
 * first slot covered by a ring's gap. `par` is the BFS optimum (verify.ts), one move = one drag.
 * Levels 7–25 were picked by a randomised search that favours deep, trap-rich starts.
 */
const S = Math.SQRT2;
const G = 2.6;

export const LEVELS: Level[] = [
  {
    name: 'First Turn',
    hint: 'Drag along the ring until its gap sits on the pin, then let go.',
    rings: [{ x: 0, y: 0, rot: 0, pins: [4] }],
    par: 1,
  },
  {
    name: 'Wide Gap',
    hint: 'A wide gap can clear two pins at once.',
    rings: [{ x: 0, y: 0, rot: 6, gap: 2, pins: [2, 3] }],
    par: 1,
  },
  {
    name: 'Two Rings',
    hint: 'Every ring has to go. One drag is one move.',
    rings: [
      { x: 0, y: 0, rot: 0, pins: [3] },
      { x: G, y: 0, rot: 2, pins: [6] },
    ],
    par: 2,
  },
  {
    name: 'Interlocked',
    hint: 'Where another ring lies on top, it holds this one. Free the top ring first.',
    rings: [
      { x: 0, y: 0, rot: 0, pins: [6] },
      { x: S, y: 0, rot: 4 },
    ],
    links: [[0, 1]],
    par: 2,
  },
  {
    name: 'Geared',
    hint: 'The gear mark couples two rings: they turn together.',
    rings: [
      { x: 0, y: 0, rot: 0, pins: [2] },
      { x: G, y: 0, rot: 5, pins: [7] },
    ],
    couples: [[0, 1, 1]],
    par: 1,
  },
  {
    name: 'Mirror',
    hint: 'Opposite arrows: these gears turn the other way.',
    rings: [
      { x: 0, y: 0, rot: 0, pins: [2] },
      { x: G, y: 0, rot: 4, pins: [2] },
    ],
    couples: [[0, 1, -1]],
    par: 1,
  },
  {
    name: 'Nest',
    hint: 'The small ring hangs on the big ring’s tab. Line its gap up with the tab first.',
    rings: [
      { x: 0, y: 0, rot: 6, pins: [3], tab: 5 },
      { x: 0, y: 0, small: true, rot: 7 },
    ],
    par: 2,
  },
  {
    name: 'Break the Chain',
    hint: 'A freed ring lets go of its gear.',
    rings: [
      { x: 0, y: 0, rot: 5 },
      { x: S, y: 0, rot: 3, pins: [0] },
    ],
    links: [[0, 1, true]],
    couples: [[0, 1, 1]],
    par: 2,
  },
  {
    name: 'Three in a Row',
    rings: [
      { x: 0, y: 0, rot: 2 },
      { x: S, y: 0, rot: 0 },
      { x: 2 * S, y: 0, rot: 5, pins: [3] },
    ],
    links: [[0, 1], [1, 2]],
    par: 3,
  },
  {
    name: 'No Grip',
    hint: 'The dotted ring has no grip — turn it through its gear.',
    rings: [
      { x: 0, y: 0, rot: 4 },
      { x: S, y: 0, rot: 7, pins: [1], kind: 'driven' },
      { x: S, y: G, rot: 4, pins: [0] },
    ],
    links: [[0, 1]],
    couples: [[1, 2, 1]],
    par: 3,
  },
  {
    name: 'Zigzag',
    rings: [
      { x: 0, y: 0, rot: 2, pins: [6] },
      { x: 1, y: 1, rot: 1 },
      { x: S + 1, y: 1, rot: 6 },
    ],
    links: [[0, 1, true], [1, 2, true]],
    couples: [[0, 2, -1]],
    par: 3,
  },
  {
    name: 'Bolted',
    hint: 'The grey ring is bolted and jams its gear until it slides free.',
    rings: [
      { x: 0, y: 0, rot: 0, kind: 'bolted' },
      { x: S, y: 0, rot: 1 },
      { x: 0, y: G, rot: 2, pins: [0] },
    ],
    links: [[0, 1]],
    couples: [[0, 2, 1]],
    par: 2,
  },
  {
    name: 'Nest & Gear',
    rings: [
      { x: 0, y: 0, rot: 1, pins: [3], tab: 0 },
      { x: 0, y: 0, small: true, rot: 2 },
      { x: G, y: 0, rot: 7, pins: [3] },
    ],
    couples: [[1, 2, -1]],
    par: 3,
  },
  {
    name: 'Twin Nests',
    rings: [
      { x: 0, y: 0, rot: 5, pins: [4], tab: 1 },
      { x: 0, y: 0, small: true, rot: 0 },
      { x: G, y: 0, rot: 7, pins: [0], tab: 4 },
      { x: G, y: 0, small: true, rot: 0 },
    ],
    couples: [[1, 3, -1], [0, 2, 1]],
    par: 3,
  },
  {
    name: 'Arch',
    rings: [
      { x: 0, y: 0, rot: 7, pins: [6] },
      { x: 1, y: 1, rot: 1 },
      { x: S + 1, y: 1, rot: 7 },
      { x: S + 2, y: 0, rot: 7 },
    ],
    links: [[0, 1], [1, 2, true], [2, 3, true]],
    couples: [[0, 3, 1]],
    par: 4,
  },
  {
    name: 'Ladder',
    rings: [
      { x: 0, y: 0, rot: 0, pins: [7] },
      { x: S, y: 0, rot: 3 },
      { x: 0, y: G, rot: 5 },
      { x: S, y: G, rot: 3, pins: [1] },
    ],
    links: [[0, 1], [2, 3]],
    couples: [[0, 3, -1], [1, 2, 1]],
    par: 4,
  },
  {
    name: 'Long Chain',
    rings: [
      { x: 0, y: 0, rot: 2, pins: [7] },
      { x: S, y: 0, rot: 2 },
      { x: 2 * S, y: 0, rot: 1 },
      { x: 3 * S, y: 0, rot: 3 },
    ],
    links: [[0, 1], [1, 2, true], [2, 3, true]],
    couples: [[0, 3, -1]],
    par: 4,
  },
  {
    name: 'Driven Chain',
    rings: [
      { x: 0, y: 0, rot: 0 },
      { x: S, y: 0, rot: 5, kind: 'driven' },
      { x: 2 * S, y: 0, rot: 6, pins: [0] },
      { x: S, y: G, rot: 3, pins: [5] },
    ],
    links: [[0, 1], [1, 2, true]],
    couples: [[1, 3, -1]],
    par: 4,
  },
  {
    name: 'Jammed',
    rings: [
      { x: 0, y: 0, rot: 6 },
      { x: S, y: 0, rot: 4, kind: 'bolted' },
      { x: 2 * S, y: 0, rot: 7 },
      { x: 0, y: G, rot: 1, pins: [3] },
      { x: 2 * S, y: G, rot: 6, pins: [7] },
    ],
    links: [[0, 1, true], [1, 2, true]],
    couples: [[1, 3, 1], [1, 4, -1]],
    par: 4,
  },
  {
    name: 'Pendant',
    rings: [
      { x: 0, y: 0, rot: 0 },
      { x: 1, y: 1, rot: 7 },
      { x: S + 1, y: 1, rot: 3 },
      { x: S + 2, y: 0, rot: 0, pins: [1] },
      { x: 1 + S / 2, y: 1 + G, rot: 3, pins: [0] },
    ],
    links: [[0, 1, true], [1, 2, true], [2, 3, true]],
    couples: [[0, 4, 1], [3, 4, -1]],
    par: 5,
  },
  {
    name: 'Clockwork',
    rings: [
      { x: 0, y: 0, rot: 3 },
      { x: S, y: 0, rot: 2 },
      { x: 2 * S, y: 0, rot: 7, pins: [4] },
      { x: S, y: G, rot: 3, pins: [5], tab: 7 },
      { x: S, y: G, small: true, rot: 6 },
    ],
    links: [[0, 1, true], [1, 2, true]],
    couples: [[0, 3, 1], [2, 4, -1]],
    par: 5,
  },
  {
    name: 'Nest Chain',
    rings: [
      { x: 0, y: 0, rot: 2 },
      { x: S, y: 0, rot: 5 },
      { x: 2 * S, y: 0, rot: 6, pins: [1], kind: 'driven' },
      { x: S, y: G, rot: 1, pins: [0], tab: 0 },
      { x: S, y: G, small: true, rot: 0 },
    ],
    links: [[0, 1, true], [1, 2, true]],
    couples: [[4, 2, 1], [3, 0, -1]],
    par: 5,
  },
  {
    name: 'Two Chains',
    rings: [
      { x: 0, y: 0, rot: 7 },
      { x: S, y: 0, rot: 5, pins: [0] },
      { x: 2 * S, y: 0, rot: 1 },
      { x: 0, y: G, rot: 4 },
      { x: S, y: G, rot: 1, pins: [0] },
      { x: 2 * S, y: G, rot: 6 },
    ],
    links: [[0, 1, true], [1, 2, true], [3, 4, true], [4, 5]],
    couples: [[0, 5, -1], [2, 3, 1]],
    par: 6,
  },
  {
    name: 'Gearbox',
    rings: [
      { x: 0, y: 0, rot: 2, gap: 2, pins: [5, 6], tab: 0 },
      { x: 0, y: 0, small: true, rot: 3 },
      { x: G, y: 0, rot: 1, pins: [2], tab: 0 },
      { x: G, y: 0, small: true, rot: 0 },
      { x: 0, y: G, rot: 5 },
      { x: S, y: G, rot: 7, pins: [4] },
    ],
    links: [[4, 5, true]],
    couples: [[1, 2, 1], [3, 4, -1], [0, 5, 1]],
    par: 5,
  },
  {
    name: 'Grand Finale',
    rings: [
      { x: 0, y: 0, rot: 3 },
      { x: 1, y: 1, rot: 2, kind: 'driven' },
      { x: S + 1, y: 1, rot: 6 },
      { x: S + 2, y: 0, rot: 7, pins: [2] },
      { x: 1 + S / 2, y: 1 + G, rot: 1, pins: [4], tab: 3 },
      { x: 1 + S / 2, y: 1 + G, small: true, rot: 6 },
    ],
    links: [[0, 1], [1, 2], [2, 3, true]],
    couples: [[0, 5, 1], [3, 4, -1], [1, 2, -1]],
    par: 5,
  },
];
