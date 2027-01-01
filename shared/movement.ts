import {
  DASH_COOLDOWN_TICKS, DASH_MULTIPLIER, DASH_TICKS,
  GRID_H, GRID_W, PLAYER_RADIUS, PLAYER_SPEED, TICK_RATE,
} from './constants.ts';
import type { Input, Mover } from './protocol.ts';

export function createMover(x: number, y: number): Mover {
  return { x, y, fx: 1, fy: 0, dashTicks: 0, cooldown: 0, speed: 1 };
}

/**
 * Advances one player by one tick.
 *
 * The server runs this to decide where everyone is. The browser runs the same
 * function on its own player so movement feels instant. Because both sides do
 * identical arithmetic, the prediction is normally exactly right.
 */
export function stepMover(m: Mover, input: Input): void {
  const moving = input.dx !== 0 || input.dy !== 0;
  if (moving) {
    const length = Math.hypot(input.dx, input.dy);
    m.fx = input.dx / length;
    m.fy = input.dy / length;
  }

  if (input.dash && m.cooldown === 0) {
    m.dashTicks = DASH_TICKS;
    m.cooldown = DASH_COOLDOWN_TICKS;
  }

  if (moving || m.dashTicks > 0) {
    const speed = PLAYER_SPEED * m.speed * (m.dashTicks > 0 ? DASH_MULTIPLIER : 1);
    m.x = clamp(m.x + (m.fx * speed) / TICK_RATE, PLAYER_RADIUS, GRID_W - PLAYER_RADIUS);
    m.y = clamp(m.y + (m.fy * speed) / TICK_RATE, PLAYER_RADIUS, GRID_H - PLAYER_RADIUS);
  }

  if (m.dashTicks > 0) m.dashTicks--;
  if (m.cooldown > 0) m.cooldown--;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
