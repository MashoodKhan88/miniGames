import { TICK_MS } from '../../shared/constants.ts';
import type { Input } from '../../shared/protocol.ts';
import { keyBelongsToPage, type KeyState } from './game/input.ts';
import { sendInputs } from './net.ts';

type Game = {
  resize: () => void;
  /** Advances one tick and returns the controls to send, or null while offline */
  step: () => Input | null;
  /** `alpha` is how far we are from the last tick to the next, from 0 to 1 */
  draw: (now: number, alpha: number) => void;
};

/** Listens to the keyboard, and turns time into ticks and frames. Returns how to stop. */
export function playGame(canvas: HTMLCanvasElement, keys: KeyState, game: Game): () => void {
  const resize = new ResizeObserver(game.resize);
  resize.observe(canvas);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || keyBelongsToPage(e.target, e.code)) return;
    if (keys.press(e.code)) e.preventDefault();
  };
  const onKeyUp = (e: KeyboardEvent) => keys.release(e.code);
  const letGo = () => keys.clear();
  // Typing takes over the keyboard; pressing a button, such as Dash, does not
  const onFocus = (e: FocusEvent) => { if (keyBelongsToPage(e.target, 'KeyW')) letGo(); };
  addEventListener('keydown', onKeyDown);
  addEventListener('keyup', onKeyUp);
  addEventListener('blur', letGo);
  addEventListener('focusin', onFocus);

  let last = performance.now();
  let owed = 0;
  let request = requestAnimationFrame(function frame(now) {
    // rAF hands out the frame's start time, which can be just before `last`
    owed = Math.min(owed + Math.max(0, now - last), 250);
    last = now;
    const inputs: Input[] = [];
    for (; owed >= TICK_MS; owed -= TICK_MS) {
      const input = game.step();
      if (input) inputs.push(input);
    }
    if (inputs.length > 0) sendInputs(inputs);
    game.draw(now, owed / TICK_MS);
    request = requestAnimationFrame(frame);
  });

  return () => {
    cancelAnimationFrame(request);
    resize.disconnect();
    removeEventListener('keydown', onKeyDown);
    removeEventListener('keyup', onKeyUp);
    removeEventListener('blur', letGo);
    removeEventListener('focusin', onFocus);
  };
}
