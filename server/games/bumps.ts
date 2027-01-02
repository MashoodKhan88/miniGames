import { PLAYER_RADIUS, seconds } from '../../shared/constants.ts';
import type { Burst } from '../../shared/protocol.ts';
import type { Runner } from './runners.ts';

export const TOUCHING = PLAYER_RADIUS * 2;
/** What the attacker gets back from a hit, in tiles per second */
const RECOIL = 4;
/** Dashes reach a little further, as lag means you aim at where people just were */
const DASH_REACH = 0.4;
/** How long before the same two can bump again, so one touch counts once */
const APART = seconds(0.3);

/** Players knocking into each other. Speeds are in tiles per second. */
export class Bumps {
  /** How fast a dash sends someone */
  #hit: number;
  /** What both get from walking into each other. At 0, they pass through. */
  #nudge: number;
  /** When each pair last bumped */
  #last = new Map<string, number>();

  constructor(speeds: { hit: number; nudge: number }) {
    this.#hit = speeds.hit;
    this.#nudge = speeds.nudge;
  }

  clear(): void {
    this.#last.clear();
  }

  /** Lets two players bump if they are touching. Returns something to show if one of them dashed. */
  between(a: Runner, b: Runner, tick: number): Burst | null {
    const aDashes = a.mover.dashTicks > 0;
    const bDashes = b.mover.dashTicks > 0;
    const dashed = aDashes || bDashes;
    if (!dashed && this.#nudge === 0) return null;
    const dx = b.mover.x - a.mover.x;
    const dy = b.mover.y - a.mover.y;
    const distance = Math.hypot(dx, dy);
    if (distance > TOUCHING + (dashed ? DASH_REACH : 0)) return null;

    const pair = [a.id, b.id].sort().join();
    if (tick - (this.#last.get(pair) ?? -APART) < APART) return null;
    this.#last.set(pair, tick);

    // From a towards b. In exactly the same place, any direction will do.
    const nx = distance > 0 ? dx / distance : 1;
    const ny = distance > 0 ? dy / distance : 0;
    if (!dashed) {
      push(a, -nx, -ny, this.#nudge);
      push(b, nx, ny, this.#nudge);
      return null;
    }
    if (aDashes) push(b, nx + a.mover.fx, ny + a.mover.fy, this.#hit);
    if (bDashes) push(a, b.mover.fx - nx, b.mover.fy - ny, this.#hit);
    if (!aDashes) push(b, nx, ny, RECOIL);
    if (!bDashes) push(a, -nx, -ny, RECOIL);
    a.mover.dashTicks = 0;
    b.mover.dashTicks = 0;
    return { x: (a.mover.x + b.mover.x) / 2, y: (a.mover.y + b.mover.y) / 2, color: (aDashes ? a : b).color, hit: true };
  }
}

/** Sends someone in a direction, on top of any push they already have. */
export function push({ mover }: Runner, x: number, y: number, speed: number): void {
  const length = Math.hypot(x, y) || 1;
  mover.vx += (x / length) * speed;
  mover.vy += (y / length) * speed;
}
