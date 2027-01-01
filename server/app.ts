import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { Server, type Socket } from 'socket.io';
import { TICK_MS, type Timings } from '../shared/constants.ts';
import type { ClientToServer, JoinReply, ServerToClient } from '../shared/protocol.ts';
import { lanOrigin } from './lan.ts';
import type { Joined, Room, Send } from './room.ts';
import { RoomManager } from './roomManager.ts';
import { parseChat, parseCode, parseGame, parseInputs, parseName } from './validate.ts';

export type App = { port: number; close(): Promise<void> };
export type AppOptions = {
  port: number;
  host?: string;
  /** dev builds the client on request, production serves dist/, test serves nothing */
  mode: 'dev' | 'production' | 'test';
  timings?: Timings;
};

type SocketData = { place?: { code: string; playerId: string } };
type Client = Socket<ClientToServer, ServerToClient, Record<string, never>, SocketData>;

const LOBBY = 'lobby';
const LOBBY_EVERY_TICKS = 8;
const NO_NAME = 'Enter a name of 1 to 16 characters.';

export async function createApp({ port, host, mode, timings }: AppOptions): Promise<App> {
  const web = express();
  const http = createServer(web);
  const io = new Server<ClientToServer, ServerToClient, Record<string, never>, SocketData>(http, {
    maxHttpBufferSize: 16_384,
  });
  const closeWeb = await serveClient(web, mode);

  /** Which connection currently holds each player's place */
  const connections = new Map<string, Client>();

  const sendTo = (code: string): Send => ({
    all: (event, payload) => { (io.to(code).emit as Emit)(event, payload); },
    one: (playerId, event, payload) => {
      const socket = connections.get(playerId);
      if (socket) (socket.emit as Emit).call(socket, event, payload);
    },
  });
  const rooms = new RoomManager(sendTo, timings);

  const roomOf = (socket: Client): Room | undefined =>
    socket.data.place && rooms.get(socket.data.place.code);

  function enterLobby(socket: Client): void {
    void socket.join(LOBBY);
    socket.emit('lobby', rooms.summaries());
    socket.emit('online', io.sockets.sockets.size);
  }

  /** Detaches a connection from its room without deciding what happens to the place. */
  function detach(socket: Client): void {
    const { place } = socket.data;
    if (!place) return;
    void socket.leave(place.code);
    connections.delete(place.playerId);
    delete socket.data.place;
  }

  function leaveRoom(socket: Client): void {
    const room = roomOf(socket);
    const playerId = socket.data.place?.playerId;
    detach(socket);
    if (room && playerId) room.leave(playerId);
  }

  function takePlace(socket: Client, room: Room, joined: Joined, reply: Reply<JoinReply>): void {
    if (!joined.ok) return reply(joined);

    const previous = connections.get(joined.playerId);
    if (previous && previous !== socket) {
      detach(previous);
      previous.emit('closed', 'You opened this game somewhere else, so it stopped here.');
      enterLobby(previous);
    }

    socket.data.place = { code: room.code, playerId: joined.playerId };
    connections.set(joined.playerId, socket);
    void socket.leave(LOBBY);
    void socket.join(room.code);
    reply({ ...joined, code: room.code });
    room.welcome(joined.playerId);
  }

  io.on('connection', (socket: Client) => {
    socket.emit('info', { lanOrigin: host ? null : lanOrigin(actualPort()) });
    enterLobby(socket);

    // Arguments are whatever the other side chose to send, so they are treated
    // as unknown until checked, and a failure never goes further than this.
    const on = (event: keyof ClientToServer, handle: (...args: unknown[]) => void) => {
      (socket.on as (event: string, listener: (...args: unknown[]) => void) => void).call(socket, event, (...args) => {
        try {
          handle(...args);
        } catch (error) {
          console.error(`Problem handling "${event}":`, error);
        }
      });
    };

    on('create', (rawName, rawGame, rawReply) => {
      const reply = replier<JoinReply>(rawReply);
      const name = parseName(rawName);
      if (!name) return reply({ ok: false, error: NO_NAME });
      const game = parseGame(rawGame);
      if (!game) return reply({ ok: false, error: 'There is no such game.' });
      leaveRoom(socket);
      const room = rooms.create(game);
      if (!room) return reply({ ok: false, error: 'The server is full. Try again in a few minutes.' });
      takePlace(socket, room, room.join(name), reply);
    });

    on('join', (rawCode, rawName, rawReply) => {
      const reply = replier<JoinReply>(rawReply);
      const name = parseName(rawName);
      if (!name) return reply({ ok: false, error: NO_NAME });
      const code = parseCode(rawCode);
      const room = code && rooms.get(code);
      if (!room) return reply({ ok: false, error: 'There is no room with that code. It may have closed.' });
      if (roomOf(socket) === room) return reply({ ok: false, error: 'You are already in that room.' });
      leaveRoom(socket);
      takePlace(socket, room, room.join(name), reply);
    });

    on('resume', (rawCode, token, rawReply) => {
      const reply = replier<JoinReply>(rawReply);
      const code = parseCode(rawCode);
      const room = code && rooms.get(code);
      if (!room || typeof token !== 'string') return reply({ ok: false, error: 'That room has closed.' });
      const joined = room.resume(token);
      if (joined.ok && socket.data.place && socket.data.place.playerId !== joined.playerId) leaveRoom(socket);
      takePlace(socket, room, joined, reply);
    });

    on('leave', () => {
      leaveRoom(socket);
      enterLobby(socket);
    });

    on('start', (rawReply) => {
      const room = roomOf(socket);
      replier<string | null>(rawReply)(room ? room.start(socket.data.place!.playerId) : 'You are not in a room.');
    });

    on('input', (raw) => {
      const inputs = parseInputs(raw);
      if (inputs) roomOf(socket)?.input(socket.data.place!.playerId, inputs);
    });

    on('chat', (raw, rawReply) => {
      const reply = replier<string | null>(rawReply);
      const text = parseChat(raw);
      const room = roomOf(socket);
      if (!room) return reply('You are not in a room.');
      reply(text ? room.chat(socket.data.place!.playerId, text) : 'Messages can be up to 200 characters.');
    });

    socket.on('disconnect', () => {
      const room = roomOf(socket);
      const playerId = socket.data.place?.playerId;
      detach(socket);
      if (room && playerId) room.disconnect(playerId);
    });
  });

  let ticks = 0;
  let lastLobby = '';
  let lastOnline = 0;
  const stopClock = startClock(() => {
    rooms.tick();
    if (++ticks % LOBBY_EVERY_TICKS !== 0) return;
    const summaries = rooms.summaries();
    const lobby = JSON.stringify(summaries);
    if (lobby !== lastLobby) io.to(LOBBY).emit('lobby', summaries);
    lastLobby = lobby;
    const online = io.sockets.sockets.size;
    if (online !== lastOnline) io.to(LOBBY).emit('online', online);
    lastOnline = online;
  });

  const actualPort = () => (http.address() as AddressInfo).port;
  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(port, host, resolve);
  });

  return {
    port: actualPort(),
    async close() {
      stopClock();
      await io.close();
      await closeWeb();
    },
  };
}

type Emit = (event: string, payload: unknown) => void;
type Reply<T> = (value: T) => void;

/** The reply function a client passed, or a stand-in if it didn't pass one. */
const replier = <T>(value: unknown): Reply<T> =>
  typeof value === 'function' ? (value as Reply<T>) : () => {};

/**
 * Calls `tick` 30 times a second on average. Timers fire a little late, so this
 * measures how much time has really passed and runs however many ticks are due.
 */
function startClock(tick: () => void): () => void {
  let last = performance.now();
  let owed = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    // After a long pause (a laptop asleep, say), carry on rather than race to catch up
    owed = Math.min(owed + now - last, TICK_MS * 5);
    last = now;
    for (; owed >= TICK_MS; owed -= TICK_MS) tick();
  }, 8);
  return () => clearInterval(timer);
}

async function serveClient(web: express.Express, mode: AppOptions['mode']): Promise<() => Promise<void>> {
  if (mode === 'dev') {
    const { createServer: createVite } = await import('vite');
    const vite = await createVite({ server: { middlewareMode: true }, appType: 'spa' });
    web.use(vite.middlewares);
    return () => vite.close();
  }
  if (mode === 'production') web.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
  return async () => {};
}
