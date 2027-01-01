import type { Point } from './protocol.ts';

type Step = Point & { time: number };

/**
 * The path a snake's head has taken. The body is the last stretch of it, so
 * the server only has to send how long each snake is, not where every part is.
 */
export class Trail {
  /** Oldest first */
  #steps: Step[] = [];

  /** From a list made by `flat` */
  static from(flat: number[], time: number): Trail {
    const trail = new Trail();
    for (let i = flat.length - 2; i >= 0; i -= 2) trail.add(flat[i]!, flat[i + 1]!, time);
    return trail;
  }

  add(x: number, y: number, time = 0): void {
    const last = this.#steps.at(-1);
    if (last?.x !== x || last.y !== y) this.#steps.push({ x, y, time });
  }

  /** Forgets everything further back than `length`. */
  trim(length: number): void {
    let along = 0;
    for (let i = this.#steps.length - 1; i > 0; i--) {
      along += apart(this.#steps[i]!, this.#steps[i - 1]!);
      if (along < length) continue;
      this.#steps.splice(0, i - 1);
      return;
    }
  }

  /**
   * The body, from the head back. `lead` is anything ahead of the path, head
   * first, and steps taken after `until` are left out.
   */
  body(length: number, { lead = [], until = Infinity }: { lead?: Point[]; until?: number } = {}): Point[] {
    const body: Point[] = [];
    let left = length;
    /** Returns whether there is more body to come */
    const extend = ({ x, y }: Point): boolean => {
      const last = body.at(-1);
      const step = last ? apart(last, { x, y }) : 0;
      if (last && step >= left) {
        const t = left / step;
        body.push({ x: last.x + (x - last.x) * t, y: last.y + (y - last.y) * t });
        return false;
      }
      left -= step;
      body.push({ x, y });
      return true;
    };
    for (const point of lead) if (!extend(point)) return body;
    for (let i = this.#steps.length - 1; i >= 0; i--) {
      if (this.#steps[i]!.time <= until && !extend(this.#steps[i]!)) return body;
    }
    return body;
  }

  /** Whether any step of the body passes a test. Quicker than `body`, for the server. */
  some(length: number, test: (step: Point) => boolean): boolean {
    let along = 0;
    for (let i = this.#steps.length - 1; i >= 0 && along <= length; i--) {
      if (test(this.#steps[i]!)) return true;
      if (i > 0) along += apart(this.#steps[i]!, this.#steps[i - 1]!);
    }
    return false;
  }

  /** The body as plain numbers for sending: x, y, x, y and so on */
  flat(length: number): number[] {
    return this.body(length).flatMap(({ x, y }) => [round(x), round(y)]);
  }
}

const apart = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
const round = (n: number): number => Math.round(n * 100) / 100;
