import type { GameId } from '../../shared/constants.ts';
import { FallingFloor } from './fallingFloor.ts';
import { HotPotato } from './hotPotato.ts';
import { KartRace } from './kartRace.ts';
import { MiniFootball } from './miniFootball.ts';
import { PaintArena } from './paintArena.ts';
import { SnakeArena } from './snakeArena.ts';
import { SumoBump } from './sumoBump.ts';
import type { MiniGame } from './types.ts';

/** Every mini-game a room can play. */
const GAMES: Record<GameId, () => MiniGame> = {
  paint: () => new PaintArena(),
  potato: () => new HotPotato(),
  floor: () => new FallingFloor(),
  sumo: () => new SumoBump(),
  snake: () => new SnakeArena(),
  football: () => new MiniFootball(),
  kart: () => new KartRace(),
};

export const createGame = (id: GameId): MiniGame => GAMES[id]();
