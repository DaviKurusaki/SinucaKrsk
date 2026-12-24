/** Fumaça do pod: um só desenho para todas as partículas, e os truques como formas que elas seguem até se soltar no ar. */
import * as THREE from 'three';
import { canvas, noiseField } from './tex.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), TAU = Math.PI * 2;
const ease = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b), rnd = (a = 1, b = 0) => b + Math.random() * (a - b), mid = () => Math.random() - 0.5;

/** O que dá para fazer com a boca cheia. O índice viaja na rede. `min`: quanto do pulmão o truque pede. */
export const TRICKS = [
  { id: 'baforada', name: 'Baforada', min: 0 },
  { id: 'argolas', name: 'Argolas', min: 0.3 },
  { id: 'gigante', name: 'Argola gigante', min: 0.55 },
  { id: 'dupla', name: 'Argola dupla', min: 0.5 },
  { id: 'agua-viva', name: 'Água-viva', min: 0.6 },
  { id: 'dragao', name: 'Dragão', min: 0.35 },
  { id: 'fantasma', name: 'Fantasma', min: 0.35 },
  { id: 'tornado', name: 'Tornado', min: 0.6 },
] as const;
export const COUGH = TRICKS.length;
/** Duração do sopro de cada truque, para o som e para o corpo. */
export const BLOW = [1.1, 1.5, 0.5, 0.95, 0.8, 1.1, 2.3, 1.2, 1.2] as const;

/** De onde sai: lido a cada quadro, porque a pessoa pode andar e virar enquanto sopra. */
export interface Mouth { p: THREE.Vector3; d: THREE.Vector3 }
/** O lugar em volta: altura do que está embaixo, limites das paredes e cabeças no caminho. */
export interface Around { floor(x: number, z: number): number; x0: number; x1: number; z0: number; z1: number; heads(): Iterable<{ id: number; p: THREE.Vector3; v: number }> }
interface Shape { step(dt: number): boolean; at(p: Puff, o: THREE.Vector3): void }
interface Puff { p: THREE.Vector3; v: THREE.Vector3; t: number; life: number; s0: number; s1: number; a: number; rot: number; spin: number; drag: number; up: number; tile: number; shape: Shape | null; /** Lugar na forma. */ q: [number, number, number]; /** Raio da boca de quem soprou, para não bater nela. */ by: number }

/** Quatro manchas diferentes numa textura só: miolo cheio, borda comida pelo ruído. */
function atlas() {
  const n = 128, t = new THREE.CanvasTexture(canvas(n * 2, n * 2, (c) => {
    const im = c.createImageData(n * 2, n * 2);
    for (let k = 0; k < 4; k++) { const f = noiseField(n, 4, 4, 40 + k * 13), ox = (k % 2) * n, oy = (k >> 1) * n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + 0.5) / n * 2 - 1, w = (y + 0.5) / n * 2 - 1, r = Math.hypot(u, w), z = f[y * n + x], a = Math.max(0, 1 - ease(r + (z - 0.5) * 0.75, 0.12, 0.92)) * (1 - ease(r, 0.72, 0.98)), i = ((oy + y) * n * 2 + ox + x) * 4; im.data[i] = im.data[i + 1] = im.data[i + 2] = 190 + 65 * z; im.data[i + 3] = 255 * a * (0.55 + 0.45 * z); } }
    c.putImageData(im, 0, 0);
  })); t.colorSpace = THREE.NoColorSpace; t.premultiplyAlpha = false; return t;
}
const vert = `attribute vec4 aP;attribute vec4 aQ;uniform vec3 uLamp;uniform vec3 uKey;uniform vec3 uAmb;varying vec2 vU;varying vec4 vC;
void main(){vec4 m=viewMatrix*vec4(aP.xyz,1.);float c=cos(aQ.x),s=sin(aQ.x);m.xy+=mat2(c,s,-s,c)*position.xy*aP.w;
vec3 d=uLamp-aP.xyz;float k=1./(1.+dot(d,d)*1.1);vC=vec4(uAmb+uKey*k,aQ.y*smoothstep(.09,.42,-m.z));
vU=(position.xy+.5)*.5+vec2(mod(aQ.z,2.),floor(aQ.z*.5))*.5;gl_Position=projectionMatrix*m;}`;
const frag = `uniform sampler2D uT;varying vec2 vU;varying vec4 vC;
void main(){vec4 t=texture2D(uT,vU);float a=t.a*vC.a;if(a<.004)discard;gl_FragColor=vec4(vC.rgb*t.r,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

export class Fumaca {
  mesh: THREE.Mesh; puffs: Puff[] = []; private geo = new THREE.InstancedBufferGeometry(); private aP: THREE.InstancedBufferAttribute; private aQ: THREE.InstancedBufferAttribute; private mat: THREE.ShaderMaterial; private jobs: { t: number; dur: number; f: (dt: number, t: number) => void }[] = []; private shapes: Shape[] = []; private max: number; private rich: number;
  around: Around = { floor: () => 0, x0: -9, x1: 9, z0: -9, z1: 9, heads: () => [] };
  /** Uma argola estourou na cabeça de alguém: quem soprou e quem levou. */ onHit: (by: number, who: number) => void = () => {};
  constructor(detail: number) {
    this.max = detail ? 900 : 480; this.rich = detail ? 1 : 0.6; const q = new THREE.PlaneGeometry(1, 1); this.geo.index = q.index; this.geo.setAttribute('position', q.attributes.position);
    this.aP = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.aQ = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); for (const a of [this.aP, this.aQ]) a.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute('aP', this.aP); this.geo.setAttribute('aQ', this.aQ); this.geo.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, transparent: true, depthWrite: false, uniforms: { uT: { value: atlas() }, uLamp: { value: V(0, 1.8, 0) }, uKey: { value: V(1, 1, 1) }, uAmb: { value: V(0.3, 0.3, 0.3) } } });
    this.mesh = new THREE.Mesh(this.geo, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false;
  }
  /** Luz do salão: a fumaça clareia perto da luminária da mesa e onde o lugar é claro (`amb`). */
  light(lamp: THREE.Vector3, key: THREE.Color, exposure: number, amb = 0) { const u = this.mat.uniforms, k = 1 / Math.max(0.3, exposure); u.uLamp.value.copy(lamp); u.uKey.value.set(key.r, key.g, key.b).multiplyScalar(1.5 * k); u.uAmb.value.set(0.97, 0.99, 1.04).multiplyScalar((0.32 + 1.15 * Math.min(0.5, amb)) * k); }
  clear() { this.puffs = []; this.jobs = []; this.shapes = []; this.geo.instanceCount = 0; this.mesh.visible = false; }
  get busy() { return this.puffs.length + this.jobs.length; }

  private add(p: THREE.Vector3, v: THREE.Vector3, o: Partial<Puff>) { if (this.puffs.length >= this.max) this.puffs.shift(); const q: Puff = { p, v, t: 0, life: 3, s0: 0.03, s1: 0.3, a: 0.3, rot: rnd(TAU), spin: mid() * 0.7, drag: 1.8, up: 0.05, tile: Math.floor(Math.random() * 4), shape: null, q: [0, 0, 0], by: -1, ...o }; this.puffs.push(q); return q; }
  private job(delay: number, dur: number, f: (dt: number, t: number) => void) { this.jobs.push({ t: -delay, dur, f }); }
  /** Solta `n` partículas espalhadas pela duração, sem depender dos quadros por segundo. */
  private stream(delay: number, dur: number, n: number, f: (k: number) => void) { const N = Math.max(1, Math.round(n * this.rich)); let done = 0; this.job(delay, dur, (_dt, t) => { const want = Math.min(N, Math.ceil((t / dur) * N)); while (done < want) f(done++ / N); }); }
  private frame(n: THREE.Vector3) { const u = (Math.abs(n.y) > 0.9 ? V(1, 0, 0) : UP.clone()).cross(n).normalize(); return { u, w: n.clone().cross(u) }; }

  /** Argola: tubo que gira sobre si, anda, cresce e murcha. Bate no pano e se espalha; bate em alguém e se desfaz. */
  private ring(m: Mouth, o: { v: number; R: number; r: number; n: number; life: number; a: number; by: number; slow?: number; rise?: number }) {
    const c = m.p.clone().addScaledVector(m.d, 0.03), n = m.d.clone(), { u, w } = this.frame(n), wob = [rnd(TAU), rnd(TAU)], A = this.around, out = V(); let v = o.v, R = 0.016, grow = 1, t = 0, flat = 0, dead = false;
    const shape: Shape = {
      step: (dt) => {
        t += dt; v *= Math.exp(-(o.slow ?? 0.5) * dt); c.addScaledVector(n, v * dt); c.y += (o.rise ?? 0.02) * dt; R += (o.R - R) * (1 - Math.exp(-0.75 * grow * dt)); if (t > 0.3) { u.applyAxisAngle(n, 0.12 * dt); w.applyAxisAngle(n, 0.12 * dt); }
        const y = A.floor(c.x, c.z), low = c.y - R * Math.sqrt(Math.max(0, 1 - n.y * n.y)); if (!flat && low < y + 0.012 && (n.y < -0.3 || v < 0.5)) flat = 1;
        if (flat) { c.y += (Math.max(c.y, y + 0.02) - c.y) * Math.min(1, dt * 14); v *= Math.exp(-6 * dt); grow = 2.6; o.R = Math.min(0.5, o.R + dt * 0.35); }
        if (c.x < A.x0 || c.x > A.x1 || c.z < A.z0 || c.z > A.z1) dead = true;
        /* deitou no pano: o plano da argola vira para cima */ if (flat) { const q = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(n, V(0, n.y < 0 ? -1 : 1, 0)), Math.min(1, dt * 5)); for (const e of [n, u, w]) e.applyQuaternion(q); }
        for (const h of A.heads()) if (h.id !== o.by && Math.hypot(h.p.x - c.x, h.p.y + 0.06 - c.y, h.p.z - c.z) < 0.13) { dead = true; if (t < o.life * 0.75) this.onHit(o.by, h.id); }
        return !dead && t < o.life;
      },
      at: (p, q) => { const [a, b, j] = p.q, r = o.r * (0.55 + 0.45 * j) * (1 + Math.min(2.2, t * 0.55)), f = b + t * (5.2 / (1 + t * 0.6)), k = R * (1 + Math.min(0.16, t * 0.035) * Math.sin(a * 3 + wob[0]) + Math.min(0.1, t * 0.02) * Math.sin(a * 5 + wob[1])) + r * Math.cos(f); q.copy(c).addScaledVector(out.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a)), k).addScaledVector(n, r * Math.sin(f)); },
    };
    this.shapes.push(shape); const N = Math.round(o.n * this.rich); for (let i = 0; i < N; i++) this.add(c.clone(), V(), { shape, q: [(i / N) * TAU + mid() * 0.1, rnd(TAU), Math.random()], life: o.life * rnd(1.12, 0.86), s0: o.r * 3.6, s1: o.r * 8.5 / Math.sqrt(this.rich), a: o.a, by: o.by }); return { c, n, u, w, radius: () => R, time: () => t, alive: () => !dead && t < o.life };
  }

  /** `f`: quanto havia no pulmão. `base`: onde o tornado nasce. */
  blow(kind: number, f: number, src: () => Mouth, by: number, base?: THREE.Vector3) {
    const jet = (m: Mouth, sp: number, cone: number, o: Partial<Puff>) => { const s = V(mid(), mid(), mid()).multiplyScalar(cone * 2); this.add(m.p.clone().addScaledVector(m.d, 0.02 + Math.random() * 0.02), m.d.clone().add(s).multiplyScalar(sp * rnd(1.15, 0.75)), { by, ...o }); };
    const cloud = (delay: number, dur: number, n: number, k = 1) => this.stream(delay, dur, n, (q) => jet(src(), (2.9 - q * 1.5) * k * rnd(1.15, 0.7), 0.15 + q * 0.10, { s0: 0.035, s1: 0.16 + 0.34 * f * rnd(1, 0.35), life: rnd(4.8, 2.4) * (0.6 + 0.4 * f), a: rnd(0.20, 0.11) + 0.05 * f, drag: rnd(2.1, 1.35), up: rnd(0.07, 0.01) }));
    if (kind === 1) { const n = 2 + Math.round(4 * f); for (let i = 0; i < n; i++) this.job(i * 0.27, 0.01, () => { this.ring(src(), { v: 1.45 + i * 0.05, R: 0.125 + 0.03 * f, r: 0.0095, n: 56, life: 3.4 + f, a: 0.30, by }); this.puff?.(src().p, i); }); return; }
    if (kind === 2) { this.job(0.05, 0.01, () => { this.ring(src(), { v: 0.95, R: 0.30 + 0.16 * f, r: 0.018, n: 170, life: 5 + f, a: 0.26, by, slow: 0.42 }); this.puff?.(src().p, 0); }); return; }
    if (kind === 3) { this.job(0, 0.01, () => { this.ring(src(), { v: 0.78, R: 0.24 + 0.06 * f, r: 0.014, n: 120, life: 4.6 + f, a: 0.27, by, slow: 0.5 }); this.puff?.(src().p, 0); }); this.job(0.72, 0.01, () => { this.ring(src(), { v: 2.35, R: 0.075, r: 0.0085, n: 50, life: 3.4 + f, a: 0.34, by, slow: 0.62 }); this.puff?.(src().p, 2); }); return; }
    if (kind === 4) return this.jelly(src, f, by);
    if (kind === 5) {
      // dois jatos do nariz para baixo e dois do canto da boca para os lados
      this.stream(0, 1.05, 96, (q) => { const m = src(), i = Math.floor(Math.random() * 4), sd = i % 2 ? 1 : -1, { u } = this.frame(m.d), nose = i > 1, d = m.d.clone().multiplyScalar(nose ? 0.62 : 0.90).addScaledVector(u, sd * (nose ? 0.30 : 0.55)).addScaledVector(UP, nose ? -0.62 : -0.05).normalize(); jet({ p: m.p.clone().addScaledVector(u, sd * (nose ? 0.011 : 0.026)).addScaledVector(UP, nose ? 0.026 : 0), d }, 2.3 - q * 0.8, 0.045, { s0: 0.02, s1: 0.20 + 0.10 * f, life: rnd(3, 1.7), a: 0.30, drag: 2.3, up: 0.05 }); }); return;
    }
    if (kind === 6) return this.ghost(src, f, by);
    if (kind === 7) return this.tornado(src, f, by, base ?? src().p.clone().setY(0));
    if (kind === COUGH) { for (let i = 0; i < 4; i++) this.stream(0.1 + i * 0.27, 0.10, 12 - i * 2, () => jet(src(), 2.1 - i * 0.3, 0.42, { s0: 0.03, s1: rnd(0.34, 0.18), life: rnd(2.8, 1.4), a: 0.24, drag: 2.6 })); return; }
    cloud(0, 0.45 + 0.65 * f, 22 + 52 * f);
  }
  /** Estalo de cada argola saindo da boca. */ puff: ((p: THREE.Vector3, i: number) => void) | null = null;

  /** Argola que engole a baforada seguinte: a fumaça vira um sino que pulsa, com fios atrás. */
  private jelly(src: () => Mouth, f: number, by: number) {
    const life = 4.8 + f; this.job(0, 0.01, () => {
      const g = this.ring(src(), { v: 0.86, R: 0.15 + 0.05 * f, r: 0.012, n: 72, life, a: 0.27, by, slow: 0.42, rise: 0.03 }); this.puff?.(src().p, 0); const o = V();
      const body: Shape = { step: () => g.alive(), at: (p, q) => {
        const [a, b, tail] = p.q, t = g.time(), R = g.radius(), pulse = 1 + 0.16 * Math.sin(t * 4.2); o.copy(g.u).multiplyScalar(Math.cos(a)).addScaledVector(g.w, Math.sin(a)); q.copy(g.c);
        if (!tail) { const s = b * Math.PI * 0.5; q.addScaledVector(o, R * 0.96 * Math.sin(s) * (2 - pulse)).addScaledVector(g.n, R * 1.05 * Math.cos(s) * pulse); }
        else { const l = b * R * 3.4 * Math.min(1, t * 0.9), k = R * (0.72 - 0.30 * b) * (2 - pulse) + Math.sin(t * 3.4 - b * 5 + a * 2) * 0.020 * (0.3 + b); q.addScaledVector(o, k).addScaledVector(g.n, -l); }
      } }; this.shapes.push(body); const N = Math.round(190 * this.rich), legs = 8;
      for (let i = 0; i < N; i++) { const tail = i % 5 < 2; this.add(g.c.clone(), V(), { shape: body, q: tail ? [(Math.floor(Math.random() * legs) / legs) * TAU, Math.random(), 1] : [rnd(TAU), Math.sqrt(Math.random()), 0], life: life * rnd(1.05, 0.8), s0: 0.03, s1: tail ? 0.055 : 0.15, a: tail ? 0.22 : 0.12, by }); }
    });
  }
  /** Bola de fumaça que sai, para no ar e volta inteira para a boca. */
  private ghost(src: () => Mouth, f: number, by: number) {
    let t = 0; const R = 0.055 + 0.045 * f, c = V(), out = 1.75, ball: Shape = { step: (dt) => { t += dt; const m = src(), k = 0.05 + 0.36 * ease(t, 0, 0.55) * (1 - ease(t, 1.15, out)); c.copy(m.p).addScaledVector(m.d, k).addScaledVector(UP, 0.03 * Math.sin(Math.min(1, t / out) * Math.PI)); return t < out; }, at: (p, q) => { const [a, b, j] = p.q, big = ease(t, 0, 0.45) * (1 - ease(t, 1.15, out) * 0.86), an = a + t * (1.5 + j * 2.2), r = R * big * Math.cbrt(j); q.set(Math.cos(an) * Math.sin(b), Math.cos(b) * 0.9, Math.sin(an) * Math.sin(b)).multiplyScalar(r).add(c); } };
    this.job(0, 0.01, () => { this.shapes.push(ball); const N = Math.round(64 * this.rich); for (let i = 0; i < N; i++) this.add(src().p.clone(), V(), { shape: ball, q: [rnd(TAU), Math.acos(rnd(1, -1)), Math.random()], life: 99, s0: 0.05, s1: 0.11, a: 0.24, by }); });
    // o que sobrou sai pelo nariz, fraco
    this.stream(out + 0.35, 0.5, 14, () => { const m = src(), { u } = this.frame(m.d), s = Math.random() < 0.5 ? 1 : -1; this.add(m.p.clone().addScaledVector(u, s * 0.011).addScaledVector(UP, 0.026), m.d.clone().multiplyScalar(0.5).addScaledVector(UP, -0.7).addScaledVector(u, s * 0.25), { s0: 0.02, s1: 0.16, life: rnd(2, 1.2), a: 0.16, by }); });
  }
  /** A fumaça deita na superfície, começa a girar e sobe num funil. */
  private tornado(src: () => Mouth, f: number, by: number, base: THREE.Vector3) {
    this.stream(0, 0.85, 46, () => { const m = src(), d = base.clone().sub(m.p), l = d.length(); this.add(m.p.clone(), d.normalize().multiplyScalar(Math.min(3.4, 1.6 + l * 1.5)).add(V(mid(), mid(), mid()).multiplyScalar(0.25)), { s0: 0.03, s1: 0.22, life: rnd(3.4, 2), a: 0.22, drag: 1.1, up: -0.12, by }); });
    this.job(0.8, 0.01, () => {
      let t = 0; const H = 0.42 + 0.34 * f, life = 4.4, seed = rnd(TAU), lean = (h: number) => 0.05 * h * h, body: Shape = { step: (dt) => { t += dt; return t < life; }, at: (p, q) => {
        const [a, h0, j] = p.q, open = ease(t, 0, 1.1), h = (h0 + t * 0.30) % 1, y = h * H * open, r = (0.010 + 0.085 * h ** 1.6 + (1 - open) * 0.10 + 0.05 * Math.max(0, 0.08 - h) / 0.08) * (0.72 + 0.4 * j), an = a - t * (10 - 5.5 * h) * open; q.set(base.x + Math.cos(an) * r + lean(h) * Math.sin(t * 1.9 + seed), base.y + 0.008 + y, base.z + Math.sin(an) * r + lean(h) * Math.cos(t * 1.5 + seed)); } };
      this.shapes.push(body); const N = Math.round(210 * this.rich); for (let i = 0; i < N; i++) this.add(base.clone(), V(), { shape: body, q: [rnd(TAU), i / N, Math.random()], life: life * rnd(1.35, 0.95), s0: 0.028, s1: 0.075, a: 0.30, by });
    });
  }

  private last = V();
  update(dt: number) {
    if (!this.busy) { if (this.mesh.visible) this.mesh.visible = false; return; } dt = Math.min(dt, 0.1); const A = this.around;
    for (const j of this.jobs) { j.t += dt; if (j.t > 0) j.f(dt, Math.min(j.t, j.dur)); } this.jobs = this.jobs.filter((j) => j.t < j.dur);
    const alive = new Set(this.shapes.filter((s) => s.step(dt))); this.shapes = this.shapes.filter((s) => alive.has(s)); const crowd = [...A.heads()].filter((h) => h.v > 0.5);
    let n = 0; const P = this.aP.array as Float32Array, Q = this.aQ.array as Float32Array;
    this.puffs = this.puffs.filter((q) => {
      q.t += dt; if (q.t >= q.life) return false;
      if (q.shape) {
        this.last.copy(q.p); q.shape.at(q, q.p); if (q.t > dt * 1.5 && dt > 0) q.v.copy(q.p).sub(this.last).divideScalar(dt);
        // a forma acabou: cada pedaço segue com o embalo que tinha e some logo
        if (!alive.has(q.shape)) { if (q.life > 50) return false; q.shape = null; q.v.clampLength(0, 0.5).add(V(mid(), mid(), mid()).multiplyScalar(0.16)); q.drag = 1.6; q.s0 = q.s1 * 0.6; q.s1 *= 2.2; q.life = q.t + Math.min(q.life - q.t + 0.4, rnd(1.5, 0.7)); q.a *= 0.8; }
      } else {
        const k = Math.exp(-q.drag * dt); q.v.multiplyScalar(k); q.v.y += q.up * dt; for (const h of crowd) { const dx = q.p.x - h.p.x, dz = q.p.z - h.p.z, d = Math.hypot(dx, dz); if (d < 0.45 && d > 1e-3 && q.p.y < h.p.y + 0.3) { const g = (1 - d / 0.45) * h.v * 2.6 * dt; q.v.x += (dx / d) * g; q.v.z += (dz / d) * g; } }
        q.p.addScaledVector(q.v, dt); const y = A.floor(q.p.x, q.p.z) + 0.015; if (q.p.y < y) { q.p.y = y; if (q.v.y < 0) { const s = -q.v.y * 0.7, a = Math.atan2(q.v.z, q.v.x) + mid() * 2.6; q.v.set(q.v.x * 0.6 + Math.cos(a) * s, 0, q.v.z * 0.6 + Math.sin(a) * s); } }
        q.p.x = THREE.MathUtils.clamp(q.p.x, A.x0, A.x1); q.p.z = THREE.MathUtils.clamp(q.p.z, A.z0, A.z1);
      }
      q.rot += q.spin * dt; const u = q.t / q.life, i = n * 4; n++; P[i] = q.p.x; P[i + 1] = q.p.y; P[i + 2] = q.p.z; P[i + 3] = q.s0 + (q.s1 - q.s0) * (1 - (1 - u) ** 2); Q[i] = q.rot; Q[i + 1] = q.a * Math.min(1, q.t / 0.07) * (1 - ease(u, 0.35, 1)); Q[i + 2] = q.tile; return true;
    });
    this.geo.instanceCount = n; this.mesh.visible = n > 0; this.aP.needsUpdate = this.aQ.needsUpdate = true;
  }
}
