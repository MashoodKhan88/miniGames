import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KartRace } from '../server/games/kartRace.ts';
import { RaceWorld } from '../client/src/game/raceWorld.ts';
import { createKart, type KartMover, TOP_SPEED } from '../shared/kart.ts';
import type { Axis, GameTick, Input } from '../shared/protocol.ts';
import { pointAt, TRACKS } from '../shared/track.ts';

type Controls = { dx: Axis; dy: Axis; dash: boolean; steer?: number };
const GO: Controls = { dx: 0, dy: -1, dash: false, steer: 0 };

function setup(people = ['me']) {
  const game = new KartRace(() => 0.5);
  people.forEach((id, i) => game.addPlayer(id, i));
  game.setFrozen(false);
  const world = new RaceWorld('me');
  return { game, world };
}
function put(game: KartRace, id: string, along: number, side: number, speed = TOP_SPEED) {
  const { x, y, tx, ty } = pointAt(TRACKS[0]!, along, side);
  const mover: KartMover = { ...createKart(0, 0), x, y, fx: tx, fy: ty, vx: tx * speed, vy: ty * speed };
  mover.kart.at = (Math.round(along / TRACKS[0]!.step) + TRACKS[0]!.points.length) % TRACKS[0]!.points.length;
  mover.kart.lap = along < 0 ? 0 : 1;
  game.runners.get(id)!.mover = mover;
}
const kart = (world: RaceWorld, id: string, alpha = 1) => world.view(alpha).find((k) => k.id === id)!;
const where = ({ x, y }: { x: number; y: number }) => ({ x, y });

/** Plays with messages taking \`lag\` ticks each way, and some taking longer */
function play(game: KartRace, world: RaceWorld, options: {
  ticks: number; lag: number; late?: (i: number) => number;
  mine?: (i: number) => Controls; others?: Record<string, (i: number) => Controls>; each?: (i: number) => void;
}) {
  const { ticks, lag, late = () => 0 } = options;
  const up: { at: number; input: Input }[] = [];
  const down: { at: number; change: GameTick }[] = [];
  const others = Object.entries(options.others ?? {});
  for (let i = 0; i < ticks; i++) {
    up.push({ at: Math.max(up.at(-1)?.at ?? 0, i + lag + late(i)), input: world.step((options.mine ?? (() => GO))(i)) });
    while (up[0] && up[0].at <= i) game.input('me', [up.shift()!.input]);
    for (const [id, controls] of others) game.input(id, [{ ...controls(i), seq: i + 1 }]);
    game.tick();
    down.push({ at: Math.max(down.at(-1)?.at ?? 0, i + lag + late(i + 7)), change: structuredClone(game.changes()) });
    while (down[0] && down[0].at <= i) world.applyTick(down.shift()!.change);
    options.each?.(i);
  }
}

test('with lag both ways, your own kart is exactly where the server will put it', () => {
  const { game, world } = setup();
  world.applySnapshot(game.snapshot());
  const mine = (i: number): Controls => ({ dx: 0, dy: -1, dash: false, steer: Math.sin(i / 9) * 0.9 });
  const seen: object[] = [];
  const real: object[] = [];
  play(game, world, { ticks: 400, lag: 5, mine, each: () => { seen.push(where(kart(world, 'me'))); real.push(where(game.snapshot().players[0]!)); } });
  // The server is as far behind as a message takes to reach it
  for (let i = 30; i < 390; i++) assert.deepEqual(seen[i], real[i + 5], `tick ${i}`);
});

test('someone driving next to you is drawn next to you, however slow the connection', () => {
  for (const lag of [1, 3, 6]) {
    const { game, world } = setup(['me', 'them']);
    put(game, 'me', -50, -2);
    put(game, 'them', -50, 2);
    // As in the countdown, when controls are sent but nobody moves
    game.setFrozen(true);
    world.applySnapshot(game.snapshot());
    play(game, world, {
      ticks: 60, lag, others: { them: () => GO },
      each: (i) => {
        if (i === 20) game.setFrozen(false);
        if (i < 24) return;
        const [me, them] = [kart(world, 'me'), kart(world, 'them')];
        assert.ok(Math.abs(Math.hypot(me.x - them.x, me.y - them.y) - 4) < 0.15, 'level with you');
        if (i < 42) return;
        const real = game.snapshot().players.find((p) => p.id === 'them')!;
        const ahead = (them.x - real.x) * real.fx + (them.y - real.y) * real.fy;
        assert.ok(Math.abs(ahead - (lag * TOP_SPEED) / 30) < 0.9, `lag ${lag}: ${ahead.toFixed(2)} ahead of old news`);
      },
    });
  }
});

test('others move smoothly, even when messages come in fits and starts', () => {
  const { game, world } = setup(['me', 'them']);
  put(game, 'me', -78, -4);
  put(game, 'them', -78, 1);
  game.setFrozen(true);
  world.applySnapshot(game.snapshot());
  let before = kart(world, 'them');
  const steps: number[] = [];
  play(game, world, {
    ticks: 150, lag: 3, late: (i) => [0, 2, 0, 0, 3, 1, 0][i % 7]!,
    mine: (i) => ({ ...GO, steer: Math.sin(i / 6) * 0.15 }), others: { them: (i) => ({ ...GO, steer: Math.cos(i / 6) * 0.3 }) },
    each: (i) => {
      if (i === 20) game.setFrozen(false);
      const now = kart(world, 'them');
      steps.push(Math.hypot(now.x - before.x, now.y - before.y));
      before = now;
    },
  });
  const usual = TOP_SPEED / 30;
  for (const [i, step] of steps.entries()) if (i > 45) assert.ok(step > usual * 0.7 && step < usual * 1.35, `tick ${i} moved ${step.toFixed(2)}, usually ${usual.toFixed(2)}`);
});

test('a correction is eased in rather than jumped to', () => {
  const { game, world } = setup(['me', 'them']);
  put(game, 'them', 50, 0, 0);
  world.applySnapshot(game.snapshot());
  const before = kart(world, 'them');
  put(game, 'them', 53, 1, 0);
  game.tick();
  world.applyTick(game.changes());
  const after = kart(world, 'them');
  assert.ok(Math.hypot(after.x - before.x, after.y - before.y) < 0.01, 'not yet');
  for (let i = 0; i < 40; i++) world.step(GO);
  const { x, y } = pointAt(TRACKS[0]!, 53, 1);
  const end = kart(world, 'them');
  assert.ok(Math.hypot(end.x - x, end.y - y) < 0.05);
});

test('movement and turning are drawn smoothly between ticks, the short way round', () => {
  const { game, world } = setup();
  const m = game.runners.get('me')!.mover;
  // Facing just either side of due west, where angles wrap round
  Object.assign(m, { fx: -0.99995, fy: 0.01, vx: -20, vy: 0 });
  world.applySnapshot(game.snapshot());
  for (let i = 0; i < 12; i++) {
    const [start, half] = [world.view(1), 0.5];
    world.step({ ...GO, steer: 1 });
    const [a, b, c] = [start[0]!, world.view(half)[0]!, world.view(1)[0]!];
    assert.ok(Math.abs(b.x - (a.x + c.x) / 2) < 1e-6);
    const turn = Math.atan2(Math.sin(c.angle - a.angle), Math.cos(c.angle - a.angle));
    const first = Math.atan2(Math.sin(b.angle - a.angle), Math.cos(b.angle - a.angle));
    assert.ok(Math.abs(first - turn / 2) < 1e-6 && Math.abs(turn) < 0.2);
  }
});

test('you spin on a banana at once, without waiting to be told', () => {
  const { game, world } = setup();
  put(game, 'me', 100, 0);
  const snapshot = game.snapshot();
  const spot = pointAt(TRACKS[0]!, 103, 0);
  snapshot.race!.bananas = [{ id: 1, x: spot.x, y: spot.y }];
  world.applySnapshot(snapshot);
  for (let i = 0; i < 5; i++) world.step(GO);
  assert.ok(kart(world, 'me').spin > 0);
});

test('nothing moves during the countdown, and nobody is left over from before', () => {
  const { game, world } = setup(['me', 'them']);
  world.applySnapshot(game.snapshot());
  game.removePlayer('them');
  game.setFrozen(true);
  game.tick();
  world.applyTick(game.changes());
  const before = where(kart(world, 'me'));
  for (let i = 0; i < 10; i++) world.step(GO);
  assert.deepEqual(where(kart(world, 'me')), before);
  assert.equal(world.view(1).length, 1);
});

test('a long silence doesn’t pile up work', () => {
  const { game, world } = setup();
  world.applySnapshot(game.snapshot());
  for (let i = 0; i < 3000; i++) world.step(GO);
  const began = performance.now();
  for (let i = 0; i < 10; i++) { game.tick(); world.applyTick(game.changes()); }
  assert.ok(performance.now() - began < 200);
});

test('after a refresh, your controls carry on from the number the server has reached', () => {
  const { game, world } = setup();
  game.input('me', [{ seq: 500, dx: 0, dy: -1, dash: false }]);
  game.tick();
  world.applySnapshot(game.snapshot());
  assert.equal(world.step(GO).seq, 501);
});

test('it can tell when you are going the wrong way', () => {
  const { game, world } = setup();
  put(game, 'me', 100, 0);
  world.applySnapshot(game.snapshot());
  for (let i = 0; i < 30; i++) world.step(GO);
  assert.equal(world.wrongWay, false);
  put(game, 'me', 100, 0);
  const m = game.runners.get('me')!.mover;
  Object.assign(m, { fx: -m.fx, fy: -m.fy, vx: -m.vx, vy: -m.vy });
  world.applySnapshot(game.snapshot());
  world.step(GO);
  assert.equal(world.wrongWay, false, 'not for a moment');
  for (let i = 0; i < 30; i++) world.step(GO);
  assert.equal(world.wrongWay, true);
});
