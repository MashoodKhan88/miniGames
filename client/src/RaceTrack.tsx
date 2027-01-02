import { useEffect, useRef, useState } from 'react';
import type { Phase, RoomPlayer } from '../../shared/protocol.ts';
import { ROAD, type Track, TRACKS } from '../../shared/track.ts';
import type { KeyState } from './game/input.ts';
import type { KartView, RaceWorld } from './game/raceWorld.ts';
import { playGame } from './gameLoop.ts';
import { INK, PAINTS } from './paints.ts';

type Props = { world: RaceWorld; keys: KeyState; players: RoomPlayer[]; online: boolean; phase: Phase; winners: string[] };

/** The map is small, so it isn't redrawn every frame */
const MAP_EVERY_FRAMES = 3;

/** The 3D view of Kart Race, and a map of the track. */
export function RaceTrack({ world, keys, players, online, phase, winners }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mapRef = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');
  // Read by the loop, which shouldn't restart whenever these change
  const live = useRef({ players, online, phase, winners });
  live.current = { players, online, phase, winners };

  useEffect(() => {
    let stop = () => {};
    let gone = false;
    const begin = async () => {
      const canvas = canvasRef.current!;
      // Only people who play this game have to download the 3D library
      const [{ RaceView }] = await Promise.all([import('./race/raceView.ts'), document.fonts.load('48px "Lilita One"').catch(() => [])]);
      if (gone) return;
      const view = new RaceView(canvas);
      let frame = 0;
      const halt = playGame(canvas, keys, {
        resize: () => view.resize(canvas.clientWidth, canvas.clientHeight),
        step: () => (live.current.online ? world.step(keys.drive()) : null),
        draw: (now, alpha) => {
          const karts = view.draw(world, now, alpha, live.current);
          if (frame++ % MAP_EVERY_FRAMES === 0 && world.race) drawMap(mapRef.current!, TRACKS[world.race.track]!, karts, world.selfId);
        },
      });
      stop = () => { halt(); view.dispose(); };
      setState('ready');
    };
    begin().catch((problem: unknown) => {
      console.error(problem);
      if (!gone) setState('failed');
    });
    return () => { gone = true; stop(); };
  }, [world, keys]);

  return (
    <>
      <canvas ref={canvasRef} className="arena-canvas" role="img" aria-label="The race, from behind your kart" />
      <canvas ref={mapRef} className="mini-map race-map" role="img" aria-label="Map of the track" />
      {state === 'loading' && <p className="race-note" role="status">Getting the track ready…</p>}
      {state === 'failed' && <p className="race-note" role="alert">This game needs 3D graphics, which this browser doesn’t have or has turned off. Try another browser.</p>}
    </>
  );
}

/** Everyone's place on the track from above, in a 16 by 9 picture */
function drawMap(canvas: HTMLCanvasElement, { points }: Track, karts: KartView[], selfId: string): void {
  const [width, height] = [320, 180];
  if (canvas.width !== width) [canvas.width, canvas.height] = [width, height];
  const ctx = canvas.getContext('2d')!;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [left, top] = [Math.min(...xs) - ROAD, Math.min(...ys) - ROAD];
  const [across, down] = [Math.max(...xs) + ROAD - left, Math.max(...ys) + ROAD - top];
  const scale = Math.min((width - 24) / across, (height - 24) / down);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.setTransform(scale, 0, 0, scale, width / 2 - (left + across / 2) * scale, height / 2 - (top + down / 2) * scale);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let i = 0; i < points.length; i += 3) ctx.lineTo(points[i]!.x, points[i]!.y);
  ctx.closePath();
  for (const [color, wide] of [['#fff', 17], [INK, 12]] as const) { ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.stroke(); }
  const line = points[0]!;
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(line.x - line.ty * ROAD, line.y + line.tx * ROAD);
  ctx.lineTo(line.x + line.ty * ROAD, line.y - line.tx * ROAD);
  ctx.stroke();
  // Yours goes last, so that it is on top
  for (const kart of [...karts].sort((a, b) => Number(a.id === selfId) - Number(b.id === selfId))) {
    const mine = kart.id === selfId;
    ctx.beginPath();
    ctx.arc(kart.x, kart.y, mine ? 9 : 6.5, 0, Math.PI * 2);
    ctx.fillStyle = PAINTS[kart.color]!;
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = mine ? 3.5 : 2;
    ctx.fill();
    ctx.stroke();
  }
}
