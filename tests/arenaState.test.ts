import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MiniFootball } from '../server/games/miniFootball.ts';
import { SumoBump } from '../server/games/sumoBump.ts';
import { ArenaState } from '../client/src/game/arenaState.ts';
import { PaintArena } from '../server/games/paintArena.ts';
import { GRID_W, TICK_MS } from '../shared/constants.ts';
import { createMover } from '../shared/movement.ts';
import type { Axis, GameTick, Input } from '../shared/protocol.ts';

function setup() {
  const game = new PaintArena();
  game.addPlayer('me', 0);
  game.addPlayer('other', 1);
  game.reset();
  game.changes();
  const state = new ArenaState('me');
  state.applySnapshot(game.snapshot(), 0);
  return { game, state };
}
const find = (state: ArenaState, id: string, now: number, alpha = 1) =>
  state.view(now, alpha).find((p) => p.id === id)!;
const pos = (p: { x: number; y: number }) => ({ x: p.x, y: p.y });

test('with lag both ways, prediction lands exactly where the server does', () => {
  const { game, state } = setup();
  const LAG = 5;
  const toServer: Input[] = [];
  const toClient: GameTick[] = [];
  const predicted = new Map<number, object>();
  let checked = 0;

  for (let i = 0; i < 300; i++) {
    const dx = ([1, 0, -1, -1] as Axis[])[Math.floor(i / 17) % 4]!;
    const dy = ([0, 1, -1] as Axis[])[Math.floor(i / 23) % 3]!;
    const input = state.step(dx, dy, i % 40 === 0);
    toServer.push(input);
    predicted.set(input.seq, pos(find(state, 'me', i * TICK_MS)));

    if (i >= LAG) game.input('me', [toServer[i - LAG]!]);
    game.tick();
    toClient.push(game.changes());

    if (i >= LAG) {
      const before = pos(find(state, 'me', i * TICK_MS));
      const tick = toClient[i - LAG]!;
      state.applyTick(tick, i * TICK_MS);
      assert.deepEqual(pos(find(state, 'me', i * TICK_MS)), before, 'a correct prediction is not disturbed');
      const frame = tick.players.find((p) => p.id === 'me')!;
      if (frame.lastSeq > 0) {
        assert.deepEqual(pos(frame), predicted.get(frame.lastSeq));
        checked++;
      }
    }
  }
  assert.ok(checked > 250);
});

test('when the server disagrees, the server wins without a visible jump', () => {
  const { game, state } = setup();
  const before = pos(find(state, 'me', 0));
  game.tick();
  const tick = game.changes();
  const frame = tick.players.find((p) => p.id === 'me')!;
  frame.x = before.x - 1;
  state.applyTick(tick, 0);
  assert.ok(Math.abs(find(state, 'me', 0).x - before.x) < 1e-9, 'still drawn where it was');
  for (let i = 0; i < 30; i++) state.step(0, 0, false);
  assert.ok(Math.abs(find(state, 'me', 0).x - frame.x) < 0.01, 'has eased to the server position');
});

test('your own movement is drawn smoothly between ticks', () => {
  const { state } = setup();
  const start = find(state, 'me', 0).x;
  state.step(-1, 0, false);
  const half = find(state, 'me', 0, 0.5).x;
  const end = find(state, 'me', 0, 1).x;
  assert.ok(Math.abs(half - (start + end) / 2) < 1e-9);
  assert.ok(end < start);
});

test('nobody moves while the game is frozen', () => {
  const { game, state } = setup();
  game.setFrozen(true);
  state.applySnapshot(game.snapshot(), 0);
  const before = pos(find(state, 'me', 0));
  state.step(1, 0, true);
  assert.deepEqual(pos(find(state, 'me', 0)), before);
});

test('other players are drawn between two known positions', () => {
  const { game, state } = setup();
  const xs: number[] = [];
  for (let i = 1; i <= 10; i++) {
    game.input('other', [{ seq: i, dx: 1, dy: 0, dash: false }]);
    game.tick();
    const tick = game.changes();
    xs.push(tick.players.find((p) => p.id === 'other')!.x);
    state.applyTick(tick, i * TICK_MS);
  }
  // Drawn 100 ms (3 ticks) behind tick 10, plus half a tick
  const x = find(state, 'other', 10.5 * TICK_MS).x;
  assert.ok(Math.abs(x - (xs[6]! + xs[7]!) / 2) < 1e-6, `${x}`);
  // With no news, they wait at the last known position rather than run on
  assert.equal(find(state, 'other', 60 * TICK_MS).x, xs[9]);
});

test('a snapshot moves everyone at once instead of sliding them', () => {
  const { game, state } = setup();
  for (let i = 1; i <= 30; i++) {
    game.input('other', [{ seq: i, dx: 1, dy: 0, dash: false }]);
    game.tick();
    state.applyTick(game.changes(), i * TICK_MS);
  }
  game.reset();
  const s = game.snapshot();
  state.applySnapshot(s, 30 * TICK_MS);
  assert.equal(find(state, 'other', 30 * TICK_MS).x, s.players.find((p) => p.id === 'other')!.x);
});

test('the floor follows tile changes and lists what to redraw', () => {
  const { game, state } = setup();
  assert.equal(state.takeDirtyTiles(), 'all');
  game.tick();
  const tick = game.changes();
  state.applyTick(tick, 0);
  assert.deepEqual([...state.floor], game.snapshot().floor);
  const dirty = state.takeDirtyTiles();
  assert.equal(dirty.length, tick.tiles.length / 2);
  assert.deepEqual(state.takeDirtyTiles(), []);
  assert.equal(state.floor.length % GRID_W, 0);
});

test('players who leave are no longer drawn', () => {
  const { game, state } = setup();
  game.removePlayer('other');
  game.tick();
  state.applyTick(game.changes(), 0);
  assert.deepEqual(state.view(0, 1).map((p) => p.id), ['me']);
});

test('after a refresh, input numbers carry on from what the server has seen', () => {
  const { game } = setup();
  game.input('me', [{ seq: 500, dx: 1, dy: 0, dash: false }]);
  game.tick();
  const fresh = new ArenaState('me');
  fresh.applySnapshot(game.snapshot(), 0);
  assert.equal(fresh.step(1, 0, false).seq, 501);
});

test('old inputs landing late after a reconnect do not leave you stuck', () => {
  const { game } = setup();
  const fresh = new ArenaState('me');
  fresh.applySnapshot(game.snapshot(), 0);
  // Sent before the connection dropped, arriving after the snapshot was taken
  game.input('me', [{ seq: 900, dx: 0, dy: 0, dash: false }]);
  const start = find(fresh, 'me', 0).x;
  for (let i = 0; i < 20; i++) {
    game.input('me', [fresh.step(-1, 0, false)]);
    game.tick();
    fresh.applyTick(game.changes(), i * TICK_MS);
  }
  const server = game.snapshot().players.find((p) => p.id === 'me')!;
  assert.ok(start - server.x > 5, `only moved ${(start - server.x).toFixed(1)} tiles`);
});

test('being knocked flying looks smooth, even when the news arrives late', () => {
  const game = new SumoBump(() => 0);
  game.addPlayer('a', 0);
  game.addPlayer('b', 1);
  game.reset(false);
  const arena = new ArenaState('b');
  arena.applySnapshot(game.snapshot(), 0);
  const LATE = 4; // ticks each way, about 270 ms there and back
  const toServer: (() => void)[] = [];
  const toBrowser: (() => void)[] = [];
  let last = arena.view(0, 0).find((p) => p.id === 'b')!.x;
  let biggest = 0;
  for (let t = 1; t < 70; t++) {
    const input = arena.step(0, 0, false);
    toServer.push(() => game.input('b', [input]));
    if (t > LATE) toServer.shift()!();
    const near = game.snapshot().players[0]!.x - game.snapshot().players[1]!.x < 4;
    game.input('a', [{ seq: t, dx: -1, dy: 0, dash: near }]);
    game.tick();
    const change = game.changes();
    toBrowser.push(() => arena.applyTick(change, t * TICK_MS));
    if (t > LATE) toBrowser.shift()!();
    const { x } = arena.view(t * TICK_MS, 0).find((p) => p.id === 'b')!;
    biggest = Math.max(biggest, Math.abs(x - last));
    last = x;
  }
  assert.ok(last < 14, 'b was knocked away');
  assert.ok(biggest < 1.7, `b jumped ${biggest} tiles at once`);
});

/** How far `other` moves on screen each frame, at 60 frames a second, if news is up to `jitter` ms late */
function stepsOnScreen(jitter: number): number[] {
  const { game, state } = setup();
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const FRAME = 1000 / 60;
  const onTheWay: { due: number; change: GameTick }[] = [];
  const steps: number[] = [];
  let [nextTick, due, seq] = [0, 0, 0];
  let last = find(state, 'other', 0).x;
  for (let now = 0; now < 15000; now += FRAME) {
    for (; nextTick <= now; nextTick += TICK_MS) {
      game.input('other', [{ seq: ++seq, dx: Math.floor(nextTick / 1400) % 2 ? -1 : 1, dy: 0, dash: false }]);
      game.tick();
      // Messages can be late, but they never overtake each other
      due = Math.max(due, nextTick + 60 + random() * jitter);
      onTheWay.push({ due, change: game.changes() });
    }
    while (onTheWay[0] && onTheWay[0].due <= now) state.applyTick(onTheWay.shift()!.change, now);
    const { x } = find(state, 'other', now);
    // Give it a few seconds to learn what the connection is like
    if (now > 4000) steps.push(Math.abs(x - last));
    last = x;
  }
  return steps;
}

test('on a poor connection, other players still move evenly', () => {
  const even = 9 / 60;
  const steps = stepsOnScreen(160);
  const uneven = steps.filter((step) => Math.abs(step - even) > even * 0.35).length / steps.length;
  assert.ok(uneven < 0.04, `${(uneven * 100).toFixed(1)}% of frames were uneven`);
  assert.ok(Math.max(...steps) < even * 2, `jumped ${Math.max(...steps)} tiles`);
});

test('on a good connection, other players are not shown any later than they need to be', () => {
  const { game, state } = setup();
  for (let i = 1; i <= 90; i++) {
    game.input('other', [{ seq: i, dx: -1, dy: 0, dash: false }]);
    game.tick();
    state.applyTick(game.changes(), i * TICK_MS);
  }
  const behind = Math.abs(find(state, 'other', 90 * TICK_MS).x - game.snapshot().players.find((p) => p.id === 'other')!.x);
  assert.ok(behind < 9 * 0.11, `${behind} tiles behind`);
});

test('a correction glides in, with no little steps from one tick to the next', () => {
  const { game, state } = setup();
  for (let i = 0; i < 10; i++) state.step(1, 0, false);
  for (let i = 0; i < 12; i++) game.tick();
  find(state, 'me', 0, 0.5);
  const before = find(state, 'me', 0, 0.5).x;
  // The server never heard about any of that
  const change = game.changes();
  change.players.find((p) => p.id === 'me')!.lastSeq = 10;
  state.applyTick(change, 0);
  assert.ok(Math.abs(find(state, 'me', 0, 0.5).x - before) < 1e-9, 'nothing jumps when the news arrives');
  for (let i = 0; i < 8; i++) {
    const end = find(state, 'me', 0, 1).x;
    state.step(0, 0, false);
    assert.ok(Math.abs(find(state, 'me', 0, 0).x - end) < 1e-9, 'one tick carries on where the last one ended');
  }
});

const snake = (id: string, x: number, lastSeq = 0) => ({ ...createMover(x, 10), id, color: id === 'me' ? 0 : 1, lastSeq, turn: 0.15 });
const snakes = (tick: number, meX: number, otherX: number) => ({
  tick, frozen: false, players: [snake('me', meX), snake('other', otherX)], floor: [], bombs: [], scores: {}, out: [],
  lengths: { me: 3, other: 3 },
  bodies: { me: [meX, 10, meX - 3, 10], other: [otherX, 10, otherX - 3, 10] },
});
const bodyOf = (arena: ArenaState, id: string, now: number) => arena.view(now, 1).find((p) => p.id === id)!.body!;

test('snakes have a body that follows the head, for you and for others', () => {
  const arena = new ArenaState('me');
  arena.applySnapshot(snakes(0, 10, 30), 0);
  for (let t = 1; t <= 30; t++) {
    arena.step(0, 0, false);
    arena.applyTick({ tick: t, frozen: false, tiles: [], players: [snake('me', arena.view(t * TICK_MS, 1).find((p) => p.id === 'me')!.x, t), snake('other', 30 + t * 0.3)] }, t * TICK_MS);
  }
  for (const id of ['me', 'other']) {
    const body = bodyOf(arena, id, 30 * TICK_MS);
    const head = arena.view(30 * TICK_MS, 1).find((p) => p.id === id)!;
    assert.ok(Math.abs(body[0]!.x - head.x) < 0.01);
    assert.ok(Math.abs(head.x - body.at(-1)!.x - 3) < 0.1, `${id} is ${head.x - body.at(-1)!.x} long`);
    for (const [i, p] of body.slice(1).entries()) assert.ok(p.x <= body[i]!.x + 0.001, 'never doubles back');
  }
});

test('a snake that starts again gets a new body, rather than one stretched across the floor', () => {
  const arena = new ArenaState('me');
  arena.applySnapshot(snakes(0, 10, 30), 0);
  arena.applyTick({ tick: 1, frozen: false, tiles: [], players: [snake('me', 40), snake('other', 5)], bodies: { me: [40, 10, 37, 10], other: [5, 10, 2, 10] } }, TICK_MS);
  for (const id of ['me', 'other']) for (const p of bodyOf(arena, id, 600)) assert.ok(id === 'me' ? p.x > 36 : p.x < 6);
});

test('someone who is out has no body', () => {
  const arena = new ArenaState('me');
  arena.applySnapshot(snakes(0, 10, 30), 0);
  const { turn: _, ...ghost } = snake('other', 30);
  arena.applyTick({ tick: 1, frozen: false, tiles: [], players: [snake('me', 10), ghost], out: ['other'] }, TICK_MS);
  assert.equal(arena.view(600, 1).find((p) => p.id === 'other')!.body, null);
});

/**
 * A football match over a connection with `lag` ticks each way. `controls` says
 * what both players do; `seen` gets the ball and players as drawn here.
 */
function match(lag: number, controls: (tick: number) => Record<'me' | 'other', [Axis, Axis, boolean?]>,
  seen: (ball: { x: number; y: number }, players: ReturnType<ArenaState['view']>, tick: number, server: MiniFootball) => void, length = 200) {
  const game = new MiniFootball();
  game.addPlayer('me', 0);
  game.addPlayer('other', 1);
  game.reset(true);
  const state = new ArenaState('me');
  state.applySnapshot(game.snapshot(), 0);
  const toServer: Input[] = [];
  const toClient: GameTick[] = [];
  for (let i = 0; i < length; i++) {
    const { me, other } = controls(i);
    toServer.push(state.step(me[0], me[1], me[2] ?? false));
    if (i >= lag) game.input('me', [toServer[i - lag]!]);
    game.input('other', [{ seq: i + 1, dx: other[0], dy: other[1], dash: other[2] ?? false }]);
    game.tick();
    toClient.push(game.changes());
    const now = (i + 1) * TICK_MS;
    if (i >= lag) state.applyTick(toClient[i - lag]!, now);
    const players = state.view(now, 1);
    seen(state.viewBall(now, 1)!, players, i, game);
  }
}
const distance = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

test('the ball is at your feet as soon as you touch it, however slow the connection', () => {
  let touched = -1;
  match(5, () => ({ me: [1, 0], other: [0, 0] }), (ball, players, tick) => {
    const me = players.find((p) => p.id === 'me')!;
    if (touched < 0 && distance(me, ball) < 2) touched = tick;
    if (touched >= 0 && tick > touched + 8 && me.x < 45) assert.ok(distance(me, ball) < 2.4, `${distance(me, ball)} away at ${tick}`);
  }, 90);
  assert.ok(touched > 0);
});

test('a kick shows at once, not when the server hears of it', () => {
  let kickedAt: { x: number; y: number } | null = null;
  match(5, (tick) => ({ me: [1, 0, tick === 40], other: [0, 1] }), (ball, _players, tick) => {
    if (tick === 39) kickedAt = { ...ball };
    if (tick === 43) assert.ok(distance(ball, kickedAt!) > 3);
  }, 44);
});

test('a ball someone else has is drawn at their feet, not ahead of them', () => {
  let checked = 0;
  match(4, () => ({ me: [0, 1], other: [-1, 0] }), (ball, players, tick, server) => {
    if (tick < 70 || server.snapshot().football!.ball.holder !== 'other') return;
    const other = players.find((p) => p.id === 'other')!;
    if (other.x < 3) return;
    checked++;
    assert.ok(distance(other, ball) < 1.8, `${distance(other, ball)}`);
  }, 110);
  assert.ok(checked > 10);
});

test('the ball never jumps while it changes hands', () => {
  let before: { x: number; y: number } | null = null;
  match(4, (tick) => ({ me: [tick < 50 ? 1 : 0, 0, tick === 50], other: [tick > 70 ? -1 : 0, 0] }), (ball, _players, tick) => {
    if (before && ball.x > 1 && ball.x < GRID_W - 1) assert.ok(distance(ball, before) < 2, `${distance(ball, before)} at ${tick}`);
    before = { x: ball.x, y: ball.y };
  }, 90);
});
