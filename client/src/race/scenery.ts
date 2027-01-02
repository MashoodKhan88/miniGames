import {
  BoxGeometry, type BufferGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, TorusGeometry,
} from 'three';
import type { Theme } from '../../../shared/track.ts';
import { join, part } from './shapes.ts';

// What stands around each circuit, and the colours of everything there.

export type Look = {
  /** At the top of the sky, and where it meets the ground */
  sky: string;
  haze: string;
  ground: string;
  /** Specks on the ground */
  flecks: string[];
  /** The two shades beside the road */
  verge: [string, string];
  road: string;
  kerb: [string, string];
  barrier: [string, string];
  hills: string[];
  sun: string;
  /** Light from the sky and off the ground */
  light: [string, string];
  /** What the wheels throw up off the road */
  dust: string;
  /** What to scatter about, how many, and how much room each needs */
  things: [make: () => BufferGeometry, count: number, room: number][];
};

const ball = (r: number, detail = 1) => new IcosahedronGeometry(r, detail);
const post = (top: number, bottom: number, height: number, sides = 8) => new CylinderGeometry(top, bottom, height, sides);

const roundTree = (light: string, dark: string) => () => join([
  part(post(0.35, 0.5, 2.6), '#8a5a33', { y: 1.3 }),
  part(ball(1.9, 2), dark, { y: 3.9 }),
  part(ball(1.45), light, { x: 0.6, y: 5, z: 0.35 }),
  part(ball(1.1), light, { x: -1.1, y: 4.5, z: -0.5 }),
]);

const pine = (green: string, tips: string | null) => () => join([
  part(post(0.3, 0.45, 1.4), '#6f4a2e', { y: 0.7 }),
  ...[0, 1, 2].flatMap((i) => [
    part(new ConeGeometry(2 - i * 0.5, 2.4, 9), green, { y: 2.3 + i * 1.5 }),
    ...(tips ? [part(new ConeGeometry(1.22 - i * 0.3, 1.45, 9), tips, { y: 2.82 + i * 1.5 })] : []),
  ]),
]);

const bush = (color: string, berry: string) => () => join([
  part(ball(0.95, 1), color, { y: 0.5 }), part(ball(0.7, 1), color, { x: 0.8, y: 0.35, z: 0.2 }),
  ...[[0.2, 1.25, 0.5], [-0.6, 0.85, 0.5], [0.95, 0.9, 0.5], [0.1, 0.8, -0.9]].map(([x, y, z]) => part(ball(0.14, 0), berry, { x: x!, y: y!, z: z! })),
]);

const flower = (petals: string) => () => join([
  part(post(0.06, 0.06, 0.8, 3), '#3f9a3a', { y: 0.4 }),
  ...[0, 1, 2, 3, 4].map((i) => part(ball(0.22, 0), petals, { x: Math.cos(i * 1.257) * 0.24, y: 0.85, z: Math.sin(i * 1.257) * 0.24 })),
  part(ball(0.18, 0), '#ffd23d', { y: 0.9 }),
]);

const rock = (color: string) => () => join([
  part(new DodecahedronGeometry(1.1), color, { y: 0.5, scale: [1.2, 0.8, 1], turn: 0.5 }),
  part(new DodecahedronGeometry(0.6), color, { x: 1.2, y: 0.3, z: 0.4, turn: 1.3 }),
]);

const cactus = () => join([
  part(post(0.5, 0.55, 3.8, 9), '#3f9b5a', { y: 1.9 }), part(ball(0.5), '#3f9b5a', { y: 3.8 }),
  ...[[1, 1.9], [-1, 2.5]].flatMap(([way, y]) => [
    part(post(0.28, 0.28, 1.1, 8), '#4fb06a', { x: way! * 0.8, y: y!, roll: Math.PI / 2 }),
    part(post(0.28, 0.28, 1.2, 8), '#4fb06a', { x: way! * 1.3, y: y! + 0.6 }),
    part(ball(0.28, 1), '#4fb06a', { x: way! * 1.3, y: y! }), part(ball(0.28, 1), '#4fb06a', { x: way! * 1.3, y: y! + 1.2 }),
  ]),
  part(ball(0.22, 1), '#ff74b8', { y: 4.35 }),
]);

/** A flat-topped tower of rock in layers */
const mesa = () => join([
  part(post(4.2, 5.4, 4, 9), '#c9693d', { y: 2 }), part(post(3.9, 4.2, 2.4, 9), '#e08a52', { y: 5.2 }),
  part(post(3.5, 3.8, 2, 9), '#c9693d', { y: 7.4 }), part(post(3.3, 3.5, 0.8, 9), '#f0a569', { y: 8.8 }),
]);

const snowman = () => join([
  part(ball(1.1), '#ffffff', { y: 0.9 }), part(ball(0.8), '#ffffff', { y: 2.3 }), part(ball(0.56), '#ffffff', { y: 3.3 }),
  part(new ConeGeometry(0.12, 0.6, 7), '#ff8a2a', { x: 0.75, y: 3.3, roll: -Math.PI / 2 }),
  ...[-0.2, 0.2].map((z) => part(ball(0.08, 0), '#1b2150', { x: 0.5, y: 3.5, z })),
  ...[2, 2.5].map((y) => part(ball(0.1, 0), '#1b2150', { x: 0.78, y })),
  part(new TorusGeometry(0.55, 0.16, 7, 14), '#f0402f', { y: 2.9, tilt: Math.PI / 2 }),
  part(post(0.42, 0.42, 0.6, 10), '#1b2150', { y: 4 }), part(post(0.72, 0.72, 0.1, 12), '#1b2150', { y: 3.72 }),
]);

const ice = () => join([
  part(new ConeGeometry(0.7, 3.2, 5), '#9fdcff', { y: 1.5 }), part(new ConeGeometry(0.5, 2.1, 5), '#c9ecff', { x: 0.8, y: 0.9, roll: -0.3 }),
  part(new ConeGeometry(0.45, 1.7, 5), '#7fcaf7', { x: -0.6, y: 0.7, z: 0.4, roll: 0.35 }),
]);

export const LOOKS: Record<Theme, Look> = {
  meadow: {
    sky: '#3f9dec', haze: '#cdeeff', ground: '#67bf48', flecks: ['#5bb03e', '#7ccf58', '#8bd966'], verge: ['#7bcf55', '#6fc44b'],
    road: '#5b6076', kerb: ['#f0402f', '#ffffff'], barrier: ['#ffffff', '#2f55f2'], hills: ['#58ae46', '#4a9c40', '#76c456'],
    sun: '#fff3d6', light: ['#dff1ff', '#8fcf6a'], dust: '#8fcf5c',
    things: [
      [roundTree('#5cc043', '#3f9f38'), 70, 3], [pine('#2f8f4e', null), 50, 2.6], [bush('#4aa83f', '#ff5f7e'), 60, 1.6],
      [flower('#ff74b8'), 90, 1], [flower('#ffffff'), 90, 1], [rock('#9aa3b5'), 14, 2],
    ],
  },
  desert: {
    sky: '#4aa9e8', haze: '#ffe3b8', ground: '#eebb74', flecks: ['#e2a95f', '#f7cc8c', '#d99c55'], verge: ['#f3c784', '#eabb75'],
    road: '#6e5f66', kerb: ['#e8562a', '#fff3dc'], barrier: ['#ffb60a', '#8a3b22'], hills: ['#d98a52', '#c97744', '#e7a066'],
    sun: '#ffe9c2', light: ['#fff0d8', '#e8a964'], dust: '#f4cd92',
    things: [[cactus, 70, 2], [mesa, 18, 7], [rock('#c9784a'), 60, 2], [rock('#e6a566'), 50, 2], [bush('#a9a04a', '#ffd257'), 50, 1.6]],
  },
  snow: {
    sky: '#5aa4e6', haze: '#e6f3ff', ground: '#edf4fc', flecks: ['#dbe8f6', '#ffffff', '#cfe0f2'], verge: ['#ffffff', '#e3eefa'],
    road: '#64708c', kerb: ['#2f55f2', '#ffffff'], barrier: ['#ffffff', '#f0402f'], hills: ['#dbe8f7', '#c6daf0', '#f3f8ff'],
    sun: '#fff8ec', light: ['#eaf4ff', '#c9dcf2'], dust: '#ffffff',
    things: [[pine('#2c7a5c', '#ffffff'), 130, 2.6], [snowman, 16, 2], [ice, 40, 1.6], [rock('#a9b9d0'), 24, 2]],
  },
};

export const cloud = () => join([
  part(ball(4), '#ffffff', { scale: [1.5, 0.7, 1] }), part(ball(3), '#ffffff', { x: 5, y: -0.4, scale: [1.3, 0.7, 1] }), part(ball(2.8), '#ffffff', { x: -5, y: -0.5, scale: [1.3, 0.7, 1] }),
]);

/** A hot-air balloon in stripes */
export const balloon = (a: string, b: string) => join([
  ...[0, 1, 2, 3, 4, 5, 6, 7].map((i) => part(new SphereGeometry(5, 3, 9, (i * Math.PI) / 4, Math.PI / 4), i % 2 ? a : b, { scale: [1, 1.15, 1] })),
  part(post(1.5, 0.9, 1.6, 10), b, { y: -5.9 }), part(new BoxGeometry(1.6, 1.3, 1.6), '#9a6a3c', { y: -8.4 }),
  ...[-0.7, 0.7].map((x) => part(post(0.05, 0.05, 1.6, 4), '#5a4a3a', { x, y: -7.2 })),
]);
