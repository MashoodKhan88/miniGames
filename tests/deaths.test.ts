import { test } from 'node:test';
import assert from 'node:assert/strict';
import { whoDied } from '../client/src/game/deaths.ts';
import { HotPotato } from '../server/games/hotPotato.ts';
import { SumoBump } from '../server/games/sumoBump.ts';

test('whoever had the bomb when it went off has died', () => {
  const game = new HotPotato(() => 0);
  for (const [i, id] of ['a', 'b', 'c'].entries()) game.addPlayer(id, i);
  game.reset(false);
  game.changes();
  let out: string[] = [];
  for (let i = 0; i < 900; i++) {
    game.tick();
    const change = game.changes();
    const died = whoDied(out, change);
    out = change.out ?? out;
    if (died.length === 0) continue;
    assert.deepEqual(died, out);
    assert.equal(died.length, 1);
    return;
  }
  assert.fail('the bomb never went off');
});

test('someone who joins too late to play has not died', () => {
  const game = new SumoBump(() => 0);
  game.addPlayer('a', 0);
  game.addPlayer('b', 1);
  game.reset(false);
  for (let i = 0; i < 30; i++) game.tick();
  game.changes();
  game.addPlayer('late', 2);
  game.tick();
  const change = game.changes();
  assert.deepEqual(change.out, ['late']);
  assert.deepEqual(whoDied([], change), []);
});

test('being knocked is not dying, and nobody dies twice', () => {
  const players = [{ id: 'a', color: 3 }] as Parameters<typeof whoDied>[1]['players'];
  const tick = { tick: 1, frozen: false, tiles: [], players, out: ['a'] };
  assert.deepEqual(whoDied([], { ...tick, bursts: [{ x: 0, y: 0, color: 3, hit: true }] }), []);
  assert.deepEqual(whoDied([], { ...tick, bursts: [{ x: 0, y: 0, color: 3 }] }), ['a']);
  assert.deepEqual(whoDied(['a'], { ...tick, bursts: [{ x: 0, y: 0, color: 3 }] }), []);
});
