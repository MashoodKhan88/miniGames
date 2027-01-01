import { GRID_H, GRID_W, INPUT_ALLOWANCE, MAX_PLAYERS, PLAYER_RADIUS, seconds } from '../../shared/constants.ts';
import { createMover } from '../../shared/movement.ts';
import type { Burst, GameSnapshot, GameTick, Input, Point } from '../../shared/protocol.ts';
import { Trail } from '../../shared/trail.ts';
import { Floor } from './floor.ts';
import { Knockout } from './knockout.ts';
import { Runners, type Runner } from './runners.ts';
import type { MiniGame } from './types.ts';

/** Compared with players in other games */
const SPEED = 0.8;
/** How far a snake can turn in a tick, in radians. It makes the tightest circle 3 or 4 tiles wide. */
const TURN = 0.15;

// Lengths in tiles
const START_LENGTH = 5;
const DOT_LENGTH = 0.6;
const MAX_LENGTH = 45;

/** How many dots there are to eat: this many, plus more for each player */
const DOTS = 24;
const DOTS_PER_PLAYER = 4;
/** Dots keep this many tiles from the hedge, so that nobody has to risk it for one */
const DOT_MARGIN = 3;
/** How near your middle has to be to a dot to eat it */
const REACH = 1.4;
/** A snake that goes out leaves a dot this often along its body, so about half of what it ate */
const DROP_EVERY = 1.2;

/** How near your middle has to be to someone's body to crash. Less than it looks, to forgive a graze. */
const CRASH = 1.05;
/** The part of a body that counts as the head, where a crash is head-on */
const NECK = 1.5;
/** How many ticks you can slide along the hedge before it counts as a crash */
const HEDGE_GRACE = 6;
/** After the round is decided, a moment to see who is left */
const PAUSE = seconds(1.5);

/** Eat dots to grow, and don't run into anyone. The last one in wins, or the longest when time is up. */
export class SnakeArena implements MiniGame {
  readonly timed = true;

  #random: () => number;
  #runners = new Runners();
  #knockout = new Knockout();
  /** The dots */
  #floor = new Floor();
  #tick = 0;
  #frozen = false;
  #practice = true;
  #pause = PAUSE;

  /** Only for players who are in */
  #snakes = new Map<string, { trail: Trail; length: number; atHedge: number }>();
  /** Snakes whose browsers need telling that they have started again */
  #fresh = new Set<string>();
  #bursts: Burst[] = [];
  #sentScores = '';
  #sentLengths = '';

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  /** One for each player who is out, and for each who is in but shorter, and one more */
  get maxScore(): number {
    return Math.max(this.#knockout.maxScore, ...Object.values(this.scores()));
  }

  get finished(): boolean {
    return this.#knockout.decided(this.#playing()) && this.#pause <= 0;
  }

  addPlayer(id: string, color: number): void {
    this.#runners.add(id, color);
    this.#knockout.join(id);
    if (this.#knockout.isIn(id)) this.#putBack(id);
  }

  removePlayer(id: string): void {
    this.#runners.remove(id);
    this.#knockout.leave(id);
    this.#snakes.delete(id);
    this.#fresh.delete(id);
  }

  reset(practice: boolean): void {
    this.#practice = practice;
    this.#knockout.reset(practice);
    this.#pause = PAUSE;
    this.#floor.clear();
    this.#bursts = [];
    this.#snakes.clear();
    this.#runners.respawn();
    for (const { id, mover } of this.#runners.all()) {
      // Everyone goes the same way round, so that nobody starts face to face
      const x = (mover.x - GRID_W / 2) / GRID_W;
      const y = (mover.y - GRID_H / 2) / GRID_H;
      const length = Math.hypot(y * GRID_W, x * GRID_H) || 1;
      this.#hatch(id, mover, { x: (-y * GRID_W) / length, y: (x * GRID_H) / length });
    }
    // Everyone is about to be sent a snapshot, which has the bodies in it
    this.#fresh.clear();
    for (let i = 0; i < this.#dotsWanted; i++) this.#addDot();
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
    const crashed = new Set<string>();
    // Checked after every step, not every tick, so that someone catching up
    // after a lag spike can't jump over a body
    this.#runners.advance(this.#frozen, (runner) => {
      if (this.#frozen || !this.#snakes.has(runner.id)) return;
      this.#slither(runner);
      if (this.#hitsBody(runner)) crashed.add(runner.id);
    });
    if (this.#frozen) return;
    this.#knockout.start();
    if (decided) {
      this.#pause--;
      return;
    }
    for (const id of playing) if (this.#hitsHedge(id) || this.#losesHeadOn(id)) crashed.add(id);
    // In practice, leave alone anyone whose player has gone away, or they would crash for ever
    const gone = (id: string) => this.#practice && this.#runners.get(id)!.silent > INPUT_ALLOWANCE;
    this.#takeOut([...crashed].filter((id) => !gone(id)), playing);
    if (this.#floor.painted < this.#dotsWanted) this.#addDot();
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
      lengths: this.#lengths(),
      bodies: this.#bodies(this.#snakes.keys()),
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
    if (this.#fresh.size > 0) change.bodies = this.#bodies(this.#fresh);
    this.#fresh.clear();

    const scores = this.scores();
    const scoresText = JSON.stringify(scores);
    if (scoresText !== this.#sentScores) change.scores = scores;
    this.#sentScores = scoresText;

    const lengths = this.#lengths();
    const lengthsText = JSON.stringify(lengths);
    if (lengthsText !== this.#sentLengths) change.lengths = lengths;
    this.#sentLengths = lengthsText;
    return change;
  }

  /** Whoever is in counts as ahead of whoever is out, and then the longest comes first. */
  scores(): Record<string, number> {
    const lengths = this.#playing().map((id) => this.#snakes.get(id)!.length);
    return Object.fromEntries(this.#runners.all().map(({ id }) => {
      const snake = this.#snakes.get(id);
      const shorter = snake ? lengths.filter((length) => length < snake.length).length : 0;
      return [id, this.#knockout.score(id) + shorter];
    }));
  }

  #playing(): string[] {
    return this.#runners.all().map((r) => r.id).filter((id) => this.#knockout.isIn(id));
  }

  #lengths(): Record<string, number> {
    return Object.fromEntries([...this.#snakes].map(([id, { length }]) => [id, length]));
  }

  #bodies(ids: Iterable<string>): Record<string, number[]> {
    return Object.fromEntries([...ids].map((id) => {
      const { trail, length } = this.#snakes.get(id)!;
      return [id, trail.flat(length)];
    }));
  }

  // --- Moving and eating ---------------------------------------------------------

  /** Lets the body follow the head by one step, and eats whatever is in reach. */
  #slither({ id, mover: { x, y } }: Runner): void {
    const snake = this.#snakes.get(id)!;
    snake.trail.add(x, y);
    snake.trail.trim(snake.length);
    for (let ty = Math.floor(y - REACH); ty <= y + REACH; ty++) {
      for (let tx = Math.floor(x - REACH); tx <= x + REACH; tx++) {
        if (tx < 0 || tx >= GRID_W || Math.hypot(tx + 0.5 - x, ty + 0.5 - y) > REACH || !this.#floor.at(tx, ty)) continue;
        this.#floor.fill(tx, ty, 1, 0);
        snake.length = Math.min(MAX_LENGTH, Math.round((snake.length + DOT_LENGTH) * 10) / 10);
      }
    }
  }

  get #dotsWanted(): number {
    return DOTS + DOTS_PER_PLAYER * this.#runners.all().length;
  }

  #addDot(): void {
    const x = DOT_MARGIN + Math.floor(this.#random() * (GRID_W - DOT_MARGIN * 2));
    const y = DOT_MARGIN + Math.floor(this.#random() * (GRID_H - DOT_MARGIN * 2));
    this.#floor.fill(x, y, 1, 1 + Math.floor(this.#random() * MAX_PLAYERS));
  }

  // --- Crashing --------------------------------------------------------------------

  #hitsHedge(id: string): boolean {
    const { x, y } = this.#runners.get(id)!.mover;
    const snake = this.#snakes.get(id)!;
    const touching = x <= PLAYER_RADIUS || x >= GRID_W - PLAYER_RADIUS || y <= PLAYER_RADIUS || y >= GRID_H - PLAYER_RADIUS;
    snake.atHedge = touching ? snake.atHedge + 1 : 0;
    return snake.atHedge > HEDGE_GRACE;
  }

  /** Whether this snake's head is on someone else's body, behind their neck */
  #hitsBody({ id, mover }: Runner): boolean {
    for (const [other, { trail, length }] of this.#snakes) {
      if (other === id) continue;
      const head = this.#runners.get(other)!.mover;
      if (trail.some(length, (p) => apart(p, mover) < CRASH && apart(p, head) > NECK)) return true;
    }
    return false;
  }

  /** When two heads meet, whoever ran into the other is out. If both did, it is the shorter one. */
  #losesHeadOn(id: string): boolean {
    const me = this.#runners.get(id)!.mover;
    for (const [other, { length }] of this.#snakes) {
      if (other === id) continue;
      const them = this.#runners.get(other)!.mover;
      if (apart(me, them) >= CRASH) continue;
      const iHit = me.fx * (them.x - me.x) + me.fy * (them.y - me.y) > 0;
      const theyHit = them.fx * (me.x - them.x) + them.fy * (me.y - them.y) > 0;
      if (iHit && (!theyHit || this.#snakes.get(id)!.length <= length)) return true;
    }
    return false;
  }

  #takeOut(ids: string[], playing: string[]): void {
    if (ids.length === 0) return;
    for (const id of ids) {
      const { mover, color } = this.#runners.get(id)!;
      this.#bursts.push({ x: mover.x, y: mover.y, color });
      this.#dropDots(id, color);
      this.#snakes.delete(id);
      if (this.#practice) this.#putBack(id);
      // From here on they are an ordinary ghost, which can stop and turn as it likes
      else this.#runners.get(id)!.mover = { ...createMover(mover.x, mover.y), fx: mover.fx, fy: mover.fy };
    }
    this.#knockout.knockOut(ids, playing);
  }

  #dropDots(id: string, color: number): void {
    const { trail, length } = this.#snakes.get(id)!;
    let last: Point | null = null;
    for (const point of trail.body(length)) {
      if (last && apart(last, point) < DROP_EVERY) continue;
      last = point;
      const inside = (n: number, size: number) => Math.min(size - 2, Math.max(1, Math.floor(n)));
      this.#floor.fill(inside(point.x, GRID_W), inside(point.y, GRID_H), 1, color + 1);
    }
  }

  // --- Starting ----------------------------------------------------------------------

  /** Puts a new snake down with its body laid out straight behind it. */
  #hatch(id: string, { x, y }: Point, facing: Point): void {
    this.#runners.get(id)!.mover = { ...createMover(x, y), fx: facing.x, fy: facing.y, speed: SPEED, turn: TURN };
    const trail = new Trail();
    for (let back = START_LENGTH; back >= 0; back -= 0.25) trail.add(x - facing.x * back, y - facing.y * back);
    this.#snakes.set(id, { trail, length: START_LENGTH, atHedge: 0 });
    this.#fresh.add(id);
  }

  /** Puts someone down wherever there is the most room, out of a few places. */
  #putBack(id: string): void {
    const others = [...this.#snakes].filter(([other]) => other !== id).flatMap(([, { trail, length }]) => trail.body(length));
    const room = (place: Point) => Math.min(Infinity, ...others.map((p) => apart(p, place)));
    const places = Array.from({ length: 12 }, () => ({
      x: GRID_W * (0.25 + this.#random() * 0.5), y: GRID_H * (0.25 + this.#random() * 0.5),
    }));
    const place = places.reduce((best, other) => (room(other) > room(best) ? other : best));
    this.#hatch(id, place, { x: place.x < GRID_W / 2 ? 1 : -1, y: 0 });
  }
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
