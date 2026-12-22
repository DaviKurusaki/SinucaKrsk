/** Acumula peças por material e funde tudo em poucas chamadas de desenho. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** Material do salão: fosco vira Lambert, que dispensa reflexo por pixel. Cores iguais dividem o mesmo material. */
const shared = new Map<string, THREE.Material>();
export const freshRoom = () => shared.clear();
export function matte(o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial {
  const key = o.map || o.emissiveMap || o.roughnessMap ? '' : JSON.stringify(o), hit = key && shared.get(key); if (hit) return hit as THREE.MeshStandardMaterial;
  let m: THREE.Material;
  if ((o.metalness ?? 0) > 0.4 || (GFX.detail && ((o.roughness ?? 1) < 0.45 || o.roughnessMap))) m = std(o);
  else { const q = { ...o } as Record<string, unknown>; for (const k of ['roughness', 'metalness', 'roughnessMap', 'normalMap', 'normalScale', 'envMapIntensity']) delete q[k]; m = new THREE.MeshLambertMaterial(q); }
  if (key) shared.set(key, m); return m as THREE.MeshStandardMaterial;
}
/** Recursos opcionais, definidos pelo perfil antes de montar a cena. */
export const GFX = { detail: true, normals: true, sheen: false };
const M = new THREE.Matrix4(), E = new THREE.Euler(), Q = new THREE.Quaternion(), ONE = new THREE.Vector3(1, 1, 1);
export type V3 = [number, number, number];
export class Builder {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(mat: THREE.Material, g: THREE.BufferGeometry, p: V3 = [0, 0, 0], r: V3 = [0, 0, 0], s: V3 | null = null) {
    let q = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k);
    q = q.applyMatrix4(M.compose(new THREE.Vector3(...p), Q.setFromEuler(E.set(...r)), s ? new THREE.Vector3(...s) : ONE));
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    this.parts.get(mat)!.push(q); return this;
  }
  /** Caixa com UV em metros (escala do material em `k` repetições por metro). */
  box(mat: THREE.Material, size: V3, p: V3, r: V3 = [0, 0, 0], bevel = 0, k = 1) {
    const g = bevel ? new RoundedBoxGeometry(...size, 2, Math.min(bevel, ...size.map((v) => v / 2.01))) : new THREE.BoxGeometry(...size, ...(size.map((v) => Math.min(24, Math.ceil(v / 0.6))) as V3));
    boxUV(g, k); return this.add(mat, g, p, r);
  }
  lathe(mat: THREE.Material, pts: [number, number][], p: V3, seg = 20, r: V3 = [0, 0, 0]) { return this.add(mat, new THREE.LatheGeometry(pts.map((q) => new THREE.Vector2(...q)), seg), p, r); }
  cyl(mat: THREE.Material, r0: number, r1: number, h: number, p: V3, r: V3 = [0, 0, 0], seg = 16) { return this.add(mat, new THREE.CylinderGeometry(r0, r1, h, seg), p, r); }
  build(shadow = { cast: true, receive: true }) {
    const g = new THREE.Group();
    for (const [mat, ps] of this.parts) { const geo = mergeGeometries(ps, false)!; ps.forEach((p) => p.dispose()); const m = new THREE.Mesh(geo, mat); m.castShadow = shadow.cast && !(mat as THREE.MeshBasicMaterial).isMeshBasicMaterial; m.receiveShadow = shadow.receive; m.matrixAutoUpdate = false; g.add(m); }
    this.parts.clear(); return g;
  }
}
export function boxUV(g: THREE.BufferGeometry, k = 1) {
  const p = g.attributes.position, n = g.attributes.normal, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i)), X = p.getX(i), Y = p.getY(i), Z = p.getZ(i); const [u, v] = y >= x && y >= z ? [X, Z] : x >= z ? [Z, Y] : [X, Y]; uv[i * 2] = u * k; uv[i * 2 + 1] = v * k; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); return g;
}
export const std = (o: THREE.MeshStandardMaterialParameters) => { if (!GFX.normals) { delete o.normalMap; delete o.normalScale; } return new THREE.MeshStandardMaterial(o); };
export function disposeTree(o: THREE.Object3D) {
  o.traverse((q) => { const m = q as THREE.Mesh; if (!m.isMesh && !(q as THREE.Sprite).isSprite) return; if (m.isMesh) m.geometry.dispose(); for (const t of Array.isArray(m.material) ? m.material : [m.material]) { for (const v of Object.values(t)) if (v instanceof THREE.Texture) v.dispose(); t.dispose(); } });
  o.removeFromParent();
}
