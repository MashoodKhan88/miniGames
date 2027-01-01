import { useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import type {
  ChatMessage, ClientToServer, Input, JoinReply, RoomState, RoomSummary, ServerToClient,
} from '../../shared/protocol.ts';
import { ArenaState } from './game/arenaState.ts';

/**
 * The connection to the server, and everything the screens need to know from it.
 *
 * Positions arrive 30 times a second and go straight into `arena`, which the
 * canvas reads. They never pass through React, which only hears about the
 * things that change a few times a second at most.
 */
export type NetState = {
  online: boolean;
  /** Finding out whether a place from before a refresh is still ours */
  resuming: boolean;
  lobby: RoomSummary[];
  lanOrigin: string | null;
  /** Why we are back in the lobby, if it wasn't our choice */
  notice: string | null;
  playerId: string | null;
  arena: ArenaState | null;
  room: RoomState | null;
  /** When this phase ends, on this computer's clock */
  phaseEndsAt: number | null;
  scores: Record<string, number>;
  chat: ChatMessage[];
};

const NO_ROOM = { playerId: null, arena: null, room: null, phaseEndsAt: null, scores: {}, chat: [] };

let state: NetState = {
  online: false, resuming: savedPlace() !== null, lobby: [], lanOrigin: null, notice: null, ...NO_ROOM,
};
const listeners = new Set<() => void>();

function update(change: Partial<NetState>): void {
  state = { ...state, ...change };
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
export const useNet = (): NetState => useSyncExternalStore(subscribe, () => state);

const socket: Socket<ServerToClient, ClientToServer> = io();

socket.on('connect', () => {
  // Not "online" to the rest of the page until we know whether we still have our place
  const place = savedPlace();
  if (!place) return update({ online: true, resuming: false });
  socket.emit('resume', place.code, place.token, (reply) => {
    if (reply.ok) return enterRoom(reply);
    savePlace(null);
    update({ ...NO_ROOM, online: true, resuming: false, notice: reply.error });
  });
});
socket.on('disconnect', () => update({ online: false }));
socket.on('info', ({ lanOrigin }) => update({ lanOrigin }));
socket.on('lobby', (lobby) => update({ lobby }));
socket.on('room', (room) => update({
  room, phaseEndsAt: room.msLeft === null ? null : performance.now() + room.msLeft,
}));
socket.on('snapshot', (snapshot) => {
  state.arena?.applySnapshot(snapshot, performance.now());
  update({ scores: snapshot.scores });
});
socket.on('tick', (tick) => {
  state.arena?.applyTick(tick, performance.now());
  if (tick.scores) update({ scores: tick.scores });
});
socket.on('chatHistory', (chat) => update({ chat }));
socket.on('chat', (message) => update({ chat: [...state.chat, message].slice(-100) }));
socket.on('closed', (reason) => {
  leaveRoom(); // also puts us back on the lobby's mailing list
  update({ notice: reason });
});

function enterRoom(reply: Extract<JoinReply, { ok: true }>): void {
  savePlace({ code: reply.code, token: reply.token });
  putCodeInUrl(reply.code);
  update({
    ...NO_ROOM,
    online: true,
    resuming: false,
    notice: null,
    playerId: reply.playerId,
    arena: new ArenaState(reply.playerId),
  });
}

function exitRoom(): void {
  savePlace(null);
  putCodeInUrl(null);
  update(NO_ROOM);
}

/** Each returns what went wrong, or null. */
export const createRoom = (name: string): Promise<string | null> =>
  new Promise((resolve) => socket.emit('create', name, (reply) => resolve(settle(reply))));
export const joinRoom = (code: string, name: string): Promise<string | null> =>
  new Promise((resolve) => socket.emit('join', code, name, (reply) => resolve(settle(reply))));
export const startGame = (): Promise<string | null> =>
  new Promise((resolve) => socket.emit('start', resolve));
export const sendChat = (text: string): Promise<string | null> =>
  new Promise((resolve) => socket.emit('chat', text, resolve));

function settle(reply: JoinReply): string | null {
  if (!reply.ok) return reply.error;
  enterRoom(reply);
  return null;
}

export function leaveRoom(): void {
  socket.emit('leave');
  exitRoom();
}

export function sendInputs(inputs: Input[]): void {
  if (socket.connected) socket.emit('input', inputs);
}

// --- Remembering our place, so a refresh doesn't lose it ---------------------------

type Place = { code: string; token: string };
const PLACE_KEY = 'paint-arena:place';

export const codeInUrl = (): string | null => new URLSearchParams(location.search).get('room');

function putCodeInUrl(code: string | null): void {
  history.replaceState(null, '', code ? `?room=${code}` : location.pathname);
}

function savedPlace(): Place | null {
  try {
    const place = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? 'null') as Place | null;
    // Following a link to a different room means wanting that room instead
    const wanted = codeInUrl()?.toUpperCase();
    return place && (!wanted || wanted === place.code) ? place : null;
  } catch {
    return null;
  }
}

function savePlace(place: Place | null): void {
  if (place) sessionStorage.setItem(PLACE_KEY, JSON.stringify(place));
  else sessionStorage.removeItem(PLACE_KEY);
}
