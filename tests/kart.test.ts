import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  autopilot, bump, BOOST, createKart, KART_RADIUS, type KartMover, progress, slipOn, spinOut, stepKart, stepRocket, TOP_SPEED,
} from '../shared/kart.ts';
import { locate, pointAt, ROAD, TRACKS, WALL } from '../shared/track.ts';
import type { Axis } from '../shared/protocol.ts';

const go = { seq: 0, dx: 0, dy: -1, dash: false } as const;
const speed = (m: KartMover) => Math.hypot(m.vx, m.vy);
const side = (m: KartMover) => locate(TRACKS[m.kart.track]!, m.kart.at, m.x, m.y).side;
const drive = (m: KartMover, ticks: number, input: { dy?: Axis; steer?: number; dash?: boolean } = {}) => {
  for (let i = 0; i < ticks; i++) stepKart(m, { ...go, ...input });
  return m;
};
/** A kart at full speed on the middle of a straight */
const rolling = (track = 0) => {
  const m = createKart(track, 0);
  const start = pointAt(TRACKS[track]!, -12, 0);
  Object.assign(m, { x: start.x, y: start.y, vx: m.fx * TOP_SPEED, vy: m.fy * TOP_SPEED });
  m.kart.at = locate(TRACKS[track]!, m.kart.at, m.x, m.y).at;
  return m;
};

test('a kart gets up to speed, and stops for the brake before reversing slowly', () => {
  const m = drive(createKart(0, 0), 60);
  assert.ok(speed(m) > TOP_SPEED * 0.85 && speed(m) <= TOP_SPEED, `after 2 seconds: ${speed(m)}`);
  drive(m, 30, { dy: 1 });
  assert.ok(speed(m) < TOP_SPEED * 0.35);
  drive(m, 30, { dy: 1 });
  assert.ok(m.vx * m.fx + m.vy * m.fy < 0 && speed(m) < 10);
});

test('letting go of everything rolls to a stop', () => {
  assert.ok(speed(drive(rolling(), 200, { dy: 0 })) < 0.5);
});

test('steering is gradual, goes the right way, and turns more the further the wheel is turned', () => {
  const turned = (steer: number, ticks: number) => {
    const m = rolling();
    const { fx, fy } = m;
    drive(m, ticks, { steer });
    return Math.atan2(fx * m.fy - fy * m.fx, fx * m.fx + fy * m.fy);
  };
  assert.ok(turned(1, 1) < 0.03, 'the first tick is gentle');
  assert.ok(turned(0.5, 10) > 0.15 && turned(0.5, 10) < turned(1, 10) * 0.75);
  assert.ok(Math.abs(turned(1, 10) + turned(-1, 10)) < 0.02, 'the same both ways');
});

test('without an analogue wheel, the arrow keys steer', () => {
  const [a, b] = [rolling(), rolling()];
  for (let i = 0; i < 8; i++) {
    stepKart(a, { ...go, dx: 1 });
    stepKart(b, { ...go, steer: 1 });
  }
  assert.deepEqual(a, b);
});

test('a kart can’t turn on the spot', () => {
  const m = createKart(0, 0);
  drive(m, 20, { dy: 0, steer: 1 });
  assert.ok(m.fy < 0.01);
});

test('grass is slow, and the barrier keeps you in without stopping you', () => {
  for (const steer of [1, -1]) {
    const m = rolling();
    let furthest = 0;
    let slowest = Infinity;
    for (let i = 0; i < 45; i++) {
      drive(m, 1, { steer: i < 9 ? steer * 0.8 : 0 });
      furthest = Math.max(furthest, Math.abs(side(m)));
      slowest = Math.min(slowest, speed(m));
    }
    assert.ok(furthest > ROAD, 'went off the road');
    assert.ok(furthest <= WALL - KART_RADIUS + 0.01, `got ${furthest} from the middle`);
    assert.ok(slowest > 5, `slowed to ${slowest}`);
  }
});

test('with your hands off the wheel, a kart finds its way back to the road', () => {
  const m = rolling();
  const edge = pointAt(TRACKS[0]!, -12, 7.5);
  [m.x, m.y] = [edge.x, edge.y];
  drive(m, 75);
  assert.ok(Math.abs(side(m)) < ROAD, `still ${side(m)} from the middle`);
});

test('driving straight at a barrier turns you along it, so you never get stuck', () => {
  const m = rolling();
  [m.fx, m.fy] = [-m.fy, m.fx];
  [m.vx, m.vy] = [m.fx * 20, m.fy * 20];
  const from = progress(m);
  drive(m, 90);
  assert.ok(Math.abs(progress(m) - from) > 20, 'is on its way again');
});

test('sliding round a bend for long enough earns a boost, and a quick wiggle doesn’t', () => {
  const quick = drive(rolling(), 10, { steer: 1 });
  drive(quick, 3, { steer: 0 });
  assert.equal(quick.kart.boost, 0);

  // In the middle of the first bend, which goes right
  const m = createKart(0, 0);
  const bend = pointAt(TRACKS[0]!, TRACKS[0]!.length * 0.085, -3);
  const { at } = locate(TRACKS[0]!, Math.round(TRACKS[0]!.length * 0.085), bend.x, bend.y);
  Object.assign(m, { x: bend.x, y: bend.y, fx: bend.tx, fy: bend.ty, vx: bend.tx * TOP_SPEED, vy: bend.ty * TOP_SPEED });
  m.kart.at = at;
  drive(m, 28, { steer: 1 });
  assert.ok(m.kart.drift > 20, `drifted for ${m.kart.drift}`);
  drive(m, 5, { steer: 0 });
  assert.ok(m.kart.boost > 5);
  assert.equal(m.kart.drift, 0);
});

test('a turbo makes you faster for a while, and holding the button uses only one item', () => {
  const m = rolling();
  m.kart.item = 'turbo';
  drive(m, 15, { dash: true });
  assert.equal(m.kart.item, null);
  assert.ok(speed(m) > TOP_SPEED * 1.2 && speed(m) < TOP_SPEED * BOOST + 0.1);
  m.kart.item = 'turbo';
  drive(m, 5, { dash: true });
  assert.equal(m.kart.item, 'turbo', 'still holding');
  drive(m, 1);
  drive(m, 1, { dash: true });
  assert.equal(m.kart.item, null);
  const slower = drive(rolling(), 1);
  slower.kart.boost = 1;
  drive(slower, 60);
  assert.ok(speed(slower) <= TOP_SPEED + 0.5, 'it wears off');
});

test('arrows on the road give a boost', () => {
  const m = createKart(0, 0);
  const pad = TRACKS[0]!.pads[0]!;
  const at = TRACKS[0]!.points.findIndex((p) => Math.hypot(p.x - pad.x, p.y - pad.y) < 3);
  Object.assign(m, { x: pad.x - pad.tx * 4, y: pad.y - pad.ty * 4, fx: pad.tx, fy: pad.ty, vx: pad.tx * 20, vy: pad.ty * 20 });
  m.kart.at = at - 4;
  drive(m, 7);
  assert.ok(m.kart.boost > 0);
});

test('spinning out stops you steering and slows you, then you are safe for a moment', () => {
  const m = rolling();
  assert.equal(spinOut(m), true);
  drive(m, 20, { steer: 1 });
  assert.ok(m.fy < 0.01 && speed(m) < TOP_SPEED * 0.5);
  while (m.kart.spin > 0) drive(m, 1);
  assert.equal(spinOut(m), false, 'not straight away again');
  drive(m, 90);
  assert.equal(spinOut(m), true);
});

test('a shield takes one hit', () => {
  const m = rolling();
  m.kart.item = 'shield';
  drive(m, 1, { dash: true });
  assert.ok(m.kart.shield > 0);
  assert.equal(spinOut(m), false);
  assert.equal(m.kart.shield, 0);
  drive(m, 40);
  assert.equal(spinOut(m), true);
});

test('driving over a banana spins you, and says which one it was', () => {
  const m = rolling();
  const bananas = [{ id: 1, x: m.x + 30, y: m.y }, { id: 2, x: m.x + 0.8, y: m.y }];
  assert.equal(slipOn(m, bananas)?.id, 2);
  assert.ok(m.kart.spin > 0);
  assert.equal(slipOn(m, [bananas[0]!]), null);
});

test('karts that touch are pushed apart, equally and never into each other', () => {
  const [a, b] = [rolling(), rolling()];
  b.x = a.x + 0.3;
  b.y = a.y + 1;
  [b.vx, b.vy] = [b.vx * 0.8, -6];
  const momentum = [a.vx + b.vx, a.vy + b.vy];
  assert.equal(bump(a, b), true);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= KART_RADIUS * 2 - 0.01);
  assert.ok(Math.abs(a.vx + b.vx - momentum[0]!) < 0.01 && Math.abs(a.vy + b.vy - momentum[1]!) < 0.01);
  assert.ok(b.vy > a.vy, 'moving apart');
  b.x += 5;
  assert.equal(bump(a, b), false);
});

test('two karts in exactly the same place still come apart', () => {
  const [a, b] = [rolling(), rolling()];
  bump(a, b);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= KART_RADIUS * 2 - 0.01);
});

for (const [i, track] of TRACKS.entries()) {
  test(`${track.name}: a kart that drives itself gets round well, without touching a barrier`, () => {
    const m = createKart(i, 0);
    let ticks = 0;
    let furthest = 0;
    while (m.kart.lap < 2 && ticks < 3000) {
      stepKart(m, autopilot(m));
      ticks++;
      if (m.kart.lap === 1) furthest = Math.max(furthest, Math.abs(side(m)));
    }
    assert.ok(ticks / 30 > 15 && ticks / 30 < 32, `a lap took ${(ticks / 30).toFixed(1)} seconds`);
    assert.ok(furthest < ROAD - 1, `went ${furthest.toFixed(1)} from the middle`);
  });
}

test('going back over the line takes the lap away again', () => {
  const m = drive(createKart(0, 0), 60);
  assert.equal(m.kart.lap, 1);
  const before = progress(m);
  [m.fx, m.fy, m.vx, m.vy] = [-m.fx, -m.fy, -m.vx, -m.vy];
  drive(m, 90);
  assert.equal(m.kart.lap, 0);
  assert.ok(progress(m) < before);
});

test('everyone on the grid has room, and is behind the line', () => {
  const grid = Array.from({ length: 8 }, (_, i) => createKart(0, i));
  for (const a of grid) {
    assert.ok(progress(a) < 0);
    for (const b of grid) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > KART_RADIUS * 2.4);
  }
  assert.ok(progress(grid[0]!) > progress(grid[7]!));
});

test('a rocket follows the road, faster than any kart', () => {
  const rocket = { id: 1, by: 'a', at: 0, along: 0, side: 2 };
  for (let i = 0; i < 60; i++) stepRocket(rocket, TRACKS[0]!);
  assert.ok(rocket.at * TRACKS[0]!.step + rocket.along > TOP_SPEED * BOOST * 2);
  assert.equal(rocket.side, 2);
});

test('numbers stay short, so that they are quick to send and the same on every computer', () => {
  const m = drive(rolling(), 25, { steer: 0.37 });
  for (const n of [m.x, m.y, m.vx, m.vy, m.fx, m.fy, m.kart.wheel]) assert.ok(String(n).length <= 9, String(n));
});

test('heading off the road, a kart turns back a little by itself, but you can still leave the road', () => {
  const heading = (steer: number) => {
    const m = rolling();
    const { x, y, tx, ty } = pointAt(TRACKS[0]!, -12, ROAD - 0.5);
    const out = 0.35;
    // Pointing out over the right-hand edge
    Object.assign(m, { x, y, fx: tx * Math.cos(out) - ty * Math.sin(out), fy: ty * Math.cos(out) + tx * Math.sin(out) });
    Object.assign(m, { vx: m.fx * TOP_SPEED, vy: m.fy * TOP_SPEED });
    const before = Math.atan2(m.fy, m.fx);
    drive(m, 5, { steer });
    return { turned: Math.atan2(m.fy, m.fx) - before, side: side(m) };
  };
  // Steering gently outwards still ends up turning back towards the road
  assert.ok(heading(0.2).turned < 0, `turned ${heading(0.2).turned}`);
  assert.ok(heading(1).turned > 0, 'but all the way round is up to you');
  assert.ok(heading(1).side > ROAD);
});
