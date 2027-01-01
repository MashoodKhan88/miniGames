import { GRID_H, GRID_W } from '../../../shared/constants.ts';

/** Which part of the floor is on screen: the tile at the top left, and pixels per tile */
export type Camera = { scale: number; x: number; y: number };

/** How many tiles fit across a phone. Fewer makes everything bigger. */
const TILES_ACROSS = 34;
/**
 * How far past the edge of the floor the camera may look, in tiles. Without
 * this, standing in a corner would put you underneath your own thumbs.
 */
const MARGIN_X = 7;
const MARGIN_Y = 3.5;

/** Follows a player around, for small screens. */
export function followCamera(width: number, height: number, player: { x: number; y: number } | null): Camera {
  const scale = width / TILES_ACROSS;
  const { x, y } = player ?? { x: GRID_W / 2, y: GRID_H / 2 };
  return {
    scale,
    x: startOfView(x, TILES_ACROSS, GRID_W, MARGIN_X),
    y: startOfView(y, height / scale, GRID_H, MARGIN_Y),
  };
}

/** Shows everything at once, for big screens. */
export function wholeFloor(width: number): Camera {
  return { scale: width / GRID_W, x: 0, y: 0 };
}

function startOfView(center: number, view: number, size: number, margin: number): number {
  const first = -margin;
  const last = size + margin - view;
  // A view bigger than the floor and its margins has nowhere to move
  if (last < first) return (size - view) / 2;
  return Math.min(last, Math.max(first, center - view / 2));
}
