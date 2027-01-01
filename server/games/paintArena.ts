import {
  BOMB_INTERVAL_TICKS, BOMB_RADIUS, GRID_H, GRID_W, INPUT_ALLOWANCE,
  MAX_BOMBS, MAX_PLAYERS, PAINT_RADIUS, PLAYER_RADIUS,
} from '../../shared/constants.ts';
import { createMover, stepMover } from '../../shared/movement.ts';
import type {
  Bomb, Burst, GameSnapshot, GameTick, Input, Mover, PlayerFrame,
} from '../../shared/protocol.ts';
import type { MiniGame } from './types.ts';

type Player = {
  id: string;
  color: number;
  mover: Mover;
  queue: Input[];
  lastSeq: number;
  /** How many inputs this player may use right now; see takeInputs */
  budget: number;
};

const SCORE_EVERY_TICKS = 6;
/** Inputs left waiting after a catch-up. More than this would be lasting lag. */
const MAX_WAITING = 2;

export class PaintArena implements MiniGame {
  readonly maxScore = GRID_W * GRID_H;

  #random: () => number;
  #players = new Map<string, Player>();
  #floor: number[] = new Array(GRID_W * GRID_H).fill(0);
  #tileCounts: number[] = new Array(MAX_PLAYERS + 1).fill(0);
  #bombs: Bomb[] = [];
  #nextBombId = 1;
  #bombTimer = 0;
  #tick = 0;
  #frozen = false;

  // Waiting to be reported by changes()
  #changedTiles = new Set<number>();
  #bombsChanged = false;
  #bursts: Burst[] = [];
  #scoresChanged = false;

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  addPlayer(id: string, color: number): void {
    const { x, y } = spawnPoint(color, MAX_PLAYERS);
    this.#players.set(id, { id, color, mover: createMover(x, y), queue: [], lastSeq: 0, budget: 0 });
    this.#scoresChanged = true;
  }

  removePlayer(id: string): void {
    const player = this.#players.get(id);
    if (!player) return;
    this.#players.delete(id);
    this.#floor.forEach((owner, tile) => {
      if (owner === player.color + 1) this.#setTile(tile, 0);
    });
    this.#scoresChanged = true;
  }

  reset(): void {
    this.#floor.forEach((_, tile) => this.#setTile(tile, 0));
    this.#bombs = [];
    this.#bombsChanged = true;
    this.#bombTimer = 0;
    this.#bursts = [];
    [...this.#players.values()].forEach((player, i, all) => {
      const { x, y } = spawnPoint(i, all.length);
      player.mover = createMover(x, y);
    });
  }

  setFrozen(frozen: boolean): void {
    this.#frozen = frozen;
  }

  input(id: string, inputs: Input[]): void {
    const player = this.#players.get(id);
    if (!player) return;
    for (const input of inputs) {
      const newest = player.queue.at(-1)?.seq ?? player.lastSeq;
      if (input.seq > newest) player.queue.push(input);
    }
  }

  tick(): void {
    this.#tick++;
    if (!this.#frozen) this.#dropBombs();

    // Start from a different player each tick, so that when two people cross
    // the same tile at once it isn't always the same one who keeps it.
    const players = [...this.#players.values()];
    for (let i = 0; i < players.length; i++) {
      const player = players[(i + this.#tick) % players.length]!;
      for (const input of this.#takeInputs(player)) {
        player.lastSeq = input.seq;
        if (this.#frozen) continue;
        stepMover(player.mover, input);
        this.#touchFloor(player);
      }
      if (!this.#frozen) this.#touchFloor(player);
    }
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#frames(),
      floor: [...this.#floor],
      bombs: [...this.#bombs],
      scores: this.scores(),
    };
  }

  changes(): GameTick {
    const change: GameTick = {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#frames(),
      tiles: [...this.#changedTiles].flatMap((tile) => [tile, this.#floor[tile]!]),
    };
    this.#changedTiles.clear();

    if (this.#bombsChanged) change.bombs = [...this.#bombs];
    this.#bombsChanged = false;

    if (this.#bursts.length > 0) change.bursts = this.#bursts;
    this.#bursts = [];

    if (this.#scoresChanged && this.#tick % SCORE_EVERY_TICKS === 0) {
      change.scores = this.scores();
      this.#scoresChanged = false;
    }
    return change;
  }

  scores(): Record<string, number> {
    return Object.fromEntries(
      [...this.#players.values()].map((p) => [p.id, this.#tileCounts[p.color + 1]!]),
    );
  }

  /**
   * Decides which waiting inputs to apply this tick.
   *
   * Everyone earns one input per tick, and can save up a few. On a steady
   * connection that means one in, one out. If someone's messages arrive late
   * and bunched together, their savings let them catch up at once. Someone
   * sending extra inputs to move faster has no savings to spend.
   */
  #takeInputs(player: Player): Input[] {
    if (this.#frozen) return player.queue.splice(0);
    player.budget = Math.min(player.budget + 1, INPUT_ALLOWANCE);
    const taken = player.queue.splice(0, player.budget);
    player.budget -= taken.length;
    if (player.queue.length > MAX_WAITING) player.queue.splice(0, player.queue.length - MAX_WAITING);
    return taken;
  }

  #touchFloor(player: Player): void {
    const { x, y } = player.mover;
    this.#paint(x, y, PAINT_RADIUS, player.color);

    const hit = this.#bombs.filter((b) => Math.hypot(b.x - x, b.y - y) < PLAYER_RADIUS + 0.5);
    for (const bomb of hit) {
      this.#paint(bomb.x, bomb.y, BOMB_RADIUS, player.color);
      this.#bursts.push({ x: bomb.x, y: bomb.y, color: player.color });
    }
    if (hit.length > 0) {
      this.#bombs = this.#bombs.filter((b) => !hit.includes(b));
      this.#bombsChanged = true;
    }
  }

  /** Paints every tile whose centre is within `radius` of a point. */
  #paint(cx: number, cy: number, radius: number, color: number): void {
    for (let ty = Math.max(0, Math.floor(cy - radius)); ty <= Math.min(GRID_H - 1, cy + radius); ty++) {
      for (let tx = Math.max(0, Math.floor(cx - radius)); tx <= Math.min(GRID_W - 1, cx + radius); tx++) {
        if (Math.hypot(tx + 0.5 - cx, ty + 0.5 - cy) <= radius) this.#setTile(ty * GRID_W + tx, color + 1);
      }
    }
  }

  #setTile(tile: number, owner: number): void {
    const previous = this.#floor[tile]!;
    if (previous === owner) return;
    this.#floor[tile] = owner;
    this.#tileCounts[previous]!--;
    this.#tileCounts[owner]!++;
    this.#changedTiles.add(tile);
    this.#scoresChanged = true;
  }

  #dropBombs(): void {
    if (++this.#bombTimer < BOMB_INTERVAL_TICKS) return;
    this.#bombTimer = 0;
    if (this.#bombs.length >= MAX_BOMBS) return;
    this.#bombs.push({
      id: this.#nextBombId++,
      x: Math.floor(this.#random() * GRID_W) + 0.5,
      y: Math.floor(this.#random() * GRID_H) + 0.5,
    });
    this.#bombsChanged = true;
  }

  #frames(): PlayerFrame[] {
    return [...this.#players.values()].map((p) => ({
      ...p.mover, id: p.id, color: p.color, lastSeq: p.lastSeq,
    }));
  }
}

/** Evenly spaced points on an oval around the middle of the floor. */
function spawnPoint(index: number, count: number): { x: number; y: number } {
  const angle = (index / count) * Math.PI * 2;
  return {
    x: GRID_W / 2 + Math.cos(angle) * GRID_W * 0.35,
    y: GRID_H / 2 + Math.sin(angle) * GRID_H * 0.35,
  };
}
