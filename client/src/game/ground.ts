import { type GameId, GRID_H, GRID_W } from '../../../shared/constants.ts';
import { PRIMER } from '../paints.ts';
import type { ArenaState } from './arenaState.ts';
import { FloorPainter } from './floorPainter.ts';
import { RingPainter } from './ring.ts';
import { SlabPainter } from './slabs.ts';

/** What a game is played on. Everything is drawn in tiles. */
export interface Ground {
  /** Fills the screen wherever `draw` doesn't */
  readonly beyond: string;
  /** Takes in what has changed: a list of tiles, or 'all' after joining */
  update(arena: ArenaState, changed: number[] | 'all', now: number): void;
  /** With `still`, nothing should move by itself */
  draw(ctx: CanvasRenderingContext2D, now: number, still: boolean): void;
  /** The same with no detail, for the mini-map */
  drawMap(ctx: CanvasRenderingContext2D): void;
}

/** A floor you can paint, for Paint Arena and Hot Potato */
class PaintGround implements Ground {
  readonly beyond = PRIMER;
  #painter: FloorPainter;

  constructor(pixelsPerTile: number) {
    this.#painter = new FloorPainter(GRID_W, GRID_H, pixelsPerTile);
  }

  update(arena: ArenaState, changed: number[] | 'all'): void {
    this.#painter.update(arena.floor, changed);
  }

  draw(ctx: CanvasRenderingContext2D): void {
    ctx.drawImage(this.#painter.canvas, 0, 0, GRID_W, GRID_H);
  }

  drawMap(ctx: CanvasRenderingContext2D): void {
    this.draw(ctx);
  }
}

export function createGround(game: GameId, pixelsPerTile: number): Ground {
  if (game === 'floor') return new SlabPainter();
  if (game === 'sumo') return new RingPainter();
  return new PaintGround(pixelsPerTile);
}
