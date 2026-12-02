import type { GameHelp } from '@/design/components';
import type { GameId } from '@/hub/catalog';
import { HELP_COINBOUNCE } from './coin-bounce/help';
import { HELP_JPILE } from './jewel-pile/help';
import { HELP_MSOLITAIRE } from './math-solitaire/help';
import { HELP_LINKRINGS } from './rings/help';

/** In-game "How to play" sheets, opened from the "?" button in every game header. */
export const HELP: Record<GameId, GameHelp> = {
  farkle: {
    title: 'Tavern Farkle',
    goal: 'Be first to 4000 points (or score big in 10 turns).',
    steps: [
      { icon: '🎲', text: 'Tap Roll to throw six dice.' },
      { icon: '👆', text: 'Tap scoring dice to set them aside: 1 = 100, 5 = 50, three of a kind = face × 100 (three 1s = 1000).' },
      { icon: '🔁', text: 'Roll the remaining dice to grow your pot, or Bank to keep it.' },
      { icon: '💀', text: 'A roll with no scoring dice is a FARKLE — you lose the whole pot.' },
      { icon: '🔥', text: 'Score with all six dice for HOT DICE and roll all six again.' },
    ],
  },
  connected: {
    title: 'Connected',
    goal: 'Sort 16 words into four hidden groups of four.',
    steps: [
      { icon: '👆', text: 'Tap four words you think share a connection.' },
      { icon: '✅', text: 'Press Submit. A correct group locks in with its category.' },
      { icon: '❤️', text: 'You can make 4 mistakes. "One away!" means three of your four were right.' },
      { icon: '🔀', text: 'Shuffle the board if you need a fresh look.' },
    ],
  },
  wordsearch: {
    title: 'Word Search',
    goal: 'Find every word in the list hidden in the letter grid.',
    steps: [
      { icon: '☝️', text: 'Drag across letters in a straight line — across, down or diagonal.' },
      { icon: '↩️', text: 'Words can run backwards too.' },
      { icon: '✅', text: 'Found words are highlighted and crossed off the list.' },
    ],
  },
  pinpull: {
    title: 'Pin Pull Rescue',
    goal: 'Get the hero to the treasure safely.',
    steps: [
      { icon: '📌', text: 'Tap a pin to pull it out. Everything above it falls.' },
      { icon: '🪨', text: 'Drop boulders on monsters to crush them.' },
      { icon: '🔥', text: 'Lava kills the hero — but a boulder dropped into lava cools it to stone.' },
      { icon: '🧠', text: 'Order matters! Think before you pull. Use ↻ to retry.' },
    ],
  },
  tower: {
    title: 'Tower Climb',
    goal: 'Clear every room in the towers to win.',
    steps: [
      { icon: '🔵', text: 'Your power is the blue number over the hero.' },
      { icon: '👹', text: 'Tap a lit room to move there. You beat monsters with LOWER power and absorb it.' },
      { icon: '⚔️', text: 'Swords multiply (×) or divide (÷) your power; poison subtracts.' },
      { icon: '☠️', text: 'Walk into a stronger monster and you lose. Plan the order!' },
    ],
  },
  squad: {
    title: 'Squad Runner',
    goal: 'Reach the end of the bridge and beat the boss.',
    steps: [
      { icon: '👆', text: 'Drag left and right to steer your squad. Shooting is automatic.' },
      { icon: '➕', text: 'Run through blue gates (+, ×) to grow your squad. Avoid red ones.' },
      { icon: '🛢️', text: 'Shoot barrels until their number hits 0 to drop weapon upgrades, then run over them.' },
      { icon: '🪖', text: 'Red soldiers knock out your troops on contact — shoot them first.' },
    ],
  },
  rings: {
    title: 'Rotate Rings',
    goal: 'Free every ball from the centre and out through the outer ring.',
    steps: [
      { icon: '👆', text: 'Drag around a ring to spin it. Each ring has one or more gaps.' },
      { icon: '🔗', text: 'Linked rings (same colour chain) turn together — some in the opposite direction.' },
      { icon: '🕳️', text: 'When gaps line up, a ball rolls outward to the next ring.' },
      { icon: '📍', text: 'Metal pins block balls: a ball can’t pass a pin or enter a gap under one.' },
      { icon: '🔒', text: 'Bolted rings can’t be grabbed — turn the ring chained to them.' },
      { icon: '⭐', text: 'Fewer moves earn more stars.' },
    ],
  },
  g2048: {
    title: '2048',
    goal: 'Merge matching tiles to build a 2048 tile.',
    steps: [
      { icon: '👆', text: 'Swipe up, down, left or right to slide every tile.' },
      { icon: '➕', text: 'Two tiles with the same number merge into their sum.' },
      { icon: '🆕', text: 'A new 2 (sometimes 4) appears after each move.' },
      { icon: '↩️', text: 'Undo takes back your last move.' },
      { icon: '🏁', text: 'The game ends when no move is possible. Reach 2048, then keep going for a high score!' },
    ],
  },
  jewel: {
    title: 'Jewel Coloring',
    goal: 'Fill every numbered cell with its matching jewel.',
    steps: [
      { icon: '🎨', text: 'Pick a numbered jewel colour from the palette at the bottom.' },
      { icon: '👆', text: 'Tap or drag across cells with the same number to set gems.' },
      { icon: '✨', text: 'Matching cells highlight so they are easy to find.' },
      { icon: '💾', text: 'Progress is saved per artwork — come back any time.' },
    ],
  },
  jpile: HELP_JPILE,
  linkrings: HELP_LINKRINGS,
  msolitaire: HELP_MSOLITAIRE,
  coinbounce: HELP_COINBOUNCE,
  voxel: {
    title: 'Voxel Smash',
    goal: 'Blast every cube off the voxel model.',
    steps: [
      { icon: '🔄', text: 'Drag on the model to rotate it in 3D.' },
      { icon: '👆', text: 'Tap a front-row pod to send it to the 5-slot dock.' },
      { icon: '💥', text: 'Docked pods fire at visible cubes of their color until their ammo runs out.' },
      { icon: '🟢', text: 'A green ring means that color is still on the model — rotate to bring it into view.' },
      { icon: '⚠️', text: 'If all 5 slots fill with colors that no longer exist on the model, you jam and lose.' },
    ],
  },
};
