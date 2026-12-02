import type { GameHelp } from '@/design/components';

export const HELP_JPILE: GameHelp = {
  title: 'Jewel Pile Match',
  goal: 'Restore the mosaic: every pile of jewels starts in the wrong colour — fix them all!',
  steps: [
    { icon: '🧩', text: 'The picture is made of piles (small clusters of jewels). The tiny dot on a pile shows the colour it should be.' },
    { icon: '🔁', text: 'Tap a pile, then another pile — they swap colours. One tap-pair = one move.' },
    { icon: '🧺', text: 'Tap a pile, then the tray to stash its colour. Tap a tray gem, then a pile to place it (they trade places).' },
    { icon: '💎', text: 'Supply gems can be placed too, but the colour they replace needs a free tray slot. Some supply gems are decoys!' },
    { icon: '🔒', text: 'A pile in its right colour locks with a sparkle and can’t move again.' },
    { icon: '🪄', text: 'Wand: makes the best move for you (often fixes two piles).' },
    { icon: '🖌️', text: 'Brush: select a wrong pile, then Brush — it fetches the right colour instantly.' },
    { icon: '🧲', text: 'Magnet: select a tray/supply gem (or a pile), then Magnet — matching gems fly to every pile that needs them.' },
    { icon: '🔍', text: 'Pinch or use + / − to zoom, drag to pan. Guide outlines where the selected colour belongs; hold Peek to see the finished art.' },
    { icon: '⭐', text: 'Finish within par moves for 3 stars. Booster moves are free but cost one star.' },
  ],
};
