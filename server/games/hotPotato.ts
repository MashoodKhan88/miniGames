import { PLAYER_RADIUS, seconds } from '../../shared/constants.ts';
import type { Burst, GameSnapshot, GameTick, Input, PotatoState } from '../../shared/protocol.ts';
import { Floor } from './floor.ts';
import { Runners } from './runners.ts';
import type { MiniGame } from './types.ts';

/** Between an explosion and the next bomb, and after the last one */
const PAUSE = seconds(1.5);
/** After a pass, how long before the bomb can be passed again. Time to get away. */
const PASS_DELAY = seconds(0.7);
/** Shortest and longest fuse. Quicker in a crowd, so big groups don't wait long. */
const FUSE = [seconds(10), seconds(15)] as const;
const CROWD_FUSE = [seconds(7), seconds(11)] as const;
const CROWD = 4;
/** Without this, anyone running away could keep doing so for ever */
const HOLDER_SPEED = 1.2;
const SPLAT_RADIUS = 4;
const TOUCHING = PLAYER_RADIUS * 2 + 0.1;

/** One bomb, passed by touch. Hold it when it goes off and you are out. Last one in wins. */
export class HotPotato implements MiniGame {
  readonly timed = false;

  #random: () => number;
  #runners = new Runners();
  #floor = new Floor();
  #tick = 0;
  #frozen = false;
  /** Nobody is out in practice, so people can play while they wait for others */
  #practice = true;
  #started = false;

  #holder: string | null = null;
  #fuse = 0;
  #passDelay = 0;
  #pause = PAUSE;

  /** Players who are out, in order, with the score they finished on */
  #out = new Map<string, number>();
  #knockedOut = 0;

  #bursts: Burst[] = [];
  #sentScores = '';

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  get maxScore(): number {
    return this.#knockedOut + 1;
  }

  get finished(): boolean {
    return this.#decided() && this.#pause <= 0;
  }

  addPlayer(id: string, color: number): void {
    this.#runners.add(id, color);
    // Too late for this round, which would otherwise never have to end
    if (this.#started && !this.#practice) this.#out.set(id, 0);
  }

  removePlayer(id: string): void {
    const runner = this.#runners.remove(id);
    if (!runner) return;
    this.#floor.clear(runner.color);
    this.#out.delete(id);
    if (this.#holder === id) this.#takeBack();
  }

  reset(practice: boolean): void {
    this.#practice = practice;
    this.#started = false;
    this.#out.clear();
    this.#knockedOut = 0;
    this.#holder = null;
    this.#pause = PAUSE;
    this.#bursts = [];
    this.#floor.clear();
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
    this.#runners.advance(this.#frozen);
    if (this.#frozen) return;
    this.#started = true;

    const playing = this.#playing();
    if (this.#holder === null) {
      if (this.#pause > 0) this.#pause--;
      if (this.#pause === 0 && playing.length > 1) this.#lightFuse(playing);
      return;
    }
    if (playing.length < 2) return this.#takeBack();

    this.#fuse--;
    this.#passDelay--;
    if (this.#fuse <= 0) this.#explode(this.#holder);
    else if (this.#passDelay <= 0) this.#pass(this.#holder, playing);
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      floor: this.#floor.tiles(),
      bombs: [],
      scores: this.scores(),
      potato: this.#state(),
    };
  }

  changes(): GameTick {
    const change: GameTick = {
      tick: this.#tick,
      frozen: this.#frozen,
      players: this.#runners.frames(),
      tiles: this.#floor.takeChanges(),
      potato: this.#state(),
    };
    if (this.#bursts.length > 0) change.bursts = this.#bursts;
    this.#bursts = [];

    const scores = this.scores();
    const text = JSON.stringify(scores);
    if (text !== this.#sentScores) change.scores = scores;
    this.#sentScores = text;
    return change;
  }

  /** How many people you have outlasted, plus one if you are still in. */
  scores(): Record<string, number> {
    return Object.fromEntries(
      this.#runners.all().map(({ id }) => [id, this.#out.get(id) ?? this.maxScore]),
    );
  }

  #playing(): string[] {
    return this.#runners.all().map((r) => r.id).filter((id) => !this.#out.has(id));
  }

  #decided(): boolean {
    return this.#started && !this.#practice && this.#holder === null && this.#playing().length < 2;
  }

  #lightFuse(playing: string[]): void {
    const [shortest, longest] = playing.length >= CROWD ? CROWD_FUSE : FUSE;
    this.#fuse = Math.round(shortest + this.#random() * (longest - shortest));
    this.#give(playing[Math.floor(this.#random() * playing.length)]!);
  }

  #give(id: string): void {
    this.#holder = id;
    this.#passDelay = PASS_DELAY;
    for (const runner of this.#runners.all()) runner.mover.speed = runner.id === id ? HOLDER_SPEED : 1;
  }

  /** Nobody has the bomb until the pause is over. */
  #takeBack(): void {
    this.#holder = null;
    this.#pause = PAUSE;
    for (const runner of this.#runners.all()) runner.mover.speed = 1;
  }

  /** Hands the bomb to whoever the holder is touching, nearest first. */
  #pass(holder: string, playing: string[]): void {
    const from = this.#runners.get(holder)!.mover;
    let nearest: string | null = null;
    let best = TOUCHING;
    for (const id of playing) {
      if (id === holder) continue;
      const { x, y } = this.#runners.get(id)!.mover;
      const distance = Math.hypot(x - from.x, y - from.y);
      if (distance <= best) [nearest, best] = [id, distance];
    }
    if (nearest) this.#give(nearest);
  }

  #explode(holder: string): void {
    const { mover: { x, y }, color } = this.#runners.get(holder)!;
    this.#floor.paint(x, y, SPLAT_RADIUS, color);
    this.#bursts.push({ x, y, color });
    if (!this.#practice) this.#out.set(holder, this.#knockedOut++);
    this.#takeBack();
  }

  /** What players may know. The fuse itself stays here, or it could be read from the network. */
  #state(): PotatoState {
    const stage = this.#fuse > seconds(5) ? 0 : this.#fuse > seconds(2) ? 1 : 2;
    return { holder: this.#holder, stage, out: [...this.#out.keys()] };
  }
}
