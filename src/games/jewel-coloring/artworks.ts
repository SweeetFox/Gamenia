/**
 * Jewel Coloring artworks — original pixel mosaics for the diamond-painting game.
 *
 * Every cell is paintable: the background is a regular legend colour (always the `.` char), so a
 * finished artwork is a full grid of gems. Palette numbers are 1..N in legend order.
 * Pure data + helpers (no React) so it can be verified from a plain script.
 */

export type Category = 'animals' | 'gems' | 'fantasy' | 'food' | 'space';

export type LegendEntry = { ch: string; name: string; hex: string };

export type Artwork = {
  name: string;
  category: Category;
  emoji: string;
  rows: string[];
  /** Ordered legend: index i ↔ palette number i + 1. */
  legend: LegendEntry[];
};

export const LIMITS = { minSide: 10, maxWidth: 24, maxHeight: 24, minColors: 4, maxColors: 10 } as const;

const L = (ch: string, name: string, hex: string): LegendEntry => ({ ch, name, hex });

export const ARTWORKS: Artwork[] = [
  {
    name: 'Cat Face',
    category: 'animals',
    emoji: '🐱',
    rows: [
      '............',
      '.o........o.',
      '.oo......oo.',
      '.opo....opo.',
      '.oooooooooo.',
      'oooooooooooo',
      'ookkooookkoo',
      'ookkooookkoo',
      'kooooppooook',
      '.ooookkoooo.',
      '..oooooooo..',
      '....oooo....',
    ],
    legend: [L('.', 'Mint', '#CFEFE3'), L('o', 'Tangerine', '#F59E42'), L('k', 'Espresso', '#3B2F2F'), L('p', 'Blush', '#FF8FB1')],
  },
  {
    name: 'Diamond',
    category: 'gems',
    emoji: '💎',
    rows: [
      '.w..........',
      'www.........',
      '.w.aabbbc...',
      '..awabbbcc..',
      '.aaaabbbbcc.',
      '..abbbbccc..',
      '...abbbcc...',
      '....abcc....',
      '.....bc.....',
      '.....c....w.',
      '.........www',
      '..........w.',
    ],
    legend: [
      L('.', 'Mist', '#DCE6FA'),
      L('w', 'White', '#FFFFFF'),
      L('a', 'Ice', '#A7EEFF'),
      L('b', 'Sky', '#4FC3F7'),
      L('c', 'Ocean', '#1E88E5'),
    ],
  },
  {
    name: 'Strawberry',
    category: 'food',
    emoji: '🍓',
    rows: [
      '......g......',
      '....gg.gg....',
      '..rrgggggrr..',
      '.rrrrgggrrrr.',
      '.ryrrrrryrrr.',
      '.rrrrryrrrrd.',
      '.ryrrrrryrdd.',
      '..rrryrrrrd..',
      '..ryrrrryrd..',
      '...rrrryrd...',
      '....ryrrd....',
      '.....rrd.....',
      '......d......',
    ],
    legend: [
      L('.', 'Cream', '#FFF1DE'),
      L('g', 'Leaf', '#43A047'),
      L('r', 'Berry', '#E53935'),
      L('y', 'Seed', '#FFE082'),
      L('d', 'Wine', '#A61B1B'),
    ],
  },
  {
    name: 'Toadstool',
    category: 'fantasy',
    emoji: '🍄',
    rows: [
      '..............',
      '.....rrrr.....',
      '...rrwwrrrr...',
      '..rrrwwrrwwr..',
      '.rwwrrrrrwwrr.',
      '.rwwrrwwrrrrr.',
      'rrrrrrwwrrrwwr',
      'rrwwrrrrrrrwwr',
      '.rrrrrrrrrrrr.',
      '.....ssss.....',
      '.....ssss.....',
      '....ssssss....',
      'gg.gssssssg.gg',
      'gggggggggggggg',
    ],
    legend: [
      L('.', 'Sky', '#D6ECFB'),
      L('r', 'Ruby', '#E53935'),
      L('w', 'Pearl', '#FFFFFF'),
      L('s', 'Sand', '#FFE0B2'),
      L('g', 'Moss', '#66BB6A'),
    ],
  },
  {
    name: 'Cupcake',
    category: 'food',
    emoji: '🧁',
    rows: [
      '.......r.......',
      '......rrr......',
      '......rrr......',
      '....fffffff....',
      '...fffsffffff..',
      '..ffffffffsfff.',
      '..fsffffffffff.',
      '.ffffffsffffff.',
      '.fffffffffffsf.',
      '..bdbdbdbdbdb..',
      '..bdbdbdbdbdb..',
      '..bdbdbdbdbdb..',
      '...bdbdbdbdb...',
      '...bdbdbdbdb...',
      '...ddddddddd...',
    ],
    legend: [
      L('.', 'Pistachio', '#DFF2E0'),
      L('r', 'Raspberry', '#D81B60'),
      L('f', 'Frosting', '#F8BBD0'),
      L('s', 'Sprinkle', '#FFD740'),
      L('b', 'Lagoon', '#4FC3F7'),
      L('d', 'Deep Sea', '#0277BD'),
    ],
  },
  {
    name: 'Ice Cream',
    category: 'food',
    emoji: '🍦',
    rows: [
      '.......c......',
      '......rr......',
      '.....rrrr.....',
      '....pprrpp....',
      '...pppppppp...',
      '..pppcpppppp..',
      '..ppppppcppp..',
      '.pcpppppppppp.',
      '.cccppccccppc.',
      '.cccccccccccc.',
      '..yoyoyoyoyo..',
      '..oyoyoyoyoy..',
      '...yoyoyoyo...',
      '...oyoyoyoy...',
      '....yoyoyo....',
      '.....oyoy.....',
      '......yo......',
      '.......o......',
    ],
    legend: [
      L('.', 'Candy', '#FDE4F0'),
      L('c', 'Cocoa', '#6D4C41'),
      L('r', 'Cherry', '#E53935'),
      L('p', 'Bubblegum', '#FF80AB'),
      L('y', 'Waffle', '#F4B860'),
      L('o', 'Toast', '#C98A3A'),
    ],
  },
  {
    name: 'Magic Potion',
    category: 'fantasy',
    emoji: '🧪',
    rows: [
      '..y.............',
      '.yyy..cccc...y..',
      '..y...cccc......',
      '.....gggggg.....',
      '......gllg......',
      '......gllg......',
      '.....gllllg.....',
      '....gllllllg....',
      '...gppppppwpg...',
      '..gpppplpppwpg..',
      '..gppppppppppg..',
      '..gpplpppppppg..',
      '..gpppppplpppg..',
      '...gppppppppg...',
      '....gggggggg....',
      '.y............y.',
    ],
    legend: [
      L('.', 'Midnight', '#2B2140'),
      L('y', 'Starlight', '#FFD54F'),
      L('c', 'Cork', '#A1887F'),
      L('g', 'Glass', '#B0BEC5'),
      L('l', 'Lilac', '#E1BEE7'),
      L('p', 'Amethyst', '#AB47BC'),
      L('w', 'Glint', '#FFFFFF'),
    ],
  },
  {
    name: 'Fox',
    category: 'animals',
    emoji: '🦊',
    rows: [
      '................',
      '.d............d.',
      '.dd..........dd.',
      '.dpd........dpd.',
      '.dppo......oppd.',
      '.oppooooooooppo.',
      '.oooooooooooooo.',
      'oooooooooooooooo',
      'oooakooooookaooo',
      'oookkooooookkooo',
      'wwooooooooooooww',
      '.wwwoookkooowww.',
      '..wwwwwwwwwwww..',
      '...wwwwwwwwww...',
      '.....wwwwww.....',
      '................',
    ],
    legend: [
      L('.', 'Glacier', '#D7F3F7'),
      L('d', 'Rust', '#BF360C'),
      L('p', 'Petal', '#F8BBD0'),
      L('o', 'Ember', '#F57C00'),
      L('a', 'Amber', '#FFC107'),
      L('k', 'Onyx', '#212121'),
      L('w', 'Snow', '#FFFFFF'),
    ],
  },
  {
    name: 'Royal Crown',
    category: 'gems',
    emoji: '👑',
    rows: [
      '.................',
      '........w........',
      '.......www.......',
      '..w.....y.....w..',
      '.www...yry...www.',
      '..y....yyy....y..',
      '.yry...yyy...yry.',
      '.yyy..yyyyy..yyy.',
      '.yyyy.yyyyy.yyyy.',
      '.yyyyyyyyyyyyyyy.',
      '.yyyyyyyyyyyyyyy.',
      '.ooooooooooooooo.',
      '.oybyygyrygyybyo.',
      '.oybyygyrygyybyo.',
      '.ooooooooooooooo.',
      '.................',
      '.................',
    ],
    legend: [
      L('.', 'Lavender', '#E6DEF4'),
      L('w', 'Twinkle', '#FFFFFF'),
      L('y', 'Gold', '#FFC107'),
      L('r', 'Ruby', '#E53935'),
      L('o', 'Bronze', '#E08600'),
      L('b', 'Sapphire', '#1E88E5'),
      L('g', 'Emerald', '#2EA043'),
    ],
  },
  {
    name: 'Rocket',
    category: 'space',
    emoji: '🚀',
    rows: [
      's.......rr........',
      '.......rrrr.....s.',
      '.......rrrr.......',
      '......wwwwww......',
      '......wwwwgg......',
      '.s....wwbbgg......',
      '......wbbbbg......',
      '......wwbbgg......',
      '......wwwwgg......',
      '......wwwwgg....s.',
      '.....rwwwwggr.....',
      '....rrwwwwggrr....',
      '...rrrwwwwggrrr...',
      '...rr.gggggg.rr...',
      '.......ffff.......',
      '.......fyyf.......',
      '........yy........',
      '..s.....f.......s.',
    ],
    legend: [
      L('.', 'Night', '#1A237E'),
      L('s', 'Star', '#FFF59D'),
      L('r', 'Scarlet', '#E53935'),
      L('w', 'Silver', '#ECEFF1'),
      L('g', 'Steel', '#90A4AE'),
      L('b', 'Porthole', '#4FC3F7'),
      L('f', 'Flame', '#FF9800'),
      L('y', 'Spark', '#FFEB3B'),
    ],
  },
  {
    name: 'Ringed Planet',
    category: 'space',
    emoji: '🪐',
    rows: [
      's........s........',
      '..............mm..',
      '.....s........mm..',
      '.......pppp.......',
      '.....pllpppp......',
      '....pllppppppd....',
      '...plpppppppppd...',
      '...pppppppppppd...',
      'rr.pppppppppppd.rr',
      '.orrrrrrrrrrrrrro.',
      '..oooooooooooooo..',
      '...dpppppppppdd...',
      '....dddppppddd....',
      '.....dddddddd.....',
      '..................',
      '..s...........s...',
      '.........s........',
      '..................',
    ],
    legend: [
      L('.', 'Deep Space', '#0D1B3E'),
      L('s', 'Starlight', '#FFFFFF'),
      L('m', 'Moon', '#B0BEC5'),
      L('p', 'Violet', '#7E57C2'),
      L('l', 'Haze', '#B39DDB'),
      L('d', 'Indigo', '#4527A0'),
      L('r', 'Apricot', '#FFB74D'),
      L('o', 'Copper', '#E65100'),
    ],
  },
  {
    name: 'Happy Whale',
    category: 'animals',
    emoji: '🐳',
    rows: [
      '.....s.s.s.........',
      '......sss..........',
      '.......s...........',
      '.....bbbbbbb.......',
      '...bbbbbbbbbbb.....',
      '..bbbbbbbbbbbbb....',
      '.bbbbkbbbbbbbbbb..d',
      '.bbbbbbbbbbbbbbb.dd',
      'bpbbbbbbbbbbbbbbddd',
      'bbbbbbbbbbbbbbbbdd.',
      'wwwwbbbbbbbbbbbbd..',
      '.wwwwwwwbbbbbbbd...',
      '..wwwwwwwwwwddd....',
      '....ddddddddd......',
      '...................',
      '.vv....vv....vv....',
      'v..vvvv..vvvv..vvvv',
      '...................',
      'vv....vv....vv....v',
    ],
    legend: [
      L('.', 'Shallows', '#B3E5FC'),
      L('s', 'Spray', '#FFFFFF'),
      L('b', 'Cobalt', '#1E88E5'),
      L('k', 'Ink', '#0B1F3A'),
      L('d', 'Navy', '#0D47A1'),
      L('p', 'Rose', '#F48FB1'),
      L('w', 'Foam', '#E3F2FD'),
      L('v', 'Wave', '#4FC3F7'),
    ],
  },
  {
    name: 'Dragon Egg',
    category: 'fantasy',
    emoji: '🥚',
    rows: [
      '....................',
      '........eeee........',
      '......elleeeee......',
      '.....elleeeseee.....',
      '....elleesseeeee....',
      '....eleeeeeeeeed....',
      '...eleeeeeeceeedd...',
      '...eeesseeeeceeed...',
      '..eeeesseeecceeedd..',
      '..eeeeeeeeceeeseed..',
      '..eeseeeeceeessedd..',
      '..eesseeeceeeeeedd..',
      '...eeeeeeeeeseedd...',
      '...deeeeeeeeeeddd...',
      '.nn.ddeeeeeeeedd.nn.',
      'nnnnmddddddddddmnnnn',
      'mnnnnmnnnnnnnnmnnnnm',
      '.mmnnnnmmmmmmnnnnmm.',
      '...f..mmmmmmmm..f...',
      '..fff..........fff..',
    ],
    legend: [
      L('.', 'Cavern', '#2E1F3F'),
      L('e', 'Jade', '#66BB6A'),
      L('l', 'Celadon', '#B9E2BB'),
      L('s', 'Gilded', '#FFCA28'),
      L('c', 'Crack', '#14301A'),
      L('d', 'Forest', '#2E7D32'),
      L('n', 'Twig', '#A1887F'),
      L('m', 'Bark', '#5D4037'),
      L('f', 'Ember', '#FF7043'),
    ],
  },
  {
    name: 'Unicorn',
    category: 'fantasy',
    emoji: '🦄',
    rows: [
      '.....h...............',
      '.....hh..............',
      '......hh.............',
      '......hhh...g........',
      '.......hh..gwg.......',
      '.......ggggwwgrr.....',
      '......gwwwwwwwrrv....',
      '.....gwwwwwwwwwrvvb..',
      '....gwwkkwwwwwwrrvbb.',
      '...gwwwkkwwwwwwwrvvb.',
      '..gwwwwwwwwwwwwwrrvbb',
      '.gwwwwwwwwwwwwwwwrvvb',
      'gwwwwwwppwwwwwwwwrrvb',
      'gwgwwwwwwwwwwwwwwrvvb',
      '.gwwwwwwgwwwwwwwwrrvb',
      '..gggggg.gwwwwwwwwrvb',
      '..........gwwwwwwwrvb',
      '..........gwwwwwwwwrv',
      '...........gwwwwwwwwr',
      '...........gwwwwwwwww',
      '...........ggggggggg.',
    ],
    legend: [
      L('.', 'Cloud', '#DDF1FC'),
      L('h', 'Gold Horn', '#FFD54F'),
      L('g', 'Pewter', '#9EADB8'),
      L('w', 'Ivory', '#FFFFFF'),
      L('r', 'Flamingo', '#F06292'),
      L('v', 'Orchid', '#BA68C8'),
      L('b', 'Azure', '#4FC3F7'),
      L('k', 'Charcoal', '#263238'),
      L('p', 'Peony', '#F8BBD0'),
    ],
  },
  {
    name: 'Astronaut',
    category: 'space',
    emoji: '👩‍🚀',
    rows: [
      's.........s.........s.',
      '.......wwwwwwww.......',
      '.s...wwwwwwwwwwgg.....',
      '....wwwwwwwwwwwwgg..s.',
      '...wwwvvvvvvvvvvwgg...',
      '..wwvvcvvvvvvvvvvwgg..',
      '..wvvccvvvvvvvvvvvwg..',
      '.wwvccvvvvvvvvvvvvwgg.',
      '.wwvcvvvvvvvvvvvvvwgg.',
      '.wwvvvvvvvvvvvvvvvwgg.',
      '.wwvvvvvvvvvvvvvpvwgg.',
      '.wwvvvvvvvvvvvvpvvwgg.',
      '.wwvvvvvvvvvvvvvvvwgg.',
      '.wwwvvvvvvvvvvvvvwwgg.',
      '..wwwvvvvvvvvvvvwwgg..',
      '..wrwwwwwwwwwwwwwwgg..',
      '...wwwwwwwwwwwwwggg...',
      '....dddddddddddddd....',
      '...gddddddddddddddg...',
      '.wwoowwwwwggggwwwwrww.',
      'wwwoowwwwwggggwwwwwwgg',
      'wwwwwwwwwwggggwwwwwwgg',
    ],
    legend: [
      L('.', 'Cosmos', '#0B1026'),
      L('s', 'Starlight', '#FFF9C4'),
      L('w', 'Moonwhite', '#ECEFF1'),
      L('g', 'Ash', '#90A4AE'),
      L('v', 'Visor', '#283593'),
      L('c', 'Glare', '#4DD0E1'),
      L('p', 'Nebula', '#F48FB1'),
      L('r', 'Signal', '#E53935'),
      L('d', 'Gunmetal', '#546E7A'),
      L('o', 'Mission', '#FF7043'),
    ],
  },
];

/* ------------------------------------------------------------------ */
/* Runtime helpers                                                     */
/* ------------------------------------------------------------------ */

export type BuiltArt = {
  w: number;
  h: number;
  n: number;
  /** Colour index (0-based palette slot) per cell, row-major. */
  cells: Uint8Array;
  /** Cell indices for each colour. */
  byColor: number[][];
  colors: string[];
  names: string[];
};

export function buildArt(a: Artwork): BuiltArt {
  const h = a.rows.length;
  const w = a.rows[0].length;
  const idx = new Map(a.legend.map((l, i) => [l.ch, i]));
  const cells = new Uint8Array(w * h);
  const byColor: number[][] = a.legend.map(() => []);
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const k = idx.get(a.rows[r][c]) ?? 0;
      const i = r * w + c;
      cells[i] = k;
      byColor[k].push(i);
    }
  }
  return { w, h, n: w * h, cells, byColor, colors: a.legend.map((l) => l.hex), names: a.legend.map((l) => l.name) };
}

/** Painted bitset ↔ compact hex string (4 cells per char). */
export function encodePainted(p: Uint8Array): string {
  let s = '';
  for (let i = 0; i < p.length; i += 4) {
    const v = (p[i] ? 8 : 0) | (p[i + 1] ? 4 : 0) | (p[i + 2] ? 2 : 0) | (p[i + 3] ? 1 : 0);
    s += v.toString(16);
  }
  return s.replace(/0+$/, '');
}

export function decodePainted(s: string | undefined, n: number): Uint8Array {
  const p = new Uint8Array(n);
  if (!s) return p;
  for (let k = 0; k < s.length; k++) {
    const v = parseInt(s[k], 16);
    if (Number.isNaN(v)) continue;
    for (let b = 0; b < 4; b++) {
      const i = k * 4 + b;
      if (i < n && v & (8 >> b)) p[i] = 1;
    }
  }
  return p;
}
