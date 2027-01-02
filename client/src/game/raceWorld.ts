import { bump, type KartMover, slipOn, stepKart, stepRocket } from '../../../shared/kart.ts';
import type { Burst, GameSnapshot, GameTick, Input, Kart, PlayerFrame, RaceState, Rocket } from '../../../shared/protocol.ts';
import { TRACKS } from '../../../shared/track.ts';

export type KartView = Kart & {
  id: string; color: number;
  x: number; y: number;
  /** Which way it faces, in radians */
  angle: number;
  /** Tiles per second, forwards and to the right */
  speed: number;
  sideways: number;
};
export type RocketView = Pick<Rocket, 'id' | 'side'> & { along: number };

type Pose = { x: number; y: number; angle: number };
type Entry = {
  color: number;
  mover: KartMover;
  /** One tick ago, for drawing between ticks */
  before: Pose;
  /** The part of a correction not yet shown */
  offset: Pose;
};

/** How much of a correction is left after each tick */
const EASE = 0.84;
/** Corrections larger than this, in tiles, are shown at once */
const MOST_EASED = 12;
/** More of our own controls than any playable connection leaves unanswered */
const MOST_PENDING = 30;
/** How long you have to face the wrong way before we say so, in ticks */
const WRONG_WAY_TICKS = 18;

/**
 * The browser's picture of a race.
 *
 * In the other games you are drawn in the present and everyone else slightly in
 * the past. At 24 tiles a second that won't do: a kart level with yours would be
 * drawn several tiles behind you. So here everyone is drawn in the present.
 *
 * News from the server is a few ticks old by the time it arrives. We know how
 * many, as that is how many of our own controls it hasn't heard yet. So each
 * time, we take the whole race from the server and play it forward by that many
 * ticks: our kart with the controls we used, and everyone else's as though they
 * keep doing what they were doing. Karts are heavy, so that guess is very nearly
 * right, and the difference is eased in.
 */
export class RaceWorld {
  readonly selfId: string;
  race: RaceState | null = null;

  #karts = new Map<string, Entry>();
  #rockets: Rocket[] = [];
  #pending: Input[] = [];
  #seq = 0;
  #frozen = true;
  /** How far between two ticks we last drew */
  #alpha = 0;
  #bursts: Burst[] = [];
  #backwards = 0;

  constructor(selfId: string) {
    this.selfId = selfId;
  }

  applySnapshot(s: GameSnapshot): void {
    this.race = s.race ?? null;
    this.#frozen = s.frozen;
    this.#bursts = [];
    this.#karts.clear();
    this.#backwards = 0;
    this.#take(s.players);
  }

  applyTick(t: GameTick): void {
    if (!this.race) return;
    if (t.race) this.race = { ...this.race, ...t.race };
    if (t.bursts) this.#bursts.push(...t.bursts);
    this.#frozen = t.frozen;
    this.#take(t.players);
  }

  /** Applies one tick of controls here, moves everyone, and returns the message to send. */
  step(controls: Omit<Input, 'seq'>): Input {
    const input: Input = { seq: ++this.#seq, ...controls };
    for (const entry of this.#karts.values()) {
      entry.before = poseOf(entry.mover);
      entry.offset.x *= EASE;
      entry.offset.y *= EASE;
      entry.offset.angle *= EASE;
    }
    if (!this.#frozen) this.#advance(new Map([...this.#karts].map(([id, { mover }]) => [id, mover])), input);
    this.#pending.push(input);
    if (this.#pending.length > MOST_PENDING) this.#pending.shift();
    this.#alpha = 0;
    this.#noteDirection();
    return input;
  }

  /** Where to draw everyone. `alpha` is how far we are from the last tick to the next. */
  view(alpha: number): KartView[] {
    this.#alpha = alpha;
    const eased = EASE ** alpha;
    return [...this.#karts].map(([id, { color, mover, before, offset }]) => {
      const now = poseOf(mover);
      return {
        ...mover.kart, id, color,
        x: mix(before.x, now.x, alpha) + offset.x * eased,
        y: mix(before.y, now.y, alpha) + offset.y * eased,
        angle: before.angle + shortWay(now.angle - before.angle) * alpha + offset.angle * eased,
        speed: mover.vx * mover.fx + mover.vy * mover.fy,
        sideways: mover.vy * mover.fx - mover.vx * mover.fy,
        spin: mover.kart.spin > 0 && !this.#frozen ? mover.kart.spin + 1 - alpha : 0,
      };
    });
  }

  /** Rockets, as places along the road and across it. */
  rockets(): RocketView[] {
    const step = TRACKS[this.race?.track ?? 0]!.step;
    return this.#rockets.map(({ id, at, along, side }) => ({ id, side, along: at * step + along }));
  }

  /** Your own kart, as far as we know */
  get mine(): Kart | null {
    return this.#karts.get(this.selfId)?.mover.kart ?? null;
  }

  get wrongWay(): boolean {
    return this.#backwards >= WRONG_WAY_TICKS;
  }

  takeBursts(): Burst[] {
    return this.#bursts.splice(0);
  }

  /** Takes in where the server says everyone is, and plays it forward to the present. */
  #take(frames: PlayerFrame[]): void {
    const me = frames.find((f) => f.id === this.selfId);
    if (me) {
      // After a refresh the server may have seen higher numbers than we have used
      this.#seq = Math.max(this.#seq, me.lastSeq);
      this.#pending = this.#pending.filter((input) => input.seq > me.lastSeq);
    }

    const movers = new Map(frames.map((frame) => [frame.id, moverOf(frame)]));
    this.#rockets = (this.race?.rockets ?? []).map((rocket) => ({ ...rocket }));
    if (!this.#frozen) this.#catchUp(frames, movers, me?.behind ?? 0);

    for (const id of this.#karts.keys()) if (!movers.has(id)) this.#karts.delete(id);
    for (const { id, color } of frames) {
      const mover = movers.get(id)!;
      const entry = this.#karts.get(id);
      if (!entry) {
        this.#karts.set(id, { color, mover, before: poseOf(mover), offset: { x: 0, y: 0, angle: 0 } });
        continue;
      }
      entry.color = color;
      this.#correct(entry, mover);
    }
  }

  #catchUp(frames: PlayerFrame[], movers: Map<string, KartMover>, behind: number): void {
    const mine = [...this.#pending];
    const own = movers.get(this.selfId);
    // First bring in anyone whose controls were late, so that it is the same moment for all
    for (const input of mine.splice(0, behind)) if (own) stepKart(own, input);
    for (const frame of frames) {
      if (frame.id === this.selfId) continue;
      const mover = movers.get(frame.id)!;
      for (let i = 0; i < (frame.behind ?? 0); i++) stepKart(mover, sameAgain(mover));
    }
    for (const input of mine) this.#advance(movers, input);
  }

  /** One tick for everyone. This is what the server does, apart from giving out items and firing them. */
  #advance(movers: Map<string, KartMover>, mine: Input): void {
    const all = [...movers.values()];
    for (const [id, mover] of movers) {
      stepKart(mover, id === this.selfId ? mine : sameAgain(mover));
      slipOn(mover, this.race?.bananas ?? []);
    }
    all.forEach((a, i) => all.slice(i + 1).forEach((b) => bump(a, b)));
    for (const rocket of this.#rockets) stepRocket(rocket, TRACKS[this.race!.track]!);
  }

  /** Moves a kart to where it should be, but keeps drawing it where it was, to ease it over. */
  #correct(entry: Entry, mover: KartMover): void {
    const [was, is] = [poseOf(entry.mover), poseOf(mover)];
    const off = { x: was.x - is.x, y: was.y - is.y, angle: shortWay(was.angle - is.angle) };
    entry.mover = mover;
    entry.before.x -= off.x;
    entry.before.y -= off.y;
    entry.before.angle -= off.angle;
    // Part of the way to the next tick, some of the offset is already gone
    const eased = EASE ** this.#alpha;
    entry.offset.x += off.x / eased;
    entry.offset.y += off.y / eased;
    entry.offset.angle = shortWay(entry.offset.angle + off.angle / eased);
    if (Math.hypot(entry.offset.x, entry.offset.y) > MOST_EASED) entry.offset = { x: 0, y: 0, angle: 0 };
  }

  #noteDirection(): void {
    const mover = this.#karts.get(this.selfId)?.mover;
    if (!mover) return;
    const road = TRACKS[mover.kart.track]!.points[mover.kart.at]!;
    const wrong = mover.fx * road.tx + mover.fy * road.ty < -0.35 && mover.kart.spin === 0;
    this.#backwards = wrong ? this.#backwards + 1 : 0;
  }
}

const poseOf = ({ x, y, fx, fy }: KartMover): Pose => ({ x, y, angle: Math.atan2(fy, fx) });
const mix = (a: number, b: number, t: number): number => a * (1 - t) + b * t;
/** The same turn, but never more than half way round */
const shortWay = (angle: number): number => angle - Math.round(angle / (Math.PI * 2)) * Math.PI * 2;

/** The best guess at what someone else will do next */
const sameAgain = ({ kart }: KartMover): Input =>
  ({ seq: 0, dx: 0, dy: (0 - kart.go) as Input['dy'], dash: kart.pressed, steer: kart.steer });

function moverOf(frame: PlayerFrame): KartMover {
  const { id: _id, color: _color, lastSeq: _lastSeq, behind: _behind, ...mover } = frame;
  return { ...mover, kart: { ...mover.kart! } };
}
