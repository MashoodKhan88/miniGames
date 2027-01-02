import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KartRace } from '../server/games/kartRace.ts';
import { autopilot, type KartMover, LAPS, progress, TOP_SPEED } from '../shared/kart.ts';
import { pointAt, TRACKS } from '../shared/track.ts';
import type { GameSnapshot, GameTick, Item } from '../shared/protocol.ts';

/** Random numbers that are the same every time */
const dice = () => {
  let s = 11;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
};
function setup(people = ['a', 'b'], practice = false) {
  const game = new KartRace(dice());
  people.forEach((id, i) => game.addPlayer(id, i));
  game.reset(practice);
  game.setFrozen(false);
  return game;
}
const kartOf = (game: KartRace, id: string) => game.snapshot().players.find((p) => p.id === id) as GameSnapshot['players'][number] & KartMover;
const raceOf = (game: KartRace) => game.snapshot().race!;
let seq = 0;
/** Lets people drive themselves well, except for those who sit still */
function run(game: KartRace, ticks: number, options: { still?: string[]; until?: () => boolean; dash?: string[] } = {}) {
  const changes: GameTick[] = [];
  for (let i = 0; i < ticks && !options.until?.(); i++) {
    const bots = new Set(raceOf(game).bots.map((b) => b.id));
    for (const p of game.snapshot().players) {
      if (bots.has(p.id)) continue;
      const still = options.still?.includes(p.id);
      game.input(p.id, [{ ...autopilot(p as KartMover), ...(still && { dy: 0 as const, steer: 0 }), seq: ++seq, dash: options.dash?.includes(p.id) ?? false }]);
    }
    game.tick();
    changes.push(game.changes());
  }
  return changes;
}
/** Puts a kart somewhere on the first lap, which no player can do */
function place(game: KartRace, id: string, along: number, side: number, change: Partial<KartMover['kart']> = {}, speed = 0) {
  const mover = game.runners.get(id)!.mover as KartMover;
  const { x, y, tx, ty } = pointAt(TRACKS[mover.kart.track]!, along, side);
  Object.assign(mover, { x, y, fx: tx, fy: ty, vx: tx * speed, vy: ty * speed });
  Object.assign(mover.kart, { at: Math.round(along), lap: 1, ...change });
}

test('computer drivers fill the grid, in colours nobody has', () => {
  const game = setup(['a', 'b']);
  const { players, race } = game.snapshot();
  assert.equal(players.length, 6);
  assert.equal(race!.bots.length, 4);
  assert.equal(new Set(players.map((p) => p.color)).size, 6);
  assert.equal(new Set(race!.bots.map((b) => b.name)).size, 4);
  assert.equal(setup(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']).snapshot().players.length, 8);
});

test('warm-up is a free drive, with no computer drivers, places or finish', () => {
  const game = setup(['a'], true);
  assert.equal(raceOf(game).bots.length, 0);
  run(game, 120 * 30, { until: () => kartOf(game, 'a').kart.lap > LAPS + 1 });
  assert.equal(game.finished, false);
  assert.equal(kartOf(game, 'a').kart.done, false);
});

test('someone who joins during a race takes over from a computer driver, where it was', () => {
  const game = setup(['a']);
  run(game, 300);
  const before = raceOf(game).bots;
  const color = before[0]!.color;
  const bot = kartOf(game, before[0]!.id);
  game.addPlayer('late', color);
  const late = kartOf(game, 'late');
  assert.equal(raceOf(game).bots.length, before.length - 1);
  assert.deepEqual([late.x, late.y, late.color], [bot.x, bot.y, color]);
});

test('someone who joins a full race starts from the grid', () => {
  const game = setup(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  game.addPlayer('late', 7);
  assert.equal(game.snapshot().players.length, 8);
  assert.ok(progress(kartOf(game, 'late')) < 0);
});

test('a race runs to the finish, in order, and then it is over', () => {
  const game = setup(['a', 'b']);
  const ticks = run(game, 200 * 30, { until: () => game.finished }).length;
  const { order, times } = raceOf(game);
  assert.ok(ticks > 50 * 30 && ticks < 110 * 30, `took ${(ticks / 30).toFixed(0)} seconds`);
  assert.equal(order.length, 6);
  assert.ok(times.a && times.b, 'both people finished');
  const finishers = order.filter((id) => times[id] !== undefined);
  assert.deepEqual(finishers, order.slice(0, finishers.length), 'finishers come first');
  for (let i = 1; i < finishers.length; i++) assert.ok(times[finishers[i - 1]!]! <= times[finishers[i]!]!);
  assert.deepEqual(game.winners(), [order[0]]);
});

test('those still driving have a while after the first finisher, and then it ends', () => {
  const game = setup(['a', 'b']);
  let endsIn: number | null = null;
  run(game, 200 * 30, { still: ['b'], until: () => (endsIn = raceOf(game).endsIn) !== null });
  assert.ok(endsIn! > 20 * 30 && endsIn! <= 30 * 30);
  run(game, 31 * 30, { still: ['b'], until: () => game.finished });
  assert.equal(game.finished, true);
  assert.equal(raceOf(game).times.b, undefined);
  assert.equal(raceOf(game).order.at(-1), 'b');
});

test('a race nobody drives in still ends', () => {
  const game = setup(['a']);
  for (let i = 0; i < 260 * 30 && !game.finished; i++) game.tick();
  assert.equal(game.finished, true);
});

test('whoever is further round is ahead, and has more points', () => {
  const game = setup(['a', 'b']);
  place(game, 'a', 200, 0);
  place(game, 'b', 100, 0);
  run(game, 1);
  const { order } = raceOf(game);
  assert.ok(order.indexOf('a') < order.indexOf('b'));
  assert.ok(game.scores().a! > game.scores().b!);
  assert.ok(Object.keys(game.scores()).every((id) => id === 'a' || id === 'b'), 'only people are in the scores');
});

test('driving through a box gives you an item, once, and the box comes back', () => {
  const game = setup(['a'], true);
  const box = TRACKS[0]!.boxes[1]!;
  const row = TRACKS[0]!.points.findIndex((p) => Math.hypot(p.x - box.x, p.y - box.y) < 2.2);
  place(game, 'a', row - 3, -1.3, {}, 20);
  run(game, 8);
  assert.ok(kartOf(game, 'a').kart.item);
  assert.deepEqual(raceOf(game).taken, [1]);
  run(game, 6 * 30, { still: ['a'] });
  assert.deepEqual(raceOf(game).taken, []);
});

test('a box gives nothing to someone who already has an item', () => {
  const game = setup(['a'], true);
  const box = TRACKS[0]!.boxes[1]!;
  const row = TRACKS[0]!.points.findIndex((p) => Math.hypot(p.x - box.x, p.y - box.y) < 2.2);
  place(game, 'a', row - 3, -1.3, { item: 'banana' }, 20);
  run(game, 8);
  assert.equal(kartOf(game, 'a').kart.item, 'banana');
  assert.deepEqual(raceOf(game).taken, []);
});

test('the further back you are, the better the items', () => {
  const count = (place: number) => {
    const random = dice();
    const got: Record<Item, number> = { turbo: 0, banana: 0, rocket: 0, shield: 0 };
    for (let i = 0; i < 600; i++) got[KartRace.itemFor(place, 6, random)]++;
    return got;
  };
  const [first, last] = [count(0), count(5)];
  assert.ok(last.turbo + last.rocket > (first.turbo + first.rocket) * 1.5);
  assert.equal(first.rocket, 0, 'there is nobody to fire at from the front');
  assert.ok(Object.values(last).every((n) => n > 0));
});

test('a banana is left behind you and spins whoever drives over it, once', () => {
  const game = setup(['a', 'b'], true);
  place(game, 'a', 100, 0, { item: 'banana' }, 20);
  place(game, 'b', 60, 0);
  run(game, 1, { still: ['b'] });
  run(game, 1, { dash: ['a'], still: ['b'] });
  const [banana] = raceOf(game).bananas;
  assert.ok(banana);
  const a = kartOf(game, 'a');
  assert.ok((banana.x - a.x) * a.fx + (banana.y - a.y) * a.fy < -1.5, 'behind');
  assert.equal(a.kart.spin, 0);
  place(game, 'b', 90, 0, {}, 22);
  const changes = run(game, 12, { still: ['a'] });
  assert.ok(kartOf(game, 'b').kart.spin > 0);
  assert.equal(raceOf(game).bananas.length, 0);
  assert.ok(changes.some((c) => c.bursts?.some((burst) => burst.hit)));
});

test('a rocket flies along the road and spins the next kart, but not whoever fired it', () => {
  const game = setup(['a', 'b'], true);
  place(game, 'a', 20, -3, { item: 'rocket' }, 10);
  place(game, 'b', 50, 3);
  run(game, 1, { still: ['b'] });
  run(game, 1, { dash: ['a'], still: ['b'] });
  assert.equal(raceOf(game).rockets.length, 1);
  run(game, 45, { still: ['b'], until: () => kartOf(game, 'b').kart.spin > 0 });
  assert.ok(kartOf(game, 'b').kart.spin > 0);
  assert.equal(kartOf(game, 'a').kart.spin, 0);
  assert.equal(raceOf(game).rockets.length, 0);
});

test('a rocket that hits nobody goes out after a while', () => {
  const game = setup(['a'], true);
  place(game, 'a', 20, 0, { item: 'rocket' });
  run(game, 1);
  run(game, 1, { dash: ['a'] });
  assert.equal(raceOf(game).rockets.length, 1);
  run(game, 5 * 30, { still: ['a'] });
  assert.equal(raceOf(game).rockets.length, 0);
});

test('karts bump into each other', () => {
  const game = setup(['a', 'b'], true);
  place(game, 'a', 100, 0, {}, TOP_SPEED);
  place(game, 'b', 101.5, 0.2);
  run(game, 2, { still: ['b'] });
  const [a, b] = [kartOf(game, 'a'), kartOf(game, 'b')];
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 1.8);
  assert.ok(Math.hypot(b.vx, b.vy) > 4, 'shunted');
});

test('only what has changed is sent, and adding it all up gives the same race', () => {
  const game = setup(['a', 'b']);
  let race = game.snapshot().race!;
  game.changes();
  for (let i = 0; i < 60 * 30; i++) {
    const [change] = run(game, 1);
    race = { ...race, ...change!.race };
    if (i % 50 === 0) assert.deepEqual(race, raceOf(game));
  }
  const quiet = setup(['a'], true);
  run(quiet, 5);
  assert.equal(run(quiet, 1)[0]!.race, undefined);
});

test('nobody moves during the countdown, but the race rolls on behind the results', () => {
  const game = setup(['a']);
  game.reset(false);
  game.setFrozen(true);
  const before = kartOf(game, 'a').x;
  run(game, 20);
  assert.equal(kartOf(game, 'a').x, before);
  assert.equal(game.snapshot().frozen, true);
  game.setFrozen(false);
  run(game, 100);
  game.setFrozen(true);
  const then = progress(kartOf(game, 'a'));
  run(game, 30, { still: ['a'] });
  assert.ok(progress(kartOf(game, 'a')) > then + 5, 'driving itself');
  assert.equal(game.snapshot().frozen, false);
});

test('each race is on the next track, which you can practise on before it', () => {
  const game = setup(['a'], true);
  const seen = [];
  for (let i = 0; i < TRACKS.length + 1; i++) {
    seen.push(raceOf(game).track);
    game.reset(false);
    assert.equal(raceOf(game).track, seen.at(-1), 'the same as in warm-up');
    game.reset(true);
  }
  assert.deepEqual(seen, [0, 1, 2, 0]);
});

test('leaving mid-race takes your kart away', () => {
  const game = setup(['a', 'b']);
  run(game, 30);
  game.removePlayer('b');
  run(game, 1);
  assert.ok(!raceOf(game).order.includes('b'));
  assert.equal(game.scores().b, undefined);
});

test('a late message doesn’t make others think you have slowed down', () => {
  const game = setup(['a'], true);
  const inputs = (n: number) => Array.from({ length: n }, () => ({ seq: ++seq, dx: 0 as const, dy: -1 as const, dash: false }));
  for (let i = 0; i < 40; i++) { game.input('a', inputs(1)); game.tick(); }
  const behind = () => game.snapshot().players[0]!.behind;
  assert.equal(behind(), 0);
  game.tick();
  game.tick();
  assert.equal(behind(), 2);
  game.input('a', inputs(3));
  game.tick();
  assert.equal(behind(), 0);
});

test('a place on the road is the same place for everyone', () => {
  const game = setup(['a'], true);
  place(game, 'a', 100, 2);
  const a = kartOf(game, 'a');
  const spot = pointAt(TRACKS[0]!, 100, 2);
  assert.ok(Math.hypot(a.x - spot.x, a.y - spot.y) < 0.01);
});

test('computer drivers stay within reach of a slow driver, and keep up with a fast one', () => {
  const gapAfter = (speed: number) => {
    const game = setup(['a']);
    for (let i = 0; i < 30 * 40; i++) {
      const me = kartOf(game, 'a');
      // Lifting off some of the time is a slower driver
      const resting = i % 10 >= speed * 10;
      game.input('a', [{ ...autopilot(me), ...(resting && { dy: 0 as const }), seq: ++seq, dash: false }]);
      game.tick();
    }
    const { bots } = raceOf(game);
    const far = bots.map((b) => progress(kartOf(game, b.id)) - progress(kartOf(game, 'a')));
    return { nearest: Math.min(...far.map(Math.abs)), lead: Math.max(...far) };
  };
  const slow = gapAfter(0.6);
  assert.ok(slow.nearest < 30, `someone to race, not ${slow.nearest} away`);
  assert.ok(slow.lead < 130, `the leader is ${slow.lead} ahead`);
  assert.ok(gapAfter(1).lead > -45, 'a good driver is still chased');
});

test('with friends of different skill, each has computer drivers near them', () => {
  const game = setup(['a', 'b']);
  for (let i = 0; i < 30 * 40; i++) {
    for (const id of ['a', 'b']) {
      game.input(id, [{ ...autopilot(kartOf(game, id)), ...(id === 'b' && i % 10 >= 6 && { dy: 0 as const }), seq: ++seq, dash: false }]);
    }
    game.tick();
  }
  for (const id of ['a', 'b']) {
    const gaps = raceOf(game).bots.map((b) => Math.abs(progress(kartOf(game, b.id)) - progress(kartOf(game, id))));
    assert.ok(Math.min(...gaps) < 45, `${id} is ${Math.min(...gaps)} from the nearest`);
  }
});
