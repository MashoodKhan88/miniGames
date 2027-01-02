import { TICK_RATE, seconds } from './constants.ts';
import type { Axis, Banana, Input, Kart, Mover, Rocket } from './protocol.ts';
import { locate, pointAt, ROAD, type Spot, type Track, TRACKS, WALL } from './track.ts';

// How karts drive. Like movement.ts, the server and the browser both run this,
// so that what you see when you turn the wheel is what really happens.

export type KartMover = Mover & { kart: Kart };

export const LAPS = 3;
export const KART_RADIUS = 0.95;

// Speeds, in tiles per second
export const TOP_SPEED = 24;
const REVERSE = 7;
/** How many times faster than usual a boost is, and how slow it is off the road */
export const BOOST = 1.38;
const ROUGH = 0.55;

// Each tick, how much of the difference to the speed you are after is made up
const GATHER = 0.045;
const KICK = 0.14;
const SLOW = 0.07;
const COAST = 0.03;
/** Braking takes off this much speed each tick */
const BRAKE = 1;

/** How fast you turn with the wheel all the way round, in radians per second, and while sliding */
const TURN = 2;
const SLIDE_TURN = 1.9;
/** How hard a kart that is leaving the road turns itself back. Less than you can turn, so it is up to you. */
const GUIDE = 1.1;
/** You need this much speed to turn properly */
const ROLLING = 9;
/** How far the wheel can move in a tick */
const WHEEL = 0.2;
/** How much sideways movement is left after each tick. More means more sliding. */
const GRIP = 0.7;
const SLIDE = 0.84;

/** Turn the wheel this far to slide, and back to this to stop */
const SLIDE_FROM = 0.88;
const SLIDE_UNTIL = 0.5;
/** Slide for this long to earn the first boost, and the better one */
export const DRIFT_GOOD = seconds(0.6);
export const DRIFT_GREAT = seconds(1.25);

const PAD_BOOST = seconds(0.8);
const PAD_REACH = 2.1;
const TURBO = seconds(1.7);
const SHIELD = seconds(8);
export const SPIN = seconds(1.1);
const SAFE = seconds(1.5);
const BANANA_REACH = KART_RADIUS + 0.65;
export const ROCKET_SPEED = 46;

const trackOf = (m: KartMover): Track => TRACKS[m.kart.track]!;
const round = (n: number, places: number): number => Math.round(n * places) / places;
const clamp = (n: number, most: number): number => Math.max(-most, Math.min(most, n));

/** A kart waiting on the grid. Slot 0 is at the front. */
export function createKart(track: number, slot: number): KartMover {
  const course = TRACKS[track]!;
  const along = -(3.2 + slot * 2);
  const { x, y, tx, ty } = pointAt(course, along, slot % 2 === 0 ? -2.4 : 2.4);
  return {
    x: round(x, 1e3), y: round(y, 1e3), fx: round(tx, 1e5), fy: round(ty, 1e5), vx: 0, vy: 0,
    dashTicks: 0, cooldown: 0, speed: 1,
    kart: {
      track, at: locate(course, course.points.length + Math.floor(along), x, y).at, lap: 0, steer: 0, go: 0, wheel: 0,
      drift: 0, boost: 0, spin: 0, safe: 0, shield: 0, item: null, pressed: false, done: false,
    },
  };
}

/** How far a kart has gone since the starting line, over all laps. Negative on the grid. */
export const progress = ({ kart: { track, lap, at } }: KartMover): number =>
  (lap - 1) * TRACKS[track]!.length + at * TRACKS[track]!.step;

/** Advances one kart by one tick. */
export function stepKart(m: KartMover, given: Input): void {
  const { kart } = m;
  const track = trackOf(m);
  const input = kart.done ? autopilot(m) : given;
  kart.steer = clamp(input.steer ?? input.dx, 1);
  kart.go = (0 - input.dy) as Axis;
  if (input.dash && !kart.pressed && kart.item && kart.spin === 0) useItem(kart);
  kart.pressed = input.dash;

  const spinning = kart.spin > 0;
  const steer = spinning ? 0 : kart.steer;
  kart.wheel = round(kart.wheel + clamp(steer - kart.wheel, WHEEL), 1e3);

  const before = locate(track, kart.at, m.x, m.y);
  const rough = Math.abs(before.side) > ROAD;
  const rolling = m.vx * m.fx + m.vy * m.fy;
  slide(kart, steer, rolling, rough || spinning);

  const pace = clamp(rolling / ROLLING, 1);
  let turn = (kart.wheel * pace * (kart.drift !== 0 ? SLIDE_TURN : TURN)) / TICK_RATE;
  if (steer === 0 && !spinning && rolling > 0) turn += straighten(m, track.points[before.at]!, rough ? Math.sign(before.side) : 0);
  if (!spinning && rolling > 0) turn += guide(m, track.points[before.at]!, before.side) * pace;
  rotate(m, turn);

  // Split how it is moving into forwards and sideways. Tyres hold on sideways.
  const ahead = m.vx * m.fx + m.vy * m.fy;
  const across = (m.vy * m.fx - m.vx * m.fy) * (kart.drift !== 0 || spinning ? SLIDE : GRIP);
  const forward = spinning ? ahead * 0.94 : throttle(m, ahead, rough);
  m.vx = forward * m.fx - across * m.fy;
  m.vy = forward * m.fy + across * m.fx;
  m.x += m.vx / TICK_RATE;
  m.y += m.vy / TICK_RATE;

  const now = locate(track, before.at, m.x, m.y);
  kart.at = now.at;
  kart.lap += before.crossed + now.crossed;
  if (Math.abs(now.side) > WALL - KART_RADIUS) scrape(m, track, now.at, now.side);
  if (track.pads.some((pad) => Math.hypot(pad.x - m.x, pad.y - m.y) < PAD_REACH)) kart.boost = Math.max(kart.boost, PAD_BOOST);

  for (const timer of ['boost', 'spin', 'safe', 'shield'] as const) if (kart[timer] > 0) kart[timer]--;
  tidy(m);
}

/** Short numbers are quick to send, and come out the same on every computer. */
function tidy(m: KartMover): void {
  const length = Math.hypot(m.fx, m.fy);
  m.fx = round(m.fx / length, 1e5);
  m.fy = round(m.fy / length, 1e5);
  for (const key of ['x', 'y', 'vx', 'vy'] as const) m[key] = round(m[key], 1e3);
}

/** Bananas and rockets are let go by the server, which notices that the item has gone. */
function useItem(kart: Kart): void {
  if (kart.item === 'turbo') kart.boost = TURBO;
  if (kart.item === 'shield') kart.shield = SHIELD;
  kart.item = null;
}

/** Slides when you turn hard at speed. Coming out of a long enough slide gives a boost. */
function slide(kart: Kart, steer: number, rolling: number, lost: boolean): void {
  const way = Math.sign(kart.drift);
  if (lost || rolling < TOP_SPEED * 0.55) {
    kart.drift = 0;
  } else if (way === 0) {
    if (Math.abs(steer) >= SLIDE_FROM && Math.abs(kart.wheel) >= SLIDE_FROM) kart.drift = Math.sign(steer);
  } else if (steer * way < SLIDE_UNTIL) {
    const held = Math.abs(kart.drift);
    if (held >= DRIFT_GOOD) kart.boost = Math.max(kart.boost, held >= DRIFT_GREAT ? seconds(1.1) : seconds(0.6));
    kart.drift = 0;
  } else {
    kart.drift += way;
  }
}

/** With your hands off the wheel, the kart gently lines up with the road, or heads back to it from the `edge`. */
function straighten(m: KartMover, road: Spot, edge: number): number {
  const off = Math.atan2(m.fx * road.ty - m.fy * road.tx, m.fx * road.tx + m.fy * road.ty);
  return Math.abs(off) < 0.7 ? (off - edge * 0.3) * 0.045 : 0;
}

/** Near the edge of the road and heading off it, the kart turns back a little by itself. */
function guide(m: KartMover, road: Spot, side: number): number {
  if (Math.abs(side) < ROAD - 1) return 0;
  const edge = Math.sign(side);
  const outwards = (m.fy * road.tx - m.fx * road.ty) * edge;
  const way = m.fx * road.tx + m.fy * road.ty >= 0 ? 1 : -1;
  return outwards > 0 ? (-edge * way * GUIDE * Math.min(1, outwards * 3)) / TICK_RATE : 0;
}

function throttle(m: KartMover, ahead: number, rough: boolean): number {
  const { go, boost, done } = m.kart;
  if (boost > 0 && go >= 0) return ahead + (TOP_SPEED * BOOST * m.speed - ahead) * KICK;
  if (go < 0) return ahead > 0 ? Math.max(0, ahead - BRAKE) : ahead + (-REVERSE - ahead) * 0.08;
  if (go === 0) return Math.abs(ahead) < 0.3 ? 0 : ahead * (1 - COAST);
  const top = TOP_SPEED * m.speed * (rough ? ROUGH : 1) * (done ? 0.7 : 1);
  return ahead + (top - ahead) * (ahead > top ? SLOW : GATHER);
}

/** Slides along a barrier, turning to go the way it goes. */
function scrape(m: KartMover, track: Track, at: number, side: number): void {
  const { tx, ty } = track.points[at]!;
  const edge = Math.sign(side);
  const over = Math.abs(side) - (WALL - KART_RADIUS);
  // Straight out from the middle of the road
  const [nx, ny] = [-ty * edge, tx * edge];
  m.x -= nx * over;
  m.y -= ny * over;
  const into = m.vx * nx + m.vy * ny;
  if (into > 0) {
    m.vx = (m.vx - nx * into * 1.05) * 0.985;
    m.vy = (m.vy - ny * into * 1.05) * 0.985;
  }
  if (m.fx * nx + m.fy * ny <= 0) return;
  // Whichever way along the barrier is nearer to where it was going
  const way = m.fx * tx + m.fy * ty >= 0 ? 1 : -1;
  const off = Math.atan2((m.fx * ty - m.fy * tx) * way, (m.fx * tx + m.fy * ty) * way);
  rotate(m, clamp(off, 0.16));
}

function rotate(m: KartMover, angle: number): void {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  [m.fx, m.fy] = [m.fx * cos - m.fy * sin, m.fx * sin + m.fy * cos];
}

/** Controls that follow the road, `side` to the right of the middle of it. */
export function autopilot(m: KartMover, side = 0): Input {
  const track = trackOf(m);
  const ahead = pointAt(track, m.kart.at * track.step + 5 + Math.hypot(m.vx, m.vy) * 0.32, side);
  const [x, y] = [ahead.x - m.x, ahead.y - m.y];
  const off = Math.atan2(m.fx * y - m.fy * x, m.fx * x + m.fy * y);
  return { seq: 0, dx: 0, dy: -1, dash: false, steer: round(clamp(off * 2.4, 1), 100) };
}

/** Spins a kart round, unless something protects it. Returns whether it did. */
export function spinOut({ kart }: KartMover): boolean {
  if (kart.safe > 0 || kart.done) return false;
  if (kart.shield > 0) {
    kart.shield = 0;
    kart.safe = seconds(0.5);
    return false;
  }
  Object.assign(kart, { spin: SPIN, safe: SPIN + SAFE, boost: 0, drift: 0 });
  return true;
}

/** Spins a kart that is on a banana. Returns the banana, which is then used up. */
export function slipOn(m: KartMover, bananas: readonly Banana[]): Banana | null {
  const banana = bananas.find((b) => Math.hypot(b.x - m.x, b.y - m.y) < BANANA_REACH);
  if (!banana) return null;
  spinOut(m);
  return banana;
}

/** Pushes two karts apart if they are touching. Returns whether they were. */
export function bump(a: KartMover, b: KartMover): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  if (distance >= KART_RADIUS * 2) return false;
  // In exactly the same place, sideways will do
  const nx = distance > 0 ? dx / distance : -a.fy;
  const ny = distance > 0 ? dy / distance : a.fx;
  const apart = (KART_RADIUS * 2 - distance) / 2 + 0.001;
  a.x -= nx * apart;
  a.y -= ny * apart;
  b.x += nx * apart;
  b.y += ny * apart;
  // Karts are bouncy, and always part with a little sideways speed
  const closing = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  const shove = Math.max(1.2, closing * 0.8);
  a.vx -= nx * shove;
  a.vy -= ny * shove;
  b.vx += nx * shove;
  b.vy += ny * shove;
  tidy(a);
  tidy(b);
  return true;
}

/** Moves a rocket along the road by one tick. */
export function stepRocket(rocket: Rocket, track: Track): void {
  const exact = (rocket.at * track.step + rocket.along + ROCKET_SPEED / TICK_RATE) / track.step;
  const at = Math.floor(exact);
  rocket.at = at % track.points.length;
  rocket.along = round((exact - at) * track.step, 1e3);
}
