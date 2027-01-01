import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import { INK, PAINTS } from '../paints.ts';
import { disc, fillWorld, frameFloor, makeTexture, shadeEdges, speckle, type Texture, WORLD } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
const BOARD = 1.5;
const WOODS = ['#f6ecdc', '#f2e6d3', '#f8f0e3', '#efe2cd'];

/** Paint Arena is played in an artist's studio: pale floorboards, with paint cans and brushes around them. */
export function drawStudio(pixelsPerTile: number): Texture {
  return makeTexture(WORLD, pixelsPerTile, (ctx, random) => {
    dustSheet(ctx, random);
    frameFloor(ctx, 0.6, '#8d5f3a');
    frameFloor(ctx, 0.45, '#b98253');
    frameFloor(ctx, 0.12, '#7a5030');
    boards(ctx, random);
    shadeEdges(ctx, 'rgba(90, 60, 35, 0.28)', 'rgba(90, 60, 35, 0)', 0.7);

    // Close to the floor, where a computer screen shows them too
    const cans: [number, number, number][] = [
      [-1.25, 3.5, 0], [-1.3, 15, 3], [-1.25, 16.8, 1], [GRID_W + 1.3, 6, 2], [GRID_W + 1.25, 7.9, 5], [GRID_W + 1.3, 21, 6],
      // Further out, for phones
      [-4, 5, 4], [-5.4, 10, 2], [-3.6, 21, 7], [GRID_W + 4, 3, 1], [GRID_W + 5, 13, 0], [GRID_W + 3.8, 23, 4],
      [10, -2.9, 2], [30, -3, 6], [17, GRID_H + 2.8, 5], [38, GRID_H + 2.9, 3],
    ];
    for (const [x, y, color] of cans) can(ctx, x, y, Math.abs(x + 1.3) < 0.1 || Math.abs(x - GRID_W - 1.3) < 0.1 ? 0.62 : 1.1, PAINTS[color]!);
    const brushes: [number, number, number, number][] = [
      [-1.3, 8.5, 1.45, 2], [GRID_W + 1.3, 13.5, 1.7, 0], [-4.5, 15.5, 0.5, 1], [GRID_W + 4.6, 8, 2.2, 3],
      [22, -2.8, 0.15, 4], [5, GRID_H + 2.6, -0.2, 6], [28, GRID_H + 2.7, 0.2, 2],
    ];
    for (const [x, y, turn, color] of brushes) brush(ctx, x, y, turn, PAINTS[color]!);
  });
}

function boards(ctx: Ctx, random: () => number): void {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, GRID_W, GRID_H);
  ctx.clip();
  for (let y = 0; y < GRID_H; y += BOARD) {
    for (let x = -random() * 9; x < GRID_W; ) {
      const length = 7 + random() * 6;
      ctx.fillStyle = WOODS[Math.floor(random() * WOODS.length)]!;
      ctx.fillRect(x, y, length, BOARD);
      grain(ctx, random, x, y, length);
      // The gaps, with the light catching the far side
      ctx.fillStyle = 'rgba(120, 85, 50, 0.3)';
      ctx.fillRect(x, y, 0.05, BOARD);
      ctx.fillRect(x, y, length, 0.05);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.fillRect(x, y + 0.05, length, 0.05);
      for (const nail of [0.3, BOARD - 0.3]) disc(ctx, x + 0.25, y + nail, 0.06, 'rgba(110, 80, 50, 0.45)');
      x += length;
    }
  }
  ctx.restore();
}

function grain(ctx: Ctx, random: () => number, x: number, y: number, length: number): void {
  ctx.strokeStyle = 'rgba(160, 115, 70, 0.17)';
  ctx.lineWidth = 0.04;
  for (let i = 0; i < 5; i++) {
    const from = x + random() * length * 0.6;
    const to = Math.min(x + length, from + 2 + random() * 5);
    const line = y + 0.2 + random() * (BOARD - 0.4);
    ctx.beginPath();
    ctx.moveTo(from, line);
    ctx.bezierCurveTo(from + 1, line - 0.12, to - 1, line + 0.12, to, line);
    ctx.stroke();
  }
  if (random() > 0.35) return;
  const knot = x + 1 + random() * (length - 2);
  for (const r of [0.24, 0.14]) {
    ctx.beginPath();
    ctx.ellipse(knot, y + BOARD / 2, r * 1.6, r, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** The sheet that keeps paint off the rest of the room. It hasn't quite worked. */
function dustSheet(ctx: Ctx, random: () => number): void {
  fillWorld(ctx, '#bcc6d6');
  ctx.lineWidth = 0.5;
  for (let i = 0; i < 26; i++) {
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.2)' : 'rgba(70, 85, 120, 0.12)';
    const x = WORLD.x + random() * WORLD.w;
    ctx.beginPath();
    ctx.moveTo(x, WORLD.y);
    ctx.bezierCurveTo(x + 3, 6, x - 4, 20, x + 2, WORLD.y + WORLD.h);
    ctx.stroke();
  }
  for (const paint of PAINTS) speckle(ctx, random, WORLD, 28, paint + 'b0', 0.22);
}

function can(ctx: Ctx, x: number, y: number, r: number, paint: string): void {
  disc(ctx, x + r * 0.12, y + r * 0.22, r * 1.05, 'rgba(27, 33, 80, 0.25)');
  disc(ctx, x, y, r, '#8c97ab');
  disc(ctx, x, y, r * 0.92, '#eef1f6');
  disc(ctx, x, y, r * 0.78, '#8c97ab');
  disc(ctx, x, y + r * 0.04, r * 0.72, paint);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineCap = 'round';
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.5, Math.PI * 1.05, Math.PI * 1.5);
  ctx.stroke();
  // A run of paint over the rim
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.roundRect(x + r * 0.2, y + r * 0.55, r * 0.26, r * 0.62, r * 0.13);
  ctx.fill();
}

function brush(ctx: Ctx, x: number, y: number, turn: number, paint: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.fillStyle = 'rgba(27, 33, 80, 0.2)';
  ctx.beginPath();
  ctx.roundRect(-1.9, 0, 3.6, 0.35, 0.15);
  ctx.fill();
  ctx.fillStyle = '#d9633a';
  ctx.beginPath();
  ctx.roundRect(-2, -0.15, 2.3, 0.3, 0.15);
  ctx.fill();
  ctx.fillStyle = '#dfe5ee';
  ctx.fillRect(0.2, -0.24, 0.5, 0.48);
  ctx.fillStyle = INK;
  ctx.fillRect(0.3, -0.24, 0.05, 0.48);
  ctx.fillStyle = paint;
  ctx.beginPath();
  ctx.moveTo(0.7, -0.26);
  ctx.quadraticCurveTo(1.5, -0.34, 1.9, 0.05);
  ctx.quadraticCurveTo(1.4, 0.34, 0.7, 0.26);
  ctx.fill();
  ctx.restore();
}
