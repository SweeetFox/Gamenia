import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { applyThemeMode } from '@/design/theme';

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

export type ThemeMode = 'light' | 'dark';

export type Settings = {
  muted: boolean;
  /** UI theme; Light is the default on first launch. */
  theme: ThemeMode;
  /** Vibration feedback on/off. */
  haptics: boolean;
};

export type Profile = {
  nickname: string;
  /** Avatar badge id (see src/hub/avatars.ts). */
  avatar: string;
  /** App launches counted once per cold start. */
  sessions: number;
  /** Consecutive calendar days with at least one session. */
  streak: number;
  bestStreak: number;
  /** Local day key (YYYY-MM-DD) of the last session. */
  lastDay?: string;
};

export type SaveState = {
  version: 1;
  games: Record<string, GameProgress>;
  settings: Settings;
  profile: Profile;
};

const KEY = 'gamenia.save.v1';
const emptyProgress = (): GameProgress => ({ level: 0, best: 0, plays: 0, wins: 0 });
const DEFAULT_SETTINGS: Settings = { muted: false, theme: 'light', haptics: true };
const DEFAULT_PROFILE: Profile = { nickname: 'Player', avatar: 'fox', sessions: 0, streak: 0, bestStreak: 0 };

let state: SaveState = { version: 1, games: {}, settings: { ...DEFAULT_SETTINGS }, profile: { ...DEFAULT_PROFILE } };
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
        settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
        profile: { ...DEFAULT_PROFILE, ...(parsed.profile ?? {}) },
      };
    }
  } catch {
    // Corrupt or unavailable storage: start fresh rather than crash.
  }
  state = { ...state, profile: countSession(state.profile, new Date()) };
  applyThemeMode(state.settings.theme);
  loaded = true;
  emit();
  scheduleWrite();
}

const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** One session per cold start; the streak grows on consecutive days and resets after a gap. */
export function countSession(p: Profile, now: Date): Profile {
  const today = dayKey(now);
  const yesterday = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const streak = p.lastDay === today ? Math.max(1, p.streak) : p.lastDay === yesterday ? p.streak + 1 : 1;
  return { ...p, sessions: p.sessions + 1, streak, bestStreak: Math.max(p.bestStreak, streak), lastDay: today };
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
/** Per-level star ratings (1–3) live in `extra.stars` so old saves stay compatible. */
export function levelStars(p: GameProgress | undefined, level: number): number {
  const stars = p?.extra?.stars as Record<string, number> | undefined;
  return stars?.[String(level)] ?? 0;
}
export function recordLevelStars(id: string, level: number, stars: number) {
  updateProgress(id, (p) => {
    const prev = (p.extra?.stars as Record<string, number> | undefined) ?? {};
    const best = Math.max(prev[String(level)] ?? 0, Math.max(1, Math.min(3, Math.round(stars))));
    return { extra: { ...p.extra, stars: { ...prev, [String(level)]: best } } };
  });
}
export function recordScore(id: string, score: number) {
  updateProgress(id, (p) => ({ best: Math.max(p.best, score), lastPlayed: Date.now() }));
}

export function setMuted(muted: boolean) {
  setSettings({ muted });
}

export function setSettings(patch: Partial<Settings>) {
  state = { ...state, settings: { ...state.settings, ...patch } };
  if (patch.theme) applyThemeMode(patch.theme);
  emit();
  scheduleWrite();
}

export const setThemeSetting = (theme: ThemeMode) => setSettings({ theme });

export function updateProfile(patch: Partial<Profile>) {
  state = { ...state, profile: { ...state.profile, ...patch } };
  emit();
  scheduleWrite();
}

export function resetAll() {
  state = { ...state, games: {} };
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
export const useThemeMode = (): ThemeMode => useSave((s) => s.settings.theme);
export const useHapticsEnabled = () => useSave((s) => s.settings.haptics);
export const useProfile = () => useSave((s) => s.profile);
export const useLoaded = () => useSyncExternalStore(subscribe, () => loaded, () => loaded);
