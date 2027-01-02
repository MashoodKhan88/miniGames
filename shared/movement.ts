import {
  DASH_COOLDOWN_TICKS, DASH_MULTIPLIER, DASH_TICKS,
  GRID_H, GRID_W, PLAYER_RADIUS, PLAYER_SPEED, PUSH_FADE, PUSH_STUN, TICK_RATE,
} from './constants.ts';
import { type KartMover, stepKart } from './kart.ts';
import type { Input, Mover } from './protocol.ts';

export function createMover(x: number, y: number): Mover {
  return { x, y, fx: 1, fy: 0, dashTicks: 0, cooldown: 0, speed: 1, vx: 0, vy: 0 };
}

/**
 * Advances one player by one tick.
 *
 * The server runs this to decide where everyone is. The browser runs the same
 * function on its own player so movement feels instant. Because both sides do
 * identical arithmetic, the prediction is normally exactly right.
 */
export function stepMover(m: Mover, input: Input): void {
  if (m.kart) return stepKart(m as KartMover, input);
  const steering = input.dx !== 0 || input.dy !== 0;
  const moving = steering || m.turn !== undefined;
  if (steering) {
    const length = Math.hypot(input.dx, input.dy);
    face(m, input.dx / length, input.dy / length);
  }

  if (input.dash && m.cooldown === 0) {
    m.dashTicks = DASH_TICKS;
    m.cooldown = m.recharge ?? DASH_COOLDOWN_TICKS;
  }

  const pushed = Math.hypot(m.vx, m.vy);
  if (moving || m.dashTicks > 0 || pushed > 0) {
    const grip = Math.max(0, 1 - pushed / PUSH_STUN);
    const speed = moving || m.dashTicks > 0
      ? PLAYER_SPEED * m.speed * grip * (m.dashTicks > 0 ? DASH_MULTIPLIER : 1) : 0;
    m.x = clamp(m.x + (m.fx * speed + m.vx) / TICK_RATE, PLAYER_RADIUS, GRID_W - PLAYER_RADIUS);
    m.y = clamp(m.y + (m.fy * speed + m.vy) / TICK_RATE, PLAYER_RADIUS, GRID_H - PLAYER_RADIUS);
  }

  // Comes to a complete stop, rather than creeping for ever
  const left = pushed * PUSH_FADE < 0.5 ? 0 : PUSH_FADE;
  m.vx *= left;
  m.vy *= left;
  if (m.dashTicks > 0) m.dashTicks--;
  if (m.cooldown > 0) m.cooldown--;
}

/** Faces a new way: at once, or for a snake, only as far as it can turn. */
function face(m: Mover, x: number, y: number): void {
  const turn = m.turn ?? Math.PI;
  if (m.fx * x + m.fy * y >= Math.cos(turn)) {
    m.fx = x;
    m.fy = y;
    return;
  }
  // Whichever way round is shorter
  const angle = m.fx * y - m.fy * x >= 0 ? turn : -turn;
  const fx = m.fx * Math.cos(angle) - m.fy * Math.sin(angle);
  const fy = m.fx * Math.sin(angle) + m.fy * Math.cos(angle);
  const length = Math.hypot(fx, fy);
  m.fx = fx / length;
  m.fy = fy / length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
