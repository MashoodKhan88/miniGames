import {
  BOMB_RADIUS, type GameId, GRID_H, GRID_W, PLAYER_RADIUS,
} from '../../../shared/constants.ts';
import type { Bomb, Burst, Goal, Point } from '../../../shared/protocol.ts';
import { DANGER, INK, PAINTS } from '../paints.ts';
import type { ArenaState, PlayerView } from './arenaState.ts';
import { Football } from './ball.ts';
import { followCamera, leanTowards, sharpness, wholeFloor, type Camera } from './camera.ts';
import { createGround, type Ground } from './ground.ts';
import { Particles } from './particles.ts';
import { drawSnakeBody, drawTongue } from './snake.ts';
import { disc, drawTexture, makeTexture, type Texture } from './texture.ts';

const BURST_MS = 450;
/** Falling takes a moment longer, and ends in a splash */
const FALL_MS = 750;
const SPLASH_AFTER_MS = 330;
/** How long someone who is out takes to come back as a ghost */
const GHOST_AFTER_MS = 500;
const GHOST_FADE_MS = 700;
const GHOST = 0.35;
/** If you move further than this at once, such as to your starting place, the camera glides there */
const GLIDE_TILES = 2.5;
const GLIDE_MS = 130;
const CONFETTI = 130;
/** How long a player wobbles after a knock, and how close to it they have to be */
const WOBBLE_MS = 380;
const WOBBLE_REACH = 2.6;
const DUST: Record<Exclude<GameId, 'kart'>, string[]> = {
  paint: ['#fff', '#e5d6c0'], potato: ['#fff', '#f0d6bf'], floor: ['#c9cfdb', '#9aa3b5'], sumo: ['#fbe6bd', '#d9ae6c'],
  snake: ['#f3ffd9', '#9cc46a'], football: ['#d5f2b5', '#7cc26a'],
};
/** What flies up when a player falls */
const SPLASH: Partial<Record<GameId, string[]>> = { floor: ['#ffd257', '#ff8a2a', '#ff4a1c'], sumo: ['#fff', '#bfe9fa', '#7fd0ee'] };
const FONT = '"Rubik Variable", system-ui, sans-serif';

/** The mini-map is small and slow to change, so it isn't redrawn every frame */
const MAP_EVERY_FRAMES = 4;

/**
 * Draws the arena. All positions are in tiles; the canvas is scaled to suit.
 * Given a mini-map, it follows the player and shows the whole floor there.
 */
export class Renderer {
  #canvas: HTMLCanvasElement;
  #ctx: CanvasRenderingContext2D;
  #map: HTMLCanvasElement | null;
  #game: keyof typeof DUST;
  #ground: Ground;
  #frame = 0;
  #bursts: (Burst & { start: number })[] = [];
  #particles = new Particles();
  /** Kept apart because it goes underneath the players */
  #dust = new Particles();
  #bodies: Texture[];
  /** When each player was last knocked */
  #knocked = new Map<string, number>();
  /** When each player went out. Those who were already out when we came are not in here. */
  #wentOut = new Map<string, number>();
  #out: string[] | null = null;
  /** Where the camera was pointing, and how far it still has to glide */
  #looking: { x: number; y: number; at: number } | null = null;
  #glide = { x: 0, y: 0 };
  #celebrated = '';
  #football = new Football();
  #stillness = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(canvas: HTMLCanvasElement, map: HTMLCanvasElement | null, game: keyof typeof DUST) {
    this.#map = map;
    this.#game = game;
    this.#ground = createGround(game, map !== null);
    this.#bodies = PAINTS.map(drawBody);
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d')!;
  }

  draw(arena: ArenaState, names: Map<string, string>, now: number, alpha: number, winners: string[]): void {
    const ctx = this.#ctx;
    const still = this.#stillness.matches;
    const { width, height } = this.#canvas;
    // Your own player comes last in the list, so it is drawn on top
    const players = arena.view(now, alpha);
    const me = players.find((p) => p.id === arena.selfId) ?? null;
    const ball = arena.viewBall(now, alpha);
    const target = me && ball ? leanTowards(me, ball) : me;
    const camera = this.#map ? this.#glideTo(followCamera(width, height, target), now) : wholeFloor(width, height);
    this.#noteWhoIsOut(players, now);
    const { scale } = camera;
    this.#ground.update(arena, arena.takeDirtyTiles(), now);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.#ground.beyond;
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(scale, 0, 0, scale, -camera.x * scale, -camera.y * scale);
    this.#ground.draw(ctx, now, still);

    for (const bomb of arena.bombs) this.#drawBomb(bomb, now);

    for (const burst of arena.takeBursts()) {
      this.#bursts.push({ ...burst, start: now });
      if (!burst.hit) this.#ground.mark?.(burst);
      if (!still) this.#throwBits(burst, players, now);
    }
    for (const goal of arena.takeGoals()) {
      this.#ground.shake?.(goal.team, now);
      if (!still) this.#cheer(goal, now);
    }
    if (!still) this.#decorate(players, winners, camera, now);
    this.#bursts = this.#bursts.filter((b) => now - b.start < (this.#falls && !b.hit ? FALL_MS : BURST_MS));
    if (!still) for (const burst of this.#bursts) if (!burst.hit) this.#drawBurst(burst, now);

    for (const { body, color } of players) if (body) drawSnakeBody(ctx, body, PAINTS[color]!);
    for (const player of players) if (!player.body) this.#drawShadow(player, now);
    this.#dust.draw(ctx, now);
    if (ball) this.#football.draw(ctx, ball, now, still);
    this.#ground.drawOver?.(ctx, now, still);
    for (const player of players) this.#drawPlayer(player, player.id === arena.selfId, now);
    for (const burst of this.#bursts) if (burst.hit) this.#drawHit(burst, now);
    this.#particles.draw(ctx, now);
    for (const player of players) if (this.#solidity(player, now) > 0.1) this.#drawName(names.get(player.id) ?? '', player, scale);

    if (this.#map && ball) this.#pointTo(ball, camera);

    if (this.#map && this.#frame++ % MAP_EVERY_FRAMES === 0) this.#drawMap(this.#map, arena, players, ball, camera);
  }

  /** Whether going out means falling, in this game */
  get #falls(): boolean {
    return this.#game === 'floor' || this.#game === 'sumo';
  }

  #noteWhoIsOut(players: PlayerView[], now: number): void {
    const out = players.filter((p) => p.out).map((p) => p.id);
    for (const id of out) if (this.#out && !this.#out.includes(id)) this.#wentOut.set(id, now);
    for (const id of this.#wentOut.keys()) if (!out.includes(id)) this.#wentOut.delete(id);
    this.#out = out;
  }

  /** How solid to draw a player, from 0 to 1 */
  #solidity(p: PlayerView, now: number): number {
    if (!p.out) return 1;
    const since = now - (this.#wentOut.get(p.id) ?? -Infinity) - GHOST_AFTER_MS;
    return GHOST * Math.max(0, Math.min(1, since / GHOST_FADE_MS));
  }

  #glideTo(target: Camera, now: number): Camera {
    const from = this.#looking;
    this.#looking = { x: target.x, y: target.y, at: now };
    if (!from || this.#stillness.matches) return target;
    const left = Math.exp(-(now - from.at) / GLIDE_MS);
    this.#glide = { x: this.#glide.x * left, y: this.#glide.y * left };
    if (Math.hypot(from.x - target.x, from.y - target.y) > GLIDE_TILES) {
      this.#glide.x += from.x - target.x;
      this.#glide.y += from.y - target.y;
    }
    return { scale: target.scale, x: target.x + this.#glide.x, y: target.y + this.#glide.y };
  }

  /** Bits flying out of whatever just happened */
  #throwBits(burst: Burst, players: PlayerView[], now: number): void {
    const { x, y } = burst;
    const own = PAINTS[burst.color]!;
    if (burst.hit) {
      this.#particles.scatter(x, y, now, 14, ['#fff', own, ...DUST[this.#game]], 9);
      for (const p of players) if (Math.hypot(p.x - x, p.y - y) < WOBBLE_REACH) this.#knocked.set(p.id, now);
      return;
    }
    const splash = SPLASH[this.#game];
    if (splash) this.#particles.scatter(x, y + 0.5, now + SPLASH_AFTER_MS, 26, splash, 6, { gravity: 9 });
    else this.#particles.scatter(x, y, now, 20, this.#game === 'potato' ? [own, '#ffb60a', INK, '#ff6a2a'] : [own, own, '#fff'], 12);
  }

  /** Streamers out of the goal, in the colour of whoever scored */
  #cheer({ team }: Goal, now: number): void {
    const [x, way] = team === 0 ? [GRID_W, -1] : [0, 1];
    for (let i = 0; i < 70; i++) {
      this.#particles.add({
        x, y: GRID_H / 2 + (Math.random() - 0.5) * 10, vx: way * Math.random() * 16, vy: -4 + (Math.random() - 0.5) * 14, gravity: 7,
        size: 0.2 + Math.random() * 0.2, color: [PAINTS[team]!, PAINTS[team]!, '#fff'][i % 3]!, life: 1000 + Math.random() * 800, paper: true,
      }, now);
    }
  }

  /** Dust behind anyone dashing, and confetti when someone wins */
  #decorate(players: PlayerView[], winners: string[], camera: Camera, now: number): void {
    for (const p of players) {
      if (!p.dashing || p.out) continue;
      const colors = DUST[this.#game];
      this.#dust.add({
        x: p.x - p.fx * 0.7 + (Math.random() - 0.5) * 0.8, y: p.y - p.fy * 0.7 + 0.4 + (Math.random() - 0.5) * 0.5,
        vx: -p.fx * 2, vy: -p.fy * 2 - 0.6, size: 0.2 + Math.random() * 0.2, color: colors[Math.random() < 0.5 ? 0 : 1]!, life: 380,
      }, now);
    }
    const won = winners.join();
    if (won === this.#celebrated) return;
    this.#celebrated = won;
    if (!won) return;
    // It falls across the whole screen, as the results cover the middle
    const wide = this.#canvas.width / camera.scale;
    for (let i = 0; i < CONFETTI; i++) {
      this.#particles.add({
        x: camera.x + Math.random() * wide, y: camera.y - Math.random() * 9, vx: (Math.random() - 0.5) * 3, vy: 5 + Math.random() * 4, gravity: 1.5,
        size: 0.22 + Math.random() * 0.16, color: PAINTS[i % PAINTS.length]!, life: 3200 + Math.random() * 1200, paper: true,
      }, now);
    }
  }

  /** An arrow at the edge of the screen, when the ball is somewhere beyond it */
  #pointTo(ball: Point, { scale, x, y }: Camera): void {
    const inset = 2.2;
    const right = x + this.#canvas.width / scale;
    const bottom = y + this.#canvas.height / scale;
    if (ball.x > x - 0.5 && ball.x < right + 0.5 && ball.y > y - 0.5 && ball.y < bottom + 0.5) return;
    const at = { x: Math.min(right - inset, Math.max(x + inset, ball.x)), y: Math.min(bottom - inset, Math.max(y + inset, ball.y)) };
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(at.x, at.y);
    ctx.rotate(Math.atan2(ball.y - at.y, ball.x - at.x));
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.22;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(1.3, 0);
    ctx.lineTo(-0.6, -1);
    ctx.lineTo(-0.1, 0);
    ctx.lineTo(-0.6, 1);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  #drawMap(map: HTMLCanvasElement, arena: ArenaState, players: PlayerView[], ball: Point | null, camera: Camera): void {
    const scale = 6;
    map.width = GRID_W * scale;
    map.height = GRID_H * scale;
    const ctx = map.getContext('2d')!;
    ctx.scale(scale, scale);
    this.#ground.drawMap(ctx);
    ctx.fillStyle = INK;
    for (const bomb of arena.bombs) ctx.fillRect(bomb.x - 0.7, bomb.y - 0.7, 1.4, 1.4);
    for (const p of players) {
      if (p.out) continue;
      const isMe = p.id === arena.selfId;
      if (p.body) {
        ctx.beginPath();
        for (const { x, y } of p.body) ctx.lineTo(x, y);
        ctx.strokeStyle = PAINTS[p.color]!;
        ctx.lineWidth = 1.3;
        ctx.stroke();
      }
      ctx.beginPath();
      if (p.bomb !== null) {
        ctx.fillStyle = DANGER;
        ctx.arc(p.x, p.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
      }
      ctx.arc(p.x, p.y, isMe ? 2 : 1.5, 0, Math.PI * 2);
      ctx.fillStyle = PAINTS[p.color]!;
      ctx.strokeStyle = isMe ? INK : '#fff';
      ctx.lineWidth = 0.8;
      ctx.fill();
      ctx.stroke();
    }
    if (ball) {
      disc(ctx, ball.x, ball.y, 1.5, INK);
      disc(ctx, ball.x, ball.y, 1.1, '#fff');
    }
    // The part of the floor on screen
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.4;
    ctx.strokeRect(camera.x, camera.y, this.#canvas.width / camera.scale, this.#canvas.height / camera.scale);
  }

  #drawShadow(p: PlayerView, now: number): void {
    const ctx = this.#ctx;
    ctx.fillStyle = `rgba(27, 33, 80, ${0.28 * this.#solidity(p, now)})`;
    ctx.beginPath();
    ctx.ellipse(p.x + 0.1, p.y + 0.42, PLAYER_RADIUS, PLAYER_RADIUS * 0.78, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  #drawPlayer(p: PlayerView, isMe: boolean, now: number): void {
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.globalAlpha = this.#solidity(p, now);
    if (this.#game === 'floor' && p.dashing) {
      // A dash is a jump here, so lift them off the floor, away from their shadow
      ctx.translate(0, -0.6);
    }
    if (p.bomb !== null) {
      // A glow around whoever has it, so everyone can see who to run from
      ctx.fillStyle = 'rgba(224, 36, 15, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 0.9, 0, Math.PI * 2);
      ctx.fill();
    }

    if (isMe) {
      // A ring that empties when you dash and fills as the next one charges
      ctx.lineWidth = 0.24;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 0.16;
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 0.34, -Math.PI / 2, -Math.PI / 2 + p.charged * Math.PI * 2);
      ctx.stroke();
    }

    const facing = Math.atan2(p.fy, p.fx);
    ctx.rotate(facing);
    if (p.dashing) ctx.scale(1.25, 0.82);
    const sinceKnock = now - (this.#knocked.get(p.id) ?? -Infinity);
    if (sinceKnock < WOBBLE_MS) {
      const wobble = 0.28 * (1 - sinceKnock / WOBBLE_MS) * Math.cos(sinceKnock / 45);
      ctx.scale(1 - wobble, 1 + wobble);
    }
    if (p.body) drawTongue(ctx, this.#stillness.matches ? 0 : now);
    // The light stays above them, whichever way they face
    ctx.rotate(-facing);
    drawTexture(ctx, this.#bodies[p.color]!);
    ctx.rotate(facing);

    drawEyes(ctx);
    ctx.restore();
    if (p.bomb !== null) this.#drawFuse(p.x + 0.85, p.y - 0.75, p.bomb, now);
  }

  /** The bomb being carried. It pulses faster, then turns red, as time runs out. */
  #drawFuse(x: number, y: number, stage: 0 | 1 | 2, now: number): void {
    const ctx = this.#ctx;
    const beat = Math.sin(now / [200, 90, 45][stage]!);
    ctx.save();
    ctx.translate(x, y);
    if (!this.#stillness.matches) ctx.scale(1 + beat * 0.1, 1 + beat * 0.1);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.14;
    ctx.beginPath();
    ctx.moveTo(0.3, -0.35);
    ctx.quadraticCurveTo(0.45, -0.85, 0.8, -0.75);
    ctx.stroke();
    ctx.fillStyle = '#ffb60a';
    ctx.beginPath();
    ctx.arc(0.82, -0.75, 0.2 + 0.07 * beat, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = stage === 2 ? DANGER : INK;
    ctx.strokeStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawName(name: string, p: PlayerView, scale: number): void {
    const ctx = this.#ctx;
    const size = this.#map ? (14 * sharpness()) / scale : Math.max(1, (12 * sharpness()) / scale);
    const above = p.y - PLAYER_RADIUS - 0.6;
    const y = above - size < 0 ? p.y + PLAYER_RADIUS + 0.5 + size : above;
    ctx.font = `600 ${size}px ${FONT}`;
    ctx.textAlign = 'center';
    const half = ctx.measureText(name).width / 2 + 0.2;
    const x = Math.min(GRID_W - half, Math.max(half, p.x));
    ctx.lineJoin = 'round';
    ctx.lineWidth = size * 0.3;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(name, x, y);
    ctx.fillStyle = INK;
    ctx.fillText(name, x, y);
  }

  #drawBomb(bomb: Bomb, now: number): void {
    const ctx = this.#ctx;
    const pulse = this.#stillness.matches ? 0 : Math.sin(now / 180 + bomb.id) * 0.05;
    ctx.save();
    ctx.translate(bomb.x, bomb.y);
    ctx.scale(1 + pulse, 1 + pulse);
    ctx.fillStyle = INK;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.18;
    // A splat: a circle with drops around it
    ctx.beginPath();
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      ctx.moveTo(Math.cos(a) * 0.62 + 0.24, Math.sin(a) * 0.62);
      ctx.arc(Math.cos(a) * 0.62, Math.sin(a) * 0.62, 0.24, 0, Math.PI * 2);
    }
    ctx.stroke();
    ctx.moveTo(0.6, 0);
    ctx.arc(0, 0, 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(-0.18, -0.18, 0.14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  /** A star where one player knocked another flying */
  #drawHit(hit: Burst & { start: number }, now: number): void {
    const ctx = this.#ctx;
    const t = (now - hit.start) / BURST_MS;
    const size = 1.3 + 1.2 * (1 - (1 - t) ** 3);
    ctx.save();
    ctx.translate(hit.x, hit.y);
    ctx.globalAlpha = 1 - t;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const reach = i % 2 === 0 ? size : size * 0.5;
      ctx.lineTo(Math.cos((i / 16) * Math.PI * 2) * reach, Math.sin((i / 16) * Math.PI * 2) * reach);
    }
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = PAINTS[hit.color]!;
    ctx.lineWidth = 0.25;
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  /** Someone dropping off the floor: tumbling, smaller and smaller, and then a splash */
  #drawFall(fall: Burst & { start: number }, now: number): void {
    const ctx = this.#ctx;
    const since = now - fall.start;
    const t = Math.min(1, since / (SPLASH_AFTER_MS + 120));
    ctx.save();
    if (t < 1) {
      ctx.save();
      ctx.translate(fall.x, fall.y + 0.5 * t * t);
      ctx.scale(1 - 0.75 * t * t, 1 - 0.75 * t * t);
      ctx.rotate(t * t * 4);
      ctx.globalAlpha = 1 - t ** 4;
      drawTexture(ctx, this.#bodies[fall.color]!);
      drawEyes(ctx);
      ctx.restore();
    }
    // Rings spreading over the water, or a flare from the lava
    const spread = (since - SPLASH_AFTER_MS) / (FALL_MS - SPLASH_AFTER_MS);
    if (spread > 0) {
      const wide = 1 - (1 - spread) ** 2;
      ctx.globalAlpha = (1 - spread) * 0.85;
      ctx.lineWidth = 0.24 * (1 - spread) + 0.04;
      ctx.strokeStyle = this.#game === 'sumo' ? '#fff' : '#ffb545';
      for (const reach of [1.3, 2.6]) {
        disc(ctx, fall.x, fall.y + 0.5, 0.3 + reach * wide);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  #drawBurst(burst: Burst & { start: number }, now: number): void {
    if (this.#falls) return this.#drawFall(burst, now);
    const ctx = this.#ctx;
    const t = (now - burst.start) / BURST_MS;
    const reach = BOMB_RADIUS * (0.6 + 0.9 * (1 - (1 - t) ** 3));
    ctx.fillStyle = PAINTS[burst.color]!;
    if (this.#game === 'potato') {
      // A flash, and a ring of smoke rolling outwards
      disc(ctx, burst.x, burst.y, 3.4 * Math.min(1, t * 3), `rgba(255, 190, 70, ${0.75 * (1 - t)})`);
      ctx.strokeStyle = `rgba(60, 45, 55, ${0.45 * (1 - t)})`;
      ctx.lineWidth = 1.1 * (1 - t);
      disc(ctx, burst.x, burst.y, reach * 1.2);
      ctx.stroke();
      ctx.fillStyle = PAINTS[burst.color]!;
    }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + burst.x;
      ctx.beginPath();
      ctx.arc(burst.x + Math.cos(a) * reach, burst.y + Math.sin(a) * reach, 0.4 * (1 - t), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/** Eyes, looking where the player is going */
function drawEyes(ctx: CanvasRenderingContext2D): void {
  for (const side of [-0.28, 0.28]) {
    disc(ctx, 0.26, side, 0.22, '#fff');
    disc(ctx, 0.34, side, 0.12, INK);
  }
}

/** A player without their eyes: a shaded ball with a white rim */
function drawBody(paint: string): Texture {
  return makeTexture({ x: -1, y: -1, w: 2, h: 2 }, 96, (ctx) => {
    const r = PLAYER_RADIUS;
    disc(ctx, 0, 0, r, '#fff');
    disc(ctx, 0, 0, r - 0.19, paint);
    const shade = ctx.createRadialGradient(-0.2, -0.28, 0.1, 0, 0, r);
    shade.addColorStop(0, 'rgba(255, 255, 255, 0.34)');
    shade.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
    shade.addColorStop(1, 'rgba(27, 33, 80, 0.42)');
    disc(ctx, 0, 0, r - 0.19, shade);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.beginPath();
    ctx.ellipse(-0.24, -0.4, 0.16, 0.08, -0.5, 0, Math.PI * 2);
    ctx.fill();
  });
}
