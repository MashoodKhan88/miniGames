import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MiniFootball } from '../server/games/miniFootball.ts';
import { GRID_W, seconds } from '../shared/constants.ts';
import { MOUTH } from '../shared/football.ts';
import type { Axis, Goal } from '../shared/protocol.ts';

let seq = 0;
function setup(ids: string[], { practice = false } = {}) {
  const game = new MiniFootball();
  ids.forEach((id, i) => game.addPlayer(id, i));
  game.reset(practice);
  return game;
}
const at = (game: MiniFootball, id: string) => game.snapshot().players.find((p) => p.id === id)!;
const football = (game: MiniFootball) => game.snapshot().football!;
const press = (game: MiniFootball, id: string, dx: Axis, dy: Axis = 0, dash = false) => game.input(id, [{ seq: ++seq, dx, dy, dash }]);
const sign = (n: number): Axis => (n > 0.4 ? 1 : n < -0.4 ? -1 : 0);

/** Plays until something is true, with each player controlled by a function. Returns the goals. */
function play(game: MiniFootball, players: Record<string, () => [Axis, Axis, boolean?]>, until: () => boolean, most = 900): Goal[] {
  const goals: Goal[] = [];
  for (let i = 0; i < most; i++) {
    for (const [id, controls] of Object.entries(players)) { const [dx, dy, dash] = controls(); press(game, id, dx, dy, dash); }
    game.tick();
    const { goal } = game.changes();
    if (goal) goals.push(goal);
    if (until()) return goals;
  }
  throw new Error('That never happened');
}
const still = (): [Axis, Axis] => [0, 0];
const toBall = (game: MiniFootball, id: string) => (): [Axis, Axis] => {
  const [p, { ball }] = [at(game, id), football(game)];
  return [sign(ball.x - p.x), sign(ball.y - p.y)];
};
/** Fetches the ball and shoots from the middle */
const striker = (game: MiniFootball, id: string) => (): [Axis, Axis, boolean?] => {
  const p = at(game, id);
  const way = p.color === 0 ? 1 : -1;
  return football(game).ball.holder === id ? [way, 0, p.cooldown === 0] : toBall(game, id)();
};
const score = (game: MiniFootball, id: string, others: string[] = []) => {
  const before = football(game).goals.join();
  const goals = play(game, { [id]: striker(game, id), ...Object.fromEntries(others.map((o) => [o, still])) }, () => football(game).goals.join() !== before);
  return goals[0]!;
};

test('players are split into two even teams, each in its own half', () => {
  const game = setup(['a', 'b', 'c', 'd', 'e']);
  const { teams, players } = game.snapshot();
  assert.deepEqual(Object.values(teams!).sort(), [0, 0, 0, 1, 1]);
  for (const p of players) {
    assert.equal(p.color, teams![p.id], 'drawn in their team’s colour');
    assert.ok(teams![p.id] === 0 ? p.x < GRID_W / 2 : p.x > GRID_W / 2);
  }
  for (const p of players) for (const q of players) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 2);
});

test('teams are evened out for a new round if people have left', () => {
  const game = setup(['a', 'b', 'c', 'd']);
  game.removePlayer('b');
  game.removePlayer('d');
  game.reset(false);
  assert.deepEqual(Object.values(game.snapshot().teams!).sort(), [0, 1]);
});

test('a newcomer joins the smaller team', () => {
  const game = setup(['a', 'b', 'c']);
  game.changes();
  game.addPlayer('d', 3);
  assert.equal(game.changes().teams!.d, 1);
});

test('the side that is a player short is a little faster', () => {
  const game = setup(['a', 'b', 'c']);
  for (let i = 0; i < 40; i++) game.tick();
  assert.ok(at(game, 'b').speed > at(game, 'a').speed);
});

test('scoring counts for your team and for you, and then it is back to the middle', () => {
  const game = setup(['a', 'b']);
  const start = at(game, 'b').x;
  assert.deepEqual(score(game, 'a', ['b']), { team: 0, by: 'a', own: false });
  assert.deepEqual(football(game).goals, [1, 0]);
  assert.deepEqual(game.scores(), { a: 1, b: 0 });
  play(game, { a: still, b: still }, () => Math.abs(football(game).ball.x - GRID_W / 2) < 5);
  assert.equal(at(game, 'b').x, start);
  assert.ok(football(game).ball.x > GRID_W / 2, 'nearer to the side that let it in');
});

test('everyone stands still for a moment before a kick-off', () => {
  const game = setup(['a', 'b']);
  score(game, 'a', ['b']);
  play(game, { a: still, b: still }, () => game.snapshot().frozen);
  const before = at(game, 'a').x;
  press(game, 'a', 1); game.tick();
  assert.equal(at(game, 'a').x, before);
  play(game, { a: still, b: still }, () => !game.snapshot().frozen, 60);
});

test('walking the ball over the line counts too', () => {
  const game = setup(['a', 'b']);
  const walk = (): [Axis, Axis] => (football(game).ball.holder === 'a' ? [1, 0] : toBall(game, 'a')());
  const goals = play(game, { a: walk, b: still }, () => football(game).goals[0] === 1);
  assert.equal(goals[0]!.by, 'a');
});

test('your own goal counts for the other team, and for no player', () => {
  const game = setup(['a', 'b']);
  const wrongWay = (): [Axis, Axis] => (football(game).ball.holder === 'a' ? [-1, 0] : toBall(game, 'a')());
  const goals = play(game, { a: wrongWay, b: still }, () => football(game).goals[1] === 1);
  assert.deepEqual(goals, [{ team: 1, by: 'a', own: true }]);
  assert.deepEqual(game.scores(), { a: 0, b: 0 });
});

test('touching whoever has the ball steals it, but they can’t take it straight back', () => {
  const game = setup(['a', 'b']);
  play(game, { a: toBall(game, 'a'), b: still }, () => football(game).ball.holder === 'a');
  const chase = () => toBall(game, 'b')();
  play(game, { a: still, b: chase }, () => football(game).ball.holder === 'b');
  for (let i = 0; i < 10; i++) { press(game, 'a', ...toBall(game, 'a')()); press(game, 'b', 0); game.tick(); }
  assert.equal(football(game).ball.holder, 'b');
});

test('team-mates don’t take the ball from each other', () => {
  const game = setup(['a', 'b', 'c']);
  play(game, { a: toBall(game, 'a'), b: still, c: still }, () => football(game).ball.holder === 'a');
  for (let i = 0; i < 90; i++) { press(game, 'a', 0); press(game, 'b', 0); press(game, 'c', ...toBall(game, 'c')()); game.tick(); }
  assert.equal(football(game).ball.holder, 'a');
});

test('dashing into the player with the ball sends them flying without it', () => {
  const game = setup(['a', 'b']);
  play(game, { a: toBall(game, 'a'), b: still }, () => football(game).ball.holder === 'a');
  const near = () => Math.hypot(at(game, 'a').x - at(game, 'b').x, at(game, 'a').y - at(game, 'b').y) < 5;
  play(game, { a: still, b: toBall(game, 'b') }, near);
  let flying = 0;
  play(game, { a: still, b: () => [...toBall(game, 'b')(), true] }, () => {
    flying = Math.max(flying, Math.hypot(at(game, 'a').vx, at(game, 'a').vy));
    return flying > 12;
  }, 20);
  assert.notEqual(football(game).ball.holder, 'a');
});

test('carrying the ball makes you slower than whoever is chasing', () => {
  const game = setup(['a', 'b']);
  play(game, { a: toBall(game, 'a'), b: still }, () => football(game).ball.holder === 'a');
  press(game, 'a', 1); press(game, 'b', 0); game.tick();
  assert.ok(at(game, 'a').speed < at(game, 'b').speed);
});

test('if the player with the ball leaves, it is anyone’s', () => {
  const game = setup(['a', 'b', 'c']);
  play(game, { a: toBall(game, 'a'), b: still, c: still }, () => football(game).ball.holder === 'a');
  game.removePlayer('a');
  assert.equal(football(game).ball.holder, null);
});

test('the first team to five goals wins at once', () => {
  const game = setup(['a', 'b', 'c']);
  for (let i = 0; i < 5; i++) {
    assert.equal(game.finished, false);
    score(game, 'a', ['b', 'c']);
  }
  play(game, { a: still, b: still, c: still }, () => game.finished, seconds(4));
  assert.deepEqual(game.winners().sort(), ['a', 'c']);
});

test('if it is level when time runs out, the next goal wins', () => {
  const game = setup(['a', 'b']);
  assert.equal(game.extraTime(), true);
  score(game, 'b', ['a']);
  play(game, { a: still, b: still }, () => game.finished, seconds(4));
  assert.deepEqual(game.winners(), ['b']);
});

test('someone who is ahead when time runs out has won', () => {
  const game = setup(['a', 'b']);
  score(game, 'a', ['b']);
  assert.equal(game.extraTime(), false);
  assert.deepEqual(game.winners(), ['a']);
});

test('the goals get wider in extra time, and if nobody ever scores it is a draw', () => {
  const game = setup(['a', 'b']);
  game.extraTime();
  play(game, { a: still, b: still }, () => football(game).mouth > MOUTH + 2, seconds(20));
  play(game, { a: still, b: still }, () => game.finished, seconds(60));
  assert.deepEqual(game.winners(), []);
});

test('if a whole team leaves, the other one wins', () => {
  const game = setup(['a', 'b']);
  game.removePlayer('b');
  game.tick();
  assert.equal(game.finished, true);
  assert.deepEqual(game.winners(), ['a']);
});

test('you can practise alone, and goals don’t count', () => {
  const game = setup(['a'], { practice: true });
  let scored = false;
  play(game, { a: striker(game, 'a') }, () => { scored ||= football(game).ball.x > GRID_W; return scored; });
  play(game, { a: still }, () => football(game).ball.x === GRID_W / 2);
  assert.deepEqual(football(game).goals, [0, 0]);
  assert.equal(game.finished, false);
});
