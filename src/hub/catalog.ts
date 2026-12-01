export type GameId = 'farkle' | 'connected' | 'wordsearch' | 'pinpull' | 'tower' | 'squad' | 'voxel';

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
    levels: 10,
    bestLabel: 'Solved',
  },
  {
    id: 'wordsearch',
    title: 'Word Search',
    tagline: 'Swipe to find hidden words',
    emoji: '🔎',
    tags: ['word', 'relax'],
    gradient: ['#3FD0FF', '#1C8EF6'],
    levels: 12,
    bestLabel: 'Level',
  },
  {
    id: 'pinpull',
    title: 'Pin Pull Rescue',
    tagline: 'Pull the pins in the right order',
    emoji: '📌',
    tags: ['puzzle', 'physics'],
    gradient: ['#FFB443', '#F0761B'],
    levels: 8,
    bestLabel: 'Stage',
  },
  {
    id: 'tower',
    title: 'Tower Climb',
    tagline: 'Only fight what you can beat',
    emoji: '🗼',
    tags: ['strategy', 'math'],
    gradient: ['#6E7BFF', '#3A3FBF'],
    levels: 10,
    bestLabel: 'Stage',
  },
  {
    id: 'squad',
    title: 'Squad Runner',
    tagline: 'Grow your squad, blast the barrels',
    emoji: '🔫',
    tags: ['action', 'arcade'],
    gradient: ['#4DE08A', '#13A35A'],
    levels: 6,
    bestLabel: 'Best',
  },
  {
    id: 'voxel',
    title: 'Voxel Smash',
    tagline: 'Dock color pods, blast the voxel art',
    emoji: '🧊',
    tags: ['puzzle', 'arcade'],
    gradient: ['#FF7EB3', '#E0457B'],
    levels: 6,
    bestLabel: 'Stage',
  },
];

export const ALL_TAGS = ['all', ...Array.from(new Set(GAMES.flatMap((g) => g.tags)))];

export const gameById = (id: string) => GAMES.find((g) => g.id === id);
