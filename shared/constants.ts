// Every number that shapes the game. Times are in ticks (30 per second)
// so the server, the browser and the tests all count the same way.

export const TICK_RATE = 30;
export const TICK_MS = 1000 / TICK_RATE;
export const seconds = (s: number): number => Math.round(s * TICK_RATE);

// Floor, in tiles
export const GRID_W = 48;
export const GRID_H = 27;

// Movement, in tiles and tiles per second
export const PLAYER_RADIUS = 0.8;
/** Tiles are painted when their centre is this close, which makes trails 2 or 3 tiles wide */
export const PAINT_RADIUS = 1.05;
export const PLAYER_SPEED = 9;
export const DASH_MULTIPLIER = 2.5;
export const DASH_TICKS = seconds(0.2);
export const DASH_COOLDOWN_TICKS = seconds(3);

// Being pushed, in tiles per second
/** How much of a push is left after each tick */
export const PUSH_FADE = 0.88;
/** At this speed or more your controls do nothing. Below it, they return bit by bit. */
export const PUSH_STUN = 14;

// Paint bombs
export const BOMB_RADIUS = 3;
export const BOMB_INTERVAL_TICKS = seconds(5);
export const MAX_BOMBS = 3;

// How many ticks' worth of late inputs a player may catch up on at once
export const INPUT_ALLOWANCE = 10;

/** The mini-games. Each room is for one of them. */
export const GAME_IDS = ['paint', 'potato', 'floor', 'sumo', 'snake', 'football', 'kart'] as const;
export type GameId = (typeof GAME_IDS)[number];

/** Games with computer players, which one person can start */
export const SOLO_GAMES: readonly GameId[] = ['kart'];

// Rooms
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;
export const MAX_ROOMS = 100;
export const ROOM_CODE_LENGTH = 4;
export const NAME_MAX = 16;

/** `hold` is how long a dropped player's place is kept, which is longer during warm-up */
export type Timings = { countdown: number; round: number; results: number; hold: number; warmupHold: number };
export const TIMINGS: Timings = {
  countdown: seconds(3),
  round: seconds(60),
  results: seconds(8),
  hold: seconds(15),
  // Phones pause the page when you switch apps, as you do to send someone the link
  warmupHold: seconds(120),
};

// Falling floor: the floor is made of square slabs, this many tiles across.
// Tiles numbered 1 to MAX_PLAYERS are paint, so these follow on from that.
export const SLAB = 3;
export const SOLID = 0;
export const CRACKED = MAX_PLAYERS + 1;
/** About to fall */
export const SHAKING = MAX_PLAYERS + 2;
export const GONE = MAX_PLAYERS + 3;

// Chat
export const CHAT_MAX = 200;
export const CHAT_HISTORY = 50;
export const CHAT_BURST = 5;
export const CHAT_WINDOW_TICKS = seconds(5);

// How far in the past other players are drawn, so there is always a known
// position on either side to move smoothly between. It grows on a connection
// where messages arrive unevenly, but only up to a point.
export const INTERPOLATION_MS = 100;
export const MAX_INTERPOLATION_MS = 260;
