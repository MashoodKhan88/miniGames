import type { GameId } from '../../shared/constants.ts';
import { FallingFloor } from './fallingFloor.ts';
import { HotPotato } from './hotPotato.ts';
import { PaintArena } from './paintArena.ts';
import { SumoBump } from './sumoBump.ts';
import type { MiniGame } from './types.ts';

/** Every mini-game a room can play. */
const GAMES: Record<GameId, () => MiniGame> = {
  paint: () => new PaintArena(),
  potato: () => new HotPotato(),
  floor: () => new FallingFloor(),
  sumo: () => new SumoBump(),
};

export const createGame = (id: GameId): MiniGame => GAMES[id]();
