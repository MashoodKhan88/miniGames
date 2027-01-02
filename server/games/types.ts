import type { GameSnapshot, GameTick, Input } from '../../shared/protocol.ts';

/**
 * What a room needs from a mini-game. Rooms handle people, chat and phases and
 * know nothing about the rules; games know nothing about rooms or sockets.
 */
export interface MiniGame {
  addPlayer(id: string, color: number): void;
  removePlayer(id: string): void;
  /** Start afresh with the same players. In practice, during warm-up, nobody can lose. */
  reset(practice: boolean): void;
  /** While frozen nobody moves and nothing scores */
  setFrozen(frozen: boolean): void;
  /** Queue controls from a player. They are applied by later ticks. */
  input(id: string, inputs: Input[]): void;
  tick(): void;
  /** Everything, for someone who has just arrived */
  snapshot(): GameSnapshot;
  /** What changed since this was last called */
  changes(): GameTick;
  /** Points per player id */
  scores(): Record<string, number>;
  /** The most points there are to win, for turning scores into shares */
  readonly maxScore: number;
  /** Whether a round has a time limit. Either way, it ends early once `finished`. */
  readonly timed: boolean;
  /** How long a round is, if not 1 times the usual */
  readonly length?: number;
  /** Whether the round has been decided */
  readonly finished: boolean;
  /** Called when time runs out. Returns true to play on until `finished`. */
  extraTime?(): boolean;
  /** Who has won. If a game doesn't say, it is whoever scored the most. */
  winners?(): string[];
}
