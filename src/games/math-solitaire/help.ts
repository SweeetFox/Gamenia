import type { GameHelp } from '@/design/components';

export const HELP_MSOLITAIRE: GameHelp = {
  title: 'Math Solitaire',
  goal: 'Endless random deals: solve every card’s sum and fill every target pile. Every card is used.',
  steps: [
    { icon: '🎚️', text: 'Pick a mode at the top: Easy (4 piles × 5 cards), Medium (5 piles × 6) or Hard (6 piles of 6–8, 42–48 cards).' },
    { icon: '🎯', text: 'Each pile has a target number and a quota (like 0/6). Every card belongs to exactly one pile, so you win by placing them all.' },
    { icon: '🔒', text: 'One pile at a time: once a pile has a card it is open (orange) and must be filled before any other pile takes a card. Choose which pile to start wisely!' },
    { icon: '👆', text: 'Tap a card to pick it up (tap a card lower in an equal stack to take the cards above it too). Then tap where it should go: a target pile, a column, an empty column or the + slot. Tap the picked-up card again to put it back.' },
    { icon: '🧮', text: 'Nothing lights up to show where a card fits — work out the answer yourself! A wrong spot makes the card shake and drops it.' },
    { icon: '🟰', text: 'Park cards by stacking them on a card with the SAME answer (3 × 4 on 20 − 8), up to the STACK limit shown. Any card may go into an empty column.' },
    { icon: '➕', text: 'The dashed + slot holds one card of your choice.' },
    { icon: '🃏', text: 'Tap the deck to deal a card; its top card plays too. The ↻ badge shows how many times you may turn the used cards back over.' },
    { icon: '✅', text: 'Every deal is checked by a solver before you see it, so a winning line always exists.' },
    { icon: '💡', text: 'Hint marks a card to move next on a winning line (3 per deal) — where it goes is up to you. Undo as often as you like; a red banner warns when you hit a dead end.' },
    { icon: '🔥', text: 'Each mode keeps its own wins, streak and fewest-moves record. Starting a new deal or switching mode mid-game ends that mode’s streak; ↻ restarts the same deal without penalty. Your deal is saved if you leave.' },
  ],
};
