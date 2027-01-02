import { useSyncExternalStore } from 'react';
import { io, type Socket } from 'socket.io-client';
import { type GameId, TICK_MS } from '../../shared/constants.ts';
import type {
  ChatMessage, ClientToServer, FootballState, Goal, Input, Item, JoinReply, RaceState, RoomState, RoomSummary, ServerToClient, Team,
} from '../../shared/protocol.ts';
import { ArenaState } from './game/arenaState.ts';
import { whoDied } from './game/deaths.ts';
import { RaceWorld } from './game/raceWorld.ts';
import { gamePage, goTo, HOME, roomInUrl, roomPage } from './route.ts';

/** `place` is where they finished, or null if nobody is left and it is a tie */
export type Death = { key: number; id: string; place: number | null };
/** As long as the animations in styles.css */
const DEATH_SHOWN_MS = 2800;
const GOAL_SHOWN_MS = 1800;

/** Kart race: what the screens show, which changes far less often than the race itself */
export type RaceNews = Pick<RaceState, 'track' | 'bots' | 'order' | 'times'> & {
  /** When the race ends for those still driving, on this computer's clock */
  endsAt: number | null;
  /** About our own kart */
  lap: number;
  item: Item | null;
  wrongWay: boolean;
};

/**
 * The connection to the server, and everything the screens need to know from it.
 *
 * Positions arrive 30 times a second and go straight into `arena`, or `world` in
 * Kart race, which the canvas reads. They never pass through React, which only hears about the
 * things that change a few times a second at most.
 */
export type NetState = {
  online: boolean;
  /** Finding out whether a place from before a refresh is still ours */
  resuming: boolean;
  /** Null until the server has told us */
  lobby: RoomSummary[] | null;
  /** How many people have the site open. Null until the server has told us. */
  peopleOnline: number | null;
  lanOrigin: string | null;
  /** Why we are out of the room, if it wasn't our choice */
  notice: string | null;
  playerId: string | null;
  arena: ArenaState | null;
  world: RaceWorld | null;
  room: RoomState | null;
  /** When this phase ends, on this computer's clock */
  phaseEndsAt: number | null;
  scores: Record<string, number>;
  /** The ids of players who are out of this round */
  out: string[];
  /** Players who went out in the last few seconds */
  deaths: Death[];
  /** Snake arena only: how long everyone is */
  lengths: Record<string, number>;
  /** Hot potato only: who has the bomb */
  holder: string | null;
  /** Mini football only: which team everyone is on, the score, and a goal in the last moment */
  teams: Record<string, Team> | null;
  goals: FootballState['goals'] | null;
  goal: (Goal & { key: number }) | null;
  race: RaceNews | null;
  chat: ChatMessage[];
};

const NO_ROOM = { playerId: null, arena: null, world: null, race: null, room: null, phaseEndsAt: null, scores: {}, out: [], deaths: [], lengths: {}, holder: null, teams: null, goals: null, goal: null, chat: [] };

let state: NetState = {
  online: false, resuming: savedPlace() !== null, lobby: null, peopleOnline: null, lanOrigin: null, notice: null, ...NO_ROOM,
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
socket.on('online', (peopleOnline) => update({ peopleOnline }));
socket.on('room', (room) => update({
  room, phaseEndsAt: room.msLeft === null ? null : performance.now() + room.msLeft,
}));
socket.on('snapshot', (snapshot) => {
  if (snapshot.race) state.world?.applySnapshot(snapshot);
  else state.arena?.applySnapshot(snapshot, performance.now());
  updateRace();
  update({ scores: snapshot.scores, out: snapshot.out ?? [], lengths: snapshot.lengths ?? {}, holder: snapshot.potato?.holder ?? null,
    teams: snapshot.teams ?? null, goals: snapshot.football?.goals ?? null });
});
socket.on('tick', (tick) => {
  if (state.race) {
    state.world!.applyTick(tick);
    return updateRace();
  }
  state.arena?.applyTick(tick, performance.now());
  if (tick.scores) update({ scores: tick.scores });
  if (tick.lengths) update({ lengths: tick.lengths });
  for (const id of whoDied(state.out, tick)) announceDeath(id, tick.players.length - tick.out!.length);
  // These come with every tick, but the screens only need to hear of a change
  if (tick.out && tick.out.join() !== state.out.join()) update({ out: tick.out });
  if (tick.teams) update({ teams: tick.teams });
  if (tick.football && tick.football.goals.join() !== state.goals?.join()) update({ goals: tick.football.goals });
  if (tick.goal) announceGoal(tick.goal);
  if (tick.potato && tick.potato.holder !== state.holder) update({ holder: tick.potato.holder });
});
socket.on('chatHistory', (chat) => update({ chat }));
socket.on('chat', (message) => update({ chat: [...state.chat, message].slice(-100) }));
socket.on('closed', (reason) => {
  leaveRoom(); // also puts us back on the lobby's mailing list
  update({ notice: reason });
});

/** Tells the screens about the race, if there is anything new to show. */
function updateRace(): void {
  const { world, race: old } = state;
  if (!world?.race) return;
  const { track, bots, order, times, endsIn } = world.race;
  const endsAt = endsIn === null ? null : (old?.endsAt ?? performance.now() + endsIn * TICK_MS);
  const race: RaceNews = { track, bots, order, times, endsAt, lap: world.mine?.lap ?? 0, item: world.mine?.item ?? null, wrongWay: world.wrongWay };
  const changed = !old || (Object.keys(race) as (keyof RaceNews)[]).some((key) => race[key] !== old[key]);
  if (changed) update({ race });
}

let deathCount = 0;
function announceDeath(id: string, stillIn: number): void {
  const key = ++deathCount;
  update({ deaths: [...state.deaths, { key, id, place: stillIn > 0 ? stillIn + 1 : null }] });
  setTimeout(() => update({ deaths: state.deaths.filter((d) => d.key !== key) }), DEATH_SHOWN_MS);
}

let goalCount = 0;
function announceGoal(goal: Goal): void {
  const key = ++goalCount;
  update({ goal: { ...goal, key } });
  setTimeout(() => { if (state.goal?.key === key) update({ goal: null }); }, GOAL_SHOWN_MS);
}

function enterRoom(reply: Extract<JoinReply, { ok: true }>): void {
  savePlace({ code: reply.code, token: reply.token });
  goTo(roomPage(reply.code));
  update({
    ...NO_ROOM,
    online: true,
    resuming: false,
    notice: null,
    playerId: reply.playerId,
    arena: new ArenaState(reply.playerId),
    world: new RaceWorld(reply.playerId),
  });
}

/** Back to the page of the game we were playing. */
function exitRoom(): void {
  const page = state.room ? gamePage(state.room.game) : HOME;
  savePlace(null);
  update(NO_ROOM);
  goTo(page, { replace: true });
}

// The browser's back button leaves the room, and decides the page by itself
addEventListener('popstate', () => {
  if (!state.room || roomInUrl() === state.room.code) return;
  socket.emit('leave');
  savePlace(null);
  update(NO_ROOM);
});

/** Each returns what went wrong, or null. */
export const createRoom = (name: string, game: GameId): Promise<string | null> =>
  new Promise((resolve) => socket.emit('create', name, game, (reply) => resolve(settle(reply))));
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

function savedPlace(): Place | null {
  try {
    const place = JSON.parse(sessionStorage.getItem(PLACE_KEY) ?? 'null') as Place | null;
    // Following a link to a different room means wanting that room instead
    const wanted = roomInUrl();
    return place && (!wanted || wanted === place.code) ? place : null;
  } catch {
    return null;
  }
}

function savePlace(place: Place | null): void {
  if (place) sessionStorage.setItem(PLACE_KEY, JSON.stringify(place));
  else sessionStorage.removeItem(PLACE_KEY);
}
