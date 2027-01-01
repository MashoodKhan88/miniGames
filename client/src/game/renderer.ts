import {
  BOMB_RADIUS, DASH_COOLDOWN_TICKS, GRID_H, GRID_W, PLAYER_RADIUS,
} from '../../../shared/constants.ts';
import type { Bomb, Burst } from '../../../shared/protocol.ts';
import { INK, PAINTS } from '../paints.ts';
import type { ArenaState, PlayerView } from './arenaState.ts';
import { FloorPainter } from './floorPainter.ts';

const BURST_MS = 450;
const FONT = '"Rubik Variable", system-ui, sans-serif';

/** Draws the arena. All positions are in tiles; the canvas is scaled to suit. */
export class Renderer {
  #canvas: HTMLCanvasElement;
  #ctx: CanvasRenderingContext2D;
  #floor = new FloorPainter(GRID_W, GRID_H);
  #bursts: (Burst & { start: number })[] = [];
  #stillness = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(canvas: HTMLCanvasElement) {
    this.#canvas = canvas;
    this.#ctx = canvas.getContext('2d')!;
  }

  draw(arena: ArenaState, names: Map<string, string>, now: number, alpha: number): void {
    const ctx = this.#ctx;
    const scale = this.#canvas.width / GRID_W;
    this.#floor.update(arena.floor, arena.takeDirtyTiles());

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.#floor.canvas, 0, 0, this.#canvas.width, this.#canvas.height);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    for (const bomb of arena.bombs) this.#drawBomb(bomb, now);

    for (const burst of arena.takeBursts()) this.#bursts.push({ ...burst, start: now });
    this.#bursts = this.#bursts.filter((b) => now - b.start < BURST_MS);
    if (!this.#stillness.matches) for (const burst of this.#bursts) this.#drawBurst(burst, now);

    // Your own player comes last in the list, so it is drawn on top
    const players = arena.view(now, alpha);
    for (const player of players) this.#drawPlayer(player, player.id === arena.selfId);
    for (const player of players) this.#drawName(names.get(player.id) ?? '', player, scale);
  }

  #drawPlayer(p: PlayerView, isMe: boolean): void {
    const ctx = this.#ctx;
    ctx.save();
    ctx.translate(p.x, p.y);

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
  }

  #drawName(name: string, p: PlayerView, scale: number): void {
    const ctx = this.#ctx;
    const size = Math.max(1, (12 * devicePixelRatio) / scale);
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

  #drawBurst(burst: Burst & { start: number }, now: number): void {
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
