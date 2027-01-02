import type { GameId } from '../../shared/constants.ts';

type GameInfo = {
  name: string;
  /** One line that says what you do */
  pitch: string;
  rules: string[];
  /** Shown while playing */
  hint: string;
  /** Whether players go out one by one, rather than all playing to the end for points */
  knockout: boolean;
  /** What the dash button says, if not "Dash" */
  dash?: string;
  /** How to play on a keyboard, if not by moving and dashing */
  keyboard?: string;
  /** What happened to a player who went out: told to them, and to everyone else */
  death?: { you: string; them: string };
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
    knockout: false,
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
    knockout: true,
    death: { you: 'The bomb went off in your hands', them: 'blew up' },
  },
  floor: {
    name: 'Falling Floor',
    pitch: 'Keep moving. The floor won’t hold you for long.',
    rules: [
      'Your first step on a slab cracks it. Step on it again, or stay on it, and it falls.',
      'Fall into the pit and you’re out. The last one standing wins.',
      'Dash to jump over a gap.',
    ],
    hint: 'Keep moving. Cracked slabs fall if you stay or step on them again. Dash to jump a gap.',
    knockout: true,
    death: { you: 'You fell into the lava', them: 'fell into the lava' },
  },
  sumo: {
    name: 'Sumo Bump',
    pitch: 'Knock everyone off the ring before it shrinks away.',
    rules: [
      'Dash into someone to send them flying.',
      'Go over the edge and you’re out. The last one on the ring wins.',
      'Dash takes 3 seconds to recharge, so don’t miss.',
    ],
    hint: 'Dash into people to knock them off. Stay on the ring, which keeps shrinking.',
    knockout: true,
    death: { you: 'You went over the edge', them: 'went over the edge' },
  },
  snake: {
    name: 'Snake Arena',
    pitch: 'Eat, grow, and make everyone else crash into you.',
    rules: [
      'Eat berries to grow longer.',
      'Run into another snake or the hedge and you’re out. Crossing your own body is fine.',
      'If two snakes crash head to head, the longer one survives.',
      'The last one in wins. After 60 seconds, it’s the longest.',
    ],
    hint: 'Eat berries to grow. Don’t run into other snakes or the hedge. Dash to cut people off.',
    knockout: true,
    death: { you: 'You crashed', them: 'crashed' },
  },
  football: {
    name: 'Mini Football',
    pitch: 'Two teams, one ball. Get it in the other team’s goal.',
    rules: [
      'Run into the ball and it sticks to your feet. Press Kick to shoot the way you’re facing.',
      'Touch whoever has the ball to steal it. Kick also makes you dash, and dashing into them sends them flying.',
      'First to 5 goals wins, or whoever is ahead after 90 seconds.',
      'If it’s level, the next goal wins, and the goals get wider until someone scores.',
    ],
    hint: 'Run into the ball to take it, then kick. Touch whoever has it to steal it.',
    knockout: false,
    dash: 'Kick',
  },
  kart: {
    name: 'Kart Race',
    pitch: 'Three laps. Grab boxes, dodge bananas, and get home first.',
    rules: [
      'Your kart goes by itself. You only steer, and pull back to brake.',
      'Drive through a box for a turbo, a banana, a rocket or a shield.',
      'Hold a sharp turn until you see sparks, then straighten up for a boost.',
      'Play alone or with friends. Computer drivers fill the empty places.',
    ],
    hint: 'The kart drives itself forward. Boxes give you items. Arrows on the road, and long slides round bends, give you a boost.',
    knockout: false,
    keyboard: 'Steer with A and D or the arrow keys. Brake with S. Use your item with Space.',
  },
};
