import { BoxGeometry, BufferAttribute, BufferGeometry, Color, MeshLambertMaterial } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Merkez x, y, z; en, boy, derinlik; renk. */
export type Vox = [number, number, number, number, number, number, string];

const cache = new Map<Vox[], BufferGeometry>();

/** Kutuları köşe renkli tek geometriye birleştirir: model başına tek çizim. */
export function voxGeo(parts: Vox[]): BufferGeometry {
  const hit = cache.get(parts);
  if (hit) return hit;
  const color = new Color();
  const geos = parts.map(([x, y, z, w, h, d, c]) => {
    const g = new BoxGeometry(w, h, d);
    g.translate(x, y, z);
    color.set(c);
    const n = g.attributes.position.count;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(arr, i * 3);
    g.setAttribute('color', new BufferAttribute(arr, 3));
    return g;
  });
  const merged = mergeGeometries(geos);
  cache.set(parts, merged);
  return merged;
}

export const voxMat = new MeshLambertMaterial({ vertexColors: true });
/** Darbe anında kullanılan düz beyaz. */
export const flashMat = new MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff' });

const tints = new Map<string, MeshLambertMaterial>();
/** Beyaz modelleri tema rengine boyar. */
export function tinted(color: string) {
  if (!tints.has(color)) tints.set(color, new MeshLambertMaterial({ vertexColors: true, color }));
  return tints.get(color)!;
}
