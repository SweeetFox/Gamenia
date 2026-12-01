/** Difficulty tiers map to colors: 0 yellow (easiest) → 3 purple (trickiest). */
export type Group = { title: string; words: [string, string, string, string]; tier: 0 | 1 | 2 | 3 };
export type Puzzle = { groups: [Group, Group, Group, Group] };

export const TIER_COLORS = ['#F9DF6D', '#A0C35A', '#B0C4EF', '#BA81C5'] as const;

export const PUZZLES: Puzzle[] = [
  {
    groups: [
      { tier: 0, title: 'Breakfast foods', words: ['PANCAKE', 'WAFFLE', 'OMELET', 'CEREAL'] },
      { tier: 1, title: 'Shades of blue', words: ['NAVY', 'TEAL', 'COBALT', 'AZURE'] },
      { tier: 2, title: 'Card games', words: ['POKER', 'BRIDGE', 'SNAP', 'RUMMY'] },
      { tier: 3, title: '___ball', words: ['FOOT', 'BASKET', 'SNOW', 'EYE'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Planets', words: ['MARS', 'VENUS', 'SATURN', 'NEPTUNE'] },
      { tier: 1, title: 'Metals', words: ['IRON', 'COPPER', 'TIN', 'ZINC'] },
      { tier: 2, title: 'Things with keys', words: ['PIANO', 'MAP', 'LAPTOP', 'JANITOR'] },
      { tier: 3, title: 'Hidden animals', words: ['SCATTER', 'CARPET', 'DOGMA', 'BRATS'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Fruits', words: ['MANGO', 'KIWI', 'PEAR', 'PLUM'] },
      { tier: 1, title: 'Kitchen tools', words: ['WHISK', 'LADLE', 'GRATER', 'TONGS'] },
      { tier: 2, title: 'Instruments', words: ['FLUTE', 'HARP', 'TUBA', 'CELLO'] },
      { tier: 3, title: '___fish', words: ['STAR', 'JELLY', 'SWORD', 'CAT'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Weather', words: ['RAIN', 'SNOW', 'HAIL', 'FOG'] },
      { tier: 1, title: 'Dog breeds', words: ['POODLE', 'BEAGLE', 'BOXER', 'PUG'] },
      { tier: 2, title: 'Sports with nets', words: ['TENNIS', 'VOLLEYBALL', 'BADMINTON', 'HOCKEY'] },
      { tier: 3, title: '___cake', words: ['CHEESE', 'CUP', 'PAN', 'SPONGE'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Rainbow colors', words: ['RED', 'ORANGE', 'INDIGO', 'VIOLET'] },
      { tier: 1, title: 'Sea creatures', words: ['SHARK', 'WHALE', 'SQUID', 'SEAL'] },
      { tier: 2, title: 'Tools', words: ['HAMMER', 'WRENCH', 'DRILL', 'SAW'] },
      { tier: 3, title: 'Things you can break', words: ['RECORD', 'PROMISE', 'ICE', 'HEART'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'School subjects', words: ['MATH', 'HISTORY', 'ART', 'SCIENCE'] },
      { tier: 1, title: 'Trees', words: ['OAK', 'MAPLE', 'BIRCH', 'PINE'] },
      { tier: 2, title: 'Chess pieces', words: ['KING', 'QUEEN', 'BISHOP', 'KNIGHT'] },
      { tier: 3, title: '___board', words: ['KEY', 'SURF', 'SKATE', 'CARD'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Vehicles', words: ['TRUCK', 'BUS', 'TRAIN', 'VAN'] },
      { tier: 1, title: 'Birds', words: ['ROBIN', 'EAGLE', 'PARROT', 'OWL'] },
      { tier: 2, title: 'Currencies', words: ['DOLLAR', 'EURO', 'YEN', 'PESO'] },
      { tier: 3, title: 'Hidden numbers', words: ['OFTEN', 'CANINE', 'PHONE', 'WEIGHT'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Joints', words: ['ELBOW', 'KNEE', 'ANKLE', 'WRIST'] },
      { tier: 1, title: 'Desserts', words: ['BROWNIE', 'TART', 'MOUSSE', 'SUNDAE'] },
      { tier: 2, title: 'Gemstones', words: ['RUBY', 'EMERALD', 'OPAL', 'TOPAZ'] },
      { tier: 3, title: 'Palindromes', words: ['LEVEL', 'RADAR', 'KAYAK', 'CIVIC'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Shapes', words: ['CIRCLE', 'SQUARE', 'TRIANGLE', 'OVAL'] },
      { tier: 1, title: 'Spices', words: ['CUMIN', 'PAPRIKA', 'NUTMEG', 'CINNAMON'] },
      { tier: 2, title: 'Dances', words: ['TANGO', 'SALSA', 'WALTZ', 'SAMBA'] },
      { tier: 3, title: 'Radio alphabet', words: ['ECHO', 'HOTEL', 'VICTOR', 'GOLF'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Insects', words: ['ANT', 'BEE', 'WASP', 'MOTH'] },
      { tier: 1, title: 'Camping gear', words: ['TENT', 'LANTERN', 'COMPASS', 'CANTEEN'] },
      { tier: 2, title: 'Painters', words: ['MONET', 'DALI', 'PICASSO', 'REMBRANDT'] },
      { tier: 3, title: 'Things with shells', words: ['EGG', 'TURTLE', 'SNAIL', 'TACO'] },
    ],
  },
];
