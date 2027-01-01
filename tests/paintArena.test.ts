import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PaintArena } from '../server/games/paintArena.ts';
import { BOMB_INTERVAL_TICKS, GRID_W, INPUT_ALLOWANCE, MAX_BOMBS } from '../shared/constants.ts';
import type { Axis, GameSnapshot } from '../shared/protocol.ts';

const corner = () => 0; // bombs land on tile 0,0

/** Two players facing each other: a on the right, b on the left. */
function duel(random: () => number = corner) {
  const game = new PaintArena(random);
  game.addPlayer('a', 0);
  game.addPlayer('b', 1);
  game.reset();
  return game;
}

const me = (game: PaintArena, id: string) => game.snapshot().players.find((p) => p.id === id)!;
const tileAt = (s: GameSnapshot, x: number, y: number) => s.floor[Math.floor(y) * GRID_W + Math.floor(x)];

const seqs = new WeakMap<PaintArena, number>();
function move(game: PaintArena, id: string, ticks: number, dx: Axis, dy: Axis) {
  for (let i = 0; i < ticks; i++) {
    const seq = (seqs.get(game) ?? 0) + 1;
    seqs.set(game, seq);
    game.input(id, [{ seq, dx, dy, dash: false }]);
    game.tick();
  }
}

function countFloor(game: PaintArena) {
  const s = game.snapshot();
  return Object.fromEntries(s.players.map((p) => [p.id, s.floor.filter((t) => t === p.color + 1).length]));
}

test('a player paints the tiles under them', () => {
  const game = duel();
  game.tick();
  const a = me(game, 'a');
  assert.equal(tileAt(game.snapshot(), a.x, a.y), 1);
  assert.ok(game.scores().a! > 0);
});

test('painting over a tile takes it from its owner', () => {
  const game = duel();
  game.tick();
  const b = me(game, 'b');
  const before = game.scores().b!;
  move(game, 'a', 130, -1, 0);
  assert.equal(tileAt(game.snapshot(), b.x + 2, b.y), 1);
  // b stands still and keeps repainting its own spot, so send it away first
  move(game, 'b', 20, 0, -1);
  move(game, 'a', 25, 1, 0);
  assert.equal(tileAt(game.snapshot(), b.x, b.y), 1);
  assert.ok(before > 0);
  assert.deepEqual(game.scores(), countFloor(game));
});

test('scores always equal what is on the floor', () => {
  const game = duel(Math.random);
  const steps: [string, Axis, Axis][] = [['a', -1, 0], ['b', 1, 1], ['a', 0, 1], ['b', 1, -1], ['a', -1, -1]];
  for (const [id, dx, dy] of steps) {
    move(game, id, 60, dx, dy);
    assert.deepEqual(game.scores(), countFloor(game));
  }
});

test('touching a bomb paints a circle and uses the bomb up', () => {
  // First bomb lands on the tile b is standing on
  const values = [7.5 / 48, 13.5 / 27];
  const game = duel(() => values.shift() ?? 0);
  for (let i = 0; i < BOMB_INTERVAL_TICKS - 1; i++) game.tick();
  const before = game.scores().b!;
  game.changes();
  game.tick();
  const change = game.changes();
  assert.deepEqual(change.bursts, [{ x: 7.5, y: 13.5, color: 1 }]);
  assert.equal(game.snapshot().bombs.length, 0);
  assert.ok(game.scores().b! > before);
  const s = game.snapshot();
  assert.equal(tileAt(s, 7.5 + 3, 13.5), 2);
  assert.equal(tileAt(s, 7.5, 13.5 - 3), 2);
  assert.notEqual(tileAt(s, 7.5 + 3, 13.5 - 3), 2);
});

test('there are never more than three bombs', () => {
  let n = 0;
  const game = duel(() => (n++ % 20) / 40);
  for (let i = 0; i < BOMB_INTERVAL_TICKS * 8; i++) {
    game.tick();
    assert.ok(game.snapshot().bombs.length <= MAX_BOMBS);
  }
  assert.equal(game.snapshot().bombs.length, MAX_BOMBS);
});

test('a frozen player stays put but their inputs are still acknowledged', () => {
  const game = duel();
  game.setFrozen(true);
  const before = me(game, 'a');
  game.input('a', [{ seq: 1, dx: -1, dy: 0, dash: true }]);
  game.tick();
  const after = me(game, 'a');
  assert.equal(after.x, before.x);
  assert.equal(after.cooldown, 0);
  assert.equal(after.lastSeq, 1);
  assert.equal(game.scores().a, 0);
});

test('removing a player clears their paint and reports it', () => {
  const game = duel();
  game.tick();
  const owned = game.scores().a!;
  game.changes();
  game.removePlayer('a');
  const change = game.changes();
  assert.equal(change.tiles.length / 2, owned);
  assert.ok(change.tiles.every((v, i) => i % 2 === 0 || v === 0));
  assert.ok(!game.snapshot().floor.includes(1));
  assert.ok(!('a' in game.scores()));
});

test('replaying every change onto an old snapshot gives the current floor', () => {
  const game = duel(Math.random);
  game.tick();
  game.changes();
  const floor = game.snapshot().floor;
  for (let i = 0; i < 400; i++) {
    move(game, i % 2 ? 'a' : 'b', 1, i % 90 < 45 ? 1 : -1, i % 50 < 25 ? 1 : -1);
    const { tiles } = game.changes();
    for (let t = 0; t < tiles.length; t += 2) floor[tiles[t]!] = tiles[t + 1]!;
  }
  assert.deepEqual(floor, game.snapshot().floor);
});

test('sending inputs faster does not make you faster', () => {
  const game = duel();
  const start = me(game, 'a').x;
  let seq = 0;
  const ticks = 30;
  for (let i = 0; i < ticks; i++) {
    const burst = [1, 2, 3].map(() => ({ seq: ++seq, dx: -1 as const, dy: 0 as const, dash: false }));
    game.input('a', burst);
    game.tick();
  }
  const tilesMoved = start - me(game, 'a').x;
  assert.ok(tilesMoved <= (ticks + INPUT_ALLOWANCE) * 0.3 + 1e-9, `moved ${tilesMoved}`);
});

test('a player who was delayed catches up without lasting lag', () => {
  const game = duel();
  for (let i = 0; i < 30; i++) game.tick();
  const late = Array.from({ length: 30 }, (_, i) => ({ seq: i + 1, dx: -1 as const, dy: 0 as const, dash: false }));
  game.input('a', late);
  game.tick();
  game.tick();
  game.tick();
  assert.equal(me(game, 'a').lastSeq, 30);
});

test('old or repeated inputs are ignored', () => {
  const game = duel();
  game.input('a', [{ seq: 5, dx: -1, dy: 0, dash: false }]);
  game.tick();
  const { x } = me(game, 'a');
  game.input('a', [{ seq: 5, dx: -1, dy: 0, dash: false }, { seq: 3, dx: -1, dy: 0, dash: false }]);
  game.tick();
  assert.equal(me(game, 'a').x, x);
});

test('a reset clears the floor and bombs and spaces players apart', () => {
  const game = duel(() => 0.5);
  for (let i = 0; i < BOMB_INTERVAL_TICKS; i++) game.tick();
  assert.equal(game.snapshot().bombs.length, 1);
  game.reset();
  const s = game.snapshot();
  assert.ok(s.floor.every((t) => t === 0));
  assert.equal(s.bombs.length, 0);
  assert.ok(Math.abs(s.players[0]!.x - s.players[1]!.x) > 20);
});

test('a trail is two or three tiles wide, wherever you stand on the grid', () => {
  // Steps of 0.3 tiles put the player at a different offset each time
  for (let steps = 0; steps < 10; steps++) {
    const game = duel();
    move(game, 'a', steps, 0, 1);
    move(game, 'a', 30, -1, 0);
    const column = Math.floor(me(game, 'a').x) + 4;
    const width = game.snapshot().floor.filter((t, tile) => t === 1 && tile % GRID_W === column).length;
    assert.ok(width === 2 || width === 3, `${width} tiles wide after ${steps} steps`);
  }
});
