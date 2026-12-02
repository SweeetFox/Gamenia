import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { GAME_COMPONENTS } from '@/games';
import { gameById } from '@/hub/catalog';
import { getProgress, recordPlay } from '@/storage/store';

export default function PlayRoute() {
  const { id, level } = useLocalSearchParams<{ id: string; level?: string }>();
  const meta = gameById(id);

  useEffect(() => {
    if (meta) recordPlay(meta.id);
  }, [meta]);

  if (!meta) return <Redirect href="/" />;
  const Game = GAME_COMPONENTS[meta.id];
  let initialLevel: number | undefined;
  if (meta.levels) {
    // Clamp to what's unlocked so a stale/deep link can't skip ahead.
    const asked = Number.parseInt(level ?? '', 10);
    const unlocked = Math.min(getProgress(meta.id).level, meta.levels - 1);
    initialLevel = Number.isFinite(asked) ? Math.max(0, Math.min(asked, unlocked)) : unlocked;
  }
  return <Game initialLevel={initialLevel} />;
}
