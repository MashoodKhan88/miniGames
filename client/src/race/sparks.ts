import { BufferAttribute, BufferGeometry, Color, DynamicDrawUsage, Points, ShaderMaterial } from 'three';

type Spark = {
  x: number; y: number; z: number;
  vx?: number; vy?: number; vz?: number;
  /** In tiles, and how many times bigger it is by the end */
  size: number; grow?: number;
  color: string;
  /** Seconds */
  life: number;
  gravity?: number;
  /** How solid it starts, from 0 to 1 */
  solid?: number;
};
type Flying = Required<Spark> & { age: number; r: number; g: number; b: number };

/** So that a busy race stays quick on a phone */
const MOST = 420;

/** Sparks, dust, smoke and confetti: all drawn together, as one cloud of round dots. */
export class Sparks {
  readonly points: Points;
  #flying: Flying[] = [];
  #palette = new Map<string, Color>();
  #places = new BufferAttribute(new Float32Array(MOST * 3), 3).setUsage(DynamicDrawUsage);
  #colors = new BufferAttribute(new Float32Array(MOST * 4), 4).setUsage(DynamicDrawUsage);
  #sizes = new BufferAttribute(new Float32Array(MOST), 1).setUsage(DynamicDrawUsage);

  constructor() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', this.#places);
    geometry.setAttribute('tint', this.#colors);
    geometry.setAttribute('size', this.#sizes);
    this.points = new Points(geometry, new ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { tall: { value: 600 } },
      vertexShader: `attribute vec4 tint; attribute float size; uniform float tall; varying vec4 paint;
        void main() {
          paint = tint;
          vec4 seen = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * seen;
          gl_PointSize = size * tall * projectionMatrix[1][1] / gl_Position.w;
        }`,
      fragmentShader: `varying vec4 paint;
        void main() {
          float edge = 1.0 - smoothstep(0.38, 0.5, length(gl_PointCoord - 0.5));
          if (edge < 0.02) discard;
          gl_FragColor = vec4(paint.rgb, paint.a * edge);
          #include <colorspace_fragment>
        }`,
    }));
    this.points.frustumCulled = false;
  }

  add(spark: Spark): void {
    if (!this.#palette.has(spark.color)) this.#palette.set(spark.color, new Color(spark.color));
    const { r, g, b } = this.#palette.get(spark.color)!;
    this.#flying.push({ vx: 0, vy: 0, vz: 0, grow: 1, gravity: 0, solid: 1, ...spark, age: 0, r, g, b });
    if (this.#flying.length > MOST) this.#flying.shift();
  }

  /** Throws a handful up and out from one spot. */
  burst(x: number, y: number, z: number, count: number, colors: readonly string[], speed: number, rest: Partial<Spark> = {}): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const pace = speed * (0.35 + 0.65 * Math.random());
      this.add({
        x, y, z, vx: Math.cos(angle) * pace, vy: pace * (0.4 + Math.random()), vz: Math.sin(angle) * pace,
        size: 0.16 + Math.random() * 0.2, color: colors[i % colors.length]!, life: 0.4 + Math.random() * 0.5, gravity: 16, ...rest,
      });
    }
  }

  /** `tall` is half the height of the picture, in pixels. */
  update(time: number, tall: number): void {
    this.#flying = this.#flying.filter((s) => (s.age += time) < s.life);
    this.#flying.forEach((s, i) => {
      s.vy -= s.gravity * time;
      s.x += s.vx * time;
      s.y = Math.max(0.06, s.y + s.vy * time);
      s.z += s.vz * time;
      const done = s.age / s.life;
      this.#places.setXYZ(i, s.x, s.y, s.z);
      this.#colors.setXYZW(i, s.r, s.g, s.b, s.solid * Math.min(1, (1 - done) * 1.8));
      this.#sizes.setX(i, s.size * (1 + (s.grow - 1) * done));
    });
    this.#places.needsUpdate = this.#colors.needsUpdate = this.#sizes.needsUpdate = true;
    this.points.geometry.setDrawRange(0, this.#flying.length);
    (this.points.material as ShaderMaterial).uniforms.tall!.value = tall;
  }
}
