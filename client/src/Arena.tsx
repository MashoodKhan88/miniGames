import { useEffect, useRef } from 'react';
import { type GameId, TICK_MS } from '../../shared/constants.ts';
import type { Input, RoomPlayer } from '../../shared/protocol.ts';
import type { ArenaState } from './game/arenaState.ts';
import { sharpness } from './game/camera.ts';
import { keyBelongsToPage, type KeyState } from './game/input.ts';
import { Renderer } from './game/renderer.ts';
import { sendInputs } from './net.ts';

type Props = { arena: ArenaState; game: GameId; keys: KeyState; players: RoomPlayer[]; online: boolean;
  /** The ids of whoever just won, while the results are up */
  winners: string[];
  /** Stay close to the player, with a mini-map, instead of showing the whole floor */
  follow?: boolean;
};

/** The canvas, the keyboard, and the loop that turns controls into movement. */
export function Arena({ arena, game, keys, players, online, winners, follow = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  // Read by the loop, which shouldn't restart whenever these change
  const live = useRef({ names: new Map<string, string>(), online, winners });
  live.current = { names: new Map(players.map((p) => [p.id, p.name])), online, winners };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new Renderer(canvas, mapRef.current, game);

    const resize = new ResizeObserver(() => {
      canvas.width = Math.round(canvas.clientWidth * sharpness());
      canvas.height = Math.round(canvas.clientHeight * sharpness());
    });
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
        if (!live.current.online) continue;
        const { dx, dy, dash } = keys.read();
        inputs.push(arena.step(dx, dy, dash));
      }
      if (inputs.length > 0) sendInputs(inputs);
      renderer.draw(arena, live.current.names, performance.now(), owed / TICK_MS, live.current.winners);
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
  }, [arena, game, keys, follow]);

  return (
    <>
      <canvas ref={canvasRef} className="arena-canvas" role="img" aria-label="The arena floor" />
      {follow && <canvas ref={mapRef} className="mini-map" role="img" aria-label="Map of the whole floor" />}
    </>
  );
}
