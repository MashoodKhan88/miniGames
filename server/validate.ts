import { CHAT_MAX, GAME_IDS, type GameId, NAME_MAX, ROOM_CODE_LENGTH } from '../shared/constants.ts';
import type { Axis, Input } from '../shared/protocol.ts';

// Anyone can send anything to a server. Each of these takes an unknown value
// and returns a clean one, or null if it can't be used.

const MAX_INPUTS_PER_MESSAGE = 30;
/** Control and invisible formatting characters, except the joiner used in emoji */
const INVISIBLE = /[\p{Cc}\p{Cf}]/gu;
const VISIBLE = /[\p{L}\p{N}\p{P}\p{S}]/u;

const clean = (text: string) => text.replace(INVISIBLE, (c) => (c === '\u200d' ? c : ' ')).trim();

export function parseName(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > NAME_MAX * 4) return null;
  const name = clean(value).replace(/\s+/g, ' ');
  return name.length <= NAME_MAX && VISIBLE.test(name) ? name : null;
}

export function parseCode(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 20) return null;
  const code = value.trim().toUpperCase();
  return code.length === ROOM_CODE_LENGTH && /^[A-Z]+$/.test(code) ? code : null;
}

export function parseChat(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > CHAT_MAX * 2) return null;
  const text = clean(value);
  return text.length <= CHAT_MAX && VISIBLE.test(text) ? text : null;
}

export function parseGame(value: unknown): GameId | null {
  return GAME_IDS.find((id) => id === value) ?? null;
}

export function parseInputs(value: unknown): Input[] | null {
  if (!Array.isArray(value) || value.length > MAX_INPUTS_PER_MESSAGE) return null;
  const inputs: Input[] = [];
  for (const item of value as unknown[]) {
    if (typeof item !== 'object' || item === null) return null;
    const { seq, dx, dy, dash, steer } = item as Record<string, unknown>;
    if (!Number.isSafeInteger(seq) || (seq as number) < 0) return null;
    if (!isAxis(dx) || !isAxis(dy) || typeof dash !== 'boolean') return null;
    if (steer !== undefined && !(typeof steer === 'number' && Math.abs(steer) <= 1)) return null;
    inputs.push({ seq: seq as number, dx, dy, dash, ...(steer !== undefined && { steer }) });
  }
  return inputs;
}

const isAxis = (value: unknown): value is Axis => value === -1 || value === 0 || value === 1;
