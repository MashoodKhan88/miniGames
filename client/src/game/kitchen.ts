import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import { disc, fillWorld, frameFloor, makeTexture, sameRandom, shadeEdges, speckle, type Texture, WORLD } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
/** Three divides both sides of the floor, so the tiles come out whole */
const TILE = 3;

/** Hot Potato is played on a kitchen floor, with a hot stove all the way around. */
export function drawKitchen(pixelsPerTile: number): Texture {
  return makeTexture(WORLD, pixelsPerTile, (ctx, random) => {
    fillWorld(ctx, '#3b3340');
    speckle(ctx, random, WORLD, 500, 'rgba(255, 255, 255, 0.05)', 0.16);
    speckle(ctx, random, WORLD, 400, 'rgba(0, 0, 0, 0.16)', 0.2);

    const small: [number, number][] = [[-1.2, 5], [-1.2, 13.5], [-1.2, 22], [GRID_W + 1.2, 5], [GRID_W + 1.2, 13.5], [GRID_W + 1.2, 22]];
    for (const [x, y] of small) burner(ctx, x, y, 0.68);
    const big: [number, number][] = [
      [-4.8, 4], [-4.8, 13.5], [-4.8, 23], [GRID_W + 4.8, 4], [GRID_W + 4.8, 13.5], [GRID_W + 4.8, 23],
      [9, -3], [24, -3], [39, -3], [9, GRID_H + 3], [24, GRID_H + 3], [39, GRID_H + 3],
    ];
    big.forEach(([x, y], i) => (i > 5 && i % 3 === 1 ? pan(ctx, x, y) : burner(ctx, x, y, 1.6)));

    frameFloor(ctx, 0.5, '#221c28');
    frameFloor(ctx, 0.3, '#ff8a3c');
    frameFloor(ctx, 0.12, '#ffd27a');
    tiles(ctx, random);
    shadeEdges(ctx, 'rgba(255, 110, 40, 0.38)', 'rgba(255, 110, 40, 0)', 2.6);
  });
}

function tiles(ctx: Ctx, random: () => number): void {
  ctx.fillStyle = '#cdb39a';
  ctx.fillRect(0, 0, GRID_W, GRID_H);
  for (let y = 0; y < GRID_H; y += TILE) {
    for (let x = 0; x < GRID_W; x += TILE) {
      const light = (x + y) / TILE % 2 === 0;
      ctx.fillStyle = light ? '#fdf4e6' : '#efcdb0';
      ctx.beginPath();
      ctx.roundRect(x + 0.05, y + 0.05, TILE - 0.1, TILE - 0.1, 0.16);
      ctx.fill();
      // Glazed: a bright edge at the top, a dark one below, and a soft shine
      ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.fillRect(x + 0.2, y + 0.1, TILE - 0.4, 0.07);
      ctx.fillStyle = 'rgba(140, 85, 50, 0.2)';
      ctx.fillRect(x + 0.2, y + TILE - 0.17, TILE - 0.4, 0.07);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.beginPath();
      ctx.moveTo(x + 0.3, y + 1.5);
      ctx.lineTo(x + 1.5, y + 0.3);
      ctx.lineTo(x + 2.1, y + 0.3);
      ctx.lineTo(x + 0.3, y + 2.1);
      ctx.fill();
      speckle(ctx, random, { x: x + 0.2, y: y + 0.2, w: TILE - 0.4, h: TILE - 0.4 }, 7, 'rgba(150, 95, 60, 0.16)', 0.06);
    }
  }
}

function burner(ctx: Ctx, x: number, y: number, r: number): void {
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 1.45);
  glow.addColorStop(0, 'rgba(255, 100, 40, 0.55)');
  glow.addColorStop(1, 'rgba(255, 100, 40, 0)');
  disc(ctx, x, y, r * 1.45, glow);
  disc(ctx, x, y, r, '#1d1822');
  for (const [width, color] of [[0.15, '#d9381a'], [0.06, '#ffb060']] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = r * width;
    for (const ring of [0.3, 0.55, 0.8]) {
      disc(ctx, x, y, r * ring);
      ctx.stroke();
    }
  }
}

function pan(ctx: Ctx, x: number, y: number): void {
  disc(ctx, x + 0.2, y + 0.35, 1.75, 'rgba(0, 0, 0, 0.3)');
  ctx.fillStyle = '#6d4630';
  ctx.beginPath();
  ctx.roundRect(x + 1.4, y - 0.22, 2.2, 0.44, 0.2);
  ctx.fill();
  disc(ctx, x, y, 1.7, '#7b8296');
  disc(ctx, x, y, 1.5, '#2b2833');
  // Fried egg
  disc(ctx, x - 0.25, y, 0.72, '#fffdf6');
  disc(ctx, x + 0.35, y + 0.25, 0.55, '#fffdf6');
  disc(ctx, x - 0.05, y + 0.05, 0.36, '#ffb60a');
  disc(ctx, x - 0.15, y - 0.06, 0.1, '#ffe9a8');
}

/** The mark left on the floor where a bomb went off */
export function drawScorch(ctx: Ctx, x: number, y: number): void {
  const random = sameRandom(Math.round(x * 97 + y * 31) + 3);
  const burn = ctx.createRadialGradient(x, y, 0, x, y, 2.3);
  burn.addColorStop(0, 'rgba(30, 20, 25, 0.85)');
  burn.addColorStop(0.45, 'rgba(40, 25, 25, 0.5)');
  burn.addColorStop(1, 'rgba(40, 25, 25, 0)');
  ctx.fillStyle = burn;
  ctx.beginPath();
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2;
    const reach = i % 2 === 0 ? 1.6 + random() * 0.8 : 1 + random() * 0.3;
    ctx.lineTo(x + Math.cos(angle) * reach, y + Math.sin(angle) * reach);
  }
  ctx.fill();
}
