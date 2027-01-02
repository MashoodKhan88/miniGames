import { type ReactNode, useEffect, useRef } from 'react';
import { intoTurnedView, stickDirection, stickWheel, type KeyState } from './game/input.ts';

/** How far the knob travels from the middle, in pixels */
const REACH = 46;

/** Must match the media query in styles.css that turns the room */
const turned = matchMedia('(orientation: portrait)');
/** A distance on the phone's screen, as seen in the game */
const inGame = (x: number, y: number) => (turned.matches ? intoTurnedView(x, y) : { x, y });

/** A fixed joystick on the left to steer, and a button on the right to dash, or whatever a game has instead. */
export function TouchControls({ keys, dash }: { keys: KeyState; dash: ReactNode }) {
  const pad = useRef<HTMLDivElement>(null);
  const stick = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = pad.current!;
    let thumb: number | null = null;

    /** Points the stick at the thumb, measured from its fixed middle. */
    const follow = (e: PointerEvent) => {
      const box = stick.current!.getBoundingClientRect();
      const { x, y } = inGame(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2);
      // The knob stops at the rim, however far the thumb goes
      const reach = Math.min(1, REACH / Math.max(1, Math.hypot(x, y)));
      knob.current!.style.translate = `${x * reach}px ${y * reach}px`;
      keys.steer(stickDirection(x, y), stickWheel(x, y, REACH));
    };
    const down = (e: PointerEvent) => {
      if (thumb !== null) return;
      e.preventDefault();
      thumb = e.pointerId;
      el.setPointerCapture(thumb);
      el.classList.add('held');
      follow(e);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId === thumb) follow(e);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== thumb) return;
      thumb = null;
      keys.steer({ dx: 0, dy: 0 });
      el.classList.remove('held');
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
        {dash}
      </button>
    </>
  );
}
