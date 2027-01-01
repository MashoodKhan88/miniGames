import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cornerFill } from '../client/src/game/floorPainter.ts';

const W = 3;
const H = 3;
const MIDDLE = [1, 1] as const;

test('a lone corner is rounded off in the colour around it', () => {
  const floor = Uint8Array.from([0, 0, 0, 0, 2, 2, 0, 2, 2]);
  assert.equal(cornerFill(floor, W, H, ...MIDDLE, -1, -1), 0);
});

test('a straight edge is not rounded', () => {
  const floor = Uint8Array.from([0, 0, 0, 2, 2, 2, 2, 2, 2]);
  assert.equal(cornerFill(floor, W, H, ...MIDDLE, -1, -1), null);
});

test('where three colours meet, the corner stays square', () => {
  const floor = Uint8Array.from([0, 1, 0, 3, 2, 2, 0, 2, 2]);
  assert.equal(cornerFill(floor, W, H, ...MIDDLE, -1, -1), null);
});

test('tiles touching diagonally stay joined', () => {
  const floor = Uint8Array.from([2, 0, 0, 0, 2, 0, 0, 0, 0]);
  assert.equal(cornerFill(floor, W, H, ...MIDDLE, -1, -1), null);
});

test('the edge of the floor is not rounded', () => {
  const floor = Uint8Array.from([0, 2, 0, 2, 2, 0, 0, 0, 0]);
  assert.equal(cornerFill(floor, W, H, 0, 0, -1, -1), null);
  assert.equal(cornerFill(floor, W, H, 0, 0, 1, 1), 2);
});
