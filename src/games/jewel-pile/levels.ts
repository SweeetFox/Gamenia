import { ART_COLOR_NAMES, ART_PALETTE } from './art';
import type { LevelDef } from './logic';

/**
 * Jewel Pile Match — 20 large pixel-art figures (24×24 … 32×32, original art from art.ts).
 * Every figure is split into piles; every pile starts in a wrong colour (see logic.ts → buildLevel).
 * `par` is the move count of the constructive solver, proved by verify.ts.
 *
 * Escalation: more (smaller) piles, fewer direct 2-swaps (longer colour cycles), impostor colours whose
 * true gems wait in the tray / supply, decoy gems, and trays sized exactly to what the level needs.
 */

export const PALETTE: Record<string, string> = ART_PALETTE;
export const COLOR_NAMES: Record<string, string> = ART_COLOR_NAMES;

const B = (wand: number, brush: number, magnet: number) => ({ wand, brush, magnet });

export const LEVELS: LevelDef[] = [
  { name: 'Hot-Air Balloon', figure: 'balloon', seed: 101, pileMax: 20, pairs: 0.85, tray: 4, par: 20, boosters: B(3, 3, 1), hint: 'Tap a pile, then the pile whose colour it holds — they swap!' },
  { name: 'Little Sailboat', figure: 'sailboat', seed: 202, pileMax: 20, pairs: 0.8, tray: 4, par: 26, boosters: B(3, 3, 1), hint: 'The tiny dot on a pile shows the colour it wants.' },
  { name: 'Clownfish', figure: 'fish', seed: 313, pileMax: 18, pairs: 0.75, impTray: 2, tray: 4, par: 27, boosters: B(3, 3, 1), hint: 'Gems in the tray: tap one, then the pile that needs it.' },
  { name: 'Lighthouse', figure: 'lighthouse', seed: 404, pileMax: 16, pairs: 0.7, impSupply: 2, tray: 4, par: 30, boosters: B(3, 3, 2), hint: 'Supply gems push the wrong colour into your tray.' },
  { name: 'Ladybug', figure: 'ladybug', seed: 505, pileMax: 16, pairs: 0.7, impTray: 1, impSupply: 2, tray: 4, par: 34, boosters: B(3, 3, 2) },
  { name: 'Moon Rocket', figure: 'rocket', seed: 606, pileMax: 14, pairs: 0.65, impSupply: 2, decoySupply: ['purple1'], tray: 3, par: 33, boosters: B(3, 3, 2), hint: 'Not every supply gem is needed — decoys waste tray space!' },
  { name: 'Clever Fox', figure: 'fox', seed: 707, pileMax: 12, pairs: 0.6, impTray: 2, decoyTray: ['teal1'], tray: 3, par: 36, boosters: B(3, 2, 2) },
  { name: 'Ringed Planet', figure: 'planet', seed: 808, pileMax: 12, pairs: 0.6, impSupply: 3, decoySupply: ['red1'], tray: 4, par: 39, boosters: B(3, 2, 2) },
  { name: 'Sea Turtle', figure: 'turtle', seed: 909, pileMax: 12, pairs: 0.55, impTray: 1, impSupply: 2, decoySupply: ['pink1'], tray: 3, par: 45, boosters: B(2, 2, 2) },
  { name: 'Royal Crest', figure: 'shield', seed: 1010, pileMax: 12, pairs: 0.55, impSupply: 3, decoyTray: ['green1'], tray: 4, par: 44, boosters: B(2, 2, 2) },
  { name: 'Happy Whale', figure: 'whale', seed: 1111, pileMax: 12, pairs: 0.5, impTray: 2, impSupply: 1, decoySupply: ['yellow1'], tray: 3, par: 48, boosters: B(2, 2, 2) },
  { name: 'Mushroom Cottage', figure: 'mushroom', seed: 1212, pileMax: 12, pairs: 0.5, impSupply: 3, decoyTray: ['purple1'], decoySupply: ['teal0'], tray: 4, par: 47, boosters: B(2, 2, 2) },
  { name: 'Penguin Pal', figure: 'penguin', seed: 1313, pileMax: 10, pairs: 0.5, impTray: 2, impSupply: 2, decoySupply: ['green1'], tray: 4, par: 49, boosters: B(2, 2, 2) },
  { name: 'Pond Frog', figure: 'frog', seed: 1414, pileMax: 12, pairs: 0.45, impSupply: 3, decoySupply: ['orange1', 'blue1'], tray: 3, par: 50, boosters: B(2, 2, 2), hint: 'The tray is sized exactly — every slot counts.' },
  { name: 'Party Cupcake', figure: 'cupcake', seed: 1515, pileMax: 10, pairs: 0.45, impTray: 1, impSupply: 3, decoyTray: ['slate1'], tray: 5, par: 54, boosters: B(2, 2, 2) },
  { name: 'Strawberry', figure: 'strawberry', seed: 1616, pileMax: 12, pairs: 0.4, impSupply: 4, decoySupply: ['blue1'], tray: 4, par: 57, boosters: B(2, 2, 2) },
  { name: 'Ginger Cat', figure: 'cat', seed: 1717, pileMax: 10, pairs: 0.4, impTray: 2, impSupply: 2, decoyTray: ['blue1'], decoySupply: ['purple0'], tray: 5, par: 57, boosters: B(2, 2, 2) },
  { name: 'Night Owl', figure: 'owl', seed: 1818, pileMax: 9, pairs: 0.35, impSupply: 4, decoySupply: ['teal1', 'pink1'], tray: 4, par: 66, boosters: B(2, 2, 2) },
  { name: 'Butterfly', figure: 'butterfly', seed: 1919, pileMax: 9, pairs: 0.35, impTray: 2, impSupply: 3, decoySupply: ['green1'], tray: 5, par: 68, boosters: B(2, 2, 2) },
  { name: 'Robo Buddy', figure: 'robot', seed: 2020, pileMax: 8, pairs: 0.3, impTray: 2, impSupply: 3, decoyTray: ['pink1'], decoySupply: ['orange0'], tray: 6, par: 74, boosters: B(2, 2, 2) },
];
