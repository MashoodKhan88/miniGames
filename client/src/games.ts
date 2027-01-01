import type { GameId } from '../../shared/constants.ts';

type GameInfo = {
  name: string;
  /** One line that says what you do */
  pitch: string;
  rules: string[];
  /** Shown while playing */
  hint: string;
};

/** What players are told about each game. */
export const GAMES: Record<GameId, GameInfo> = {
  paint: {
    name: 'Paint Arena',
    pitch: 'Cover more of the floor than your friends in 60 seconds.',
    rules: [
      'You leave a trail of your colour wherever you go.',
      'Painting over someone else’s colour takes it from them.',
      'Run over a splat to burst it into a big circle of your colour.',
    ],
    hint: 'Cover the most floor in 60 seconds. Run over a splat to burst it in your colour.',
  },
  potato: {
    name: 'Hot Potato',
    pitch: 'Get rid of the bomb before it goes off.',
    rules: [
      'Touch someone to pass them the bomb.',
      'Whoever has it when it goes off is out. Watch it pulse faster as time runs out.',
      'The last one in wins. It’s best with three or more.',
    ],
    hint: 'Touch someone to pass the bomb. Whoever has it when it goes off is out.',
  },
};
