import { useEffect, useRef } from 'react';
import { FloorPainter } from './game/floorPainter.ts';
import { PAINTS } from './paints.ts';

const LETTERS: Record<string, string[]> = {
  P: ['####', '#..#', '#..#', '####', '#...', '#...'],
  A: ['####', '#..#', '#..#', '####', '#..#', '#..#'],
  I: ['#', '#', '#', '#', '#', '#'],
  N: ['#..#', '##.#', '##.#', '#.##', '#.##', '#..#'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..'],
  R: ['####', '#..#', '####', '#.#.', '#.##', '#..#'],
  E: ['####', '#...', '###.', '#...', '#...', '####'],
  H: ['#..#', '#..#', '####', '#..#', '#..#', '#..#'],
  O: ['####', '#..#', '#..#', '#..#', '#..#', '####'],
  S: ['####', '#...', '####', '...#', '...#', '####'],
  U: ['#..#', '#..#', '#..#', '#..#', '#..#', '####'],
  M: ['#...#', '##.##', '#.#.#', '#...#', '#...#', '#...#'],
  B: ['###.', '#..#', '###.', '#..#', '#..#', '###.'],
  F: ['####', '#...', '###.', '#...', '#...', '#...'],
  L: ['#...', '#...', '#...', '#...', '#...', '####'],
  G: ['####', '#...', '#...', '#.##', '#..#', '####'],
};
/** Tiles your pointer paints go back to the title after this long */
const DRY_MS = 3500;

type Title = { w: number; h: number; tiles: Uint8Array };

/** Lays words out on a floor, one line each, every letter in the next colour. */
function layOut(lines: string[]): Title {
  const gap = 3;
  const width = (line: string) => [...line].reduce((w, c) => w + (c === ' ' ? gap : LETTERS[c]![0]!.length + 1), -1);
  const w = Math.max(...lines.map(width)) + 4;
  const h = lines.length * 8 + 2;
  const tiles = new Uint8Array(w * h);
  let color = 0;
  lines.forEach((line, row) => {
    let x = 2;
    for (const c of line) {
      if (c === ' ') { x += gap; continue; }
      const letter = LETTERS[c]!;
      letter.forEach((cells, dy) => [...cells].forEach((cell, dx) => {
        if (cell === '#') tiles[(row * 8 + 2 + dy) * w + x + dx] = (color % PAINTS.length) + 1;
      }));
      color++;
      x += letter[0]!.length + 1;
    }
  });
  return { w, h, tiles };
}

/** A game's name, painted on a floor you can paint over. New letters need adding to LETTERS. */
export function TitleFloor({ text }: { text: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const words = text.toUpperCase();
    const narrow = matchMedia('(max-width: 640px)');
    let stop = () => {};

    const begin = () => {
      stop();
      const { w, h, tiles } = layOut(narrow.matches ? words.split(' ') : [words]);
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      const painter = new FloorPainter(w, h);
      const floor = new Uint8Array(w * h);
      const dryAt = new Map<number, number>();
      const ctx = canvas.getContext('2d')!;
      canvas.width = painter.canvas.width;
      canvas.height = painter.canvas.height;
      canvas.style.aspectRatio = `${w} / ${h}`;

      // The title is painted from left to right as the page opens
      const start = performance.now();
      tiles.forEach((color, tile) => { if (color) dryAt.set(tile, still ? 0 : start + (tile % w) * 14); });
      painter.update(floor, 'all');

      let brush = 0;
      const paint = (e: PointerEvent) => {
        const box = canvas.getBoundingClientRect();
        const cx = ((e.clientX - box.left) / box.width) * w;
        const cy = ((e.clientY - box.top) / box.height) * h;
        const changed: number[] = [];
        for (let y = Math.max(0, Math.floor(cy - 1)); y <= Math.min(h - 1, cy + 1); y++) {
          for (let x = Math.max(0, Math.floor(cx - 1)); x <= Math.min(w - 1, cx + 1); x++) {
            if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) > 1) continue;
            floor[y * w + x] = brush + 1;
            dryAt.set(y * w + x, performance.now() + DRY_MS);
            changed.push(y * w + x);
          }
        }
        painter.update(floor, changed);
      };
      const nextBrush = () => { brush = (brush + 1) % PAINTS.length; };
      canvas.addEventListener('pointermove', paint);
      canvas.addEventListener('pointerdown', paint);
      canvas.addEventListener('pointerenter', nextBrush);

      let request = requestAnimationFrame(function frame() {
        const now = performance.now();
        const changed: number[] = [];
        for (const [tile, time] of dryAt) {
          if (time > now) continue;
          floor[tile] = tiles[tile]!;
          dryAt.delete(tile);
          changed.push(tile);
        }
        if (changed.length > 0) painter.update(floor, changed);
        ctx.drawImage(painter.canvas, 0, 0);
        request = requestAnimationFrame(frame);
      });

      stop = () => {
        cancelAnimationFrame(request);
        canvas.removeEventListener('pointermove', paint);
        canvas.removeEventListener('pointerdown', paint);
        canvas.removeEventListener('pointerenter', nextBrush);
      };
    };

    begin();
    narrow.addEventListener('change', begin);
    return () => {
      stop();
      narrow.removeEventListener('change', begin);
    };
  }, [text]);

  return (
    <h1 className="title">
      <span className="visually-hidden">{text}</span>
      <canvas ref={ref} aria-hidden="true" />
    </h1>
  );
}
