/** Corpo em primeira pessoa: caminhada, assento, mira, gesto de tacada. Entradas independentes dos FPS. */
import * as THREE from 'three';
import { MAX_ELEV, STEEP_ELEV, minElevation, type BallPos } from '@krsk/physics';
import { ACTS, stance, type AimLine } from '../render/avatar.ts';
import { DANCES, type Pose, type BodyState } from '@krsk/protocol';
import { db, type KeyName } from '../core/store.ts';
import { sound } from '../core/audio.ts';
import type { World } from './world.ts';
import type { Seat } from '../render/rooms.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp;
/** Inclinações prontas: salto e massé. */
export const SALTO = 0.62, MASSE = 1.22;
const DANCING = new Set<string>(DANCES);
export interface PlayerHooks { strike(force: number): void; canAim(): string | null; balls(): BallPos[]; interact(): void; key(k: KeyName): void; click(down: boolean): boolean; uiOpen(): boolean; wheel(d: number): void; hint(s: string): void; locked(on: boolean): void }
/** Gesto com objeto em andamento: efeitos em instantes marcados, para onde a câmera olha e o que acontece no fim. */
export interface Act { g: keyof typeof ACTS; t: number; marks: [number, () => void][]; focus?: () => THREE.Vector3; /** Ponto que a mão alcança. */ at?: THREE.Vector3; stand?: THREE.Vector3; face?: number; move?: boolean; end?: () => void }
export class Player {
  act: Act | null = null; private focusK = 0; private focusAt = V(); chalkColor = 0; bottle: Pose['b'] | null = null; /** Tontura (0 a 1) e o que mais vai na pose. */ drunk = 0; espeto = false; /** Taco guardado no estojo. */ cased = false; grill: Pose['q'] | undefined; /** Pod fora do bolso, como vai na pose. */ vape: Pose['v']; private swayAt = 0; private swayT = 0;
  pos = V(-2.6, 0, 1.9); yaw = 2.2; pitch = -0.1; vel = V(); crouch = 0; state: BodyState = 'livre'; seat: Seat | null = null; aim: { dir: number; elev: number; ox: number; oy: number; pull: number; eye: number } = { dir: 0, elev: 0.03, ox: 0, oy: 0, pull: 0.05, eye: 0.2 };
  keys = new Set<string>(); private charge = 0; private maxPull = 0; private hist: { t: number; p: number }[] = []; private follow = 0; private bob = 0; private stepD = 0; camPos = V(-2.6, 1.65, 1.9); private camF = 1; gesture: Pose['g'] | undefined; private gestT = 0; fallback = false; private btn = 0; force = 0; lastForce = 0.45; spinMode = false; H: PlayerHooks; w: World; enabled = false; freeCam = false; minEl = 0.02;
  constructor(w: World, h: PlayerHooks, el: HTMLElement) {
    this.w = w; this.H = h; const cv = el;
    addEventListener('keydown', (e) => { if (!this.enabled || h.uiOpen() || (e.target as HTMLElement).tagName === 'INPUT') return; const K = db.set.keys, n = (Object.keys(K) as KeyName[]).find((k) => K[k] === e.code); if (!n) return; e.preventDefault(); if (e.repeat) return; this.keys.add(n); this.press(n); });
    addEventListener('keyup', (e) => { const K = db.set.keys, n = (Object.keys(K) as KeyName[]).find((k) => K[k] === e.code); if (n) { this.keys.delete(n); if (n === 'efeito') this.spinMode = false; if (n === 'placar') h.key('placar'); } });
    cv.addEventListener('mousedown', (e) => { if (!this.enabled || h.uiOpen()) return; sound.unlock(); if (!this.locked && !this.fallback) { this.lock(cv); return; } this.btn |= 1 << e.button; if (e.button === 2) { this.toggleAim(); return; } if (e.button !== 0) return; if (this.state === 'mirando') { this.state = 'preparando'; this.charge = 0; this.maxPull = this.aim.pull; this.hist = []; } else h.click(true); });
    addEventListener('mouseup', (e) => { this.btn &= ~(1 << e.button); if (e.button !== 0) return; if (this.state === 'preparando' && !this.remote) { if (db.set.hold && this.charge > 0.03) this.hit(this.charge); else this.cancel(); } else if (this.enabled) h.click(false); });
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('mousemove', (e) => { if (this.enabled && !h.uiOpen() && (this.locked || this.fallback)) this.mouse(e.movementX, e.movementY, e.timeStamp); });
    cv.addEventListener('wheel', (e) => { if (!this.enabled || h.uiOpen()) return; e.preventDefault(); if (!this.aiming) h.wheel(Math.sign(e.deltaY)); else if (this.state !== 'golpeando') this.aim.elev = clamp(this.aim.elev - Math.sign(e.deltaY) * (this.keys.has('fino') ? 0.006 : 0.02), this.minEl, STEEP_ELEV); }, { passive: false });
    document.addEventListener('pointerlockchange', () => { if (this.locked) { this.fallback = false; if (h.uiOpen() || !this.enabled) document.exitPointerLock(); } else { this.cancel(); this.keys.clear(); } h.locked(this.locked); });
    document.addEventListener('pointerlockerror', () => { this.fallback = true; h.hint('O navegador não capturou o mouse. Arraste para olhar.'); h.locked(true); });
    addEventListener('blur', () => { this.cancel(); this.keys.clear(); this.btn = 0; });
  }
  get locked() { return !!document.pointerLockElement; }
  get aiming() { return ['alinhando', 'mirando', 'preparando', 'golpeando', 'recuperando'].includes(this.state); }
  lock(el: HTMLElement) { try { const p = el.requestPointerLock({ unadjustedMovement: true } as PointerLockOptions) as unknown as Promise<void> | undefined; p?.catch?.(() => { try { void (el.requestPointerLock() as unknown as Promise<void> | undefined)?.catch?.(() => { this.fallback = true; this.H.locked(true); }); } catch { this.fallback = true; } }); } catch { this.fallback = true; } }
  private press(n: KeyName) {
    if (n === 'mira') return this.toggleAim(); if (n === 'agachar') { if (this.w.cad.mine >= 0) return; if (this.state === 'livre') this.crouch = this.crouch > 0.5 ? 0 : 1; else if (this.state === 'mirando') this.raise(); return; }
    if (n === 'interagir') { if (this.state === 'sentado') return this.stand(); if (!this.aiming) this.H.interact(); return; } if (n === 'efeito') { this.spinMode = this.state === 'mirando'; return; }
    if (['frente', 'tras', 'esquerda', 'direita'].includes(n)) { if (this.state === 'sentado') this.stand(); if (this.state === 'recuperando') this.leave(); return; }
    this.H.key(n);
  }
  /** Levanta o taco em três posições: normal, saltada e em pé, para o massé. A roda ajusta o resto. */
  private raise() { const e = this.aim.elev, to = e < SALTO - 0.02 ? SALTO : e < MASSE - 0.02 ? MASSE : this.minEl; this.aim.elev = Math.max(this.minEl, to); this.H.hint(to === SALTO ? 'Tacada saltada: bata firme no centro e a branca pula. Forte demais, ela sai da mesa.' : to === MASSE ? 'Massé: taco em pé. Escolha efeito de lado e a branca faz a curva.' : 'Taco baixo de novo.'); }
  gest(g: NonNullable<Pose['g']>, d = 2.4) { if (this.aiming || this.act || this.w.cad.mine >= 0) return; this.gesture = g; this.gestT = d; }
  start(g: Act['g'], o: Omit<Act, 'g' | 't'>) { this.act = { g, t: 0, ...o, marks: [...o.marks] }; this.gesture = g; this.gestT = 99; if (!o.move) { this.vel.set(0, 0, 0); this.bob = 0; } }
  stopAct() { if (!this.act) return; this.act = null; this.gesture = undefined; }
  private runAct(dt: number) {
    const a = this.act; if (!a) return; a.t += dt; while (this.act === a && a.marks.length && a.marks[0][0] <= a.t) a.marks.shift()![1](); const k = 1 - Math.exp(-7 * dt);
    if (a.stand) { this.pos.x += (a.stand.x - this.pos.x) * k; this.pos.z += (a.stand.z - this.pos.z) * k; } if (a.face !== undefined) this.yaw += ((((a.face - this.yaw) % 6.28318) + 9.42478) % 6.28318 - 3.14159) * k;
    if (a.g === 'escorregar') { this.pos.addScaledVector(this.slide, dt); this.slide.multiplyScalar(Math.exp(-3.4 * dt)); this.collide(); }
    if (this.act === a && a.t >= ACTS[a.g].dur) { this.stopAct(); a.end?.(); }
  }
  stand() { if (!this.seat) return; this.stopAct(); const s = this.seat; this.pos.copy(this.w.cad.exit(s.x, s.z, s.yaw)); this.seat = null; this.state = 'livre'; this.camF = 0; }
  sit(s: Seat) { this.seat = s; this.state = 'sentado'; this.pos.set(s.x, s.y - 0.5, s.z); this.yaw = s.yaw; this.pitch = 0; this.vel.set(0, 0, 0); this.camF = 0; }
  private slide = V(); private slipAt = 0;
  /** Correu na poça: os pés vão na frente, o corpo fica, e o que estava na mão voa. */
  slip(drop: () => void) { if (this.state !== 'livre' || this.act || this.swayT < this.slipAt) return false; this.slide.copy(this.vel); this.w.cad.release(); this.crouch = 0; const at = () => this.pos.clone(); sound.play('escorrega', at(), 0.8, 1, 'passos'); this.start('escorregar', { marks: [[0.14, drop], [0.42, () => sound.play('tombo', at(), 1, 1, 'passos')]], end: () => { this.slipAt = this.swayT + 2.5; } }); return true; }
  toggleAim() {
    if (this.act) return this.H.hint('Termine o que está fazendo antes de mirar.');
    if (this.state === 'preparando') return this.cancel(); if (this.aiming && this.state !== 'recuperando') return this.leave();
    const no = this.H.canAim(); if (no) { this.H.hint(no); return; } const c = this.H.balls()[0], S = this.w.spec; let dir = Math.atan2(c.z - this.pos.z, c.x - this.pos.x); if (this.state === 'recuperando') dir = this.aim.dir;
    if (!db.set.approach && this.state !== 'recuperando') { const st = stance(S, { x: c.x, z: c.z, dir }, db.set.lefty); if (st.hips.distanceTo(V(this.pos.x, 0, this.pos.z)) > 1.0) { this.H.hint('Chegue mais perto: caminhe até ficar atrás da branca.'); return; } }
    if (minElevation(S, this.H.balls(), dir) > MAX_ELEV) { let ok = false; for (let k = 1; k < 60 && !ok; k++) for (const s of [1, -1]) if (minElevation(S, this.H.balls(), dir + s * k * 0.05) <= MAX_ELEV) { dir += s * k * 0.05; ok = true; break; } if (!ok) { this.H.hint('Não há espaço para o taco.'); return; } }
    this.seat = null; this.aim = { dir, elev: 0.03, ox: 0, oy: 0, pull: 0.05, eye: this.aim.eye }; this.state = 'alinhando'; this.camF = 0; this.crouch = 0; this.gesture = undefined; this.alignT = 0; this.swayAt = 0;
  }
  leave() { if (!this.aiming) return; const c = this.H.balls()[0], st = stance(this.w.spec, { x: c?.x ?? 0, z: c?.z ?? 0, dir: this.aim.dir }, db.set.lefty); if (this.state !== 'recuperando') this.pos.set(st.hips.x, 0, st.hips.z); this.pos.y = 0; this.yaw = Math.atan2(Math.cos(this.aim.dir), Math.sin(this.aim.dir)); this.pitch = -0.35; this.state = 'livre'; this.spinMode = false; this.camF = 0; this.force = 0; }
  cancel() { this.remote = false; if (this.state !== 'preparando') return; this.state = 'mirando'; this.force = 0; this.charge = 0; this.hist = []; }
  private mouse(dx: number, dy: number, t: number) {
    if (Math.abs(dx) > 400 || Math.abs(dy) > 400) return; // salto espúrio de alguns navegadores
    const s = db.set, iy = s.invertY ? -1 : 1;
    if (this.state === 'preparando') { if (s.hold || this.remote) return; const a = this.aim, prev = a.pull; a.pull = clamp(a.pull + dy * 0.00075 * s.sensAim, -0.02, 0.30); this.maxPull = Math.max(this.maxPull, a.pull); this.hist.push({ t, p: a.pull }); while (this.hist.length > 2 && t - this.hist[0].t > 55) this.hist.shift(); const h = this.hist[0], v = Math.max(0, (h.p - a.pull) / Math.max(0.008, (t - h.t) / 1000)); this.force = this.power(v); if (prev > 0 && a.pull <= 0) { if (this.maxPull > 0.07 && v > 0.04) this.hit(this.force); else a.pull = 0.005; } return; }
    if (this.state === 'mirando') { if (this.spinMode) { this.aim.ox = this.aim.ox + dx * 0.0022; this.aim.oy = this.aim.oy - dy * 0.0022; const l = Math.hypot(this.aim.ox, this.aim.oy); if (l > 0.7) { this.aim.ox *= 0.7 / l; this.aim.oy *= 0.7 / l; } return; } this.aim.dir += dx * (this.keys.has('fino') ? 0.00008 : 0.0009) * s.sensAim; if (this.aim.dir > Math.PI) this.aim.dir -= 2 * Math.PI; if (this.aim.dir < -Math.PI) this.aim.dir += 2 * Math.PI; this.aim.eye = clamp(this.aim.eye - dy * iy * (this.keys.has('fino') ? 0.0001 : 0.0005), 0.10, 0.62); return; }
    if (this.fallback && !this.locked && !this.btn) return; this.yaw -= dx * 0.0021 * s.sens; this.pitch = clamp(this.pitch - dy * 0.0021 * s.sens * iy, -1.45, 1.45);
  }
  /** Velocidade filtrada do gesto e recuo viram força, com teto. */
  private power(v: number) { return clamp(Math.pow(v / 1.9, 1.15), 0.02, 1) * clamp((this.maxPull + 0.03) / 0.22, 0.12, 1); }
  hit(f: number) { this.force = this.lastForce = clamp(f, 0.02, 1); this.state = 'golpeando'; this.follow = 0; this.aim.pull = 0; this.H.strike(this.force); }
  // ---- celular como taco ----
  /** Preparação comandada pelo celular: o modo de segurar para carregar não entra. */ remote = false;
  nudge(dx: number, dy: number) { if (this.state === 'mirando' && !this.H.uiOpen()) this.mouse(clamp(dx, -200, 200), clamp(dy, -200, 200), performance.now()); }
  setSpin(ox: number, oy: number) { if (this.state !== 'mirando') return; const l = Math.max(1, Math.hypot(ox, oy) / 0.7); this.aim.ox = ox / l; this.aim.oy = oy / l; }
  draw(p: number | null) { if (this.H.uiOpen()) return; if (p === null) { if (this.remote) { this.remote = false; this.cancel(); } return; } if (this.state === 'mirando') { this.state = 'preparando'; this.remote = true; this.charge = 0; } if (this.remote && this.state === 'preparando') { this.aim.pull = clamp(p, 0, 0.3); this.maxPull = Math.max(this.maxPull, this.aim.pull); } }
  shootRemote(f: number) { if (this.H.uiOpen() || !['mirando', 'preparando'].includes(this.state)) return false; this.remote = false; this.hit(f); return true; }
  /** O árbitro ou o servidor recusou: volta à mira. */
  rejected() { if (this.aiming) { this.state = 'mirando'; this.aim.pull = 0.05; } }
  /** Onde a mão mexe agora: no gesto em andamento ou na lousa. */ reach: THREE.Vector3 | null = null; get at() { return this.act?.at ?? this.reach; }
  aimLine(): AimLine | null { const c = this.struck ?? this.H.balls()[0]; if (!this.aiming || !c) return null; return { cue: V(c.x, this.w.H + this.w.spec.ballRadius, c.z), dir: this.aim.dir, elev: this.aim.elev, pull: this.aim.pull, ox: this.aim.ox, oy: this.aim.oy, rest: false }; }
  struck: { x: number; z: number } | null = null;
  pose(): Pose { const a = this.aimLine(), r = (n: number) => Math.round(n * 1000) / 1000; return { s: this.state, x: r(this.pos.x), y: r(this.pos.y), z: r(this.pos.z), yaw: r(((this.yaw % 6.28318) + 6.28318) % 6.28318), pitch: r(-this.pitch), crouch: r(this.crouch), sp: r(Math.min(6, Math.hypot(this.vel.x, this.vel.z))), ...(a && { aim: { x: r(a.cue.x), z: r(a.cue.z), dir: r(a.dir), elev: r(a.elev), pull: r(clamp(a.pull, -0.2, 0.6)), ox: r(a.ox), oy: r(a.oy), rest: false } }), ...(this.gesture && { g: this.gesture }), ...(this.gesture === 'giz' && { k: this.chalkColor }), ...(this.gesture === 'comer' && this.espeto && { c: true }), ...(this.cased && { e: true }), ...(this.drunk > 0.02 && { d: r(this.drunk) }), ...(this.grill && { q: this.grill }), ...(this.vape && { v: this.vape }), ...(this.bottle && { b: { k: this.bottle.k, f: r(Math.max(0, this.bottle.f)) } }), ...(this.at && this.gesture && { r: { x: r(this.at.x), y: r(this.at.y), z: r(this.at.z) } }), ...(db.set.lefty && { l: true }) }; }
  private tilt = 0; private crK = 0; private alignT = 0;
  update(dt: number) {
    const s = db.set, cam = this.w.eng.cam, w = this.w; if (this.gesture && (this.gestT -= dt) <= 0) this.gesture = undefined; this.crK += (this.crouch - this.crK) * (1 - Math.exp(-9 * dt));
    this.runAct(dt); if (this.state === 'livre' && (!this.act || this.act.move)) this.walk(dt);
    if (DANCING.has(this.gesture ?? '') && Math.hypot(this.vel.x, this.vel.z) > 0.5) this.gesture = undefined; this.swayT += dt;
    if (this.aiming) {
      // depois de algumas cervejas a mira passeia sozinha; o ajuste fino segura a mão
      if (this.state === 'mirando' || this.state === 'preparando') { const t = this.swayT, k = this.drunk * (this.keys.has('fino') ? 0.5 : 1) * 0.65, w = k * 0.016 * (0.62 * Math.sin(t * 1.15) + 0.38 * Math.sin(t * 2.37 + 1)); this.aim.dir += w - this.swayAt; this.swayAt = w; }
      if (this.state === 'alinhando' && (this.alignT += dt) > 0.28) this.state = 'mirando';
      const K = this.keys; if (this.state === 'mirando') { this.aim.eye = clamp(this.aim.eye + ((K.has('frente') ? -1 : 0) + (K.has('tras') ? 1 : 0)) * dt * 0.35, 0.10, 0.62); this.aim.dir += ((K.has('direita') ? 1 : 0) - (K.has('esquerda') ? 1 : 0)) * dt * (K.has('fino') ? 0.02 : 0.35); this.minEl = Math.min(STEEP_ELEV, minElevation(w.spec, this.H.balls(), this.aim.dir, this.aim.oy)); this.aim.elev = Math.max(this.aim.elev, this.minEl); if (this.aim.elev > this.minEl + 0.0001 && this.aim.elev < 0.09) this.aim.elev = Math.max(this.minEl, 0.03); this.aim.pull += (0.05 - this.aim.pull) * (1 - Math.exp(-12 * dt)); }
      if (this.state === 'preparando' && s.hold && !this.remote) { this.charge = Math.min(1, this.charge + dt / 1.5); this.force = this.charge; this.aim.pull = 0.05 + 0.23 * this.charge; }
      if (this.state === 'golpeando') { this.follow += dt; this.aim.pull = -0.16 * Math.min(1, this.follow / 0.09); if (this.follow > 0.45) { this.state = 'recuperando'; const l = this.aimLine(); if (l) { const st = stance(w.spec, { x: l.cue.x, z: l.cue.z, dir: l.dir }, s.lefty); this.pos.set(st.hips.x, 0, st.hips.z); } this.yaw = Math.atan2(Math.cos(this.aim.dir), Math.sin(this.aim.dir)); this.pitch = -0.22; this.camF = 0; } }
    }
    if (this.freeCam) return;
    // câmera
    const want = V(), look = V(); let fov = s.fov, k = 60; const l = this.state !== 'recuperando' ? this.aimLine() : null;
    if (l) { const st = stance(w.spec, { x: l.cue.x, z: l.cue.z, dir: l.dir }, s.lefty), back = st.rest ? 0.86 : clamp(st.s - 0.40, 0.54, 0.70), h = this.aim.eye + (st.rest ? 0.16 : 0) + Math.tan(Math.min(0.75, l.elev)) * back; want.copy(l.cue).addScaledVector(st.d, -back).add(V(0, h, 0)); look.copy(l.cue).addScaledVector(st.d, 0.75); look.y -= 0.02; /* taco em pé: a vista sobe e olha a branca de cima, ao lado do taco */ const up = THREE.MathUtils.smoothstep(l.elev, 0.55, 1.05); if (up > 0) { want.lerp(l.cue.clone().addScaledVector(st.d, -0.40).addScaledVector(st.r, -0.24 * st.side).add(V(0, 0.50 + this.aim.eye * 0.5, 0)), up); look.lerp(l.cue.clone().addScaledVector(st.d, 0.14), up); } fov = Math.min(s.fov, 50); }
    else { const eye = (this.state === 'sentado' ? 1.22 : 1.62 - 0.62 * this.crK) * db.look.height + s.eye, b = s.bob && s.motion ? Math.sin(this.bob * 2) * 0.012 * Math.min(1, this.vel.length() / 1.5) : 0; want.set(this.pos.x, this.pos.y + eye + b, this.pos.z); const f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)); want.addScaledVector(f, this.state === 'sentado' ? 0.12 : 0.07 + (this.state === 'recuperando' ? 0.16 : 0) + 0.10 * this.crK + (this.pitch < -0.5 ? (-this.pitch - 0.5) * 0.16 : 0) + /* o tronco se inclina para alcançar: a cabeça vai junto, senão a vista entra na gola */ (this.act?.g === 'catar' ? 0.42 : this.act?.g === 'apoiar' ? 0.24 : ['pegar', 'churras', 'comer', 'mexer'].includes(this.act?.g ?? '') ? 0.13 : 0) * this.focusK); if (this.act?.g === 'catar') want.y -= 0.22 * this.focusK; if (this.act?.g === 'escorregar') { const t = this.act.t, E = THREE.MathUtils.smoothstep, d = E(t, 0.08, 0.44) * (1 - E(t, 1.45, 2.35)); want.y -= 0.80 * db.look.height * d; want.addScaledVector(f, -0.30 * d); this.tilt = 0.55 * E(t, 0.05, 0.30) * (1 - E(t, 0.45, 1.0)) + 0.05 * Math.sin(t * 9) * d; } else this.tilt = 0; look.copy(want).add(V(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)));
      const a = this.act, late = a ? ACTS[a.g].dur - a.t : 0, on = !!a?.focus && a.t > 0.15 && late > 0.45; if (on) this.focusAt.copy(a.focus!()); this.focusK += ((on ? 1 : 0) - this.focusK) * (1 - Math.exp(-5.5 * dt)); if (this.focusK > 0.004) { look.sub(want).normalize().lerp(this.focusAt.clone().sub(want).normalize(), this.focusK * 0.92).add(want); if (a?.g === 'giz' && s.motion) fov -= 16 * this.focusK; }
      if (a?.g === 'beber') look.y += 0.30 * Math.sin(Math.min(1, a.t / ACTS.beber.dur) * Math.PI); }
    if (this.camF < 1) { this.camF = Math.min(1, this.camF + dt / (s.motion ? 0.42 : 0.08)); k = 10 + 50 * this.camF ** 3; } const f = 1 - Math.exp(-k * dt); this.camPos.lerp(want, this.camF >= 1 ? 1 : f); cam.position.copy(this.camPos);
    if (this.tilt && !l) look.y += this.tilt * 1.6;
    const m = new THREE.Matrix4().lookAt(cam.position, look, V(0, 1, 0)), q = new THREE.Quaternion().setFromRotationMatrix(m); if (this.camF >= 1) cam.quaternion.copy(q); else cam.quaternion.slerp(q, f); if (this.drunk > 0.02 && s.motion && !l) cam.rotateZ(Math.sin(this.swayT * 0.9) * 0.05 * this.drunk); if (Math.abs(cam.fov - fov) > 0.05) { cam.fov += (fov - cam.fov) * (s.motion ? 1 - Math.exp(-9 * dt) : 1); cam.updateProjectionMatrix(); }
  }
  private walk(dt: number) {
    const K = this.keys, f = V(Math.sin(this.yaw), 0, Math.cos(this.yaw)), r = V(-Math.cos(this.yaw), 0, Math.sin(this.yaw)), d = V(); if (K.has('frente')) d.add(f); if (K.has('tras')) d.sub(f); if (K.has('direita')) d.add(r); if (K.has('esquerda')) d.sub(r); if (d.lengthSq()) d.normalize(); const sp = this.w.cad.mine >= 0 ? 1.05 : this.crouch ? 0.9 : K.has('fino') ? 0.8 : 1.9; this.vel.lerp(d.multiplyScalar(sp), 1 - Math.exp(-(d.lengthSq() ? 9 : 12) * dt)); if (this.vel.lengthSq() < 1e-5) this.vel.set(0, 0, 0);
    this.pos.addScaledVector(this.vel, dt); this.collide(); if (this.w.cad.mine >= 0) { this.w.cad.follow(this); this.collide(); this.gesture = 'puxar'; this.gestT = 0.2; } const y = this.w.room.floor(this.pos.x, this.pos.z); this.pos.y += (y - this.pos.y) * (1 - Math.exp(-14 * dt)); const v = Math.hypot(this.vel.x, this.vel.z); this.bob += v * dt * 2.1; this.stepD += v * dt; if (this.stepD > 0.74) { this.stepD = 0; sound.foot(this.pos); }
  }
  private collide() {
    const p = this.pos, R = 0.24, S = this.w.spec, b = this.w.room.bounds, bx = [...this.w.room.boxes, { x0: -S.length / 2 - S.railWidth, x1: S.length / 2 + S.railWidth, z0: -S.width / 2 - S.railWidth, z1: S.width / 2 + S.railWidth }];
    for (let it = 0; it < 3; it++) for (const q of bx) { const cx = clamp(p.x, q.x0, q.x1), cz = clamp(p.z, q.z0, q.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d === 0) { const o = [[p.x - q.x0, -1, 0], [q.x1 - p.x, 1, 0], [p.z - q.z0, 0, -1], [q.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0]; p.x += o[1] * (o[0] + R); p.z += o[2] * (o[0] + R); } else if (d < R) { p.x = cx + (dx / d) * R; p.z = cz + (dz / d) * R; } }
    p.x = clamp(p.x, b.x0, b.x1); p.z = clamp(p.z, b.z0, b.z1);
  }
  /** Ponto do pano sob o centro da tela. */
  cloth(): { x: number; z: number } | null { const c = this.w.eng.cam, d = c.getWorldDirection(V()), y = this.w.H + this.w.spec.ballRadius; if (d.y > -0.01) return null; const t = (y - c.position.y) / d.y, x = c.position.x + d.x * t, z = c.position.z + d.z * t; return t > 0 && t < 5 && Math.abs(x) < this.w.spec.length / 2 && Math.abs(z) < this.w.spec.width / 2 ? { x, z } : null; }
}
