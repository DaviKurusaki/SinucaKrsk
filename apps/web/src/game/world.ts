/** Cena: salão, mesa, bolas, avatares, espelho, linhas de previsão e reprodução das tacadas. */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { TABLES, type BallPos, type SimEvent, type TableId, type Timeline } from '@krsk/physics';
import type { Look, Pose } from '@krsk/protocol';
import { Engine, type Quality } from '../render/engine.ts';
import { buildRoom, type Room } from '../render/rooms.ts';
import { Table3D } from '../render/table3d.ts';
import { Balls3D, makeChalk, makeCue, makeRest } from '../render/props.ts';
import { Avatar, stance, type AimLine, type AvatarInput } from '../render/avatar.ts';
import { disposeTree } from '../render/build.ts';
import { setRoomLights } from '../render/fastlight.ts';
import { sound } from '../core/audio.ts';
import type { Playback, ShotInfo } from './session.ts';

export interface Actor { av: Avatar; cue: THREE.Group; rest: THREE.Group; chalk: THREE.Group; inp: AvatarInput; want: Pose | null; strike: { t: number; from: number } | null; path: THREE.Vector3[]; step: number; name: string; tag: HTMLElement | null }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerpA = (a: number, b: number, f: number) => a + (((((b - a) % 6.28318) + 9.42478) % 6.28318) - 3.14159) * f;

export class World {
  eng: Engine; room!: Room; table!: Table3D; balls!: Balls3D; tableId: TableId = 'pool9'; actors = new Map<number, Actor>(); private mirror: THREE.Object3D | null = null; streak = 0; clockMin = 1432; private ribbon: THREE.Mesh; private ghost: THREE.Mesh; private spin = new Map<number, THREE.Quaternion>(); neutral: THREE.Group; private root = new THREE.Group(); circle: THREE.Mesh; debug = false; private dbg: THREE.LineSegments; tl: Timeline | null = null;
  constructor(host: HTMLElement, q: Quality) {
    this.eng = new Engine(host, q); this.eng.scene.add(this.root);
    this.ribbon = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); this.ribbon.frustumCulled = false; this.ribbon.renderOrder = 2;
    this.ghost = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: 0.8, toneMapped: false })); this.ghost.visible = false;
    this.circle = new THREE.Mesh(new THREE.RingGeometry(0.147, 0.153, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#dfe9ff', transparent: true, opacity: 0.6, depthWrite: false })); this.circle.visible = false;
    this.dbg = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, toneMapped: false })); this.dbg.frustumCulled = false; this.dbg.visible = false;
    this.neutral = new THREE.Group(); const a = new THREE.DirectionalLight('#fff', 2), b = new THREE.DirectionalLight('#dfe8ff', 0.8); a.position.set(1.5, 3, 2); b.position.set(-2, 1.5, 1); this.neutral.add(a, b, new THREE.HemisphereLight('#fff', '#998', 0.8)); this.neutral.visible = false;
    this.eng.scene.add(this.ribbon, this.ghost, this.circle, this.dbg, this.neutral);
  }
  private soft: THREE.Light[] = []; private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.25); private empty = false; private mirN = 0;
  get spec() { return TABLES[this.tableId]; }
  get H() { return this.spec.height; }
  /** Troca de salão ou mesa: descarta os recursos anteriores por completo. */
  load(roomId: number, tableId: TableId, force = false) {
    if (!force && this.room?.id === roomId && this.tableId === tableId) return;
    if (this.room) { this.balls.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial; if (m?.envMap) m.envMap = null; }); for (const l of this.room.lights) { l.removeFromParent(); (l as THREE.SpotLight).shadow?.map?.dispose(); l.dispose(); } if (this.mirror) { (this.mirror.userData.r as Reflector | undefined)?.dispose(); disposeTree(this.mirror); } disposeTree(this.root); this.root = new THREE.Group(); this.eng.scene.add(this.root); }
    this.tableId = tableId; const S = this.spec, q = this.eng.q; this.room = buildRoom(roomId, Math.max(256, q.shadow), S.height, tableId === 'snooker12'); this.room.group.traverse((o) => { o.renderOrder = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.ShaderMaterial).isShaderMaterial ? 3 : 1 : 0; }); this.table = new Table3D(S, this.room.table); this.balls = new Balls3D(S, this.room.lamp, this.room.table.cloth, this.table.tray, q.detail);
    this.soft = this.room.lights.slice(1, -1); setRoomLights(this.soft); this.root.add(this.room.group, this.room.key, this.room.lights[this.room.lights.length - 1], this.room.key.target, this.table.group, this.balls.group); this.eng.r.toneMappingExposure = this.room.exposure * 1.15; this.ghost.scale.setScalar(S.ballRadius); this.circle.position.y = S.height + 0.001;
    this.eng.light(S.height, this.table.group, this.balls.group, [...this.actors.values()].flatMap((a): THREE.Object3D[] => [a.av.group, a.cue]).concat(this.ribbon, this.circle)); this.makeMirror();
  }
  private makeMirror() {
    const m = this.room.mirror, q = this.eng.q, g = new THREE.Group(), fr = new THREE.Mesh(new THREE.BoxGeometry(m.w + 0.1, m.h + 0.1, 0.03), new THREE.MeshStandardMaterial({ color: '#4a2c16', roughness: 0.4 })); g.add(fr);
    if (q.mirror) { const r = new Reflector(new THREE.PlaneGeometry(m.w, m.h), { textureWidth: q.mirror, textureHeight: Math.round((q.mirror * m.h) / m.w), color: 0xb9bdbd, multisample: 0 }); r.position.z = 0.018; const orig = r.onBeforeRender; r.onBeforeRender = (...a) => { if (this.mirN++ % 2) return; const s = [...this.actors.values()].filter((x) => x.av.self); s.forEach((x) => { x.av.setSelf(false); }); orig.apply(r, a); s.forEach((x) => { x.av.setSelf(true); }); }; g.add(r); g.userData.r = r; }
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h), new THREE.MeshStandardMaterial({ color: '#8c9494', metalness: 1, roughness: 0.12 })); flat.position.z = 0.0165; g.add(flat); g.position.copy(m.pos); g.rotation.y = m.yaw; this.root.add(g); this.mirror = g;
  }
  setBalls(bs: BallPos[]) { this.balls.set(bs); }

  // ---- atores ----
  actor(id: number, look: Look, name: string, pos: THREE.Vector3, yaw: number, lefty = false): Actor {
    let a = this.actors.get(id); if (a) { if (JSON.stringify(a.av.look) !== JSON.stringify(look)) this.relook(a, look); return a; }
    const av = new Avatar(look); av.lefty = lefty; const cue = makeCue(look.cueBody, look.cueWrap), rest = makeRest(), chalk = makeChalk(); rest.visible = chalk.visible = false; this.eng.scene.add(av.group, cue, rest, chalk);
    a = { av, cue, rest, chalk, inp: { pos: pos.clone(), yaw, pitch: 0, crouch: 0, speed: 0, state: 'livre', aim: null, gesture: undefined, hasCue: true }, want: null, strike: null, path: [], step: 0, name, tag: null }; this.actors.set(id, a); return a;
  }
  relook(a: Actor, look: Look) { const self = a.av.self; a.av.rebuild(look); a.av.setSelf(self); disposeTree(a.cue); a.cue = makeCue(look.cueBody, look.cueWrap); this.eng.scene.add(a.cue); }
  drop(id: number) { const a = this.actors.get(id); if (!a) return; a.av.dispose(); disposeTree(a.cue); disposeTree(a.rest); disposeTree(a.chalk); a.tag?.remove(); this.actors.delete(id); }
  clearActors() { for (const k of [...this.actors.keys()]) this.drop(k); }
  /** Linha de caminhada que contorna a mesa pelos cantos. */
  route(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const S = this.spec, X = S.length / 2 + S.railWidth + 0.5, Z = S.width / 2 + S.railWidth + 0.5, hit = (a: THREE.Vector3, b: THREE.Vector3) => { for (let i = 1; i < 20; i++) { const x = a.x + ((b.x - a.x) * i) / 20, z = a.z + ((b.z - a.z) * i) / 20; if (Math.abs(x) < X - 0.33 && Math.abs(z) < Z - 0.33) return true; } return false; };
    if (!hit(from, to)) return [to.clone()]; const c = [V(-X, 0, -Z), V(X, 0, -Z), V(X, 0, Z), V(-X, 0, Z)]; let best: THREE.Vector3[] = [], bl = 1e9;
    for (let i = 0; i < 4; i++) for (const d of [1, -1]) { const p: THREE.Vector3[] = [c[i]]; for (let k = 0; k < 3; k++) { if (!hit(p[p.length - 1], to)) break; p.push(c[(i + d * (k + 1) + 8) % 4]); } if (hit(from, p[0]) || hit(p[p.length - 1], to)) continue; let l = 0, q = from; for (const w of [...p, to]) { l += q.distanceTo(w); q = w; } if (l < bl) { bl = l; best = [...p, to]; } }
    return (best.length ? best : [to]).map((p) => p.clone());
  }
  pathLen(from: THREE.Vector3, p: THREE.Vector3[]) { let l = 0, q = from; for (const w of p) { l += q.distanceTo(w); q = w; } return l; }
  aimOf(p: NonNullable<Pose['aim']>): AimLine { return { cue: V(p.x, this.H + this.spec.ballRadius, p.z), dir: p.dir, elev: p.elev, pull: p.pull, ox: p.ox, oy: p.oy, rest: p.rest }; }

  /** Atualiza os avatares que não são o jogador local. */
  updateRemote(id: number, a: Actor, dt: number) {
    const I = a.inp, w = a.want, f = 1 - Math.exp(-11 * dt);
    if (a.path.length) { const t = a.path[0], d = t.clone().sub(I.pos).setY(0), l = d.length(), sp = 1.65; I.speed = sp; I.state = 'livre'; I.aim = null; I.yaw = lerpA(I.yaw, Math.atan2(d.x, d.z), 1 - Math.exp(-9 * dt)); if (l < sp * dt + 0.02) { I.pos.copy(t); a.path.shift(); } else I.pos.addScaledVector(d, (sp * dt) / l); }
    else if (w) {
      const target = V(w.x, w.y, w.z), d = I.pos.distanceTo(target); if (d > 2.5) I.pos.copy(target); else I.pos.lerp(target, f); I.speed += (w.sp - I.speed) * f; I.yaw = lerpA(I.yaw, w.yaw, f); I.pitch += (w.pitch - I.pitch) * f; I.crouch += (w.crouch - I.crouch) * f; I.state = w.s; I.gesture = w.g; a.av.lefty = !!w.l;
      if (w.aim) { const n = this.aimOf(w.aim); if (I.aim) { const o = I.aim; o.cue.copy(n.cue); o.dir = lerpA(o.dir, n.dir, f); o.elev += (n.elev - o.elev) * f; if (!a.strike) o.pull += (n.pull - o.pull) * (1 - Math.exp(-20 * dt)); o.ox += (n.ox - o.ox) * f; o.oy += (n.oy - o.oy) * f; } else I.aim = n; } else if (!a.strike) I.aim = null;
      if (I.aim) this.standAt(a);
    } else { I.speed *= 1 - f; }
    if (a.strike && I.aim) { a.strike.t += dt; const t = a.strike.t; I.aim.pull = t < 0.1 ? a.strike.from * (1 - (t / 0.1) ** 2) : -0.16 * Math.min(1, (t - 0.1) / 0.09); I.state = 'golpeando'; if (t > 0.9) { a.strike = null; if (!w?.aim) I.aim = null; } }
    if (I.speed > 0.4) { a.step += I.speed * dt; if (a.step > 0.72) { a.step = 0; sound.play('passo', I.pos, 0.35, 1, 'passos'); } }
    void id; this.place(a, dt);
  }
  standAt(a: Actor) { const q = a.inp.aim!, st = stance(this.spec, { x: q.cue.x, z: q.cue.z, dir: q.dir }, a.av.lefty); a.inp.pos.set(st.hips.x, 0, st.hips.z); a.inp.yaw = Math.atan2(st.d.x, st.d.z); a.inp.speed = 0; }
  place(a: Actor, dt: number) {
    const { av, inp } = a, cam = this.eng.cam; inp.lookAt = av.self ? null : cam.position.distanceTo(inp.pos) < 5 ? cam.position : null; av.update(dt, inp, this.spec); const d = cam.position.distanceTo(inp.pos); this.ball.center.set(inp.pos.x, inp.pos.y + 0.95, inp.pos.z); if (!av.self) av.setLod(!this.frustum.intersectsSphere(this.ball) ? 2 : d < (this.eng.q.detail && !this.eng.lite ? 3.2 : 1.5) ? 0 : 1);
    a.cue.visible = av.cueOn && inp.hasCue; a.cue.position.copy(av.cueTip); a.cue.quaternion.setFromUnitVectors(V(0, 0, 1), av.cueDir); a.chalk.visible = !!av.chalkPos; if (av.chalkPos) a.chalk.position.copy(av.chalkPos);
    if (inp.aim) { const st = stance(this.spec, { x: inp.aim.cue.x, z: inp.aim.cue.z, dir: inp.aim.dir }, av.lefty); a.rest.visible = st.rest; a.rest.position.set(inp.aim.cue.x - st.d.x * 0.5, this.H, inp.aim.cue.z - st.d.z * 0.5); a.rest.rotation.y = inp.yaw + 0.06; } else a.rest.visible = false;
  }
  /** Corpos na frente da mira ficam translúcidos. */
  clearView(aiming: boolean) { const c = this.eng.cam, f = c.getWorldDirection(V()); for (const a of this.actors.values()) { if (a.av.self) continue; const d = a.inp.pos.clone().setY(c.position.y).sub(c.position), al = d.dot(f), near = aiming ? al > 0 && al < 3.2 && d.addScaledVector(f, -al).length() < 0.55 : d.length() < 0.5; a.av.fade(near ? 0.18 : 1); a.cue.visible &&= !near; } }

  // ---- tacada em reprodução ----
  beginShot(i: ShotInfo, a: Actor | undefined) { this.spin.clear(); if (a && !i.own) { a.inp.aim ??= this.aimOf({ x: i.before[0].x, z: i.before[0].z, dir: i.dir, elev: i.elev, pull: 0.1, ox: i.ox, oy: i.oy, rest: false }); a.inp.aim.cue.set(i.before[0].x, this.H + this.spec.ballRadius, i.before[0].z); a.inp.aim.dir = i.dir; this.standAt(a); a.strike = { t: 0, from: Math.max(0.06, a.inp.aim.pull, 0.05 + 0.22 * i.force) }; } }
  showPlay(p: Playback, dt: number) {
    if (!p.active) return; const ax = V(), dq = new THREE.Quaternion();
    for (const [n] of p.tracks) { const s = p.sample(n), m = this.balls.mesh.get(n); if (!s || !m) continue; if (s.y < -0.08 && s.done) { if (m.visible) { if (n) this.balls.drop(n, true); m.visible = false; } continue; } if (s.done && s.y < 0) continue; m.position.set(s.x, this.H + s.y, s.z); const w = Math.hypot(s.wx, s.wy, s.wz); if (w > 0.01 && p.t > 0 && !s.done) m.quaternion.premultiply(dq.setFromAxisAngle(ax.set(s.wx / w, s.wy / w, s.wz / w), w * dt * p.speed)); }
    this.balls.sync();
  }
  impact(e: SimEvent) { const at = { x: 'x' in e ? e.x : 0, y: this.H + 0.03, z: 'z' in e ? e.z : 0 }; if (e.k === 'ball') sound.impact('bola', at, e.v); else if (e.k === 'cushion') sound.impact('borracha', at, e.v); else if (e.k === 'strike') sound.impact(e.miss ? 'falha' : 'sola', at, 1.5 + e.v * 0.5); else if (e.k === 'pocket') { sound.play('couro', at, Math.min(1, 0.45 + e.v * 0.2)); if (e.a) sound.play('trilho', this.table.tray, 0.5, 1, 'bolas', 9000, 0.35); } }

  // ---- linhas ----
  lines(ls: { p: [number, number][]; c: string; w?: number; dash?: boolean }[], ghost: { x: number; z: number } | null = null) {
    if (!ls.length && !ghost) { if (!this.empty) { this.empty = true; this.ribbon.visible = this.ghost.visible = false; } return; } this.empty = false;
    const pos: number[] = [], col: number[] = [], y = this.H + 0.0022, c = new THREE.Color();
    for (const l of ls) { c.set(l.c); const w = (l.w ?? 0.004) / 2; for (let i = 0; i + 1 < l.p.length; i++) { const [ax, az] = l.p[i], [bx, bz] = l.p[i + 1], d = Math.hypot(bx - ax, bz - az); if (d < 1e-5) continue; const nx = (-(bz - az) / d) * w, nz = ((bx - ax) / d) * w, seg = l.dash ? Math.ceil(d / 0.03) : 1; for (let k = 0; k < seg; k += l.dash ? 2 : 1) { const t0 = k / seg, t1 = Math.min(1, (k + 1) / seg), x0 = ax + (bx - ax) * t0, z0 = az + (bz - az) * t0, x1 = ax + (bx - ax) * t1, z1 = az + (bz - az) * t1; pos.push(x0 + nx, y, z0 + nz, x1 + nx, y, z1 + nz, x1 - nx, y, z1 - nz, x0 + nx, y, z0 + nz, x1 - nx, y, z1 - nz, x0 - nx, y, z0 - nz); for (let q = 0; q < 6; q++) col.push(c.r, c.g, c.b); } } }
    const g = this.ribbon.geometry; g.dispose(); this.ribbon.geometry = new THREE.BufferGeometry(); this.ribbon.geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); this.ribbon.geometry.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); this.ribbon.visible = pos.length > 0; this.ghost.visible = !!ghost; if (ghost) this.ghost.position.set(ghost.x, this.H + 0.003, ghost.z);
  }
  /** Diagnóstico em desenvolvimento: contatos, normais e vetores de giro da reprodução atual. */
  showDebug(p: Playback) { this.dbg.visible = this.debug && p.active; if (!this.dbg.visible) return; const pos: number[] = [], col: number[] = [], y = this.H + this.spec.ballRadius; for (const [n] of p.tracks) { const s = p.sample(n)!; pos.push(s.x, y, s.z, s.x + s.wx * 0.003, y + s.wy * 0.003, s.z + s.wz * 0.003); col.push(1, 0.3, 0.8, 1, 0.3, 0.8); } for (const e of p.events) if ('x' in e && Math.abs(e.t - p.t) < 0.4) { pos.push(e.x, y, e.z, e.x, y + 0.02 + e.v * 0.03, e.z); col.push(0.2, 1, 1, 0.2, 1, 1); } const g = this.dbg.geometry; g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); }
  update(t: number, dt: number) {
    this.room.update(t, dt, this.streak); setRoomLights(this.soft); this.clockMin += dt / 12; this.room.setClock(this.clockMin); this.balls.update(); this.balls.sync(); const m = this.mirror?.userData.r as THREE.Object3D | undefined; if (m) { const c = this.eng.cam, d = c.position.distanceTo(this.room.mirror.pos), n = V(Math.sin(this.room.mirror.yaw), 0, Math.cos(this.room.mirror.yaw)); m.visible = !this.eng.lite && d < 2.8 && c.getWorldDirection(V()).dot(n) < 0.1; }
  }
  /** Antes dos avatares: campo de visão do quadro, para não desenhar quem está fora dele. */
  look() { const c = this.eng.cam; c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); }
  render(moving = true) { this.eng.shadows(moving); this.eng.r.render(this.eng.scene, this.eng.cam); }
}
