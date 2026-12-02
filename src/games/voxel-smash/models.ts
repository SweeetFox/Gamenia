import { rng, shuffle } from '../../design/random';

/** Base face colors; top faces are lightened and right faces darkened when drawn. */
export const PALETTE: Record<string, string> = {
  orange: '#FF7A1A',
  white: '#F4F4F6',
  black: '#2B2D33',
  blue: '#2F6FE0',
  sky: '#8FD3FF',
  red: '#E23B3B',
  skin: '#FFC9A3',
  pink: '#FF7FA8',
  beige: '#F1DDB3',
  green: '#4CBF5A',
  dark: '#2E7D3A',
  yellow: '#FFD23F',
  brown: '#8B5A2B',
  lime: '#9BD14B',
};

/** x = column (left → right), y = depth (0 = front, facing the camera), z = height (0 = bottom). */
export type Voxel = { x: number; y: number; z: number; c: string };
export type Model = { name: string; emoji: string; w: number; h: number; depth: number; voxels: Voxel[] };

/**
 * Extrude a pixel sprite (rows top → bottom, one letter per color) `depth` cubes deep.
 * `inset` optionally recesses a letter's pixels by N cubes from the front, so the other
 * pixels stick out toward the camera (e.g. a beak or a base standing proud of the body).
 */
function sprite(
  name: string,
  emoji: string,
  depth: number,
  legend: Record<string, string>,
  rows: string[],
  inset: Record<string, number> = {},
): Model {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const voxels: Voxel[] = [];
  rows.forEach((row, ri) => {
    [...row].forEach((ch, x) => {
      const c = legend[ch];
      if (!c) return;
      for (let y = Math.min(inset[ch] ?? 0, depth - 1); y < depth; y++) voxels.push({ x, y, z: h - 1 - ri, c });
    });
  });
  return { name, emoji, w, h, depth, voxels };
}

export const MODELS: Model[] = [
  sprite('Clownfish', '🐠', 3, { O: 'orange', W: 'white', K: 'black' }, [
    '.....KKKK.......',
    '...KKOWKOKK...KK',
    '..KOOOWKOOOK.KOK',
    '.KOKOOWKOOWOKOOK',
    'KOOOOOWKOOWOOOOK',
    'KOOOOOWKOOWOOOOK',
    '.KOOOOWKOOWOKOOK',
    '..KOOOWKOOOK.KOK',
    '...KKOWKOKK...KK',
    '.....KKKK.......',
  ]),
  sprite('Toadstool', '🍄', 3, { R: 'red', W: 'white', E: 'beige', G: 'green' }, [
    '....RRRRRR....',
    '..RRWRRRRWRR..',
    '.RRWWRRRRRRRR.',
    'RRRRRRRWWRRRRR',
    'RWWRRRRWWRRWWR',
    'RRRRRRRRRRRRRR',
    '..EEEEEEEEEE..',
    '....EEEEEE....',
    '....EEEEEE....',
    '....EEEEEE....',
    '..GGEEEEEEGG..',
    'GGGGGGGGGGGGGG',
  ]),
  sprite('Strawberry', '🍓', 3, { R: 'red', Y: 'yellow', G: 'green', D: 'dark' }, [
    '.....DD.....',
    '...GGDDGG...',
    '..GGGGGGGG..',
    '.RRGRRRRGRR.',
    'RRYRRRYRRRYR',
    'RRRRYRRRRRRR',
    'RYRRRRRYRRYR',
    '.RRRYRRRRRR.',
    '.RRRRRRYRRR.',
    '..RYRRRRRR..',
    '...RRRYRR...',
    '....RRRR....',
    '.....RR.....',
  ]),
  sprite('Penguin', '🐧', 3, { K: 'black', W: 'white', O: 'orange' }, [
    '....KKKKK....',
    '...KKKKKKK...',
    '..KKWWKWWKK..',
    '..KWKWWWKWK..',
    '..KWWOOOWWK..',
    '.KKWWWOWWWKK.',
    'KKKWWWWWWWKKK',
    'KK.KWWWWWK.KK',
    'K..KWWWWWK..K',
    '...KWWWWWK...',
    '...KWWWWWK...',
    '...KKWWWKK...',
    '..OOO...OOO..',
  ]),
  sprite('Blue Whale', '🐋', 3, { B: 'blue', L: 'sky', W: 'white', K: 'black' }, [
    '...W.W..........',
    '....W...........',
    '...BBBBB........',
    '.BBBBBBBBB....BB',
    'BBBBBBBBBBB..BBB',
    'BWKBBBBBBBBBBBB.',
    'BBBBBBBBBBBBBB..',
    'LLLLLLLBBBBBB...',
    '.LLLLLLLLBB.....',
    '...LLLLL........',
  ]),
  sprite('Santa Face', '🎅', 3, { R: 'red', W: 'white', S: 'skin', K: 'black', P: 'pink' }, [
    '..........WW.',
    '.......RRRWW.',
    '.....RRRRR...',
    '...RRRRRRRR..',
    '..RRRRRRRRRR.',
    '.WWWWWWWWWWW.',
    '.WWWWWWWWWWW.',
    '.SSSSSSSSSSS.',
    '.SSKSSSSSKSS.',
    '.SPSSSSSSSPS.',
    '.WWSSPPPSSWW.',
    '.WWWWSSSWWWW.',
    '..WWWWWWWWW..',
    '...WWWWWWW...',
    '.....WWW.....',
  ]),
  sprite('Heart Gem', '💖', 3, { R: 'red', P: 'pink', W: 'white' }, [
    '..RRR...RRR..',
    '.RPPRR.RRRRR.',
    'RPWPRRRRRRRRR',
    'RPPRRRRRRRRRR',
    'RRRRRRRRRRRRR',
    '.RRRRRRRRRRR.',
    '..RRRRRRRRR..',
    '...RRRRRRR...',
    '....RRRRR....',
    '.....RRR.....',
    '......R......',
  ]),
  sprite('Ladybug', '🐞', 2, { R: 'red', K: 'black', W: 'white' }, [
    '.....K....K.....',
    '......K..K......',
    '.....KKKKKK.....',
    '....KWKKKKWK....',
    '...KKKKKKKKKK...',
    '..RRRRRKKRRRRR..',
    '.RRKKRRKKRRKKRR.',
    '.RRKKRRKKRRKKRR.',
    'RRRRRRRKKRRRRRRR',
    'RKKRRRRKKRRRRKKR',
    'RKKRRRRKKRRRRKKR',
    'RRRRRKKKKKKRRRRR',
    '.RRRRRRKKRRRRRR.',
    '..RRRRRKKRRRRR..',
    '...RRRRKKRRRR...',
    '.....RRKKRR.....',
  ]),
  sprite('Cactus', '🌵', 3, { G: 'green', D: 'dark', O: 'orange', P: 'pink' }, [
    '......PP......',
    '.....GGGG.....',
    '.....GDGG.....',
    '..G..GGDG.....',
    '.GDG.GGGG..G..',
    '.GGG.GDGG.GDG.',
    '.GGGGGGGG.GGG.',
    '..GGGGDGGGGGG.',
    '.....GGGGGGG..',
    '.....GDGG.....',
    '.....GGGG.....',
    '...OOOOOOOO...',
    '....OOOOOO....',
    '....OOOOOO....',
    '.....OOOO.....',
  ]),
  sprite('Watermelon', '🍉', 2, { R: 'red', K: 'black', W: 'white', G: 'green', D: 'dark' }, [
    'RRRRRRRRRRRRRRRRRR',
    'RRRKRRRRRKRRRRKRRR',
    'WRRRRRKRRRRRKRRRRW',
    'GWRRKRRRRRRRRRRRWG',
    'GWRRRRRRKRRRKRRWWG',
    '.GWWRRKRRRRRRRWWG.',
    '.GGWWWRRRRKRWWWGG.',
    '..GGGWWWWWWWWGGG..',
    '...DGGGGGGGGGGD...',
    '....DDDDDDDDDD....',
  ]),
  // Side-on duck floating on water: the water base stands one cube proud of the body.
  sprite(
    'Rubber Duck',
    '🦆',
    3,
    { Y: 'yellow', O: 'orange', K: 'black', W: 'white', S: 'sky' },
    [
      '.....YYYY.......',
      '....YYYYYY......',
      '...YYYKWYYY.....',
      '...YYYKKYYY.....',
      '.OOOYYYYYYY.....',
      'OOOOOYYYYYY.....',
      '.OOOYYYYYY......',
      '....YYYYYYY...YY',
      '..YYYYYYYYYYYYYY',
      '.YYYYYYYYYYYYYYY',
      '.YYYYYYYYYYYYYY.',
      '.YYYYYYYYYYYYYY.',
      '..YYYYYYYYYYYY..',
      '.SSSYYYYYYYYYSSS',
      'SSSSSSSSSSSSSSSS',
    ],
    { Y: 1, K: 1, W: 1 },
  ),
  sprite('Rocket', '🚀', 3, { R: 'red', W: 'white', S: 'sky', O: 'orange', Y: 'yellow' }, [
    '.......RR.......',
    '......RRRR......',
    '.....RRRRRR.....',
    '.....WWWWWW.....',
    '....WWWSSWWW....',
    '....WWSSSSWW....',
    '....WWSSSSWW....',
    '....WWWSSWWW....',
    '....WWWWWWWW....',
    '...RWWWWWWWWR...',
    '..RRWWWRRWWWRR..',
    '.RRRWWWRRWWWRRR.',
    '.RRR.WWWWWW.RRR.',
    '.RR...OOOO...RR.',
    '.....OYYYYO.....',
    '......OYYO......',
  ]),
  sprite('Ice Cream', '🍦', 3, { R: 'red', P: 'pink', W: 'white', E: 'beige', N: 'brown' }, [
    '......RR......',
    '.......R......',
    '....PPPPPP....',
    '...PWPPPPPPP..',
    '..PWPPPPPPPPP.',
    '..PPPPPPPPPPP.',
    '.PPPPPPPPPPPPP',
    '.PPPPPPPPPPPPP',
    '.EEEEEEEEEEEE.',
    '..ENEEENEEENE.',
    '..EENEEENEEE..',
    '...ENEEENEE...',
    '...EEENEEEE...',
    '....ENEEEN....',
    '.....EENE.....',
    '......NE......',
  ]),
  sprite('Owl', '🦉', 2, { N: 'brown', W: 'white', K: 'black', O: 'orange', E: 'beige' }, [
    '.NN..........NN.',
    '.NNN........NNN.',
    '.NNNNNNNNNNNNNN.',
    'NNWWWWNNNNWWWWNN',
    'NWWKKWWNNWWKKWWN',
    'NWWKKWWNNWWKKWWN',
    'NNWWWWNOONWWWWNN',
    'NNNNNNNOONNNNNNN',
    'NNNEEEENNEEEENNN',
    'NNEEEEEEEEEEEENN',
    'NNEENEEEEEENEENN',
    'NNEEEEEEEEEEEENN',
    '.NNEEENEENEEENN.',
    '..NNEEEEEEEENN..',
    '...NNNNNNNNNN...',
    '....OO....OO....',
  ]),
  sprite('Frog', '🐸', 3, { G: 'lime', D: 'green', W: 'white', K: 'black', R: 'red' }, [
    '..WWW......WWW..',
    '.WWKKW....WKKWW.',
    '.WWKKWGGGGWKKWW.',
    '..WWWGGGGGGWWW..',
    '..GGGGGGGGGGGG..',
    '.GGGGGGGGGGGGGG.',
    '.GGDGGGGGGGGDGG.',
    '.GGGDRRRRRRDGGG.',
    '..GGGDDDDDDGGG..',
    '...GGGGGGGGGG...',
    '..GGDGGGGGGDGG..',
    '.DDGG.GGGG.GGDD.',
    'DDDD........DDDD',
  ]),
];

export const POD_COUNT = 15;
export const COLUMNS = 5;
export const ROWS = 3;
export const DOCK_SIZE = 5;

export type Pod = { id: number; color: string; ammo: number };

export function colorCounts(model: Model) {
  const counts = new Map<string, number>();
  model.voxels.forEach((v) => counts.set(v.c, (counts.get(v.c) ?? 0) + 1));
  return counts;
}

/** Split a color's cube count into `k` pods: whole tens spread evenly, leftover units on the last pod. */
function splitAmmo(n: number, k: number): number[] {
  const tens = Math.floor(n / 10);
  if (tens < k) return Array.from({ length: k }, (_, i) => Math.floor(n / k) + (i < n % k ? 1 : 0));
  const out = Array.from({ length: k }, (_, i) => (Math.floor(tens / k) + (i < tens % k ? 1 : 0)) * 10);
  out[k - 1] += n % 10;
  return out;
}

/** Exactly 15 pods whose ammo per color sums to that color's cube count. */
export function makePods(model: Model): Pod[] {
  const counts = [...colorCounts(model)].sort((a, b) => b[1] - a[1]);
  const total = model.voxels.length;
  const k = counts.map(([, n]) => Math.max(1, Math.round((POD_COUNT * n) / total)));
  let sum = k.reduce((a, b) => a + b, 0);
  // Adjust the biggest colors until there are exactly 15 pods.
  for (let i = 0; sum !== POD_COUNT; i = (i + 1) % k.length) {
    if (sum > POD_COUNT && k[i] > 1) {
      k[i]--;
      sum--;
    } else if (sum < POD_COUNT && k[i] < counts[i][1]) {
      k[i]++;
      sum++;
    }
  }
  const pods: Pod[] = [];
  let id = 1;
  counts.forEach(([color, n], i) => splitAmmo(n, k[i]).forEach((ammo) => pods.push({ id: id++, color, ammo })));
  return pods;
}

/** Shuffle the pods into 5 columns × 3 rows. Index 0 of each column is the front row (next to the dock). */
export function dealPods(model: Model, seed: number): Pod[][] {
  const dealt = shuffle(makePods(model), rng(seed));
  return Array.from({ length: COLUMNS }, (_, c) => dealt.slice(c * ROWS, c * ROWS + ROWS));
}

export const key = (v: { x: number; y: number; z: number }) => `${v.x},${v.y},${v.z}`;
