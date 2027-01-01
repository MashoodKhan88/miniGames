import { test } from 'node:test';
import assert from 'node:assert/strict';
import { visibleArea } from '../client/src/visibleArea.ts';

const phone = (innerHeight: number, seen: number, scale = 1) =>
  ({ innerWidth: 844, innerHeight, visualViewport: { width: 844 / scale, height: seen / scale, scale } });

test('the smaller height counts, whichever of the two is out of date', () => {
  assert.deepEqual(visibleArea(phone(390, 390)), { width: 844, height: 390 });
  assert.deepEqual(visibleArea(phone(390, 340)), { width: 844, height: 340 });
  assert.deepEqual(visibleArea(phone(340, 390)), { width: 844, height: 340 });
});

test('zooming in does not make the game smaller', () => {
  assert.deepEqual(visibleArea(phone(390, 390, 2)), { width: 844, height: 390 });
});

test('older browsers without a visual viewport still work', () => {
  assert.deepEqual(visibleArea({ innerWidth: 800, innerHeight: 360, visualViewport: null }), { width: 800, height: 360 });
});
