import { GRID_H, GRID_W, INTERPOLATION_MS, MAX_INTERPOLATION_MS, TICK_MS } from '../../../shared/constants.ts';
import { createMover, stepMover } from '../../../shared/movement.ts';
import type {
  Axis, Bomb, Burst, GameSnapshot, GameTick, Input, Mover, PlayerFrame, PotatoState,
} from '../../../shared/protocol.ts';

export type PlayerView = {
  id: string; color: number; x: number; y: number; fx: number; fy: number;
  dashing: boolean; cooldown: number;
  /** Knocked out of this round */
  out: boolean;
  /** Hot potato: how urgent the bomb looks, if they have it */
  bomb: 0 | 1 | 2 | null;
};

type Remote = { color: number; path: { time: number; frame: PlayerFrame }[] };

/**
 * Corrections larger than this are shown at once; smaller ones are eased in. It
 * has to be more than a hard knock amounts to by the time a slow connection
 * hears about it.
 */
const MAX_EASED_TILES = 7;
/** How much of a correction is left after each tick */
const EASE_PER_TICK = 0.8;
/** Spare time on top of the latest message we expect, in ms */
const SPARE_MS = 12;
/** How much faster or slower than real time others may move while we adjust. Too little to notice. */
const MAX_SLEW = 0.12;

/**
 * The browser's picture of the game.
 *
 * News from the server is always a little old. Two tricks hide that:
 *
 * - Your own player is predicted. Each input is applied here at once and kept
 *   in `pending` until the server says it has applied it too. Whenever the
 *   server reports, we start from its position and re-apply what is pending.
 * - Everyone else is drawn 100 ms in the past, where we know both the position
 *   before and the position after, and can move smoothly between them. If
 *   messages often come later than that, they are drawn further back.
 */
export class ArenaState {
  readonly selfId: string;
  floor = new Uint8Array(GRID_W * GRID_H);
  bombs: Bomb[] = [];
  /** The ids of players who are out */
  out: string[] = [];
  potato: PotatoState | null = null;
  /** Sumo bump: the radius of the ring, in tiles */
  ring = 0;

  #me: Mover = createMover(0, 0);
  #myColor: number | null = null;
  /** Where we were one tick ago, for drawing between ticks */
  #previous = { x: 0, y: 0 };
  /** The part of a correction not yet shown */
  #offset = { x: 0, y: 0 };
  /** How far between two ticks we last drew */
  #alpha = 0;
  #pending: Input[] = [];
  #seq = 0;
  #frozen = true;

  #remotes = new Map<string, Remote>();
  /** Local time minus server time, as best we can tell */
  #clockOffset: number | null = null;
  /** How far in the past to draw others, going by how late messages have been */
  #delay = INTERPOLATION_MS;
  /** Local time minus the server time being drawn. Follows the two above without jumping. */
  #lag: number | null = null;
  #viewedAt = 0;

  #dirty: Set<number> | 'all' = 'all';
  #bursts: Burst[] = [];

  constructor(selfId: string) {
    this.selfId = selfId;
  }

  applySnapshot(s: GameSnapshot, now: number): void {
    this.floor = Uint8Array.from(s.floor);
    this.#dirty = 'all';
    this.bombs = s.bombs;
    this.out = s.out ?? [];
    this.potato = s.potato ?? null;
    this.ring = s.ring ?? 0;
    this.#bursts = [];
    this.#frozen = s.frozen;
    this.#remotes.clear();
    this.#clockOffset = null;
    this.#lag = null;
    this.#applyFrames(s.players, s.tick, now);
    this.#offset = { x: 0, y: 0 };
    this.#previous = { x: this.#me.x, y: this.#me.y };
  }

  applyTick(t: GameTick, now: number): void {
    for (let i = 0; i < t.tiles.length; i += 2) {
      this.floor[t.tiles[i]!] = t.tiles[i + 1]!;
      if (this.#dirty !== 'all') this.#dirty.add(t.tiles[i]!);
    }
    if (t.bombs) this.bombs = t.bombs;
    if (t.out) this.out = t.out;
    if (t.ring !== undefined) this.ring = t.ring;
    if (t.potato) this.potato = t.potato;
    if (t.bursts) this.#bursts.push(...t.bursts);
    this.#frozen = t.frozen;
    this.#applyFrames(t.players, t.tick, now);
  }

  /** Applies one tick of controls here and returns the message to send. */
  step(dx: Axis, dy: Axis, dash: boolean): Input {
    const input: Input = { seq: ++this.#seq, dx, dy, dash };
    this.#previous = { x: this.#me.x, y: this.#me.y };
    if (!this.#frozen) stepMover(this.#me, input);
    this.#pending.push(input);
    this.#offset.x *= EASE_PER_TICK;
    this.#offset.y *= EASE_PER_TICK;
    this.#alpha = 0;
    return input;
  }

  /** Where to draw everyone. `alpha` is how far we are from the last tick to the next. */
  view(now: number, alpha: number): PlayerView[] {
    const views: PlayerView[] = [];
    const time = now - this.#followClock(now);
    this.#alpha = alpha;
    const eased = EASE_PER_TICK ** alpha;
    for (const [id, remote] of this.#remotes) {
      const { x, y, frame } = pointOnPath(remote.path, time);
      views.push(this.#toView(id, remote.color, x, y, frame));
    }
    if (this.#myColor !== null) {
      const x = mix(this.#previous.x, this.#me.x, alpha) + this.#offset.x * eased;
      const y = mix(this.#previous.y, this.#me.y, alpha) + this.#offset.y * eased;
      views.push(this.#toView(this.selfId, this.#myColor, x, y, this.#me));
    }
    return views;
  }

  /** Tiles that changed since this was last called, or 'all' after a snapshot. */
  takeDirtyTiles(): number[] | 'all' {
    const dirty = this.#dirty;
    this.#dirty = new Set();
    return dirty === 'all' ? 'all' : [...dirty];
  }

  takeBursts(): Burst[] {
    return this.#bursts.splice(0);
  }

  #applyFrames(frames: PlayerFrame[], tick: number, now: number): void {
    const time = tick * TICK_MS;
    this.#syncClock(now - time);

    const present = new Set(frames.map((f) => f.id));
    for (const id of this.#remotes.keys()) if (!present.has(id)) this.#remotes.delete(id);
    if (!present.has(this.selfId)) this.#myColor = null;

    for (const frame of frames) {
      if (frame.id === this.selfId) {
        this.#myColor = frame.color;
        this.#reconcile(frame);
        continue;
      }
      const remote = this.#remotes.get(frame.id) ?? { color: frame.color, path: [] };
      remote.path.push({ time, frame });
      if (remote.path.length > 30) remote.path.shift();
      this.#remotes.set(frame.id, remote);
    }
  }

  #reconcile(frame: PlayerFrame): void {
    // After a refresh or reconnect the server may have seen higher numbers than
    // we have used. Carry on from there, or it would ignore us as out of date.
    this.#seq = Math.max(this.#seq, frame.lastSeq);
    this.#pending = this.#pending.filter((input) => input.seq > frame.lastSeq);
    const { id: _id, color: _color, lastSeq: _lastSeq, ...corrected } = frame;
    if (!this.#frozen) for (const input of this.#pending) stepMover(corrected, input);

    const dx = this.#me.x - corrected.x;
    const dy = this.#me.y - corrected.y;
    this.#me = corrected;
    if (dx === 0 && dy === 0) return;
    this.#previous.x -= dx;
    this.#previous.y -= dy;
    // Part of the way to the next tick, some of the offset is already gone
    const eased = EASE_PER_TICK ** this.#alpha;
    this.#offset.x += dx / eased;
    this.#offset.y += dy / eased;
    if (Math.hypot(this.#offset.x, this.#offset.y) > MAX_EASED_TILES) this.#offset = { x: 0, y: 0 };
  }

  #toView(id: string, color: number, x: number, y: number, m: Mover): PlayerView {
    return {
      id, color, x, y, fx: m.fx, fy: m.fy, dashing: m.dashTicks > 0, cooldown: m.cooldown,
      out: this.out.includes(id),
      bomb: this.potato?.holder === id ? this.potato.stage : null,
    };
  }

  /**
   * The quickest message to arrive gives the truest clock reading, so move to
   * a lower offset at once. Drift upwards slowly in case the route got slower.
   */
  #syncClock(offset: number): void {
    if (this.#clockOffset === null || offset < this.#clockOffset) this.#clockOffset = offset;
    else this.#clockOffset += (offset - this.#clockOffset) * 0.001;

    // Wait for the latest messages at once, and go back to waiting less only slowly
    const needed = offset - this.#clockOffset + TICK_MS + SPARE_MS;
    const delay = Math.min(MAX_INTERPOLATION_MS, Math.max(INTERPOLATION_MS, needed));
    if (delay > this.#delay) this.#delay = delay;
    else this.#delay += (delay - this.#delay) * 0.003;
  }

  /** Adjusts a little each frame, so that others speed up or slow down slightly rather than jump. */
  #followClock(now: number): number {
    const target = (this.#clockOffset ?? 0) + this.#delay;
    const most = Math.max(0, now - this.#viewedAt) * MAX_SLEW;
    this.#viewedAt = now;
    this.#lag = this.#lag === null ? target : this.#lag + Math.max(-most, Math.min(most, target - this.#lag));
    return this.#lag;
  }
}

function pointOnPath(path: Remote['path'], time: number): { x: number; y: number; frame: PlayerFrame } {
  const next = path.findIndex((p) => p.time > time);
  const { frame } = path[next === -1 ? path.length - 1 : next]!;
  if (next <= 0) return { x: frame.x, y: frame.y, frame };
  const from = path[next - 1]!;
  const t = (time - from.time) / (path[next]!.time - from.time);
  return { x: mix(from.frame.x, frame.x, t), y: mix(from.frame.y, frame.y, t), frame };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
