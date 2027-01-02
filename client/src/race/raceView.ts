import {
  Color, DirectionalLight, Fog, HemisphereLight, NoToneMapping, PerspectiveCamera, Scene, Vector3, WebGLRenderer,
} from 'three';
import { TICK_RATE } from '../../../shared/constants.ts';
import { DRIFT_GREAT, ROCKET_SPEED, TOP_SPEED } from '../../../shared/kart.ts';
import type { Phase, RoomPlayer } from '../../../shared/protocol.ts';
import { ROAD, locate, TRACKS } from '../../../shared/track.ts';
import type { KartView, RaceWorld } from '../game/raceWorld.ts';
import { PAINTS } from '../paints.ts';
import { Circuit } from './circuit.ts';
import { Items } from './items.ts';
import { KartModel, slideStage, Undercarriage } from './karts.ts';
import { dispose } from './shapes.ts';
import { Sparks } from './sparks.ts';

/** The camera: how far behind, how high, and how far ahead of the kart it looks, in tiles */
const BEHIND = 6.9;
const HEIGHT = 3.8;
const AHEAD = 7;
/** How wide the view is, in degrees up and down, normally and at full boost */
const VIEW = 56;
const WIDER = 70;
/** How quickly the camera comes round behind you. Higher is stiffer. */
const SWING = 5.5;

const SLIDE_SPARKS = [['#dfe6f5', '#ffffff'], ['#45c8ff', '#b8efff'], ['#ff9a1f', '#ffe27a']] as const;
const HIT_COLORS = ['#ffffff', '#ffd257', '#ff8a2a'];

/** Canvas pixels for each pixel of the page. It starts sharp, and drops if the device can't keep up. */
const SHARPEST = 2;
const LEAST_SHARP = 0.8;
/** Frames to judge by, and the slowest average that will do, in ms */
const JUDGE_FRAMES = 50;
const TOO_SLOW_MS = 19.5;

export type Extras = { players: RoomPlayer[]; phase: Phase; winners: string[] };

/** Draws a race in 3D, from behind your kart. */
export class RaceView {
  #renderer: WebGLRenderer;
  #scene = new Scene();
  #camera = new PerspectiveCamera(VIEW, 16 / 9, 0.3, 900);
  #sky = new HemisphereLight();
  #sun = new DirectionalLight();
  #circuit: Circuit | null = null;
  #items: Items | null = null;
  #track = -1;
  #karts = new Map<string, { model: KartModel; label: string }>();
  #undercarriage = new Undercarriage();
  #sparks = new Sparks();
  #stillness = matchMedia('(prefers-reduced-motion: reduce)');

  /** Which way the camera looks, in radians, or null until there is a kart to follow */
  #yaw: number | null = null;
  #width = VIEW;
  #shake = 0;
  /** From 1, in front of you as the countdown begins, to 0, behind you */
  #intro = 0;
  #phase: Phase = 'warmup';
  #celebrated = '';
  #last = 0;

  #sharpness = Math.min(devicePixelRatio, SHARPEST);
  #frames = 0;
  #spent = 0;
  /** What it was like before the last drop in sharpness, or null if there hasn't been one to judge */
  #tried: { sharpness: number; average: number } | null = null;
  #settled = false;
  #size = { width: 1, height: 1 };

  constructor(canvas: HTMLCanvasElement) {
    this.#renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.#renderer.toneMapping = NoToneMapping;
    this.#sun.position.set(0.5, 1, -0.45);
    this.#scene.add(this.#sky, this.#sun, this.#undercarriage.group, this.#sparks.points);
  }

  resize(width: number, height: number): void {
    this.#size = { width: Math.max(1, width), height: Math.max(1, height) };
    this.#renderer.setPixelRatio(this.#sharpness);
    this.#renderer.setSize(this.#size.width, this.#size.height, false);
    this.#camera.aspect = this.#size.width / this.#size.height;
    this.#camera.updateProjectionMatrix();
  }

  /** Returns where everyone was drawn. */
  draw(world: RaceWorld, now: number, alpha: number, extras: Extras): KartView[] {
    const { race } = world;
    if (!race) return [];
    const gap = now - this.#last;
    this.#last = now;
    const time = Math.min(0.1, Math.max(0, gap / 1000));
    this.#keepUp(gap);
    const still = this.#stillness.matches;
    if (race.track !== this.#track) this.#setTrack(race.track);

    const karts = world.view(alpha);
    const me = karts.find((k) => k.id === world.selfId) ?? karts[0] ?? null;
    this.#placeKarts(karts, world.selfId, extras.players, race.bots, now, time, still);
    this.#items!.update(race, world.rockets().map((r) => ({ ...r, along: r.along + (ROCKET_SPEED / TICK_RATE) * (alpha - 1) })), me, now, time, still, this.#sparks);
    for (const { x, y, color } of world.takeBursts()) {
      if (me && Math.hypot(me.x - x, me.y - y) < 2.5) this.#shake = 1;
      if (!still) this.#sparks.burst(x, 0.8, y, 26, [...HIT_COLORS, PAINTS[color]!], 9);
    }
    if (!still) {
      for (const kart of karts) this.#throwBits(kart);
      this.#celebrate(extras.winners, karts);
    }
    this.#follow(me, extras.phase, time, still);
    this.#circuit!.update(now, this.#camera.position, still);
    this.#sparks.update(time, (this.#size.height * this.#sharpness) / 2);
    this.#renderer.render(this.#scene, this.#camera);
    return karts;
  }

  /** What is being drawn, for checking how hard the device has to work */
  get work(): { calls: number; triangles: number; sharpness: number } {
    const { calls, triangles } = this.#renderer.info.render;
    return { calls, triangles, sharpness: this.#sharpness };
  }

  dispose(): void {
    dispose(this.#scene);
    this.#renderer.dispose();
  }

  #setTrack(track: number): void {
    for (const old of [this.#circuit, this.#items]) {
      if (!old) continue;
      this.#scene.remove(old.group);
      dispose(old.group);
    }
    this.#track = track;
    this.#circuit = new Circuit(TRACKS[track]!);
    this.#items = new Items(TRACKS[track]!);
    this.#scene.add(this.#circuit.group, this.#items.group);
    const { haze, sun, light } = this.#circuit.look;
    this.#scene.fog = new Fog(haze, 90, 330);
    this.#scene.background = new Color(haze);
    this.#sky.color.set(light[0]);
    this.#sky.groundColor.set(light[1]);
    this.#sky.intensity = 2.1;
    this.#sun.color.set(sun);
    this.#sun.intensity = 2;
    this.#yaw = null;
    // Prepares everything now, rather than stuttering when it first comes into view
    this.#renderer.compile(this.#scene, this.#camera);
  }

  #placeKarts(karts: KartView[], selfId: string, players: RoomPlayer[], bots: { id: string; name: string }[], now: number, time: number, still: boolean): void {
    for (const [id, { model }] of this.#karts) {
      if (karts.some((k) => k.id === id)) continue;
      this.#scene.remove(model.group);
      dispose(model.group);
      this.#karts.delete(id);
    }
    for (const kart of karts) {
      const name = kart.id === selfId ? null : ([...players, ...bots].find((p) => p.id === kart.id)?.name ?? '');
      const label = `${kart.color} ${name}`;
      let entry = this.#karts.get(kart.id);
      if (entry?.label !== label) {
        if (entry) { this.#scene.remove(entry.model.group); dispose(entry.model.group); }
        entry = { model: new KartModel(kart.color, name), label };
        this.#karts.set(kart.id, entry);
        this.#scene.add(entry.model.group);
      }
      entry.model.pose(kart, this.#camera.position, now, time, still);
    }
    this.#undercarriage.update([...this.#karts.values()].map(({ model }) => model));
  }

  /** Dust off the road, sparks from a slide, and smoke from a boost or a spin */
  #throwBits(kart: KartView): void {
    const [fx, fy] = [Math.cos(kart.angle), Math.sin(kart.angle)];
    const wheel = (side: number) => ({ x: kart.x - fx * 0.85 - fy * side, z: kart.y - fy * 0.85 + fx * side });
    const side = Math.random() < 0.5 ? -0.75 : 0.75;
    const track = TRACKS[this.#track]!;
    const rough = Math.abs(locate(track, kart.at, kart.x, kart.y).side) > ROAD;
    if (rough && kart.speed > 5 && Math.random() < 0.6) {
      this.#sparks.add({ ...wheel(side), y: 0.2, vy: 1.6 + Math.random() * 2, vx: (Math.random() - 0.5) * 3, vz: (Math.random() - 0.5) * 3, size: 0.35, grow: 2.2, life: 0.5, color: this.#circuit!.look.dust, solid: 0.8, gravity: 5 });
    }
    if (Math.abs(kart.drift) > 4) {
      const colors = SLIDE_SPARKS[slideStage(kart.drift, DRIFT_GREAT)];
      for (const edge of [-0.75, 0.75]) {
        this.#sparks.add({ ...wheel(edge), y: 0.15, vx: -fx * 4 + (Math.random() - 0.5) * 5, vy: 1.5 + Math.random() * 3, vz: -fy * 4 + (Math.random() - 0.5) * 5, size: 0.13 + Math.random() * 0.15, life: 0.3, color: colors[Math.random() < 0.6 ? 0 : 1]!, gravity: 14 });
      }
    }
    if (kart.spin > 0 && Math.random() < 0.5) this.#sparks.add({ ...wheel(side), y: 0.3, vy: 1.2, size: 0.5, grow: 2, life: 0.5, color: '#ffffff', solid: 0.5 });
    if (kart.boost > 0) {
      this.#sparks.add({ x: kart.x - fx * 1.9, y: 0.75, z: kart.y - fy * 1.9, vx: -fx * 2, vy: 0.5, vz: -fy * 2, size: 0.34, grow: 2.2, life: 0.32, color: Math.random() < 0.5 ? '#ffb60a' : '#ff6a2a', solid: 0.7 });
    }
  }

  #celebrate(winners: string[], karts: KartView[]): void {
    const won = winners.join();
    if (won === this.#celebrated) return;
    this.#celebrated = won;
    const winner = karts.find((k) => k.id === winners[0]);
    if (!winner) return;
    for (let i = 0; i < 5; i++) {
      this.#sparks.burst(winner.x, 2 + i * 0.5, winner.y, 40, PAINTS, 9, { size: 0.24, life: 1.6 + Math.random(), gravity: 6 });
    }
  }

  /** Stays behind the kart, a little late into bends, and further back at speed. */
  #follow(me: KartView | null, phase: Phase, time: number, still: boolean): void {
    if (phase !== this.#phase) {
      if (phase === 'countdown' && !still) this.#intro = 1;
      if (phase === 'countdown') this.#yaw = null;
      this.#phase = phase;
    }
    if (!me) return;
    this.#yaw ??= me.angle;
    const off = me.angle - this.#yaw;
    this.#yaw += (off - Math.round(off / (Math.PI * 2)) * Math.PI * 2) * (1 - Math.exp(-time * SWING));
    this.#intro = Math.max(0, this.#intro - time / 2.4);
    const swoop = this.#intro * this.#intro * (3 - 2 * this.#intro);
    // Behind the results, it slowly circles whoever you are
    const circling = phase === 'results' && !still ? (performance.now() / 4200) % (Math.PI * 2) : 0;
    const angle = this.#yaw + swoop * Math.PI * 0.9 + circling;

    const rush = Math.max(0, Math.min(1, (me.speed - TOP_SPEED) / (TOP_SPEED * 0.3)));
    const wanted = VIEW + (still ? 0 : (WIDER - VIEW) * rush + Math.min(1, me.speed / TOP_SPEED) * 3);
    this.#width += (wanted - this.#width) * (1 - Math.exp(-time * 5));
    this.#shake = Math.max(0, this.#shake - time * 2.4);
    const jolt = still ? 0 : this.#shake * 0.22;

    const back = BEHIND + swoop * 2;
    const camera = this.#camera;
    camera.position.set(
      me.x - Math.cos(angle) * back + (Math.random() - 0.5) * jolt,
      HEIGHT - swoop * 1.2 + (Math.random() - 0.5) * jolt,
      me.y - Math.sin(angle) * back + (Math.random() - 0.5) * jolt,
    );
    const ahead = AHEAD * (1 - swoop) * (circling ? 0 : 1);
    camera.lookAt(new Vector3(me.x + Math.cos(angle) * ahead, 1.1, me.y + Math.sin(angle) * ahead));
    camera.fov = this.#width;
    camera.updateProjectionMatrix();
  }

  /** Draws fewer pixels if frames are taking too long, which is hard to see and easy to feel. */
  #keepUp(gap: number): void {
    // A pause, such as from switching tabs or loading, says nothing about speed
    if (this.#settled || gap <= 0 || gap > 250) return;
    this.#spent += gap;
    if (++this.#frames < JUDGE_FRAMES) return;
    const average = this.#spent / this.#frames;
    this.#frames = this.#spent = 0;
    const before = this.#tried;
    this.#tried = null;
    if (before && average > before.average * 0.93) {
      // It made no difference, so the pixels weren't what was slow
      this.#settled = true;
      this.#sharpness = before.sharpness;
    } else if (average > TOO_SLOW_MS && this.#sharpness > LEAST_SHARP) {
      this.#tried = { sharpness: this.#sharpness, average };
      this.#sharpness = Math.max(LEAST_SHARP, this.#sharpness * 0.8);
    } else return;
    this.resize(this.#size.width, this.#size.height);
  }
}
