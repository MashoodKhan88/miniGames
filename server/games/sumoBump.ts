import {
  GRID_H, GRID_W, MIN_PLAYERS, PLAYER_RADIUS, seconds,
} from '../../shared/constants.ts';
import { createMover } from '../../shared/movement.ts';
import type { Burst, GameSnapshot, GameTick, Input } from '../../shared/protocol.ts';
import { Knockout } from './knockout.ts';
import { Runners, type Runner } from './runners.ts';
import type { MiniGame } from './types.ts';

/** The ring's radius in tiles: plus a bit more for each player */
const RING = 9.5;
const RING_PER_PLAYER = 0.35;
/** A round starts with the ring whole for a while. Then it shrinks to nothing. */
const WHOLE = seconds(5);
const SHRINKS = seconds(50);

/** How fast a dash sends someone, in tiles per second. It carries them 5 or 6 tiles. */
const HIT = 24;
/** What the attacker gets back from a hit */
const RECOIL = 4;
/** What both get from walking into each other */
const NUDGE = 7;
const TOUCHING = PLAYER_RADIUS * 2;
/** Dashes reach a little further, as lag means you aim at where people just were */
const DASH_REACH = 0.4;
/** How long before the same two can bump again, so one touch counts once */
const APART = seconds(0.3);

/** How long you can be over the edge before you fall. Forgives a little lag. */
const GRACE = 3;
/** After the round is decided, a moment to see who is left */
const PAUSE = seconds(1.5);

const MIDDLE = { x: GRID_W / 2, y: GRID_H / 2 };

/** Dash into people to knock them off a shrinking ring. Last one on it wins. */
export class SumoBump implements MiniGame {
  readonly timed = false;

  #random: () => number;
  #runners = new Runners();
  #knockout = new Knockout();
  #tick = 0;
  #frozen = false;
  #practice = true;
  #pause = PAUSE;

  /** Radius at the start of the round, and now */
  #size = RING;
  #ring = RING;
  /** Ticks of play so far */
  #played = 0;

  /** When each pair last bumped */
  #bumped = new Map<string, number>();
  /** How many ticks each player has been over the edge */
  #overEdge = new Map<string, number>();

  #bursts: Burst[] = [];
  #sentScores = '';

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  get maxScore(): number {
    return this.#knockout.maxScore;
  }

  get finished(): boolean {
    return this.#knockout.decided(this.#playing()) && this.#pause <= 0;
  }

  addPlayer(id: string, color: number): void {
    this.#runners.add(id, color);
    this.#knockout.join(id);
    if (this.#practice) this.#measure();
    this.#putBack(id);
  }

  removePlayer(id: string): void {
    this.#runners.remove(id);
    this.#knockout.leave(id);
    this.#overEdge.delete(id);
    if (this.#practice) this.#measure();
  }

  reset(practice: boolean): void {
    this.#practice = practice;
    this.#knockout.reset(practice);
    this.#pause = PAUSE;
    this.#played = 0;
    this.#bumped.clear();
    this.#overEdge.clear();
    this.#bursts = [];
    this.#measure();
    this.#runners.respawn((i, count) => onCircle((i / count) * Math.PI * 2, this.#ring * 0.6));
  }

  setFrozen(frozen: boolean): void {
    this.#frozen = frozen;
  }

  input(id: string, inputs: Input[]): void {
    this.#runners.input(id, inputs);
  }

  tick(): void {
    this.#tick++;
    const playing = this.#playing();
    const decided = this.#knockout.decided(playing);
    // Checked after every step, not every tick, so that someone catching up
    // after a lag spike can't dash straight through people
    this.#runners.advance(this.#frozen, (runner) => { if (!decided) this.#bumpInto(runner, playing); });
    if (this.#frozen) return;
    this.#knockout.start();
    if (decided) {
      this.#pause--;
      return;
    }
    if (!this.#practice) this.#shrink();
    this.#dropPlayers(playing);
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      floor: [],
      bombs: [],
      scores: this.scores(),
      out: this.#knockout.ids(),
      ring: this.#ring,
    };
  }

  changes(): GameTick {
    const change: GameTick = {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      tiles: [],
      out: this.#knockout.ids(),
      ring: this.#ring,
    };
    if (this.#bursts.length > 0) change.bursts = this.#bursts;
    this.#bursts = [];

    const scores = this.scores();
    const text = JSON.stringify(scores);
    if (text !== this.#sentScores) change.scores = scores;
    this.#sentScores = text;
    return change;
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.#runners.all().map(({ id }) => [id, this.#knockout.score(id)]));
  }

  #playing(): string[] {
    return this.#runners.all().map((r) => r.id).filter((id) => this.#knockout.isIn(id));
  }

  /** Sizes the ring for however many are here. */
  #measure(): void {
    this.#size = RING + RING_PER_PLAYER * Math.max(MIN_PLAYERS, this.#runners.all().length);
    this.#ring = this.#size;
  }

  #shrink(): void {
    const left = 1 - Math.max(0, ++this.#played - WHOLE) / SHRINKS;
    this.#ring = Math.round(this.#size * Math.max(0, left) * 100) / 100;
  }

  #bumpInto(runner: Runner, playing: string[]): void {
    if (this.#frozen || !playing.includes(runner.id)) return;
    for (const id of playing) if (id !== runner.id) this.#bump(runner, this.#runners.get(id)!);
  }

  #bump(a: Runner, b: Runner): void {
    const aDashes = a.mover.dashTicks > 0;
    const bDashes = b.mover.dashTicks > 0;
    const dx = b.mover.x - a.mover.x;
    const dy = b.mover.y - a.mover.y;
    const distance = Math.hypot(dx, dy);
    if (distance > TOUCHING + (aDashes || bDashes ? DASH_REACH : 0)) return;

    const pair = [a.id, b.id].sort().join();
    if (this.#tick - (this.#bumped.get(pair) ?? -APART) < APART) return;
    this.#bumped.set(pair, this.#tick);

    // From a towards b. In exactly the same place, any direction will do.
    const nx = distance > 0 ? dx / distance : 1;
    const ny = distance > 0 ? dy / distance : 0;
    if (!aDashes && !bDashes) {
      push(a, -nx, -ny, NUDGE);
      push(b, nx, ny, NUDGE);
      return;
    }
    if (aDashes) push(b, nx + a.mover.fx, ny + a.mover.fy, HIT);
    if (bDashes) push(a, b.mover.fx - nx, b.mover.fy - ny, HIT);
    if (!aDashes) push(b, nx, ny, RECOIL);
    if (!bDashes) push(a, -nx, -ny, RECOIL);
    a.mover.dashTicks = 0;
    b.mover.dashTicks = 0;
    this.#bursts.push({
      x: (a.mover.x + b.mover.x) / 2, y: (a.mover.y + b.mover.y) / 2, color: (aDashes ? a : b).color, hit: true,
    });
  }

  #dropPlayers(playing: string[]): void {
    const fallen: string[] = [];
    for (const id of playing) {
      const { mover: { x, y }, color } = this.#runners.get(id)!;
      const ticks = Math.hypot(x - MIDDLE.x, y - MIDDLE.y) > this.#ring ? (this.#overEdge.get(id) ?? 0) + 1 : 0;
      this.#overEdge.set(id, ticks);
      if (ticks <= GRACE) continue;
      fallen.push(id);
      this.#bursts.push({ x, y, color });
    }
    if (fallen.length === 0) return;
    if (this.#practice) for (const id of fallen) this.#putBack(id);
    else this.#knockout.knockOut(fallen, playing);
  }

  /** Puts someone down somewhere near the middle of the ring. */
  #putBack(id: string): void {
    const { x, y } = onCircle(this.#random() * Math.PI * 2, this.#random() * this.#ring * 0.6);
    this.#runners.get(id)!.mover = createMover(x, y);
    this.#overEdge.delete(id);
  }
}

/** Sends someone in a direction, on top of any push they already have. */
function push({ mover }: Runner, x: number, y: number, speed: number): void {
  const length = Math.hypot(x, y) || 1;
  mover.vx += (x / length) * speed;
  mover.vy += (y / length) * speed;
}

const onCircle = (angle: number, radius: number): { x: number; y: number } =>
  ({ x: MIDDLE.x + Math.cos(angle) * radius, y: MIDDLE.y + Math.sin(angle) * radius });
