import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseChat, parseCode, parseGame, parseInputs, parseName } from '../server/validate.ts';

const notStrings = [undefined, null, 5, {}, [], () => {}];

test('names are tidied, and blank or over-long ones refused', () => {
  assert.equal(parseName('  Mia   K '), 'Mia K');
  assert.equal(parseName('M\u0000i\na'), 'M i a');
  assert.equal(parseName('a'.repeat(16)), 'a'.repeat(16));
  assert.equal(parseName('a'.repeat(17)), null);
  assert.equal(parseName('   '), null);
  assert.equal(parseName('\u200b\u200b'), null);
  for (const v of notStrings) assert.equal(parseName(v), null);
});

test('room codes work in either case and nothing else gets through', () => {
  assert.equal(parseCode(' ktvb '), 'KTVB');
  assert.equal(parseCode('KTV'), null);
  assert.equal(parseCode('KTV1'), null);
  for (const v of notStrings) assert.equal(parseCode(v), null);
});

test('chat is trimmed and limited to 200 characters', () => {
  assert.equal(parseChat('  hi  there '), 'hi  there');
  assert.equal(parseChat('x'.repeat(200))?.length, 200);
  assert.equal(parseChat('x'.repeat(201)), null);
  assert.equal(parseChat(' \n '), null);
  for (const v of notStrings) assert.equal(parseChat(v), null);
});

test('inputs must be a short list of well-formed controls', () => {
  const good = { seq: 1, dx: 1, dy: -1, dash: false };
  assert.deepEqual(parseInputs([good]), [good]);
  assert.deepEqual(parseInputs([{ ...good, extra: 'dropped' }]), [good]);
  assert.equal(parseInputs(new Array(31).fill(good)), null);
  const bad = [
    { ...good, seq: NaN }, { ...good, seq: 1.5 }, { ...good, seq: -1 }, { ...good, seq: Infinity },
    { ...good, dx: 2 }, { ...good, dx: 0.5 }, { ...good, dy: '1' }, { ...good, dash: 1 }, null, 'x', [],
  ];
  for (const v of bad) assert.equal(parseInputs([good, v]), null);
  for (const v of notStrings.filter((v) => !Array.isArray(v))) assert.equal(parseInputs(v), null);
});

test('a steering wheel can only be turned so far', () => {
  const input = { seq: 1, dx: 0, dy: -1, dash: false };
  assert.deepEqual(parseInputs([{ ...input, steer: -0.37 }]), [{ ...input, steer: -0.37 }]);
  for (const steer of [1.01, -2, NaN, Infinity, '1', null]) assert.equal(parseInputs([{ ...input, steer }]), null);
});

test('only games that exist can be chosen', () => {
  assert.equal(parseGame('paint'), 'paint');
  assert.equal(parseGame('potato'), 'potato');
  assert.equal(parseGame('floor'), 'floor');
  assert.equal(parseGame('sumo'), 'sumo');
  assert.equal(parseGame('snake'), 'snake');
  assert.equal(parseGame('football'), 'football');
  assert.equal(parseGame('kart'), 'kart');
  for (const v of ['chess', '', 'toString', ...notStrings]) assert.equal(parseGame(v), null);
});
