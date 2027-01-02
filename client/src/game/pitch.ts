import { GRID_H, GRID_W } from '../../../shared/constants.ts';
import { CORNER, MOUTH, NET_DEPTH } from '../../../shared/football.ts';
import type { Team } from '../../../shared/protocol.ts';
import { PAINTS, TEAMS } from '../paints.ts';
import type { ArenaState } from './arenaState.ts';
import type { Ground } from './ground.ts';
import { disc, drawTexture, fillWorld, makeTexture, speckle, type Texture, WORLD } from './texture.ts';

type Ctx = CanvasRenderingContext2D;
const X = GRID_W / 2;
const Y = GRID_H / 2;
const GRASS = '#58b04f';
const STRIPE = '#4da346';
const LINE = 'rgba(255, 255, 255, 0.85)';
const LINE_WIDTH = 0.22;
/** How much of the net you can see, leaving the edge of the screen clear */
const NET = NET_DEPTH - 0.15;
/** How long a net shakes for after a goal */
const SHAKE_MS = 700;

/** Draws the floor of Mini Football: a striped pitch in a small stadium, with a goal at each end. */
export class PitchGround implements Ground {
  readonly beyond = '#2c3566';
  #stadium: Texture;
  #mouth = MOUTH;
  #team: Team | null = null;
  #shaken: [number, number] = [-Infinity, -Infinity];

  constructor(pixelsPerTile: number) {
    this.#stadium = makeTexture(WORLD, pixelsPerTile, drawStadium);
  }

  update(arena: ArenaState): void {
    this.#team = arena.team;
    this.#mouth += ((arena.football?.mouth ?? MOUTH) - this.#mouth) * 0.2;
  }

  /** Shakes the net that `team` has just scored in. */
  shake(team: Team, now: number): void {
    this.#shaken[team === 0 ? 1 : 0] = now;
  }

  draw(ctx: Ctx, now: number, still: boolean): void {
    drawTexture(ctx, this.#stadium);
    for (const side of [0, 1] as const) this.#drawGoalFloor(ctx, side);
    if (this.#team !== null) drawArrows(ctx, this.#team, still ? 0 : now);
  }

  /** The nets and posts, which go over the ball. */
  drawOver(ctx: Ctx, now: number, still: boolean): void {
    for (const side of [0, 1] as const) this.#drawNet(ctx, side, still ? Infinity : now - this.#shaken[side]);
  }

  drawMap(ctx: Ctx): void {
    ctx.fillStyle = GRASS;
    ctx.fillRect(0, 0, GRID_W, GRID_H);
    ctx.strokeStyle = LINE;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(X, 0);
    ctx.lineTo(X, GRID_H);
    ctx.stroke();
    for (const side of [0, 1] as const) {
      ctx.fillStyle = PAINTS[side];
      ctx.fillRect(side === 0 ? 0 : GRID_W - 1.4, Y - this.#mouth, 1.4, this.#mouth * 2);
    }
  }

  #drawGoalFloor(ctx: Ctx, side: Team): void {
    const m = this.#mouth;
    ctx.fillStyle = '#3c8a3a';
    ctx.fillRect(side === 0 ? -NET : GRID_W, Y - m, NET, m * 2);
    // Each goal line is in the colour of the team that defends it
    ctx.fillStyle = PAINTS[side];
    ctx.fillRect(side === 0 ? 0 : GRID_W - 0.35, Y - m, 0.35, m * 2);
  }

  #drawNet(ctx: Ctx, side: Team, sinceGoal: number): void {
    const m = this.#mouth;
    const out = side === 0 ? -1 : 1;
    const line = side === 0 ? 0 : GRID_W;
    const shake = sinceGoal < SHAKE_MS ? Math.sin(sinceGoal / 35) * 0.3 * (1 - sinceGoal / SHAKE_MS) : 0;
    ctx.save();
    ctx.translate(line, Y);
    ctx.scale(out, 1);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.07;
    ctx.beginPath();
    for (let y = -m; y <= m + 0.01; y += m / 9) {
      ctx.moveTo(0, y);
      ctx.quadraticCurveTo(NET / 2, y + shake, NET, y * 0.97);
    }
    for (let x = 0.45; x < NET; x += 0.45) {
      ctx.moveTo(x, -m);
      ctx.quadraticCurveTo(x + shake * 2, 0, x, m);
    }
    ctx.stroke();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [color, width, drop] of [['rgba(20, 40, 30, 0.35)', 0.34, 0.18], ['#fff', 0.34, 0], [PAINTS[side], 0.12, 0]] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(0, -m + drop);
      ctx.lineTo(NET, -m * 0.97 + drop);
      ctx.lineTo(NET, m * 0.97 + drop);
      ctx.lineTo(0, m + drop);
      ctx.stroke();
    }
    for (const y of [-m, m]) {
      disc(ctx, 0, y + 0.1, 0.42, 'rgba(20, 40, 30, 0.35)');
      disc(ctx, 0, y, 0.42, '#fff');
      disc(ctx, 0, y, 0.24, PAINTS[side]);
    }
    ctx.restore();
  }
}

/** Arrows on the grass, running towards the goal your team scores in */
function drawArrows(ctx: Ctx, team: Team, time: number): void {
  const way = team === 0 ? 1 : -1;
  ctx.save();
  ctx.translate(team === 0 ? GRID_W : 0, Y);
  ctx.scale(way, 1);
  ctx.strokeStyle = TEAMS[team].color;
  ctx.lineWidth = 0.55;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const t = (time / 1500 + i / 3) % 1;
    ctx.globalAlpha = 0.75 * Math.sin(t * Math.PI);
    const x = -7 + t * 5;
    ctx.beginPath();
    ctx.moveTo(x, -1.3);
    ctx.lineTo(x + 1.2, 0);
    ctx.lineTo(x, 1.3);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStadium(ctx: Ctx, random: () => number): void {
  fillWorld(ctx, '#2c3566');
  drawCrowd(ctx, random);
  drawBoards(ctx);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, GRID_W, GRID_H);
  ctx.clip();
  ctx.fillStyle = '#39803a';
  ctx.fillRect(0, 0, GRID_W, GRID_H);
  // The corners the ball bounces off, with a raised edge
  ctx.beginPath();
  ctx.roundRect(0, 0, GRID_W, GRID_H, CORNER);
  ctx.strokeStyle = '#2b6630';
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.clip();
  const stripes = 12;
  for (let i = 0; i < stripes; i++) {
    ctx.fillStyle = i % 2 === 0 ? GRASS : STRIPE;
    ctx.fillRect((i * GRID_W) / stripes, 0, GRID_W / stripes + 0.02, GRID_H);
  }
  ctx.lineCap = 'round';
  for (const [color, count] of [['rgba(25, 90, 35, 0.15)', 1100], ['rgba(190, 240, 150, 0.2)', 800]] as const) {
    ctx.strokeStyle = color;
    ctx.lineWidth = 0.06;
    ctx.beginPath();
    for (let i = 0; i < count; i++) {
      const x = random() * GRID_W;
      const y = random() * GRID_H;
      ctx.moveTo(x, y);
      ctx.lineTo(x + (random() - 0.5) * 0.2, y - 0.2 - random() * 0.2);
    }
    ctx.stroke();
  }
  speckle(ctx, random, { x: 0, y: 0, w: GRID_W, h: GRID_H }, 40, 'rgba(30, 100, 40, 0.07)', 2.6);
  drawLines(ctx);
  ctx.restore();
}

function drawLines(ctx: Ctx): void {
  ctx.strokeStyle = LINE;
  ctx.lineWidth = LINE_WIDTH;
  ctx.beginPath();
  ctx.roundRect(0.5, 0.5, GRID_W - 1, GRID_H - 1, CORNER - 0.5);
  ctx.moveTo(X, 0.5);
  ctx.lineTo(X, GRID_H - 0.5);
  ctx.stroke();
  disc(ctx, X, Y, 4.2);
  ctx.stroke();
  disc(ctx, X, Y, 0.35, '#fff');
  for (const side of [-1, 1]) {
    const line = X + side * (X - 0.5);
    ctx.strokeRect(Math.min(line, line - side * 6.5), Y - 7.5, 6.5, 15);
    disc(ctx, line - side * 4.5, Y, 0.28, '#fff');
    ctx.beginPath();
    ctx.arc(line - side * 4.5, Y, 3.6, side > 0 ? Math.PI - 0.98 : -0.98, side > 0 ? Math.PI + 0.98 : 0.98);
    ctx.stroke();
  }
}

/** Rows of fans in the two team colours, each half behind its own goal */
function drawCrowd(ctx: Ctx, random: () => number): void {
  for (let y = WORLD.y - 0.5; y < WORLD.y + WORLD.h + 1; y += 1.15) {
    ctx.fillStyle = 'rgba(15, 20, 55, 0.35)';
    ctx.fillRect(WORLD.x, y + 0.5, WORLD.w, 0.3);
    for (let x = WORLD.x + 0.3; x < WORLD.x + WORLD.w; x += 1.1) {
      if (x > -1.8 && x < GRID_W + 1.8 && y > -1.2 && y < GRID_H + 1.2) continue;
      if (random() < 0.08) continue;
      const shirt = random() < 0.72 ? PAINTS[x < X ? 0 : 1]! : ['#fff', '#f0402f', '#1aa152', '#ff74b8'][Math.floor(random() * 4)]!;
      const [dx, dy] = [(random() - 0.5) * 0.3, (random() - 0.5) * 0.25];
      disc(ctx, x + dx, y + dy, 0.47, shirt);
      disc(ctx, x + dx - 0.1, y + dy - 0.14, 0.2, 'rgba(255, 255, 255, 0.25)');
      for (const eye of [-0.15, 0.15]) disc(ctx, x + dx + eye, y + dy, 0.09, '#1b2150');
    }
  }
}

/** Advertising boards between the pitch and the crowd */
function drawBoards(ctx: Ctx): void {
  const colors = ['#fff', PAINTS[0], '#fff', PAINTS[1]];
  ctx.fillStyle = '#39803a';
  ctx.fillRect(-NET_DEPTH, -0.6, GRID_W + NET_DEPTH * 2, GRID_H + 1.2);
  for (let i = 0; i * 3 < GRID_W + NET_DEPTH * 2; i++) {
    ctx.fillStyle = colors[i % colors.length]!;
    for (const y of [-1.3, GRID_H + 0.5]) ctx.fillRect(-NET_DEPTH + i * 3, y, 3, 0.8);
  }
  ctx.fillStyle = 'rgba(15, 20, 55, 0.25)';
  for (const y of [-0.65, GRID_H + 1.15]) ctx.fillRect(-NET_DEPTH, y, GRID_W + NET_DEPTH * 2, 0.15);
}
