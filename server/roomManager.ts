import { randomInt } from 'node:crypto';
import { MAX_ROOMS, ROOM_CODE_LENGTH, type Timings } from '../shared/constants.ts';
import type { RoomSummary } from '../shared/protocol.ts';
import { PaintArena } from './games/paintArena.ts';
import { Room, type Send } from './room.ts';

/** No vowels, so codes can't spell anything, and no letters that look like others */
const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';

/** Every open room on this server. */
export class RoomManager {
  #rooms = new Map<string, Room>();
  #sendTo: (code: string) => Send;
  #timings: Timings | undefined;

  constructor(sendTo: (code: string) => Send, timings?: Timings) {
    this.#sendTo = sendTo;
    this.#timings = timings;
  }

  /** Returns null when the server is full. */
  create(): Room | null {
    if (this.#rooms.size >= MAX_ROOMS) return null;
    let code: string;
    do {
      code = Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join('');
    } while (this.#rooms.has(code));

    const room = new Room(code, {
      game: new PaintArena(),
      send: this.#sendTo(code),
      ...(this.#timings && { timings: this.#timings }),
    });
    this.#rooms.set(code, room);
    return room;
  }

  get(code: string): Room | undefined {
    return this.#rooms.get(code);
  }

  /** Advances every room. A room that fails is closed so the rest carry on. */
  tick(): void {
    for (const [code, room] of this.#rooms) {
      try {
        room.tick();
      } catch (error) {
        console.error(`Room ${code} failed and was closed:`, error);
        this.#rooms.delete(code);
        this.#sendTo(code).all('closed', 'Something went wrong in that room, so it was closed.');
        continue;
      }
      if (room.size === 0) this.#rooms.delete(code);
    }
  }

  summaries(): RoomSummary[] {
    return [...this.#rooms.values()].filter((r) => r.size > 0).map((r) => r.summary());
  }
}
