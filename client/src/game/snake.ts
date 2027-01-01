import type { Point } from '../../../shared/protocol.ts';
import { disc } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
const WIDTH = 1.16;
const RIM = 0.15;
/** How much of the body narrows into a tail, in tiles, and how thin it gets */
const TAIL = 2.6;
const TIP = 0.3;

/** A snake's body, from the head back. The head is drawn on top, like any other player. */
export function drawSnakeBody(ctx: Ctx, body: Point[], paint: string): void {
  if (body.length < 2) return;
  const { spine, sides } = measure(body);
  ctx.save();
  ctx.translate(0.1, 0.34);
  ctx.fillStyle = 'rgba(27, 50, 40, 0.26)';
  fillBody(ctx, sides, RIM);
  ctx.translate(-0.1, -0.34);
  // The rim keeps snakes apart from each other, and green ones apart from the grass
  ctx.fillStyle = '#fff';
  fillBody(ctx, sides, RIM);
  ctx.fillStyle = paint;
  fillBody(ctx, sides, 0);

  // Bands, which are measured from the head and so move along with the snake
  ctx.beginPath();
  for (const { x, y } of spine) ctx.lineTo(x, y);
  ctx.lineJoin = 'round';
  ctx.setLineDash([0.42, 0.78]);
  ctx.lineDashOffset = -0.9;
  ctx.lineWidth = WIDTH;
  ctx.strokeStyle = 'rgba(27, 33, 80, 0.24)';
  ctx.stroke();
  // Light along the back
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  ctx.translate(-0.08, -0.2);
  ctx.lineWidth = 0.17;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.4)';
  ctx.stroke();
  ctx.restore();
}

/** A point on the body, which way is sideways from it, and how wide the body is there from middle to edge */
type Side = Point & { nx: number; ny: number; half: number };

/** Works out the shape of the body, and the part of its middle line that comes before the tail. */
function measure(body: Point[]): { spine: Point[]; sides: Side[] } {
  const sides: Side[] = [];
  const spine: Point[] = [];
  let left = 0;
  for (let i = body.length - 1; i >= 0; i--) {
    const before = body[Math.max(0, i - 1)]!;
    const after = body[Math.min(body.length - 1, i + 1)]!;
    const length = Math.hypot(before.x - after.x, before.y - after.y) || 1;
    const { x, y } = body[i]!;
    if (i < body.length - 1) left += Math.hypot(after.x - x, after.y - y);
    const half = (TIP + (WIDTH - TIP) * Math.min(1, left / TAIL)) / 2;
    sides.push({ x, y, nx: (before.y - after.y) / length, ny: (after.x - before.x) / length, half });
    if (left >= TAIL) spine.push({ x, y });
  }
  return { spine: spine.reverse(), sides: sides.reverse() };
}

/** One shape for the whole body, so that see-through colours don't overlap themselves */
function fillBody(ctx: Ctx, sides: Side[], extra: number): void {
  ctx.beginPath();
  for (const { x, y, nx, ny, half } of sides) ctx.lineTo(x + nx * (half + extra), y + ny * (half + extra));
  // Round the tip of the tail, then back up the other side
  const tip = sides.at(-1)!;
  const turn = Math.atan2(tip.ny, tip.nx);
  ctx.arc(tip.x, tip.y, tip.half + extra, turn, turn - Math.PI, true);
  for (let i = sides.length - 1; i >= 0; i--) {
    const { x, y, nx, ny, half } = sides[i]!;
    ctx.lineTo(x - nx * (half + extra), y - ny * (half + extra));
  }
  ctx.fill();
}

/** A forked tongue that flicks out now and then. Expects to be drawn at the head, facing right. */
export function drawTongue(ctx: Ctx, now: number): void {
  const out = Math.max(0, Math.sin(now / 260)) * Math.max(0, Math.sin(now / 1100));
  if (out < 0.1) return;
  const reach = 0.7 + out * 0.75;
  ctx.strokeStyle = '#e0240f';
  ctx.lineWidth = 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0.6, 0);
  ctx.lineTo(reach, 0);
  ctx.lineTo(reach + 0.22, -0.18);
  ctx.moveTo(reach, 0);
  ctx.lineTo(reach + 0.22, 0.18);
  ctx.stroke();
}

/** A berry to eat */
export function drawBerry(ctx: Ctx, paint: string): void {
  disc(ctx, 0.06, 0.16, 0.44, 'rgba(27, 50, 40, 0.28)');
  disc(ctx, 0, 0, 0.46, '#fff');
  disc(ctx, 0, 0, 0.37, paint);
  disc(ctx, -0.12, -0.12, 0.1, 'rgba(255, 255, 255, 0.75)');
  ctx.fillStyle = '#2f7a34';
  ctx.beginPath();
  ctx.ellipse(0.16, -0.42, 0.2, 0.1, -0.5, 0, Math.PI * 2);
  ctx.fill();
}
