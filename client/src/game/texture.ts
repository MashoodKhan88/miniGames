import { GRID_H, GRID_W } from '../../../shared/constants.ts';

// Textures are drawn once, when the game opens, and then only copied to the
// screen. That way they can be detailed without slowing the game down.

type Ctx = CanvasRenderingContext2D;
type Area = { x: number; y: number; w: number; h: number };

/** Everything that is ever on screen, in tiles: the floor and what is around it */
export const WORLD: Area = { x: -8, y: -5, w: GRID_W + 16, h: GRID_H + 10 };

export type Texture = { canvas: HTMLCanvasElement; area: Area };

export function makeTexture(area: Area, pixelsPerTile: number, draw: (ctx: Ctx, random: () => number) => void): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(area.w * pixelsPerTile);
  canvas.height = Math.ceil(area.h * pixelsPerTile);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(pixelsPerTile, pixelsPerTile);
  ctx.translate(-area.x, -area.y);
  draw(ctx, sameRandom());
  return { canvas, area };
}

export function drawTexture(ctx: Ctx, { canvas, area }: Texture): void {
  ctx.drawImage(canvas, area.x, area.y, area.w, area.h);
}

/** Random numbers that come out the same every time, so everyone sees the same place */
export function sameRandom(seed = 7): () => number {
  let state = seed;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

export function fillWorld(ctx: Ctx, color: string | CanvasGradient): void {
  ctx.fillStyle = color;
  ctx.fillRect(WORLD.x, WORLD.y, WORLD.w, WORLD.h);
}

export function disc(ctx: Ctx, x: number, y: number, r: number, color?: string | CanvasGradient): void {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
  if (!color) return;
  ctx.fillStyle = color;
  ctx.fill();
}

/** Small marks scattered over an area, which stop a flat colour looking flat */
export function speckle(ctx: Ctx, random: () => number, area: Area, count: number, color: string, size: number): void {
  ctx.fillStyle = color;
  for (let i = 0; i < count; i++) {
    const s = size * (0.4 + random() * 0.6);
    ctx.beginPath();
    ctx.ellipse(area.x + random() * area.w, area.y + random() * area.h, s, s * (0.5 + random() * 0.5), random() * 3, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** A frame just outside the floor, `width` tiles wide */
export function frameFloor(ctx: Ctx, width: number, color: string | CanvasGradient): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(-width, -width, GRID_W + width * 2, GRID_H + width * 2, width);
  ctx.rect(0, 0, GRID_W, GRID_H);
  ctx.fill('evenodd');
}

/** A shadow that the frame casts onto the floor */
export function shadeEdges(ctx: Ctx, color: string, clear: string, reach: number): void {
  const sides: [number, number, number, number, number, number, number, number][] = [
    [0, 0, GRID_W, reach, 0, 0, 0, reach], [0, GRID_H - reach, GRID_W, reach, 0, GRID_H, 0, GRID_H - reach],
    [0, 0, reach, GRID_H, 0, 0, reach, 0], [GRID_W - reach, 0, reach, GRID_H, GRID_W, 0, GRID_W - reach, 0],
  ];
  for (const [x, y, w, h, x0, y0, x1, y1] of sides) {
    const fade = ctx.createLinearGradient(x0, y0, x1, y1);
    fade.addColorStop(0, color);
    fade.addColorStop(1, clear);
    ctx.fillStyle = fade;
    ctx.fillRect(x, y, w, h);
  }
}
