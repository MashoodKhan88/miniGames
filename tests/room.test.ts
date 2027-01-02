import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../server/room.ts';
import { RoomManager } from '../server/roomManager.ts';
import { type GameId, MAX_ROOMS, TIMINGS } from '../shared/constants.ts';
import type { ChatMessage } from '../shared/protocol.ts';

type Sent = { to: string | null; event: string; payload: unknown };

function setup(names: string[] = [], timings = TIMINGS, game: GameId = 'paint') {
  const sent: Sent[] = [];
  const room = new Room('KTVB', {
    game,
    timings,
    send: {
      all: (event, payload) => sent.push({ to: null, event, payload }),
      one: (to, event, payload) => sent.push({ to, event, payload }),
    },
  });
  const players = names.map((name) => must(room.join(name)));
  return { room, sent, players };
}

function must<T extends { ok: boolean }>(reply: T): Extract<T, { ok: true }> {
  assert.ok(reply.ok, JSON.stringify(reply));
  return reply as Extract<T, { ok: true }>;
}
const ticks = (room: Room, n: number) => { for (let i = 0; i < n; i++) room.tick(); };
const phase = (room: Room) => room.state().phase;

test('a game runs warm-up, countdown, round, results, warm-up on exact ticks', () => {
  const { room, players: [mia] } = setup(['Mia', 'Sam']);
  assert.equal(phase(room), 'warmup');
  assert.equal(room.state().msLeft, null);
  assert.equal(room.start(mia!.playerId), null);
  assert.equal(phase(room), 'countdown');
  assert.equal(Math.round(room.state().msLeft!), 3000);
  ticks(room, 89);
  assert.equal(phase(room), 'countdown');
  ticks(room, 1);
  assert.equal(phase(room), 'round');
  assert.equal(Math.round(room.state().msLeft!), 60000);
  ticks(room, 1799);
  assert.equal(phase(room), 'round');
  ticks(room, 1);
  assert.equal(phase(room), 'results');
  assert.equal(room.state().results!.length, 2);
  ticks(room, 240);
  assert.equal(phase(room), 'warmup');
  assert.equal(room.state().results, null);
});

test('only the host can start, from warm-up, with two people connected', () => {
  const { room, players: [mia] } = setup(['Mia']);
  assert.match(room.start(mia!.playerId)!, /one more player/i);
  const sam = must(room.join('Sam'));
  assert.match(room.start(sam.playerId)!, /host/i);
  room.disconnect(sam.playerId);
  assert.match(room.start(mia!.playerId)!, /one more player/i);
  must(room.resume(sam.token));
  assert.equal(room.start(mia!.playerId), null);
  assert.match(room.start(mia!.playerId)!, /already/i);
});

test('one person can start a game that has computer players', () => {
  const { room, players: [mia] } = setup(['Mia'], TIMINGS, 'kart');
  assert.equal(room.start(mia!.playerId), null);
  assert.equal(phase(room), 'countdown');
  const alone = setup(['Mia']);
  assert.match(alone.room.start(alone.players[0]!.playerId)!, /one more player/);
});

test('when the host leaves, whoever has been here longest takes over', () => {
  const { room, players: [mia, sam, lee] } = setup(['Mia', 'Sam', 'Lee']);
  assert.equal(room.state().hostId, mia!.playerId);
  room.leave(mia!.playerId);
  assert.equal(room.state().hostId, sam!.playerId);
  room.leave(sam!.playerId);
  assert.equal(room.state().hostId, lee!.playerId);
});

test('a ninth player is refused, and a freed colour is reused', () => {
  const { room, players } = setup(['1', '2', '3', '4', '5', '6', '7', '8']);
  assert.deepEqual(room.state().players.map((p) => p.color), [0, 1, 2, 3, 4, 5, 6, 7]);
  const full = room.join('9');
  assert.equal(full.ok, false);
  room.leave(players[3]!.playerId);
  must(room.join('9'));
  assert.equal(room.state().players.find((p) => p.name === '9')!.color, 3);
});

test('a repeated name gets a number, within the length limit', () => {
  const long = 'abcdefghijklmnop';
  const { room } = setup(['Mia', 'mia', 'Mia', long, long]);
  assert.deepEqual(room.state().players.map((p) => p.name), ['Mia', 'mia 2', 'Mia 3', long, 'abcdefghijklmn 2']);
});

test('a dropped player gets their place back within 15 seconds', () => {
  const { room, players: [mia, sam] } = setup(['Mia', 'Sam']);
  ticks(room, 1);
  const before = room.state().players;
  room.disconnect(mia!.playerId);
  assert.equal(room.state().players[0]!.connected, false);
  ticks(room, 449);
  const back = must(room.resume(mia!.token));
  assert.equal(back.playerId, mia!.playerId);
  assert.deepEqual(room.state().players, before);
  ticks(room, 1000);
  assert.equal(room.size, 2);
  assert.equal(room.state().hostId, mia!.playerId);
  assert.ok(sam);
});

test('during a game, the place is gone after 15 seconds', () => {
  const { room, players: [mia] } = setup(['Mia', 'Sam']);
  room.start(mia!.playerId);
  room.disconnect(mia!.playerId);
  ticks(room, 450);
  assert.equal(room.size, 1);
  assert.equal(room.resume(mia!.token).ok, false);
  assert.equal(room.resume('made up').ok, false);
});

test('during warm-up a place is held for 2 minutes, long enough to go and send the link', () => {
  const { room, players: [mia] } = setup(['Mia']);
  room.disconnect(mia!.playerId);
  ticks(room, 3599);
  assert.equal(room.size, 1);
  ticks(room, 1);
  assert.equal(room.size, 0);
});

test('starting a game cuts a long warm-up hold down to 15 seconds', () => {
  const { room, players: [, , lee] } = setup(['Mia', 'Sam', 'Lee']);
  room.disconnect(lee!.playerId);
  assert.equal(room.start(room.state().hostId), null);
  ticks(room, 450);
  assert.equal(room.size, 2);
});

test('while the host is away someone else can start, and the host gets the role back', () => {
  const { room, players: [mia, sam] } = setup(['Mia', 'Sam', 'Lee']);
  room.disconnect(mia!.playerId);
  assert.equal(room.state().hostId, sam!.playerId);
  must(room.resume(mia!.token));
  assert.equal(room.state().hostId, mia!.playerId);
  room.disconnect(mia!.playerId);
  assert.equal(room.start(sam!.playerId), null);
});

test('standings count rounds won, then total share', () => {
  const fast = { countdown: 1, round: 30, results: 1, hold: 450, warmupHold: 450 };
  const { room, players: [mia, sam] } = setup(['Mia', 'Sam'], fast);
  let seq = 0;
  for (let round = 0; round < 2; round++) {
    room.start(mia!.playerId);
    ticks(room, 1);
    for (let i = 0; i < 30; i++) {
      room.input(sam!.playerId, [{ seq: ++seq, dx: 1, dy: 0, dash: false }]);
      room.tick();
    }
    const [first, second] = room.state().results!;
    assert.equal(first!.name, 'Sam');
    assert.equal(first!.won, true);
    assert.equal(second!.won, false);
    assert.ok(first!.share > second!.share && second!.share > 0);
    ticks(room, 1);
  }
  const [top, next] = room.state().standings;
  assert.equal(top!.id, sam!.playerId);
  assert.equal(top!.wins, 2);
  assert.equal(next!.wins, 0);
  assert.ok(next!.totalShare > 0);
});

test('a tie is a win for both', () => {
  const fast = { countdown: 1, round: 5, results: 1, hold: 450, warmupHold: 450 };
  const { room, players: [mia] } = setup(['Mia', 'Sam'], fast);
  room.start(mia!.playerId);
  ticks(room, 6);
  assert.deepEqual(room.state().results!.map((r) => r.won), [true, true]);
  assert.deepEqual(room.state().standings.map((s) => s.wins), [1, 1]);
});

test('joining mid-round puts you straight in the game', () => {
  const { room, players: [mia] } = setup(['Mia', 'Sam']);
  room.start(mia!.playerId);
  ticks(room, 100);
  const lee = must(room.join('Lee'));
  ticks(room, 1);
  assert.equal(phase(room), 'round');
  assert.ok(room.scores()[lee.playerId]! > 0);
});

test('a sixth chat message inside 5 seconds is refused', () => {
  const { room, players: [mia, sam] } = setup(['Mia', 'Sam']);
  for (let i = 0; i < 5; i++) assert.equal(room.chat(mia!.playerId, `hi ${i}`), null);
  assert.match(room.chat(mia!.playerId, 'again')!, /wait/i);
  assert.equal(room.chat(sam!.playerId, 'hello'), null);
  ticks(room, 150);
  assert.equal(room.chat(mia!.playerId, 'again'), null);
});

test('new players are sent the last 50 chat messages', () => {
  const { room, sent, players: [mia] } = setup(['Mia']);
  for (let i = 0; i < 60; i++) {
    room.chat(mia!.playerId, `m${i}`);
    ticks(room, 150);
  }
  const sam = must(room.join('Sam'));
  room.welcome(sam.playerId);
  const history = sent.findLast((s) => s.event === 'chatHistory' && s.to === sam.playerId)!.payload as ChatMessage[];
  assert.equal(history.length, 50);
  assert.equal(history.at(-1)!.text, 'Sam joined');
  assert.equal(history.at(-1)!.from, null);
  assert.deepEqual(history.at(-2)!.from, { name: 'Mia', color: 0 });
});

const quiet = { all: () => {}, one: () => {} };

test('a room is removed once its last place is released', () => {
  const rooms = new RoomManager(() => quiet);
  const room = rooms.create('paint')!;
  assert.match(room.code, /^[A-Z]{4}$/);
  const mia = must(room.join('Mia'));
  room.disconnect(mia.playerId);
  for (let i = 0; i < 3599; i++) rooms.tick();
  assert.equal(rooms.get(room.code), room);
  rooms.tick();
  assert.equal(rooms.get(room.code), undefined);
});

test('there is a limit on rooms', () => {
  const rooms = new RoomManager(() => quiet);
  for (let i = 0; i < MAX_ROOMS; i++) must(rooms.create('paint')!.join('x'));
  assert.equal(rooms.create('paint'), null);
  assert.equal(rooms.summaries().length, MAX_ROOMS);
});

test('one broken room does not stop the others', (t) => {
  t.mock.method(console, 'error', () => {});
  const rooms = new RoomManager(() => quiet);
  const broken = rooms.create('paint')!;
  must(broken.join('Mia'));
  broken.tick = () => { throw new Error('boom'); };
  const fine = rooms.create('paint')!;
  const sam = must(fine.join('Sam'));
  rooms.tick();
  assert.ok(fine.scores()[sam.playerId]! > 0);
  assert.equal(rooms.get(broken.code), undefined);
});

test('hot potato has no clock and ends when one player is left', () => {
  const { room, players: [mia] } = setup(['Mia', 'Sam'], TIMINGS, 'potato');
  assert.equal(room.summary().game, 'potato');
  room.start(mia!.playerId);
  ticks(room, 90);
  assert.equal(phase(room), 'round');
  assert.equal(room.state().msLeft, null);
  for (let i = 0; i < 1000 && phase(room) === 'round'; i++) room.tick();
  assert.equal(phase(room), 'results');
  const [first, second] = room.state().results!;
  assert.deepEqual([first!.won, second!.won], [true, false]);
  assert.equal(room.state().standings[0]!.wins, 1);
  ticks(room, 240);
  assert.equal(phase(room), 'warmup');
  assert.equal(room.state().game, 'potato');
});

test('falling floor ends when nobody is left, and falling together is a tie', () => {
  const { room, players: [mia] } = setup(['Mia', 'Sam'], TIMINGS, 'floor');
  room.start(mia!.playerId);
  ticks(room, 90);
  assert.equal(room.state().msLeft, null);
  for (let i = 0; i < 300 && phase(room) === 'round'; i++) room.tick();
  assert.equal(phase(room), 'results');
  assert.deepEqual(room.state().results!.map((r) => [r.won, r.share]), [[true, 1], [true, 1]]);
});

test('a snake round ends when time is up, or sooner if only one is left', () => {
  const timings = { ...TIMINGS, countdown: 1, round: 30, results: 5 };
  const timed = setup(['Mia', 'Sam'], timings, 'snake');
  timed.room.start(timed.players[0]!.playerId);
  ticks(timed.room, 30);
  assert.equal(phase(timed.room), 'round');
  ticks(timed.room, 1);
  assert.equal(phase(timed.room), 'results');
  const results = timed.room.state().results!;
  assert.ok(results[0]!.won);
  assert.ok(results.every((r) => r.share > 0), 'both were still in');

  const early = setup(['Mia', 'Sam'], { ...timings, round: 3000 }, 'snake');
  early.room.start(early.players[0]!.playerId);
  ticks(early.room, 2);
  early.room.leave(early.players[1]!.playerId);
  assert.equal(phase(early.room), 'round', 'there is a moment to see who won');
  let waited = 0;
  while (phase(early.room) === 'round' && waited < 100) { early.room.tick(); waited++; }
  assert.equal(phase(early.room), 'results');
});

test('a football match that is level goes to extra time, which has no clock', () => {
  const timings = { ...TIMINGS, countdown: 1, round: 20, results: 5 };
  const { room, players: [mia] } = setup(['Mia', 'Sam'], timings, 'football');
  room.start(mia!.playerId);
  ticks(room, 1);
  assert.equal(Math.round(room.state().msLeft!), 1000, 'half as long again as other games');
  ticks(room, 30);
  assert.equal(phase(room), 'round');
  assert.equal(room.state().msLeft, null);
  ticks(room, 3000);
  for (let i = 0; i < 5 && phase(room) !== 'results'; i++) room.tick();
  assert.equal(room.state().standings.reduce((n, s) => n + s.wins, 0), 0, 'nobody wins a draw');
});

test('everyone on the winning football team gets the win', () => {
  const { room, players } = setup(['Mia', 'Sam', 'Lee'], { ...TIMINGS, countdown: 1 }, 'football');
  room.start(players[0]!.playerId);
  ticks(room, 1);
  room.leave(players[1]!.playerId);
  ticks(room, 1);
  assert.equal(phase(room), 'results');
  assert.deepEqual(room.state().results!.map((r) => r.won), [true, true]);
});
