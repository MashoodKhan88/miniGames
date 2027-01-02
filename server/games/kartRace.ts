import { MAX_PLAYERS, seconds } from '../../shared/constants.ts';
import {
  autopilot, bump, createKart, KART_RADIUS, type KartMover, LAPS, progress, slipOn, spinOut, stepRocket,
} from '../../shared/kart.ts';
import type { Banana, Burst, GameSnapshot, GameTick, Input, Item, Racer, RaceState, Rocket } from '../../shared/protocol.ts';
import { locate, pointAt, ROAD, type Track, TRACKS } from '../../shared/track.ts';
import { Runners, type Runner } from './runners.ts';
import type { MiniGame } from './types.ts';

/** Computer drivers make up the numbers to this many */
const GRID = 6;
const NAMES = ['Zippy', 'Noodle', 'Biscuit', 'Pepper', 'Waffle', 'Pickle', 'Nacho', 'Sprout'];

/** How long the others have to finish once one person has, and the longest a race can be */
const LAST_CALL = seconds(30);
const TOO_LONG = seconds(240);
/** From the last person finishing to the results */
const LINGER = seconds(1.8);

const BOX_REACH = KART_RADIUS + 0.95;
const BOX_BACK = seconds(4);
const MOST_BANANAS = 24;
const ROCKET_REACH = KART_RADIUS + 0.9;
const ROCKET_LIFE = seconds(4);
/** How far ahead a rocket looks for someone, and how far across the road it moves in a tick */
const ROCKET_SIGHT = 34;
const ROCKET_SWERVE = 0.3;

/** How much faster being behind makes you, at most, and how far behind that is */
const CATCH_UP = 0.05;
const FAR_BEHIND = 90;
/**
 * Computer drivers wait for whoever they are racing against, each around a place of
 * its own, from just behind them to some way ahead. This is how much slower they can
 * go, and how far past that place they are by then.
 */
const WAIT_FOR = 0.6;
const TOO_FAR = 35;
const PLACES = [-34, -16, 4, 20, 36];

type Bot = Racer & {
  /** How good a driver it is: part of top speed */
  skill: number;
  /** Where in its weaving across the road it is */
  phase: number;
  /** Ticks until it uses its item */
  wait: number;
  seq: number;
};
type Kart = Runner & { mover: KartMover };
type Flying = Rocket & { left: number };

/** Three laps with boosts, bananas and rockets. Empty places are taken by computer drivers. */
export class KartRace implements MiniGame {
  readonly timed = false;
  readonly maxScore = MAX_PLAYERS;
  /** Here every mover is a kart */
  readonly runners = new Runners();

  #random: () => number;
  #tick = 0;
  /** Ticks since the start of the race */
  #time = 0;
  #frozen = false;
  #practice = true;
  #track = 0;
  /** Whether this track has been raced on, so that the next one is next */
  #raced = false;

  #bots = new Map<string, Bot>();
  /** Boxes that have been taken, and the ticks until they are back */
  #taken = new Map<number, number>();
  #bananas: Banana[] = [];
  #rockets: Flying[] = [];
  #nextId = 1;
  /** What everyone was holding a moment ago, to notice when it is used */
  #held = new Map<string, Item | null>();

  #order: string[] = [];
  #times: Record<string, number> = {};
  #endsIn: number | null = null;
  /** Ticks to go until the results, once everyone is in */
  #linger = LINGER;

  #bursts: Burst[] = [];
  #sent = new Map<string, string>();

  constructor(random: () => number = Math.random) {
    this.#random = random;
  }

  /** What is in a box for someone in this place, where 0 is first */
  static itemFor(place: number, racers: number, random: () => number): Item {
    const back = racers > 1 ? place / (racers - 1) : 0.5;
    const chances: [Item, number][] = [
      ['turbo', 1 + 3 * back], ['banana', 3 - 2 * back], ['rocket', back === 0 ? 0 : 1.5 + 1.5 * back], ['shield', 2 - back],
    ];
    let pick = random() * chances.reduce((sum, [, chance]) => sum + chance, 0);
    return chances.find(([, chance]) => (pick -= chance) < 0)?.[0] ?? 'turbo';
  }

  get finished(): boolean {
    return !this.#practice && (this.#linger <= 0 || this.#endsIn === 0 || this.#time >= TOO_LONG);
  }

  winners(): string[] {
    return this.#order.slice(0, 1);
  }

  addPlayer(id: string, color: number): void {
    // Someone who comes late takes over from the computer driver in their colour
    const bot = [...this.#bots.values()].find((b) => b.color === color);
    const taken = bot && this.#kart(bot.id).mover;
    const slot = this.runners.all().length;
    if (bot) this.#remove(bot.id);
    this.runners.add(id, color);
    this.runners.get(id)!.mover = taken && !taken.kart.done ? taken : createKart(this.#track, Math.min(slot, MAX_PLAYERS - 1));
    this.#order.push(id);
  }

  removePlayer(id: string): void {
    this.#remove(id);
  }

  reset(practice: boolean): void {
    if (practice && this.#raced) this.#track = (this.#track + 1) % TRACKS.length;
    this.#raced = !practice;
    this.#practice = practice;
    this.#time = 0;
    this.#times = {};
    this.#endsIn = null;
    this.#linger = LINGER;
    this.#taken.clear();
    this.#bananas = [];
    this.#rockets = [];
    this.#bursts = [];
    this.#held.clear();
    for (const id of [...this.#bots.keys()]) this.#remove(id);
    const people = shuffle(this.runners.all(), this.#random);
    if (!practice) this.#addBots();
    // Computer drivers go in front, to give you someone to overtake
    const grid = [...this.runners.all().filter((r) => this.#bots.has(r.id)), ...people];
    grid.forEach((runner, slot) => { runner.mover = createKart(this.#track, slot); });
    this.#order = grid.map((runner) => runner.id);
  }

  setFrozen(frozen: boolean): void {
    this.#frozen = frozen;
    // Behind the results, everyone drives on by themselves
    if (this.#rollingOn) for (const { mover } of this.#karts()) mover.kart.done = true;
  }

  input(id: string, inputs: Input[]): void {
    this.runners.input(id, inputs);
  }

  tick(): void {
    this.#tick++;
    const still = this.#still;
    if (!still) this.#driveBots();
    this.runners.advance(still, (runner) => this.#moved(runner as Kart));
    if (still) return;

    const karts = this.#karts();
    karts.forEach((a, i) => karts.slice(i + 1).forEach((b) => bump(a.mover, b.mover)));
    for (const [box, left] of this.#taken) left > 1 ? this.#taken.set(box, left - 1) : this.#taken.delete(box);
    this.#rockets = this.#rockets.filter((rocket) => this.#fly(rocket));
    if (this.#practice || this.#rollingOn) return;
    this.#time++;
    this.#judge(karts);
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#still,
      players: this.runners.frames(),
      floor: [],
      bombs: [],
      scores: this.scores(),
      race: structuredClone(this.#race()),
    };
  }

  changes(): GameTick {
    const change: GameTick = { tick: this.#tick, frozen: this.#still, players: this.runners.frames(), tiles: [] };
    if (this.#bursts.length > 0) change.bursts = this.#bursts;
    this.#bursts = [];
    if (this.#isNew('scores', this.scores())) change.scores = this.scores();
    const race = Object.fromEntries(Object.entries(this.#race()).filter(([key, value]) => this.#isNew(key, value)));
    if (Object.keys(race).length > 0) change.race = structuredClone(race) as Partial<RaceState>;
    return change;
  }

  /** A point for everyone behind you, and one for being here */
  scores(): Record<string, number> {
    return Object.fromEntries(
      this.#order.map((id, place) => [id, this.#order.length - place] as const).filter(([id]) => !this.#bots.has(id)),
    );
  }

  #race(): RaceState {
    return {
      track: this.#track,
      bots: [...this.#bots.values()].map(({ id, name, color }) => ({ id, name, color })),
      taken: [...this.#taken.keys()],
      bananas: this.#bananas,
      rockets: this.#rockets.map(({ left: _left, ...rocket }) => rocket),
      order: this.#order,
      times: this.#times,
      endsIn: this.#endsIn,
    };
  }

  #isNew(key: string, value: unknown): boolean {
    const text = JSON.stringify(value);
    if (this.#sent.get(key) === text) return false;
    this.#sent.set(key, text);
    return true;
  }

  get #still(): boolean {
    return this.#frozen && !this.#rollingOn;
  }

  /** Whether the race is over and the results are up */
  get #rollingOn(): boolean {
    return this.#frozen && this.#time > 0;
  }

  get #course(): Track {
    return TRACKS[this.#track]!;
  }

  #karts(): Kart[] {
    return this.runners.all() as Kart[];
  }

  #kart(id: string): Kart {
    return this.runners.get(id) as Kart;
  }

  #remove(id: string): void {
    this.runners.remove(id);
    this.#bots.delete(id);
    this.#held.delete(id);
    delete this.#times[id];
    this.#order = this.#order.filter((other) => other !== id);
  }

  // --- Computer drivers ----------------------------------------------------------

  #addBots(): void {
    const colors = new Set(this.runners.all().map((r) => r.color));
    const names = shuffle(NAMES, this.#random);
    for (let color = 0; this.runners.all().length < GRID; color++) {
      if (colors.has(color)) continue;
      const id = `bot-${color}`;
      this.#bots.set(id, {
        id, name: names.pop()!, color, skill: 0.91 + this.#bots.size * 0.018, phase: this.#random() * 6, wait: 0, seq: 0,
      });
      this.runners.add(id, color);
    }
  }

  #driveBots(): void {
    const karts = this.#karts();
    const best = Math.max(...karts.map((k) => progress(k.mover)));
    const people = karts.filter((k) => !this.#bots.has(k.id) && !k.mover.kart.done).map((k) => progress(k.mover)).sort((a, b) => b - a);
    const bots = [...this.#bots.keys()];
    for (const { id, mover } of karts) {
      const bot = this.#bots.get(id);
      const index = bots.indexOf(id);
      // Computer drivers share themselves out between the people
      const rival = bot ? people[index % people.length] : best;
      const behind = rival === undefined ? 0 : rival - progress(mover);
      const over = -behind - PLACES[index % PLACES.length]!;
      // Whoever is behind goes a little faster, which keeps the race together
      const help = behind > 0 ? Math.min(1, behind / FAR_BEHIND) * CATCH_UP : bot && rival !== undefined ? -Math.min(1, Math.max(0, over / TOO_FAR)) * WAIT_FOR : 0;
      mover.speed = this.#practice ? 1 : (bot?.skill ?? 1) + help;
      if (bot) this.runners.input(id, [this.#think(bot, mover)]);
    }
  }

  /** What a computer driver does with the controls. */
  #think(bot: Bot, mover: KartMover): Input {
    let side = Math.sin(this.#time / 75 + bot.phase) * 3.2;
    const here = progress(mover);
    for (const banana of this.#bananas) {
      const ahead = (banana.x - mover.x) * mover.fx + (banana.y - mover.y) * mover.fy;
      if (ahead < 0 || ahead > 16) continue;
      const spot = locate(this.#course, mover.kart.at, banana.x, banana.y);
      if (Math.abs(spot.side - side) < 2.2) side = spot.side > 0 ? spot.side - 2.8 : spot.side + 2.8;
    }
    const { item } = mover.kart;
    if (!item) bot.wait = seconds(1 + this.#random() * 3);
    else if (bot.wait > 0) bot.wait--;
    const target = (from: number, to: number) => this.#karts().some((k) => k.id !== bot.id && progress(k.mover) - here > from && progress(k.mover) - here < to);
    const ready = item === 'rocket' ? target(4, ROCKET_SIGHT) : item === 'banana' ? target(-25, -2) : true;
    const use = item !== null && bot.wait === 0 && ready;
    return { ...autopilot(mover, Math.max(1 - ROAD, Math.min(ROAD - 1, side))), seq: ++bot.seq, dash: use };
  }

  // --- What happens on the road -----------------------------------------------------

  #moved({ id, color, mover }: Kart): void {
    if (this.#still) return;
    const { kart } = mover;
    const had = this.#held.get(id);
    if (kart.item === null && had === 'banana') this.#drop(mover);
    if (kart.item === null && had === 'rocket') this.#fire(id, mover);

    const banana = slipOn(mover, this.#bananas);
    if (banana) {
      this.#bananas = this.#bananas.filter((b) => b !== banana);
      this.#bursts.push({ x: banana.x, y: banana.y, color, hit: true });
    }
    if (!kart.item && !kart.done) this.#open(id, mover);
    this.#held.set(id, kart.item);
  }

  /** Takes a box, if there is one here. */
  #open(id: string, mover: KartMover): void {
    const box = this.#course.boxes.findIndex((b, i) => !this.#taken.has(i) && Math.hypot(b.x - mover.x, b.y - mover.y) < BOX_REACH);
    if (box === -1) return;
    this.#taken.set(box, BOX_BACK);
    mover.kart.item = KartRace.itemFor(Math.max(0, this.#order.indexOf(id)), this.#order.length, this.#random);
  }

  #drop({ x, y, fx, fy }: KartMover): void {
    const short = (n: number) => Math.round(n * 100) / 100;
    this.#bananas.push({ id: this.#nextId++, x: short(x - fx * 2.3), y: short(y - fy * 2.3) });
    if (this.#bananas.length > MOST_BANANAS) this.#bananas.shift();
  }

  #fire(by: string, mover: KartMover): void {
    const { at, along, side } = locate(this.#course, mover.kart.at, mover.x + mover.fx * 2, mover.y + mover.fy * 2);
    const short = (n: number) => Math.round(n * 1000) / 1000;
    this.#rockets.push({ id: this.#nextId++, by, at, along: short(along), side: short(side), left: ROCKET_LIFE });
  }

  /** Moves a rocket. Returns whether it is still going. */
  #fly(rocket: Flying): boolean {
    const track = this.#course;
    const count = track.points.length;
    const others = this.#karts().filter((k) => k.id !== rocket.by);
    const ahead = (k: Kart) => ((k.mover.kart.at - rocket.at + count) % count) * track.step;
    const target = others.filter((k) => ahead(k) < ROCKET_SIGHT && !k.mover.kart.done).sort((a, b) => ahead(a) - ahead(b))[0];
    if (target) {
      const { side } = locate(track, target.mover.kart.at, target.mover.x, target.mover.y);
      const swerve = Math.max(-ROCKET_SWERVE, Math.min(ROCKET_SWERVE, side - rocket.side));
      rocket.side = Math.round((rocket.side + swerve) * 1000) / 1000;
    }
    stepRocket(rocket, track);
    const { x, y } = pointAt(track, rocket.at * track.step + rocket.along, rocket.side);
    const hit = others.find((k) => Math.hypot(k.mover.x - x, k.mover.y - y) < ROCKET_REACH);
    if (hit) {
      spinOut(hit.mover);
      this.#bursts.push({ x: hit.mover.x, y: hit.mover.y, color: hit.color, hit: true });
    }
    return !hit && --rocket.left > 0;
  }

  /** Who has finished, who is ahead, and whether that is everyone. */
  #judge(karts: Kart[]): void {
    const people = karts.filter((k) => !this.#bots.has(k.id));
    for (const { id, mover: { kart } } of karts) {
      if (kart.done || kart.lap <= LAPS) continue;
      kart.done = true;
      kart.item = null;
      this.#times[id] = this.#time;
      if (!this.#bots.has(id)) this.#endsIn ??= LAST_CALL + 1;
    }
    const far = new Map(karts.map((k) => [k.id, progress(k.mover)]));
    const time = (id: string) => this.#times[id] ?? Infinity;
    // Those who are level stay as they were
    this.#order = [...this.#order].sort((a, b) => (time(a) === time(b) ? far.get(b)! - far.get(a)! : time(a) - time(b)));

    if (people.length > 0 && people.every((k) => k.mover.kart.done)) this.#linger--;
    else if (this.#endsIn !== null) this.#endsIn--;
  }
}

function shuffle<T>(list: readonly T[], random: () => number): T[] {
  return list.map((item) => ({ item, order: random() })).sort((a, b) => a.order - b.order).map(({ item }) => item);
}
