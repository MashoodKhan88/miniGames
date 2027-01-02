import { randomUUID } from 'node:crypto';
import {
  CHAT_BURST, CHAT_HISTORY, CHAT_WINDOW_TICKS, type GameId, MAX_PLAYERS, MIN_PLAYERS,
  NAME_MAX, SOLO_GAMES, TICK_MS, TIMINGS, type Timings,
} from '../shared/constants.ts';
import type {
  ChatMessage, Input, Phase, RoomState, RoomSummary, RoundResult, ServerToClient,
} from '../shared/protocol.ts';
import { createGame } from './games/index.ts';
import type { MiniGame } from './games/types.ts';

type Event = keyof ServerToClient;
type Payload<E extends Event> = Parameters<ServerToClient[E]>[0];

/** How a room reaches its players, without knowing about sockets. */
export type Send = {
  all<E extends Event>(event: E, payload: Payload<E>): void;
  one<E extends Event>(playerId: string, event: E, payload: Payload<E>): void;
};

export type Joined = { ok: true; playerId: string; token: string } | { ok: false; error: string };

type Member = {
  id: string;
  /** Known only to this player's browser. Presenting it reclaims their place. */
  token: string;
  name: string;
  color: number;
  /** Ticks until a dropped player's place is released, or null while connected */
  holdLeft: number | null;
  wins: number;
  totalShare: number;
  chatTicks: number[];
};

/**
 * One group of people playing together: who is here, who is host, which phase
 * they are in, what they have said and how many rounds each has won.
 */
export class Room {
  readonly code: string;
  readonly game: GameId;

  #game: MiniGame;
  #send: Send;
  #timings: Timings;

  /** In order of arrival */
  #members: Member[] = [];
  #phase: Phase = 'warmup';
  #phaseLeft: number | null = null;
  #results: RoundResult[] | null = null;
  #chat: ChatMessage[] = [];
  #nextChatId = 1;
  #tick = 0;

  constructor(code: string, options: { game: GameId; send: Send; timings?: Timings }) {
    this.code = code;
    this.game = options.game;
    this.#game = createGame(options.game);
    this.#send = options.send;
    this.#timings = options.timings ?? TIMINGS;
  }

  get size(): number {
    return this.#members.length;
  }

  // --- People ------------------------------------------------------------------

  join(name: string): Joined {
    if (this.size >= MAX_PLAYERS) return { ok: false, error: 'That room is full.' };

    const taken = new Set(this.#members.map((m) => m.color));
    let color = 0;
    while (taken.has(color)) color++;

    const member: Member = {
      id: randomUUID().slice(0, 8),
      token: randomUUID(),
      name: this.#uniqueName(name),
      color,
      holdLeft: null,
      wins: 0,
      totalShare: 0,
      chatTicks: [],
    };
    this.#members.push(member);
    this.#game.addPlayer(member.id, color);
    this.#say(null, `${member.name} joined`);
    this.#announce();
    return { ok: true, playerId: member.id, token: member.token };
  }

  /** Gives a dropped or refreshed player their place back. */
  resume(token: string): Joined {
    const member = this.#members.find((m) => m.token === token);
    if (!member) return { ok: false, error: 'Your place in that room has been released.' };
    member.holdLeft = null;
    this.#announce();
    return { ok: true, playerId: member.id, token };
  }

  /** Sends someone who has just arrived everything they need to catch up. */
  welcome(playerId: string): void {
    this.#send.one(playerId, 'room', this.state());
    this.#send.one(playerId, 'snapshot', this.#game.snapshot());
    this.#send.one(playerId, 'chatHistory', this.#chat);
  }

  disconnect(playerId: string): void {
    const member = this.#member(playerId);
    if (!member) return;
    member.holdLeft = this.#phase === 'warmup' ? this.#timings.warmupHold : this.#timings.hold;
    this.#announce();
  }

  leave(playerId: string): void {
    const member = this.#member(playerId);
    if (!member) return;
    this.#members = this.#members.filter((m) => m !== member);
    this.#game.removePlayer(playerId);
    this.#say(null, `${member.name} left`);
    this.#announce();
  }

  // --- What players can do -------------------------------------------------------

  /** Returns why the game can't start, or null if it has. */
  start(playerId: string): string | null {
    if (playerId !== this.#host?.id) return 'Only the host can start the game.';
    if (this.#phase !== 'warmup') return 'The game has already started.';
    const here = this.#members.filter((m) => m.holdLeft === null).length;
    if (here < MIN_PLAYERS && !SOLO_GAMES.includes(this.game)) return 'You need at least one more player to start.';
    for (const member of this.#members) {
      if (member.holdLeft !== null) member.holdLeft = Math.min(member.holdLeft, this.#timings.hold);
    }
    this.#enter('countdown');
    return null;
  }

  input(playerId: string, inputs: Input[]): void {
    this.#game.input(playerId, inputs);
  }

  /** Returns why the message wasn't sent, or null if it was. */
  chat(playerId: string, text: string): string | null {
    const member = this.#member(playerId);
    if (!member) return 'You are not in this room.';
    member.chatTicks = member.chatTicks.filter((t) => t > this.#tick - CHAT_WINDOW_TICKS);
    if (member.chatTicks.length >= CHAT_BURST) return 'Wait a few seconds before sending more.';
    member.chatTicks.push(this.#tick);
    this.#say({ name: member.name, color: member.color }, text);
    return null;
  }

  // --- Time ------------------------------------------------------------------------

  tick(): void {
    this.#tick++;
    for (const member of [...this.#members]) {
      if (member.holdLeft !== null && --member.holdLeft <= 0) this.leave(member.id);
    }

    this.#game.tick();
    this.#send.all('tick', this.#game.changes());

    const timeUp = this.#phaseLeft !== null && --this.#phaseLeft <= 0;
    if (timeUp && this.#phase === 'round' && this.#game.extraTime?.()) {
      this.#phaseLeft = null;
      this.#announce();
    } else if (timeUp || (this.#phase === 'round' && this.#game.finished)) this.#advance();
  }

  #advance(): void {
    if (this.#phase === 'countdown') {
      this.#enter('round');
    } else if (this.#phase === 'round') {
      this.#results = this.#scoreRound();
      this.#enter('results');
    } else {
      this.#results = null;
      this.#enter('warmup');
    }
  }

  #enter(phase: Phase): void {
    this.#phase = phase;
    const endless = phase === 'warmup' || (phase === 'round' && !this.#game.timed);
    this.#phaseLeft = endless ? null : this.#timings[phase as keyof Timings];
    if (phase === 'round' && this.#phaseLeft !== null) this.#phaseLeft *= this.#game.length ?? 1;
    if (phase === 'countdown' || phase === 'warmup') this.#game.reset(phase === 'warmup');
    this.#game.setFrozen(phase === 'countdown' || phase === 'results');
    this.#send.all('snapshot', this.#game.snapshot());
    this.#announce();
  }

  #scoreRound(): RoundResult[] {
    const scores = this.#game.scores();
    const best = Math.max(...Object.values(scores));
    const winners = this.#game.winners?.() ?? Object.keys(scores).filter((id) => scores[id]! > 0 && scores[id] === best);
    return this.#members
      .map((member) => {
        const share = (scores[member.id] ?? 0) / this.#game.maxScore;
        const won = winners.includes(member.id);
        if (won) member.wins++;
        member.totalShare += share;
        return { id: member.id, name: member.name, color: member.color, share, won };
      })
      .sort((a, b) => b.share - a.share);
  }

  // --- What others can see -----------------------------------------------------------

  scores(): Record<string, number> {
    return this.#game.scores();
  }

  state(): RoomState {
    return {
      code: this.code,
      hostId: this.#host?.id ?? '',
      game: this.game,
      phase: this.#phase,
      msLeft: this.#phaseLeft === null ? null : this.#phaseLeft * TICK_MS,
      players: this.#members.map(({ id, name, color, holdLeft }) => ({
        id, name, color, connected: holdLeft === null,
      })),
      standings: this.#members
        .map(({ id, wins, totalShare }) => ({ id, wins, totalShare }))
        .sort((a, b) => b.wins - a.wins || b.totalShare - a.totalShare),
      results: this.#results,
    };
  }

  summary(): RoomSummary {
    return {
      code: this.code,
      host: this.#host?.name ?? '',
      players: this.size,
      max: MAX_PLAYERS,
      phase: this.#phase,
      game: this.game,
    };
  }

  #announce(): void {
    this.#send.all('room', this.state());
  }

  #say(from: ChatMessage['from'], text: string): void {
    const message = { id: this.#nextChatId++, from, text };
    this.#chat = [...this.#chat, message].slice(-CHAT_HISTORY);
    this.#send.all('chat', message);
  }

  /** Whoever has been here longest and is connected, so a room is never stuck waiting */
  get #host(): Member | undefined {
    return this.#members.find((m) => m.holdLeft === null) ?? this.#members[0];
  }

  #member(id: string): Member | undefined {
    return this.#members.find((m) => m.id === id);
  }

  #uniqueName(name: string): string {
    const taken = new Set(this.#members.map((m) => m.name.toLowerCase()));
    let candidate = name;
    for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
      const suffix = ` ${n}`;
      candidate = name.slice(0, NAME_MAX - suffix.length).trimEnd() + suffix;
    }
    return candidate;
  }
}
