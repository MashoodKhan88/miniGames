import { CRACKED, GONE, GRID_H, GRID_W, SHAKING, SLAB, SOLID } from '../../../shared/constants.ts';
import { DANGER, FLOOR, INK, PRIMER } from '../paints.ts';
import type { ArenaState } from './arenaState.ts';
import type { Ground } from './ground.ts';

const PIT = '#20265a';
const TOPS: Record<number, string> = { [SOLID]: FLOOR, [CRACKED]: '#ffdc9a', [SHAKING]: '#ff8f70' };
const SIDES: Record<number, string> = { [SOLID]: '#a9b5cf', [CRACKED]: '#d69f45', [SHAKING]: DANGER };
const FALL_MS = 400;
const GAP = 0.1;
/** How much of a slab's front edge shows, which makes the floor look solid */
const EDGE = 0.3;

const ACROSS = GRID_W / SLAB;
const DOWN = GRID_H / SLAB;
/** Cracks, from the middle of a slab outwards */
const CRACKS = [[[0, 0], [0.5, -0.35], [0.7, -1]], [[0, 0], [-0.55, 0.1], [-1.1, -0.3]], [[0, 0], [0.2, 0.55], [0.9, 0.9]]];

/** Draws the floor of Falling Floor: slabs over a pit. Positions are in tiles. */
export class SlabPainter implements Ground {
  readonly beyond = PRIMER;
  #states: number[] = new Array(ACROSS * DOWN).fill(SOLID);
  #changedAt: number[] = new Array(ACROSS * DOWN).fill(-Infinity);

  update({ floor }: ArenaState, changed: number[] | 'all', now: number): void {
    // After joining, slabs that are already gone shouldn't be shown falling
    const fresh = changed === 'all';
    for (let slab = 0; slab < this.#states.length; slab++) {
      const state = floor[Math.floor(slab / ACROSS) * SLAB * GRID_W + (slab % ACROSS) * SLAB]!;
      if (state === this.#states[slab] && !fresh) continue;
      this.#states[slab] = state;
      this.#changedAt[slab] = fresh ? -Infinity : now;
    }
  }

  draw(ctx: CanvasRenderingContext2D, now: number, still: boolean): void {
    ctx.fillStyle = PIT;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    this.#states.forEach((state, slab) => {
      const since = now - this.#changedAt[slab]!;
      if (state === GONE && (still || since > FALL_MS)) return;
      ctx.save();
      ctx.translate(((slab % ACROSS) + 0.5) * SLAB, (Math.floor(slab / ACROSS) + 0.5) * SLAB);
      if (state === GONE) {
        const left = 1 - since / FALL_MS;
        ctx.globalAlpha = left;
        ctx.scale(0.45 + 0.55 * left, 0.45 + 0.55 * left);
      } else if (state === SHAKING && !still) {
        ctx.translate(Math.sin(now / 17 + slab) * 0.09, Math.cos(now / 13 + slab) * 0.07);
      }
      drawSlab(ctx, state === GONE ? SHAKING : state, slab);
      ctx.restore();
    });
  }

  drawMap(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = PIT;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    this.#states.forEach((state, slab) => {
      if (state === GONE) return;
      ctx.fillStyle = TOPS[state]!;
      ctx.fillRect((slab % ACROSS) * SLAB, Math.floor(slab / ACROSS) * SLAB, SLAB - 0.3, SLAB - 0.3);
    });
  }
}

function drawSlab(ctx: CanvasRenderingContext2D, state: number, slab: number): void {
  const half = SLAB / 2 - GAP;
  ctx.fillStyle = SIDES[state]!;
  ctx.beginPath();
  ctx.roundRect(-half, -half, half * 2, half * 2, 0.35);
  ctx.fill();
  ctx.fillStyle = TOPS[state]!;
  ctx.beginPath();
  ctx.roundRect(-half, -half, half * 2, half * 2 - EDGE, 0.35);
  ctx.fill();
  if (state === SOLID) return;

  // Turned a different way on each slab, so they don't all look alike
  ctx.rotate((slab * 7 % 4) * (Math.PI / 2));
  ctx.strokeStyle = INK;
  ctx.globalAlpha *= 0.6;
  ctx.lineWidth = state === SHAKING ? 0.16 : 0.09;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const crack of CRACKS) crack.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x!, y!) : ctx.lineTo(x!, y!)));
  ctx.stroke();
}
