/**
 * Who is out, for games where the last one in wins.
 *
 * You score one point for each player who went out before you, and the last one
 * in scores one more than that.
 */
export class Knockout {
  /** Nobody is out in practice, so people can play while they wait for others */
  #practice = true;
  #started = false;
  /** Players who are out, in order, with the score they finished on */
  #out = new Map<string, number>();
  #knockedOut = 0;

  reset(practice: boolean): void {
    this.#practice = practice;
    this.#started = false;
    this.#out.clear();
    this.#knockedOut = 0;
  }

  /** Call once play is under way. Anyone who joins after this has to wait for the next round. */
  start(): void {
    this.#started = true;
  }

  join(id: string): void {
    // Too late for this round, which would otherwise never have to end
    if (this.#started && !this.#practice) this.#out.set(id, 0);
  }

  leave(id: string): void {
    this.#out.delete(id);
  }

  /** Puts players out together. If nobody would be left, they share first place. */
  knockOut(ids: string[], playing: string[]): void {
    if (this.#practice) return;
    const shared = ids.length > 1 && ids.length === playing.length;
    for (const id of ids) this.#out.set(id, shared ? this.maxScore : this.#knockedOut);
    if (!shared) this.#knockedOut += ids.length;
  }

  isIn(id: string): boolean {
    return !this.#out.has(id);
  }

  ids(): string[] {
    return [...this.#out.keys()];
  }

  score(id: string): number {
    return this.#out.get(id) ?? this.maxScore;
  }

  get maxScore(): number {
    return this.#knockedOut + 1;
  }

  /** Whether the round is settled, given who is still in */
  decided(playing: string[]): boolean {
    return this.#started && !this.#practice && playing.length < 2;
  }
}
