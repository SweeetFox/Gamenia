import type { GameHelp } from '@/design/components';

export const HELP_KLONDIKE: GameHelp = {
  title: 'Solitaire',
  goal: 'Move all 52 cards onto the four foundations, Ace up to King by suit.',
  steps: [
    { icon: '🂠', text: 'Build the seven columns down in alternating colours (red 7 on a black 8). You can move a whole run of face-up cards.' },
    { icon: '👑', text: 'Only a King, or a run led by a King, can fill an empty column.' },
    { icon: '🏛️', text: 'Foundations start with an Ace and build up in the same suit. Cards can come back down to a column if you need them.' },
    { icon: '🔄', text: 'Tap the stock to draw (1 or 3 cards — switch at the top). Tap the empty stock to turn the waste over; recycles are unlimited.' },
    { icon: '👆', text: 'Tap a face-up card to pick it up (with any cards on top of it), then tap the column or foundation to place it. Tap it again to put it back.' },
    { icon: '✋', text: 'Or just drag a card or run with your finger and drop it where it fits.' },
    { icon: '💡', text: 'Undo as much as you like. Hint glows a card that has a useful move — finding where it goes is up to you. When every card is face-up, Auto finishes the game.' },
    { icon: '💾', text: 'Your game is saved after every move — leave any time and pick up right where you stopped. Win in a row to grow your streak!' },
  ],
};
