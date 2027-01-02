import { useEffect, useRef } from 'react';
import type { GameId } from '../../shared/constants.ts';
import type { RoomPlayer } from '../../shared/protocol.ts';
import type { ArenaState } from './game/arenaState.ts';
import { sharpness } from './game/camera.ts';
import type { KeyState } from './game/input.ts';
import { Renderer } from './game/renderer.ts';
import { playGame } from './gameLoop.ts';

type Props = { arena: ArenaState; game: Exclude<GameId, 'kart'>; keys: KeyState; players: RoomPlayer[]; online: boolean;
  /** The ids of whoever just won, while the results are up */
  winners: string[];
  /** Stay close to the player, with a mini-map, instead of showing the whole floor */
  follow?: boolean;
};

/** The floor that every game but Kart Race is played on. */
export function Arena({ arena, game, keys, players, online, winners, follow = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  // Read by the loop, which shouldn't restart whenever these change
  const live = useRef({ names: new Map<string, string>(), online, winners });
  live.current = { names: new Map(players.map((p) => [p.id, p.name])), online, winners };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new Renderer(canvas, mapRef.current, game);
    return playGame(canvas, keys, {
      resize: () => {
        canvas.width = Math.round(canvas.clientWidth * sharpness());
        canvas.height = Math.round(canvas.clientHeight * sharpness());
      },
      step: () => {
        if (!live.current.online) return null;
        const { dx, dy, dash } = keys.read();
        return arena.step(dx, dy, dash);
      },
      draw: (_now, alpha) => renderer.draw(arena, live.current.names, performance.now(), alpha, live.current.winners),
    });
  }, [arena, game, keys, follow]);

  return (
    <>
      <canvas ref={canvasRef} className="arena-canvas" role="img" aria-label="The arena floor" />
      {follow && <canvas ref={mapRef} className="mini-map" role="img" aria-label="Map of the whole floor" />}
    </>
  );
}
