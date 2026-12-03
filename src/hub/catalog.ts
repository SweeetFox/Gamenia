export type GameId =
  | 'farkle'
  | 'connected'
  | 'wordsearch'
  | 'pinpull'
  | 'tower'
  | 'squad'
  | 'voxel'
  | 'g2048'
  | 'jewel'
  | 'jmosaic'
  | 'linkrings'
  | 'msolitaire'
  | 'coinbounce'
  | 'klondike';

export type GameMeta = {
  id: GameId;
  title: string;
  tagline: string;
  emoji: string;
  /** Reddit-style community tags shown on cards and used by the hub filter. */
  tags: string[];
  /** Card gradient [top, bottom]. */
  gradient: [string, string];
  /** Total handcrafted levels/stages (undefined = endless/match-based). */
  levels?: number;
  /** How `best` is labeled on the card. */
  bestLabel: string;
};

export const GAMES: GameMeta[] = [
  {
    id: 'farkle',
    title: 'Tavern Farkle',
    tagline: 'Push your luck against the tavern rival',
    emoji: '🎲',
    tags: ['dice', 'strategy'],
    gradient: ['#8B5A2B', '#4A2C17'],
    bestLabel: 'Wins',
  },
  {
    id: 'connected',
    title: 'Connected',
    tagline: 'Find four groups of four',
    emoji: '🧩',
    tags: ['word', 'puzzle'],
    gradient: ['#B58CFF', '#7B4FE0'],
    levels: 25,
    bestLabel: 'Solved',
  },
  {
    id: 'wordsearch',
    title: 'Word Search',
    tagline: 'Swipe to find hidden words',
    emoji: '🔎',
    tags: ['word', 'relax'],
    gradient: ['#3FD0FF', '#1C8EF6'],
    levels: 25,
    bestLabel: 'Level',
  },
  {
    id: 'pinpull',
    title: 'Pin Pull Rescue',
    tagline: 'Pull the pins in the right order',
    emoji: '📌',
    tags: ['puzzle', 'physics'],
    gradient: ['#FFB443', '#F0761B'],
    levels: 20,
    bestLabel: 'Stage',
  },
  {
    id: 'tower',
    title: 'Tower Climb',
    tagline: 'Only fight what you can beat',
    emoji: '🗼',
    tags: ['strategy', 'math'],
    gradient: ['#6E7BFF', '#3A3FBF'],
    levels: 20,
    bestLabel: 'Stage',
  },
  {
    id: 'squad',
    title: 'Squad Runner',
    tagline: 'Grow your squad, blast the barrels',
    emoji: '🔫',
    tags: ['action', 'arcade'],
    gradient: ['#4DE08A', '#13A35A'],
    levels: 15,
    bestLabel: 'Best',
  },
  {
    id: 'voxel',
    title: 'Voxel Smash',
    tagline: 'Dock color pods, blast the voxel art',
    emoji: '🧊',
    tags: ['puzzle', 'arcade'],
    gradient: ['#FF7EB3', '#E0457B'],
    levels: 15,
    bestLabel: 'Stage',
  },
  {
    id: 'g2048',
    title: '2048',
    tagline: 'Slide, merge, reach 2048',
    emoji: '🔢',
    tags: ['puzzle', 'math'],
    gradient: ['#FFD36E', '#F2A516'],
    bestLabel: 'Best',
  },
  {
    id: 'jewel',
    title: 'Jewel Coloring',
    tagline: 'Paint mosaics with sparkling gems',
    emoji: '💎',
    tags: ['relax', 'art'],
    gradient: ['#B98CFF', '#5B3FD6'],
    levels: 15,
    bestLabel: 'Art',
  },
  {
    id: 'jmosaic',
    title: 'Jewel Mosaic',
    tagline: 'Drag-paint sparkling gems into cute pixel art',
    emoji: '💠',
    tags: ['relax', 'art'],
    gradient: ['#D7B8FF', '#9B6BE0'],
    levels: 10,
    bestLabel: 'Art',
  },
  {
    id: 'linkrings',
    title: 'Rings',
    tagline: 'Turn the links, slide them free',
    emoji: '🔗',
    tags: ['puzzle', 'relax'],
    gradient: ['#C9D7F2', '#7F95C9'],
    levels: 25,
    bestLabel: 'Stage',
  },
  {
    id: 'msolitaire',
    title: 'Math Solitaire',
    tagline: 'A fresh random deal of equation cards every game',
    emoji: '🃏',
    tags: ['math', 'puzzle'],
    gradient: ['#5FD3A8', '#1E8C6E'],
    bestLabel: 'Wins',
  },
  {
    id: 'coinbounce',
    title: 'Coin Bounce',
    tagline: 'Bounce coins, upgrade pads, merge tiers',
    emoji: '🪙',
    tags: ['arcade', 'idle'],
    gradient: ['#FFD95A', '#E08A00'],
    bestLabel: 'Stage',
  },
  {
    id: 'klondike',
    title: 'Solitaire',
    tagline: 'Classic Klondike: draw 1 or 3, drag or tap',
    emoji: '♠️',
    tags: ['cards', 'relax'],
    gradient: ['#3FBF7F', '#16794A'],
    bestLabel: 'Wins',
  },
];

export const ALL_TAGS = ['all', ...Array.from(new Set(GAMES.flatMap((g) => g.tags)))];

export const gameById = (id: string) => GAMES.find((g) => g.id === id);
