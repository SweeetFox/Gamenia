import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';

/**
 * Local persistence (AsyncStorage = the React Native equivalent of UserDefaults).
 * The whole save is one small JSON blob kept in memory and written through with a debounce.
 */
export type GameProgress = {
  /** Highest unlocked level index (0-based). */
  level: number;
  /** Game-defined best score (higher is better). */
  best: number;
  plays: number;
  wins: number;
  lastPlayed?: number;
  /** Free-form per-game data (e.g. found words for the current puzzle). */
  extra?: Record<string, unknown>;
};

export type SaveState = {
  version: 1;
  games: Record<string, GameProgress>;
  settings: { muted: boolean };
};

const KEY = 'gamenia.save.v1';
const emptyProgress = (): GameProgress => ({ level: 0, best: 0, plays: 0, wins: 0 });

let state: SaveState = { version: 1, games: {}, settings: { muted: false } };
let loaded = false;
const listeners = new Set<() => void>();
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function emit() {
  listeners.forEach((l) => l());
}

function scheduleWrite() {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = setTimeout(() => {
    AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, 250);
}

export async function loadSave(): Promise<void> {
  if (loaded) return;
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SaveState>;
      state = {
        version: 1,
        games: parsed.games ?? {},
        settings: { muted: false, ...(parsed.settings ?? {}) },
      };
    }
  } catch {
    // Corrupt or unavailable storage: start fresh rather than crash.
  }
  loaded = true;
  emit();
}

export function getState(): SaveState {
  return state;
}

export function getProgress(id: string): GameProgress {
  return state.games[id] ?? emptyProgress();
}

export function updateProgress(id: string, patch: Partial<GameProgress> | ((p: GameProgress) => Partial<GameProgress>)) {
  const prev = getProgress(id);
  const next = { ...prev, ...(typeof patch === 'function' ? patch(prev) : patch) };
  state = { ...state, games: { ...state.games, [id]: next } };
  emit();
  scheduleWrite();
}

/** Convenience helpers games call on result screens. */
export function recordPlay(id: string) {
  updateProgress(id, (p) => ({ plays: p.plays + 1, lastPlayed: Date.now() }));
}
export function recordWin(id: string, opts: { score?: number; unlockLevel?: number } = {}) {
  updateProgress(id, (p) => ({
    wins: p.wins + 1,
    best: opts.score !== undefined ? Math.max(p.best, opts.score) : p.best,
    level: opts.unlockLevel !== undefined ? Math.max(p.level, opts.unlockLevel) : p.level,
    lastPlayed: Date.now(),
  }));
}
export function recordScore(id: string, score: number) {
  updateProgress(id, (p) => ({ best: Math.max(p.best, score), lastPlayed: Date.now() }));
}

export function setMuted(muted: boolean) {
  state = { ...state, settings: { ...state.settings, muted } };
  emit();
  scheduleWrite();
}

export function resetAll() {
  state = { version: 1, games: {}, settings: state.settings };
  emit();
  scheduleWrite();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Subscribe a component to the save. Keep selectors cheap and return stable references. */
export function useSave<T>(selector: (s: SaveState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

export const useProgress = (id: string) => useSave((s) => s.games[id]) ?? emptyProgress();
export const useMuted = () => useSave((s) => s.settings.muted);
export const useLoaded = () => useSyncExternalStore(subscribe, () => loaded, () => loaded);
