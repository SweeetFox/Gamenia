import type { ComponentType } from 'react';
import type { GameId } from '@/hub/catalog';
import ConnectedGame from './connected/ConnectedGame';
import FarkleGame from './farkle/FarkleGame';
import PinPullGame from './pin-pull/PinPullGame';
import SquadGame from './squad-runner/SquadGame';
import TowerGame from './tower-climb/TowerGame';
import VoxelGame from './voxel-smash/VoxelGame';
import WordSearchGame from './wordsearch/WordSearchGame';
import Game2048 from './2048/Game2048';
import JewelColoringGame from './jewel-coloring/JewelColoringGame';
import JewelMosaicGame from './jewel-pile/JewelMosaicGame';
import RingsGame from './rings/RingsGame';
import MathSolitaireGame from './math-solitaire/MathSolitaireGame';
import CoinBounceGame from './coin-bounce/CoinBounceGame';
import SolitaireGame from './solitaire/SolitaireGame';

/** Props every game screen receives from the play route. */
export type GameProps = {
  /** Level chosen on the level-select screen (0-based); undefined for non-leveled games. */
  initialLevel?: number;
};

/** Route id → game screen. Every entry is a fully playable game. */
export const GAME_COMPONENTS: Record<GameId, ComponentType<GameProps>> = {
  farkle: FarkleGame,
  connected: ConnectedGame,
  wordsearch: WordSearchGame,
  pinpull: PinPullGame,
  tower: TowerGame,
  squad: SquadGame,
  voxel: VoxelGame,
  g2048: Game2048,
  jewel: JewelColoringGame,
  jmosaic: JewelMosaicGame,
  linkrings: RingsGame,
  msolitaire: MathSolitaireGame,
  coinbounce: CoinBounceGame,
  klondike: SolitaireGame,
};
