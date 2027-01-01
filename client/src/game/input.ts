import type { Axis } from '../../../shared/protocol.ts';

const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'dash'> = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'dash',
};

export type Direction = { dx: Axis; dy: Axis };

/** What the player is pressing, on a keyboard or a touchscreen. Keys go by position, so WASD works on any layout. */
export class KeyState {
  #held = new Set<string>();
  #dashTapped = false;
  #stick: Direction = { dx: 0, dy: 0 };

  /** Returns whether the key is one the game uses. */
  press(code: string): boolean {
    const action = KEYS[code];
    if (!action) return false;
    this.#held.add(code);
    if (action === 'dash') this.#dashTapped = true;
    return true;
  }

  release(code: string): void {
    this.#held.delete(code);
  }

  /** Point the thumb pad. It stays that way until told otherwise. */
  steer(direction: Direction): void {
    this.#stick = direction;
  }

  tapDash(): void {
    this.#dashTapped = true;
  }

  /** Let go of everything. Without this, a key held while switching windows sticks. */
  clear(): void {
    this.#held.clear();
    this.#dashTapped = false;
    this.#stick = { dx: 0, dy: 0 };
  }

  /** The controls for one tick. */
  read(): { dx: Axis; dy: Axis; dash: boolean } {
    const on = (action: string) => ([...this.#held].some((code) => KEYS[code] === action) ? 1 : 0);
    const dash = this.#dashTapped || on('dash') === 1;
    this.#dashTapped = false;
    const dx = (on('right') - on('left')) as Axis;
    const dy = (on('down') - on('up')) as Axis;
    return dx === 0 && dy === 0 ? { ...this.#stick, dash } : { dx, dy, dash };
  }
}

/** Thumb movements smaller than this, in pixels, are ignored */
const DEAD_ZONE = 10;

/** The nearest of the eight directions to where a thumb is, measured from the stick's middle. */
export function stickDirection(x: number, y: number): Direction {
  if (Math.hypot(x, y) < DEAD_ZONE) return { dx: 0, dy: 0 };
  const angle = Math.round(Math.atan2(y, x) / (Math.PI / 4)) * (Math.PI / 4);
  // Adding 0 turns JavaScript's negative zero into an ordinary one
  return { dx: (Math.round(Math.cos(angle)) + 0) as Axis, dy: (Math.round(Math.sin(angle)) + 0) as Axis };
}

/**
 * Converts a movement on an upright phone into the game's own directions when
 * the picture has been turned a quarter clockwise to lie sideways.
 */
export const intoTurnedView = (x: number, y: number): { x: number; y: number } => ({ x: y, y: 0 - x });

/** Whether a key press is meant for whatever has focus rather than for the game. */
export function keyBelongsToPage(target: EventTarget | null, code: string): boolean {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return true;
  return code === 'Space' && (el.tagName === 'BUTTON' || el.tagName === 'A');
}
