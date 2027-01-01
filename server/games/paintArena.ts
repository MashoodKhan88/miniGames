import {
  BOMB_INTERVAL_TICKS, BOMB_RADIUS, GRID_H, GRID_W, MAX_BOMBS, PAINT_RADIUS, PLAYER_RADIUS,
} from '../../shared/constants.ts';
import type { Bomb, Burst, GameSnapshot, GameTick, Input } from '../../shared/protocol.ts';
import { Floor } from './floor.ts';
import { Runners, type Runner } from './runners.ts';
import type { MiniGame } from './types.ts';

const SCORE_EVERY_TICKS = 6;

/** Cover more of the floor than anyone else before time runs out. */
export class PaintArena implements MiniGame {
  readonly timed = true;
  readonly finished = false;
  readonly maxScore = Floor.size;

  #random: () => number;
  #runners = new Runners();
  #floor = new Floor();
  #bombs: Bomb[] = [];
  #nextBombId = 1;
  #bombTimer = 0;
  #tick = 0;
  #frozen = false;

  // Waiting to be reported by changes()
  #bombsChanged = false;
  #bursts: Burst[] = [];
  #sentScores = '';

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  addPlayer(id: string, color: number): void {
    this.#runners.add(id, color);
  }

  removePlayer(id: string): void {
    const runner = this.#runners.remove(id);
    if (runner) this.#floor.clear(runner.color);
  }

  reset(): void {
    this.#floor.clear();
    this.#bombs = [];
    this.#bombsChanged = true;
    this.#bombTimer = 0;
    this.#bursts = [];
    this.#runners.respawn();
  }

  setFrozen(frozen: boolean): void {
    this.#frozen = frozen;
  }

  input(id: string, inputs: Input[]): void {
    this.#runners.input(id, inputs);
  }

  tick(): void {
    this.#tick++;
    if (!this.#frozen) this.#dropBombs();
    this.#runners.advance(this.#frozen, (runner) => this.#touchFloor(runner));
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      floor: this.#floor.tiles(),
      bombs: [...this.#bombs],
      scores: this.scores(),
    };
  }

  changes(): GameTick {
    const change: GameTick = {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      tiles: this.#floor.takeChanges(),
    };

    if (this.#bombsChanged) change.bombs = [...this.#bombs];
    this.#bombsChanged = false;

    if (this.#bursts.length > 0) change.bursts = this.#bursts;
    this.#bursts = [];

    if (this.#tick % SCORE_EVERY_TICKS === 0) {
      const scores = this.scores();
      const text = JSON.stringify(scores);
      if (text !== this.#sentScores) change.scores = scores;
      this.#sentScores = text;
    }
    return change;
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.#runners.all().map((r) => [r.id, this.#floor.count(r.color)]));
  }

  #touchFloor({ mover: { x, y }, color }: Runner): void {
    this.#floor.paint(x, y, PAINT_RADIUS, color);

    const hit = this.#bombs.filter((b) => Math.hypot(b.x - x, b.y - y) < PLAYER_RADIUS + 0.5);
    if (hit.length === 0) return;
    for (const bomb of hit) {
      this.#floor.paint(bomb.x, bomb.y, BOMB_RADIUS, color);
      this.#bursts.push({ x: bomb.x, y: bomb.y, color });
    }
    this.#bombs = this.#bombs.filter((b) => !hit.includes(b));
    this.#bombsChanged = true;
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
}
