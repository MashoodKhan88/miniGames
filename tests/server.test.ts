import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { io, type Socket } from 'socket.io-client';
import { createApp, type App } from '../server/app.ts';
import { lanOrigin } from '../server/lan.ts';
import type { GameId } from '../shared/constants.ts';
import type {
  ClientToServer, GameSnapshot, GameTick, JoinReply, RoomState, RoomSummary, ServerToClient,
} from '../shared/protocol.ts';

let app: App;
const open: Player[] = [];

before(async () => {
  app = await createApp({
    port: 0, host: '127.0.0.1', mode: 'test',
    timings: { countdown: 3, round: 45, results: 30, hold: 30, warmupHold: 30 },
  });
});
after(async () => {
  for (const p of open) p.socket.disconnect();
  await app.close();
});

/** A minimal player that keeps its own copy of the game, as a browser would. */
class Player {
  socket: Socket<ServerToClient, ClientToServer>;
  room: RoomState | null = null;
  lobby: RoomSummary[] = [];
  online = 0;
  floor: number[] = [];
  scores: Record<string, number> = {};
  last: GameSnapshot | GameTick | null = null;
  closed: string | null = null;
  seq = 0;

  constructor() {
    this.socket = io(`http://127.0.0.1:${app.port}`, { transports: ['websocket'], forceNew: true });
    this.socket.on('room', (r) => { this.room = r; });
    this.socket.on('lobby', (l) => { this.lobby = l; });
    this.socket.on('online', (n) => { this.online = n; });
    this.socket.on('closed', (r) => { this.closed = r; });
    this.socket.on('snapshot', (s) => { this.floor = s.floor; this.scores = s.scores; this.last = s; });
    this.socket.on('tick', (t) => {
      for (let i = 0; i < t.tiles.length; i += 2) this.floor[t.tiles[i]!] = t.tiles[i + 1]!;
      if (t.scores) this.scores = t.scores;
      this.last = t;
    });
    open.push(this);
  }
  create = (name: string, game: GameId = 'paint') => new Promise<JoinReply>((r) => this.socket.emit('create', name, game, r));
  join = (code: string, name: string) => new Promise<JoinReply>((r) => this.socket.emit('join', code, name, r));
  resume = (code: string, token: string) => new Promise<JoinReply>((r) => this.socket.emit('resume', code, token, r));
  start = () => new Promise<string | null>((r) => this.socket.emit('start', r));
  walk(dx: -1 | 0 | 1, dy: -1 | 0 | 1) { this.socket.emit('input', [{ seq: ++this.seq, dx, dy, dash: false }]); }
  frame = (id: string) => this.last!.players.find((p) => p.id === id)!;
}

async function until(what: string, check: () => boolean, ms = 4000) {
  const deadline = Date.now() + ms;
  while (!check()) {
    if (Date.now() > deadline) assert.fail(`Timed out waiting: ${what}`);
    await new Promise((r) => setTimeout(r, 10));
  }
}
function must(reply: JoinReply) {
  assert.ok(reply.ok, JSON.stringify(reply));
  return reply;
}

test('two players play a round and end with the same floor and scores', async () => {
  const mia = new Player();
  const sam = new Player();
  const { code } = must(await mia.create('Mia'));
  must(await sam.join(code.toLowerCase(), 'Sam'));
  assert.equal(await mia.start(), null);
  await until('round to start', () => mia.room?.phase === 'round');
  const walking = setInterval(() => { mia.walk(-1, 1); sam.walk(1, 0); }, 33);
  await until('results', () => mia.room?.phase === 'results' && sam.room?.phase === 'results');
  clearInterval(walking);
  const settled = mia.last!.tick + 8;
  await until('both to settle', () => mia.last!.tick >= settled && sam.last!.tick >= settled);
  assert.ok(mia.floor.some((t) => t === 1) && mia.floor.some((t) => t === 2));
  assert.deepEqual(mia.floor, sam.floor);
  assert.deepEqual(mia.scores, sam.scores);
  assert.deepEqual(mia.room!.results, sam.room!.results);
});

test('rooms appear in the lobby and go when everyone leaves', async () => {
  const watcher = new Player();
  const mia = new Player();
  const { code } = must(await mia.create('Mia'));
  await until('room to be listed', () => watcher.lobby.some((r) => r.code === code && r.host === 'Mia'));
  mia.socket.emit('leave');
  await until('room to go', () => !watcher.lobby.some((r) => r.code === code));
});

test('the lobby hears how many people are online, including those in rooms', async () => {
  const watcher = new Player();
  await until('the first count', () => watcher.online > 0);
  const before = watcher.online;
  const other = new Player();
  await until('one more', () => watcher.online === before + 1);
  await other.create('Ana');
  const late = new Player();
  await until('someone in a room still counts', () => watcher.online === before + 2 && late.online === before + 2);
  other.socket.disconnect();
  late.socket.disconnect();
  await until('they are gone', () => watcher.online === before);
});

test('a dropped player resumes, is told where numbering got to, and can move', async () => {
  const mia = new Player();
  const { code, playerId, token } = must(await mia.create('Mia'));
  for (let i = 0; i < 10; i++) mia.walk(-1, 0);
  await until('inputs to land', () => mia.frame(playerId).lastSeq === 10);
  mia.socket.disconnect();

  const back = new Player();
  assert.equal(must(await back.resume(code, token)).playerId, playerId);
  await until('snapshot', () => back.last !== null);
  const { x } = back.frame(playerId);
  back.seq = back.frame(playerId).lastSeq;
  assert.equal(back.seq, 10);
  back.walk(-1, 0);
  await until('next input to land', () => back.frame(playerId).lastSeq === 11);
  assert.ok(back.frame(playerId).x < x);
});

test('opening the same place twice hands it to the newer connection', async () => {
  const mia = new Player();
  const { code, token, playerId } = must(await mia.create('Mia'));
  const second = new Player();
  must(await second.resume(code, token));
  await until('first tab to be told', () => mia.closed !== null);
  mia.socket.disconnect();
  await until('time to pass', () => (second.last?.tick ?? 0) > 50);
  assert.equal(second.room!.players.find((p) => p.id === playerId)!.connected, true);
});

test('a room plays the game it was made for, and the lobby says which', async () => {
  const watcher = new Player();
  const mia = new Player();
  const { code } = must(await mia.create('Mia', 'potato'));
  await until('snapshot', () => mia.last !== null);
  assert.equal(mia.room!.game, 'potato');
  assert.ok(mia.last!.potato);
  await until('room to be listed', () => watcher.lobby.some((r) => r.code === code && r.game === 'potato'));
});

test('a room for a game that does not exist is refused', async () => {
  const reply = await new Player().create('Mia', 'chess' as GameId);
  assert.ok(!reply.ok);
  assert.match(reply.error, /no such game/i);
});

test('a place that has expired is refused', async () => {
  const mia = new Player();
  const sam = new Player();
  const { code, token } = must(await mia.create('Mia'));
  must(await sam.join(code, 'Sam'));
  mia.socket.disconnect();
  await until('place to be released', () => sam.room?.players.length === 1);
  const back = new Player();
  assert.equal((await back.resume(code, token)).ok, false);
});

test('bad names, unknown codes and full rooms are explained', async () => {
  const p = new Player();
  const error = async (reply: Promise<JoinReply>) => {
    const r = await reply;
    assert.ok(!r.ok);
    return r.error;
  };
  assert.match(await error(p.create('  ')), /name/i);
  assert.match(await error(p.join('ZZZZ', 'Mia')), /no room/i);
  const { code } = must(await p.create('Host'));
  for (let i = 0; i < 7; i++) must(await new Player().join(code, `P${i}`));
  assert.match(await error(new Player().join(code, 'Late')), /full/i);
});

test('garbage on every event leaves the room working', async () => {
  const mia = new Player();
  const { playerId } = must(await mia.create('Mia'));
  const raw = mia.socket as unknown as { emit: (e: string, ...a: unknown[]) => void };
  const junk: unknown[][] = [[], [null], [1], ['x'], [{}], [[null]], [[{ seq: 'x' }]], [{ length: 5 }, 'not a function'], [null, null, null]];
  for (const event of ['input', 'chat', 'start', 'create', 'join', 'resume', 'nonsense']) {
    for (const args of junk) if (event !== 'create' || typeof args[0] !== 'string') raw.emit(event, ...args);
  }
  mia.walk(1, 0);
  await until('input to land', () => mia.frame(playerId).lastSeq === 1);
  assert.equal(mia.room!.players.length, 1);
});

test('the shareable address prefers a home network', () => {
  const ip = (address: string, internal = false) => [{ address, internal, family: 'IPv4' as const }];
  assert.equal(lanOrigin(3000, { lo: ip('127.0.0.1', true), vm: ip('172.20.0.1'), wifi: ip('192.168.1.7') }), 'http://192.168.1.7:3000');
  assert.equal(lanOrigin(3000, { lo: ip('127.0.0.1', true) }), null);
});
