type Particle = {
  x: number; y: number;
  /** Tiles per second */
  vx: number; vy: number;
  size: number;
  color: string;
  /** Milliseconds */
  life: number;
  /** Tiles per second, per second, down the screen */
  gravity?: number;
  /** A tumbling scrap of paper instead of a dot */
  paper?: true;
};
type Flying = Particle & { start: number };

/** So that a busy game stays quick on a phone */
export const MAX_PARTICLES = 160;

/** Dust, drops, sparks and confetti. They only decorate: nothing in the game depends on them. */
export class Particles {
  #flying: Flying[] = [];

  /** `now` can be a little in the future, to set it off later */
  add(particle: Particle, now: number): void {
    this.#flying.push({ ...particle, start: now });
    if (this.#flying.length > MAX_PARTICLES) this.#flying.shift();
  }

  /** Throws a handful out from one spot, in every direction. */
  scatter(x: number, y: number, now: number, count: number, colors: readonly string[], speed: number, rest: Partial<Particle> = {}): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const pace = speed * (0.35 + 0.65 * Math.random());
      this.add({
        x, y, vx: Math.cos(angle) * pace, vy: Math.sin(angle) * pace,
        size: 0.1 + Math.random() * 0.16, color: colors[i % colors.length]!, life: 350 + Math.random() * 350, ...rest,
      }, now);
    }
  }

  /** Where they all are. `left` goes from 1 to 0 over a particle's life. */
  at(now: number): (Flying & { left: number })[] {
    this.#flying = this.#flying.filter((p) => now - p.start < p.life);
    return this.#flying.filter((p) => now >= p.start).map((p) => {
      const t = (now - p.start) / 1000;
      return {
        ...p,
        x: p.x + p.vx * t,
        y: p.y + p.vy * t + ((p.gravity ?? 0) * t * t) / 2,
        left: 1 - (now - p.start) / p.life,
      };
    });
  }

  draw(ctx: CanvasRenderingContext2D, now: number): void {
    ctx.save();
    for (const p of this.at(now)) {
      ctx.globalAlpha = Math.min(1, p.left * 1.6);
      ctx.fillStyle = p.color;
      if (p.paper) {
        // Seen edge-on and then flat as it tumbles
        const width = p.size * Math.abs(Math.cos(now / 90 + p.start + p.vx));
        ctx.fillRect(p.x - width, p.y - p.size * 0.6, width * 2, p.size * 1.2);
        continue;
      }
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * p.left), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}
