import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import type { Point } from '../../../shared/protocol.ts';

/**
 * Canvas pixels for each pixel of the page. Some phones have 3 or more, but
 * nobody can see past 2, and every extra one slows the game down.
 */
export const sharpness = (): number => Math.min(devicePixelRatio, 2);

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

/** How far the view leans from the player towards the ball, and the most it can, in tiles */
const LEAN = 0.35;
const MOST_LEAN = { x: 8, y: 3 };

/** Where to look so that you can see yourself and, most of the time, the ball. */
export function leanTowards(player: Point, ball: Point): Point {
  const lean = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, (to - from) * LEAN));
  return { x: lean(player.x, ball.x, MOST_LEAN.x), y: lean(player.y, ball.y, MOST_LEAN.y) };
}

/** How much to show on either side of the floor on big screens, in tiles */
const SURROUNDINGS = 2;

/** Shows everything at once, for big screens. */
export function wholeFloor(width: number, height: number): Camera {
  const scale = width / (GRID_W + SURROUNDINGS * 2);
  return { scale, x: -SURROUNDINGS, y: (GRID_H - height / scale) / 2 };
}

function startOfView(center: number, view: number, size: number, margin: number): number {
  const first = -margin;
  const last = size + margin - view;
  // A view bigger than the floor and its margins has nowhere to move
  if (last < first) return (size - view) / 2;
  return Math.min(last, Math.max(first, center - view / 2));
}
