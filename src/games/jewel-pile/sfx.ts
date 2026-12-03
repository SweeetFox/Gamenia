import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { haptics } from '@/design/haptics';
import { getState } from '@/storage/store';

let lastTick = 0;
/** Light haptic tick for painting, throttled to one per 60 ms (respects the global haptics setting). */
export function tickHaptic() {
  const now = Date.now();
  if (now - lastTick < 60) return;
  lastTick = now;
  haptics.light();
}

/**
 * Jewel Mosaic gem clicks: 6 pre-pitched WAVs (scripts/generate-gem-sounds.mjs), two semitones apart.
 * A painting streak climbs through them; a pause resets the streak. Players are created lazily, two per
 * pitch so quick successive clicks don't cut each other off. Respects the global mute setting.
 */
const SOURCES = [
  require('../../../assets/sounds/gem-1.wav'),
  require('../../../assets/sounds/gem-2.wav'),
  require('../../../assets/sounds/gem-3.wav'),
  require('../../../assets/sounds/gem-4.wav'),
  require('../../../assets/sounds/gem-5.wav'),
  require('../../../assets/sounds/gem-6.wav'),
];

const players: (AudioPlayer | null)[] = new Array(SOURCES.length * 2).fill(null);
let flip = 0;
let last = 0;
let streak = 0;

function player(i: number): AudioPlayer {
  const slot = i * 2 + (flip ^= 1);
  let p = players[slot];
  if (!p) {
    p = createAudioPlayer(SOURCES[i]);
    players[slot] = p;
  }
  return p;
}

/** Plays a gem click; rapid successive calls (a drag streak) rise in pitch. Throttled to ~1 per 45 ms. */
export function playGem(volume = 0.55) {
  const now = Date.now();
  if (now - last < 45) return;
  streak = now - last < 380 ? streak + 1 : 0;
  last = now;
  if (getState().settings.muted) return;
  try {
    const p = player(Math.min(SOURCES.length - 1, Math.floor(streak / 3)));
    p.volume = volume;
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // decorative
  }
}
