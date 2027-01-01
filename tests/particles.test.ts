import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PARTICLES, Particles } from '../client/src/game/particles.ts';

const bit = { x: 1, y: 2, vx: 3, vy: 0, size: 0.2, color: '#fff', life: 500 };

test('particles move, fade and go away', () => {
  const particles = new Particles();
  particles.add(bit, 1000);
  const [half] = particles.at(1250);
  assert.deepEqual([half!.x, half!.y, half!.left], [1.75, 2, 0.5]);
  assert.equal(particles.at(1500).length, 0);
});

test('gravity pulls them down the screen', () => {
  const particles = new Particles();
  particles.add({ ...bit, vx: 0, gravity: 8, life: 2000 }, 0);
  assert.equal(particles.at(1000)[0]!.y, 2 + 4);
});

test('a busy game never piles up too many, and the newest are kept', () => {
  const particles = new Particles();
  for (let i = 0; i < MAX_PARTICLES + 50; i++) particles.add({ ...bit, x: i, vx: 0 }, 0);
  const now = particles.at(1);
  assert.equal(now.length, MAX_PARTICLES);
  assert.equal(now.at(-1)!.x, MAX_PARTICLES + 49);
});

test('particles can be set off a little later', () => {
  const particles = new Particles();
  particles.add(bit, 1000);
  assert.equal(particles.at(900).length, 0);
  assert.equal(particles.at(1100).length, 1);
});
