import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import type { ArenaState } from './arenaState.ts';
import type { Ground } from './ground.ts';

const WATER = '#1c7fb8';
const CLAY = '#efc890';
const CLAY_SIDE = '#a9662f';
const ROPE = '#fff4da';
/** How much of the ring's side shows above the water */
const HEIGHT = 0.9;
const X = GRID_W / 2;
const Y = GRID_H / 2;

/** Draws the floor of Sumo Bump: a clay ring, edged with rope, in the water. */
export class RingPainter implements Ground {
  readonly beyond = WATER;
  #radius = 0;

  update(arena: ArenaState, changed: number[] | 'all'): void {
    // News arrives 30 times a second, so ease towards it to shrink smoothly
    if (changed === 'all') this.#radius = arena.ring;
    else this.#radius += (arena.ring - this.#radius) * 0.3;
  }

  draw(ctx: CanvasRenderingContext2D, now: number, still: boolean): void {
    const r = this.#radius;
    if (r < 0.1) return;
    ctx.lineWidth = 0.18;
    for (let i = 0; i < 3; i++) {
      const t = still ? i / 3 : (now / 4000 + i / 3) % 1;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.35 * (1 - t)})`;
      circle(ctx, r + 0.4 + t * 3.5, HEIGHT);
      ctx.stroke();
    }
    ctx.fillStyle = CLAY_SIDE;
    circle(ctx, r, HEIGHT);
    ctx.fill();
    ctx.fillStyle = ROPE;
    circle(ctx, r);
    ctx.fill();
    ctx.fillStyle = CLAY;
    circle(ctx, Math.max(0, r - 0.55));
    ctx.fill();

    // The two starting lines
    if (r < 3) return;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    for (const side of [-1.3, 1.3]) ctx.fillRect(X + side - 0.15, Y - 1.2, 0.3, 2.4);
  }

  drawMap(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    ctx.fillStyle = CLAY;
    circle(ctx, this.#radius);
    ctx.fill();
  }
}

function circle(ctx: CanvasRenderingContext2D, radius: number, lower = 0): void {
  ctx.beginPath();
  ctx.arc(X, Y + lower, radius, 0, Math.PI * 2);
}
