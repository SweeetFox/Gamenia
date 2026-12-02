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
  {
    groups: [
      { tier: 0, title: 'Farm animals', words: ['COW', 'PIG', 'GOAT', 'SHEEP'] },
      { tier: 1, title: 'Vegetables', words: ['CARROT', 'ONION', 'LEEK', 'CELERY'] },
      { tier: 2, title: 'Board games', words: ['MONOPOLY', 'RISK', 'CLUE', 'SORRY'] },
      { tier: 3, title: '___cracker', words: ['NUT', 'FIRE', 'WISE', 'SAFE'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Bodies of water', words: ['LAKE', 'RIVER', 'POND', 'STREAM'] },
      { tier: 1, title: 'Footwear', words: ['BOOT', 'SANDAL', 'SNEAKER', 'SLIPPER'] },
      { tier: 2, title: 'Things you draw', words: ['BATH', 'SWORD', 'BREATH', 'CURTAIN'] },
      { tier: 3, title: '___fly', words: ['BUTTER', 'DRAGON', 'HOUSE', 'FRUIT'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Months', words: ['MAY', 'JUNE', 'MARCH', 'AUGUST'] },
      { tier: 1, title: 'Pasta shapes', words: ['PENNE', 'FUSILLI', 'ORZO', 'RIGATONI'] },
      { tier: 2, title: 'Units of time', words: ['SECOND', 'MINUTE', 'DECADE', 'CENTURY'] },
      { tier: 3, title: 'Grand ___', words: ['PIANO', 'SLAM', 'CANYON', 'PRIX'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Baby animals', words: ['PUPPY', 'KITTEN', 'CALF', 'FOAL'] },
      { tier: 1, title: 'Cheeses', words: ['BRIE', 'CHEDDAR', 'GOUDA', 'FETA'] },
      { tier: 2, title: 'Greek letters', words: ['ALPHA', 'DELTA', 'SIGMA', 'OMEGA'] },
      { tier: 3, title: 'Hidden body parts', words: ['CHINA', 'LEGEND', 'ARMY', 'SHIPMENT'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Clothing', words: ['SHIRT', 'SKIRT', 'JACKET', 'SCARF'] },
      { tier: 1, title: 'Herbs', words: ['BASIL', 'MINT', 'SAGE', 'THYME'] },
      { tier: 2, title: 'Clever', words: ['SMART', 'BRIGHT', 'SHARP', 'ASTUTE'] },
      { tier: 3, title: 'Anagrams of STOP', words: ['POTS', 'TOPS', 'SPOT', 'OPTS'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Breads', words: ['BAGEL', 'PITA', 'RYE', 'BRIOCHE'] },
      { tier: 1, title: 'Big cats', words: ['LION', 'TIGER', 'JAGUAR', 'PUMA'] },
      { tier: 2, title: 'Things with stripes', words: ['ZEBRA', 'BARCODE', 'FLAG', 'CANDYCANE'] },
      { tier: 3, title: '___corn', words: ['POP', 'PEPPER', 'UNI', 'CAPRI'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Kitchen appliances', words: ['TOASTER', 'BLENDER', 'KETTLE', 'FRIDGE'] },
      { tier: 1, title: 'Ice cream flavors', words: ['VANILLA', 'PISTACHIO', 'MOCHA', 'CARAMEL'] },
      { tier: 2, title: 'Fictional detectives', words: ['POIROT', 'MARPLE', 'HOLMES', 'COLUMBO'] },
      { tier: 3, title: 'Things that pop', words: ['BALLOON', 'CORK', 'BUBBLE', 'KERNEL'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Countries', words: ['PERU', 'CHILE', 'EGYPT', 'KENYA'] },
      { tier: 1, title: 'Hot peppers', words: ['JALAPENO', 'HABANERO', 'CAYENNE', 'POBLANO'] },
      { tier: 2, title: 'Units of measure', words: ['METER', 'LITER', 'GRAM', 'ACRE'] },
      { tier: 3, title: 'Start with a body part', words: ['HANDLE', 'EARNEST', 'SHINDIG', 'ARMADA'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Seasons', words: ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'] },
      { tier: 1, title: 'Beds', words: ['BUNK', 'FUTON', 'COT', 'HAMMOCK'] },
      { tier: 2, title: 'Famous waterfalls', words: ['NIAGARA', 'VICTORIA', 'ANGEL', 'IGUAZU'] },
      { tier: 3, title: '___time', words: ['BED', 'OVER', 'HALF', 'PRIME'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Office supplies', words: ['STAPLER', 'PENCIL', 'ERASER', 'BINDER'] },
      { tier: 1, title: 'Rivers', words: ['NILE', 'AMAZON', 'THAMES', 'DANUBE'] },
      { tier: 2, title: 'Rainforest animals', words: ['SLOTH', 'TOUCAN', 'TAPIR', 'OCELOT'] },
      { tier: 3, title: 'Rubber ___', words: ['BAND', 'DUCK', 'STAMP', 'BOOT'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Pizza toppings', words: ['PEPPERONI', 'MUSHROOM', 'OLIVE', 'BACON'] },
      { tier: 1, title: 'Greek gods', words: ['ZEUS', 'HERA', 'ATHENA', 'POSEIDON'] },
      { tier: 2, title: 'NASA programs', words: ['APOLLO', 'GEMINI', 'MERCURY', 'VOYAGER'] },
      { tier: 3, title: 'Things with rings', words: ['SATURN', 'TREE', 'CIRCUS', 'BOXING'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Snacks', words: ['PRETZEL', 'CHIPS', 'NACHOS', 'POPCORN'] },
      { tier: 1, title: 'Poker terms', words: ['FLUSH', 'BLUFF', 'ANTE', 'RAISE'] },
      { tier: 2, title: 'Plumbing', words: ['SINK', 'TAP', 'DRAIN', 'PIPE'] },
      { tier: 3, title: 'Anagrams of colors', words: ['LATE', 'MILE', 'BURY', 'SORE'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Jewelry', words: ['RING', 'BRACELET', 'NECKLACE', 'BROOCH'] },
      { tier: 1, title: 'Ways to get in touch', words: ['CALL', 'TEXT', 'EMAIL', 'LETTER'] },
      { tier: 2, title: 'Boxing punches', words: ['JAB', 'HOOK', 'CROSS', 'UPPERCUT'] },
      { tier: 3, title: '___line', words: ['HEAD', 'DEAD', 'SKY', 'PUNCH'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Australian animals', words: ['KANGAROO', 'KOALA', 'WOMBAT', 'DINGO'] },
      { tier: 1, title: 'Programming languages', words: ['PYTHON', 'JAVA', 'RUST', 'PERL'] },
      { tier: 2, title: 'Snakes', words: ['COBRA', 'VIPER', 'MAMBA', 'ADDER'] },
      { tier: 3, title: 'Speedy', words: ['SWIFT', 'RAPID', 'BRISK', 'FLEET'] },
    ],
  },
  {
    groups: [
      { tier: 0, title: 'Furniture', words: ['SOFA', 'TABLE', 'DRESSER', 'CHAIR'] },
      { tier: 1, title: 'Math terms', words: ['ANGLE', 'VECTOR', 'MATRIX', 'TANGENT'] },
      { tier: 2, title: 'Bones', words: ['RADIUS', 'ULNA', 'FEMUR', 'TIBIA'] },
      { tier: 3, title: 'Foot___', words: ['STOOL', 'NOTE', 'PRINT', 'HILLS'] },
    ],
  },
];
