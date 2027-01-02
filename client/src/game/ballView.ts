import type { Ball, Point } from '../../../shared/protocol.ts';

/** Corrections larger than this, in tiles, are shown at once; smaller ones are eased in */
const MAX_EASED_TILES = 12;
const EASE_PER_TICK = 0.8;
/** How close a loose ball has to be for you to see it where it is right now */
const NEAR = 6;
/** How long the ball takes to move between the two times it can be drawn at */
const SHIFT_MS = 180;

/**
 * Where to draw the ball.
 *
 * You are drawn where you are now, but everyone else a moment in the past (see
 * ArenaState), and the ball has to match whoever is playing it. At your feet,
 * or coming your way, it is predicted along with you. At someone else's, it is
 * drawn in the past with them. In between, it slides from one to the other.
 */
export class BallView {
  /** As predicted for right now, and one tick before */
  #ball: Ball;
  #before: Point;
  /** The part of a correction not yet shown */
  #offset: Point = { x: 0, y: 0 };
  /** What the server has told us, by server time */
  #path: { time: number; x: number; y: number }[] = [];
  /** 0 when drawn in the past, 1 when drawn now */
  #shift = 0;
  #drawnAt = 0;

  constructor(ball: Ball) {
    this.#ball = { ...ball };
    this.#before = { x: ball.x, y: ball.y };
  }

  /** Moves the prediction on by one tick. */
  step(play: (ball: Ball) => void): void {
    this.#before = { x: this.#ball.x, y: this.#ball.y };
    play(this.#ball);
    this.#offset.x *= EASE_PER_TICK;
    this.#offset.y *= EASE_PER_TICK;
  }

  hear(ball: Ball, time: number): void {
    this.#path.push({ time, x: ball.x, y: ball.y });
    if (this.#path.length > 30) this.#path.shift();
  }

  /** Replaces the prediction with a better one. `alpha` is how far we are between two ticks. */
  correct(ball: Ball, alpha: number): void {
    const dx = this.#ball.x - ball.x;
    const dy = this.#ball.y - ball.y;
    this.#ball = ball;
    if (dx === 0 && dy === 0) return;
    this.#before.x -= dx;
    this.#before.y -= dy;
    const eased = EASE_PER_TICK ** alpha;
    this.#offset.x += dx / eased;
    this.#offset.y += dy / eased;
    if (Math.hypot(this.#offset.x, this.#offset.y) > MAX_EASED_TILES) this.#offset = { x: 0, y: 0 };
  }

  /** `past` is the server time that others are being drawn at. */
  at(now: number, past: number, alpha: number, me: { id: string } & Point): Point {
    const eased = EASE_PER_TICK ** alpha;
    const x = mix(this.#before.x, this.#ball.x, alpha) + this.#offset.x * eased;
    const y = mix(this.#before.y, this.#ball.y, alpha) + this.#offset.y * eased;

    const { holder, last } = this.#ball;
    const mine = holder === me.id || (holder === null && (last === me.id || Math.hypot(x - me.x, y - me.y) < NEAR));
    const step = Math.max(0, now - this.#drawnAt) / SHIFT_MS;
    this.#drawnAt = now;
    this.#shift = Math.max(0, Math.min(1, this.#shift + (mine ? step : -step)));

    const before = this.#then(past);
    return { x: mix(before.x, x, this.#shift), y: mix(before.y, y, this.#shift) };
  }

  #then(time: number): Point {
    const next = this.#path.findIndex((p) => p.time > time);
    if (next === -1) return this.#path.at(-1) ?? this.#ball;
    const to = this.#path[next]!;
    const from = this.#path[next - 1] ?? to;
    const t = to === from ? 0 : (time - from.time) / (to.time - from.time);
    return { x: mix(from.x, to.x, t), y: mix(from.y, to.y, t) };
  }
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
