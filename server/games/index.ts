import type { GameId } from '../../shared/constants.ts';
import { HotPotato } from './hotPotato.ts';
import { PaintArena } from './paintArena.ts';
import type { MiniGame } from './types.ts';

/** Every mini-game a room can play. */
const GAMES: Record<GameId, () => MiniGame> = {
  paint: () => new PaintArena(),
  potato: () => new HotPotato(),
};

export const createGame = (id: GameId): MiniGame => GAMES[id]();
