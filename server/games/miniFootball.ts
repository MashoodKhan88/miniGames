import { GRID_H, GRID_W, seconds } from '../../shared/constants.ts';
import {
  ENOUGH_GOALS, type Footballer, goalFor, looseBall, MOUTH, REACH, stepBall, takeBall, touchBall,
} from '../../shared/football.ts';
import { createMover } from '../../shared/movement.ts';
import type { Ball, Burst, GameSnapshot, GameTick, Goal, Input, Team } from '../../shared/protocol.ts';
import { Bumps, push, TOUCHING } from './bumps.ts';
import { Runners, type Runner } from './runners.ts';
import type { MiniGame } from './types.ts';

/** Dashes recharge faster than in other games, because they are also kicks */
const RECHARGE = seconds(1.5);
/** Whoever has the ball is slower, so they can be caught */
const CARRYING = 0.88;
/** A team with fewer players is faster, to even things out */
const SHORT_HANDED = 1.06;

/** How fast a dash sends an opponent, and a steal sends whoever had the ball, in tiles per second */
const HIT = 17;
const SHOVE = 10;

/** After a goal: a moment to celebrate, then a moment to get ready */
const CELEBRATE = seconds(1.8);
const PRACTICE_PAUSE = seconds(0.8);
const READY = seconds(0.8);
/** The ball starts this much nearer to the team that let the last goal in */
const HEAD_START = 3;

/** In extra time the goals widen to this over a while, and some time after that it is a draw */
const WIDEST = 10;
const WIDENS = seconds(20);
const GIVE_UP = seconds(45);

const MIDDLE = { x: GRID_W / 2, y: GRID_H / 2 };
const other = (team: Team): Team => (team === 0 ? 1 : 0);

/** Two teams, one ball, two goals. Touch the ball to take it, and dash to kick it. */
export class MiniFootball implements MiniGame {
  readonly timed = true;
  readonly length = 1.5;
  readonly maxScore = ENOUGH_GOALS;

  /** Here a runner's colour is their team */
  #runners = new Runners();
  #bumps = new Bumps({ hit: HIT, nudge: 0 });
  #tick = 0;
  #frozen = false;
  #practice = true;

  #ball: Ball = looseBall(MIDDLE.x, MIDDLE.y);
  #goals: [number, number] = [0, 0];
  /** How many goals each player has scored */
  #scored = new Map<string, number>();
  /** Ticks left of celebrating a goal, and then of standing still before a kick-off */
  #pause = 0;
  #ready = 0;
  #conceded: Team | null = null;
  /** Ticks of extra time so far, or null if it hasn't come to that */
  #extra: number | null = null;
  #over = false;

  #goal: Goal | null = null;
  #bursts: Burst[] = [];
  #sentScores = '';
  #sentTeams = '';

  get finished(): boolean {
    return !this.#practice && (this.#over || this.#teamSize(0) === 0 || this.#teamSize(1) === 0);
  }

  winners(): string[] {
    const ahead = this.#goals[0] - this.#goals[1];
    const team = ahead > 0 ? 0 : ahead < 0 ? 1 : this.#teamSize(0) === 0 ? 1 : this.#teamSize(1) === 0 ? 0 : null;
    return this.#runners.all().filter((r) => r.color === team).map((r) => r.id);
  }

  extraTime(): boolean {
    if (this.#goals[0] !== this.#goals[1]) return false;
    this.#extra = 0;
    return true;
  }

  addPlayer(id: string, _color: number): void {
    const team = this.#teamSize(1) < this.#teamSize(0) ? 1 : 0;
    this.#runners.add(id, team);
    this.#place(this.#runners.get(id)!, this.#teamSize(team) - 1, this.#teamSize(team));
  }

  removePlayer(id: string): void {
    this.#runners.remove(id);
    this.#scored.delete(id);
    if (this.#ball.holder === id) this.#ball.holder = null;
  }

  reset(practice: boolean): void {
    this.#practice = practice;
    this.#goals = [0, 0];
    this.#scored.clear();
    this.#conceded = null;
    this.#extra = null;
    this.#over = false;
    this.#pause = 0;
    this.#bumps.clear();
    this.#bursts = [];
    this.#goal = null;
    this.#evenOut();
    this.#kickOff();
    // The countdown, or warm-up, is enough time to get ready
    this.#ready = 0;
  }

  setFrozen(frozen: boolean): void {
    this.#frozen = frozen;
  }

  input(id: string, inputs: Input[]): void {
    this.#runners.input(id, inputs);
  }

  tick(): void {
    this.#tick++;
    const still = this.#still;
    this.#setSpeeds();
    this.#runners.advance(still, (runner) => this.#moved(runner));
    if (!this.#frozen && this.#ready > 0) this.#ready--;
    if (still) return;

    stepBall(this.#ball, this.#mouth);
    if (this.#pause > 0) {
      if (--this.#pause === 0) this.#carryOn();
      return;
    }
    const team = goalFor(this.#ball);
    if (team !== null) this.#countGoal(team);
    else if (this.#extra !== null && ++this.#extra >= GIVE_UP) this.#over = true;
  }

  snapshot(): GameSnapshot {
    return {
      tick: this.#tick,
      frozen: this.#still,
      players: this.#runners.frames(),
      floor: [],
      bombs: [],
      scores: this.scores(),
      teams: this.#teams(),
      football: { ball: { ...this.#ball }, goals: [...this.#goals], mouth: this.#mouth },
    };
  }

  changes(): GameTick {
    const change: GameTick = {
      tick: this.#tick,
      frozen: this.#still,
      players: this.#runners.frames(),
      tiles: [],
      football: { ball: { ...this.#ball }, goals: [...this.#goals], mouth: this.#mouth },
    };
    if (this.#bursts.length > 0) change.bursts = this.#bursts;
    this.#bursts = [];
    if (this.#goal) change.goal = this.#goal;
    this.#goal = null;

    const scores = this.scores();
    const scoresText = JSON.stringify(scores);
    if (scoresText !== this.#sentScores) change.scores = scores;
    this.#sentScores = scoresText;

    const teams = this.#teams();
    const teamsText = JSON.stringify(teams);
    if (teamsText !== this.#sentTeams) change.teams = teams;
    this.#sentTeams = teamsText;
    return change;
  }

  scores(): Record<string, number> {
    return Object.fromEntries(this.#runners.all().map(({ id }) => [id, this.#scored.get(id) ?? 0]));
  }

  get #still(): boolean {
    return this.#frozen || this.#ready > 0;
  }

  get #mouth(): number {
    return MOUTH + (WIDEST - MOUTH) * Math.min(1, (this.#extra ?? 0) / WIDENS);
  }

  #teams(): Record<string, Team> {
    return Object.fromEntries(this.#runners.all().map((r) => [r.id, r.color as Team]));
  }

  #teamSize(team: Team): number {
    return this.#runners.all().filter((r) => r.color === team).length;
  }

  #evenOut(): void {
    for (const team of [0, 1] as const) {
      while (this.#teamSize(team) > this.#teamSize(other(team)) + 1) {
        this.#runners.all().findLast((r) => r.color === team)!.color = other(team);
      }
    }
  }

  /** Everyone back to their own half, and the ball to the middle. */
  #kickOff(): void {
    for (const team of [0, 1] as const) {
      this.#runners.all().filter((r) => r.color === team).forEach((r, i, all) => this.#place(r, i, all.length));
    }
    const nearer = this.#conceded === null ? 0 : this.#conceded === 0 ? -HEAD_START : HEAD_START;
    this.#ball = looseBall(MIDDLE.x + nearer, MIDDLE.y);
    this.#ready = READY;
  }

  /** Puts a player in their own half: in a line across it, with every other one further back. */
  #place(runner: Runner, index: number, count: number): void {
    const side = runner.color === 0 ? -1 : 1;
    const x = MIDDLE.x + side * (9 + (index % 2) * 6);
    const y = MIDDLE.y + (index - (count - 1) / 2) * Math.min(6, (GRID_H - 6) / count);
    runner.mover = { ...createMover(x, y), fx: -side, recharge: RECHARGE };
  }

  #setSpeeds(): void {
    const sizes = [this.#teamSize(0), this.#teamSize(1)] as const;
    for (const { id, color, mover } of this.#runners.all()) {
      const team = color as Team;
      const short = sizes[team] < sizes[other(team)] ? SHORT_HANDED : 1;
      mover.speed = short * (this.#ball.holder === id ? CARRYING : 1);
    }
  }

  #moved(runner: Runner): void {
    if (this.#pause > 0 || this.#still) return;
    const player = asFootballer(runner);
    this.#tackle(player, runner);
    if (touchBall(this.#ball, player, this.#mouth) === 'kicked') {
      this.#bursts.push({ x: this.#ball.x, y: this.#ball.y, color: player.team, hit: true });
    }
  }

  /** Takes the ball from an opponent, by touching them or it. Dashing also sends them flying. */
  #tackle(player: Footballer, runner: Runner): void {
    for (const opponent of this.#runners.all()) {
      if (opponent.color === runner.color) continue;
      const lunges = runner.mover.dashTicks > 0;
      const burst = this.#bumps.between(runner, opponent, this.#tick);
      if (burst) this.#bursts.push(burst);

      const ball = this.#ball;
      if (ball.holder !== opponent.id) continue;
      if (burst && lunges) {
        takeBall(ball, player);
        continue;
      }
      // A dash carries on through the ball and into the player
      if (lunges || ball.safe > 0) continue;
      const { x, y } = runner.mover;
      const dx = opponent.mover.x - x;
      const dy = opponent.mover.y - y;
      if (Math.hypot(ball.x - x, ball.y - y) > REACH && Math.hypot(dx, dy) > TOUCHING) continue;
      takeBall(ball, player);
      push(opponent, dx, dy, SHOVE);
    }
  }

  #countGoal(team: Team): void {
    const { last, team: lastTeam } = this.#ball;
    const own = lastTeam !== team;
    // Someone who has left since can't be credited
    const by = last !== null && this.#runners.get(last) ? last : null;
    this.#goal = { team, by, own };
    this.#ball.holder = null;
    this.#pause = this.#practice ? PRACTICE_PAUSE : CELEBRATE;
    if (this.#practice) return;
    this.#goals[team]++;
    this.#conceded = other(team);
    if (by !== null && !own) this.#scored.set(by, (this.#scored.get(by) ?? 0) + 1);
  }

  /** What happens once a goal has been celebrated. */
  #carryOn(): void {
    if (this.#practice) this.#ball = looseBall(MIDDLE.x, MIDDLE.y);
    else if (this.#extra !== null || Math.max(...this.#goals) >= ENOUGH_GOALS) this.#over = true;
    else this.#kickOff();
  }
}

const asFootballer = ({ id, color, mover }: Runner): Footballer => ({ id, team: color as Team, mover });
