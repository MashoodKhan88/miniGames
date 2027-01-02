import {
  AdditiveBlending, BackSide, BoxGeometry, type BufferGeometry, CircleGeometry, Color, CylinderGeometry, Group, InstancedMesh, Matrix4,
  Mesh, MeshBasicMaterial, MeshLambertMaterial, PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, type Texture, Vector3,
} from 'three';
import { pointAt, ROAD, type Track, WALL } from '../../../shared/track.ts';
import { sameRandom } from '../game/texture.ts';
import { INK, PAINTS } from '../paints.ts';
import { balloon, cloud, type Look, LOOKS } from './scenery.ts';
import { beside, join, PAINTED, part, pavement, picture, strip } from './shapes.ts';

const UP = new Vector3(0, 1, 0);
/** How far the ground reaches beyond the track */
const SURROUNDINGS = 46;

/** A track and everything around it. Nothing here affects the race. */
export class Circuit {
  readonly group = new Group();
  readonly look: Look;
  #track: Track;
  #random = sameRandom(23);
  #pads: Texture;
  #crowd: InstancedMesh[] = [];
  #sky = new Group();
  /** Everything that never moves and brings its own colours, to be drawn as one */
  #solid: BufferGeometry[] = [];

  constructor(track: Track) {
    this.#track = track;
    this.look = LOOKS[track.theme];
    this.#pads = drawChevrons('#ffdf4d', '#ff8a1f');
    this.#addGround();
    this.#addRoad();
    this.#addBarriers();
    this.#addStart();
    this.#addStand();
    this.#addSigns();
    this.#addThings();
    this.#addSky();
    this.#mesh(join(this.#solid), PAINTED);
    // Apart from what is animated below, none of it ever moves
    this.group.traverse((object) => { object.matrixAutoUpdate = false; object.updateMatrix(); });
  }

  /** `at` is where the camera is, as the sky goes along with it. */
  update(now: number, at: Vector3, still: boolean): void {
    this.#sky.position.set(at.x, 0, at.z);
    this.#sky.updateMatrix();
    if (still) return;
    this.#pads.offset.y = -(now / 420) % 1;
    this.#crowd.forEach((fans, i) => {
      fans.position.y = Math.abs(Math.sin(now / 210 + i * 1.7)) * 0.32;
      fans.updateMatrix();
    });
  }

  #mesh(geometry: BufferGeometry, material: MeshLambertMaterial | MeshBasicMaterial): Mesh {
    const mesh = new Mesh(geometry, material);
    this.group.add(mesh);
    return mesh;
  }

  #addGround(): void {
    const { ground, flecks } = this.look;
    const random = this.#random;
    const map = picture(512, 512, (ctx) => {
      ctx.fillStyle = ground;
      ctx.fillRect(0, 0, 512, 512);
      // Broad patches, and then small specks, which are what show how fast you are going
      for (let i = 0; i < 700; i++) {
        const broad = i < 26;
        ctx.globalAlpha = broad ? 0.3 : 0.75;
        ctx.fillStyle = flecks[Math.floor(random() * flecks.length)]!;
        const r = broad ? 30 + random() * 50 : 1.5 + random() * 3.5;
        const [x, y] = [random() * 512, random() * 512];
        // Drawn again over each edge, so that the repeats meet
        for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) { ctx.beginPath(); ctx.ellipse(x + dx, y + dy, r, r * 0.6, 0, 0, 7); ctx.fill(); }
      }
    }, true);
    map.repeat.set(1000 / 26, 1000 / 26);
    const mesh = this.#mesh(new PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map }));
    mesh.position.set(90, -0.06, 55);
  }

  #addRoad(): void {
    const { verge, kerb, road } = this.look;
    const track = this.#track;
    const band = (i: number, every: number) => Math.floor((i * track.step) / every) % 2;
    this.#solid.push(strip(track, [[-WALL - 0.3, 0], [WALL + 0.3, 0]], (i) => verge[band(i, 6)]!));
    const map = drawRoad(road, this.#random);
    this.#mesh(pavement(track, ROAD, 0.05, 12), new MeshLambertMaterial({ map }));
    // Kerbs only where the road bends
    const bends = bendsOf(track);
    const edge = (i: number) => (bends[i] === 0 ? '#ffffff' : kerb[band(i, 2)]!);
    for (const side of [-1, 1]) {
      const outline: [number, number][] = [[side * ROAD - 0.42, 0.05], [side * ROAD - 0.3, 0.13], [side * ROAD + 0.3, 0.13], [side * ROAD + 0.42, 0.03]];
      this.#solid.push(strip(track, outline, (i) => (bends[i] === 0 && band(i, 3) ? null : edge(i))));
    }
    this.#mesh(join(track.pads.map(({ x, y, tx, ty }) =>
      new PlaneGeometry(4.4, 4.2).rotateX(-Math.PI / 2).rotateY(-Math.PI / 2 - Math.atan2(ty, tx)).translate(x, 0.1, y))), new MeshBasicMaterial({ map: this.#pads }));
  }

  #addBarriers(): void {
    const { barrier } = this.look;
    const track = this.#track;
    // The karts turn back when their edges get there, not their middles
    const face = WALL + 0.1;
    const color = (i: number, side: number) => (side === 1 ? '#ffffff' : barrier[Math.floor((i * track.step) / 4) % 2]!);
    for (const way of [-1, 1]) {
      const outline: [number, number][] = [[way * face, 0], [way * face, 0.85], [way * (face + 0.55), 0.85], [way * (face + 0.55), 0]];
      // Listed from left to right, so that the outsides face out
      this.#solid.push(strip(track, way === 1 ? outline : outline.reverse(), color));
    }
  }

  /** The starting line, with the name of the arena over it */
  #addStart(): void {
    const track = this.#track;
    const line = this.#mesh(new PlaneGeometry(2.4, ROAD * 2 - 0.6).rotateX(-Math.PI / 2), new MeshLambertMaterial({ map: picture(64, 320, (ctx) => {
      for (let x = 0; x < 2; x++) for (let y = 0; y < 10; y++) { ctx.fillStyle = (x + y) % 2 ? '#fff' : INK; ctx.fillRect(x * 32, y * 32, 32, 32); }
    }) }));
    line.applyMatrix4(beside(track, 0, 0, 0.09));
    // Where each kart waits
    const slots = Array.from({ length: 8 }, (_, i) => {
      const box = join([part(new BoxGeometry(0.18, 0.02, 2.2), '#ffffff', { x: 1.5 }), ...[-1.1, 1.1].map((z) => part(new BoxGeometry(1, 0.02, 0.18), '#ffffff', { x: 1, z }))]);
      return box.applyMatrix4(beside(track, -(3.2 + i * 2), i % 2 === 0 ? -2.4 : 2.4, 0.08));
    });
    this.#solid.push(...slots);

    const wide = WALL + 1.1;
    this.#solid.push(join([
      ...[-wide, wide].flatMap((z) => [
        part(new CylinderGeometry(0.42, 0.55, 8.4, 12), '#ffffff', { y: 4.2, z }),
        ...[1, 3.4, 5.8].map((y) => part(new CylinderGeometry(0.56, 0.56, 1.1, 12), PAINTS[2], { y, z })),
        part(new SphereGeometry(0.75, 14, 10), PAINTS[1], { y: 8.7, z }),
      ]),
      part(new BoxGeometry(0.5, 2.9, wide * 2 - 0.6), '#1b2150', { y: 7.1 }),
    ]).applyMatrix4(beside(track, 0, 0)));
    const map = picture(1024, 144, (ctx) => {
      ctx.fillStyle = '#1b2150';
      ctx.fillRect(0, 0, 1024, 144);
      for (const [x, way] of [[0, 1], [1024, -1]] as const) {
        for (let i = 0; i < 8; i++) for (let j = 0; j < 9; j++) { if ((i + j) % 2) continue; ctx.fillStyle = '#fff'; ctx.globalAlpha = 1 - i / 8; ctx.fillRect(x + way * i * 16 - (way < 0 ? 16 : 0), j * 16, 16, 16); }
      }
      ctx.globalAlpha = 1;
      ctx.font = '96px "Lilita One", "Rubik Variable", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffd257';
      ctx.fillText('MASHOOD’S ARENA', 512, 78, 740);
    });
    this.#mesh(join([-Math.PI / 2, Math.PI / 2].map((turn) =>
      new PlaneGeometry(wide * 2 - 1, 2.6).translate(0, 0, 0.28).applyMatrix4(beside(track, 0, 0, 7.1, turn)))), new MeshBasicMaterial({ map }));
  }

  /** Fans beside the starting straight, jumping up and down in three groups */
  #addStand(): void {
    const track = this.#track;
    const rows = 4;
    const long = 26;
    const steps = Array.from({ length: rows }, (_, row) => part(new BoxGeometry(long, 1 + row, 1.7), row % 2 ? '#dfe5f2' : '#c3cddd', { y: (1 + row) / 2, z: -row * 1.7 }));
    const roof = [part(new BoxGeometry(long + 1, 0.3, rows * 1.7 + 2), PAINTS[0], { y: 8.6, z: -rows * 0.85 + 0.6, tilt: 0.1 }),
      ...[-long / 2, 0, long / 2].map((x) => part(new CylinderGeometry(0.18, 0.18, 8.6, 8), '#ffffff', { x, y: 4.3, z: -rows * 1.7 + 0.4 }))];
    const place = beside(track, -18, -WALL - 3);
    this.#solid.push(join([...steps, ...roof]).applyMatrix4(place));

    const fan = join([
      part(new SphereGeometry(0.52, 9, 6), '#ffffff', { y: 0.5 }),
      ...[-0.18, 0.18].map((x) => part(new SphereGeometry(0.1, 4, 3), '#10142e', { x, y: 0.62, z: 0.44 })),
    ]);
    const seats = Array.from({ length: rows * 20 }, (_, i) => ({ x: -long / 2 + 0.8 + (i % 20) * 1.29, row: Math.floor(i / 20) })).filter(() => this.#random() > 0.1);
    for (let group = 0; group < 3; group++) {
      const mine = seats.filter((_, i) => i % 3 === group);
      const fans = new InstancedMesh(fan, PAINTED, mine.length);
      mine.forEach(({ x, row }, i) => {
        fans.setMatrixAt(i, place.clone().multiply(new Matrix4().makeTranslation(x + (this.#random() - 0.5) * 0.3, 1 + row, -row * 1.7)));
        fans.setColorAt(i, new Color(PAINTS[Math.floor(this.#random() * PAINTS.length)]!));
      });
      this.#crowd.push(fans);
      this.group.add(fans);
    }
  }

  /** Arrows on the outside of every proper bend, so that nobody is surprised by one */
  #addSigns(): void {
    const track = this.#track;
    const bends = bendsOf(track);
    const count = bends.length;
    const signs: Record<1 | -1, BufferGeometry[]> = { 1: [], [-1]: [] };
    const post = new CylinderGeometry(0.12, 0.12, 2.4, 6);
    for (let i = 0; i < count; i++) {
      const way = bends[i]!;
      if (way === 0 || bends[(i - 1 + count) % count] === way) continue;
      let length = 1;
      while (bends[(i + length) % count] === way) length++;
      if (length * track.step < 16) continue;
      for (const part_ of [0.3, 0.55, 0.8]) {
        // Turned a little towards whoever is coming
        const at = beside(track, (i + length * part_) * track.step, -way * (WALL + 2), 2.5, way > 0 ? -0.5 : Math.PI + 0.5);
        signs[way].push(new PlaneGeometry(5, 1.7).applyMatrix4(at));
        this.#solid.push(join([part(new BoxGeometry(5, 1.7, 0.08), '#ffffff', { z: -0.06 }), ...[-1.8, 1.8].map((x) => part(post.clone(), '#ffffff', { x, y: -1.5, z: -0.12 }))]).applyMatrix4(at));
      }
    }
    for (const way of [1, -1] as const) if (signs[way].length > 0) this.#mesh(join(signs[way]), new MeshBasicMaterial({ map: drawArrows(way) }));
  }

  /** Scatters trees and so on, wherever there is room. */
  #addThings(): void {
    const track = this.#track;
    const random = this.#random;
    const xs = track.points.map((p) => p.x);
    const ys = track.points.map((p) => p.y);
    const [left, right, top, bottom] = [Math.min(...xs) - SURROUNDINGS, Math.max(...xs) + SURROUNDINGS, Math.min(...ys) - SURROUNDINGS, Math.max(...ys) + SURROUNDINGS];
    const stand = pointAt(track, -18, -WALL - 6);
    const placed: { x: number; y: number; room: number }[] = [{ ...stand, room: 17 }];
    const fits = (x: number, y: number, room: number) =>
      track.points.every((p, i) => i % 3 !== 0 || Math.hypot(p.x - x, p.y - y) > WALL + 2.6 + room)
      && placed.every((p) => Math.hypot(p.x - x, p.y - y) > (p.room + room) * 0.8);

    for (const [make, count, room] of this.look.things) {
      const matrices: Matrix4[] = [];
      for (let tries = 0; matrices.length < count && tries < count * 12; tries++) {
        const [x, y] = [left + random() * (right - left), top + random() * (bottom - top)];
        if (!fits(x, y, room)) continue;
        placed.push({ x, y, room });
        const size = 0.8 + random() * 0.6;
        matrices.push(new Matrix4().compose(new Vector3(x, 0, y), new Quaternion().setFromAxisAngle(UP, random() * 6.3), new Vector3(size, size * (0.9 + random() * 0.25), size)));
      }
      // In four quarters, so that those behind you can be skipped
      const shape = make();
      for (const quarter of [0, 1, 2, 3]) {
        const mine = matrices.filter(({ elements }) => Number(elements[12]! > (left + right) / 2) + 2 * Number(elements[14]! > (top + bottom) / 2) === quarter);
        if (mine.length === 0) continue;
        const things = new InstancedMesh(shape, PAINTED, mine.length);
        mine.forEach((matrix, i) => things.setMatrixAt(i, matrix));
        this.group.add(things);
      }
    }
    // Soft shadows under everything big enough to have one
    const shaded = placed.slice(1).filter((p) => p.room > 1.5);
    const shadows = new InstancedMesh(new CircleGeometry(1, 14).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.16, depthWrite: false }), shaded.length);
    shaded.forEach(({ x, y, room }, i) => shadows.setMatrixAt(i, new Matrix4().makeScale(room * 0.95, 1, room * 0.8).setPosition(x + 0.5, 0.02, y + 0.4)));
    this.group.add(shadows);
  }

  #addSky(): void {
    const { sky, haze, hills } = this.look;
    const random = this.#random;
    const dome = new Mesh(new SphereGeometry(460, 24, 14), new ShaderMaterial({
      side: BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new Color(sky) }, low: { value: new Color(haze) } },
      vertexShader: 'varying float h; void main() { h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 low; varying float h; void main() { gl_FragColor = vec4(mix(low, top, smoothstep(0.0, 0.5, h)), 1.0);\n#include <colorspace_fragment>\n}',
    }));
    dome.renderOrder = -1;
    const sun = new Mesh(new CircleGeometry(60, 32), new MeshBasicMaterial({ fog: false, transparent: true, depthWrite: false, blending: AdditiveBlending, map: picture(128, 128, (ctx) => {
      const glow = ctx.createRadialGradient(64, 64, 8, 64, 64, 64);
      glow.addColorStop(0, 'rgba(255, 250, 225, 1)'); glow.addColorStop(0.24, 'rgba(255, 244, 200, 0.9)'); glow.addColorStop(0.3, 'rgba(255, 240, 190, 0.3)'); glow.addColorStop(1, 'rgba(255, 240, 190, 0)');
      ctx.fillStyle = glow; ctx.fillRect(0, 0, 128, 128);
    }) }));
    sun.position.set(250, 170, -260);
    sun.lookAt(0, 0, 0);
    this.#sky.add(dome, sun);

    const clouds = new InstancedMesh(cloud(), new MeshBasicMaterial({ color: '#ffffff', fog: false, transparent: true, opacity: 0.92 }), 16);
    for (let i = 0; i < 16; i++) {
      const [angle, far, size] = [(i / 16) * 6.3 + random() * 0.3, 260 + random() * 90, 2.4 + random() * 2.4];
      clouds.setMatrixAt(i, new Matrix4().compose(new Vector3(Math.cos(angle) * far, 75 + random() * 75, Math.sin(angle) * far), new Quaternion().setFromAxisAngle(UP, -angle + Math.PI / 2), new Vector3(size, size, size)));
    }
    this.#sky.add(clouds);

    // Hills go round the horizon with you, in a ring too far off to reach
    const shape = new SphereGeometry(1, 16, 5, 0, Math.PI * 2, 0, Math.PI / 2);
    const range = new InstancedMesh(shape, new MeshLambertMaterial({ fog: false }), 44);
    for (let i = 0; i < 44; i++) {
      const [angle, far] = [(i / 44) * 6.3, 330 + random() * 50];
      range.setMatrixAt(i, new Matrix4().compose(new Vector3(Math.cos(angle) * far, -3, Math.sin(angle) * far), new Quaternion(), new Vector3(36 + random() * 34, 16 + random() * 34, 36 + random() * 30)));
      range.setColorAt(i, new Color(hills[i % hills.length]!).lerp(new Color(haze), 0.35 + random() * 0.2));
    }
    this.#sky.add(range);
    this.group.add(this.#sky);

    const middle = this.#track.points.reduce((sum, p) => sum.add(new Vector3(p.x, 0, p.y)), new Vector3()).divideScalar(this.#track.points.length);
    [[PAINTS[2], '#ffffff', -70, 40, -75], [PAINTS[0], PAINTS[1], 95, 52, -60], [PAINTS[4], PAINTS[5], 30, 60, 95]].forEach(([a, b, x, y, z]) => {
      this.#solid.push(balloon(a as string, b as string).translate(middle.x + (x as number), y as number, middle.z + (z as number)));
    });
  }
}

/** For each point, 1 if the road bends right there, -1 if left, or 0 if it is straight enough */
function bendsOf({ points, step }: Track): (-1 | 0 | 1)[] {
  const count = points.length;
  return points.map((_, i) => {
    const [a, b] = [points[(i - 2 + count) % count]!, points[(i + 2) % count]!];
    const turn = Math.asin(a.tx * b.ty - a.ty * b.tx) / (step * 4);
    return Math.abs(turn) < 1 / 60 ? 0 : (Math.sign(turn) as -1 | 1);
  });
}

function drawRoad(color: string, random: () => number): Texture {
  return picture(512, 512, (ctx) => {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = random() < 0.5 ? 'rgba(255, 255, 255, 0.06)' : 'rgba(10, 12, 40, 0.09)';
      ctx.fillRect(random() * 512, random() * 512, 2 + random() * 3, 2 + random() * 5);
    }
    // Worn darker where everyone drives
    for (const x of [150, 362]) {
      const worn = ctx.createLinearGradient(x - 70, 0, x + 70, 0);
      worn.addColorStop(0, 'rgba(20, 22, 50, 0)'); worn.addColorStop(0.5, 'rgba(20, 22, 50, 0.16)'); worn.addColorStop(1, 'rgba(20, 22, 50, 0)');
      ctx.fillStyle = worn;
      ctx.fillRect(x - 70, 0, 140, 512);
    }
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillRect(250, 130, 12, 250);
  }, true);
}

/** Arrows pointing up the picture, which is along the road */
function drawChevrons(light: string, dark: string): Texture {
  return picture(256, 256, (ctx) => {
    ctx.fillStyle = dark;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = light;
    ctx.lineWidth = 46;
    for (const y of [-64, 64, 192, 320]) { ctx.beginPath(); ctx.moveTo(20, y + 50); ctx.lineTo(128, y - 30); ctx.lineTo(236, y + 50); ctx.stroke(); }
  }, true);
}

function drawArrows(way: 1 | -1): Texture {
  return picture(300, 100, (ctx) => {
    ctx.fillStyle = '#f0402f';
    ctx.fillRect(0, 0, 300, 100);
    ctx.fillStyle = '#fff';
    ctx.fillRect(6, 6, 288, 88);
    ctx.translate(150, 50);
    ctx.scale(way, 1);
    ctx.strokeStyle = '#f0402f';
    ctx.lineWidth = 24;
    for (const x of [-88, 0, 88]) { ctx.beginPath(); ctx.moveTo(x - 20, -38); ctx.lineTo(x + 18, 0); ctx.lineTo(x - 20, 38); ctx.stroke(); }
  });
}
