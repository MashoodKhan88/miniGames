import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import { PAINTS } from '../paints.ts';
import type { ArenaState } from './arenaState.ts';
import type { Ground } from './ground.ts';
import { drawBerry } from './snake.ts';
import { disc, drawTexture, fillWorld, frameFloor, makeTexture, shadeEdges, speckle, type Texture, WORLD } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
const LAWN = '#d3eaa6';
const STRIPE = '#c6e193';
/** Width of the mown squares, in tiles */
const SQUARE = 3;
const HEDGE = ['#2c6b3a', '#357d43', '#428f4d', '#54a35a'];
const GROW_MS = 280;
const POP_MS = 260;

type Berry = { x: number; y: number; color: number; since: number };

/** Draws the floor of Snake Arena: a mown lawn with a hedge around it, and berries to eat. */
export class GardenGround implements Ground {
  readonly beyond = '#8dbb62';
  #garden: Texture;
  #berryPictures: Texture[];
  #berries = new Map<number, Berry>();
  /** Berries that have just been eaten */
  #eaten: Berry[] = [];

  constructor(pixelsPerTile: number) {
    this.#garden = makeTexture(WORLD, pixelsPerTile, drawGarden);
    this.#berryPictures = PAINTS.map((paint) =>
      makeTexture({ x: -0.7, y: -0.7, w: 1.4, h: 1.4 }, pixelsPerTile * 2, (ctx) => drawBerry(ctx, paint)));
  }

  update(arena: ArenaState, changed: number[] | 'all', now: number): void {
    if (changed === 'all') {
      this.#berries.clear();
      this.#eaten = [];
      arena.floor.forEach((value, tile) => { if (value) this.#berries.set(tile, berryOn(tile, value, 0)); });
      return;
    }
    for (const tile of changed) {
      const value = arena.floor[tile]!;
      const berry = this.#berries.get(tile);
      if (berry) this.#eaten.push({ ...berry, since: now });
      this.#berries.delete(tile);
      if (value) this.#berries.set(tile, berryOn(tile, value, now));
    }
  }

  draw(ctx: Ctx, now: number, still: boolean): void {
    drawTexture(ctx, this.#garden);
    for (const { x, y, color, since } of this.#berries.values()) {
      const grown = still ? 1 : Math.min(1, (now - since) / GROW_MS);
      // They bob about a little, each in its own time
      this.#drawBerry(ctx, x, y + (still ? 0 : Math.sin(now / 420 + x * 3 + y) * 0.07), color, grown);
    }
    this.#eaten = this.#eaten.filter((b) => now - b.since < POP_MS);
    if (still) return;
    for (const { x, y, color, since } of this.#eaten) {
      const t = (now - since) / POP_MS;
      ctx.strokeStyle = PAINTS[color]!;
      ctx.lineWidth = 0.2 * (1 - t);
      disc(ctx, x, y, 0.4 + t * 0.9);
      ctx.stroke();
    }
  }

  drawMap(ctx: Ctx): void {
    ctx.fillStyle = LAWN;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    for (const { x, y, color } of this.#berries.values()) {
      ctx.fillStyle = PAINTS[color]!;
      ctx.fillRect(x - 0.35, y - 0.35, 0.7, 0.7);
    }
  }

  #drawBerry(ctx: Ctx, x: number, y: number, color: number, size: number): void {
    const { canvas, area } = this.#berryPictures[color]!;
    ctx.drawImage(canvas, x + area.x * size, y + area.y * size, area.w * size, area.h * size);
  }
}

/** Berries are on tiles as far as the server knows, so nudge them about to look less like a grid. */
function berryOn(tile: number, value: number, since: number): Berry {
  const nudge = (n: number) => ((tile * n) % 17) / 17 - 0.5;
  return { x: (tile % GRID_W) + 0.5 + nudge(7) * 0.5, y: Math.floor(tile / GRID_W) + 0.5 + nudge(11) * 0.5, color: value - 1, since };
}

function drawGarden(ctx: Ctx, random: () => number): void {
  // The meadow beyond the hedge
  fillWorld(ctx, '#8dbb62');
  speckle(ctx, random, WORLD, 500, 'rgba(50, 110, 50, 0.22)', 0.3);
  speckle(ctx, random, WORLD, 260, 'rgba(220, 245, 150, 0.35)', 0.22);
  for (let i = 0; i < 60; i++) flower(ctx, random, WORLD.x + random() * WORLD.w, WORLD.y + random() * WORLD.h, 0.3);

  const lawn = { x: 0, y: 0, w: GRID_W, h: GRID_H };
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, GRID_W, GRID_H);
  ctx.clip();
  for (let y = 0; y < GRID_H; y += SQUARE) {
    for (let x = 0; x < GRID_W; x += SQUARE) {
      ctx.fillStyle = ((x + y) / SQUARE) % 2 === 0 ? LAWN : STRIPE;
      ctx.fillRect(x, y, SQUARE, SQUARE);
    }
  }
  speckle(ctx, random, lawn, 420, 'rgba(110, 165, 70, 0.16)', 0.16);
  blades(ctx, random, 620);
  // Small and pale, so that nobody takes them for berries
  for (let i = 0; i < 34; i++) flower(ctx, random, random() * GRID_W, random() * GRID_H, 0.15, '#fbfff0');
  ctx.restore();
  shadeEdges(ctx, 'rgba(30, 75, 40, 0.4)', 'rgba(30, 75, 40, 0)', 0.9);
  hedge(ctx, random);
}

/** Tufts of grass */
function blades(ctx: Ctx, random: () => number, count: number): void {
  ctx.lineWidth = 0.05;
  ctx.lineCap = 'round';
  for (let i = 0; i < count; i++) {
    const x = random() * GRID_W;
    const y = random() * GRID_H;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255, 255, 230, 0.55)' : 'rgba(95, 150, 60, 0.42)';
    for (const lean of [-0.12, 0, 0.13]) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + lean * 0.3, y - 0.16, x + lean, y - 0.28);
      ctx.stroke();
    }
  }
}

function hedge(ctx: Ctx, random: () => number): void {
  frameFloor(ctx, 1.35, HEDGE[0]!);
  // Leaves, from the dark ones underneath to the light ones on top
  const around = (GRID_W + GRID_H) * 2;
  HEDGE.forEach((color, layer) => {
    for (let i = 0; i < 620; i++) {
      const { x, y } = alongEdge(random() * around, 0.16 + random() * (1.25 - layer * 0.12));
      const r = 0.34 - layer * 0.05;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.ellipse(x - layer * 0.04, y - layer * 0.06, r, r * 0.62, random() * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  for (let i = 0; i < 46; i++) {
    const { x, y } = alongEdge((i + random() * 0.8) * (around / 46), 0.5 + random() * 0.5);
    flower(ctx, random, x, y, 0.27);
  }
}

/** A point `out` tiles outside the floor, going clockwise from its top left corner */
function alongEdge(along: number, out: number): { x: number; y: number } {
  if (along < GRID_W) return { x: along, y: -out };
  if (along < GRID_W + GRID_H) return { x: GRID_W + out, y: along - GRID_W };
  if (along < GRID_W * 2 + GRID_H) return { x: along - GRID_W - GRID_H, y: GRID_H + out };
  return { x: -out, y: along - GRID_W * 2 - GRID_H };
}

function flower(ctx: Ctx, random: () => number, x: number, y: number, r: number, petals?: string): void {
  const color = petals ?? ['#fff', '#ffd3e6', '#fff0a8'][Math.floor(random() * 3)]!;
  const turn = random() * 2;
  for (let i = 0; i < 5; i++) {
    const a = turn + (i / 5) * Math.PI * 2;
    disc(ctx, x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, r * 0.44, color);
  }
  disc(ctx, x, y, r * 0.34, '#f2b632');
}
