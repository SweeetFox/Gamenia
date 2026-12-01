import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import { getState } from '@/storage/store';

/**
 * Sound-effect hooks. Players are created lazily and reused; muting is a global
 * persisted setting toggled from any game header.
 */
const sources = {
  tap: require('../../assets/sounds/tap.wav'),
  select: require('../../assets/sounds/select.wav'),
  success: require('../../assets/sounds/success.wav'),
  error: require('../../assets/sounds/error.wav'),
  win: require('../../assets/sounds/win.wav'),
  lose: require('../../assets/sounds/lose.wav'),
  roll: require('../../assets/sounds/roll.wav'),
  coin: require('../../assets/sounds/coin.wav'),
  pop: require('../../assets/sounds/pop.wav'),
  shoot: require('../../assets/sounds/shoot.wav'),
  boom: require('../../assets/sounds/boom.wav'),
  whoosh: require('../../assets/sounds/whoosh.wav'),
} as const;

export type SoundName = keyof typeof sources;

const players = new Map<SoundName, AudioPlayer>();
const lastPlayed = new Map<SoundName, number>();

export function playSound(name: SoundName, { volume = 1, throttleMs = 40 } = {}) {
  if (getState().settings.muted) return;
  const now = Date.now();
  if (now - (lastPlayed.get(name) ?? 0) < throttleMs) return;
  lastPlayed.set(name, now);
  try {
    let p = players.get(name);
    if (!p) {
      p = createAudioPlayer(sources[name]);
      players.set(name, p);
    }
    p.volume = volume;
    p.seekTo(0).catch(() => {});
    p.play();
  } catch {
    // Audio is decorative; never let it break gameplay.
  }
}
