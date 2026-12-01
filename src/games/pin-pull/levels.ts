import type { Handle, LevelDef, PinDef, Rect } from './physics';

/**
 * Dungeon layout (world 100 × 150, y down):
 *  - stone frame 5 units thick, interior 5..95 × 5..145
 *  - a stone slab at y 70–76 splits the UPPER compartment from the LOWER chambers
 *  - gaps in the slab are plugged by horizontal pins; lower chambers are split by vertical pins
 * Pins extend through the outer walls so their gold ring handles sit outside the box.
 */
const SLAB_Y = 70;
const frame = (): Rect[] => [
  { x: 0, y: 0, w: 5, h: 150 },
  { x: 95, y: 0, w: 5, h: 150 },
  { x: 0, y: 0, w: 100, h: 5 },
  { x: 0, y: 145, w: 100, h: 5 },
];
const slab = (x0: number, x1: number): Rect => ({ x: x0, y: SLAB_Y, w: x1 - x0, h: 6 });
const wall = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });
/** Horizontal pin plugging a slab gap (or a shelf at another height). */
const hpin = (id: string, x0: number, x1: number, handle: Handle, y = SLAB_Y): PinDef => ({ id, x: x0, y, w: x1 - x0, h: 5, handle });
/** Vertical gate pin dropping from the slab down to a floor at `floorY`. */
const vpin = (id: string, cx: number, floorY = 145): PinDef => ({ id, x: cx - 1.5, y: 66, w: 3, h: floorY - 66, handle: 'top' });

const TORCHES = [
  { x: 12, y: 24 },
  { x: 88, y: 24 },
  { x: 50, y: 92 },
];

export const LEVELS: LevelDef[] = [
  {
    // The classic: boulder above the beast, hero left, gems right.
    name: 'The Classic',
    hint: 'Drop the boulder on the beast before opening the gates.',
    walls: [...frame(), slab(5, 35), slab(65, 95)],
    pins: [hpin('C', 35, 100, 'right'), vpin('A', 34.5), vpin('B', 64.5)],
    bodies: [
      { kind: 'boulder', x: 43, y: 56 },
      { kind: 'monster', x: 43, y: 133 },
      { kind: 'hero', x: 16, y: 129 },
      { kind: 'gold', x: 72, y: 136 },
    ],
    torches: TORCHES,
    hintPin: 'C',
  },
  {
    name: 'Lava Moat',
    hint: 'A boulder cools lava into a bridge of rock.',
    walls: [...frame(), wall(5, 131, 30, 14), wall(65, 131, 30, 14), slab(65, 95), wall(35, 5, 2, 65)],
    lava: [{ x: 35, y: 131, w: 30, h: 14 }],
    pins: [hpin('D', 0, 35, 'left'), hpin('C', 37, 100, 'right'), vpin('A', 34.5, 131)],
    bodies: [
      { kind: 'hero', x: 15, y: 115 },
      { kind: 'gold', x: 73, y: 122 },
      { kind: 'boulder', x: 44, y: 56 },
      { kind: 'boulder', x: 13, y: 56 },
    ],
    torches: [{ x: 20, y: 24 }, { x: 80, y: 24 }, { x: 80, y: 95 }],
  },
  {
    name: 'Two Beasts',
    hint: 'One beast is enough. Keep the other caged.',
    walls: [...frame(), slab(5, 35), wall(64, 5, 2, 65)],
    pins: [hpin('C', 0, 64, 'left'), hpin('E', 64, 100, 'right'), vpin('A', 34.5), vpin('B', 64.5)],
    bodies: [
      { kind: 'boulder', x: 43, y: 56 },
      { kind: 'monster', x: 43, y: 133 },
      { kind: 'hero', x: 16, y: 129 },
      { kind: 'gold', x: 72, y: 136 },
      { kind: 'monster', x: 73, y: 58 },
    ],
    torches: [{ x: 20, y: 24 }, { x: 80, y: 30 }, { x: 50, y: 92 }],
  },
  {
    name: 'Golden Rain',
    hint: 'Gems melt in lava. Plan their landing.',
    walls: [...frame(), wall(50, 131, 45, 14), wall(25, 5, 2, 65), wall(50, 5, 2, 65)],
    lava: [{ x: 5, y: 131, w: 45, h: 14 }],
    pins: [hpin('R', 0, 25, 'left'), hpin('G', 27, 50, 'top'), hpin('M', 52, 100, 'right')],
    bodies: [
      { kind: 'boulder', x: 8, y: 56 },
      { kind: 'gold', x: 30, y: 61 },
      { kind: 'monster', x: 65, y: 58 },
      { kind: 'hero', x: 72, y: 115 },
    ],
    torches: [{ x: 38, y: 24 }, { x: 74, y: 24 }, { x: 88, y: 96 }],
  },
  {
    name: 'The Chute',
    hint: 'Three pins, one safe order.',
    walls: [...frame(), wall(35, 131, 60, 14), slab(35, 50), slab(70, 95), wall(19, 5, 2, 65)],
    lava: [{ x: 5, y: 131, w: 30, h: 14 }],
    pins: [hpin('H', 0, 19, 'left'), hpin('P', 21, 36, 'right', 40), hpin('Q', 50, 70, 'top')],
    bodies: [
      { kind: 'hero', x: 8, y: 54 },
      { kind: 'boulder', x: 21, y: 26 },
      { kind: 'boulder', x: 53, y: 56 },
      { kind: 'monster', x: 53, y: 119 },
      { kind: 'gold', x: 78, y: 122 },
    ],
    torches: [{ x: 60, y: 24 }, { x: 86, y: 24 }, { x: 86, y: 96 }],
  },
  {
    name: 'Bridge Builder',
    hint: 'Fill the gap before you go.',
    walls: [...frame(), wall(5, 120, 35, 25), wall(54, 120, 41, 25), wall(40, 134, 14, 11), slab(5, 35), wall(60, 5, 2, 65)],
    pins: [hpin('B', 0, 60, 'left'), hpin('C', 62, 100, 'right'), vpin('A', 34.5, 120)],
    bodies: [
      { kind: 'boulder', x: 40, y: 56 },
      { kind: 'monster', x: 72, y: 58 },
      { kind: 'hero', x: 15, y: 104 },
      { kind: 'gold', x: 74, y: 111 },
    ],
    torches: [{ x: 20, y: 24 }, { x: 80, y: 30 }, { x: 20, y: 92 }],
  },
  {
    name: 'Double Trouble',
    hint: 'Some pins are better left alone.',
    walls: [...frame(), wall(35, 131, 60, 14), slab(35, 40), slab(66, 95), wall(19, 5, 2, 65)],
    lava: [{ x: 5, y: 131, w: 30, h: 14 }],
    pins: [
      hpin('H', 0, 19, 'left'),
      hpin('P', 21, 36, 'right', 40),
      hpin('S', 40, 66, 'top', 30),
      hpin('Q', 40, 66, 'top'),
      vpin('E', 79.5, 131),
    ],
    bodies: [
      { kind: 'hero', x: 8, y: 54 },
      { kind: 'boulder', x: 21, y: 26 },
      { kind: 'boulder', x: 46, y: 16 },
      { kind: 'monster', x: 46, y: 119 },
      { kind: 'gold', x: 61, y: 122 },
      { kind: 'monster', x: 81, y: 119 },
    ],
    torches: [{ x: 80, y: 24 }, { x: 88, y: 50 }, { x: 52, y: 92 }],
  },
  {
    name: 'Last Stand',
    hint: 'Beast, lava, gate. In that order?',
    walls: [...frame(), wall(5, 120, 35, 25), wall(54, 120, 41, 25), wall(40, 134, 14, 11), slab(5, 35), wall(60, 5, 2, 65)],
    lava: [{ x: 40, y: 120, w: 14, h: 14 }],
    pins: [hpin('B', 0, 60, 'left'), hpin('C', 62, 100, 'right'), vpin('A', 34.5, 120)],
    bodies: [
      { kind: 'boulder', x: 40, y: 56 },
      { kind: 'boulder', x: 62, y: 56 },
      { kind: 'monster', x: 62, y: 108 },
      { kind: 'hero', x: 15, y: 104 },
      { kind: 'gold', x: 79, y: 111 },
    ],
    torches: [{ x: 20, y: 24 }, { x: 80, y: 24 }, { x: 20, y: 92 }],
  },
];
