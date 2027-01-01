import { GONE, GRID_H, GRID_W } from '../../shared/constants.ts';

/**
 * What each tile is: 0 when bare, a player's colour + 1 when painted, or
 * CRACKED, SHAKING or GONE. In Snake arena, a painted tile is a dot to eat.
 */
export class Floor {
  static readonly size = GRID_W * GRID_H;

  #tiles: number[] = new Array(Floor.size).fill(0);
  /** How many tiles there are of each kind, bare ones first */
  #counts: number[] = [Floor.size, ...new Array<number>(GONE).fill(0)];
  #changed = new Set<number>();

  /** Paints every tile whose centre is within `radius` of a point. */
  paint(cx: number, cy: number, radius: number, color: number): void {
    for (let ty = Math.max(0, Math.floor(cy - radius)); ty <= Math.min(GRID_H - 1, cy + radius); ty++) {
      for (let tx = Math.max(0, Math.floor(cx - radius)); tx <= Math.min(GRID_W - 1, cx + radius); tx++) {
        if (Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) <= radius) this.#set(ty * GRID_W + tx, color + 1);
      }
    }
  }

  /** Sets every tile in a square, given its top left corner. */
  fill(left: number, top: number, size: number, value: number): void {
    for (let y = top; y < top + size; y++) for (let x = left; x < left + size; x++) this.#set(y * GRID_W + x, value);
  }

  at(x: number, y: number): number {
    return this.#tiles[y * GRID_W + x] ?? 0;
  }

  /** Clears one player's paint, or everybody's. */
  clear(color?: number): void {
    this.#tiles.forEach((owner, tile) => {
      if (color === undefined || owner === color + 1) this.#set(tile, 0);
    });
  }

  /** How many tiles a colour covers */
  count(color: number): number {
    return this.#counts[color + 1]!;
  }

  /** How many tiles aren't bare */
  get painted(): number {
    return Floor.size - this.#counts[0]!;
  }

  tiles(): number[] {
    return [...this.#tiles];
  }

  /** What changed since this was last called, as flat pairs: tile index, new value */
  takeChanges(): number[] {
    const changes = [...this.#changed].flatMap((tile) => [tile, this.#tiles[tile]!]);
    this.#changed.clear();
    return changes;
  }

  #set(tile: number, owner: number): void {
    const previous = this.#tiles[tile]!;
    if (previous === owner) return;
    this.#tiles[tile] = owner;
    this.#counts[previous]!--;
    this.#counts[owner]!++;
    this.#changed.add(tile);
  }
}
