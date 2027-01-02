import {
  BoxGeometry, type BufferGeometry, CircleGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshLambertMaterial,
  SphereGeometry, Sprite, SpriteMaterial, TorusGeometry, type Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAX_PLAYERS } from '../../../shared/constants.ts';
import { DRIFT_GOOD, SPIN, TOP_SPEED } from '../../../shared/kart.ts';
import type { KartView } from '../game/raceWorld.ts';
import { INK, PAINTS } from '../paints.ts';
import { join, PAINTED, part, picture } from './shapes.ts';

const DARK = '#262b45';
const METAL = '#c9d2e3';
/** Karts closer to the camera than this aren't drawn */
const NEAREST = 3.6;
const WHEELS = [[0.78, 0.68], [0.78, -0.68], [-0.72, 0.74], [-0.72, -0.74]] as const;

/** One kart and its driver. It faces along x, and stands on the ground at height 0. */
export class KartModel {
  readonly group = new Group();
  /** Leans and turns, while the group stays where the kart really is */
  #body = new Group();
  /** Where the wheels are. `Undercarriage` draws everyone's together. */
  readonly wheels: Group[] = [];
  #flames: Mesh;
  #bubble: Mesh;
  #tag: Sprite | null = null;
  #rolled = 0;
  #lean = 0;
  #slide = 0;
  #pitch = 0;
  #hop = 0;
  #speed = 0;

  constructor(color: number, name: string | null) {
    const paint = PAINTS[color]!;
    this.#body.add(new Mesh(bodyOf(paint), PAINTED));
    for (const [x, z] of WHEELS) {
      const wheel = new Group();
      const r = x < 0 ? 0.44 : 0.38;
      wheel.scale.setScalar(r);
      wheel.position.set(x, r, z);
      wheel.rotation.order = 'YXZ';
      this.wheels.push(wheel);
      this.#body.add(wheel);
    }
    this.#flames = new Mesh(flamesOf(), new MeshBasicMaterial({ vertexColors: true }));
    this.#flames.visible = false;
    this.#body.add(this.#flames);
    this.#bubble = new Mesh(new SphereGeometry(1.75, 24, 16), new MeshLambertMaterial({ color: '#7fe3ff', emissive: '#2aa5e0', transparent: true, opacity: 0.32, depthWrite: false }));
    this.#bubble.position.y = 0.85;
    this.#bubble.visible = false;
    this.group.add(this.#body, this.#bubble);
    if (name) {
      this.#tag = tagOf(name);
      this.group.add(this.#tag);
    }
  }

  /** `time` is how long since the last frame, in seconds. */
  pose(kart: KartView, camera: Vector3, now: number, time: number, still: boolean): void {
    const { group } = this;
    group.position.set(kart.x, 0, kart.y);
    group.rotation.y = -kart.angle;

    const soon = 1 - Math.exp(-time * 9);
    const sliding = Math.sign(kart.drift) * 0.42 + kart.wheel * 0.1;
    this.#slide += (sliding - this.#slide) * soon;
    this.#lean += (kart.wheel * Math.min(1, kart.speed / TOP_SPEED) * 0.13 - this.#lean) * soon;
    const gain = time > 0 ? (kart.speed - this.#speed) / time : 0;
    this.#speed = kart.speed;
    this.#pitch += (Math.max(-0.1, Math.min(0.13, gain * 0.006)) - this.#pitch) * soon * 0.5;
    // Two whole turns, which end facing forwards
    const spin = (kart.spin / SPIN) * Math.PI * 4;
    this.#body.rotation.set(this.#lean, -this.#slide - spin, this.#pitch, 'YXZ');
    this.#hop = Math.max(0, kart.spin > 0 ? Math.sin((kart.spin / SPIN) * Math.PI) * 0.5 : this.#hop - time * 2);
    this.#body.position.y = this.#hop + (still ? 0 : Math.sin(now / 38 + kart.x) * 0.012);

    this.#rolled = (this.#rolled + (kart.speed * time) / 0.4) % (Math.PI * 2);
    this.wheels.forEach((wheel, i) => {
      wheel.rotation.z = -this.#rolled;
      if (i < 2) wheel.rotation.y = -kart.wheel * 0.45;
    });
    this.#flames.visible = kart.boost > 0;
    if (kart.boost > 0) this.#flames.scale.set(still ? 1 : 0.8 + Math.random() * 0.6, 1, 1);
    this.#bubble.visible = kart.shield > 0 && (kart.shield > 45 || Math.floor(kart.shield / 5) % 2 === 0);
    if (!still) this.#bubble.scale.setScalar(1 + Math.sin(now / 160) * 0.03);
    const far = camera.distanceTo(group.position);
    // Someone right behind you would fill the screen
    group.visible = far > NEAREST;
    if (!this.#tag) return;
    // About the same size on screen whatever the distance, and gone when it would be in the way
    this.#tag.visible = kart.spin === 0 && far > 7.5 && far < 75;
    const size = Math.max(0.55, Math.min(2.4, far / 17));
    this.#tag.scale.set(4.3 * size, 0.8 * size, 1);
    this.#tag.position.y = 2.1 + 0.45 * size;
  }
}

/** How good a slide is so far: 0 for not yet, then 1 and 2 */
export const slideStage = (drift: number, great: number): 0 | 1 | 2 => (Math.abs(drift) >= great ? 2 : Math.abs(drift) >= DRIFT_GOOD ? 1 : 0);

const ball = (r: number, detail = 2) => new IcosahedronGeometry(r, detail);

function bodyOf(paint: string): BufferGeometry {
  return join([
    part(new RoundedBoxGeometry(2.1, 0.34, 0.98, 1, 0.14), paint, { y: 0.42 }),
    part(new RoundedBoxGeometry(0.85, 0.3, 0.72, 1, 0.13), paint, { x: 1.05, y: 0.48, roll: -0.14 }),
    part(new RoundedBoxGeometry(0.34, 0.16, 1.5, 1, 0.07), '#ffffff', { x: 1.42, y: 0.32 }),
    part(new BoxGeometry(0.8, 0.03, 0.2), '#ffffff', { x: 1, y: 0.645, roll: -0.14 }),
    ...[-0.62, 0.62].map((z) => part(new RoundedBoxGeometry(0.86, 0.32, 0.3, 1, 0.11), '#ffffff', { x: 0.02, y: 0.42, z })),
    ...[-0.62, 0.62].map((z) => part(new BoxGeometry(0.6, 0.1, 0.32), paint, { x: 0.02, y: 0.5, z })),
    // Seat, engine and exhausts
    part(new RoundedBoxGeometry(0.24, 0.85, 0.86, 1, 0.1), DARK, { x: -0.56, y: 0.86, roll: 0.16 }),
    part(new RoundedBoxGeometry(0.5, 0.42, 0.66, 1, 0.08), METAL, { x: -0.95, y: 0.66 }),
    ...[-0.25, 0.25].map((z) => part(new CylinderGeometry(0.11, 0.14, 0.52, 10), DARK, { x: -1.24, y: 0.72, z, roll: Math.PI / 2 - 0.25 })),
    // Spoiler
    ...[-0.5, 0.5].map((z) => part(new BoxGeometry(0.1, 0.5, 0.07), DARK, { x: -1, y: 1.02, z })),
    part(new RoundedBoxGeometry(0.42, 0.1, 1.42, 1, 0.04), paint, { x: -1.06, y: 1.28, roll: 0.14 }),
    ...[-0.72, 0.72].map((z) => part(new BoxGeometry(0.46, 0.26, 0.06), '#ffffff', { x: -1.06, y: 1.27, z })),
    // Steering wheel
    part(new TorusGeometry(0.2, 0.045, 7, 14), DARK, { x: 0.58, y: 0.82, turn: Math.PI / 2, roll: -0.5 }),
    // The driver: the same ball as in the other games, in a helmet
    part(ball(0.56), paint, { x: -0.08, y: 1.16 }),
    part(new SphereGeometry(0.61, 20, 9, 0, Math.PI * 2, 0, Math.PI * 0.44), paint, { x: -0.08, y: 1.19, roll: 0.22 }),
    part(new TorusGeometry(0.585, 0.055, 7, 26), '#ffffff', { x: -0.13, y: 1.27, tilt: Math.PI / 2 }),
    // A stripe over the top of it, from front to back
    part(new TorusGeometry(0.605, 0.05, 6, 20, Math.PI * 0.86), '#ffffff', { scale: [1, 1, 3.2], x: -0.08, y: 1.19, roll: 0.22 + Math.PI * 0.07 }),
    ...[-0.2, 0.2].flatMap((z) => [part(ball(0.165, 1), '#ffffff', { x: 0.38, y: 1.15, z }), part(ball(0.09, 1), INK, { x: 0.5, y: 1.15, z: z * 0.95 })]),
    ...[-0.36, 0.36].map((z) => part(ball(0.14, 1), paint, { x: 0.42, y: 0.84, z })),
  ]);
}

/** The wheels and shadows of every kart, each drawn in one go */
export class Undercarriage {
  readonly group = new Group();
  #wheels = new InstancedMesh(wheel(), PAINTED, MAX_PLAYERS * WHEELS.length);
  #shadows = new InstancedMesh(new CircleGeometry(1, 20).rotateX(-Math.PI / 2).scale(2.1, 1, 1.5), shade(), MAX_PLAYERS);

  constructor() {
    for (const mesh of [this.#wheels, this.#shadows]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
  }

  /** Call it once every kart is in its place. */
  update(karts: KartModel[]): void {
    const at = new Matrix4();
    const shown = karts.filter((kart) => kart.group.visible);
    shown.forEach((kart, i) => {
      kart.group.updateMatrixWorld();
      kart.wheels.forEach((place, j) => this.#wheels.setMatrixAt(i * WHEELS.length + j, place.matrixWorld));
      this.#shadows.setMatrixAt(i, at.makeRotationY(kart.group.rotation.y).setPosition(kart.group.position.x, 0.15, kart.group.position.z));
    });
    this.#wheels.count = shown.length * WHEELS.length;
    this.#shadows.count = shown.length;
    this.#wheels.instanceMatrix.needsUpdate = this.#shadows.instanceMatrix.needsUpdate = true;
  }
}

/** A wheel with a radius of 1 */
function wheel(): BufferGeometry {
  const lie = { tilt: Math.PI / 2 };
  return join([
    part(new CylinderGeometry(1, 1, 0.88, 16), DARK, lie),
    part(new CylinderGeometry(0.56, 0.56, 0.93, 12), METAL, lie),
    // Spokes, or you couldn't see it turn
    ...[0, 1, 2].map((i) => part(new BoxGeometry(1.05, 0.2, 0.98), '#7b87a3', { roll: (i * Math.PI) / 3 })),
  ]);
}

function flamesOf(): BufferGeometry {
  const geometry = join([-0.25, 0.25].flatMap((z) => [
    part(new CylinderGeometry(0.02, 0.2, 1.1, 9), '#ff7a1a', { x: -0.55, z, roll: Math.PI / 2 }),
    part(new CylinderGeometry(0.01, 0.12, 0.7, 9), '#fff2a8', { x: -0.33, y: 0.03, z, roll: Math.PI / 2 }),
  ]));
  return geometry.translate(-1.45, 0.78, 0);
}

function shade(): MeshBasicMaterial {
  return new MeshBasicMaterial({ transparent: true, depthWrite: false, map: picture(64, 64, (ctx) => {
    const soft = ctx.createRadialGradient(32, 32, 8, 32, 32, 32);
    soft.addColorStop(0, 'rgba(20, 24, 60, 0.5)');
    soft.addColorStop(1, 'rgba(20, 24, 60, 0)');
    ctx.fillStyle = soft;
    ctx.fillRect(0, 0, 64, 64);
  }) });
}

/** A name that floats over a kart */
function tagOf(name: string): Sprite {
  const map = picture(512, 96, (ctx) => {
    ctx.font = '700 58px "Rubik Variable", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 15;
    ctx.strokeStyle = '#fff';
    ctx.strokeText(name, 256, 50, 490);
    ctx.fillStyle = INK;
    ctx.fillText(name, 256, 50, 490);
  });
  const tag = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false, fog: false }));
  return tag;
}
