/** Personagem articulado: peças do GLB, variações, postura por cinemática inversa e camadas aditivas. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GFX } from './build.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { PALETTES, type Look, type Pose } from '@krsk/protocol';
import { TABLES, type TableSpec } from '@krsk/physics';

type V = THREE.Vector3; type Qt = THREE.Quaternion;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
interface Part { pos: Float32Array; geo: THREE.BufferGeometry }
interface Rig { names: string[]; parent: number[]; rest: V[]; restQ: Qt[]; idx: Record<string, number> }
let rig: Rig | null = null; const parts = new Map<string, Part>(); let loading: Promise<void> | null = null;

/** Carrega o GLB uma vez e devolve as posições em metros, desfazendo a quantização. */
export function loadAvatar(url: string): Promise<void> {
  return (loading ??= (async () => {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url); g.scene.updateMatrixWorld(true);
    const m0: THREE.SkinnedMesh[] = []; g.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) m0.push(o as THREE.SkinnedMesh); });
    // Repouso real: a matriz do osso vezes a inversa guardada dá a escala da quantização.
    const bones = m0[0].skeleton.bones, idx: Record<string, number> = {}; bones.forEach((b, i) => { idx[b.name.replace(/[._]/g, '')] = i; });
    rig = { names: bones.map((b) => b.name.replace(/[._]/g, '')), parent: bones.map((b) => bones.indexOf(b.parent as THREE.Bone)), rest: bones.map((b) => b.getWorldPosition(v())), restQ: bones.map((b) => b.getWorldQuaternion(new THREE.Quaternion())), idx };
    const M = new THREE.Matrix4(), p = v();
    for (const m of m0) {
      const s = m.skeleton, src = m.geometry, map = s.bones.map((b) => idx[b.name.replace(/[._]/g, '')]); M.multiplyMatrices(s.bones[0].matrixWorld, s.boneInverses[0]);
      const n = src.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), a = src.attributes;
      for (let i = 0; i < n; i++) { p.fromBufferAttribute(a.position as THREE.BufferAttribute, i).applyMatrix4(M).toArray(pos, i * 3); p.fromBufferAttribute(a.normal as THREE.BufferAttribute, i).normalize().toArray(nor, i * 3); let t = 0; for (let k = 0; k < 4; k++) { si[i * 4 + k] = map[a.skinIndex.getComponent(i, k)]; t += sw[i * 4 + k] = a.skinWeight.getComponent(i, k); } for (let k = 0; k < 4; k++) sw[i * 4 + k] /= t || 1; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); geo.setIndex(src.index);
      if (a.color) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = a.color.getComponent(i, k); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      const name = ((m.parent as THREE.Object3D)?.name && !(m.material as THREE.Material).name ? m.parent!.name : m.name).replace(/_\d$/, ''); parts.set(name, { pos, geo });
    }
  })());
}

// ---- materiais: detalhe procedural no espaço do corpo em repouso, que acompanha a deformação ----
type Kind = 'pele' | 'malha' | 'camisa' | 'couro' | 'jeans' | 'sarja' | 'cabelo' | 'liso' | 'olho';
const DETAIL: Partial<Record<Kind, string>> = {
  malha: 'float hK=sin(vB.x*2600.)*sin(vB.y*2600.)*.5+n3(vB*90.)*.8;float aK=.00022;',
  camisa: 'float hK=sin(vB.x*3400.)*.5+sin(vB.y*3400.)*.5+n3(vB*60.)*.5;float aK=.00012;',
  couro: 'float hK=n3(vB*420.)*.8+n3(vB*170.)*.9;float aK=.00016;',
  jeans: 'float hK=sin((vB.x+vB.y*1.6+vB.z)*2100.);hK+=n3(vB*vec3(700.,60.,700.))*.8;float aK=.00022;',
  sarja: 'float hK=sin((vB.x-vB.y+vB.z)*2600.)+n3(vB*70.)*.4;float aK=.00012;',
  cabelo: 'float hK=n3(vB*vec3(900.,45.,700.))*1.6+n3(vB*vec3(300.,20.,260.));float aK=.0011;',
  pele: 'float hK=n3(vB*1300.)*.6+n3(vB*500.)*.7;float aK=.00011;',
};
function material(kind: Kind, color: string, rough: number, vc = false, gaze?: THREE.Vector3) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, vertexColors: vc, envMapIntensity: kind === 'pele' ? 0.8 : 0.9 });
  const det = GFX.detail; m.customProgramCacheKey = () => 'av' + kind + det;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;');
    const N3 = 'varying vec3 vB;float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z)*2.-1.;}\n';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + N3);
    if (DETAIL[kind] && det) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `
      {${DETAIL[kind]} float px=length(fwidth(vB)); float fd=smoothstep(.0014,.00025,px); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1)*faceDirection;vec3 gr=sign(dt)*(dFdx(hK)*r1+dFdy(hK)*r2);normal=normalize(abs(dt)*normal-aK*fd*gr);
      diffuseColor.rgb*=1.+hK*${kind === 'cabelo' ? '.22' : kind === 'jeans' ? '.10' : kind === 'couro' ? '.06' : '.03'}*fd; ${kind === 'jeans' ? 'diffuseColor.rgb*=1.+.35*n3(vB*vec3(9.,4.,9.))*smoothstep(-.02,.09,vB.z);' : ''}}`);
    if (kind === 'pele') s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*vec3(.16,.035,.015)*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);\n#include <opaque_fragment>');
    if (kind === 'olho') {
      s.uniforms.uGz = { value: gaze };
      s.fragmentShader = s.fragmentShader.replace('varying vec3 vB;', 'varying vec3 vB;uniform vec3 uGz;').replace('#include <color_fragment>', `
        vec3 eC=vec3(vB.x>0.?.0315:-.0315,1.6365,.0655),eD=normalize(vB-eC);float eA=acos(clamp(dot(eD,normalize(uGz)),-1.,1.));
        vec3 iris=diffuseColor.rgb*(.7+.6*n3(vec3(atan(eD.y-uGz.y,eD.x-uGz.x)*7.,eA*9.,1.)));vec3 wh=vec3(.86,.82,.78)*(1.-.25*smoothstep(.5,1.2,eA));
        diffuseColor.rgb=mix(wh,iris*1.5,smoothstep(.45,.41,eA));diffuseColor.rgb*=1.-.75*smoothstep(.05,.0,abs(eA-.43));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.01),smoothstep(.20,.17,eA));diffuseColor.rgb*=smoothstep(.0075,.003,eD.y*.0128);`);
    }
  };
  return m;
}

// ---- repouso do esqueleto usado na cinemática ----
const S2 = Math.SQRT1_2, UP = v(0, 1, 0), FW = v(0, 0, 1);
const A = { L: v(S2, -S2, 0), R: v(-S2, -S2, 0) }, BN = { L: v(S2, S2, 0), R: v(-S2, S2, 0) };
const _m = new THREE.Matrix4(), _x = v(), _y = v(), _z = v();
/** Rotação cujo eixo principal é `d` e o secundário fica o mais perto possível de `s`. */
const basis = (d: V, s: V, out = new THREE.Quaternion()) => { _x.copy(d).normalize(); _z.crossVectors(_x, s).normalize(); _y.crossVectors(_z, _x); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); };
const delta = (d0: V, s0: V, d1: V, s1: V) => basis(d1, s1).multiply(basis(d0, s0).invert());
const RY = (a: number) => new THREE.Quaternion().setFromAxisAngle(UP, a), RX = (a: number) => new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), a);
const clamp = THREE.MathUtils.clamp;

export interface AimLine { cue: V; dir: number; elev: number; pull: number; ox: number; oy: number; rest: boolean }
export interface AvatarInput { pos: V; yaw: number; pitch: number; crouch: number; speed: number; state: Pose['s']; aim: AimLine | null; gesture: Pose['g'] | undefined; hasCue: boolean; lookAt?: V | null }

/** Onde o corpo fica para uma linha de mira. Compartilhado pela câmera em primeira pessoa e pelo avatar. */
export function stance(spec: TableSpec, a: { x: number; z: number; dir: number }, lefty: boolean) {
  const dx = Math.cos(a.dir), dz = Math.sin(a.dir), ox = spec.length / 2 + spec.railWidth + 0.13, oz = spec.width / 2 + spec.railWidth + 0.13;
  let s = 0.98; while (s < 4 && Math.abs(a.x - dx * s) < ox && Math.abs(a.z - dz * s) < oz) s += 0.02; // quadril fora da mesa
  const rest = s > 1.42, hips = v(a.x - dx * s, 0, a.z - dz * s), k = lefty ? -1 : 1;
  return { s, rest, hips, side: k, d: v(dx, 0, dz), r: v(-dz, 0, dx) };
}

export class Avatar {
  group = new THREE.Group(); look: Look; meshes: THREE.SkinnedMesh[] = []; private bones: THREE.Bone[] = []; private skel!: THREE.Skeleton; private dq: Qt[] = []; private tq: Qt[] = []; private hipsOff = v(); private P: V[] = [];
  private phase = Math.random() * 6; private t = Math.random() * 20; gaze = v(0, 0, 1); lefty = false; headParts: THREE.Mesh[] = []; self = false; private lodNow = -1; private far: THREE.SkinnedMesh | null = null; private farMat: THREE.Material | null = null; private shMat: THREE.Material | null = null; cueTip = v(); cueDir = v(0, 0, 1); cueOn = false; private gt = 0; private lastG: string | undefined; private fresh = true; chalkPos: V | null = null; headPos = v(0, 1.62, 0);
  constructor(look: Look) { this.look = look; this.rebuild(look); }

  /** Monta as peças escolhidas sobre um esqueleto compartilhado. */
  rebuild(look: Look) {
    this.look = look; this.skel?.dispose(); for (const m of this.meshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.dropFar(); this.group.clear(); this.meshes = []; this.headParts = []; this.lodNow = -1; this.faded = 1; this.fresh = true;
    if (!rig) return;
    const R = rig; this.bones = R.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }); R.parent.forEach((p, i) => { if (p >= 0) this.bones[p].add(this.bones[i]); else this.group.add(this.bones[i]); });
    this.skel = new THREE.Skeleton(this.bones, R.rest.map((p, i) => new THREE.Matrix4().compose(p, R.restQ[i], v(1, 1, 1)).invert()));
    this.dq = R.rest.map(() => new THREE.Quaternion()); this.tq = R.rest.map(() => new THREE.Quaternion()); this.P = R.rest.map((p) => p.clone());
    const c = (k: keyof typeof PALETTES) => PALETTES[k][look[k]], jacket = look.top === 2;
    const lows: THREE.BufferGeometry[] = [];
    const add = (n: string, kind: Kind, color: string, rough: number, head = false, both = true) => {
      for (const suf of both || n.startsWith('eye') ? ['', '_lo'] : ['']) {
        const p = parts.get(n + suf) ?? (n.startsWith('eye') ? parts.get(n) : undefined); if (!p) continue;
        const g = p.geo.clone(); this.shape(g, p.pos, n);
        if (suf) { const k = new THREE.Color(n.startsWith('eye') ? '#d8d2c8' : color), v0 = g.attributes.color, a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length / 3; i++) { a[i * 3] = k.r * (v0 ? v0.getX(i) : 1); a[i * 3 + 1] = k.g * (v0 ? v0.getY(i) : 1); a[i * 3 + 2] = k.b * (v0 ? v0.getZ(i) : 1); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); lows.push(g); continue; } const m = new THREE.SkinnedMesh(g, material(kind, color, rough, !!g.attributes.color, this.gaze));
        m.bind(this.skel, new THREE.Matrix4()); m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.meshes.push(m); if (head) this.headParts.push(m);
      }
    };
    add('head', 'pele', c('skin'), 0.56, true); add('eyeL', 'olho', c('eye'), 0.12, true, false); add('eyeR', 'olho', c('eye'), 0.12, true, false); add('hand', 'pele', c('skin'), 0.55);
    add(`brow${look.brow}`, 'cabelo', c('hairC'), 0.7, true); if (look.beard) add(`beard${look.beard}`, 'cabelo', c('hairC'), 0.75, true);
    if (look.hair) { const cap = look.hair === 6; add(`hair${look.hair}`, cap ? 'sarja' : 'cabelo', cap ? c('jacketC') : c('hairC'), cap ? 0.85 : 0.5, true); if (look.hair === 4) add('hair4b', 'cabelo', c('hairC'), 0.5, true); if (cap) add('hair6b', 'cabelo', c('hairC'), 0.55, true); }
    if (look.glasses) add(`glasses${look.glasses}`, 'liso', '#15120f', 0.3, true, false);
    if (look.top === 0) { add('top0', 'malha', c('topC'), 0.92); add('arms', 'pele', c('skin'), 0.56); } else { add('top1', 'camisa', c('topC'), 0.8); add('buttons1', 'liso', '#e9e2d2', 0.3, false, false); add('belt', 'couro', '#24160d', 0.5, false, false); add('buckle', 'liso', '#c5a862', 0.3, false, false); if (jacket) add('top2', 'couro', c('jacketC'), 0.52); }
    add(`pants${look.pants}`, look.pants ? 'sarja' : 'jeans', c('pantsC'), 0.88); add(`shoes${look.shoes}`, 'couro', c('shoesC'), 0.5); add(`sole${look.shoes}`, 'liso', look.shoes ? '#1a1410' : '#e5e0d4', 0.7); add(`laces${look.shoes}`, 'liso', look.shoes ? '#1c1511' : '#eee9dd', 0.8, false, false);
    if (look.watch) { add('watch', 'couro', '#1f1610', 0.5, false, false); add('watchface', 'liso', '#d8c48a', 0.25, false, false); } if (look.glove) add('glove', 'malha', look.glove === 2 ? '#c8962e' : '#15161a', 0.7);
    // Corpo leve fundido em uma peça: é o que se vê de longe e o que projeta a sombra sempre.
    const fg = mergeGeometries(lows, false)!; lows.forEach((g) => g.dispose()); this.farMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.85 }); this.shMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.far = new THREE.SkinnedMesh(fg, this.shMat); this.far.bind(this.skel, new THREE.Matrix4()); this.far.castShadow = this.far.receiveShadow = true; this.far.frustumCulled = false; this.group.add(this.far);
    this.group.scale.setScalar(look.height); this.setLod(0); this.setSelf(this.self);
  }
  /** Proporções: corpo cresce ao longo da normal, rosto é deformado por funções suaves. Camadas usam o mesmo deslocamento. */
  private shape(g: THREE.BufferGeometry, src: Float32Array, name: string) {
    const L = this.look, p = g.attributes.position.array as Float32Array, n = g.attributes.normal.array as Float32Array, f = L.sex === 1, b = L.build - 0.4, bump = (d: number, w: number) => Math.exp(-(d * d) / (w * w)); p.set(src);
    const head = /^(head|hair|beard|brow|glasses|eye)/.test(name), J = [[0, 0, 0], [0.004, -0.006, 0.001], [-0.005, 0.005, -0.001], [0.001, 0.003, 0.003]][L.head];
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2], ax = Math.abs(x), sx = Math.sign(x);
      if (head && y > 1.47) {
        const jaw = bump(y - 1.555, 0.045) * clamp((z + 0.03) / 0.08, 0, 1), ck = bump(y - 1.6, 0.03) * bump(ax - 0.045, 0.03); let nx = x + sx * (J[0] * jaw * Math.min(1, ax / 0.03) + b * 0.010 * ck + b * 0.006 * jaw), ny = y + J[1] * bump(y - 1.53, 0.04) * clamp((z - 0.0) / 0.05, 0, 1), nz = z;
        const nose = bump(x, 0.016) * bump(y - 1.602, 0.022) * clamp((z - 0.075) / 0.02, 0, 1); nz += nose * J[2] * 1.4; if (L.head === 3) nx += sx * nose * 0.0025;
        if (f) { nx -= sx * 0.0045 * jaw; nz -= nose * 0.003 + 0.003 * bump(y - 1.657, 0.012) * clamp((z - 0.05) / 0.03, 0, 1); nz += 0.0016 * bump(y - 1.564, 0.012) * bump(x, 0.024) * clamp((z - 0.07) / 0.02, 0, 1); ny += 0.0015 * jaw; }
        p[i] = nx; p[i + 1] = ny; p[i + 2] = nz; continue;
      }
      if (/^(hand|glove|watch|shoes|sole|laces)/.test(name)) continue;
      const tr = clamp((0.2 - ax) / 0.05, 0, 1) * (y > 0.8 ? 1 : 0), belly = tr * bump(y - 1.05, 0.16) * (z > 0 ? 1.5 : 0.6), grow = (name.startsWith('top2') ? 0.005 : 0) + b * (0.010 + 0.024 * belly) * (y < 0.16 ? 0.2 : 1); p[i] = x + n[i] * grow; p[i + 1] = y + n[i + 1] * grow * 0.3; p[i + 2] = z + n[i + 2] * grow;
      if (f) { p[i] -= sx * tr * (0.016 * bump(y - 1.1, 0.09) - 0.010 * bump(y - 0.92, 0.09)); p[i] -= sx * 0.010 * clamp((ax - 0.12) / 0.06, 0, 1) * bump(y - 1.41, 0.07); p[i + 2] += 0.030 * bump(ax - 0.07, 0.05) * bump(y - 1.285, 0.05) * clamp((z - 0.02) / 0.05, 0, 1); }
    }
    g.attributes.position.needsUpdate = true;
  }
  private dropFar() { this.far?.geometry.dispose(); this.farMat?.dispose(); this.shMat?.dispose(); this.far = null; }
  /** 0: peças detalhadas; 1: corpo fundido; 2: fora da tela, só sombra. */
  setLod(n: number) { if (n === this.lodNow || !this.far) return; this.lodNow = n; for (const m of this.meshes) m.visible = n === 0; this.far.material = n === 1 ? this.farMat! : this.shMat!; }
  /** Em primeira pessoa a cabeça não é desenhada, mas segue projetando sombra e aparecendo no espelho. */
  setSelf(on: boolean) { this.self = on; for (const m of this.headParts) { const t = m.material as THREE.Material; t.colorWrite = t.depthWrite = !on; } }
  private faded = 1;
  fade(o: number) { if (o === this.faded || !this.farMat) return; this.faded = o; for (const t of [...this.meshes.map((m) => m.material as THREE.MeshStandardMaterial), this.farMat]) { const tr = o < 0.99; if (t.transparent !== tr) { t.transparent = tr; t.needsUpdate = true; } t.opacity = o; } }
  dispose() { this.dropFar(); for (const m of this.meshes) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); } this.skel?.dispose(); this.group.removeFromParent(); }

  private i(n: string) { return rig!.idx[n]; }
  private set(n: string, q: Qt) { this.tq[this.i(n)].copy(q); }
  /** Posição do osso a partir das rotações alvo já definidas dos ancestrais. */
  private at(n: string, D = this.tq): V { const R = rig!, k = this.i(n), p = R.parent[k]; if (p < 0) return this.P[k]; return this.P[k].copy(R.rest[k]).sub(R.rest[p]).applyQuaternion(D[p]).add(this.at(R.names[p], D)); }
  private limb(a: string, b: string, c: string, rd: V, rh: V, T: V, pole: V, max = 0.995) {
    const R = rig!, S = this.at(a).clone(), la = R.rest[this.i(a)].distanceTo(R.rest[this.i(b)]), lb = R.rest[this.i(b)].distanceTo(R.rest[this.i(c)]), to = T.clone().sub(S), d = clamp(to.length(), Math.abs(la - lb) + 0.02, (la + lb) * max); to.normalize();
    const ca = (la * la + d * d - lb * lb) / (2 * la * d), h = Math.sqrt(Math.max(0, 1 - ca * ca)) * la, pp = pole.clone().addScaledVector(to, -pole.dot(to)).normalize(), E = S.clone().addScaledVector(to, ca * la).addScaledVector(pp, h), W = S.clone().addScaledVector(to, d), u = E.clone().sub(S).normalize(), f = W.clone().sub(E).normalize(), hg = u.clone().cross(f); if (hg.lengthSq() < 1e-5) hg.copy(pp).cross(u).negate(); hg.normalize();
    this.set(a, delta(rd, rh, u, hg)); const f0 = R.rest[this.i(c)].clone().sub(R.rest[this.i(b)]).normalize(); this.set(b, delta(f0, rh, f, hg)); return { E, W, f, hg };
  }
  private arm(s: 'L' | 'R', T: V, handQ: Qt, pole: V) {
    const a0 = A[s], hinge = a0.clone().cross(FW).normalize(), r = this.limb('uarm' + s, 'farm' + s, 'hand' + s, a0, hinge, T, pole);
    // Metade da torção do punho vai para o antebraço.
    const fq = this.tq[this.i('farm' + s)], b1 = BN[s].clone().applyQuaternion(fq), b2 = BN[s].clone().applyQuaternion(handQ), p1 = b1.addScaledVector(r.f, -b1.dot(r.f)).normalize(), p2 = b2.addScaledVector(r.f, -b2.dot(r.f)).normalize(), ang = Math.atan2(p1.clone().cross(p2).dot(r.f), clamp(p1.dot(p2), -1, 1));
    fq.premultiply(new THREE.Quaternion().setFromAxisAngle(r.f, clamp(ang * 0.6, -1.5, 1.5))); this.set('hand' + s, handQ);
  }
  private leg(s: 'L' | 'R', T: V, toeYaw: number, pitch = 0) { const r0 = rig!, rd = r0.rest[this.i('shin' + s)].clone().sub(r0.rest[this.i('thigh' + s)]).normalize(), hinge = rd.clone().cross(v(0, 0, -1)).normalize(), fw = v(Math.sin(toeYaw), 0, Math.cos(toeYaw)); this.limb('thigh' + s, 'shin' + s, 'foot' + s, rd, hinge, T, fw, 0.999); const q = RY(toeYaw).multiply(RX(pitch)); this.set('foot' + s, q); this.set('toe' + s, pitch > 0 ? RY(toeYaw).multiply(RX(pitch * 0.35)) : q); }
  /** Dedos: flexão por falange e abertura lateral, relativas à mão. */
  private fingers(s: 'L' | 'R', H: Qt, curl: number[][], spread: number[]) {
    const ax = A[s].clone().cross(BN[s]).normalize().negate(), k = s === 'L' ? 1 : -1; // flexiona na direção da palma
    for (let f = 0; f < 5; f++) { let q = H.clone().multiply(new THREE.Quaternion().setFromAxisAngle(BN[s], spread[f] * k)); const th = f === 0; for (let j = 0; j < 3; j++) { const axis = th ? A[s].clone().multiplyScalar(0.55 * k).addScaledVector(ax, 0.8).normalize() : ax; q = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, curl[f][j])); this.set(`f${f}${'abc'[j]}${s}`, q); } }
  }

  update(dt: number, I: AvatarInput, spec: TableSpec) {
    if (!rig) return;
    this.t += dt; const L = this.look, h = L.height, inv = RY(-I.yaw), toL = (p: V) => p.clone().sub(this.group.position).applyQuaternion(inv).divideScalar(h), dL = (p: V) => p.clone().applyQuaternion(inv);
    this.group.position.copy(I.pos); this.group.quaternion.copy(RY(I.yaw)); const breathe = Math.sin(this.t * 1.5) * 0.012, sway = Math.sin(this.t * 0.6) * 0.008; const I0 = new THREE.Quaternion(); for (const q of this.tq) q.copy(I0);
    if (I.gesture !== this.lastG) { this.lastG = I.gesture; this.gt = 0; } this.gt += dt;
    const g = I.gesture, main: 'L' | 'R' = this.lefty ? 'L' : 'R', off: 'L' | 'R' = this.lefty ? 'R' : 'L', ms = this.lefty ? 1 : -1; // lado da mão que empunha em x local
    const relaxed = [[0.15, 0.2, 0.2], [0.35, 0.4, 0.3], [0.42, 0.45, 0.3], [0.5, 0.5, 0.35], [0.55, 0.5, 0.35]], fist = [[0.35, 0.5, 0.5], [1.2, 1.45, 0.9], [1.25, 1.5, 0.9], [1.3, 1.5, 0.9], [1.3, 1.45, 0.9]], zero = [0, 0, 0, 0, 0];
    let k = 16, hip = v(0, 0.95, 0); this.cueOn = false; this.chalkPos = null;
    const spine = (p: number, y: number, r = 0) => { const f = (a: number, b: number) => RY(y * b).multiply(RX(p * a)).multiply(new THREE.Quaternion().setFromAxisAngle(FW, r * b)); this.set('hips', f(0.25, 0.35)); this.set('spine', f(0.55, 0.6)); this.set('chest', f(1, 1)); for (const s of ['L', 'R']) this.set('clav' + s, f(1, 1)); };
    const headTo = (pitch: number, yaw: number) => { const q = RY(yaw).multiply(RX(pitch)); this.set('head', q); this.set('neck', this.tq[this.i('chest')].clone().slerp(q, 0.5)); };
    const hang = (s: 'L' | 'R', swing: number) => { const sx = s === 'L' ? 1 : -1, S = this.at('uarm' + s).clone(), T = S.clone().add(v(sx * 0.075, -0.50 + Math.abs(swing) * 0.05, 0.05 + swing * 0.26)); const H = delta(A[s], BN[s], v(sx * 0.05, -0.96, 0.18 + swing * 0.5).normalize(), v(sx, 0.05, 0.15)); this.arm(s, T, H, v(sx * 0.35, 0, -1)); this.fingers(s, H, relaxed, zero); };
    const grip = (s: 'L' | 'R', T: V, dir: V, palm: V) => { const H = delta(A[s], BN[s], dir, palm); this.arm(s, T, H, v(s === 'L' ? 0.6 : -0.6, -0.2, -1)); this.fingers(s, H, fist, zero); return H; };

    if (I.aim) {
      // ---------- mira e golpe ----------
      k = 22; const a = I.aim, st = stance(spec, { x: a.cue.x, z: a.cue.z, dir: a.dir }, this.lefty), R = spec.ballRadius, up = Math.sin(a.elev), fl = Math.cos(a.elev), D = v(st.d.x * fl, -up, st.d.z * fl), rt = st.r, top = spec.height;
      const tip = a.cue.clone().addScaledVector(D, -(R + 0.004 + Math.max(-0.2, a.pull))).addScaledVector(rt, a.ox * R).addScaledVector(UP, a.oy * R * fl); this.cueOn = true; this.cueTip.copy(tip); this.cueDir.copy(D);
      const along = (s: number) => a.cue.clone().addScaledVector(D, -s).addScaledVector(rt, a.ox * R).addScaledVector(UP, a.oy * R * fl), rest = a.rest || st.rest;
      const sd = st.side, bridgeS = rest ? 0.62 : clamp(st.s - 0.70, 0.19, 0.30), Br = along(bridgeS), inX = Math.abs(Br.x) < spec.length / 2 - 0.01 && Math.abs(Br.z) < spec.width / 2 - 0.01, base = inX ? top : top + spec.railTop;
      const eyeS = st.s - (rest ? 0.20 : 0.31), head = along(eyeS).addScaledVector(UP, rest ? 0.50 : 0.215), hf = toL(head), lat = dL(rt), fw = dL(st.d), gripP = along(CUE_GRIP + Math.max(-0.2, a.pull) + (rest ? 0.12 : 0.08)); // punho acompanha o recuo
      const hy = rest ? 0.93 : 0.90, hipL = toL(v(st.hips.x, 0, st.hips.z).addScaledVector(rt, -0.085 * sd)); hip = v(hipL.x, hy, hipL.z);
      const chestT = hf.clone().addScaledVector(fw, -0.115).addScaledVector(UP, -0.10).addScaledVector(lat, -0.02 * sd), sp = chestT.clone().sub(hip), pit = Math.atan2(Math.hypot(sp.x, sp.z), sp.y), yw = Math.atan2(fw.x, fw.z), tw = -0.42 * sd;
      // tronco inclinado na direção da mira, ombro de trás aberto
      const lean = delta(UP, FW, sp.normalize(), v(Math.sin(yw + tw), 0, Math.cos(yw + tw)).addScaledVector(UP, -0.6)); const hq = RY(yw + tw * 1.25).multiply(RX(pit * 0.52)); this.set('hips', hq); this.set('spine', hq.clone().slerp(lean, 0.6)); this.set('chest', lean); for (const s of ['L', 'R'] as const) this.set('clav' + s, lean);
      // corrige o quadril para a cabeça cair no lugar certo
      this.P[this.i('hips')].copy(hip); const err = chestT.sub(this.at('neck')); hip.add(v(clamp(err.x, -0.3, 0.3), clamp(err.y, -0.22, 0.1), clamp(err.z, -0.3, 0.3)));
      this.P[this.i('hips')].copy(hip); headTo(a.elev * 0.3 + 0.10, yw); this.gaze.set(0, 0.10, 1);
      // mão de apoio: palma no pano (ou na madeira), taco no V do polegar com o indicador
      const wb = Br.clone().addScaledVector(st.d, -0.082).addScaledVector(rt, -0.040 * sd); wb.y = base + 0.034; const bd = dL(st.d).addScaledVector(lat, 0.24 * sd).addScaledVector(UP, -0.10).normalize();
      if (rest) { const hb = along(1.0).addScaledVector(rt, -0.11 * sd); hb.y = top + spec.railTop + 0.055; const H = delta(A[off], BN[off], dL(st.d).addScaledVector(UP, -0.12).normalize(), UP.clone()); this.arm(off, toL(hb), H, lat.clone().multiplyScalar(-sd).addScaledVector(UP, -0.3)); this.fingers(off, H, fist, zero); }
      else { const H = delta(A[off], BN[off], bd, UP.clone().addScaledVector(lat, 0.10 * sd)); this.arm(off, toL(wb), H, lat.clone().multiplyScalar(-0.9 * sd).addScaledVector(UP, -0.5)); this.fingers(off, H, [[-0.30, -0.25, -0.1], [0.34, 0.42, 0.25], [0.18, 0.42, 0.3], [0.14, 0.44, 0.3], [0.14, 0.42, 0.3]], [0.30, 0.10, -0.06, -0.22, -0.40].map((q) => q * -1)); }
      // mão de trás: cotovelo alto, punho seguindo a empunhadura
      const gw = toL(gripP).addScaledVector(UP, 0.075).addScaledVector(lat, 0.012 * sd), H = delta(A[main], BN[main], v(0, -1, 0).addScaledVector(fw, 0.10), lat.clone().multiplyScalar(sd)); this.arm(main, gw, H, UP.clone().multiplyScalar(1.6).addScaledVector(fw, -0.9).addScaledVector(lat, 0.5 * sd)); this.fingers(main, H, [[0.4, 0.4, 0.4], [1.0, 1.2, 0.8], [0.95, 1.2, 0.8], [0.8, 1.0, 0.7], [0.6, 0.9, 0.6]], zero);
      const fy = -I.pos.y / h, ank = 0.085, f1 = toL(st.hips.clone().addScaledVector(rt, 0.02 * sd).addScaledVector(st.d, -0.16)), f2 = toL(st.hips.clone().addScaledVector(rt, -0.30 * sd).addScaledVector(st.d, 0.10)); f1.y = f2.y = fy + ank + (I.pos.y ? I.pos.y / h : 0); this.leg(main, f1, yw - 0.75 * sd); this.leg(off, f2, yw - 0.25 * sd);
    } else if (I.state === 'sentado') {
      hip = v(0, 0.50 / h + 0.10, -0.02); this.P[this.i('hips')].copy(hip); spine(0.06 + breathe, 0); headTo(I.pitch * 0.8, 0);
      for (const s of ['L', 'R'] as const) { const sx = s === 'L' ? 1 : -1; this.leg(s, v(sx * 0.13, 0.085, 0.42), sx * 0.12); const H = delta(A[s], BN[s], v(-sx * 0.25, -0.25, 1).normalize(), v(sx * 0.15, 1, 0.1)); this.arm(s, v(sx * 0.16, hip.y + 0.125, 0.24), H, v(sx, -0.2, -0.6)); this.fingers(s, H, relaxed, zero); }
    } else {
      // ---------- em pé, andando, agachado ----------
      const mv = clamp(I.speed / 1.4, 0, 1.5), cr = I.crouch; this.phase += dt * (2.2 + I.speed * 3.6) * (mv > 0.05 ? 1 : 0); const ph = this.phase, stride = 0.30 * Math.min(1.25, mv);
      hip = v(sway * (1 - Math.min(1, mv)) * 2 + Math.sin(ph) * 0.012 * mv, 0.945 - cr * 0.42 - 0.022 * mv + Math.cos(ph * 2) * 0.012 * mv, -cr * 0.10); this.P[this.i('hips')].copy(hip); spine(0.03 + breathe + cr * 0.55 + mv * 0.04, Math.sin(ph) * 0.10 * mv, sway); headTo(I.pitch, 0);
      for (const [s, o] of [['L', 0], ['R', Math.PI]] as const) { const sx = s === 'L' ? 1 : -1, c = Math.cos(ph + o), lift = Math.max(0, -Math.sin(ph + o)); this.leg(s, v(sx * (0.085 + 0.03 * cr), 0.085 + lift * 0.095 * Math.min(1, mv), 0.0 + c * stride + (mv < 0.05 ? sx * 0.035 + cr * sx * 0.12 : 0) - cr * 0.05), sx * 0.14, mv > 0.05 ? lift * 0.55 - Math.max(0, c) * 0.18 * mv : 0); }
      const sw = Math.sin(ph) * 0.55 * Math.min(1, mv); hang('L', -sw); hang('R', sw);
      const chalk = g === 'giz' && I.hasCue;
      if (I.hasCue) {
        // taco de pé, apoiado no chão, ou inclinado ao andar
        const tilt = Math.min(1, mv), px = ms * (0.30 - 0.04 * tilt), hz = 0.17 + 0.05 * tilt, cy = chalk ? 0.98 : 1.02 + 0.02 * tilt - cr * 0.3, D = v(-ms * (chalk ? 0.28 : 0.06), 1, chalk ? 0.42 : -0.10 + 0.55 * tilt).normalize(), G = v(px, cy, hz); grip(main, G.clone().add(v(ms * 0.075, -0.01, -0.02)), v(-ms * 0.8, 0.1, 0.6).normalize(), v(ms * 0.75, 0, 0.7).normalize()); this.fingers(main, this.tq[this.i('hand' + main)], fist, zero);
        const butt = chalk ? 1.06 : cy / Math.max(0.5, D.y) + 0.0, tip = G.clone().addScaledVector(D, CUE - butt - 0.02 + (tilt > 0.1 ? -0.10 : 0)); this.cueOn = true; this.cueTip.copy(tip).multiplyScalar(h).applyQuaternion(this.group.quaternion).add(this.group.position); this.cueDir.copy(D).applyQuaternion(this.group.quaternion);
        if (chalk) { const w = Math.sin(this.gt * 13) * 0.35, T = tip.clone().add(v(0, 0.02, 0)), H = delta(A[off], BN[off], v(ms * 0.75, 0.15 + w * 0.2, 0.55 + w * 0.4).normalize(), v(-ms * 0.3, 1, 0.1)); const T2 = T.clone().add(v(-ms * 0.10, 0.01, -0.085)); T2.y = Math.min(T2.y, 1.62); this.arm(off, T2, H, v(-ms, -0.6, -0.3)); this.fingers(off, H, [[0.4, 0.5, 0.4], [0.7, 0.7, 0.4], [0.75, 0.75, 0.4], [1, 1, 0.6], [1.1, 1.1, 0.6]], zero); this.chalkPos = T.clone().multiplyScalar(h).applyQuaternion(this.group.quaternion).add(this.group.position); headTo(0.22, ms * -0.18); }
      }
      const ox = -ms;
      if (g === 'aceno') { const w = Math.sin(this.gt * 9) * 0.35, H = delta(A[off], BN[off], v(ox * 0.25 + w * 0.6, 1, 0.1).normalize(), v(0, 0, -1)); this.arm(off, v(ox * (0.34 + w * 0.10), 1.62, 0.20), H, v(ox, -0.8, -0.3)); this.fingers(off, H, [[0, 0, 0], [0.05, 0.1, 0.05], [0.05, 0.1, 0.05], [0.05, 0.1, 0.05], [0.05, 0.1, 0.05]], [0.2, 0.1, 0, -0.1, -0.2]); }
      if (g === 'joinha') { const H = delta(A[off], BN[off], v(-ox * 0.35, 0.1, 1).normalize(), v(ox, 0.15, 0.2)); this.arm(off, v(ox * 0.20, 1.24, 0.38), H, v(ox * 0.6, -1, -0.4)); this.fingers(off, H, [[-0.5, -0.2, -0.1], ...fist.slice(1)], [-0.4, 0, 0, 0, 0]); }
      if (g === 'cabeca') headTo(I.pitch + 0.08, Math.sin(this.gt * 9) * 0.32);
      if (g === 'palmas') { const c = Math.abs(Math.sin(this.gt * 9)) * 0.09; for (const s of ['L', 'R'] as const) { const sx = s === 'L' ? 1 : -1, H = delta(A[s], BN[s], v(-sx * 0.15, 0.55, 0.9).normalize(), v(sx, 0, 0.05)); this.arm(s, v(sx * (0.045 + c), 1.20, 0.30), H, v(sx, -0.9, -0.2)); this.fingers(s, H, relaxed.map((q) => q.map((r) => r * 0.3)), zero); } this.cueOn = false; }
      const gz = I.lookAt ? toL(I.lookAt).sub(v(0, 1.62, 0)).normalize().applyQuaternion(this.tq[this.i('head')].clone().invert()) : v(Math.sin(this.t * 0.37) * 0.08, 0, 1); if (gz.z > 0.5) this.gaze.lerp(gz.set(clamp(gz.x, -0.4, 0.4), clamp(gz.y, -0.3, 0.3), 1), 1 - Math.exp(-8 * dt));
    }
    // suaviza e grava nos ossos
    const R = rig, f = this.fresh ? 1 : 1 - Math.exp(-k * dt); this.hipsOff.lerp(hip, f); this.fresh = false;
    for (let i = 0; i < R.names.length; i++) this.dq[i].slerp(this.tq[i], f);
    const wq: Qt[] = R.restQ.map((q, i) => this.dq[i].clone().multiply(q));
    for (let i = 0; i < R.names.length; i++) { const p = R.parent[i], b = this.bones[i]; if (p < 0) { b.position.copy(this.hipsOff); b.quaternion.copy(wq[i]); } else { const iq = wq[p].clone().invert(); b.position.copy(R.rest[i]).sub(R.rest[p]); if (/^(farm|hand)/.test(R.names[i])) b.position.multiplyScalar(L.arms); b.position.applyQuaternion(R.restQ[p].clone().invert()); b.quaternion.copy(iq.multiply(wq[i])); } }
    this.group.updateMatrixWorld(true); this.bones[this.i('head')].getWorldPosition(this.headPos);
  }
  boneWorld(n: string) { return this.bones[this.i(n)].getWorldPosition(v()); }
}
const CUE = 1.47, CUE_GRIP = 1.0;
export const avatarReady = () => !!rig;
export const specOf = (id: 'pool9' | 'snooker12') => TABLES[id];
