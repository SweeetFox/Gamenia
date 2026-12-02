import { rng } from '@/design/random';

export type Cell = { r: number; c: number };
export type Placement = { word: string; start: Cell; end: Cell };
export type Grid = { size: number; letters: string[][]; placements: Placement[] };

export type Theme = { name: string; emoji: string; words: string[] };

export const THEMES: Theme[] = [
  { name: 'Fruit Stand', emoji: '🍎', words: ['APPLE', 'GRAPE', 'LEMON', 'MANGO', 'PEACH', 'KIWI'] },
  { name: 'Pet Shop', emoji: '🐶', words: ['CAT', 'DOG', 'FISH', 'BIRD', 'HAMSTER', 'RABBIT'] },
  { name: 'Outer Space', emoji: '🚀', words: ['STAR', 'MOON', 'COMET', 'ORBIT', 'PLANET', 'ROCKET', 'GALAXY'] },
  { name: 'Deep Ocean', emoji: '🌊', words: ['WAVE', 'CORAL', 'WHALE', 'SHARK', 'TIDE', 'REEF', 'SHELL'] },
  { name: 'Wild Weather', emoji: '⛈️', words: ['RAIN', 'STORM', 'CLOUD', 'SUNNY', 'THUNDER', 'BREEZE', 'FROST'] },
  { name: 'In the Kitchen', emoji: '🍳', words: ['SPOON', 'FORK', 'PLATE', 'OVEN', 'KETTLE', 'BOWL', 'WHISK'] },
  { name: 'Game Day', emoji: '⚽', words: ['SOCCER', 'TENNIS', 'GOLF', 'RUGBY', 'HOCKEY', 'BOXING', 'KARATE'] },
  { name: 'Music Room', emoji: '🎸', words: ['PIANO', 'GUITAR', 'DRUMS', 'VIOLIN', 'TEMPO', 'CHORD', 'MELODY', 'RHYTHM'] },
  { name: 'Garden Party', emoji: '🌷', words: ['TULIP', 'ROSE', 'DAISY', 'SEEDS', 'SHOVEL', 'HOSE', 'LILY', 'FERN'] },
  { name: 'Big City', emoji: '🏙️', words: ['TAXI', 'BRIDGE', 'TOWER', 'PARK', 'SUBWAY', 'MUSEUM', 'STREET', 'CAFE'] },
  { name: 'Campout', emoji: '🏕️', words: ['TENT', 'CAMPFIRE', 'LANTERN', 'HIKING', 'CANOE', 'FOREST', 'MAP', 'TRAIL'] },
  { name: 'Science Lab', emoji: '🔬', words: ['ATOM', 'ENERGY', 'GRAVITY', 'MAGNET', 'LASER', 'PRISM', 'OXYGEN', 'FOSSIL'] },
  { name: 'Bug Hunt', emoji: '🐞', words: ['BEETLE', 'CRICKET', 'MANTIS', 'HORNET', 'FIREFLY', 'MOTH', 'ANT', 'FLEA'] },
  { name: 'Castle Keep', emoji: '🏰', words: ['KNIGHT', 'TOWER', 'MOAT', 'DRAGON', 'THRONE', 'SHIELD', 'BANNER', 'CROWN'] },
  { name: 'Sweet Treats', emoji: '🧁', words: ['CUPCAKE', 'COOKIE', 'FUDGE', 'DONUT', 'TOFFEE', 'PUDDING', 'CANDY', 'PIE'] },
  { name: 'Busy Workers', emoji: '👷', words: ['DOCTOR', 'PILOT', 'BAKER', 'FARMER', 'TEACHER', 'NURSE', 'CHEF', 'JUDGE'] },
  { name: 'Treasure Gems', emoji: '💎', words: ['DIAMOND', 'RUBY', 'EMERALD', 'PEARL', 'OPAL', 'TOPAZ', 'JADE', 'AMBER'] },
  { name: 'Road Trip', emoji: '🚗', words: ['SUITCASE', 'TICKET', 'PASSPORT', 'HOTEL', 'BEACH', 'CAMERA', 'ROUTE', 'MOTEL'] },
  { name: 'Farm Life', emoji: '🐄', words: ['TRACTOR', 'BARN', 'CHICKEN', 'HAY', 'PIGLET', 'FENCE', 'HARVEST', 'GOAT'] },
  { name: 'Dino Dig', emoji: '🦖', words: ['RAPTOR', 'TREX', 'BONES', 'CLAW', 'JURASSIC', 'TAIL', 'EGG', 'EXTINCT'] },
  { name: 'Winter Fun', emoji: '⛄', words: ['SNOWMAN', 'SLED', 'MITTENS', 'ICICLE', 'SKATES', 'SCARF', 'COCOA', 'IGLOO'] },
  { name: 'Pirate Cove', emoji: '🏴‍☠️', words: ['PARROT', 'ANCHOR', 'CANNON', 'TREASURE', 'ISLAND', 'PLANK', 'MAST', 'GOLD'] },
  { name: 'Art Studio', emoji: '🎨', words: ['PAINT', 'BRUSH', 'EASEL', 'CANVAS', 'SKETCH', 'CRAYON', 'COLOR', 'CLAY'] },
  { name: 'Bird Watch', emoji: '🐦', words: ['ROBIN', 'EAGLE', 'OWL', 'PENGUIN', 'FALCON', 'PIGEON', 'HERON', 'SWAN'] },
  { name: 'Magic Show', emoji: '🎩', words: ['WAND', 'RABBIT', 'CARDS', 'CAPE', 'POTION', 'SPELL', 'TRICK', 'WIZARD'] },
];

const DIRS_EASY = [
  [0, 1],
  [1, 0],
];
const DIRS_MED = [...DIRS_EASY, [1, 1]];
const DIRS_ALL = [
  [0, 1], [1, 0], [1, 1], [-1, 1],
  [0, -1], [-1, 0], [-1, -1], [1, -1],
];

export function levelConfig(level: number) {
  const size = level < 3 ? 8 : level < 6 ? 9 : 10;
  const dirs = level < 3 ? DIRS_EASY : level < 6 ? DIRS_MED : DIRS_ALL;
  return { size, dirs };
}

export function generateGrid(level: number): Grid {
  const theme = THEMES[level % THEMES.length];
  const { size, dirs } = levelConfig(level);
  const words = [...theme.words].sort((a, b) => b.length - a.length);

  for (let attempt = 0; attempt < 50; attempt++) {
    const rand = rng(level * 7919 + 13 + attempt * 104729);
    const letters: string[][] = Array.from({ length: size }, () => Array(size).fill(''));
    const placements: Placement[] = [];
    let ok = true;

    for (const word of words) {
      let placed = false;
      for (let t = 0; t < 300 && !placed; t++) {
        const [dr, dc] = dirs[Math.floor(rand() * dirs.length)];
        const r0 = Math.floor(rand() * size);
        const c0 = Math.floor(rand() * size);
        const r1 = r0 + dr * (word.length - 1);
        const c1 = c0 + dc * (word.length - 1);
        if (r1 < 0 || r1 >= size || c1 < 0 || c1 >= size) continue;
        let fits = true;
        for (let i = 0; i < word.length; i++) {
          const ch = letters[r0 + dr * i][c0 + dc * i];
          if (ch && ch !== word[i]) {
            fits = false;
            break;
          }
        }
        if (!fits) continue;
        for (let i = 0; i < word.length; i++) letters[r0 + dr * i][c0 + dc * i] = word[i];
        placements.push({ word, start: { r: r0, c: c0 }, end: { r: r1, c: c1 } });
        placed = true;
      }
      if (!placed) {
        ok = false;
        break;
      }
    }
    if (!ok) continue;

    const alphabet = 'ABCDEFGHIJKLMNOPRSTUWY';
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++) if (!letters[r][c]) letters[r][c] = alphabet[Math.floor(rand() * alphabet.length)];
    return { size, letters, placements };
  }
  throw new Error(`Could not generate word search for level ${level}`);
}

/** Snap a drag from `a` toward `b` onto the nearest of the 8 straight directions. */
export function snapLine(a: Cell, b: Cell, size: number): Cell {
  const dr = b.r - a.r;
  const dc = b.c - a.c;
  if (dr === 0 && dc === 0) return a;
  const angle = Math.atan2(dr, dc);
  const oct = Math.round(angle / (Math.PI / 4));
  const sr = Math.round(Math.sin((oct * Math.PI) / 4));
  const sc = Math.round(Math.cos((oct * Math.PI) / 4));
  let len = Math.max(Math.abs(dr), Math.abs(dc));
  // Clamp to the board.
  while (len > 0) {
    const r = a.r + sr * len;
    const c = a.c + sc * len;
    if (r >= 0 && r < size && c >= 0 && c < size) return { r, c };
    len--;
  }
  return a;
}

export function cellsBetween(a: Cell, b: Cell): Cell[] {
  const dr = Math.sign(b.r - a.r);
  const dc = Math.sign(b.c - a.c);
  const n = Math.max(Math.abs(b.r - a.r), Math.abs(b.c - a.c));
  return Array.from({ length: n + 1 }, (_, i) => ({ r: a.r + dr * i, c: a.c + dc * i }));
}
