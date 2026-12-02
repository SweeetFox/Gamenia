import { Redirect, useLocalSearchParams } from 'expo-router';
import { gameById } from '@/hub/catalog';
import { LevelSelectScreen } from '@/hub/LevelSelectScreen';

export default function LevelsRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const meta = gameById(id);
  if (!meta) return <Redirect href="/" />;
  if (!meta.levels) return <Redirect href={{ pathname: '/play/[id]', params: { id: meta.id } }} />;
  return <LevelSelectScreen game={meta} />;
}
