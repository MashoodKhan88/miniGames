import {
  BoxGeometry, type BufferGeometry, ConeGeometry, CylinderGeometry, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshLambertMaterial, Quaternion, SphereGeometry, TorusGeometry, Vector3,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { KART_RADIUS } from '../../../shared/kart.ts';
import type { RaceState } from '../../../shared/protocol.ts';
import { pointAt, type Track } from '../../../shared/track.ts';
import type { RocketView } from '../game/raceWorld.ts';
import { beside, join, PAINTED, part, picture } from './shapes.ts';
import type { Sparks } from './sparks.ts';

const UP = new Vector3(0, 1, 0);
const MOST_BANANAS = 24;
const MOST_ROCKETS = 8;
/** After you drive through a box it goes at once, without waiting for the server to agree */
const HIDE_MS = 600;

/** The boxes, bananas and rockets on a track */
export class Items {
  readonly group = new Group();
  #track: Track;
  #boxes: InstancedMesh;
  #inside: InstancedMesh;
  #bananas = new InstancedMesh(bananaShape(), PAINTED, MOST_BANANAS);
  #rockets: Mesh[] = [];
  #size: number[];
  #hidden: number[];

  constructor(track: Track) {
    this.#track = track;
    const count = track.boxes.length;
    this.#size = track.boxes.map(() => 1);
    this.#hidden = track.boxes.map(() => -Infinity);
    this.#boxes = new InstancedMesh(new RoundedBoxGeometry(1.5, 1.5, 1.5, 3, 0.2), new MeshLambertMaterial({ map: drawMark(), emissive: '#6a3df0', emissiveIntensity: 0.25, transparent: true, opacity: 0.86 }), count);
    this.#inside = new InstancedMesh(new SphereGeometry(0.62, 12, 9), new MeshBasicMaterial({ color: '#fff6c9' }), count);
    this.#bananas.count = 0;
    for (const mesh of [this.#boxes, this.#inside, this.#bananas]) mesh.frustumCulled = false;
    this.group.add(this.#inside, this.#boxes, this.#bananas);
    for (let i = 0; i < MOST_ROCKETS; i++) {
      const rocket = new Mesh(i === 0 ? rocketShape() : this.#rockets[0]!.geometry, PAINTED);
      rocket.visible = false;
      this.#rockets.push(rocket);
      this.group.add(rocket);
    }
  }

  update(race: RaceState, rockets: RocketView[], me: { x: number; y: number } | null, now: number, time: number, still: boolean, sparks: Sparks): void {
    const at = new Matrix4();
    const turn = new Quaternion().setFromAxisAngle(UP, still ? 0.5 : now / 700);
    this.#track.boxes.forEach((box, i) => {
      const taken = race.taken.includes(i);
      if (!taken && me && this.#size[i]! > 0.9 && Math.hypot(box.x - me.x, box.y - me.y) < KART_RADIUS + 0.95) {
        this.#hidden[i] = now;
        if (!still) sparks.burst(box.x, 1.1, box.y, 16, ['#b18cff', '#fff', '#ffdf4d', '#6fe0ff'], 7);
      }
      const shown = !taken && now - this.#hidden[i]! > HIDE_MS;
      this.#size[i] = shown ? Math.min(1, this.#size[i]! + time * 4) : 0;
      const size = this.#size[i]!;
      const place = new Vector3(box.x, 1.15 + (still ? 0 : Math.sin(now / 330 + i) * 0.13), box.y);
      this.#boxes.setMatrixAt(i, at.compose(place, turn, new Vector3(size, size, size)));
      this.#inside.setMatrixAt(i, at);
    });
    this.#boxes.instanceMatrix.needsUpdate = this.#inside.instanceMatrix.needsUpdate = true;

    this.#bananas.count = Math.min(MOST_BANANAS, race.bananas.length);
    race.bananas.slice(0, MOST_BANANAS).forEach(({ id, x, y }, i) => {
      this.#bananas.setMatrixAt(i, at.makeRotationY(id * 2.4).setPosition(x, 0.1, y));
    });
    this.#bananas.instanceMatrix.needsUpdate = true;

    this.#rockets.forEach((mesh, i) => {
      const rocket = rockets[i];
      mesh.visible = rocket !== undefined;
      if (!rocket) return;
      const spot = pointAt(this.#track, rocket.along, rocket.side);
      mesh.position.set(0, 0, 0);
      mesh.rotation.set(0, 0, 0);
      mesh.applyMatrix4(beside(this.#track, rocket.along, rocket.side, 0.75));
      if (still) return;
      mesh.rotateX(now / 120);
      sparks.add({ x: spot.x - spot.tx, y: 0.75, z: spot.y - spot.ty, size: 0.5, grow: 2.6, life: 0.45, color: Math.random() < 0.4 ? '#ffb60a' : '#ffffff', solid: 0.75, vy: 0.5 });
    });
  }
}

function bananaShape(): BufferGeometry {
  // A peel lying open, which is easier to see than a whole banana
  const skins = [0, 1, 2, 3].map((i) => part(new TorusGeometry(0.52, 0.19, 7, 9, 1.75), '#ffd92e', { scale: [1, 1, 1.15], roll: 1.35 }).translate(0.5, 0.1, 0).rotateY((i * Math.PI) / 2));
  return join([...skins, part(new CylinderGeometry(0.11, 0.17, 0.36, 7), '#8a5a1e', { y: 0.84 })]).scale(1.15, 1.15, 1.15);
}

function rocketShape(): BufferGeometry {
  return join([
    part(new CylinderGeometry(0.34, 0.34, 1.3, 14), '#f0402f', { roll: -Math.PI / 2 }),
    part(new ConeGeometry(0.34, 0.65, 14), '#ffffff', { x: 0.97, roll: -Math.PI / 2 }),
    part(new CylinderGeometry(0.36, 0.36, 0.16, 14), '#ffffff', { x: 0.2, roll: -Math.PI / 2 }),
    ...[0, 1, 2].map((i) => part(new BoxGeometry(0.5, 0.5, 0.08), '#2f55f2', { x: -0.55, y: 0.42 }).rotateX((i * Math.PI * 2) / 3)),
    part(new IcosahedronGeometry(0.24, 1), '#ffd257', { x: -0.72, scale: [1.5, 1, 1] }),
  ]);
}

const drawMark = () => picture(128, 128, (ctx) => {
  const rainbow = ctx.createLinearGradient(0, 0, 128, 128);
  rainbow.addColorStop(0, '#4fd0ff'); rainbow.addColorStop(0.5, '#a678ff'); rainbow.addColorStop(1, '#ff7ac6');
  ctx.fillStyle = rainbow;
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.lineWidth = 9;
  ctx.strokeRect(6, 6, 116, 116);
  ctx.font = '94px "Lilita One", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.fillText('?', 64, 70);
});
