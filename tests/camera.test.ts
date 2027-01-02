import { test } from 'node:test';
import assert from 'node:assert/strict';
import { followCamera, wholeFloor, leanTowards } from '../client/src/game/camera.ts';
import { GRID_H, GRID_W, PLAYER_RADIUS } from '../shared/constants.ts';

const PHONES = [[844, 390], [667, 375], [915, 412], [1180, 820]] as const;

test('away from the edges, the camera keeps you in the middle', () => {
  const c = followCamera(844, 390, { x: 24, y: 13.5 });
  assert.ok(Math.abs((24 - c.x) * c.scale - 422) < 1e-6);
  assert.ok(Math.abs((13.5 - c.y) * c.scale - 195) < 1e-6);
});

test('the phone view is much larger than fitting the whole floor in', () => {
  const fitted = Math.min(844 / GRID_W, 390 / GRID_H);
  assert.ok(followCamera(844, 390, { x: 24, y: 13 }).scale > fitted * 1.5);
});

test('in any corner you are still well clear of the edge of the screen', () => {
  const near = PLAYER_RADIUS;
  for (const [w, h] of PHONES) {
    for (const x of [near, GRID_W - near]) for (const y of [near, GRID_H - near]) {
      const c = followCamera(w, h, { x, y });
      const sx = (x - c.x) * c.scale;
      const sy = (y - c.y) * c.scale;
      assert.ok(sx > 150 && sx < w - 150 && sy > 60 && sy < h - 60, `${w}x${h}: drawn at ${sx},${sy}`);
    }
  }
});

test('with nobody to follow, it looks at the middle of the floor', () => {
  const c = followCamera(844, 390, null);
  assert.ok(Math.abs(c.x + 422 / c.scale - GRID_W / 2) < 1e-6);
});

test('on a computer you see the whole floor, in the middle, with its surroundings around it', () => {
  const c = wholeFloor(960, 540);
  const [right, bottom] = [c.x + 960 / c.scale, c.y + 540 / c.scale];
  assert.ok(c.x < -1 && c.y < -1 && right > GRID_W + 1 && bottom > GRID_H + 1);
  assert.ok(Math.abs(c.x + right - GRID_W) < 1e-6 && Math.abs(c.y + bottom - GRID_H) < 1e-6);
  assert.ok(c.scale > (960 / GRID_W) * 0.9, 'the floor is still nearly as big as it can be');
});

test('the view leans towards the ball, but never so far that you leave the screen', () => {
  const me = { x: 10, y: 13 };
  assert.ok(leanTowards(me, { x: 20, y: 13 }).x > me.x);
  for (const x of [1, 47]) for (const y of [1, 26]) {
    const look = leanTowards(me, { x, y });
    assert.ok(Math.abs(look.x - me.x) <= 8 && Math.abs(look.y - me.y) <= 3);
  }
});
