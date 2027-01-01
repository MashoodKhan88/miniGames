import {
  CRACKED, DASH_TICKS, GONE, GRID_H, GRID_W, INPUT_ALLOWANCE, seconds, SHAKING, SLAB, SOLID,
} from '../../shared/constants.ts';
import { createMover } from '../../shared/movement.ts';
import type { Burst, GameSnapshot, GameTick, Input } from '../../shared/protocol.ts';
import { Floor } from './floor.ts';
import { Knockout } from './knockout.ts';
import { Runners, type Runner } from './runners.ts';
import type { MiniGame } from './types.ts';

/** How long you can stay on a cracked slab before it starts to shake */
const HOLDS = seconds(0.7);
/** How long a slab shakes before it falls */
const SHAKES = seconds(0.6);
/** How long you can be over a gap before you drop. Forgives clipping a corner, and a little lag. */
const GRACE = 3;
/**
 * The longest a dash can keep you in the air. A dash only moves on with your
 * controls, so without this, switching tabs in mid-air would leave you hovering.
 */
const MAX_AIR = DASH_TICKS + INPUT_ALLOWANCE;
/** In practice, how long until a missing slab grows back */
const GROWS_BACK = seconds(3);
/** After the round is decided, a moment to see who is left */
const PAUSE = seconds(1.5);

const ACROSS = GRID_W / SLAB;
const SLABS = ACROSS * (GRID_H / SLAB);

/**
 * The first step on a slab cracks it. Stepping on it again, or staying on it,
 * makes it fall. Fall with it and you are out. Last one standing wins.
 */
export class FallingFloor implements MiniGame {
  readonly timed = false;

  #random: () => number;
  #runners = new Runners();
  #knockout = new Knockout();
  #floor = new Floor();
  #tick = 0;
  #frozen = false;
  #practice = true;
  #pause = PAUSE;

  #slabs: number[] = new Array(SLABS).fill(SOLID);
  /** Ticks until a shaking slab falls or, in practice, a missing one grows back */
  #left: number[] = new Array(SLABS).fill(0);
  /** Which slab each player is on, and for how many ticks they have been there */
  #standing = new Map<string, { slab: number; ticks: number }>();
  /** How many ticks each player has been over a gap */
  #overGap = new Map<string, number>();
  /** How many ticks each player has been in the air */
  #inAir = new Map<string, number>();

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
  }

  removePlayer(id: string): void {
    this.#runners.remove(id);
    this.#knockout.leave(id);
    this.#standing.delete(id);
    this.#overGap.delete(id);
    this.#inAir.delete(id);
  }

  reset(practice: boolean): void {
    this.#practice = practice;
    this.#knockout.reset(practice);
    this.#pause = PAUSE;
    this.#standing.clear();
    this.#overGap.clear();
    this.#inAir.clear();
    this.#bursts = [];
    for (let slab = 0; slab < SLABS; slab++) this.#set(slab, SOLID);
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
    const decided = this.#knockout.decided(this.#playing());
    this.#runners.advance(this.#frozen, (runner) => { if (!decided) this.#step(runner); });
    if (this.#frozen) return;
    this.#knockout.start();
    // The floor holds once it's settled, so the winner can't fall too
    if (decided) {
      this.#pause--;
      return;
    }
    this.#ageSlabs();
    this.#dropPlayers();
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      floor: this.#floor.tiles(),
      bombs: [],
      scores: this.scores(),
      out: this.#knockout.ids(),
    };
  }

  changes(): GameTick {
    const change: GameTick = {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      tiles: this.#floor.takeChanges(),
      out: this.#knockout.ids(),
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

  /** In mid-dash you are in the air, and touch nothing. */
  #flying({ id, mover }: Runner): boolean {
    return mover.dashTicks > 0 && (this.#inAir.get(id) ?? 0) < MAX_AIR;
  }

  /** Wears down the slab someone has just stepped onto. */
  #step(runner: Runner): void {
    const { id, mover } = runner;
    if (!this.#knockout.isIn(id)) return;
    if (this.#flying(runner)) {
      this.#standing.delete(id);
      return;
    }
    const slab = slabAt(mover.x, mover.y);
    if (this.#standing.get(id)?.slab === slab) return;
    this.#standing.set(id, { slab, ticks: 0 });
    if (this.#slabs[slab] === SOLID) this.#set(slab, CRACKED);
    else if (this.#slabs[slab] === CRACKED) this.#set(slab, SHAKING, SHAKES);
  }

  #ageSlabs(): void {
    for (const [id, place] of this.#standing) {
      if (!this.#knockout.isIn(id) || ++place.ticks < HOLDS) continue;
      // In practice, a slab may also have grown back under someone
      if (this.#slabs[place.slab] === CRACKED || this.#slabs[place.slab] === SOLID) this.#set(place.slab, SHAKING, SHAKES);
    }
    for (let slab = 0; slab < SLABS; slab++) {
      const state = this.#slabs[slab]!;
      if (state === SOLID || state === CRACKED || --this.#left[slab]! > 0) continue;
      if (state === SHAKING) this.#set(slab, GONE, GROWS_BACK);
      else if (this.#practice) this.#set(slab, SOLID);
    }
  }

  #dropPlayers(): void {
    const playing = this.#playing();
    const fallen: string[] = [];
    for (const id of playing) {
      const runner = this.#runners.get(id)!;
      const { mover, color } = runner;
      this.#inAir.set(id, mover.dashTicks > 0 ? (this.#inAir.get(id) ?? 0) + 1 : 0);
      const overGap = !this.#flying(runner) && this.#slabs[slabAt(mover.x, mover.y)] === GONE;
      const ticks = overGap ? (this.#overGap.get(id) ?? 0) + 1 : 0;
      this.#overGap.set(id, ticks);
      if (ticks <= GRACE) continue;
      fallen.push(id);
      this.#bursts.push({ x: mover.x, y: mover.y, color });
    }
    if (fallen.length === 0) return;
    if (this.#practice) for (const id of fallen) this.#putBack(id);
    else this.#knockout.knockOut(fallen, playing);
  }

  /** In practice, puts someone who fell on a slab that is still whole. */
  #putBack(id: string): void {
    const solid = this.#slabs.flatMap((state, slab) => (state === SOLID ? [slab] : []));
    const slab = solid[Math.floor(this.#random() * solid.length)];
    if (slab === undefined) return;
    const x = ((slab % ACROSS) + 0.5) * SLAB;
    const y = (Math.floor(slab / ACROSS) + 0.5) * SLAB;
    this.#runners.get(id)!.mover = createMover(x, y);
    this.#standing.delete(id);
    this.#overGap.delete(id);
  }

  #set(slab: number, state: number, ticks = 0): void {
    this.#slabs[slab] = state;
    this.#left[slab] = ticks;
    this.#floor.fill((slab % ACROSS) * SLAB, Math.floor(slab / ACROSS) * SLAB, SLAB, state);
  }
}

const slabAt = (x: number, y: number): number => Math.floor(y / SLAB) * ACROSS + Math.floor(x / SLAB);
