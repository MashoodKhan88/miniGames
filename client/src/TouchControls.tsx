import { useEffect, useRef } from 'react';
import { stickDirection, type KeyState } from './game/input.ts';

/** How far the knob travels from the middle, in pixels */
const REACH = 44;

/** A pad to steer with one thumb and a button to dash with the other. */
export function TouchControls({ keys }: { keys: KeyState }) {
  const pad = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = pad.current!;
    let thumb: number | null = null;
    let center = { x: 0, y: 0 };

    const show = (x: number, y: number) => {
      const box = el.getBoundingClientRect();
      stick.current!.style.translate = `${center.x - box.left - box.width / 2}px ${center.y - box.top - box.height / 2}px`;
      knob.current!.style.translate = `${x}px ${y}px`;
    };
    const down = (e: PointerEvent) => {
      if (thumb !== null) return;
      e.preventDefault();
      thumb = e.pointerId;
      el.setPointerCapture(thumb);
      // The stick appears under the thumb, so there is no need to look for it
      center = { x: e.clientX, y: e.clientY };
      el.classList.add('held');
      show(0, 0);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== thumb) return;
      const x = e.clientX - center.x;
      const y = e.clientY - center.y;
      // Past its reach the stick follows the thumb, so turning back is instant
      const over = Math.max(0, 1 - REACH / Math.max(1, Math.hypot(x, y)));
      center = { x: center.x + x * over, y: center.y + y * over };
      show(x * (1 - over), y * (1 - over));
      keys.steer(stickDirection(x, y));
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== thumb) return;
      thumb = null;
      keys.steer({ dx: 0, dy: 0 });
      el.classList.remove('held');
      stick.current!.style.translate = '';
      knob.current!.style.translate = '';
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    return () => {
      keys.steer({ dx: 0, dy: 0 });
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
    };
  }, [keys]);

  return (
    <>
      <div ref={pad} className="pad" aria-hidden="true">
        <div ref={stick} className="stick"><div ref={knob} className="knob" /></div>
      </div>
      <button className="dash" onPointerDown={() => keys.tapDash()}
        // Pointer presses are handled above; this is for a keyboard or screen reader
        onClick={(e) => { if (e.detail === 0) keys.tapDash(); }}>
        Dash
      </button>
    </>
  );
}
