import { type GameId, GRID_H, GRID_W } from '../../../shared/constants.ts';
import type { Burst, Team } from '../../../shared/protocol.ts';
import { FLOOR } from '../paints.ts';
import type { ArenaState } from './arenaState.ts';
import { FloorPainter } from './floorPainter.ts';
import { GardenGround } from './garden.ts';
import { drawKitchen, drawScorch } from './kitchen.ts';
import { PitchGround } from './pitch.ts';
import { RingPainter } from './ring.ts';
import { SlabPainter } from './slabs.ts';
import { drawStudio } from './studio.ts';
import { drawTexture, fillWorld, type Texture } from './texture.ts';

/** What a game is played on, and what is around it. Everything is drawn in tiles. */
export interface Ground {
  /** Fills the screen wherever `draw` doesn't */
  readonly beyond: string;
  /** Takes in what has changed: a list of tiles, or 'all' after joining */
  update(arena: ArenaState, changed: number[] | 'all', now: number): void;
  /** Something went off here, in case it leaves a mark */
  mark?(burst: Burst): void;
  /** With `still`, nothing should move by itself */
  draw(ctx: CanvasRenderingContext2D, now: number, still: boolean): void;
  /** Anything that goes over the ball */
  drawOver?(ctx: CanvasRenderingContext2D, now: number, still: boolean): void;
  /** Mini football: a team has scored */
  shake?(team: Team, now: number): void;
  /** The same with no detail, for the mini-map */
  drawMap(ctx: CanvasRenderingContext2D): void;
}

/** A floor you can paint */
class PaintGround implements Ground {
  readonly beyond: string = '#bcc6d6';
  #scenery: Texture;
  #paint: FloorPainter;

  constructor(paintDetail: number, scenery: Texture) {
    this.#paint = new FloorPainter(GRID_W, GRID_H, paintDetail, true);
    this.#scenery = scenery;
  }

  update(arena: ArenaState, changed: number[] | 'all', _now: number): void {
    this.#paint.update(arena.floor, changed);
  }

  draw(ctx: CanvasRenderingContext2D, _now: number, _still: boolean): void {
    drawTexture(ctx, this.#scenery);
    ctx.drawImage(this.#paint.canvas, 0, 0, GRID_W, GRID_H);
  }

  drawMap(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = FLOOR;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    ctx.drawImage(this.#paint.canvas, 0, 0, GRID_W, GRID_H);
  }
}

/** How red the room gets as the bomb comes closer to going off */
const HEAT = [0, 0.1, 0.2];

/** The floor of Hot Potato, which is scorched by every bomb */
class KitchenGround extends PaintGround {
  override readonly beyond: string = '#3b3340';
  #scorches: Burst[] = [];
  #stage = 0;
  #heat = 0;

  override update(arena: ArenaState, changed: number[] | 'all', now: number): void {
    super.update(arena, changed, now);
    // Each one goes when the splat around it is cleaned up for a new round
    if (changed === 'all') this.#scorches = this.#scorches.filter(({ x, y }) => arena.floor[Math.floor(y) * GRID_W + Math.floor(x)]);
    this.#stage = arena.potato?.holder ? arena.potato.stage : 0;
  }

  mark(burst: Burst): void {
    this.#scorches.push(burst);
  }

  override draw(ctx: CanvasRenderingContext2D, now: number, still: boolean): void {
    super.draw(ctx, now, still);
    for (const { x, y } of this.#scorches) drawScorch(ctx, x, y);
    this.#heat += (HEAT[this.#stage]! - this.#heat) * 0.08;
    if (this.#heat < 0.01) return;
    const beat = still ? 1 : 0.85 + 0.15 * Math.sin(now / (this.#stage === 2 ? 90 : 180));
    fillWorld(ctx, `rgba(255, 50, 20, ${this.#heat * beat})`);
  }
}

/** `close` is for the phone view, which needs more detail */
export function createGround(game: GameId, close: boolean): Ground {
  const detail = close ? 40 : 32;
  if (game === 'floor') return new SlabPainter(detail);
  if (game === 'sumo') return new RingPainter(detail);
  if (game === 'snake') return new GardenGround(detail);
  if (game === 'football') return new PitchGround(detail);
  if (game === 'potato') return new KitchenGround(detail, drawKitchen(detail));
  return new PaintGround(close ? 44 : 32, drawStudio(detail));
}
