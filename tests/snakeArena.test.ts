import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnakeArena } from '../server/games/snakeArena.ts';
import { GRID_H, GRID_W, PLAYER_RADIUS, seconds } from '../shared/constants.ts';
import type { Axis, Burst } from '../shared/protocol.ts';

/** With this "random", there is only ever one dot, and it always comes back in the same place. */
const ONE_DOT = () => 0;

function setup(ids: string[], { practice = false, random = ONE_DOT } = {}) {
  const game = new SnakeArena(random);
  ids.forEach((id, i) => game.addPlayer(id, i));
  game.reset(practice);
  return game;
}
type Point = { x: number; y: number };
const at = (game: SnakeArena, id: string) => game.snapshot().players.find((p) => p.id === id)!;
const out = (game: SnakeArena) => game.snapshot().out!;
const long = (game: SnakeArena, id: string) => game.snapshot().lengths![id]!;
const body = (game: SnakeArena, id: string): Point[] => {
  const flat = game.snapshot().bodies![id] ?? [];
  return flat.flatMap((x, i) => (i % 2 === 0 ? [{ x, y: flat[i + 1]! }] : []));
};
const dots = (game: SnakeArena): Point[] =>
  game.snapshot().floor.flatMap((v, i) => (v ? [{ x: (i % GRID_W) + 0.5, y: Math.floor(i / GRID_W) + 0.5 }] : []));
const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

let seq = 0;
const press = (game: SnakeArena, id: string, dx: Axis, dy: Axis, dash = false) => game.input(id, [{ seq: ++seq, dx, dy, dash }]);
/** Steers towards a point, as well as eight directions allow */
function steer(game: SnakeArena, id: string, to: Point): void {
  const me = at(game, id);
  const turn = Math.round(Math.atan2(to.y - me.y, to.x - me.x) / (Math.PI / 4)) * (Math.PI / 4);
  press(game, id, Math.round(Math.cos(turn)) as Axis, Math.round(Math.sin(turn)) as Axis);
}
/** Goes round and round on the spot */
function circle(game: SnakeArena, id: string): void {
  const { fx, fy } = at(game, id);
  press(game, id, Math.round(-fy) as Axis, Math.round(fx) as Axis);
}
/** Plays until `done`, and returns what burst on the way */
function play(game: SnakeArena, controls: () => void, done: () => boolean, limit = seconds(60)): Burst[] {
  const bursts: Burst[] = [];
  for (let i = 0; i < limit; i++) {
    if (done()) return bursts;
    controls();
    game.tick();
    bursts.push(...game.changes().bursts ?? []);
  }
  assert.fail('it never happened');
}
const eat = (game: SnakeArena, id: string, others: string[], length: number) => play(game, () => {
  steer(game, id, dots(game)[0] ?? { x: GRID_W / 2, y: GRID_H / 2 });
  for (const other of others) circle(game, other);
}, () => long(game, id) >= length);

test('everyone starts as a snake of the same length, clear of the others and the hedge', () => {
  for (const n of [2, 8]) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const game = setup(ids);
    for (const id of ids) {
      assert.equal(long(game, id), long(game, 'p0'));
      assert.ok(body(game, id).length > 2);
      for (const p of body(game, id)) {
        assert.ok(p.x > 1 && p.x < GRID_W - 1 && p.y > 1 && p.y < GRID_H - 1);
        for (const other of ids) if (other !== id) for (const q of body(game, other)) assert.ok(gap(p, q) > 2);
      }
    }
  }
});

test('a snake keeps going when you let go of the controls', () => {
  const game = setup(['a', 'b']);
  const before = at(game, 'a');
  for (let i = 0; i < 10; i++) { press(game, 'a', 0, 0); press(game, 'b', 0, 0); game.tick(); }
  assert.ok(gap(before, at(game, 'a')) > 1.5);
});

test('nobody moves during the countdown', () => {
  const game = setup(['a', 'b']);
  game.setFrozen(true);
  const before = at(game, 'a');
  for (let i = 0; i < 10; i++) { press(game, 'a', 1, 0); game.tick(); }
  assert.equal(gap(before, at(game, 'a')), 0);
  assert.equal(game.finished, false);
});

test('the body follows the head and is as long as it should be', () => {
  const game = setup(['a', 'b']);
  for (let i = 0; i < 60; i++) { circle(game, 'a'); circle(game, 'b'); game.tick(); }
  const points = body(game, 'a');
  assert.ok(gap(points[0]!, at(game, 'a')) < 0.02);
  const length = points.slice(1).reduce((sum, p, i) => sum + gap(p, points[i]!), 0);
  assert.ok(Math.abs(length - long(game, 'a')) < 0.2, `${length}`);
});

test('eating a dot makes you longer, and the dot is gone', () => {
  const spread = [0.9, 0.2, 0.1, 0.3, 0.8, 0.5, 0.6, 0.7, 0.4];
  let i = 0;
  const game = setup(['a', 'b'], { random: () => spread[i++ % spread.length]! });
  const before = long(game, 'a');
  const target = dots(game).sort((p, q) => gap(p, at(game, 'a')) - gap(q, at(game, 'a')))[0]!;
  play(game, () => { steer(game, 'a', target); circle(game, 'b'); }, () => gap(at(game, 'a'), target) < 1);
  assert.ok(long(game, 'a') > before);
  assert.ok(!dots(game).some((d) => gap(d, target) === 0));
  assert.equal(long(game, 'b'), before);
});

test('dots keep appearing, away from the hedge, and more of them for more players', () => {
  const count = (n: number) => {
    const game = setup(Array.from({ length: n }, (_, i) => `p${i}`), { random: Math.random, practice: true });
    for (let i = 0; i < seconds(5); i++) game.tick();
    for (const { x, y } of dots(game)) assert.ok(x > 2 && x < GRID_W - 2 && y > 2 && y < GRID_H - 2);
    return dots(game).length;
  };
  const few = count(2);
  assert.ok(few > 15);
  assert.ok(count(8) > few);
});

test('running into the hedge puts you out, and leaves dots where your body was', () => {
  const game = setup(['a', 'b']);
  const bursts = play(game, () => { press(game, 'a', 1, 0); circle(game, 'b'); }, () => out(game).length > 0);
  assert.deepEqual(out(game), ['a']);
  assert.equal(bursts.length, 1);
  assert.equal(body(game, 'a').length, 0);
  assert.ok(dots(game).filter((d) => d.x > GRID_W - 12).length >= 3);
  assert.equal(game.finished, false, 'there is a moment to see it');
  for (let i = 0; i < seconds(2); i++) { circle(game, 'b'); game.tick(); }
  assert.equal(game.finished, true);
  assert.ok(game.scores().b! > game.scores().a!);
  assert.equal(game.scores().b, game.maxScore);
});

test('brushing the hedge for an instant is forgiven', () => {
  const game = setup(['a', 'b']);
  play(game, () => { press(game, 'a', 1, 0); circle(game, 'b'); }, () => at(game, 'a').x >= GRID_W - PLAYER_RADIUS);
  for (let i = 0; i < 30; i++) { press(game, 'a', -1, 0); circle(game, 'b'); game.tick(); }
  // Turning right round takes too long, but turning along it does not
  const along = setup(['a', 'b']);
  play(along, () => { press(along, 'a', 1, 1); circle(along, 'b'); }, () => at(along, 'a').x >= GRID_W - PLAYER_RADIUS);
  for (let i = 0; i < 30; i++) { press(along, 'a', -1, 1); circle(along, 'b'); along.tick(); }
  assert.deepEqual(out(along), []);
});

test('running into someone’s body puts you out, not them', () => {
  const game = setup(['a', 'b']);
  // b lies along a straight line, and a comes at the middle of it from the side
  play(game, () => {
    press(game, 'b', 1, 0);
    steer(game, 'a', body(game, 'b')[Math.floor(body(game, 'b').length * 0.6)]!);
  }, () => out(game).length > 0);
  assert.deepEqual(out(game), ['a']);
});

test('a snake that catches up after a lag spike can’t skip over a body', () => {
  const game = setup(['a', 'b']);
  // a's messages stop arriving just before it gets to b
  play(game, () => { press(game, 'b', 1, 0); steer(game, 'a', body(game, 'b').at(-1)!); },
    () => body(game, 'b').some((p) => gap(p, at(game, 'a')) < 2.2));
  for (let i = 0; i < 8; i++) { press(game, 'b', 0, 0); game.tick(); }
  const me = at(game, 'a');
  const near = body(game, 'b').reduce((best, p) => (gap(p, me) < gap(best, me) ? p : best));
  const turn = Math.round(Math.atan2(near.y - me.y, near.x - me.x) / (Math.PI / 4)) * (Math.PI / 4);
  const inputs = Array.from({ length: 9 }, (_, i) => ({
    seq: ++seq, dx: Math.round(Math.cos(turn)) as Axis, dy: Math.round(Math.sin(turn)) as Axis, dash: i === 0,
  }));
  game.input('a', inputs);
  press(game, 'b', 0, 0);
  game.tick();
  assert.deepEqual(out(game), ['a']);
});

const headOn = (game: SnakeArena) => play(game, () => {
  steer(game, 'a', at(game, 'b'));
  steer(game, 'b', at(game, 'a'));
}, () => out(game).length > 0);

test('in a head-on crash between equals, both are out and it is a tie', () => {
  const game = setup(['a', 'b']);
  headOn(game);
  assert.deepEqual(out(game).sort(), ['a', 'b']);
  assert.equal(game.scores().a, game.maxScore);
  assert.equal(game.scores().b, game.maxScore);
});

test('in a head-on crash, the longer snake survives', () => {
  const game = setup(['a', 'b']);
  eat(game, 'a', ['b'], long(game, 'b') + 1);
  headOn(game);
  assert.deepEqual(out(game), ['b']);
});

test('you can cross your own body', () => {
  const game = setup(['a', 'b']);
  eat(game, 'a', ['b'], 14);
  for (let i = 0; i < seconds(1); i++) { steer(game, 'a', { x: GRID_W / 2, y: GRID_H / 2 }); circle(game, 'b'); game.tick(); }
  for (let i = 0; i < seconds(4); i++) { circle(game, 'a'); circle(game, 'b'); game.tick(); }
  const [head, ...rest] = body(game, 'a');
  assert.ok(rest.slice(20).some((p) => gap(p, head!) < 1), 'it did cross');
  assert.deepEqual(out(game), []);
});

test('while several are still in, the longest is ahead, and anyone in is ahead of anyone out', () => {
  const game = setup(['a', 'b', 'c']);
  play(game, () => { press(game, 'a', 1, 0); circle(game, 'b'); circle(game, 'c'); }, () => out(game).includes('a'));
  assert.equal(game.scores().b, game.scores().c);
  assert.equal(game.scores().b, game.maxScore);
  play(game, () => {
    steer(game, 'c', dots(game).sort((p, q) => gap(p, at(game, 'c')) - gap(q, at(game, 'c')))[0]!);
    circle(game, 'b');
  }, () => long(game, 'c') > long(game, 'b'));
  const { a, b, c } = game.scores();
  assert.ok(c! > b! && b! > a!);
  assert.equal(c, game.maxScore);
  assert.equal(game.timed, true);
  assert.equal(game.finished, false);
});

test('in practice you start again instead of going out, and everyone is sent the new body', () => {
  const game = setup(['a', 'b'], { practice: true });
  let sent: Record<string, number[]> | undefined;
  for (let i = 0; i < seconds(10) && !sent; i++) {
    press(game, 'a', 1, 0); circle(game, 'b');
    game.tick();
    sent = game.changes().bodies;
  }
  assert.deepEqual(Object.keys(sent!), ['a']);
  assert.deepEqual(out(game), []);
  assert.ok(at(game, 'a').x < GRID_W - 3);
});

test('in practice, someone who has gone away doesn’t crash over and over', () => {
  const game = setup(['a', 'b'], { practice: true });
  for (let i = 0; i < seconds(20); i++) { circle(game, 'b'); game.tick(); assert.equal(game.changes().bodies, undefined); }
});

test('someone who stops responding in a round runs into the hedge, so it can end', () => {
  const game = setup(['a', 'b']);
  play(game, () => circle(game, 'b'), () => out(game).includes('a'));
});

test('someone who joins too late to play is out, with no body', () => {
  const game = setup(['a', 'b']);
  game.tick();
  game.addPlayer('c', 2);
  assert.deepEqual(out(game), ['c']);
  assert.equal(body(game, 'c').length, 0);
  assert.equal(long(game, 'c'), undefined);
});

test('if everyone else leaves, the last one wins', () => {
  const game = setup(['a', 'b']);
  game.tick();
  game.removePlayer('b');
  for (let i = 0; i < seconds(2); i++) { circle(game, 'a'); game.tick(); }
  assert.equal(game.finished, true);
  assert.equal(game.snapshot().bodies!.b, undefined);
});

test('lengths are only sent when they change', () => {
  const game = setup(['a', 'b']);
  game.tick();
  assert.ok(game.changes().lengths);
  game.tick();
  assert.equal(game.changes().lengths, undefined);
});
