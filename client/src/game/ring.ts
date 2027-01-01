import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import type { ArenaState } from './arenaState.ts';
import type { Ground } from './ground.ts';
import { disc, drawTexture, fillWorld, makeTexture, speckle, type Texture, WORLD } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
const WATER = '#1f86bd';
const SAND = '#efcd97';
/** How much of the ring's side shows above the water */
const HEIGHT = 1;
const ROPE = 0.55;
const X = GRID_W / 2;
const Y = GRID_H / 2;
/** Larger than the ring ever is */
const WIDEST = 13;
/** The colours of the four seasons, which hang over a real ring */
const TASSELS = ['#1aa152', '#f0402f', '#f7f9fc', '#1b2150'];

/** Draws the floor of Sumo Bump: a sand ring, edged with rope, in a pond. */
export class RingPainter implements Ground {
  readonly beyond = WATER;
  #radius = 0;
  #pond: Texture;
  #sand: Texture;

  constructor(pixelsPerTile: number) {
    this.#pond = makeTexture(WORLD, pixelsPerTile, drawPond);
    this.#sand = makeTexture({ x: X - WIDEST, y: Y - WIDEST, w: WIDEST * 2, h: WIDEST * 2 }, pixelsPerTile, drawSand);
  }

  update(arena: ArenaState, changed: number[] | 'all'): void {
    // News arrives 30 times a second, so ease towards it to shrink smoothly
    if (changed === 'all') this.#radius = arena.ring;
    else this.#radius += (arena.ring - this.#radius) * 0.3;
  }

  draw(ctx: Ctx, now: number, still: boolean): void {
    const time = still ? 0 : now;
    const r = this.#radius;
    drawTexture(ctx, this.#pond);
    drawWaves(ctx, time);
    if (r < 0.1) return;

    // Foam where the water meets the ring
    ctx.lineWidth = 0.14;
    for (let i = 0; i < 3; i++) {
      const t = (time / 4000 + i / 3) % 1;
      ctx.strokeStyle = `rgba(255, 255, 255, ${0.4 * (1 - t)})`;
      disc(ctx, X, Y + HEIGHT, r + 0.5 + t * 3);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    wobblyDisc(ctx, r + 0.32, time);
    ctx.fill();

    // The side, darker where it is wet
    disc(ctx, X, Y + HEIGHT, r, '#7d4a22');
    disc(ctx, X, Y + HEIGHT * 0.62, r, '#a9662f');
    disc(ctx, X, Y + HEIGHT * 0.2, r, '#c4813f');

    ctx.save();
    disc(ctx, X, Y, r);
    ctx.clip();
    drawTexture(ctx, this.#sand);
    ctx.restore();
    if (r > 3) {
      ctx.fillStyle = 'rgba(160, 110, 55, 0.35)';
      for (const side of [-1.3, 1.3]) ctx.fillRect(X + side - 0.15, Y - 1.14, 0.36, 2.4);
      ctx.fillStyle = '#fffaf0';
      for (const side of [-1.3, 1.3]) ctx.fillRect(X + side - 0.18, Y - 1.2, 0.36, 2.4);
    }
    drawRope(ctx, r);
  }

  drawMap(ctx: Ctx): void {
    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    disc(ctx, X, Y, this.#radius, SAND);
  }
}

function wobblyDisc(ctx: Ctx, r: number, time: number): void {
  ctx.beginPath();
  for (let i = 0; i < 180; i++) {
    const a = (i / 180) * Math.PI * 2;
    const reach = r + Math.sin(a * 11 + time / 500) * 0.1 + Math.sin(a * 17 - time / 700) * 0.08;
    ctx.lineTo(X + Math.cos(a) * reach, Y + HEIGHT + Math.sin(a) * reach);
  }
  ctx.closePath();
}

function drawRope(ctx: Ctx, r: number): void {
  const middle = Math.max(0.05, r - ROPE / 2);
  const ring = (radius: number, width: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    disc(ctx, X, Y, Math.max(0.02, radius));
    ctx.stroke();
  };
  ring(middle - 0.1, ROPE, 'rgba(120, 75, 30, 0.35)');
  ring(middle, ROPE, '#a87733');
  ring(middle, ROPE - 0.1, '#f3e2b4');
  // Strands: three rows of dashes, each a step further round, which reads as a twist
  const strands = Math.max(8, Math.round(middle * 12));
  for (const [row, step] of [[-0.14, 0], [0, 0.3], [0.14, 0.6]] as const) {
    const radius = middle + row;
    if (radius <= 0.1) continue;
    const length = (radius * Math.PI * 2) / strands;
    ctx.setLineDash([length * 0.3, length * 0.7]);
    ctx.lineDashOffset = -step * length * 0.9;
    ring(radius, 0.16, '#bd8f49');
  }
  ctx.setLineDash([]);
  if (r < 2.5) return;
  TASSELS.forEach((color, i) => {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    tassel(ctx, X + Math.cos(a) * middle, Y + Math.sin(a) * middle, color);
  });
}

function tassel(ctx: Ctx, x: number, y: number, color: string): void {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - 0.22, y);
  ctx.lineTo(x + 0.22, y);
  ctx.lineTo(x + 0.42, y + 1.15);
  ctx.lineTo(x - 0.42, y + 1.15);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.3)';
  for (const strand of [-0.18, 0, 0.18]) ctx.fillRect(x + strand - 0.03, y + 0.35, 0.05, 0.75);
  disc(ctx, x, y, 0.36, '#8a4b22');
  disc(ctx, x, y, 0.28, '#ffd27a');
}

function drawSand(ctx: Ctx, random: () => number): void {
  const area = { x: X - WIDEST, y: Y - WIDEST, w: WIDEST * 2, h: WIDEST * 2 };
  ctx.fillStyle = SAND;
  ctx.fillRect(area.x, area.y, area.w, area.h);
  // Raked in circles: a groove, with a ridge beside it that catches the light
  for (let r = 0.9; r < WIDEST; r += 0.5) {
    for (const [shift, color] of [[0, 'rgba(165, 110, 50, 0.24)'], [0.1, 'rgba(255, 250, 230, 0.55)']] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = 0.09;
      disc(ctx, X, Y, r + shift);
      ctx.stroke();
    }
  }
  speckle(ctx, random, area, 1400, 'rgba(150, 95, 40, 0.22)', 0.06);
  speckle(ctx, random, area, 700, 'rgba(255, 255, 255, 0.5)', 0.05);
}

function drawPond(ctx: Ctx, random: () => number): void {
  const deep = ctx.createRadialGradient(X, Y, 8, X, Y, 32);
  deep.addColorStop(0, '#3aa6d4');
  deep.addColorStop(1, '#14699f');
  fillWorld(ctx, deep);
  speckle(ctx, random, WORLD, 90, 'rgba(10, 60, 110, 0.06)', 2.8);
  speckle(ctx, random, WORLD, 60, 'rgba(160, 230, 250, 0.06)', 2.2);
  const pads: [number, number, number][] = [
    [4, 4.5, 1.5], [6.6, 3.2, 0.95], [3.2, 21.5, 1.2], [6, 23.6, 1.6], [8.6, 24.6, 0.9], [44, 5.5, 1.6], [41.3, 3.4, 1], [45, 20, 1.1], [42.6, 22.8, 1.5],
    [-4, 9, 1.5], [-5.5, 17, 1.1], [-2.6, 26, 1.4], [51.5, 12, 1.5], [53, 21, 1.2], [50.8, 1, 1.1], [14, -3, 1.3], [33, -2.8, 1.1], [15, 30, 1.2], [35, 29.6, 1.4],
  ];
  pads.forEach(([x, y, r], i) => lilyPad(ctx, x, y, r, i * 1.7, i % 3 === 0));
}

function lilyPad(ctx: Ctx, x: number, y: number, r: number, turn: number, flower: boolean): void {
  const leaf = (dx: number, dy: number, size: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(x + dx, y + dy);
    ctx.arc(x + dx, y + dy, size, turn + 0.3, turn + Math.PI * 2 - 0.3);
    ctx.fill();
  };
  leaf(0.15, 0.3, r, 'rgba(8, 50, 90, 0.3)');
  leaf(0, 0, r, '#3f8f5c');
  leaf(0, 0, r * 0.88, '#5fae70');
  ctx.strokeStyle = 'rgba(40, 100, 65, 0.5)';
  ctx.lineWidth = 0.06;
  ctx.beginPath();
  for (let i = 1; i < 7; i++) {
    const a = turn + 0.3 + (i / 7) * (Math.PI * 2 - 0.6);
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8);
  }
  ctx.stroke();
  if (!flower) return;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    disc(ctx, x + Math.cos(a) * 0.32, y + Math.sin(a) * 0.32, 0.24, i % 2 === 0 ? '#ffd3e6' : '#ffeaf3');
  }
  disc(ctx, x, y, 0.2, '#ffd257');
}

/** Short curved lines that sway on the water */
function drawWaves(ctx: Ctx, time: number): void {
  ctx.strokeStyle = 'rgba(220, 245, 255, 0.28)';
  ctx.lineWidth = 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let row = 0; row < 12; row++) {
    for (let col = 0; col < 11; col++) {
      if ((row * 5 + col * 3) % 4 === 0) continue;
      const x = WORLD.x + 2 + col * 6 + (row % 2) * 3 + Math.sin(time / 1300 + row) * 0.5;
      const y = WORLD.y + 1.5 + row * 3.1 + Math.sin(time / 900 + col * 2) * 0.15;
      const long = 0.8 + ((row * 7 + col * 5) % 5) * 0.2;
      ctx.moveTo(x - long, y);
      ctx.bezierCurveTo(x - long * 0.4, y - 0.35, x + long * 0.3, y + 0.35, x + long, y);
      ctx.moveTo(x - long * 0.2, y + 0.5);
      ctx.quadraticCurveTo(x + long * 0.2, y + 0.62, x + long * 0.6, y + 0.45);
    }
  }
  ctx.stroke();
}
