/** Atirar tralha na mesa, no chão ou em alguém. É só farra: as bolas nunca se mexem por causa disso, e a mesa se limpa sozinha para quem vai jogar. */
import * as THREE from 'three';
import type { Fx } from '@krsk/protocol';
import { JUNK, makeJunk } from '../render/tralha.ts';
import { VESSELS } from '../render/copa.ts';
import { disposeTree } from '../render/build.ts';
import { sound } from '../core/audio.ts';
import type { World } from './world.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), G = 9.8, STEP = 1 / 120;
interface Toy { k: number; g: THREE.Group; p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; by: number; t: number; still: boolean; hit: Set<number>; mine: boolean; /** Apoiada em cima da mesa. */ on: boolean; mute: number }
export class Arremesso {
  toys: Toy[] = []; private w: World; private acc = 0;
  /** Acertou alguém. */ onHit: (seat: number, by: number, k: number) => void = () => {};
  constructor(w: World) { this.w = w; }
  clear() { for (const q of this.toys) disposeTree(q.g); this.toys = []; }
  launch(e: Fx, by: number, mine: boolean) {
    const k = Math.min(JUNK.length - 1, e.n ?? 0), g = makeJunk(k), v = V(e.vx, e.vy, e.vz), side = UP.clone().cross(V(v.x, 0, v.z)).normalize(); g.rotation.set(0.5, e.a ?? 0, 0, 'YXZ'); this.w.eng.scene.add(g);
    this.toys.push({ k, g, p: V(e.x, e.y, e.z), v, w: side.multiplyScalar(JUNK[k].len ? 3.2 : 8.5).add(V(0, k % 2 ? 2 : -2, 0)), by, t: 0, still: false, hit: new Set([by]), mine, on: false, mute: 0 }); g.position.set(e.x ?? 0, e.y ?? 1, e.z ?? 0); while (this.toys.length > 16) disposeTree(this.toys.shift()!.g);
  }
  /** Alguma bola debaixo da peça? Para as compridas, vale o cabo inteiro. */
  private balls(q: Toy) { const J = JUNK[q.k], R = this.w.spec.ballRadius, f = V(0, 0, 1).applyQuaternion(q.g.quaternion).setY(0).normalize(), L = J.len ?? 0; let d = 9, b: THREE.Mesh | null = null; for (const m of this.w.balls.mesh.values()) { if (!m.visible || m.position.y < this.w.H) continue; const x = m.position.x - q.p.x, z = m.position.z - q.p.z, a = THREE.MathUtils.clamp(x * f.x + z * f.z, -L, L), l = Math.hypot(x - f.x * a, z - f.z * a) - R - (L ? 0.02 : J.r); if (l < d) { d = l; b = m; } } return { d, b }; }
  private hop(q: Toy) { q.v.copy(this.w.copa.outward(q.p.x, q.p.z)).multiplyScalar(1.7).setY(2.1); q.w.set(4, 3, -5); q.still = false; q.on = false; }
  private step(q: Toy, h: number, busy: boolean) {
    const J = JUNK[q.k], S = this.w.spec, C = this.w.copa; q.v.y -= G * h; q.p.addScaledVector(q.v, h); const wl = q.w.length(); if (wl > 0.01) q.g.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(q.w.clone().divideScalar(wl), wl * h)); q.mute -= h;
    const over = Math.abs(q.p.x) < S.length / 2 + S.railWidth && Math.abs(q.p.z) < S.width / 2 + S.railWidth, cloth = Math.abs(q.p.x) < S.length / 2 && Math.abs(q.p.z) < S.width / 2, above = over && q.p.y > this.w.H - 0.05; const wall = C.walls(q.p, q.v, J.r, !above && q.p.y < this.w.H); if (wall > 0.5) this.thud(q, wall);
    if (cloth && q.p.y < this.w.H + S.railTop + 0.02) { const m = Math.min(J.r, 0.06), ex = Math.abs(q.p.x) - (S.length / 2 - m), ez = Math.abs(q.p.z) - (S.width / 2 - m); if (ex > 0 && q.v.x * q.p.x > 0) q.v.x *= -0.4; if (ez > 0 && q.v.z * q.p.z > 0) q.v.z *= -0.4; }
    // o lado que está mais para cima é o que vai ficar
    let up = J.rest[0], best = -9; for (const r of J.rest) { const d = r[0].clone().applyQuaternion(q.g.quaternion).y + (r[1] > 0.1 ? -0.12 : 0); if (d > best) { best = d; up = r; } }
    const ball = above && cloth ? this.balls(q) : null, lift = ball && J.over && ball.d < 0 ? 2 * S.ballRadius : 0, y = (above ? this.w.H + (cloth ? 0 : S.railTop) : this.w.room.floor(q.p.x, q.p.z)) + lift, ht = up[1];
    if (ball?.b && !J.over && ball.d < 0 && q.p.y < this.w.H + 2 * S.ballRadius + J.r * 0.6) { const n = V(q.p.x - ball.b.position.x, 0, q.p.z - ball.b.position.z); if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize(); q.p.addScaledVector(n, Math.min(0.004, -ball.d)); const vn = q.v.dot(n); if (vn < 0) { q.v.addScaledVector(n, -1.35 * vn); if (vn < -0.4) this.thud(q, -vn); } }
    q.on = above && q.p.y - ht < y + 0.03;
    if (q.p.y - ht < y && q.v.y < 0) {
      const hit = -q.v.y; q.p.y = y + ht; if (busy && above) return this.hop(q); if (hit > 0.75) { this.thud(q, hit); q.v.y = Math.min(q.k === 4 ? 1.6 : 1, hit * (q.k === 4 ? 0.55 : 0.3)); { const k = above ? 0.05 : 0.16; /* a chegada é forte: morre perto de onde caiu */ q.v.x *= k; q.v.z *= k; } q.w.multiplyScalar(0.55); return; }
      q.v.y = 0; const now = up[0].clone().applyQuaternion(q.g.quaternion), turn = new THREE.Quaternion().setFromUnitVectors(now, UP); q.g.quaternion.premultiply(new THREE.Quaternion().slerp(turn, Math.min(1, h * 13))); q.w.multiplyScalar(Math.max(0, 1 - 9 * h)); const s = Math.hypot(q.v.x, q.v.z), k = s > 0 ? Math.max(0, 1 - ((above ? 4.5 : 2.6) * h) / s) : 0; q.v.x *= k; q.v.z *= k; if (s < 0.02 && now.y > 0.999 && !(ball && !J.over && ball.d < -0.002)) q.still = true;
    }
  }
  private thud(q: Toy, hit: number) { if (q.mute > 0) return; q.mute = 0.09; const [n, g, r] = JUNK[q.k].snd; sound.play(n, q.p, Math.min(1, g * (0.35 + hit * 0.22)), r * (0.94 + Math.random() * 0.12), 'passos'); }
  /** Gente e garrafa no caminho. Conferido a cada passo, porque a peça vai rápida. */
  private touch(q: Toy) {
    if (q.still || q.v.length() < 0.9) return; const C = this.w.copa;
    for (const [id, a] of this.w.actors) { const I = a.inp.pos; if (q.hit.has(id) || q.t < 0.08 || Math.hypot(I.x - q.p.x, I.z - q.p.z) > 0.24 + J(q).r || q.p.y > I.y + 1.85 * a.av.look.height || q.p.y < I.y + 0.25) continue; q.hit.add(id); const n = V(q.p.x - I.x, 0, q.p.z - I.z).normalize(); q.v.multiplyScalar(0.25).addScaledVector(n, 0.7); q.mute = 0; this.thud(q, 3); this.onHit(id, q.by, q.k); }
    if (q.mine) for (const s of [...C.items.values()]) { const top = this.w.H + this.w.spec.railTop, K = VESSELS[s.n]; if (Math.hypot(s.x - q.p.x, s.z - q.p.z) > J(q).r + K.r + 0.01 || q.p.y > top + K.h + J(q).r * 0.5 || q.p.y < top - 0.05) continue; C.topple(s, Math.random() < 0.4, V(q.v.x, 0, q.v.z).normalize()); q.v.multiplyScalar(0.7); }
  }
  private ray = new THREE.Raycaster();
  /** Ponto do salão que está no centro da tela: pessoa, garrafa, pano, tabela, móvel, parede ou chão. `up`: folga para o centro da peça ficar acima da superfície. */
  target(me: number, up: number) {
    const w = this.w, c = w.eng.cam, S = w.spec, d = c.getWorldDirection(V()), o = c.getWorldPosition(V()), top = w.H + S.railTop, X = S.length / 2, Z = S.width / 2; let l = 14, lift = 0; const near = (t: number, u = 0) => { if (t > 0.3 && t < l) { l = t; lift = u; } };
    this.ray.set(o, d); this.ray.camera = c; this.ray.far = 14; const seen = (m: THREE.Object3D | null): boolean => !m || (m.visible && seen(m.parent)); const h = this.ray.intersectObjects([w.room.group, w.copa.root], true).find((q) => q.face && seen(q.object)); if (h) near(h.distance, h.face!.normal.clone().transformDirection(h.object.matrixWorld).y > 0.7 ? up : 0);
    if (d.y < -0.01) near((w.room.floor(o.x, o.z) - o.y) / d.y, up);
    const e = this.ray.ray.intersectBox(new THREE.Box3(V(-X - S.railWidth, 0, -Z - S.railWidth), V(X + S.railWidth, top, Z + S.railWidth)), V());
    if (e) { const t = e.distanceTo(o); if (e.y < top - 1e-4 || Math.abs(e.x) > X || Math.abs(e.z) > Z) near(t, e.y < top - 1e-4 ? 0 : up); else near((w.H - o.y) / d.y, up); }
    for (const [id, a] of w.actors) { if (id === me) continue; const I = a.inp.pos, k = Math.hypot(d.x, d.z); if (k < 0.05) continue; const n = ((I.x - o.x) * d.x + (I.z - o.z) * d.z) / (k * k), y = o.y + d.y * n - I.y; if (Math.hypot(o.x + d.x * n - I.x, o.z + d.z * n - I.z) < 0.3 && y > 0.25 && y < 1.85 * a.av.look.height) near(n); }
    return o.addScaledVector(d, l).add(V(0, lift, 0));
  }
  update(dt: number, busy: boolean) {
    this.acc = Math.min(0.4, this.acc + dt); while (this.acc >= STEP) { this.acc -= STEP; for (const q of this.toys) { if (busy && q.still && q.on) this.hop(q); if (!q.still) { this.step(q, STEP, busy); this.touch(q); } q.t += STEP; } }
    for (const q of this.toys) {
      q.g.position.copy(q.p); if (q.t > 45) q.g.scale.setScalar(Math.max(0.01, 1 - (q.t - 45) / 1.2)); 
    }
    this.toys = this.toys.filter((q) => { if (q.t < 46.2) return true; disposeTree(q.g); return false; });
  }
}
const J = (q: Toy) => JUNK[q.k];
