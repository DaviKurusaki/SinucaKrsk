/** Escrever na lousa e jogar na máquina de pelúcias: a câmera vai até o móvel e o mouse fica livre. */
import * as THREE from 'three';
import { MAX_STROKES, type Stroke } from '@krsk/protocol';
import { db, save } from '../core/store.ts';
import { sound } from '../core/audio.ts';
import { h } from '../ui/dom.ts';
import { CLAW, INKS, PETS, type Garra, type Quadro } from '../render/moveis.ts';
import type { App } from '../main.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp;
const key = (room: number) => `sinucakrsk-quadro-${room}`;
const btn = (t: string, f: () => void, cls = '', a: Record<string, unknown> = {}) => h('button', { class: cls, onclick: f, ...a }, t);
/** O próprio corpo sai da frente da câmera; os outros continuam vendo. */
function hide(a: App, on: boolean) { const m = a.world.actors.get(a.session?.me ?? -1); if (!m) return; m.av.group.visible = !on; for (const o of [m.cue, m.bottle]) if (on) o.visible = false; }
/** Aproxima a câmera de um ponto, de frente. */
function zoom(a: App, at: THREE.Vector3, yaw: number, d: number, up: number, dt: number, fov = 50) { const c = a.world.eng.cam, k = 1 - Math.exp(-7 * dt), p = at.clone().add(V(Math.sin(yaw) * d, up, Math.cos(yaw) * d)), q = c.quaternion.clone(); c.position.lerp(p, k); const f = c.position.clone(); c.position.copy(p); c.lookAt(at); q.slerp(c.quaternion, k); c.position.copy(f); c.quaternion.copy(q); if (Math.abs(c.fov - fov) > 0.05) { c.fov += (fov - c.fov) * k; c.updateProjectionMatrix(); } }

export class Lousa {
  on = false; color = 1; private a: App; private cur: Stroke | null = null; private bar: HTMLElement | null = null; private ray = new THREE.Raycaster(); private at = 0; private lastQ: Quadro | null = null;
  constructor(a: App) {
    this.a = a; const el = a.world.eng.r.domElement, pt = (e: PointerEvent) => { const c = a.world.eng.cam, r = el.getBoundingClientRect(); c.updateMatrixWorld(); this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2), c); return this.q.hit(this.ray); };
    el.addEventListener('pointerdown', (e) => { if (!this.on || e.button) return; const p = pt(e); if (!p) return; el.setPointerCapture(e.pointerId); this.cur = { c: this.color, p: [...p] }; this.q.live(this.cur, 0); this.hand(p); this.scratch(); });
    el.addEventListener('pointermove', (e) => { if (!this.on) return; const p = pt(e); if (!p) return; this.hand(p); if (!this.cur) return; const l = this.cur.p, n = l.length; if (Math.hypot(p[0] - l[n - 2], p[1] - l[n - 1]) < 4) return; l.push(...p); this.q.live(this.cur, n); this.scratch(); if (l.length >= 298) { this.commit(); this.cur = { c: this.color, p: [...p] }; } });
    const up = () => this.commit(); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); addEventListener('keydown', (e) => { if (this.on && e.code === 'Escape') this.a.walk(); });
  }
  private get q() { return this.a.world.moveis.quadro; }
  private hand(p: [number, number]) { this.a.player.reach = this.q.point(p[0], p[1]); }
  private scratch() { const t = performance.now(); if (t - this.at < 95) return; this.at = t; sound.play('risco', this.q.pos, 0.35, this.color ? 1 : 0.6, 'passos', this.color ? 20000 : 1500); }
  private commit() { const s = this.cur; this.cur = null; if (!s) return; this.q.strokes.push(s); this.trim(); this.a.session?.draw(s); this.keep(); }
  private trim() { const q = this.q; if (q.strokes.length > MAX_STROKES) q.set(q.strokes.slice(-MAX_STROKES)); }
  private keep() { if (this.a.net_) return; try { localStorage.setItem(key(this.a.world.room.id), JSON.stringify(this.q.strokes)); } catch { /* sem espaço: fica só nesta visita */ } }
  /** O salão acabou de ser montado: volta o que estava escrito. Online vale o quadro da sala. */
  sync(force = false) { const q = this.a.world.moveis?.quadro; if (!q || (q === this.lastQ && !force)) return; this.lastQ = q; const n = this.a.net_; if (n) return q.set(n.strokes); try { const l = JSON.parse(localStorage.getItem(key(this.a.world.room.id)) ?? '[]') as Stroke[]; if (Array.isArray(l)) q.set(l.filter((s) => s && s.c >= 0 && s.c < INKS.length && Array.isArray(s.p) && s.p.every((v) => typeof v === 'number')).slice(-MAX_STROKES)); } catch { /* guardado com defeito: começa limpo */ } }
  hear(l: Stroke[], all: boolean) { if (all) this.q.set(l); else for (const s of l) this.q.add(s); this.trim(); }
  wipe() { this.q.set([]); this.a.session?.draw(); this.keep(); sound.play('pano-seco', this.q.pos, 0.8, 1, 'passos'); }
  open() {
    const p = this.a.player, q = this.q; p.pos.copy(q.stand); p.vel.set(0, 0, 0); p.yaw = q.yaw + Math.PI; p.crouch = 0; p.reach = q.pos.clone(); p.gesture = 'mexer'; p.freeCam = true; const draw = () => { const b = h('div', { class: 'live quadro' }, ...INKS.map((c, i) => btn(i ? '' : 'Apagador', () => { this.color = i; draw(); }, i ? 'tinta' + (this.color === i ? ' on' : '') : this.color ? '' : 'on', { 'aria-label': i ? `Giz ${['', 'branco', 'amarelo', 'rosa', 'azul', 'verde'][i]}` : 'Apagador', style: i ? `background:${c}` : '' })), btn('Limpar tudo', () => this.wipe()), btn('Pronto', () => this.a.walk(), 'main')); this.a.sc.show('quadro', b); this.bar = b; }; this.on = true; draw();
  }
  veil() { if (this.on) hide(this.a, true); }
  /** Fecha quando a barra sai da tela, por qualquer caminho. */
  update(dt: number) { if (!this.on) return; const p = this.a.player; if (!this.bar?.isConnected) { this.commit(); this.on = false; p.freeCam = false; p.reach = null; p.gesture = undefined; hide(this.a, false); return; } p.gesture = 'mexer'; zoom(this.a, this.q.pos, this.q.yaw, 1.02, 0.1, dt); }
}

type Phase = 'livre' | 'desce' | 'fecha' | 'sobe' | 'volta' | 'solta' | 'fim';
export class Pelucia {
  on = false; private a: App; private keys = new Set<string>(); private ph: Phase = 'fim'; private t = 0; private left = 0; private got: Garra['pets'][number] | null = null; private slip = 9; private bar: HTMLElement | null = null; private msg = h('span'); private hum = 0; private fall: { m: THREE.Mesh; v: number; won: boolean; pet: Garra['pets'][number] } | null = null; /** Sorte da garra, trocável no teste. */ luck = Math.random;
  constructor(a: App) { this.a = a; const K = (e: KeyboardEvent, d: boolean) => { if (!this.on) return; const c = e.code; if (c === 'Escape' && d) return this.a.walk(); if (!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Enter'].includes(c)) return; e.preventDefault(); if (d) { this.keys.add(c); if (!e.repeat && (c === 'Space' || c === 'Enter')) this.press(); } else this.keys.delete(c); }; addEventListener('keydown', (e) => K(e, true)); addEventListener('keyup', (e) => K(e, false)); }
  veil() { if (this.on) hide(this.a, true); }
  private get g() { return this.a.world.moveis.garra; }
  private say(s: string) { this.msg.textContent = s; }
  open() { const p = this.a.player, g = this.g; p.pos.copy(g.stand); p.vel.set(0, 0, 0); p.yaw = g.yaw + Math.PI; p.crouch = 0; p.freeCam = true; this.on = true; this.keys.clear(); const hold = (t: string, c: string, l: string) => h('button', { 'aria-label': l, onpointerdown: () => this.keys.add(c), onpointerup: () => this.keys.delete(c), onpointerleave: () => this.keys.delete(c) }, t); const b = h('div', { class: 'live quadro' }, hold('←', 'KeyA', 'Garra para a esquerda'), hold('↑', 'KeyW', 'Garra para o fundo'), hold('↓', 'KeyS', 'Garra para a frente'), hold('→', 'KeyD', 'Garra para a direita'), btn('Descer a garra', () => this.press(), 'main'), btn('Sair', () => this.a.walk()), this.msg); this.a.sc.show('garra', b); (document.activeElement as HTMLElement | null)?.blur(); this.bar = b; this.start(); }
  private start() { const g = this.g; if (g.pets.length < 4) g.stock(); this.ph = 'livre'; this.t = 0; this.left = 25; g.x = CLAW.hole.x; g.z = CLAW.hole.z; g.y = CLAW.top; g.grip = 0; this.got = null; this.say(`Mova a garra e solte com Espaço. Coleção: ${PETS.filter((_, i) => db.prog.pets[i]).length} de ${PETS.length}.`); }
  press() { if (this.ph === 'livre') { this.ph = 'desce'; this.t = 0; } else if (this.ph === 'fim') this.start(); }
  update(dt: number) {
    const g = this.g; if (!this.on) { g.pose(performance.now() / 1000); return; } const p = this.a.player; if (!this.bar?.isConnected) { this.on = false; p.freeCam = false; p.reach = null; p.gesture = undefined; hide(this.a, false); if (this.got) { this.got.m.position.y = CLAW.floor - 0.02; this.got = null; } if (this.fall) { this.fall.m.position.y = CLAW.floor - 0.02; if (this.fall.won) this.fall.m.removeFromParent(); this.fall = null; } return; }
    p.gesture = 'mexer'; p.reach = g.group.localToWorld(V(-0.14, 0.96, 0.44)); zoom(this.a, g.group.localToWorld(V(0, 1.07, 0)), g.yaw, 1.2, 0.42, dt, 48); this.t += dt; const K = this.keys, H = CLAW.half, bottom = CLAW.floor + 0.10, go = (v: number, to: number, s: number) => (Math.abs(to - v) < s * dt ? to : v + Math.sign(to - v) * s * dt);
    let moving = false;
    if (this.ph === 'livre') { const dx = (K.has('KeyD') || K.has('ArrowRight') ? 1 : 0) - (K.has('KeyA') || K.has('ArrowLeft') ? 1 : 0), dz = (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0) - (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0); moving = !!(dx || dz); g.x = clamp(g.x + dx * 0.17 * dt, -H, H); g.z = clamp(g.z + dz * 0.17 * dt, -H, H); if ((this.left -= dt) <= 0) this.press(); }
    else if (this.ph === 'desce') { moving = true; g.y = go(g.y, bottom, 0.33); if (g.y === bottom) { this.ph = 'fecha'; this.t = 0; } }
    else if (this.ph === 'fecha') { g.grip = Math.min(1, this.t / 0.5); if (this.t > 0.6) { const n = g.pets.map((q) => ({ q, d: Math.hypot(q.x - g.x, q.z - g.z) })).sort((a, b) => a.d - b.d)[0]; /* bem centrado quase sempre segura; na beirada escorrega no caminho */ if (n && n.d < 0.075) { this.got = n.q; const ok = this.luck() < (n.d < 0.03 ? 0.85 : n.d < 0.05 ? 0.55 : 0.2); this.slip = ok ? 9 : 0.35 + this.luck() * 1.6; } this.ph = 'sobe'; this.t = 0; } }
    else if (this.ph === 'sobe') { moving = true; g.y = go(g.y, CLAW.top, 0.3); if (g.y === CLAW.top) this.ph = 'volta'; }
    else if (this.ph === 'volta') { moving = true; g.x = go(g.x, CLAW.hole.x, 0.22); g.z = go(g.z, CLAW.hole.z, 0.22); if (g.x === CLAW.hole.x && g.z === CLAW.hole.z) { this.ph = 'solta'; this.t = 0; } }
    else if (this.ph === 'solta') { g.grip = Math.max(0, 1 - this.t / 0.35); if (this.got) this.release(true); if (this.t > 0.9 && !this.fall) { this.ph = 'fim'; if (!this.msg.textContent?.startsWith('Pegou')) this.say('Quase! Aperte Espaço para tentar de novo.'); } }
    if (this.got && (this.ph === 'sobe' || this.ph === 'volta')) { this.slip -= dt; const m = this.got.m; m.position.set(g.x, g.y - 0.145, g.z); m.rotation.z = Math.sin(this.t * 5) * 0.09; if (this.slip <= 0) { this.release(false); this.say('Escorregou!'); } }
    if (this.fall) { const f = this.fall; f.v -= 9.8 * dt; f.m.position.y += f.v * dt; const floor = f.won ? 0.6 : CLAW.floor - 0.02; if (f.m.position.y <= floor) { f.m.position.y = floor; f.m.rotation.z = 0; sound.play('pano', g.pos, 0.6, 1.2, 'passos'); if (f.won) { g.pets = g.pets.filter((q) => q !== f.pet); f.m.removeFromParent(); const k = f.pet.k; db.prog.pets[k] = (db.prog.pets[k] ?? 0) + 1; for (let i = 0; i < PETS.length; i++) db.prog.pets[i] ??= 0; save(); this.say(`Pegou: ${PETS[k]}! Coleção: ${PETS.filter((_, i) => db.prog.pets[i]).length} de ${PETS.length}. Espaço joga de novo.`); sound.play('premio', g.pos, 0.7, 1, 'ambiente'); } else { f.pet.x = f.m.position.x; f.pet.z = f.m.position.z; } this.fall = null; } }
    if (moving && (this.hum -= dt) <= 0) { this.hum = 0.42; sound.play('garra', g.pos, 0.16, this.ph === 'livre' ? 1 : 0.85, 'ambiente', 1400); } g.pose(performance.now() / 1000, true);
  }
  private release(won: boolean) { const q = this.got!; this.got = null; this.fall = { m: q.m, v: 0, won, pet: q }; }
}
