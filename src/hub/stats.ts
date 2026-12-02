import type { GameProgress } from '@/storage/store';
import { GAMES, type GameMeta } from './catalog';

export type PlayerStats = {
  levelsCleared: number;
  levelsTotal: number;
  stars: number;
  starsTotal: number;
  plays: number;
  wins: number;
  gamesTried: number;
  /** Most-played games first (only games with at least one play). */
  favorites: { game: GameMeta; plays: number }[];
};

function starsOf(p: GameProgress | undefined): number {
  const s = p?.extra?.stars as Record<string, number> | undefined;
  return s ? Object.values(s).reduce((a, b) => a + (typeof b === 'number' ? b : 0), 0) : 0;
}

/** Levels beaten in a leveled game (`level` = highest unlocked index; a starred last level also counts). */
function clearedOf(g: GameMeta, p: GameProgress | undefined): number {
  if (!g.levels || !p) return 0;
  const stars = (p.extra?.stars as Record<string, number> | undefined) ?? {};
  const lastStarred = (stars[String(g.levels - 1)] ?? 0) > 0;
  return Math.min(g.levels, Math.max(p.level, 0) + (lastStarred && p.level >= g.levels - 1 ? 1 : 0));
}

/** Aggregates the whole local save into profile stats. Pure, cheap enough to run per render. */
export function computeStats(games: Record<string, GameProgress | undefined>): PlayerStats {
  let levelsCleared = 0;
  let levelsTotal = 0;
  let stars = 0;
  let plays = 0;
  let wins = 0;
  let gamesTried = 0;
  const favorites: { game: GameMeta; plays: number }[] = [];
  for (const g of GAMES) {
    const p = games[g.id];
    if (g.levels) levelsTotal += g.levels;
    if (!p) continue;
    levelsCleared += clearedOf(g, p);
    if (g.levels) stars += starsOf(p);
    plays += p.plays;
    wins += p.wins;
    if (p.plays > 0) {
      gamesTried += 1;
      favorites.push({ game: g, plays: p.plays });
    }
  }
  favorites.sort((a, b) => b.plays - a.plays);
  return { levelsCleared, levelsTotal, stars, starsTotal: levelsTotal * 3, plays, wins, gamesTried, favorites };
}
