import { test } from 'node:test';
import assert from 'node:assert/strict';
import { locate, pointAt, ROAD, TRACKS, WALL } from '../shared/track.ts';

for (const track of TRACKS) {
  const { points, length, step } = track;

  test(`${track.name}: a lap is a closed loop of evenly spaced points`, () => {
    assert.ok(length > 380 && length < 700, `a lap is ${length.toFixed(0)} long`);
    points.forEach((p, i) => {
      const next = points[(i + 1) % points.length]!;
      assert.ok(Math.abs(Math.hypot(next.x - p.x, next.y - p.y) - step) < 0.05, `gap after point ${i}`);
      assert.ok(Math.abs(Math.hypot(p.tx, p.ty) - 1) < 1e-3);
    });
  });

  test(`${track.name}: no bend is tighter than the barriers allow`, () => {
    points.forEach((p, i) => {
      const next = points[(i + 1) % points.length]!;
      const turn = Math.abs(Math.asin(p.tx * next.ty - p.ty * next.tx));
      assert.ok(turn === 0 || step / turn > WALL + 2, `bend at ${i} has a radius of ${(step / turn).toFixed(1)}`);
    });
  });

  test(`${track.name}: no two parts of the road run into each other`, () => {
    for (let i = 0; i < points.length; i += 3) {
      for (let j = i; j < points.length; j += 3) {
        const apart = Math.min(j - i, points.length - (j - i)) * step;
        if (apart < WALL * 5) continue;
        const gap = Math.hypot(points[i]!.x - points[j]!.x, points[i]!.y - points[j]!.y);
        assert.ok(gap > WALL * 2 + 2, `points ${i} and ${j} are ${gap.toFixed(1)} apart`);
      }
    }
  });

  test(`${track.name}: the start is on a straight with room for the grid`, () => {
    for (let back = 0; back < 20; back++) {
      const p = pointAt(track, -back, 0);
      assert.ok(Math.abs(p.tx * points[0]!.ty - p.ty * points[0]!.tx) < 0.02);
    }
  });

  test(`${track.name}: boxes and boosts are on the road, with boxes to choose from`, () => {
    assert.ok(track.boxes.length >= 8 && track.pads.length >= 2);
    for (const spot of [...track.boxes, ...track.pads]) {
      const nearest = points.reduce((best, p, i) => (Math.hypot(p.x - spot.x, p.y - spot.y) < Math.hypot(points[best]!.x - spot.x, points[best]!.y - spot.y) ? i : best), 0);
      assert.ok(Math.abs(locate(track, nearest, spot.x, spot.y).side) < ROAD - 1);
    }
  });
}

test('a place on the track is found from the one before, in either direction', () => {
  const track = TRACKS[0]!;
  const end = pointAt(track, 7.2, 2.5);
  const found = locate(track, 0, end.x, end.y);
  assert.ok(Math.abs(found.at * track.step + found.along - 7.2) < 0.1);
  assert.ok(Math.abs(found.side - 2.5) < 0.05, 'to the right is positive');
  assert.equal(found.crossed, 0);

  const before = pointAt(track, -3, 0);
  const back = locate(track, 1, before.x, before.y);
  assert.equal(back.crossed, -1, 'went back over the line');
  assert.equal(locate(track, back.at, end.x, end.y).crossed, 1, 'and forward again');
});

test('you can only be on your own part of the track, not one further along', () => {
  const track = TRACKS[0]!;
  const far = pointAt(track, track.length / 2, 0);
  const { at } = locate(track, 0, far.x, far.y);
  assert.ok(Math.min(at, track.points.length - at) * track.step < 20);
});
