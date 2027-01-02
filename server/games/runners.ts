import { GRID_H, GRID_W, INPUT_ALLOWANCE, MAX_PLAYERS } from '../../shared/constants.ts';
import { createMover, stepMover } from '../../shared/movement.ts';
import type { Input, Mover, PlayerFrame } from '../../shared/protocol.ts';

export type Runner = {
  id: string;
  color: number;
  mover: Mover;
  queue: Input[];
  lastSeq: number;
  /** How many inputs this player may use right now; see takeInputs */
  budget: number;
  /** How many ticks it is since we heard from this player */
  silent: number;
  /** Kart race: how many ticks of controls are late. See `frames`. */
  behind: number;
  /** The least it has been behind lately, which is just how long its messages take */
  leastBehind: number;
};

/** Inputs left waiting after a catch-up. More than this would be lasting lag. */
const MAX_WAITING = 2;
/** How often to forget about a delay that has become normal, in ticks */
const SETTLE = 30;

/** The players on the floor and how their controls move them, the same in every mini-game. */
export class Runners {
  #runners = new Map<string, Runner>();
  #tick = 0;

  add(id: string, color: number): void {
    const { x, y } = spawnPoint(color, MAX_PLAYERS);
    this.#runners.set(id, { id, color, mover: createMover(x, y), queue: [], lastSeq: 0, budget: 0, silent: 0, behind: 0, leastBehind: 0 });
  }

  /** Returns the player removed, if they were here. */
  remove(id: string): Runner | undefined {
    const runner = this.#runners.get(id);
    this.#runners.delete(id);
    return runner;
  }

  get(id: string): Runner | undefined {
    return this.#runners.get(id);
  }

  all(): Runner[] {
    return [...this.#runners.values()];
  }

  /** Puts everyone back at the start, evenly apart unless told where. */
  respawn(place = spawnPoint): void {
    this.all().forEach((runner, i, all) => {
      const { x, y } = place(i, all.length);
      runner.mover = createMover(x, y);
    });
  }

  input(id: string, inputs: Input[]): void {
    const runner = this.#runners.get(id);
    if (!runner) return;
    for (const input of inputs) {
      const newest = runner.queue.at(-1)?.seq ?? runner.lastSeq;
      if (input.seq > newest) runner.queue.push(input);
    }
  }

  /**
   * Moves everyone by one tick, calling `moved` wherever they end up. While
   * frozen, inputs are acknowledged but nobody moves.
   */
  advance(frozen: boolean, moved?: (runner: Runner) => void): void {
    this.#tick++;
    // Start from a different player each tick, so that when two people cross
    // the same tile at once it isn't always the same one who keeps it.
    const runners = this.all();
    for (let i = 0; i < runners.length; i++) {
      const runner = runners[(i + this.#tick) % runners.length]!;
      const inputs = this.#takeInputs(runner, frozen);
      runner.silent = inputs.length > 0 ? 0 : runner.silent + 1;
      this.#noteDelay(runner, frozen ? 1 : inputs.length);
      // Movement normally waits for the player's controls. If they stop coming,
      // as when someone switches tabs, a dash or a push still has to finish.
      if (!frozen && runner.silent > INPUT_ALLOWANCE) {
        stepMover(runner.mover, { seq: runner.lastSeq, dx: 0, dy: 0, dash: false });
        runner.budget = 0;
        runner.behind = 0;
      }
      for (const input of inputs) {
        runner.lastSeq = input.seq;
        if (frozen) continue;
        stepMover(runner.mover, input);
        moved?.(runner);
      }
      if (!frozen) moved?.(runner);
    }
  }

  frames(): PlayerFrame[] {
    return this.all().map((r) => ({
      ...r.mover, id: r.id, color: r.color, lastSeq: r.lastSeq,
      ...(r.mover.kart && { kart: { ...r.mover.kart }, behind: r.behind }),
    }));
  }

  /**
   * When a player's messages are late, they stand still for a moment and then
   * catch up. At the speed of a kart everyone else would see that, so we say how
   * much is missing and their browsers can fill it in.
   */
  #noteDelay(runner: Runner, taken: number): void {
    runner.behind = Math.max(0, runner.behind + 1 - taken);
    runner.leastBehind = Math.min(runner.leastBehind, runner.behind);
    if (this.#tick % SETTLE !== 0) return;
    // A little at a time, as others see each tick of it as a small jump
    runner.behind -= Math.min(1, runner.leastBehind);
    runner.leastBehind = runner.behind;
  }

  /**
   * Decides which waiting inputs to apply this tick.
   *
   * Everyone earns one input per tick, and can save up a few. On a steady
   * connection that means one in, one out. If someone's messages arrive late
   * and bunched together, their savings let them catch up at once. Someone
   * sending extra inputs to move faster has no savings to spend.
   */
  #takeInputs(runner: Runner, frozen: boolean): Input[] {
    if (frozen) return runner.queue.splice(0);
    runner.budget = Math.min(runner.budget + 1, INPUT_ALLOWANCE);
    const taken = runner.queue.splice(0, runner.budget);
    runner.budget -= taken.length;
    if (runner.queue.length > MAX_WAITING) runner.queue.splice(0, runner.queue.length - MAX_WAITING);
    return taken;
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
