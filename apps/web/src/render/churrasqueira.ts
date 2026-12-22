/** Churrasqueira de alvenaria que funciona: acende, assa, precisa virar e queima se esquecer. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';
import { Builder, matte as std, type V3 } from './build.ts';
import { glowTex } from './salao.ts';

/** O que cada gesto na churrasqueira faz. O número viaja na pose, e cada tela repete a mesma ação. */
export const OPS = { acender: 0, por: 1, virar: 2, pegar: 3, limpar: 4 } as const;
export const SKEWERS = 4;
/** Segundos sobre a brasa: a carne pede para ser virada, fica pronta e, esquecida, vira carvão. */
export const COOK = { turn: 18, ready: 40, burnt: 110 };
export const nextOp = (s: { lit: boolean; meat: boolean[]; t: number; turned: boolean }): { op: number; t: string } | null => {
  if (!s.lit) return { op: OPS.acender, t: 'Acender a churrasqueira' }; if (!s.meat.some(Boolean)) return { op: OPS.por, t: 'Pôr espetinhos na brasa' };
  if (s.t >= COOK.burnt) return { op: OPS.limpar, t: 'Jogar fora os espetinhos queimados' }; if (!s.turned) return s.t >= COOK.turn ? { op: OPS.virar, t: 'Virar os espetinhos' } : null;
  return s.t >= COOK.ready ? { op: OPS.pegar, t: 'Pegar um espetinho' } : null;
};
const RAW = new THREE.Color('#a8443c'), DONE = new THREE.Color('#6b3517'), COAL = new THREE.Color('#14100d');
export class Grill {
  group = new THREE.Group(); lit = false; meat = Array<boolean>(SKEWERS).fill(false); t = 0; turned = false; heat = 0;
  pos: THREE.Vector3; stand: THREE.Vector3; yaw: number; private rods: THREE.Group[] = []; private mat: THREE.MeshStandardMaterial; private ember = new THREE.MeshBasicMaterial({ color: '#15110f' }); private flames: THREE.Sprite[] = []; private smoke: THREE.Sprite[] = []; private clock = 0; private born = 0;
  /** `yaw` é para onde a boca da churrasqueira aponta. */
  constructor(x: number, z: number, yaw: number, brick: THREE.Material, conc: THREE.Material, black: THREE.Material, steel: THREE.Material) {
    const g = this.group, b = new Builder(), r = rng(5); g.position.set(x, 0, z); g.rotation.y = yaw; this.yaw = yaw; this.mat = new THREE.MeshStandardMaterial({ color: RAW, roughness: 0.55 });
    for (const s of [-1, 1]) b.box(brick, [0.12, 0.74, 0.6], [s * 0.31, 0.37, 0]); b.box(brick, [0.7, 0.74, 0.08], [0, 0.37, -0.28]); b.box(conc, [0.82, 0.06, 0.72], [0, 0.77, 0], [0, 0, 0], 0.01); for (const s of [-1, 1]) b.box(brick, [0.1, 0.75, 0.62], [s * 0.33, 1.17, 0]); b.box(brick, [0.6, 0.75, 0.08], [0, 1.17, -0.27]); b.box(brick, [0.76, 0.16, 0.62], [0, 0.88, 0]); b.box(conc, [0.8, 0.05, 0.05], [0, 1.56, 0.31]);
    b.add(brick, new THREE.CylinderGeometry(0.19, 0.535, 0.72, 4), [0, 1.92, 0], [0, Math.PI / 4, 0], [1, 1, 0.82]); b.box(brick, [0.28, 0.9, 0.26], [0, 2.7, 0]); b.box(conc, [0.44, 0.05, 0.42], [0, 3.17, 0], [0, 0, 0], 0.01); b.box(black, [0.56, 0.02, 0.5], [0, 0.965, 0]);
    for (const y of [1.17, 1.4]) for (let i = 0; i < 7; i++) b.cyl(steel, 0.005, 0.005, 0.56, [(i - 3) * 0.085, y, 0.02], [Math.PI / 2, 0, 0], 6);
    for (let i = 0; i < 30; i++) b.add(i % 4 ? this.ember : black, new THREE.IcosahedronGeometry(0.03 + r() * 0.02, 0), [(r() - 0.5) * 0.48, 0.985, (r() - 0.5) * 0.4], [r() * 3, r() * 3, 0]); g.add(b.build({ cast: false, receive: false }));
    const wood = std({ color: '#c9a36a', roughness: 0.9 });
    for (let k = 0; k < SKEWERS; k++) { const q = new Builder(); q.cyl(wood, 0.0028, 0.0028, 0.42, [0, 0, 0.05], [Math.PI / 2, 0, 0], 6); for (let i = 0; i < 5; i++) q.box(this.mat, [0.036 + r() * 0.008, 0.032 + r() * 0.008, 0.038], [(r() - 0.5) * 0.006, 0, -0.12 + i * 0.044], [0, 0, r()], 0.009); const m = q.build({ cast: false, receive: false }), h = new THREE.Group(); h.add(m); h.position.set(-0.18 + k * 0.12, 1.195, 0.02); h.visible = false; this.rods.push(h); g.add(h); }
    const map = glowTex(), spr = (c: string, add: boolean) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, color: c, transparent: true, depthWrite: false, opacity: 0, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending })); s.visible = false; g.add(s); return s; };
    for (let i = 0; i < 6; i++) this.flames.push(spr('#ff8a2a', true)); for (let i = 0; i < 9; i++) this.smoke.push(spr('#c9c6c0', false));
    g.updateMatrixWorld(true); const at = (a: number, y: number, c: number) => new THREE.Vector3(a, y, c).applyMatrix4(g.matrixWorld); this.pos = at(0, 1.2, 0.12); this.stand = at(0, 0, 0.82);
  }
  /** Lugar da carne que sai: a mão vai até ele. */
  get next() { return nextOp(this); }
  apply(op: number) {
    if (op === OPS.acender && !this.lit) { this.lit = true; this.born = this.clock; } else if (op === OPS.por && this.lit && !this.meat.some(Boolean)) { this.meat.fill(true); this.t = 0; this.turned = false; } else if (op === OPS.virar && this.meat.some(Boolean)) this.turned = true;
    else if (op === OPS.pegar) { const i = this.meat.lastIndexOf(true); if (i >= 0) this.meat[i] = false; } else if (op === OPS.limpar) this.meat.fill(false);
  }
  update(dt: number) {
    this.clock += dt; const on = this.meat.some(Boolean), c = this.clock, V = (a: number): V3 => [Math.sin(a * 12.9) * 0.2, 1.0, Math.sin(a * 7.7) * 0.14]; this.heat += ((this.lit ? 1 : 0) - this.heat) * (1 - Math.exp(-dt * 0.5)); if (on && this.lit) this.t += dt;
    const f = this.heat * (0.8 + 0.2 * Math.sin(c * 5.1) * Math.sin(c * 2.3 + 1)); this.ember.color.setRGB(0.02 + 0.85 * f, 0.016 + 0.13 * f, 0.014 + 0.012 * f);
    const k = this.t < COOK.ready ? this.t / COOK.ready : 1 + Math.min(1, (this.t - COOK.ready) / (COOK.burnt - COOK.ready)); if (k <= 1) this.mat.color.copy(RAW).lerp(DONE, k); else this.mat.color.copy(DONE).lerp(COAL, (k - 1) ** 2);
    this.rods.forEach((h, i) => { h.visible = this.meat[i]; const w = this.turned ? Math.PI : 0; h.rotation.z += (w - h.rotation.z) * (1 - Math.exp(-6 * dt)); });
    const fire = this.lit ? 0.28 + 1.1 * Math.exp(-(c - this.born) / 5) : 0; this.flames.forEach((s, i) => { s.visible = fire > 0; const a = (c * 1.7 + i * 0.37) % 1, p = V(i + 1); s.position.set(p[0], 1.0 + a * 0.24 * fire + 0.02, p[2]); s.scale.set(0.11 * (1 - a * 0.6), 0.2 * (1 - a * 0.5), 1); (s.material as THREE.SpriteMaterial).opacity = Math.min(1, fire) * 0.7 * Math.sin(a * Math.PI) * this.heat; });
    const sm = this.heat * (on ? (this.t > COOK.burnt * 0.8 ? 1 : 0.55) : 0.16); this.smoke.forEach((s, i) => { s.visible = sm > 0.02; const a = (c * 0.16 + i / 9) % 1; s.position.set(Math.sin(i * 5 + c * 0.4) * 0.16 * a, 1.45 + a * 2.6, 0.22 + a * 0.5); s.scale.setScalar(0.25 + a * 1.1); (s.material as THREE.SpriteMaterial).opacity = sm * 0.22 * Math.sin(a * Math.PI); });
  }
}
