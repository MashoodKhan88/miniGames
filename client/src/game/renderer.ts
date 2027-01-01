import {
  BOMB_RADIUS, DASH_COOLDOWN_TICKS, type GameId, GRID_H, GRID_W, PLAYER_RADIUS,
} from '../../../shared/constants.ts';
import type { Bomb, Burst } from '../../../shared/protocol.ts';
import { DANGER, INK, PAINTS } from '../paints.ts';
import type { ArenaState, PlayerView } from './arenaState.ts';
import { followCamera, wholeFloor, type Camera } from './camera.ts';
import { createGround, type Ground } from './ground.ts';

const BURST_MS = 450;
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
  #game: GameId;
  #ground: Ground;
  #frame = 0;
  #bursts: (Burst & { start: number })[] = [];
  #stillness = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(canvas: HTMLCanvasElement, map: HTMLCanvasElement | null, game: GameId) {
    this.#map = map;
    this.#game = game;
    this.#ground = createGround(game, map ? 64 : 24);
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d')!;
  }

  draw(arena: ArenaState, names: Map<string, string>, now: number, alpha: number): void {
    const ctx = this.#ctx;
    const { width, height } = this.#canvas;
    // Your own player comes last in the list, so it is drawn on top
    const players = arena.view(now, alpha);
    const me = players.find((p) => p.id === arena.selfId) ?? null;
    const camera = this.#map ? followCamera(width, height, me) : wholeFloor(width);
    const { scale } = camera;
    this.#ground.update(arena, arena.takeDirtyTiles(), now);

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = this.#ground.beyond;
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(scale, 0, 0, scale, -camera.x * scale, -camera.y * scale);
    this.#ground.draw(ctx, now, this.#stillness.matches);

    for (const bomb of arena.bombs) this.#drawBomb(bomb, now);

    for (const burst of arena.takeBursts()) this.#bursts.push({ ...burst, start: now });
    this.#bursts = this.#bursts.filter((b) => now - b.start < BURST_MS);
    if (!this.#stillness.matches) for (const burst of this.#bursts) if (!burst.hit) this.#drawBurst(burst, now);

    for (const player of players) this.#drawPlayer(player, player.id === arena.selfId, now);
    for (const burst of this.#bursts) if (burst.hit) this.#drawHit(burst, now);
    for (const player of players) this.#drawName(names.get(player.id) ?? '', player, scale);

    if (this.#map && this.#frame++ % MAP_EVERY_FRAMES === 0) this.#drawMap(this.#map, arena, players, camera);
  }

  #drawMap(map: HTMLCanvasElement, arena: ArenaState, players: PlayerView[], camera: Camera): void {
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
    // The part of the floor on screen
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.4;
    ctx.strokeRect(camera.x, camera.y, this.#canvas.width / camera.scale, this.#canvas.height / camera.scale);
  }

  #drawPlayer(p: PlayerView, isMe: boolean, now: number): void {
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(p.x, p.y);
    if (p.out) ctx.globalAlpha = 0.35;
    if (this.#game === 'floor' && p.dashing) {
      // A dash is a jump here, so lift them off the floor and leave a shadow
      ctx.fillStyle = 'rgba(27, 33, 80, 0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 0.5, PLAYER_RADIUS * 0.9, PLAYER_RADIUS * 0.6, 0, 0, Math.PI * 2);
      ctx.fill();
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
      const charged = 1 - p.cooldown / DASH_COOLDOWN_TICKS;
      ctx.lineWidth = 0.16;
      ctx.strokeStyle = 'rgba(27, 33, 80, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 0.34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = INK;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_RADIUS + 0.34, -Math.PI / 2, -Math.PI / 2 + charged * Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(Math.atan2(p.fy, p.fx));
    if (p.dashing) ctx.scale(1.25, 0.82);
    ctx.fillStyle = PAINTS[p.color]!;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.arc(0, 0, PLAYER_RADIUS - 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Eyes, looking where you are going
    for (const side of [-0.28, 0.28]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(0.26, side, 0.22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(0.34, side, 0.12, 0, Math.PI * 2);
      ctx.fill();
    }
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
    const size = this.#map ? (14 * devicePixelRatio) / scale : Math.max(1, (12 * devicePixelRatio) / scale);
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

  /** Someone dropping off the floor: smaller and fainter as they go */
  #drawFall(fall: Burst & { start: number }, now: number): void {
    const ctx = this.#ctx;
    const left = 1 - (now - fall.start) / BURST_MS;
    ctx.save();
    ctx.globalAlpha = left;
    ctx.fillStyle = PAINTS[fall.color]!;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 0.2 * left;
    ctx.beginPath();
    ctx.arc(fall.x, fall.y, PLAYER_RADIUS * 1.3 * left, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawBurst(burst: Burst & { start: number }, now: number): void {
    if (this.#game === 'floor' || this.#game === 'sumo') return this.#drawFall(burst, now);
    const ctx = this.#ctx;
    const t = (now - burst.start) / BURST_MS;
    const reach = BOMB_RADIUS * (0.6 + 0.9 * (1 - (1 - t) ** 3));
    ctx.fillStyle = PAINTS[burst.color]!;
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + burst.x;
      ctx.beginPath();
      ctx.arc(burst.x + Math.cos(a) * reach, burst.y + Math.sin(a) * reach, 0.4 * (1 - t), 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
