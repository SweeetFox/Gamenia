import type { GameHelp } from '@/design/components';

export const HELP_LINKRINGS: GameHelp = {
  title: 'Rings',
  goal: 'Free every ring from the board.',
  steps: [
    { icon: '☝️', text: 'Drag along a ring to turn it. Let go and it clicks into the nearest notch — one drag is one move.' },
    { icon: '📍', text: 'Each ring has a gap. A ring slides free when its gap covers everything holding it: its pins, and the crossings where another ring lies on top of it.' },
    { icon: '⛓️', text: 'Interlocked rings hold each other. Free one first and the other loses that hold.' },
    { icon: '⭕', text: 'A small ring inside a big one hangs on the big ring’s tab. The big ring can’t leave until its small ring is out.' },
    { icon: '⚙️', text: 'Gear marks couple two rings: they turn together (→→) or in opposite directions (→←). Freeing a ring breaks its gears.' },
    { icon: '✋', text: 'Dotted rings have no grip — turn them through their gears. Bolted grey rings never turn and jam every ring geared to them.' },
    { icon: '💚', text: 'While you drag, rings that would come free glow green. Undo or restart at any time; match par for three stars.' },
  ],
};
