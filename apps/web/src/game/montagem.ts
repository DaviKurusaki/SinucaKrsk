/** Montar o triângulo com as mãos: a câmera desce sobre a marca, as bolas ficam soltas e cada uma vai para o lugar escolhido. */
import * as THREE from 'three';
import { MODULES } from '@krsk/rules';
import { sound } from '../core/audio.ts';
import { h } from '../ui/dom.ts';
import { std } from '../render/build.ts';
import type { App } from '../main.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), btn = (t: string, f: () => void, cls = '', a: Record<string, unknown> = {}) => h('button', { class: cls, onclick: f, ...a }, t);
type P = { x: number; z: number };
/** Contorno convexo afastado de `d`, para a moldura. */
function grow(c: P[], d: number): THREE.Vector2[] { const n = c.length; if (c.reduce((s, p, i) => { const q = c[(i + 1) % n]; return s + p.x * q.z - q.x * p.z; }, 0) < 0) d = -d; return c.map((p, i) => { const a = c[(i + n - 1) % n], b = c[(i + 1) % n], e = (u: P, v: P) => { const l = Math.hypot(v.x - u.x, v.z - u.z); return { x: (v.z - u.z) / l, z: -(v.x - u.x) / l }; }, m = e(a, p), k = e(p, b), s = 1 + m.x * k.x + m.z * k.z; return new THREE.Vector2(p.x + ((m.x + k.x) * d) / s, p.z + ((m.z + k.z) * d) / s); }); }

export class Montagem {
  on = false; /** Número da bola em cada lugar, ou 0. */ slots: number[] = []; private a: App; private at: P[] = []; private pos = new Map<number, THREE.Vector3>(); private loose = new Map<number, P>(); private held = -1; private moved = 0; private down = { x: 0, y: 0 }; private hand = V(); private bar: HTMLElement | null = null; private msg = h('span'); private go: HTMLButtonElement | null = null; private frame: THREE.Mesh | null = null; private lift = -1; private ray = new THREE.Raycaster();
  constructor(a: App) {
    this.a = a; const el = a.world.eng.r.domElement;
    const pt = (e: PointerEvent) => { const c = a.world.eng.cam, r = el.getBoundingClientRect(); c.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), c); return this.ray.ray.intersectPlane(new THREE.Plane(V(0, 1, 0), -(a.world.H + a.world.spec.ballRadius)), V()); };
    el.addEventListener('pointerdown', (e) => { if (!this.on || this.lift >= 0 || e.button) return; const p = pt(e); if (!p) return; let b = -1, d = 0.05; for (const [n, q] of this.pos) { const l = Math.hypot(q.x - p.x, q.z - p.z); if (l < d) { d = l; b = n; } } if (b < 0) return; el.setPointerCapture(e.pointerId); this.held = b; this.moved = 0; this.down = { x: e.clientX, y: e.clientY }; this.hand.copy(p); });
    el.addEventListener('pointermove', (e) => { if (!this.on || this.held < 0) return; this.moved = Math.max(this.moved, Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y)); const p = pt(e); if (p) this.hand.copy(p); });
    const up = () => { const n = this.held; if (n < 0) return; this.held = -1; if (!this.on) return; if (this.moved < 6) this.tap(n); else this.drop(n, this.hand); }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    addEventListener('keydown', (e) => { if (this.on && e.code === 'Escape') this.a.walk(); });
  }
  private get mod() { return MODULES[this.a.session!.m.g.mode]; }
  /** Dá para montar agora: é a minha saída e nenhuma bola saiu do lugar. */
  can() { const s = this.a.session; if (!s?.m || !s.myTurn) return false; const g = s.m.g; return g.isBreak && !!MODULES[g.mode].hand && g.balls.every((b) => b.on) && g.balls.length > 6; }
  /** Onde a pessoa fica: atrás da cabeceira em que as bolas são montadas. */
  get spot() { const S = this.a.world.spec; return V(S.footX, S.height, 0); }
  open() {
    if (!this.can() || this.on) return; const S = this.a.world.spec, R = S.ballRadius, rows = this.mod.hand!.rows, p = this.a.player; this.at = []; rows.forEach((n, i) => { for (let j = 0; j < n; j++) this.at.push({ x: S.footX + i * R * Math.sqrt(3), z: (j - (n - 1) / 2) * 2 * R }); });
    const ns = this.a.session!.m.g.balls.filter((b) => b.n).map((b) => b.n).sort((a, b) => a - b), half = Math.ceil(ns.length / 2); this.loose.clear(); ns.forEach((n, i) => { const r = i < half ? 0 : 1, k = r ? i - half : i, w = r ? ns.length - half : half; this.loose.set(n, { x: S.footX - 0.13 - r * 0.075, z: ((w - 1) / 2 - k) * 0.072 }); });
    this.pos.clear(); for (const n of ns) { const m = this.a.world.balls.mesh.get(n)!; this.pos.set(n, m.position.clone()); } this.a.hud.note([], false); this.slots = this.at.map(() => 0); this.lift = -1; this.held = -1; this.on = true;
    p.pos.set(S.length / 2 + S.railWidth + 0.34, 0, 0); p.vel.set(0, 0, 0); p.yaw = -Math.PI / 2; p.crouch = 0; p.freeCam = true; this.build(rows);
    this.go = btn('Montar assim', () => this.done(), 'main') as HTMLButtonElement; const b = h('div', { class: 'live quadro' }, this.msg, btn('Arrumar por mim', () => this.auto()), btn('Tirar todas', () => { this.slots.fill(0); this.click(0.4); this.tell(); }), this.go, btn('Sair', () => this.a.walk())); this.a.sc.show('montagem', b); this.bar = b; this.tell();
  }
  private build(rows: number[]) {
    const R = this.a.world.spec.ballRadius, first = this.at[0], last = this.at[this.at.length - 1], n = rows[rows.length - 1], w = Math.max(...rows), c: P[] = n === w ? [first, last, { x: last.x, z: -last.z }] : (() => { const k = rows.indexOf(w), x = this.at[0].x + k * R * Math.sqrt(3), z = (w - 1) * R; return [first, { x, z }, last, { x, z: -z }]; })();
    const out = grow(c, R + 0.016), hole = grow(c, R + 0.0025), sh = new THREE.Shape(out); sh.holes.push(new THREE.Path(hole)); const g = new THREE.ExtrudeGeometry(sh, { depth: 0.026, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 2 }).rotateX(Math.PI / 2).translate(0, 0.028, 0);
    this.clear(); this.frame = new THREE.Mesh(g, std({ color: '#7a4a22', roughness: 0.45 })); this.frame.castShadow = true; this.frame.position.y = this.a.world.H; this.a.world.eng.scene.add(this.frame);
  }
  private clear() { if (!this.frame) return; this.frame.removeFromParent(); this.frame.geometry.dispose(); (this.frame.material as THREE.Material).dispose(); this.frame = null; }
  private click(v = 0.22) { sound.play('bola', this.spot, v, 0.8 + Math.random() * 0.1); }
  /** Clique simples: manda para o próximo lugar vazio ou tira do triângulo. */
  private tap(n: number) { const i = this.slots.indexOf(n); if (i >= 0) this.slots[i] = 0; else { const k = this.slots.indexOf(0); if (k >= 0) this.slots[k] = n; } this.click(); this.tell(); }
  /** Arrastou: entra no lugar mais próximo; se houver outra bola ali, as duas trocam. */
  drop(n: number, p: P) { const from = this.slots.indexOf(n); let k = -1, d = this.a.world.spec.ballRadius * 1.5; this.at.forEach((q, i) => { const l = Math.hypot(q.x - p.x, q.z - p.z); if (l < d) { d = l; k = i; } }); if (from >= 0) this.slots[from] = 0; if (k >= 0) { const o = this.slots[k]; if (o && from >= 0) this.slots[from] = o; this.slots[k] = n; this.click(); } this.tell(); }
  auto() { this.slots = this.mod.rack(Math.floor(Math.random() * 1e6)).filter((b) => b.n).sort((a, b) => a.x - b.x > 0.01 ? 1 : b.x - a.x > 0.01 ? -1 : a.z - b.z).map((b) => b.n); this.click(0.4); this.tell(); }
  private why() { const left = this.slots.filter((n) => !n).length; return left ? `Faltam ${left} de ${this.slots.length}. Clique numa bola ou arraste.` : this.mod.hand!.check(this.slots); }
  private tell() { const w = this.why(); this.msg.textContent = w ?? 'Montagem válida.'; if (this.go) this.go.disabled = !!w; }
  done() { if (this.lift >= 0 || this.why()) return; this.lift = 0; if (this.go) this.go.disabled = true; sound.play('arrasta', this.spot, 0.5, 1.1, 'passos'); }
  private close() { this.on = false; this.held = -1; this.clear(); const p = this.a.player; p.freeCam = false; p.reach = null; p.gesture = undefined; const s = this.a.session; if (s?.m && !s.simulating && this.lift < 0) this.a.world.setBalls(s.m.g.balls); }
  update(dt: number) {
    if (!this.on) return; const s = this.a.session, w = this.a.world, y = w.H + w.spec.ballRadius, p = this.a.player; if (!this.bar?.isConnected || !this.can()) { if (this.lift < 0 || !this.can()) this.lift = -1; this.close(); if (this.a.sc.name === 'montagem') this.a.walk(); return; }
    if (s!.kind === 'local' && s!.deadline) s!.deadline += dt * 1000; const k = 1 - Math.exp(-14 * dt);
    for (const [n, q] of this.pos) { const i = this.slots.indexOf(n), t = this.held === n && this.moved >= 6 ? { x: this.hand.x, z: this.hand.z } : i >= 0 ? this.at[i] : this.loose.get(n)!, up = this.held === n && this.moved >= 6 ? 0.03 : Math.min(0.03, Math.hypot(t.x - q.x, t.z - q.z) * 0.4); const ox = q.x, oz = q.z; q.x += (t.x - q.x) * k; q.z += (t.z - q.z) * k; q.y = y + up; const m = w.balls.mesh.get(n)!; m.visible = true; m.position.copy(q); const dx = q.x - ox, dz = q.z - oz, l = Math.hypot(dx, dz); if (l > 1e-5) m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(dz / l, 0, -dx / l), l / w.spec.ballRadius)); }
    w.balls.sync(); p.gesture = 'mexer'; p.reach = this.held >= 0 ? this.hand.clone() : this.spot;
    const c = w.eng.cam, S = w.spec, eye = V(S.footX + 0.46, w.H + 0.60, 0), q0 = c.quaternion.clone(), z = 1 - Math.exp(-7 * dt), at = c.position.clone().lerp(eye, z); c.position.copy(eye); c.lookAt(S.footX + 0.005, w.H, 0); q0.slerp(c.quaternion, z); c.position.copy(at); c.quaternion.copy(q0); if (Math.abs(c.fov - 50) > 0.05) { c.fov += (50 - c.fov) * z; c.updateProjectionMatrix(); }
    if (this.lift >= 0) { this.lift += dt; if (this.frame) { this.frame.position.y = w.H + Math.max(0, this.lift - 0.15) * 0.45; this.frame.position.x = Math.max(0, this.lift - 0.45) * 0.5; } if (this.lift > 0.95) { const e = s!.rack([...this.slots]); if (e) { this.a.hud.toast(e); this.lift = -1; } this.close(); this.lift = -1; this.a.walk(); } }
  }
  veil() { if (!this.on) return; const m = this.a.world.actors.get(this.a.session?.me ?? -1); if (m) { m.av.group.visible = false; m.cue.visible = m.bottle.visible = false; if (m.box) m.box.visible = false; } }
  unveil() { const m = this.a.world.actors.get(this.a.session?.me ?? -1); if (m && !this.on) m.av.group.visible = true; }
}
