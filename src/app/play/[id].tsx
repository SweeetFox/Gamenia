import { Redirect, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { GAME_COMPONENTS } from '@/games';
import { gameById } from '@/hub/catalog';
import { recordPlay } from '@/storage/store';

export default function PlayRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const meta = gameById(id);

  useEffect(() => {
    if (meta) recordPlay(meta.id);
  }, [meta]);

  if (!meta) return <Redirect href="/" />;
  const Game = GAME_COMPONENTS[meta.id];
  return <Game />;
}
