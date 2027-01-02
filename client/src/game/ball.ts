import type { Point } from '../../../shared/protocol.ts';
import { BALL_RADIUS } from '../../../shared/football.ts';
import { INK } from '../paints.ts';
import { disc } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
type Spot = [number, number, number];

/** The middles of the 12 dark patches on a football: the corners of an icosahedron */
const SPOTS: Spot[] = [-1, 1].flatMap((a) => [-1.618, 1.618].flatMap((b): Spot[] => [[0, a, b], [a, b, 0], [b, 0, a]]))
  .map(([x, y, z]) => { const size = Math.hypot(x, y, z); return [x / size, y / size, z / size]; });
/** Faster than this, in tiles per second, it leaves a streak */
const STREAKS_AT = 15;
const STREAK_MS = 130;
/** Further than this in one frame means it was put somewhere, such as back in the middle */
const PLACED = 4;

/** Draws a football that rolls the way it moves. */
export class Football {
  #spots = SPOTS;
  #trail: (Point & { at: number })[] = [];

  draw(ctx: Ctx, { x, y }: Point, now: number, still: boolean): void {
    const last = this.#trail.at(-1);
    const moved = last ? Math.hypot(x - last.x, y - last.y) : 0;
    if (moved > PLACED) this.#trail = [];
    else if (last && moved > 0) this.#roll(x - last.x, y - last.y);
    this.#trail = this.#trail.filter((p) => now - p.at < STREAK_MS);
    if (!still) this.#drawStreak(ctx, x, y, now);
    this.#trail.push({ x, y, at: now });

    const r = BALL_RADIUS;
    ctx.fillStyle = 'rgba(15, 45, 25, 0.35)';
    ctx.beginPath();
    ctx.ellipse(x + 0.12, y + 0.45, r, r * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
    disc(ctx, x, y, r, INK);
    ctx.save();
    disc(ctx, x, y, r - 0.1, '#fff');
    ctx.clip();
    for (const [sx, sy, sz] of this.#spots) if (sz > -0.25) drawSpot(ctx, x + sx * r * 0.92, y + sy * r * 0.92, Math.atan2(sy, sx), Math.max(0.12, sz));
    const shade = ctx.createRadialGradient(x - 0.25, y - 0.32, 0.1, x, y, r);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
    shade.addColorStop(0.5, 'rgba(255, 255, 255, 0)');
    shade.addColorStop(1, 'rgba(27, 33, 80, 0.38)');
    disc(ctx, x, y, r, shade);
    ctx.restore();
  }

  /** Turns every spot about the line that lies across the way the ball is going. */
  #roll(dx: number, dy: number): void {
    const distance = Math.hypot(dx, dy);
    const [ax, ay] = [-dy / distance, dx / distance];
    const [cos, sin] = [Math.cos(distance / BALL_RADIUS), Math.sin(distance / BALL_RADIUS)];
    this.#spots = this.#spots.map(([x, y, z]) => {
      const along = (ax * x + ay * y) * (1 - cos);
      return [x * cos + ay * z * sin + ax * along, y * cos - ax * z * sin + ay * along, z * cos + (ax * y - ay * x) * sin];
    });
  }

  #drawStreak(ctx: Ctx, x: number, y: number, now: number): void {
    const first = this.#trail[0];
    if (!first || now === first.at) return;
    const speed = (Math.hypot(x - first.x, y - first.y) / (now - first.at)) * 1000;
    if (speed < STREAKS_AT) return;
    for (const p of this.#trail) {
      const age = (now - p.at) / STREAK_MS;
      disc(ctx, p.x, p.y, BALL_RADIUS * (1 - age * 0.7), `rgba(255, 255, 255, ${0.2 * (1 - age)})`);
    }
  }
}

/** A dark patch, squashed as it nears the edge. `up` is how much it faces us. */
function drawSpot(ctx: Ctx, x: number, y: number, towards: number, up: number): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(towards);
  ctx.scale(up, 1);
  ctx.fillStyle = INK;
  ctx.beginPath();
  for (let i = 0; i < 5; i++) ctx.lineTo(Math.cos((i / 5) * Math.PI * 2) * 0.3, Math.sin((i / 5) * Math.PI * 2) * 0.3);
  ctx.fill();
  ctx.restore();
}
