import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KeyState, keyBelongsToPage } from '../client/src/game/input.ts';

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
