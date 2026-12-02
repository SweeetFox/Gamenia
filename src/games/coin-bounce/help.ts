import type { GameHelp } from '@/design/components';

export const HELP_COINBOUNCE: GameHelp = {
  title: 'Coin Bounce',
  goal: 'Keep the coin machine humming and grow your cash to climb through the stages.',
  steps: [
    { icon: '🪙', text: 'Coins drop from the top and ricochet around the chamber. Every spring pad or bumper hit pays cash.' },
    { icon: '🎡', text: 'Coins that brush a spinning corner wheel get its multiplier (×2, ×3…) until they reach a chute.' },
    { icon: '👆', text: 'Tap inside the chamber to blast nearby coins upward for a quick bonus.' },
    { icon: '⚡', text: 'Enhance Pad raises the value of every hit — and every few levels bolts a new pad or bumper into the machine.' },
    { icon: '➕', text: 'Add Coin drops another bronze coin in (up to 30).' },
    { icon: '✨', text: 'Merge fuses 3 coins of the same kind into one of the next: bronze → silver → gold → star → crystal (×5 value each step).' },
    { icon: '💎', text: 'Fill the progress bar to reach the next stage and earn gems. Each gem boosts all income by 5%. Progress is saved automatically.' },
  ],
};
