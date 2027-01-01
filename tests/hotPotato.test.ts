import { test } from 'node:test';
import assert from 'node:assert/strict';
import { HotPotato } from '../server/games/hotPotato.ts';
import { seconds } from '../shared/constants.ts';
import type { Axis } from '../shared/protocol.ts';

/** A game where chance always picks the first option and the shortest fuse */
function setup(ids: string[], { practice = false, random = (): number => 0 } = {}) {
  const game = new HotPotato(random);
  ids.forEach((id, i) => game.addPlayer(id, i));
  game.reset(practice);
  return game;
}
const ticks = (game: HotPotato, n: number) => { for (let i = 0; i < n; i++) game.tick(); };
const potato = (game: HotPotato) => game.snapshot().potato!;
const at = (game: HotPotato, id: string) => game.snapshot().players.find((p) => p.id === id)!;
function until(game: HotPotato, check: () => boolean, limit = 2000) {
  let n = 0;
  for (; !check(); n++) { assert.ok(n < limit, 'never happened'); game.tick(); }
  return n;
}
let seq = 0;
function walk(game: HotPotato, id: string, dx: Axis, dy: Axis) {
  game.input(id, [{ seq: ++seq, dx, dy, dash: false }]);
  game.tick();
}
const giveOut = (game: HotPotato) => until(game, () => potato(game).holder !== null);

test('somebody is handed the bomb shortly after the start', () => {
  const game = setup(['a', 'b']);
  assert.equal(potato(game).holder, null);
  const wait = giveOut(game);
  assert.equal(potato(game).holder, 'a');
  assert.ok(wait >= 30 && wait <= 60);
});

test('touching someone passes the bomb, and it cannot bounce straight back', () => {
  const game = setup(['a', 'b']);
  giveOut(game);
  for (let i = 0; i < 200 && potato(game).holder === 'a'; i++) walk(game, 'b', 1, 0);
  assert.equal(potato(game).holder, 'b');
  assert.ok(Math.abs(at(game, 'a').x - at(game, 'b').x) < 1.8);
  ticks(game, 19);
  assert.equal(potato(game).holder, 'b', 'still touching, but too soon');
  ticks(game, 5);
  assert.equal(potato(game).holder, 'a');
});

test('whoever holds the bomb runs 20% faster', () => {
  const game = setup(['a', 'b']);
  giveOut(game);
  const [a, b] = [at(game, 'a').x, at(game, 'b').x];
  for (let i = 0; i < 10; i++) {
    game.input('a', [{ seq: ++seq, dx: -1, dy: 0, dash: false }]);
    game.input('b', [{ seq: ++seq, dx: 1, dy: 0, dash: false }]);
    game.tick();
  }
  assert.ok(Math.abs((a - at(game, 'a').x) / (at(game, 'b').x - b) - 1.2) < 1e-9);
});

test('when it goes off the holder is out, and the last one left wins', () => {
  const game = setup(['a', 'b', 'c']);
  giveOut(game);
  until(game, () => potato(game).out.length === 1);
  assert.deepEqual(potato(game).out, ['a']);
  assert.equal(potato(game).holder, null);
  assert.equal(game.changes().bursts!.length, 1);
  assert.equal(game.finished, false);
  until(game, () => potato(game).out.length === 2);
  assert.deepEqual(potato(game).out, ['a', 'b']);
  const { a, b, c } = game.scores();
  assert.ok(c! > b! && b! > a!);
  assert.equal(c, game.maxScore);
  assert.equal(game.finished, false, 'a moment to see the explosion');
  until(game, () => game.finished, 60);
});

test('players who are out cannot be given the bomb', () => {
  const game = setup(['a', 'b', 'c']);
  until(game, () => potato(game).out.length === 1);
  giveOut(game);
  assert.equal(potato(game).holder, 'b');
  for (let i = 0; i < 60; i++) {
    const [a, b] = [at(game, 'a'), at(game, 'b')];
    walk(game, 'a', Math.sign(Math.round(b.x - a.x)) as Axis, Math.sign(Math.round(b.y - a.y)) as Axis);
    assert.equal(potato(game).holder, 'b');
  }
});

test('in practice the bomb goes off but nobody is out', () => {
  const game = setup(['a', 'b'], { practice: true });
  let bursts = 0;
  for (let i = 0; i < 1500; i++) { game.tick(); bursts += game.changes().bursts?.length ?? 0; }
  assert.ok(bursts >= 2);
  assert.deepEqual(potato(game).out, []);
  assert.equal(game.finished, false);
});

test('on your own there is no bomb', () => {
  const game = setup(['a'], { practice: true });
  ticks(game, 1000);
  assert.equal(potato(game).holder, null);
});

test('arriving mid-round means watching until the next one', () => {
  const game = setup(['a', 'b']);
  game.addPlayer('early', 2);
  assert.deepEqual(potato(game).out, [], 'before it starts there is still time');
  game.tick();
  game.addPlayer('late', 3);
  assert.deepEqual(potato(game).out, ['late']);
  game.reset(true);
  assert.deepEqual(potato(game).out, []);
});

test('if the holder leaves, someone else gets the bomb', () => {
  const game = setup(['a', 'b', 'c']);
  giveOut(game);
  game.removePlayer('a');
  assert.equal(potato(game).holder, null);
  giveOut(game);
  assert.equal(potato(game).holder, 'b');
});

test('if everyone else leaves, the one who stayed wins', () => {
  const game = setup(['a', 'b']);
  ticks(game, 10);
  game.removePlayer('a');
  until(game, () => game.finished, 60);
  assert.ok(game.scores().b! > 0);
  assert.equal(game.scores().b, game.maxScore);
});

test('nothing happens while frozen', () => {
  const game = setup(['a', 'b']);
  game.setFrozen(true);
  ticks(game, 1000);
  assert.equal(potato(game).holder, null);
  assert.equal(game.finished, false);
});

test('the bomb hints that time is short without giving the moment away', () => {
  const game = setup(['a', 'b']);
  giveOut(game);
  const stages = new Set<number>();
  until(game, () => { const p = potato(game); if (p.holder) stages.add(p.stage); return p.out.length === 1; });
  assert.deepEqual([...stages], [0, 1, 2]);
  assert.deepEqual(Object.keys(potato(game)).sort(), ['holder', 'out', 'stage']);
});

test('even with 8 players a round is over within two minutes', () => {
  for (let run = 0; run < 20; run++) {
    const game = setup(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'], { random: Math.random });
    let n = 0;
    while (!game.finished) { game.tick(); assert.ok(++n < seconds(120), 'too long'); }
  }
});
