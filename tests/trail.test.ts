import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Trail } from '../shared/trail.ts';

function straight(): Trail {
  const trail = new Trail();
  for (let x = 0; x <= 10; x++) trail.add(x, 0, x * 100);
  return trail;
}

test('a body runs back from the head and ends at exactly its length', () => {
  assert.deepEqual(straight().body(2.5), [{ x: 10, y: 0 }, { x: 9, y: 0 }, { x: 8, y: 0 }, { x: 7.5, y: 0 }]);
});

test('a body is only as long as the path so far', () => {
  assert.equal(straight().body(50).at(-1)!.x, 0);
  assert.deepEqual(new Trail().body(5), []);
});

test('a body can be drawn as it was a moment ago, behind a head that is between two points', () => {
  const body = straight().body(2, { lead: [{ x: 6.5, y: 0 }], until: 650 });
  assert.deepEqual(body.map((p) => p.x), [6.5, 6, 5, 4.5]);
});

test('a trail forgets what is further back than it needs', () => {
  const trail = straight();
  trail.trim(3);
  assert.equal(trail.body(50).at(-1)!.x, 7);
});

test('a trail survives being sent', () => {
  const copy = Trail.from(straight().flat(4), 0);
  assert.deepEqual(copy.body(4), straight().body(4));
});
