import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SumoBump } from '../server/games/sumoBump.ts';
import { GRID_H, GRID_W, seconds } from '../shared/constants.ts';
import type { Axis, Burst } from '../shared/protocol.ts';

function setup(ids: string[], { practice = false } = {}) {
  const game = new SumoBump(() => 0);
  ids.forEach((id, i) => game.addPlayer(id, i));
  game.reset(practice);
  return game;
}
const ticks = (game: SumoBump, n: number) => { for (let i = 0; i < n; i++) game.tick(); };
const at = (game: SumoBump, id: string) => game.snapshot().players.find((p) => p.id === id)!;
const out = (game: SumoBump) => game.snapshot().out!;
const ring = (game: SumoBump) => game.snapshot().ring!;
const fromMiddle = (p: { x: number; y: number }) => Math.hypot(p.x - GRID_W / 2, p.y - GRID_H / 2);
const gap = (game: SumoBump, a: string, b: string) => Math.hypot(at(game, a).x - at(game, b).x, at(game, a).y - at(game, b).y);
let seq = 0;
const press = (game: SumoBump, id: string, dx: Axis, dy: Axis = 0, dash = false) => game.input(id, [{ seq: ++seq, dx, dy, dash }]);

/** With two players, `a` starts on the right and `b` on the left. Walks `a` up close, then bumps. */
function bump(game: SumoBump, dash: boolean): Burst[] {
  const bursts: Burst[] = [];
  const step = (jump: boolean) => {
    press(game, 'a', -1, 0, jump); press(game, 'b', 0);
    game.tick();
    bursts.push(...game.changes().bursts ?? []);
  };
  while (gap(game, 'a', 'b') > 4) step(false);
  const before = at(game, 'b').x;
  for (let i = 0; i < 40 && at(game, 'b').x === before; i++) step(dash && i === 0);
  assert.notEqual(at(game, 'b').x, before, 'they touched');
  return bursts;
}
/** Lets go of the controls until everyone has stopped sliding */
const settle = (game: SumoBump) => { for (let i = 0; i < 40; i++) { press(game, 'a', 0); press(game, 'b', 0); game.tick(); } };

test('everyone starts on the ring with room between them', () => {
  for (const n of [2, 8]) {
    const game = setup(Array.from({ length: n }, (_, i) => `p${i}`));
    const { players } = game.snapshot();
    for (const p of players) assert.ok(fromMiddle(p) < ring(game) - 2);
    for (const p of players) for (const q of players) if (p !== q) assert.ok(Math.hypot(p.x - q.x, p.y - q.y) > 3);
  }
});

test('the ring is bigger for more players', () => {
  assert.ok(ring(setup(['a', 'b', 'c', 'd', 'e'])) > ring(setup(['a', 'b'])));
});

test('a dash sends someone flying while the attacker stays put', () => {
  const game = setup(['a', 'b'], { practice: true });
  // Measured in the middle, so nobody leaves the ring
  for (let i = 0; i < 12; i++) { press(game, 'b', 1); press(game, 'a', 0); game.tick(); }
  const hits = bump(game, true);
  const [a, b] = [at(game, 'a').x, at(game, 'b').x];
  assert.equal(at(game, 'a').dashTicks, 0, 'the hit ends the dash');
  settle(game);
  assert.ok(b - at(game, 'b').x > 4, `b flew ${b - at(game, 'b').x}`);
  assert.ok(Math.abs(at(game, 'a').x - a) < 2);
  assert.deepEqual(hits.map((h) => h.hit), [true]);
});

test('walking into someone bounces you both back a little', () => {
  const game = setup(['a', 'b'], { practice: true });
  const hits = bump(game, false);
  const [a, b] = [at(game, 'a').x, at(game, 'b').x];
  settle(game);
  const [backA, backB] = [at(game, 'a').x - a, b - at(game, 'b').x];
  assert.ok(backA > 0.5 && backA < 3 && backB > 0.5 && backB < 3);
  assert.deepEqual(hits, [], 'no big effect for a small bump');
});

test('someone knocked over the edge is out, and the last one on the ring wins', () => {
  const game = setup(['a', 'b']);
  bump(game, true);
  settle(game);
  assert.deepEqual(out(game), ['b']);
  assert.deepEqual(game.scores(), { a: 2, b: 0 });
  assert.equal(game.finished, false, 'there is a moment to see it');
  const size = ring(game);
  for (let i = 0; i < seconds(3); i++) { press(game, 'a', 1); game.tick(); }
  assert.equal(game.finished, true);
  assert.deepEqual(out(game), ['b'], 'the winner cannot fall afterwards');
  assert.equal(ring(game), size, 'and the ring stops shrinking');
});

test('someone whose controls have stopped can still be knocked off', () => {
  const game = setup(['a', 'b']);
  while (gap(game, 'a', 'b') > 4) { press(game, 'a', -1); game.tick(); }
  press(game, 'a', -1, 0, true);
  for (let i = 0; i < seconds(1.5); i++) { press(game, 'a', out(game).length || i > 8 ? 0 : -1); game.tick(); }
  assert.deepEqual(out(game), ['b']);
});

test('walking off the edge puts you out too', () => {
  const game = setup(['a', 'b', 'c']);
  for (let i = 0; i < seconds(1.5); i++) { press(game, 'a', 1); game.tick(); }
  assert.deepEqual(out(game), ['a']);
});

test('the ring shrinks during a round, so it always ends', () => {
  const game = setup(['a', 'b', 'c']);
  const size = ring(game);
  ticks(game, seconds(3));
  assert.equal(ring(game), size, 'not straight away');
  ticks(game, seconds(20));
  assert.ok(ring(game) < size - 2);
  let n = 0;
  while (!game.finished) { game.tick(); assert.ok(++n < seconds(60), 'never ended'); }
  const { a, b, c } = game.scores();
  assert.ok(a! > 0 && a === b && b === c, 'nobody moved, so they fell together and tie');
});

test('nothing happens while frozen', () => {
  const game = setup(['a', 'b']);
  game.setFrozen(true);
  const size = ring(game);
  ticks(game, seconds(20));
  assert.equal(ring(game), size);
  assert.deepEqual(out(game), []);
});

test('warm-up is practice: the ring stays whole and you are put back on it', () => {
  const game = setup(['a'], { practice: true });
  const size = ring(game);
  let fell = false;
  for (let i = 0; i < seconds(30); i++) { press(game, 'a', 1); game.tick(); fell ||= (game.changes().bursts ?? []).length > 0; }
  assert.ok(fell);
  assert.ok(fromMiddle(at(game, 'a')) < size + 1);
  assert.deepEqual(out(game), []);
  assert.equal(ring(game), size);
  assert.equal(game.finished, false);
});

test('players who are out pass through everyone', () => {
  const game = setup(['a', 'b', 'c']);
  for (let i = 0; i < seconds(1.5); i++) { press(game, 'a', 1); game.tick(); }
  assert.deepEqual(out(game), ['a']);
  const before = [at(game, 'b'), at(game, 'c')].map((p) => [p.x, p.y]);
  for (let i = 0; i < seconds(2); i++) { press(game, 'a', -1, i % 2 ? 1 : 0); game.tick(); }
  for (let i = 0; i < seconds(1); i++) { press(game, 'a', 0, -1); game.tick(); }
  assert.deepEqual([at(game, 'b'), at(game, 'c')].map((p) => [p.x, p.y]), before);
});

test('a new round puts everybody back, standing still', () => {
  const game = setup(['a', 'b']);
  const start = at(game, 'b').x;
  bump(game, true);
  game.addPlayer('late', 2);
  assert.ok(out(game).includes('late'));
  game.reset(false);
  assert.deepEqual(out(game), []);
  assert.deepEqual([at(game, 'b').vx, at(game, 'b').vy], [0, 0]);
  assert.ok(Math.abs(at(game, 'b').x - start) < 5);
});
