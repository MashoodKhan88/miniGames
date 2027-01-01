import type { Axis } from '../../../shared/protocol.ts';

const KEYS: Record<string, 'up' | 'down' | 'left' | 'right' | 'dash'> = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'dash',
};

/** Which controls are held down. Uses key positions, so WASD works on any layout. */
export class KeyState {
  #held = new Set<string>();
  #dashTapped = false;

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

  /** Let go of everything. Without this, a key held while switching windows sticks. */
  clear(): void {
    this.#held.clear();
    this.#dashTapped = false;
  }

  /** The controls for one tick. */
  read(): { dx: Axis; dy: Axis; dash: boolean } {
    const on = (action: string) => ([...this.#held].some((code) => KEYS[code] === action) ? 1 : 0);
    const dash = this.#dashTapped || on('dash') === 1;
    this.#dashTapped = false;
    return { dx: (on('right') - on('left')) as Axis, dy: (on('down') - on('up')) as Axis, dash };
  }
}

/** Whether a key press is meant for whatever has focus rather than for the game. */
export function keyBelongsToPage(target: EventTarget | null, code: string): boolean {
  const el = target as HTMLElement | null;
  if (!el?.tagName) return false;
  if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable) return true;
  return code === 'Space' && (el.tagName === 'BUTTON' || el.tagName === 'A');
}
