import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createMover, stepMover } from '../shared/movement.ts';
import { DASH_COOLDOWN_TICKS, GRID_H, GRID_W, PLAYER_RADIUS } from '../shared/constants.ts';
import type { Axis, Mover } from '../shared/protocol.ts';

const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

function run(m: Mover, ticks: number, dx: Axis, dy: Axis, dash = false) {
  for (let i = 0; i < ticks; i++) stepMover(m, { seq: i, dx, dy, dash });
}

test('one second of movement covers 9 tiles', () => {
  const m = createMover(10, 10);
  run(m, 30, 1, 0);
  close(m.x, 19);
  close(m.y, 10);
});

test('diagonal movement is no faster than straight movement', () => {
  const m = createMover(10, 10);
  run(m, 30, 1, 1);
  close(Math.hypot(m.x - 10, m.y - 10), 9);
});

test('no input means no movement', () => {
  const m = createMover(10, 10);
  run(m, 30, 0, 0);
  close(m.x, 10);
  close(m.y, 10);
});

test('the whole body stays inside every edge', () => {
  const m = createMover(24, 13);
  run(m, 300, 1, 1);
  close(m.x, GRID_W - PLAYER_RADIUS);
  close(m.y, GRID_H - PLAYER_RADIUS);
  run(m, 300, -1, -1);
  close(m.x, PLAYER_RADIUS);
  close(m.y, PLAYER_RADIUS);
});

test('a dash is 2.5x speed for 6 ticks, then normal speed', () => {
  const m = createMover(10, 10);
  stepMover(m, { seq: 1, dx: 1, dy: 0, dash: true });
  run(m, 5, 1, 0);
  close(m.x, 10 + 6 * (9 / 30) * 2.5);
  const after = m.x;
  run(m, 1, 1, 0);
  close(m.x - after, 9 / 30);
});

test('a second dash waits for the cooldown', () => {
  const m = createMover(5, 10);
  stepMover(m, { seq: 1, dx: 0, dy: 0, dash: true });
  run(m, DASH_COOLDOWN_TICKS - 1, 0, 0, true);
  const before = m.x;
  close(before, 5 + 6 * (9 / 30) * 2.5);
  stepMover(m, { seq: 99, dx: 0, dy: 0, dash: true });
  close(m.x - before, (9 / 30) * 2.5);
});

test('dashing while standing still goes the way you last moved', () => {
  const m = createMover(10, 10);
  run(m, 1, 0, -1);
  const y = m.y;
  run(m, 1, 0, 0, true);
  close(m.x, 10);
  close(y - m.y, (9 / 30) * 2.5);
});

test('a push fades away, and steering comes back as it does', () => {
  const pushed = { ...createMover(10, 13), vx: 20 };
  const first = { ...pushed };
  stepMover(first, { seq: 1, dx: -1, dy: 0, dash: false });
  assert.ok(first.x > 10.5, 'a hard push beats the controls');
  const still = { seq: 1, dx: 0, dy: 0, dash: false } as const;
  for (let i = 0; i < 60; i++) stepMover(pushed, still);
  assert.equal(pushed.vx, 0);
  assert.ok(pushed.x > 13 && pushed.x < 18);
  const x = pushed.x;
  stepMover(pushed, { seq: 1, dx: -1, dy: 0, dash: false });
  assert.ok(Math.abs(x - pushed.x - 0.3) < 1e-9, 'full speed again');
});

test('a snake turns in a curve, and can’t double back on the spot', () => {
  const m = { ...createMover(20, 13), turn: 0.15 };
  stepMover(m, { seq: 1, dx: -1, dy: 0, dash: false });
  assert.ok(m.fx > 0.9 && m.x > 20, 'still going the way it was');
  for (let i = 0; i < 30; i++) stepMover(m, { seq: 2 + i, dx: -1, dy: 0, dash: false });
  assert.ok(Math.abs(m.fx + 1) < 1e-9 && Math.abs(m.fy) < 1e-9, 'and settles exactly on the new direction');
});

test('a snake never stops', () => {
  const m = { ...createMover(20, 13), turn: 0.15 };
  for (let i = 0; i < 10; i++) stepMover(m, { seq: i, dx: 0, dy: 0, dash: false });
  assert.ok(m.x > 22);
});
