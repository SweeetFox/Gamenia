import type { GameHelp } from '@/design/components';

export const HELP_JMOSAIC: GameHelp = {
  title: 'Jewel Mosaic',
  goal: 'Every jewel starts in the wrong socket. Rearrange them until the picture matches!',
  steps: [
    { icon: '🎯', text: 'Each socket shows the colour it wants as a tinted ring (and its number when zoomed in). Jewels in their right socket lock.' },
    { icon: '👆', text: 'Tap a wrong jewel: it and its touching wrong jewels of the same colour lift out together as one batch (up to the batch limit).' },
    { icon: '🧺', text: 'Batches stack in the tray. A new batch goes to the first slot with room. Only the top batch of a slot can be used.' },
    { icon: '⬇️', text: 'Tap a top batch to drop its jewels into empty sockets of that colour, nearest to where you last tapped. Leftovers stay in the tray.' },
    { icon: '⚠️', text: 'If every slot is full and no top batch fits anywhere, you’re stuck — use Undo or retry.' },
    { icon: '🪄', text: 'Wand: makes a good move for you. 🖌️ Roller: your next pick lifts a double-size batch. 🧲 Magnet: arm it, then tap any batch (even a buried one) to pull every jewel of that colour onto the picture.' },
    { icon: '🤏', text: 'Pinch or use − / + / Fit to zoom; drag to pan when zoomed.' },
    { icon: '⭐', text: 'Finish within par moves for 3 stars. Boosters are free moves but cost a star. Progress saves automatically.' },
  ],
};
