import { tileColor } from '../paints.ts';

/**
 * Keeps a picture of the floor, redrawing only the tiles that change.
 *
 * Square tiles would look like a spreadsheet. Instead, wherever a corner of one
 * colour pokes into another it is rounded off, so paint looks like paint.
 */
export class FloorPainter {
  readonly canvas = document.createElement('canvas');
  #ctx: CanvasRenderingContext2D;
  #w: number;
  #h: number;
  #tile: number;

  /** `tile` is how many pixels wide to draw each tile */
  constructor(w: number, h: number, tile = 24) {
    this.#tile = tile;
    this.#w = w;
    this.#h = h;
    this.canvas.width = w * tile;
    this.canvas.height = h * tile;
    this.#ctx = this.canvas.getContext('2d')!;
  }

  update(floor: Uint8Array, changed: number[] | 'all'): void {
    if (changed === 'all') {
      for (let y = 0; y < this.#h; y++) for (let x = 0; x < this.#w; x++) this.#drawTile(floor, x, y);
      return;
    }
    // A tile's corners depend on its neighbours, so they need redrawing too
    const redraw = new Set<number>();
    for (const tile of changed) {
      const x = tile % this.#w;
      const y = Math.floor(tile / this.#w);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(this.#h - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(this.#w - 1, x + 1); nx++) redraw.add(ny * this.#w + nx);
      }
    }
    for (const tile of redraw) this.#drawTile(floor, tile % this.#w, Math.floor(tile / this.#w));
  }

  #drawTile(floor: Uint8Array, x: number, y: number): void {
    const ctx = this.#ctx;
    const size = this.#tile;
    const own = floor[y * this.#w + x]!;
    const at = (tx: number, ty: number) =>
      tx < 0 || ty < 0 || tx >= this.#w || ty >= this.#h ? own : floor[ty * this.#w + tx]!;

    const px = x * size;
    const py = y * size;
    const half = size / 2;
    // Top left, top right, bottom right, bottom left: the order roundRect uses
    const radii = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([dx, dy]) => {
      const beside = at(x + dx!, y);
      const above = at(x, y + dy!);
      if (beside !== above || beside === own || at(x + dx!, y + dy!) === own) return 0;
      ctx.fillStyle = tileColor(beside);
      ctx.fillRect(dx! < 0 ? px : px + half, dy! < 0 ? py : py + half, half, half);
      return half;
    });

    ctx.fillStyle = tileColor(own);
    ctx.beginPath();
    ctx.roundRect(px, py, size, size, radii);
    ctx.fill();
  }
}
