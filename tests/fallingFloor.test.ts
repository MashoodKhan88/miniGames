import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FallingFloor } from '../server/games/fallingFloor.ts';
import { CRACKED, GONE, GRID_H, GRID_W, seconds, SHAKING, SLAB } from '../shared/constants.ts';
import type { Axis } from '../shared/protocol.ts';

function setup(ids: string[], { practice = false } = {}) {
  const game = new FallingFloor(() => 0);
  ids.forEach((id, i) => game.addPlayer(id, i));
  game.reset(practice);
  return game;
}
const ticks = (game: FallingFloor, n: number) => { for (let i = 0; i < n; i++) game.tick(); };
const at = (game: FallingFloor, id: string) => game.snapshot().players.find((p) => p.id === id)!;
const out = (game: FallingFloor) => game.snapshot().out!;
const tile = (game: FallingFloor, x: number, y: number) => game.snapshot().floor[Math.floor(y) * GRID_W + Math.floor(x)];
const count = (game: FallingFloor, value: number) => game.snapshot().floor.filter((t) => t === value).length;
let seq = 0;
const press = (game: FallingFloor, id: string, dx: Axis, dy: Axis, dash = false) =>
  game.input(id, [{ seq: ++seq, dx, dy, dash }]);
function walk(game: FallingFloor, id: string, dx: Axis, dy: Axis, n: number) {
  for (let i = 0; i < n; i++) { press(game, id, dx, dy); game.tick(); }
}

test('slabs cover the floor exactly', () => {
  assert.equal(GRID_W % SLAB, 0);
  assert.equal(GRID_H % SLAB, 0);
});

test('stepping on a slab cracks the whole slab, and it holds once you move on', () => {
  const game = setup(['a', 'b', 'c']);
  const { x, y } = at(game, 'a');
  game.tick();
  assert.equal(tile(game, x, y), CRACKED);
  assert.equal(count(game, CRACKED), 3 * SLAB * SLAB);
  walk(game, 'a', -1, 0, seconds(1));
  assert.equal(tile(game, x, y), CRACKED);
});

test('staying on a slab makes it shake, then fall', () => {
  const game = setup(['a', 'b', 'c']);
  const { x, y } = at(game, 'a');
  ticks(game, seconds(0.5));
  assert.equal(tile(game, x, y), CRACKED);
  ticks(game, seconds(0.5));
  assert.equal(tile(game, x, y), SHAKING, 'there is a warning');
  ticks(game, seconds(0.5));
  assert.equal(tile(game, x, y), GONE);
  assert.equal(count(game, GONE), 3 * SLAB * SLAB);
});

test('stepping on a cracked slab again makes it fall', () => {
  const game = setup(['a', 'b', 'c']);
  const { x, y } = at(game, 'a');
  walk(game, 'a', -1, 0, 8);
  walk(game, 'a', 1, 0, 8);
  assert.equal(tile(game, x, y), SHAKING);
  walk(game, 'a', -1, 0, seconds(0.8));
  assert.equal(tile(game, x, y), GONE);
});

test('only changed tiles are sent', () => {
  const game = setup(['a', 'b']);
  game.changes();
  game.tick();
  assert.equal(game.changes().tiles.length, 2 * 2 * SLAB * SLAB);
  game.tick();
  assert.deepEqual(game.changes().tiles, []);
});

test('standing still drops you; running over solid floor does not', () => {
  const game = setup(['a', 'b', 'c']);
  walk(game, 'a', -1, 0, seconds(2));
  assert.deepEqual(new Set(out(game)), new Set(['b', 'c']));
});

test('a fall is shown where it happened', () => {
  const game = setup(['a', 'b', 'c']);
  const { x, y } = at(game, 'b');
  const falls = [];
  for (let i = 0; i < seconds(2); i++) { press(game, 'a', -1, 0); game.tick(); falls.push(...game.changes().bursts ?? []); }
  assert.ok(falls.some((f) => f.color === 1 && f.x === x && f.y === y));
});

/** `a` makes the first slab fall, waits just beside it, then goes back across */
function crossGap(dash: boolean) {
  const game = setup(['a', 'b', 'c']);
  const { x: start, y } = at(game, 'a');
  const others = () => { press(game, 'b', 1, 0); press(game, 'c', 1, 0); };
  const move = (dx: Axis, n: number, jump = false) => {
    for (let i = 0; i < n; i++) { others(); press(game, 'a', dx, 0, jump && i === 0); game.tick(); }
  };
  move(-1, 8);
  move(1, 8);
  move(-1, 10);
  for (let i = 0; i < 20 && tile(game, start, y) !== GONE; i++) move(0, 1);
  assert.equal(tile(game, start, y), GONE);
  assert.deepEqual(out(game), []);
  move(1, 12, dash);
  return game;
}

test('walking into a gap drops you, but a dash jumps over it', () => {
  assert.ok(out(crossGap(false)).includes('a'));
  const game = crossGap(true);
  assert.ok(!out(game).includes('a'));
});

test('a dash does not crack the slabs it passes over', () => {
  const game = setup(['a', 'b', 'c']);
  const { x, y } = at(game, 'a');
  press(game, 'a', -1, 0, true);
  game.tick();
  walk(game, 'a', 0, 0, 5);
  const landed = at(game, 'a');
  assert.ok(x - landed.x > SLAB);
  assert.equal(tile(game, landed.x, y), CRACKED);
  assert.equal(count(game, CRACKED), 3 * SLAB * SLAB, 'only where a landed, b and c');
});

test('someone whose controls stop in mid-dash does not hover for ever', () => {
  const game = setup(['a', 'b', 'c']);
  press(game, 'a', -1, 0, true);
  for (let i = 0; i < seconds(2.5); i++) { press(game, 'b', 1, 0); press(game, 'c', 1, 0); game.tick(); }
  assert.deepEqual(out(game), ['a']);
});

test('players who are out do not crack anything', () => {
  const game = setup(['a', 'b', 'c']);
  const b = at(game, 'b');
  for (let i = 0; i < seconds(1.6); i++) { press(game, 'a', -1, 0); press(game, 'c', 1, 0); game.tick(); }
  assert.deepEqual(out(game), ['b']);
  for (let i = 0; i < 12; i++) { press(game, 'b', -1, 0); game.tick(); }
  const ghost = at(game, 'b');
  assert.ok(b.x - ghost.x > SLAB, 'they can still move');
  assert.equal(tile(game, ghost.x, ghost.y), 0);
});

test('the last one standing wins, and cannot fall afterwards', () => {
  const game = setup(['a', 'b']);
  walk(game, 'a', -1, 0, seconds(1.6));
  assert.deepEqual(out(game), ['b']);
  assert.deepEqual(game.scores(), { a: 2, b: 0 });
  assert.equal(game.maxScore, 2);
  assert.equal(game.finished, false, 'there is a moment to see it');
  ticks(game, seconds(3));
  assert.equal(game.finished, true);
  assert.deepEqual(out(game), ['b']);
});

test('the last players falling together share first place', () => {
  const game = setup(['a', 'b', 'c']);
  ticks(game, seconds(2));
  assert.equal(out(game).length, 3);
  const { a, b, c } = game.scores();
  assert.ok(a! > 0 && a === b && b === c && a === game.maxScore);
  ticks(game, seconds(2));
  assert.equal(game.finished, true);
});

test('warm-up is practice: you are put back on solid floor, which grows back', () => {
  const game = setup(['a'], { practice: true });
  const { x, y } = at(game, 'a');
  for (let i = 0; i < seconds(2) && at(game, 'a').x === x; i++) game.tick();
  const back = at(game, 'a');
  assert.ok(back.x !== x || back.y !== y);
  assert.notEqual(tile(game, back.x, back.y), GONE);
  assert.deepEqual(out(game), []);
  ticks(game, seconds(4));
  assert.notEqual(tile(game, x, y), GONE, 'grown back');
  ticks(game, seconds(30));
  assert.equal(game.finished, false);
  assert.ok(count(game, GONE) < GRID_W * GRID_H / 4);
});

test('nothing cracks while frozen', () => {
  const game = setup(['a', 'b']);
  game.setFrozen(true);
  ticks(game, seconds(3));
  assert.equal(count(game, 0), GRID_W * GRID_H);
});

test('a new round starts with a whole floor and everybody in', () => {
  const game = setup(['a', 'b']);
  ticks(game, seconds(3));
  game.reset(false);
  assert.equal(count(game, 0), GRID_W * GRID_H);
  assert.deepEqual(out(game), []);
  assert.equal(game.finished, false);
});

test('someone who joins mid-round watches until the next one', () => {
  const game = setup(['a', 'b']);
  game.tick();
  game.addPlayer('c', 2);
  assert.deepEqual(out(game), ['c']);
  assert.equal(game.scores().c, 0);
  game.reset(false);
  assert.deepEqual(out(game), []);
});

test('leaving can decide the round', () => {
  const game = setup(['a', 'b']);
  game.tick();
  game.removePlayer('b');
  ticks(game, seconds(3));
  assert.equal(game.finished, true);
  assert.deepEqual(game.scores(), { a: 1 });
});
