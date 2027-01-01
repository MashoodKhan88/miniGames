import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyState, intoTurnedView, keyBelongsToPage, stickDirection } from '../client/src/game/input.ts';

const still = { dx: 0, dy: 0, dash: false };

test('arrow keys and WASD both steer', () => {
  for (const [up, right] of [['ArrowUp', 'ArrowRight'], ['KeyW', 'KeyD']]) {
    const keys = new KeyState();
    assert.equal(keys.press(up!), true);
    keys.press(right!);
    assert.deepEqual(keys.read(), { dx: 1, dy: -1, dash: false });
    keys.release(up!);
    assert.deepEqual(keys.read(), { dx: 1, dy: 0, dash: false });
  }
});

test('opposite keys cancel out', () => {
  const keys = new KeyState();
  keys.press('ArrowLeft');
  keys.press('KeyD');
  assert.deepEqual(keys.read(), still);
});

test('a dash tapped between two ticks still happens, once', () => {
  const keys = new KeyState();
  keys.press('Space');
  keys.release('Space');
  assert.equal(keys.read().dash, true);
  assert.equal(keys.read().dash, false);
});

test('clearing stops everything, for when the window loses focus', () => {
  const keys = new KeyState();
  keys.press('KeyA');
  keys.press('Space');
  keys.clear();
  assert.deepEqual(keys.read(), still);
});

test('other keys are left alone', () => {
  const keys = new KeyState();
  assert.equal(keys.press('KeyR'), false);
  assert.deepEqual(keys.read(), still);
});

test('typing never controls the game', () => {
  const el = (tagName: string, isContentEditable = false) => ({ tagName, isContentEditable }) as unknown as EventTarget;
  for (const code of ['KeyW', 'Space', 'ArrowLeft']) {
    assert.equal(keyBelongsToPage(el('INPUT'), code), true);
    assert.equal(keyBelongsToPage(el('TEXTAREA'), code), true);
    assert.equal(keyBelongsToPage(el('DIV', true), code), true);
    assert.equal(keyBelongsToPage(el('CANVAS'), code), false);
    assert.equal(keyBelongsToPage(null, code), false);
  }
  assert.equal(keyBelongsToPage(el('BUTTON'), 'Space'), true, 'Space presses a focused button');
  assert.equal(keyBelongsToPage(el('BUTTON'), 'KeyW'), false);
});

test('the thumb pad steers in the nearest of eight directions', () => {
  const cases: [number, number, number, number][] = [
    [40, 0, 1, 0], [40, 12, 1, 0], [30, 30, 1, 1], [0, 40, 0, 1], [-30, 25, -1, 1],
    [-40, 0, -1, 0], [-28, -30, -1, -1], [3, -40, 0, -1], [30, -30, 1, -1],
  ];
  for (const [x, y, dx, dy] of cases) assert.deepEqual(stickDirection(x, y), { dx, dy }, `${x},${y}`);
});

test('a thumb resting on the pad does not move you', () => {
  assert.deepEqual(stickDirection(0, 0), { dx: 0, dy: 0 });
  assert.deepEqual(stickDirection(5, -5), { dx: 0, dy: 0 });
});

test('the pad and Dash button work together, and dash happens once per tap', () => {
  const keys = new KeyState();
  keys.steer({ dx: 1, dy: -1 });
  keys.tapDash();
  assert.deepEqual(keys.read(), { dx: 1, dy: -1, dash: true });
  assert.deepEqual(keys.read(), { dx: 1, dy: -1, dash: false });
  keys.steer({ dx: 0, dy: 0 });
  assert.deepEqual(keys.read(), still);
});

test('clearing also lets go of the pad', () => {
  const keys = new KeyState();
  keys.steer({ dx: 1, dy: 0 });
  keys.clear();
  assert.deepEqual(keys.read(), still);
});

test('with the picture turned on an upright phone, steering matches what you see', () => {
  // Turned a quarter clockwise, the top of the game is at the phone's right edge
  assert.deepEqual(intoTurnedView(40, 0), { x: 0, y: -40 }, 'towards the right edge is up');
  assert.deepEqual(intoTurnedView(0, 40), { x: 40, y: 0 }, 'down the phone is right');
});
