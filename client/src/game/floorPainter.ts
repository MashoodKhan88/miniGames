import { tileColor } from '../paints.ts';

type Corner = -1 | 1;
/** Top left, top right, bottom right, bottom left: the order roundRect uses */
const CORNERS: [Corner, Corner][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

const LIGHT = 'rgba(255, 255, 255, 0.5)';
const DARK = 'rgba(27, 33, 80, 0.3)';

/** A number from 0 to 1 that looks random, with no pattern from one tile to the next */
function tileChance(x: number, y: number): number {
  let n = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 2 ** 32;
}

/**
 * The colour that shows where a tile's corner is rounded off, or null if that
 * corner stays square. `dx` and `dy` say which corner.
 */
export function cornerFill(floor: Uint8Array, w: number, h: number, x: number, y: number, dx: Corner, dy: Corner): number | null {
  if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) return null;
  const own = floor[y * w + x]!;
  const beside = floor[y * w + x + dx]!;
  const above = floor[(y + dy) * w + x]!;
  const across = floor[(y + dy) * w + x + dx]!;
  return beside === above && beside !== own && across !== own ? beside : null;
}

/**
 * Keeps a picture of the floor, redrawing only the tiles that change.
 *
 * Square tiles would look like a spreadsheet. Instead, wherever a corner of one
 * colour pokes into another it is rounded off, so paint looks like paint.
 *
 * `wet` paint also has lit edges, shine and drips, and bare floor is left clear
 * so that whatever is underneath shows through.
 */
export class FloorPainter {
  readonly canvas = document.createElement('canvas');
  #ctx: CanvasRenderingContext2D;
  #w: number;
  #h: number;
  #tile: number;
  #wet: boolean;

  /** `tile` is how many pixels wide to draw each tile */
  constructor(w: number, h: number, tile = 24, wet = false) {
    this.#wet = wet;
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
    const px = x * size;
    const py = y * size;
    const half = size / 2;
    const corners = CORNERS.map(([dx, dy]) => cornerFill(floor, this.#w, this.#h, x, y, dx, dy));

    if (this.#wet) ctx.clearRect(px, py, size, size);
    corners.forEach((fill, i) => {
      if (fill === null || (this.#wet && fill === 0)) return;
      const [dx, dy] = CORNERS[i]!;
      ctx.fillStyle = tileColor(fill);
      ctx.fillRect(dx < 0 ? px : px + half, dy < 0 ? py : py + half, half, half);
    });

    const clear = this.#wet && own === 0;
    if (!clear || corners.some((fill) => fill)) {
      if (clear) ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = tileColor(own);
      ctx.beginPath();
      ctx.roundRect(px, py, size, size, corners.map((fill) => (fill === null ? 0 : half)));
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }
    if (this.#wet) this.#light(floor, x, y, corners);
  }

  /** Lights paint from above, so that it looks thick: bright along its top edges, dark along the bottom. */
  #light(floor: Uint8Array, x: number, y: number, corners: (number | null)[]): void {
    const ctx = this.#ctx;
    const size = this.#tile;
    const half = size / 2;
    const own = floor[y * this.#w + x]!;
    const [px, py] = [x * size, y * size];
    const [cx, cy] = [px + half, py + half];
    const line = size * 0.14;
    ctx.lineWidth = line;
    ctx.lineCap = 'butt';
    const stroke = (color: string, path: () => void) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      path();
      ctx.stroke();
    };
    /** Whether our colour ends at the next tile, halfway along, next to the given corner of it */
    const ends = (nx: number, ny: number, dx: Corner, dy: Corner) =>
      nx >= 0 && ny >= 0 && nx < this.#w && ny < this.#h && floor[ny * this.#w + nx] !== own
      && cornerFill(floor, this.#w, this.#h, nx, ny, dx, dy) !== own;

    CORNERS.forEach(([dx, dy], i) => {
      const fill = corners[i]!;
      const turn = Math.PI + (i * Math.PI) / 2;
      if (fill !== null) {
        if (own) stroke(dy < 0 ? LIGHT : DARK, () => ctx.arc(cx, cy, half - line / 2, turn, turn + Math.PI / 2));
        if (fill) {
          ctx.save();
          ctx.beginPath();
          ctx.rect(px, py, size, size);
          ctx.clip();
          stroke(dy < 0 ? DARK : LIGHT, () => ctx.arc(cx, cy, half + line / 2, turn, turn + Math.PI / 2));
          ctx.restore();
        }
        return;
      }
      if (!own) return;
      if (ends(x, y + dy, dx, -dy as Corner)) {
        const edge = cy + dy * (half - line / 2);
        stroke(dy < 0 ? LIGHT : DARK, () => { ctx.moveTo(cx, edge); ctx.lineTo(cx + dx * half, edge); });
      }
      if (ends(x + dx, y, -dx as Corner, dy)) {
        const edge = cx + dx * (half - line / 2);
        stroke(dx < 0 ? 'rgba(255, 255, 255, 0.25)' : 'rgba(27, 33, 80, 0.16)', () => { ctx.moveTo(edge, cy); ctx.lineTo(edge, cy + dy * half); });
      }
    });

    // Looks random, but is always the same for the same tile
    const chance = tileChance(x, y);
    if (own && chance < 0.12) {
      // A spot of light on the wet surface, with a smaller one beside it
      const spot = size * (0.1 + chance);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.beginPath();
      ctx.ellipse(px + size * (0.35 + chance * 2), cy, spot * 1.5, spot * 0.7, -0.5, 0, Math.PI * 2);
      ctx.ellipse(px + size * (0.3 + chance), cy + size * 0.28, spot * 0.4, spot * 0.3, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const above = y > 0 ? floor[(y - 1) * this.#w + x]! : 0;
    const straight = ([-1, 1] as const).every((dx) => cornerFill(floor, this.#w, this.#h, x, y - 1, dx, 1) === null);
    if (!own && above && chance < 0.22 && straight && corners[0] === null && corners[1] === null) {
      const left = px + size * (0.1 + chance * 2.5);
      const length = size * (0.25 + chance * 2.6);
      ctx.fillStyle = tileColor(above);
      ctx.beginPath();
      ctx.roundRect(left, py, size * 0.26, length, [0, 0, size * 0.13, size * 0.13]);
      ctx.fill();
      ctx.fillStyle = LIGHT;
      ctx.fillRect(left + size * 0.05, py, size * 0.06, length * 0.6);
    }
  }
}
