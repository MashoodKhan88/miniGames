import {
  BufferAttribute, BufferGeometry, CanvasTexture, Color, type Material, Matrix4, Mesh, MeshLambertMaterial, type Object3D,
  RepeatWrapping, Sprite, SRGBColorSpace, Texture,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointAt, type Track } from '../../../shared/track.ts';

// Everything in a race is made from simple shapes, coloured and then joined
// into as few pieces as possible: phones are slow at many pieces, not at big
// ones. In 3D, a place (x, y) on the track is (x, height, y).

type Place = { x?: number; y?: number; z?: number; turn?: number; tilt?: number; roll?: number; scale?: number | [number, number, number] };

/** One colour for a whole shape, and where it goes in the thing it is part of */
export function part(shape: BufferGeometry, color: string, place: Place = {}): BufferGeometry {
  const geometry = shape.index ? shape.toNonIndexed() : shape;
  geometry.deleteAttribute('uv');
  const count = geometry.getAttribute('position').count;
  const { r, g, b } = new Color(color);
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  const { scale = 1 } = place;
  const [sx, sy, sz] = typeof scale === 'number' ? [scale, scale, scale] : scale;
  geometry.scale(sx, sy, sz);
  geometry.rotateZ(place.roll ?? 0);
  geometry.rotateX(place.tilt ?? 0);
  geometry.rotateY(place.turn ?? 0);
  return geometry.translate(place.x ?? 0, place.y ?? 0, place.z ?? 0);
}

export const join = (parts: BufferGeometry[]): BufferGeometry => mergeGeometries(parts);

/** For shapes that bring their own colours. Sharing it saves switching between them for every piece. */
export const PAINTED = new MeshLambertMaterial({ vertexColors: true });

/**
 * A strip that follows the road. `outline` is its cross-section, as distances to
 * the right of the middle and heights. Each length of it can have its own colour,
 * or none, which leaves a gap.
 */
export function strip(track: Track, outline: [number, number][], color: (i: number, side: number) => string | null): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const palette = new Map<string, Color>();
  const count = track.points.length;
  const corner = (i: number, [side, height]: [number, number]): [number, number, number] => {
    const p = track.points[i % count]!;
    return [p.x - p.ty * side, height, p.y + p.tx * side];
  };
  for (let i = 0; i < count; i++) {
    for (let j = 0; j + 1 < outline.length; j++) {
      const name = color(i, j);
      if (!name) continue;
      if (!palette.has(name)) palette.set(name, new Color(name));
      const { r, g, b } = palette.get(name)!;
      const [a0, a1, b0, b1] = [corner(i, outline[j]!), corner(i, outline[j + 1]!), corner(i + 1, outline[j]!), corner(i + 1, outline[j + 1]!)];
      positions.push(...a0, ...a1, ...b0, ...a1, ...b1, ...b0);
      for (let n = 0; n < 6; n++) colors.push(r, g, b);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** A flat strip of road for a picture that repeats every `repeat` tiles. */
export function pavement(track: Track, half: number, height: number, repeat: number): BufferGeometry {
  const count = track.points.length;
  // A whole number of repeats, so that the ends meet
  const times = Math.round(track.length / repeat);
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= count; i++) {
    const p = track.points[i % count]!;
    for (const side of [-half, half]) {
      positions.push(p.x - p.ty * side, height, p.y + p.tx * side);
      uvs.push(side < 0 ? 0 : 1, (i / count) * times);
    }
    if (i < count) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Puts something on or beside the road, facing along it. */
export function beside(track: Track, along: number, side: number, height = 0, turn = 0): Matrix4 {
  const { x, y, tx, ty } = pointAt(track, along, side);
  return new Matrix4().makeRotationY(-Math.atan2(ty, tx) + turn).setPosition(x, height, y);
}

export function picture(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void, repeats = false): Texture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  if (repeats) texture.wrapS = texture.wrapT = RepeatWrapping;
  return texture;
}

/** Frees everything that something used on the graphics card. */
export function dispose(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Sprite)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat() as (Material & { map?: Texture | null })[]) {
      if (material === PAINTED) continue;
      material.map?.dispose();
      material.dispose();
    }
  });
}
