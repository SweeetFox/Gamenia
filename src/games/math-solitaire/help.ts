import type { GameHelp } from '@/design/components';

export const HELP_MSOLITAIRE: GameHelp = {
  title: 'Math Solitaire',
  goal: 'Endless random deals — fill every target pile by working out the sums on the cards.',
  steps: [
    { icon: '🎯', text: 'Each pile at the top has a target number and a quota (like 0/6). Fill all quotas to win the deal.' },
    { icon: '👆', text: 'Tap a card whose answer equals a target — it flies home. 6 × 2 goes to the 12 pile.' },
    { icon: '🟰', text: 'Other cards stack only on a card with the SAME answer: 3 × 4 can sit on 20 − 8. Any card may go into an empty column.' },
    { icon: '✋', text: 'Tap a card that can’t go home to pick it up, then tap a glowing spot. Long-press picks up a card without sending it home.' },
    { icon: '➕', text: 'The dashed + slot holds one card. Park a card there that fits nowhere else.' },
    { icon: '🂠', text: 'When a column’s face-up cards leave, the hidden card below flips over.' },
    { icon: '🃏', text: 'Tap the deck to deal a card. The ↻ badge shows how many times you may turn the used cards back over.' },
    { icon: '✅', text: 'Every deal is checked by a solver before you see it, so a winning line always exists. Easy, Medium and Hard deals are mixed in.' },
    { icon: '💡', text: 'Hint shows a move on a winning line (3 per deal). Undo as often as you like; a red banner warns when you hit a dead end.' },
    { icon: '🔥', text: 'Wins in a row build your streak. Starting a new deal mid-game ends it; ↻ restarts the same deal without penalty. Your deal is saved if you leave.' },
  ],
};
