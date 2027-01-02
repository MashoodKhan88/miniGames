// The circuits of Kart Race. Each is a list of corners, joined by straight
// road and rounded off. Distances are in the same tiles as the other games.

/** From the middle of the road to its edge. Past that is grass, sand or snow. */
export const ROAD = 6;
/** From the middle of the road to the barriers */
export const WALL = 9;

/** A place on a track: where it is, and which way the road goes there, as a unit vector */
export type Spot = { x: number; y: number; tx: number; ty: number };
export type Theme = 'meadow' | 'desert' | 'snow';
export type Track = {
  name: string;
  theme: Theme;
  /** The middle of the road, all the way round, from the starting line */
  points: Spot[];
  /** How far apart the points are, and how long a lap is */
  step: number;
  length: number;
  /** Item boxes */
  boxes: Spot[];
  /** Arrows on the road that give a boost */
  pads: Spot[];
};

type Plan = {
  name: string;
  theme: Theme;
  /** x, y and how far out the corner is rounded. The starting line is between the first two. */
  corners: [number, number, number][];
  /** How far from the first corner to the second the starting line is, from 0 to 1 */
  start: number;
  /** How far round the lap each row of boxes is, from 0 to 1 */
  boxes: number[];
  /** The same for boosts, and how far to the right of the middle */
  pads: [number, number][];
};

const PLANS: Plan[] = [
  {
    name: 'Sunny Meadow', theme: 'meadow', start: 0.62,
    corners: [[0, 0, 24], [172, 0, 26], [172, 72, 22], [118, 72, 18], [100, 34, 17], [66, 34, 18], [50, 92, 22], [0, 92, 26]],
    boxes: [0.2, 0.47, 0.8], pads: [[0.155, -2.5], [0.36, 2.5], [0.7, 0], [0.9, -2]],
  },
  {
    name: 'Dusty Canyon', theme: 'desert', start: 0.6,
    corners: [[0, 0, 20], [134, 0, 18], [134, 38, 18], [50, 38, 18], [50, 76, 18], [134, 76, 18], [134, 114, 18], [0, 114, 22]],
    boxes: [0.16, 0.44, 0.74], pads: [[0.03, 2.5], [0.35, -2.5], [0.6, 2], [0.915, 0]],
  },
  {
    name: 'Frosty Peak', theme: 'snow', start: 0.6,
    corners: [[0, 24, 22], [72, 0, 34], [158, 10, 28], [182, 70, 24], [134, 96, 20], [106, 56, 18], [72, 62, 18], [64, 116, 20], [8, 112, 24]],
    boxes: [0.18, 0.5, 0.78], pads: [[0.08, 2.5], [0.36, -2], [0.62, 2.5], [0.97, 0]],
  },
];

/** Across the road, for a row of boxes */
const ROW = [-3.9, -1.3, 1.3, 3.9];
/** Computers can disagree about the last digits of sines, so nothing keeps them */
const round = (n: number): number => Math.round(n * 1e4) / 1e4;

export const TRACKS: Track[] = PLANS.map(build);

function build({ name, theme, corners, start, boxes, pads }: Plan): Track {
  const outline = trace(corners, start);
  const length = outline.at(-1)!.s;
  const count = Math.round(length);
  const step = length / count;
  const points: Spot[] = [];
  for (let i = 0, j = 0; i < count; i++) {
    while (outline[j + 1]!.s <= i * step) j++;
    const [a, b] = [outline[j]!, outline[j + 1]!];
    const t = (i * step - a.s) / (b.s - a.s);
    points.push({ x: round(a.x + (b.x - a.x) * t), y: round(a.y + (b.y - a.y) * t), tx: 0, ty: 0 });
  }
  points.forEach((p, i) => {
    const [before, after] = [points.at(i - 1)!, points[(i + 1) % count]!];
    const gap = Math.hypot(after.x - before.x, after.y - before.y);
    p.tx = (after.x - before.x) / gap;
    p.ty = (after.y - before.y) / gap;
  });
  const track: Track = { name, theme, points, step, length, boxes: [], pads: [] };
  track.boxes = boxes.flatMap((part) => ROW.map((side) => pointAt(track, part * length, side)));
  track.pads = pads.map(([part, side]) => pointAt(track, part * length, side));
  return track;
}

type Traced = { x: number; y: number; s: number };

/** The middle of the road as a fine line from the start all the way round, with the distance so far. */
function trace(corners: Plan['corners'], start: number): Traced[] {
  const line: { x: number; y: number }[] = [];
  const at = (i: number) => corners[(i + corners.length) % corners.length]!;
  const [first, second] = [at(0), at(1)];
  const origin = { x: first[0] + (second[0] - first[0]) * start, y: first[1] + (second[1] - first[1]) * start };
  line.push(origin);
  for (let i = 1; i <= corners.length; i++) {
    const [x, y, r] = at(i);
    const into = towards(at(i - 1), at(i));
    const out = towards(at(i), at(i + 1));
    const turn = Math.atan2(into.x * out.y - into.y * out.x, into.x * out.x + into.y * out.y);
    const cut = r * Math.tan(Math.abs(turn) / 2);
    const way = Math.sign(turn);
    // The middle of the circle this bend is part of
    const cx = x - into.x * cut - into.y * way * r;
    const cy = y - into.y * cut + into.x * way * r;
    const from = Math.atan2(y - into.y * cut - cy, x - into.x * cut - cx);
    const pieces = Math.ceil((Math.abs(turn) * r) / 0.25);
    for (let n = 0; n <= pieces; n++) {
      const angle = from + (turn * n) / pieces;
      line.push({ x: cx + Math.cos(angle) * r, y: cy + Math.sin(angle) * r });
    }
  }
  line.push(origin);
  let s = 0;
  return line.map((p, i) => {
    if (i > 0) s += Math.hypot(p.x - line[i - 1]!.x, p.y - line[i - 1]!.y);
    return { ...p, s };
  });
}

function towards([x0, y0]: readonly number[], [x1, y1]: readonly number[]): { x: number; y: number } {
  const length = Math.hypot(x1! - x0!, y1! - y0!);
  return { x: (x1! - x0!) / length, y: (y1! - y0!) / length };
}

/** The place `along` the track from the starting line and `side` to the right of the middle. */
export function pointAt(track: Track, along: number, side: number): Spot {
  const count = track.points.length;
  const exact = along / track.step;
  const i = Math.floor(exact);
  const a = track.points[((i % count) + count) % count]!;
  const b = track.points[(((i + 1) % count) + count) % count]!;
  const t = exact - i;
  const tx = a.tx + (b.tx - a.tx) * t;
  const ty = a.ty + (b.ty - a.ty) * t;
  const n = Math.hypot(tx, ty);
  return {
    x: a.x + (b.x - a.x) * t - (ty / n) * side,
    y: a.y + (b.y - a.y) * t + (tx / n) * side,
    tx: tx / n, ty: ty / n,
  };
}

/** More than anyone can move in a tick, in points */
const SEARCH = 12;

export type Located = {
  /** The nearest point, and how far past it */
  at: number;
  along: number;
  /** How far to the right of the middle of the road */
  side: number;
  /** 1 for crossing the starting line, and -1 for going back over it */
  crossed: -1 | 0 | 1;
};

/**
 * Finds where on the track something is, starting from where it last was. That
 * makes it quick, and means nobody can skip part of a lap.
 */
export function locate(track: Track, from: number, x: number, y: number): Located {
  const { points, step } = track;
  let at = from;
  let crossed = 0;
  let along = 0;
  for (let i = 0; i < SEARCH; i++) {
    const p = points[at]!;
    along = (x - p.x) * p.tx + (y - p.y) * p.ty;
    if (along > step / 2) {
      if (++at === points.length) [at, crossed] = [0, crossed + 1];
    } else if (along < -step / 2) {
      if (--at < 0) [at, crossed] = [points.length - 1, crossed - 1];
    } else break;
  }
  const p = points[at]!;
  along = (x - p.x) * p.tx + (y - p.y) * p.ty;
  return { at, along, side: (y - p.y) * p.tx - (x - p.x) * p.ty, crossed: crossed as -1 | 0 | 1 };
}
