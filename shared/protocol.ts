// Every message that crosses the network, in one place.

import type { GameId } from './constants.ts';

export type Axis = -1 | 0 | 1;
export type Point = { x: number; y: number };

/** One tick of a player's controls. `seq` counts up so the server can say how far it got. */
export type Input = {
  seq: number; dx: Axis; dy: Axis; dash: boolean;
  /** Kart race: how far the wheel is turned, from -1 for left to 1 for right. Without it, `dx` decides. */
  steer?: number;
};

/** A player's movement state. The server and the browser step it with the same function. */
export type Mover = {
  x: number;
  y: number;
  /** Facing, as a unit vector */
  fx: number;
  fy: number;
  dashTicks: number;
  cooldown: number;
  /** Normally 1. Some mini-games make a player faster. */
  speed: number;
  /** A push from someone else, in tiles per second. It fades by itself. */
  vx: number;
  vy: number;
  /** Snakes only: how far they can turn in one tick, in radians. They never stop. */
  turn?: number;
  /** How many ticks a dash takes to recharge, if not the usual */
  recharge?: number;
  /** Kart race only. Then `vx` and `vy` are how fast the kart is going, not a push. */
  kart?: Kart;
};

export type Item = 'turbo' | 'banana' | 'rocket' | 'shield';
/** Everything about a kart apart from where it is. Times are in ticks. */
export type Kart = {
  /** Which track it is on, the nearest point of it, and how many times it has crossed the line */
  track: number;
  at: number;
  lap: number;
  /** What the driver asks for: how far to turn, and 1 to go or -1 to brake */
  steer: number;
  go: Axis;
  /** How far the wheels have got with turning */
  wheel: number;
  /** How long it has been sliding round a bend, which earns a boost. Negative to the left. */
  drift: number;
  boost: number;
  spin: number;
  /** Can't be spun round */
  safe: number;
  shield: number;
  item: Item | null;
  /** Whether the button was down, as holding it uses only one item */
  pressed: boolean;
  /** Has finished, so it drives itself */
  done: boolean;
};

// --- The game on the floor ---------------------------------------------------

export type PlayerFrame = Mover & {
  id: string; color: number; lastSeq: number;
  /** Kart race: how many ticks of this player's controls are late, and so not in here yet */
  behind?: number;
};
export type Bomb = { id: number; x: number; y: number };
/** Something to show once. `hit` is one player knocking another, rather than a splat or a fall. */
export type Burst = { x: number; y: number; color: number; hit?: true };

/** Hot potato: who has the bomb, and how urgent it looks */
export type PotatoState = { holder: string | null; stage: 0 | 1 | 2 };

/** Mini football: 0 defends the left and 1 the right */
export type Team = 0 | 1;
/** Mini football. Speeds are in tiles per second. */
export type Ball = Point & {
  vx: number;
  vy: number;
  /** Who has it at their feet */
  holder: string | null;
  /** Who touched it last, and their team */
  last: string | null;
  team: Team | null;
  /** Ticks until it can be stolen, or until whoever kicked it can touch it again */
  safe: number;
};
/** `mouth` is how far each goal reaches either side of the middle, in tiles */
export type FootballState = { ball: Ball; goals: [number, number]; mouth: number };
/** Who the goal counts for, and who touched the ball last */
export type Goal = { team: Team; by: string | null; own: boolean };

/** Kart race: something lying on the road */
export type Banana = Point & { id: number };
/** A rocket follows the road. `at` and `side` are where on it; see track.ts. */
export type Rocket = { id: number; by: string; at: number; along: number; side: number };
export type Racer = { id: string; name: string; color: number };
/** Kart race: everything but the karts, which are in `players` */
export type RaceState = {
  track: number;
  /** Computer drivers */
  bots: Racer[];
  /** Which item boxes have been taken and aren't back yet */
  taken: number[];
  bananas: Banana[];
  rockets: Rocket[];
  /** Everyone's ids, first to last */
  order: string[];
  /** How many ticks each finisher took */
  times: Record<string, number>;
  /** Ticks until the race ends for those still driving, once someone has finished */
  endsIn: number | null;
};

/** Everything needed to draw the floor from nothing. */
export type GameSnapshot = {
  tick: number;
  frozen: boolean;
  players: PlayerFrame[];
  /**
   * One entry per tile: 0 is unpainted, otherwise colour + 1. Falling floor adds
   * CRACKED, SHAKING and GONE. In Snake arena each of these is a dot to eat.
   */
  floor: number[];
  bombs: Bomb[];
  scores: Record<string, number>;
  /** In games with knockouts, the ids of players who are out */
  out?: string[];
  potato?: PotatoState;
  /** Sumo bump: the radius of the ring, in tiles */
  ring?: number;
  /** Snake arena: how long each snake is, in tiles */
  lengths?: Record<string, number>;
  /** Snake arena: each body from the head back, as x, y, x, y and so on */
  bodies?: Record<string, number[]>;
  /** Mini football. Each player's colour is their team's. */
  football?: FootballState;
  teams?: Record<string, Team>;
  race?: RaceState;
};

/** What changed since the previous tick. */
export type GameTick = {
  tick: number;
  frozen: boolean;
  players: PlayerFrame[];
  /** Flat pairs: tile index, new value */
  tiles: number[];
  bombs?: Bomb[];
  bursts?: Burst[];
  scores?: Record<string, number>;
  out?: string[];
  potato?: PotatoState;
  ring?: number;
  lengths?: Record<string, number>;
  /** Only for snakes that have just started again. Otherwise, a body follows its head. */
  bodies?: Record<string, number[]>;
  football?: FootballState;
  /** Only when someone joins, leaves or changes sides */
  teams?: Record<string, Team>;
  /** Someone has just scored */
  goal?: Goal;
  /** Only the parts that have changed */
  race?: Partial<RaceState>;
};

// --- Rooms -------------------------------------------------------------------

export type Phase = 'warmup' | 'countdown' | 'round' | 'results';

export type RoomPlayer = { id: string; name: string; color: number; connected: boolean };
export type Standing = { id: string; wins: number; totalShare: number };
export type RoundResult = { id: string; name: string; color: number; share: number; won: boolean };

export type RoomState = {
  code: string;
  hostId: string;
  game: GameId;
  phase: Phase;
  /** Time left in this phase, or null if it doesn't end by itself */
  msLeft: number | null;
  players: RoomPlayer[];
  standings: Standing[];
  results: RoundResult[] | null;
};

export type RoomSummary = { code: string; host: string; players: number; max: number; phase: Phase; game: GameId };

/** `from` is null for system lines such as "Sam joined". */
export type ChatMessage = { id: number; from: { name: string; color: number } | null; text: string };

export type JoinReply =
  | { ok: true; code: string; playerId: string; token: string }
  | { ok: false; error: string };

// --- Socket.IO events ----------------------------------------------------------

export type ServerToClient = {
  info: (info: { lanOrigin: string | null }) => void;
  lobby: (rooms: RoomSummary[]) => void;
  /** How many people have the site open, sent to those who aren't in a room */
  online: (people: number) => void;
  room: (state: RoomState) => void;
  snapshot: (snapshot: GameSnapshot) => void;
  tick: (tick: GameTick) => void;
  chat: (message: ChatMessage) => void;
  chatHistory: (messages: ChatMessage[]) => void;
  /** You are no longer in the room, and why */
  closed: (reason: string) => void;
};

export type ClientToServer = {
  create: (name: string, game: GameId, reply: (r: JoinReply) => void) => void;
  join: (code: string, name: string, reply: (r: JoinReply) => void) => void;
  resume: (code: string, token: string, reply: (r: JoinReply) => void) => void;
  leave: () => void;
  start: (reply: (error: string | null) => void) => void;
  input: (inputs: Input[]) => void;
  chat: (text: string, reply: (error: string | null) => void) => void;
};
