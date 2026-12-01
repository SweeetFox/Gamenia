import type { ComponentType } from 'react';
import type { GameId } from '@/hub/catalog';
import ConnectedGame from './connected/ConnectedGame';
import FarkleGame from './farkle/FarkleGame';
import PinPullGame from './pin-pull/PinPullGame';
import SquadGame from './squad-runner/SquadGame';
import TowerGame from './tower-climb/TowerGame';
import VoxelGame from './voxel-smash/VoxelGame';
import WordSearchGame from './wordsearch/WordSearchGame';

/** Route id → game screen. Every entry is a fully playable game. */
export const GAME_COMPONENTS: Record<GameId, ComponentType> = {
  farkle: FarkleGame,
  connected: ConnectedGame,
  wordsearch: WordSearchGame,
  pinpull: PinPullGame,
  tower: TowerGame,
  squad: SquadGame,
  voxel: VoxelGame,
};
