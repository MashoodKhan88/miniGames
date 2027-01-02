import { GRID_H, GRID_W, PLAYER_RADIUS, seconds, TICK_RATE } from './constants.ts';
import type { Ball, Mover, Team } from './protocol.ts';

// How the ball moves in Mini football. The server and the browser both use
// this, so that your own touches show at once. Distances are in tiles.

export const BALL_RADIUS = 0.85;
/** The first team to this many wins at once */
export const ENOUGH_GOALS = 5;
/** How far each goal reaches either side of the middle */
export const MOUTH = 5;
export const NET_DEPTH = 2;
/** The pitch has round corners, so the ball can't get stuck in them */
export const CORNER = 5;
const MIDDLE = GRID_H / 2;

/** How close to the ball counts as touching it. Forgives a little lag. */
export const REACH = PLAYER_RADIUS + BALL_RADIUS + 0.25;
const DASH_REACH = REACH + 0.5;
/** How far in front of you the ball is when you have it */
const AT_FEET = PLAYER_RADIUS + BALL_RADIUS - 0.05;
/** How far round you it can swing in one tick, in radians */
const SWING = 0.45;

// In tiles per second
const KICK = 34;
/** Opponents can't catch a ball going faster than this. It bounces off them. */
const CATCH = 17;
/** How much speed is left after each tick, and after a bounce */
const ROLL = 0.975;
const BOUNCE = 0.75;

/** Kicks within this angle of the goal bend to go in */
const AIM = 0.7;
/** How long before a kicker can touch the ball again, and before it can be stolen from its new owner */
const RETAKE = seconds(0.35);
export const SAFE = seconds(0.6);

export type Footballer = { id: string; team: Team; mover: Mover };

export const looseBall = (x: number, y: number): Ball =>
  ({ x, y, vx: 0, vy: 0, holder: null, team: null, last: null, safe: 0 });

/** Lets a player who has just moved carry, kick, take or block the ball. Stealing is up to the server. */
export function touchBall(ball: Ball, player: Footballer, mouth: number): 'took' | 'kicked' | 'blocked' | null {
  const { id, team, mover } = player;
  const dashing = mover.dashTicks > 0;
  if (ball.holder === id) {
    carry(ball, mover, mouth, dashing ? Math.PI : SWING);
    if (!dashing) return null;
    kick(ball, player, mouth);
    return 'kicked';
  }
  if (ball.holder !== null || goalFor(ball) !== null) return null;
  if (ball.last === id && ball.safe > 0) return null;
  const distance = Math.hypot(ball.x - mover.x, ball.y - mover.y);
  if (distance > (dashing ? DASH_REACH : REACH)) return null;

  if (dashing) {
    kick(ball, player, mouth);
    return 'kicked';
  }
  if (isTooFast(ball, team)) return blockBall(ball, player) ? 'blocked' : null;
  takeBall(ball, player);
  return 'took';
}

export function takeBall(ball: Ball, { id, team }: Footballer): void {
  Object.assign(ball, { holder: id, last: id, team, safe: SAFE, vx: 0, vy: 0 });
}

/** Moves a loose ball by one tick. */
export function stepBall(ball: Ball, mouth: number): void {
  if (ball.safe > 0) ball.safe--;
  if (ball.holder !== null) return;
  ball.x += ball.vx / TICK_RATE;
  ball.y += ball.vy / TICK_RATE;
  const roll = Math.hypot(ball.vx, ball.vy) < 0.4 ? 0 : ROLL;
  ball.vx *= roll;
  ball.vy *= roll;
  bounce(ball, mouth);
}

/** Which team has scored, if the ball is over a line */
export const goalFor = (ball: Ball): Team | null => (ball.x < 0 ? 1 : ball.x > GRID_W ? 0 : null);

/** Keeps the ball in front of a player, swinging it round if they have turned. */
function carry(ball: Ball, mover: Mover, mouth: number, swing: number): void {
  const at = Math.atan2(ball.y - mover.y, ball.x - mover.x);
  const facing = Math.atan2(mover.fy, mover.fx);
  const turn = Math.atan2(Math.sin(facing - at), Math.cos(facing - at));
  const angle = at + Math.max(-swing, Math.min(swing, turn));
  ball.y = clamp(mover.y + Math.sin(angle) * AT_FEET, BALL_RADIUS, GRID_H - BALL_RADIUS);
  const line = isInMouth(ball, mouth) ? BALL_RADIUS - NET_DEPTH : BALL_RADIUS;
  ball.x = clamp(mover.x + Math.cos(angle) * AT_FEET, line, GRID_W - line);
}

function kick(ball: Ball, { id, team, mover }: Footballer, mouth: number): void {
  const { x, y } = aim(ball, team, mover, mouth);
  Object.assign(ball, { holder: null, last: id, team, safe: RETAKE, vx: x * KICK, vy: y * KICK });
}

/** The way a kick goes: where you face, bent towards the goal if that is nearly where you face. */
function aim(ball: Ball, team: Team, { fx, fy }: Mover, mouth: number): { x: number; y: number } {
  const dx = (team === 0 ? GRID_W : 0) - ball.x;
  // Aiming at the nearest part of the goal means you can still choose a side
  const ahead = dx * fx > 0 ? ball.y + (fy / fx) * dx : ball.y;
  const dy = clamp(ahead, MIDDLE - mouth + 1.5, MIDDLE + mouth - 1.5) - ball.y;
  const length = Math.hypot(dx, dy);
  if (length === 0 || (dx * fx + dy * fy) / length < Math.cos(AIM)) return { x: fx, y: fy };
  return { x: dx / length, y: dy / length };
}

const isTooFast = (ball: Ball, team: Team): boolean => ball.team !== team && Math.hypot(ball.vx, ball.vy) > CATCH;

/** An opponent's ball that is too fast to catch bounces off, losing speed. Returns whether it did. */
export function blockBall(ball: Ball, { id, team, mover }: Footballer): boolean {
  const distance = Math.hypot(ball.x - mover.x, ball.y - mover.y);
  if (ball.holder !== null || goalFor(ball) !== null || distance > REACH || !isTooFast(ball, team)) return false;
  const nx = distance > 0 ? (ball.x - mover.x) / distance : mover.fx;
  const ny = distance > 0 ? (ball.y - mover.y) / distance : mover.fy;
  const towards = ball.vx * nx + ball.vy * ny;
  if (towards >= 0) return false;
  ball.vx = (ball.vx - 2 * towards * nx) * 0.6;
  ball.vy = (ball.vy - 2 * towards * ny) * 0.6;
  ball.last = id;
  ball.team = team;
  return true;
}

const isInMouth = (ball: Ball, mouth: number): boolean => Math.abs(ball.y - MIDDLE) < mouth - 0.3;

function bounce(ball: Ball, mouth: number): void {
  const inNet = goalFor(ball) !== null;
  if (!inNet && !isInMouth(ball, mouth)) {
    if (ball.x < BALL_RADIUS) { ball.x = BALL_RADIUS; ball.vx = Math.abs(ball.vx) * BOUNCE; }
    if (ball.x > GRID_W - BALL_RADIUS) { ball.x = GRID_W - BALL_RADIUS; ball.vx = -Math.abs(ball.vx) * BOUNCE; }
    bounceOffCorner(ball);
  }
  const top = inNet ? MIDDLE - mouth + BALL_RADIUS : BALL_RADIUS;
  if (ball.y < top) { ball.y = top; ball.vy = Math.abs(ball.vy) * BOUNCE; }
  if (ball.y > GRID_H - top) { ball.y = GRID_H - top; ball.vy = -Math.abs(ball.vy) * BOUNCE; }
  if (!inNet) return;
  // The net soaks it up
  const back = BALL_RADIUS - NET_DEPTH;
  ball.x = clamp(ball.x, back, GRID_W - back);
  ball.vx *= 0.7;
  ball.vy *= 0.8;
}

function bounceOffCorner(ball: Ball): void {
  const cx = clamp(ball.x, CORNER, GRID_W - CORNER);
  const cy = clamp(ball.y, CORNER, GRID_H - CORNER);
  const dx = ball.x - cx;
  const dy = ball.y - cy;
  const distance = Math.hypot(dx, dy);
  // Along the straight sides one of these is 0, and the walls deal with it
  if (dx === 0 || dy === 0 || distance <= CORNER - BALL_RADIUS) return;
  const [nx, ny] = [dx / distance, dy / distance];
  ball.x = cx + nx * (CORNER - BALL_RADIUS);
  ball.y = cy + ny * (CORNER - BALL_RADIUS);
  const out = ball.vx * nx + ball.vy * ny;
  if (out <= 0) return;
  ball.vx -= (1 + BOUNCE) * out * nx;
  ball.vy -= (1 + BOUNCE) * out * ny;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
