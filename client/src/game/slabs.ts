import { CRACKED, GONE, GRID_H, GRID_W, SHAKING, SLAB, SOLID } from '../../../shared/constants.ts';
import type { ArenaState } from './arenaState.ts';
import type { Ground } from './ground.ts';
import { disc, drawTexture, fillWorld, makeTexture, sameRandom, speckle, type Texture, WORLD } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
type Look = { top: string; side: string; light: string; map: string };

const PIT = '#2a1020';
const LOOKS: Record<number, Look> = {
  [SOLID]: { top: '#d5dbe6', side: '#7f8aa3', light: '#f3f6fb', map: '#e9edf4' },
  [CRACKED]: { top: '#ffd98f', side: '#b9812f', light: '#fff0cb', map: '#ffdc9a' },
  [SHAKING]: { top: '#ff8467', side: '#a81f0c', light: '#ffc0ae', map: '#ff8f70' },
};
const FALL_MS = 450;
const GAP = 0.08;
/** How much of a slab's front edge shows, which makes the floor look solid */
const EDGE = 0.42;
/** How many different slabs there are of each kind, so they don't all look alike */
const KINDS = 6;
const SPRITE = { x: -SLAB / 2, y: -SLAB / 2, w: SLAB, h: SLAB };

const ACROSS = GRID_W / SLAB;
const DOWN = GRID_H / SLAB;
/** Cracks, from the middle of a slab outwards */
const CRACKS = [
  [[0, 0], [0.5, -0.35], [0.7, -1.1]], [[0.5, -0.35], [1.15, -0.2]], [[0, 0], [-0.55, 0.1], [-1.15, -0.3]],
  [[-0.55, 0.1], [-0.75, 0.75]], [[0, 0], [0.2, 0.5], [0.8, 0.75]],
];

/** Draws the floor of Falling Floor: old stone slabs over a pit of lava. Positions are in tiles. */
export class SlabPainter implements Ground {
  readonly beyond = '#33253a';
  #states: number[] = new Array(ACROSS * DOWN).fill(SOLID);
  #changedAt: number[] = new Array(ACROSS * DOWN).fill(-Infinity);
  #cave: Texture;
  #glow: Texture;
  #sprites: Record<number, Texture[]> = {};

  constructor(pixelsPerTile: number) {
    this.#cave = makeTexture(WORLD, pixelsPerTile / 2, drawCave);
    this.#glow = makeTexture({ x: 0, y: 0, w: GRID_W, h: GRID_H }, pixelsPerTile / 2, (ctx) => {
      drawVeins(ctx, 'rgba(255, 110, 30, 0.22)', 0.7);
      drawVeins(ctx, '#ff8a2a', 0.2);
      drawVeins(ctx, '#ffd27a', 0.06);
    });
    for (const state of [SOLID, CRACKED, SHAKING]) {
      this.#sprites[state] = Array.from({ length: KINDS }, (_, kind) =>
        makeTexture(SPRITE, pixelsPerTile * 1.4, (ctx) => drawSlab(ctx, state, kind)));
    }
  }

  update({ floor }: ArenaState, changed: number[] | 'all', now: number): void {
    // After joining, slabs that are already gone shouldn't be shown falling
    const fresh = changed === 'all';
    for (let slab = 0; slab < this.#states.length; slab++) {
      const state = floor[Math.floor(slab / ACROSS) * SLAB * GRID_W + (slab % ACROSS) * SLAB]!;
      if (state === this.#states[slab] && !fresh) continue;
      this.#states[slab] = state;
      this.#changedAt[slab] = fresh ? -Infinity : now;
    }
  }

  draw(ctx: Ctx, now: number, still: boolean): void {
    drawTexture(ctx, this.#cave);
    ctx.globalAlpha = still ? 0.6 : 0.6 + 0.35 * Math.sin(now / 900);
    drawTexture(ctx, this.#glow);
    ctx.globalAlpha = 1;
    if (!still) drawEmbers(ctx, now);

    this.#states.forEach((state, slab) => {
      const since = now - this.#changedAt[slab]!;
      if (state === GONE && (still || since > FALL_MS + 300)) return;
      const x = ((slab % ACROSS) + 0.5) * SLAB;
      const y = (Math.floor(slab / ACROSS) + 0.5) * SLAB;
      if (state === GONE && since > FALL_MS) {
        // It has reached the lava
        const t = (since - FALL_MS) / 300;
        disc(ctx, x, y, 0.5 + t, `rgba(255, 160, 50, ${0.6 * (1 - t)})`);
        return;
      }
      ctx.save();
      ctx.translate(x, y);
      if (state === GONE) {
        const t = since / FALL_MS;
        ctx.globalAlpha = 1 - t * t;
        ctx.rotate(t * (slab % 2 === 0 ? 0.35 : -0.35));
        ctx.scale(1 - 0.6 * t, 1 - 0.6 * t);
      } else if (state === SHAKING && !still) {
        ctx.translate(Math.sin(now / 17 + slab) * 0.09, Math.cos(now / 13 + slab) * 0.07);
      }
      drawTexture(ctx, this.#sprites[state === GONE ? SHAKING : state]![(slab * 7 + Math.floor(slab / ACROSS)) % KINDS]!);
      ctx.restore();
    });
  }

  drawMap(ctx: Ctx): void {
    ctx.fillStyle = PIT;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    this.#states.forEach((state, slab) => {
      if (state === GONE) return;
      ctx.fillStyle = LOOKS[state]!.map;
      ctx.fillRect((slab % ACROSS) * SLAB, Math.floor(slab / ACROSS) * SLAB, SLAB - 0.3, SLAB - 0.3);
    });
  }
}

function drawSlab(ctx: Ctx, state: number, kind: number): void {
  const random = sameRandom(kind * 31 + 5);
  const { top, side, light } = LOOKS[state]!;
  const half = SLAB / 2 - GAP;
  const height = half * 2 - EDGE;
  ctx.fillStyle = side;
  ctx.beginPath();
  ctx.roundRect(-half, -half, half * 2, half * 2, 0.3);
  ctx.fill();
  // Notches in the front edge
  ctx.fillStyle = 'rgba(20, 15, 40, 0.28)';
  for (let i = 0; i < 4; i++) ctx.fillRect(-half + 0.3 + random() * (half * 2 - 0.7), half - EDGE, 0.08, EDGE * (0.4 + random() * 0.5));

  ctx.beginPath();
  ctx.roundRect(-half, -half, half * 2, height, 0.3);
  ctx.fillStyle = top;
  ctx.fill();
  ctx.save();
  ctx.clip();
  const face = { x: -half, y: -half, w: half * 2, h: height };
  speckle(ctx, random, face, 34, 'rgba(40, 45, 80, 0.1)', 0.13);
  speckle(ctx, random, face, 18, 'rgba(255, 255, 255, 0.35)', 0.1);
  ctx.strokeStyle = light;
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.moveTo(-half, half - EDGE);
  ctx.lineTo(-half, -half);
  ctx.lineTo(half, -half);
  ctx.stroke();
  // A carved border, which the cracks cut through
  ctx.strokeStyle = 'rgba(40, 45, 80, 0.2)';
  ctx.lineWidth = 0.07;
  ctx.strokeRect(-half + 0.32, -half + 0.32, half * 2 - 0.64, height - 0.64);
  if (state === SOLID && kind % 3 !== 2) moss(ctx, random, kind % 2 === 0 ? -half : half, kind < 3 ? -half : half - EDGE);
  ctx.restore();
  if (state === SOLID) return;

  ctx.translate(0, -EDGE / 2);
  ctx.scale(kind % 2 === 0 ? 1 : -1, kind % 4 < 2 ? 1 : -1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // A dark cut with a lit lower lip, so it looks carved in
  for (const [color, width, down] of [[light, 0.1, 0.07], ['#3a2030', state === SHAKING ? 0.19 : 0.11, 0]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const crack of CRACKS) crack.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x!, y! + down) : ctx.lineTo(x!, y! + down)));
    ctx.stroke();
  }
}

function moss(ctx: Ctx, random: () => number, x: number, y: number): void {
  for (const color of ['#7fa37a', '#9dbd8f']) {
    for (let i = 0; i < 9; i++) disc(ctx, x + (random() - 0.5) * 1.3, y + (random() - 0.5) * 1, 0.08 + random() * 0.16, color);
  }
}

function drawCave(ctx: Ctx, random: () => number): void {
  fillWorld(ctx, '#33253a');
  for (let i = 0; i < 320; i++) {
    const x = WORLD.x + random() * WORLD.w;
    const y = WORLD.y + random() * WORLD.h;
    const r = 0.5 + random() * 1.1;
    disc(ctx, x, y + 0.2, r, '#21172a');
    disc(ctx, x, y, r, ['#4a3a50', '#54425a', '#40314a'][i % 3]);
    disc(ctx, x - r * 0.25, y - r * 0.3, r * 0.55, 'rgba(255, 255, 255, 0.05)');
  }
  // Firelight on the rocks around the edge
  for (const [spread, alpha] of [[2.2, 0.1], [1.3, 0.16], [0.6, 0.3]] as const) {
    ctx.fillStyle = `rgba(255, 110, 40, ${alpha})`;
    ctx.beginPath();
    ctx.roundRect(-spread, -spread, GRID_W + spread * 2, GRID_H + spread * 2, spread);
    ctx.fill();
  }
  ctx.fillStyle = PIT;
  ctx.fillRect(0, 0, GRID_W, GRID_H);
  speckle(ctx, random, { x: 0, y: 0, w: GRID_W, h: GRID_H }, 300, 'rgba(0, 0, 0, 0.25)', 0.7);
  drawVeins(ctx, 'rgba(150, 35, 15, 0.45)', 0.9);
  drawVeins(ctx, '#a52c12', 0.32);
}

/** Lava showing through its dark crust. It is the same every time, so it can be drawn over itself. */
function drawVeins(ctx: Ctx, color: string, width: number): void {
  const random = sameRandom(11);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, GRID_W, GRID_H);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  const step = 2.6;
  // A net of wobbly lines, each crossing point pushed a little out of place
  const point = (c: number, r: number): [number, number] => {
    const push = sameRandom(c * 131 + r * 17 + 1000);
    push();
    return [(c + push() * 0.9) * step, (r + push() * 0.9) * step];
  };
  const vein = (from: [number, number], to: [number, number]) => {
    const bend = () => (random() - 0.5) * 1.5;
    const shown = random() > 0.35;
    // Some are wide open and some only just showing
    ctx.lineWidth = width * (0.45 + random() * 1.1);
    const [x1, y1, x2, y2] = [from[0] * 0.7 + to[0] * 0.3, from[1] * 0.7 + to[1] * 0.3, from[0] * 0.3 + to[0] * 0.7, from[1] * 0.3 + to[1] * 0.7];
    ctx.beginPath();
    ctx.moveTo(...from);
    ctx.bezierCurveTo(x1 + bend(), y1 + bend(), x2 + bend(), y2 + bend(), ...to);
    if (shown) ctx.stroke();
  };
  for (let r = -1; r < GRID_H / step + 1; r++) {
    for (let c = -1; c < GRID_W / step + 1; c++) {
      vein(point(c, r), point(c + 1, r));
      vein(point(c, r), point(c, r + 1));
    }
  }
  ctx.restore();
}

/** Sparks drifting up in the pit. The slabs hide them, so they only show in the holes. */
function drawEmbers(ctx: Ctx, now: number): void {
  ctx.fillStyle = '#ffb545';
  ctx.beginPath();
  for (let i = 0; i < 60; i++) {
    const t = (now / (2200 + (i % 7) * 400) + i * 0.37) % 1;
    const x = ((i * 37) % (GRID_W * 10)) / 10 + (i % 5) * 9 % GRID_W + Math.sin(t * 6 + i) * 0.3;
    const y = ((i * 71) % (GRID_H * 10)) / 10 - t * 1.6;
    ctx.moveTo(x + 0.1, y);
    ctx.arc(x, y, 0.1 * Math.sin(t * Math.PI), 0, Math.PI * 2);
  }
  ctx.fill();
}
