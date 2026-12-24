/** Cena: salão, mesa, bolas, avatares, espelho, linhas de previsão e reprodução das tacadas. */
import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { TABLES, type BallPos, type SimEvent, type TableId, type Timeline } from '@krsk/physics';
import { CHALKS, type Look, type Pose } from '@krsk/protocol';
import { Engine, type Quality } from '../render/engine.ts';
import { buildRoom, type Room } from '../render/rooms.ts';
import { Table3D } from '../render/table3d.ts';
import { ballStyle } from '../render/tex.ts';
import { db } from '../core/store.ts';
import { Balls3D, makeFood, makeCase, makeChalk, makeCue, makeDust, makeRest, tintTip } from '../render/props.ts';
import { makeVessel } from '../render/copa.ts';
import { BLOW, COUGH, Fumaca, type Mouth } from '../render/fumaca.ts';
import { POD, makePod } from '../render/pod.ts';
import { furnish, type Moveis } from '../render/moveis.ts';
import { Arremesso } from './arremesso.ts';
import { Cadeiras } from './cadeiras.ts';
import { Copa } from './copa.ts';
import { ACTS, Avatar, stance, type AimLine, type AvatarInput } from '../render/avatar.ts';
import { disposeTree } from '../render/build.ts';
import { ambientLevel, setRoomLights } from '../render/fastlight.ts';
import { sound } from '../core/audio.ts';
import type { Playback, ShotInfo } from './session.ts';

export interface Actor { av: Avatar; cue: THREE.Group; rest: THREE.Group; chalk: THREE.Group; /** Estojo, quando a pessoa escolheu um. */ box: THREE.Group | null; dust: THREE.InstancedMesh; bottle: THREE.Group; bottleK: number; beer: Pose['b'] | null; pod: THREE.Group; /** Onde está o pod desta pessoa. Na mesa, x, z e o ângulo em que ficou deitado. */ vape: { at: 'bolso' | 'mao' | 'mesa'; x: number; z: number; a: number }; glow: number; /** Ponto que a mão alcança. */ r: THREE.Vector3 | null; food: THREE.Group; /** Cervejas no corpo. */ alc: number; /** Giz na sola: quanto e de que cor. */ tip: { n: number; c: number }; rubC: number; inp: AvatarInput; want: Pose | null; strike: { t: number; from: number } | null; path: THREE.Vector3[]; step: number; name: string; tag: HTMLElement | null }
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const lerpA = (a: number, b: number, f: number) => a + (((((b - a) % 6.28318) + 9.42478) % 6.28318) - 3.14159) * f;

export class World {
  eng: Engine; room!: Room; moveis!: Moveis; copa: Copa; cad: Cadeiras; tralha: Arremesso; smoke: Fumaca; table!: Table3D; balls!: Balls3D; tableId: TableId = 'pool9'; actors = new Map<number, Actor>(); private mirror: THREE.Object3D | null = null; streak = 0; clockMin = 1432; private ribbon: THREE.Mesh; private ghost: THREE.Mesh; private spin = new Map<number, THREE.Quaternion>(); neutral: THREE.Group; private root = new THREE.Group(); circle: THREE.Mesh; debug = false; private dbg: THREE.LineSegments; tl: Timeline | null = null;
  constructor(host: HTMLElement, q: Quality) {
    this.eng = new Engine(host, q); this.eng.scene.add(this.root);
    this.ribbon = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })); this.ribbon.frustumCulled = false; this.ribbon.renderOrder = 2;
    this.ghost = new THREE.Mesh(new THREE.TorusGeometry(1, 0.05, 8, 48).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#fff3d0', transparent: true, opacity: 0.8, toneMapped: false })); this.ghost.visible = false;
    this.circle = new THREE.Mesh(new THREE.RingGeometry(0.147, 0.153, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#dfe9ff', transparent: true, opacity: 0.6, depthWrite: false })); this.circle.visible = false;
    this.dbg = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false, toneMapped: false })); this.dbg.frustumCulled = false; this.dbg.visible = false;
    this.neutral = new THREE.Group(); const a = new THREE.DirectionalLight('#fff', 2), b = new THREE.DirectionalLight('#dfe8ff', 0.8); a.position.set(1.5, 3, 2); b.position.set(-2, 1.5, 1); this.neutral.add(a, b, new THREE.HemisphereLight('#fff', '#998', 0.8)); this.neutral.visible = false;
    this.copa = new Copa(this); this.cad = new Cadeiras(this); this.tralha = new Arremesso(this); this.smoke = new Fumaca(this.eng.q.detail); this.eng.scene.add(this.smoke.mesh); this.smoke.puff = (p, i) => sound.play('argola', p, 0.4, 1 + i * 0.03, 'passos'); this.copa.extra = () => [...this.actors.values()].filter((a) => a.vape.at === 'mesa').map((a) => a.vape); this.eng.scene.add(this.ribbon, this.ghost, this.circle, this.dbg, this.neutral);
  }
  private soft: THREE.Light[] = []; private frustum = new THREE.Frustum(); private pv = new THREE.Matrix4(); private ball = new THREE.Sphere(new THREE.Vector3(), 1.25); private empty = false; private mirN = 0; /** No editor o espelho é o assunto: fica ligado de qualquer distância, em todo quadro. */ studio = false; private doorA = 0;
  get spec() { return TABLES[this.tableId]; }
  get H() { return this.spec.height; }
  /** Troca de salão ou mesa: descarta os recursos anteriores por completo. */
  load(roomId: number, tableId: TableId, force = false) {
    if (!force && this.room?.id === roomId && this.tableId === tableId) return;
    if (this.room) { this.balls.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial; if (m?.envMap) m.envMap = null; }); for (const l of this.room.lights) { l.removeFromParent(); (l as THREE.SpotLight).shadow?.map?.dispose(); l.dispose(); } if (this.mirror) { (this.mirror.userData.r as Reflector | undefined)?.dispose(); disposeTree(this.mirror); } disposeTree(this.root); this.root = new THREE.Group(); this.eng.scene.add(this.root); }
    this.tableId = tableId; const S = this.spec, q = this.eng.q; this.room = buildRoom(roomId, Math.max(256, q.shadow), S.height, tableId === 'snooker12'); this.moveis = furnish(this.room); this.cad.load(); this.tralha.clear(); this.copa.clear(); this.room.group.traverse((o) => { o.renderOrder = (o as THREE.Mesh).isMesh ? ((o as THREE.Mesh).material as THREE.ShaderMaterial).isShaderMaterial ? 3 : 1 : 0; }); ballStyle.smooth = db.set.balls === 'salao' ? !!this.room.smooth : db.set.balls === 'lisas'; this.table = new Table3D(S, this.room.table); this.balls = new Balls3D(S, this.room.lamp, this.room.table.cloth, this.table.tray, q.detail);
    this.soft = this.room.lights.slice(1, -1); setRoomLights(this.soft); this.root.add(this.room.group, this.room.key, this.room.lights[this.room.lights.length - 1], this.room.key.target, this.table.group, this.balls.group); this.eng.r.toneMappingExposure = this.room.exposure * 1.15; this.ghost.scale.setScalar(S.ballRadius); this.circle.position.y = S.height + 0.001;
    this.smoke.clear(); { const b = this.room.bounds, heads = () => [...this.actors].map(([id, a]) => ({ id, p: a.av.headPos, v: a.inp.speed })); this.smoke.around = { floor: (x, z) => this.top(x, z), x0: b.x0 - 0.2, x1: b.x1 + 0.2, z0: b.z0 - 0.2, z1: b.z1 + 0.2, heads }; }
    this.eng.light(S.height, this.table.group, this.balls.group, [...this.actors.values()].flatMap((a): THREE.Object3D[] => [a.av.group, a.cue]).concat(this.ribbon, this.circle)); this.smoke.light(this.room.key.position, this.room.key.color, this.room.exposure, ambientLevel()); this.makeMirror();
  }
  private makeMirror() {
    const m = this.room.mirror, q = this.eng.q, g = new THREE.Group(), fr = new THREE.Mesh(new THREE.BoxGeometry(m.w + 0.1, m.h + 0.1, 0.03), new THREE.MeshStandardMaterial({ color: '#4a2c16', roughness: 0.4 })); g.add(fr);
    if (q.mirror) { const r = new Reflector(new THREE.PlaneGeometry(m.w, m.h), { textureWidth: q.mirror, textureHeight: Math.round((q.mirror * m.h) / m.w), color: 0xb9bdbd, multisample: 0 }); r.position.z = 0.018; const orig = r.onBeforeRender; r.onBeforeRender = (...a) => { const f = this.studio ? 1 : this.eng.lite || !this.eng.q.detail ? 3 : 2; if (this.mirN++ % f) return; const ln = this.ribbon.visible; this.ribbon.visible = false; const s = [...this.actors.values()].filter((x) => x.av.self); s.forEach((x) => { x.av.setSelf(false); }); orig.apply(r, a); s.forEach((x) => { x.av.setSelf(true); }); this.ribbon.visible = ln; }; g.add(r); g.userData.r = r; }
    const flat = new THREE.Mesh(new THREE.PlaneGeometry(m.w, m.h), new THREE.MeshStandardMaterial({ color: '#8c9494', metalness: 1, roughness: 0.12 })); flat.position.z = 0.0165; g.add(flat); g.position.copy(m.pos); g.rotation.y = m.yaw; this.root.add(g); this.mirror = g;
  }
  /** Altura do que está embaixo de um ponto: pano, madeira da tabela ou piso. */
  top(x: number, z: number) { const S = this.spec, ax = Math.abs(x), az = Math.abs(z); return ax < S.length / 2 && az < S.width / 2 ? S.height : ax < S.length / 2 + S.railWidth && az < S.width / 2 + S.railWidth ? S.height + S.railTop : this.room.floor(x, z); }
  /** De onde sai o sopro. Em primeira pessoa a boca fica logo abaixo da vista, e a fumaça vai para onde se olha. */
  private mouth(a: Actor): Mouth {
    if (a.av.self) { const c = this.eng.cam, f = c.getWorldDirection(V()), p = V(0, -0.088, -0.075).applyQuaternion(c.quaternion).add(c.position); return { p, d: c.position.clone().addScaledVector(f, 2.4).sub(p).normalize() }; }
    const I = a.inp, k = Math.cos(I.pitch); return { p: a.av.mouth(), d: V(Math.sin(I.yaw) * k, -Math.sin(I.pitch), Math.cos(I.yaw) * k) };
  }
  /** Alguém soprou o truque `n` com `f` do pulmão. */
  exhale(a: Actor, n: number, f: number, base: THREE.Vector3 | null = null) {
    const id = [...this.actors].find(([, o]) => o === a)?.[0] ?? -1, k = Math.min(COUGH, n), at = this.mouth(a).p; this.smoke.blow(k, THREE.MathUtils.clamp(f, 0.1, 1), () => this.mouth(a), id, base ?? undefined);
    if (k === COUGH) sound.play('tosse', at, 0.7, 1, 'passos'); else if (![1, 2, 3, 4].includes(k)) sound.play('sopro', at, 0.16 + 0.16 * f, 1.3 / BLOW[k], 'passos', 6000);
  }
  setBalls(bs: BallPos[]) { this.balls.set(bs); }

  // ---- atores ----
  actor(id: number, look: Look, name: string, pos: THREE.Vector3, yaw: number, lefty = false): Actor {
    let a = this.actors.get(id); if (a) { if (JSON.stringify(a.av.look) !== JSON.stringify(look)) this.relook(a, look); return a; }
    const av = new Avatar(look); av.lefty = lefty; const cue = makeCue(look.cueBody, look.cueWrap, look.cueText, look.engrave), rest = makeRest(), chalk = makeChalk(), dust = makeDust(), bottle = makeVessel(0), food = makeFood(), pod = makePod(look.pod); rest.visible = chalk.visible = bottle.visible = food.visible = pod.visible = false; this.eng.scene.add(av.group, cue, rest, chalk, dust, bottle, food, pod);
    a = { av, cue, rest, chalk, box: this.boxOf(look), dust, bottle, bottleK: 0, food, beer: null, pod, vape: { at: 'bolso', x: 0, z: 0, a: 0 }, glow: 0, r: null, alc: 0, tip: { n: 1, c: 0 }, rubC: 0, inp: { pos: pos.clone(), yaw, pitch: 0, crouch: 0, speed: 0, state: 'livre', aim: null, gesture: undefined, hasCue: true }, want: null, strike: null, path: [], step: 0, name, tag: null }; this.actors.set(id, a); return a;
  }
  relook(a: Actor, look: Look) { const self = a.av.self; a.av.rebuild(look); a.av.setSelf(self); disposeTree(a.cue); a.cue = makeCue(look.cueBody, look.cueWrap, look.cueText, look.engrave); this.eng.scene.add(a.cue); if (a.box) disposeTree(a.box); a.box = this.boxOf(look); disposeTree(a.pod); a.pod = makePod(look.pod); a.pod.visible = false; this.eng.scene.add(a.pod); }
  private boxOf(l: Look) { if (!l.cueCase) return null; const g = makeCase(l.cueCase, l.cueBody, l.cueWrap); g.visible = false; this.eng.scene.add(g); return g; }
  drop(id: number) { const a = this.actors.get(id); if (!a) return; a.av.dispose(); disposeTree(a.cue); disposeTree(a.rest); disposeTree(a.chalk); if (a.box) disposeTree(a.box); disposeTree(a.dust); a.dust.dispose(); disposeTree(a.bottle); disposeTree(a.food); disposeTree(a.pod); a.tag?.remove(); this.actors.delete(id); }
  clearActors() { for (const k of [...this.actors.keys()]) this.drop(k); }
  /** Quem está mais perto com uma garrafa na mão. */
  partner(a: Actor, any = false): Actor | null { let best: Actor | null = null, d = 2.1; for (const o of this.actors.values()) { if (o === a || (!any && !o.beer)) continue; const l = Math.hypot(o.inp.pos.x - a.inp.pos.x, o.inp.pos.z - a.inp.pos.z); if (l < d) { d = l; best = o; } } return best; }
  /** Ponto do brinde: no meio dos dois, cada garrafa um pouco para o lado do dono. */
  private clink(a: Actor) { const o = this.partner(a, a.inp.gesture === 'servir'); if (!o) return null; const d = o.inp.pos.clone().sub(a.inp.pos).setY(0), l = d.length() || 1; return [a.inp.pos.clone().addScaledVector(d, 0.5 - 0.034 / l).setY(1.40)]; }
  /** Caminho até qualquer canto do lugar: o contorno da mesa quando basta, senão uma busca em grade que desvia dos móveis. */
  walk(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const r = this.route(from, to), S = this.spec, B = this.room.bounds, G = 0.2, m = 0.25, bx = [...this.room.boxes, { x0: -S.length / 2 - S.railWidth, x1: S.length / 2 + S.railWidth, z0: -S.width / 2 - S.railWidth, z1: S.width / 2 + S.railWidth }];
    const hit = (a: THREE.Vector3, b: THREE.Vector3, k: number) => bx.some((q) => { let t0 = 0, t1 = 1; for (const [p, d, lo, hi] of [[a.x, b.x - a.x, q.x0 - k, q.x1 + k], [a.z, b.z - a.z, q.z0 - k, q.z1 + k]]) { if (Math.abs(d) < 1e-9) { if (p <= lo || p >= hi) return false; continue; } const u = (lo - p) / d, v = (hi - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } return t1 - t0 > 1e-6; });
    if (!r.some((q, i) => hit(i ? r[i - 1] : from, q, 0.1))) return r;
    const nx = Math.ceil((B.x1 - B.x0) / G) + 1, nz = Math.ceil((B.z1 - B.z0) / G) + 1, X = (i: number) => B.x0 + (i % nx) * G, Z = (i: number) => B.z0 + Math.floor(i / nx) * G, free = Array.from({ length: nx * nz }, (_, i) => !bx.some((q) => X(i) > q.x0 - m && X(i) < q.x1 + m && Z(i) > q.z0 - m && Z(i) < q.z1 + m));
    const near = (p: THREE.Vector3) => { let b = -1, d = 1e9; for (let i = 0; i < free.length; i++) if (free[i]) { const l = Math.hypot(X(i) - p.x, Z(i) - p.z); if (l < d) { d = l; b = i; } } return b; }, s = near(from), e = near(to); if (s < 0 || e < 0) return r;
    const prev = new Int32Array(free.length).fill(-1), q = [s]; prev[s] = s; for (let h = 0; h < q.length && prev[e] < 0; h++) { const c = q[h], cx = c % nx; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) { const n = c + dx + dz * nx; if (cx + dx < 0 || cx + dx >= nx || n < 0 || n >= free.length || !free[n] || prev[n] >= 0) continue; if (dx && dz && (!free[c + dx] || !free[c + dz * nx])) continue; prev[n] = c; q.push(n); } } if (prev[e] < 0) return r;
    const pts = [to.clone()]; for (let c = e; ; c = prev[c]) { pts.push(V(X(c), 0, Z(c))); if (c === s) break; } pts.reverse(); const out: THREE.Vector3[] = []; let at = from; for (let i = 0; i < pts.length - 1; ) { let j = pts.length - 1; while (j > i && hit(at, pts[j], j === pts.length - 1 ? 0.12 : 0.2)) j--; if (j === i && out.length === 0) { out.push(pts[i]); at = pts[i]; if (i + 1 < pts.length) { i++; continue; } } if (j <= i) j = i + 1; out.push(pts[j]); at = pts[j]; i = j; } return out;
  }
  /** Linha de caminhada que contorna a mesa pelos cantos. */
  route(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const S = this.spec, X = S.length / 2 + S.railWidth + 0.5, Z = S.width / 2 + S.railWidth + 0.5; if (!this.crosses(from, to, 0.17)) return [to.clone()];
    // Quem mira ou para para jogar fica colado na mesa, dentro da folga: primeiro sai para o corredor e só no fim encosta.
    const out = (p: THREE.Vector3) => { const q = V(p.x, 0, p.z), ex = X - Math.abs(p.x), ez = Z - Math.abs(p.z); if (ex > 0 && ez > 0) { if (ex < ez) q.x = (Math.sign(p.x) || 1) * X; else q.z = (Math.sign(p.z) || 1) * Z; } return q; }, A = out(from), B = out(to), walk = this.around(A, B, X, Z); return [...(A.distanceTo(from) > 0.03 ? [A] : []), ...walk, ...(B.distanceTo(to) > 0.03 ? [to.clone()] : [])];
  }
  /** O segmento passa por cima da mesa, com a folga dada em volta dela? Cálculo exato, sem amostragem. */
  crosses(a: THREE.Vector3, b: THREE.Vector3, gap: number) {
    const S = this.spec, X = S.length / 2 + S.railWidth + gap, Z = S.width / 2 + S.railWidth + gap; let t0 = 0, t1 = 1;
    for (const [p, d, m] of [[a.x, b.x - a.x, X], [a.z, b.z - a.z, Z]]) { if (Math.abs(d) < 1e-9) { if (Math.abs(p) >= m) return false; continue; } const u = (-m - p) / d, v = (m - p) / d; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } return t1 - t0 > 1e-6;
  }
  private around(from: THREE.Vector3, to: THREE.Vector3, X: number, Z: number): THREE.Vector3[] {
    const hit = (a: THREE.Vector3, b: THREE.Vector3) => this.crosses(a, b, 0.17); if (!hit(from, to)) return [to.clone()]; const c = [V(-X, 0, -Z), V(X, 0, -Z), V(X, 0, Z), V(-X, 0, Z)]; let best: THREE.Vector3[] = [], bl = 1e9;
    for (let i = 0; i < 4; i++) for (const d of [1, -1]) { const p: THREE.Vector3[] = [c[i]]; for (let k = 0; k < 3; k++) { if (!hit(p[p.length - 1], to)) break; p.push(c[(i + d * (k + 1) + 8) % 4]); } if (hit(from, p[0]) || hit(p[p.length - 1], to)) continue; let l = 0, q = from; for (const w of [...p, to]) { l += q.distanceTo(w); q = w; } if (l < bl) { bl = l; best = [...p, to]; } }
    return (best.length ? best : [to]).map((p) => p.clone());
  }
  pathLen(from: THREE.Vector3, p: THREE.Vector3[]) { let l = 0, q = from; for (const w of p) { l += q.distanceTo(w); q = w; } return l; }
  aimOf(p: NonNullable<Pose['aim']>): AimLine { return { cue: V(p.x, this.H + this.spec.ballRadius, p.z), dir: p.dir, elev: p.elev, pull: p.pull, ox: p.ox, oy: p.oy, rest: p.rest }; }

  /** Atualiza os avatares que não são o jogador local. */
  updateRemote(id: number, a: Actor, dt: number) {
    const I = a.inp, w = a.want, f = 1 - Math.exp(-11 * dt);
    if (a.path.length && I.gesture === 'escorregar') I.speed = 0;
    else if (a.path.length) { const t = a.path[0], d = t.clone().sub(I.pos).setY(0), l = d.length(), sp = 1.65; I.speed = sp; I.state = 'livre'; I.aim = null; I.yaw = lerpA(I.yaw, Math.atan2(d.x, d.z), 1 - Math.exp(-9 * dt)); if (l < sp * dt + 0.02) { I.pos.copy(t); a.path.shift(); } else I.pos.addScaledVector(d, (sp * dt) / l); }
    else if (w) {
      const target = V(w.x, w.y, w.z), d = I.pos.distanceTo(target); if (w.aim) { /* a mira define o lugar */ } else if (d > 4) I.pos.copy(target); else if (d > 0.4 && this.crosses(I.pos, target, -0.02)) { let left = Math.max(3.2, d * 3) * dt; for (const q of this.route(I.pos, target)) { const s = I.pos.distanceTo(q); if (s >= left) { I.pos.lerp(q, left / s); break; } I.pos.copy(q); left -= s; } } else I.pos.lerp(target, f); I.speed += (w.sp - I.speed) * f; I.yaw = lerpA(I.yaw, w.yaw, f); I.pitch += (w.pitch - I.pitch) * f; I.crouch += (w.crouch - I.crouch) * f; I.state = w.s; I.gesture = w.g; a.beer = w.b ? { ...w.b } : null; a.vape = !w.v ? { ...a.vape, at: 'bolso' } : w.v.x === undefined || w.v.z === undefined ? { ...a.vape, at: 'mao' } : { at: 'mesa', x: w.v.x, z: w.v.z, a: w.v.a ?? 0 }; a.r = w.r ? V(w.r.x, w.r.y, w.r.z) : null; I.drunk = w.d ?? 0; I.skewer = !!w.c; I.cased = !!w.e; a.rubC = w.k ?? 0; a.av.lefty = !!w.l;
      if (w.aim) { const n = this.aimOf(w.aim); if (I.aim) { const o = I.aim; o.cue.copy(n.cue); o.dir = lerpA(o.dir, n.dir, f); o.elev += (n.elev - o.elev) * f; if (!a.strike) o.pull += (n.pull - o.pull) * (1 - Math.exp(-20 * dt)); o.ox += (n.ox - o.ox) * f; o.oy += (n.oy - o.oy) * f; } else I.aim = n; } else if (!a.strike) I.aim = null;
      if (I.aim) this.standAt(a);
    } else { I.speed *= 1 - f; }
    if (a.strike && I.aim) { a.strike.t += dt; const t = a.strike.t; I.aim.pull = t < 0.1 ? a.strike.from * (1 - (t / 0.1) ** 2) : -0.16 * Math.min(1, (t - 0.1) / 0.09); I.state = 'golpeando'; if (t > 0.9) { a.strike = null; if (!w?.aim) I.aim = null; } }
    if (I.speed > 0.4) { a.step += I.speed * dt; if (a.step > 0.72) { a.step = 0; sound.foot(I.pos, 0.34); } }
    void id; this.place(a, dt);
  }
  standAt(a: Actor) { const q = a.inp.aim!, st = stance(this.spec, { x: q.cue.x, z: q.cue.z, dir: q.dir }, a.av.lefty); a.inp.pos.set(st.hips.x, 0, st.hips.z); a.inp.yaw = Math.atan2(st.d.x, st.d.z); a.inp.speed = 0; }
  place(a: Actor, dt: number) {
    const { av, inp } = a, cam = this.eng.cam; inp.lookAt = av.self ? null : cam.position.distanceTo(inp.pos) < 5 ? cam.position : null; const bt = a.beer, F = this.room.fridge; inp.bottle = bt ? bt.f : null; inp.vessel = bt?.k ?? 0; inp.pod = a.vape.at === 'mao' && !bt; inp.reach = inp.gesture === 'pegar' ? [F.handle, F.slot] : ['apoiar', 'mexer', 'catar'].includes(inp.gesture ?? '') && a.r ? [a.r] : inp.gesture === 'churras' && this.room.grill ? [this.room.grill.pos] : inp.gesture === 'comer' && !inp.skewer && this.room.snack ? [this.room.snack.pos] : inp.gesture === 'brindar' || inp.gesture === 'servir' ? this.clink(a) : null; av.update(dt, inp, this.spec); const d = cam.position.distanceTo(inp.pos); this.ball.center.set(inp.pos.x, inp.pos.y + 0.95, inp.pos.z); const mir = (this.mirror?.userData.r as THREE.Object3D | undefined)?.visible; /* fora da vista só a sombra; mas quem está no espelho continua inteiro */ if (this.studio) av.setLod(0); else if (!av.self) av.setLod(!this.frustum.intersectsSphere(this.ball) ? (mir ? 1 : 2) : d < (this.eng.q.detail && !this.eng.lite ? 3.2 : 1.5) ? 0 : 1);
    if (a.box) { a.box.visible = !!av.caseAt && av.group.visible; if (av.caseAt) { a.box.position.copy(av.caseAt); a.box.quaternion.copy(av.caseQ); a.box.scale.setScalar(av.look.height); a.box.userData.set(av.caseOpen, !!inp.cased); } }
    a.cue.visible = av.cueOn && inp.hasCue && !inp.cased; a.cue.position.copy(av.cueTip); a.cue.quaternion.setFromUnitVectors(V(0, 0, 1), av.cueDir).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), av.cueRoll)); a.chalk.visible = !!av.chalkPos; const hue = CHALKS[a.rubC].color; if (av.chalkPos) { a.chalk.position.copy(av.chalkPos); a.chalk.quaternion.copy(av.chalkQ); a.chalk.userData.setColor(hue); }
    a.dust.visible = av.rub >= 0; if (a.dust.visible) { a.dust.position.copy(av.cueTip); a.dust.userData.set(av.rub, hue); } if (av.rub >= 0) tintTip(a.cue, Math.max(a.tip.n, av.rub / 1.4), hue); else tintTip(a.cue, a.tip.n, CHALKS[a.tip.c].color);
    a.food.visible = !!av.prop; if (av.prop) { a.food.position.copy(av.prop.p); a.food.quaternion.copy(av.prop.q); a.food.userData.show(av.prop.k); }
    if (bt && bt.k !== a.bottleK) { disposeTree(a.bottle); a.bottle = makeVessel(bt.k); a.bottleK = bt.k; this.eng.scene.add(a.bottle); } a.bottle.visible = !!bt; if (bt) { if (av.bottlePos) { a.bottle.position.copy(av.bottlePos); a.bottle.quaternion.copy(av.bottleQ); } else a.bottle.visible = false; a.bottle.userData.level(bt.f); a.bottle.userData.cap?.(inp.gesture === 'pegar' && av.gestT < 2.35 && bt.f === 1); }
    const onTable = a.vape.at === 'mesa'; a.pod.visible = onTable || !!av.podPos; if (a.pod.visible) { const drag = inp.gesture === 'tragar'; a.glow += ((drag ? 1 : 0) - a.glow) * (1 - Math.exp(-(drag ? 5 : 9) * dt)); a.pod.userData.led(a.glow); if (onTable) { a.pod.position.set(a.vape.x, this.H + this.spec.railTop + POD.thick / 2 + 0.001, a.vape.z); a.pod.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)).premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), a.vape.a)); a.pod.scale.setScalar(1); } else { a.pod.position.copy(av.podPos!); a.pod.quaternion.copy(av.podQ); a.pod.scale.setScalar(av.look.height); } }
    if (inp.aim) { const st = stance(this.spec, { x: inp.aim.cue.x, z: inp.aim.cue.z, dir: inp.aim.dir }, av.lefty); a.rest.visible = st.rest; a.rest.position.set(inp.aim.cue.x - st.d.x * 0.5, this.H, inp.aim.cue.z - st.d.z * 0.5); a.rest.rotation.y = inp.yaw + 0.06; } else a.rest.visible = false;
  }
  /** Corpos na frente da mira ficam translúcidos. */
  clearView(aiming: boolean) { const c = this.eng.cam, f = c.getWorldDirection(V()); for (const a of this.actors.values()) { if (a.av.self) continue; const d = a.inp.pos.clone().setY(c.position.y).sub(c.position), al = d.dot(f), near = aiming ? al > 0 && al < 3.2 && d.addScaledVector(f, -al).length() < 0.55 : d.length() < 0.5; a.av.fade(near ? 0.18 : 1); a.cue.visible &&= !near; } }

  // ---- tacada em reprodução ----
  beginShot(i: ShotInfo, a: Actor | undefined) { this.spin.clear(); if (a && !i.own) { a.inp.aim ??= this.aimOf({ x: i.before[0].x, z: i.before[0].z, dir: i.dir, elev: i.elev, pull: 0.1, ox: i.ox, oy: i.oy, rest: false }); a.inp.aim.cue.set(i.before[0].x, this.H + this.spec.ballRadius, i.before[0].z); a.inp.aim.dir = i.dir; this.standAt(a); a.strike = { t: 0, from: Math.max(0.06, a.inp.aim.pull, 0.05 + 0.22 * i.force) }; } }
  showPlay(p: Playback, dt: number) {
    if (!p.active) { sound.rolling(null, 0); return; } let sum = 0; const mid = V(), ax = V(), dq = new THREE.Quaternion();
    for (const [n] of p.tracks) { const s = p.sample(n), m = this.balls.mesh.get(n); if (!s || !m) continue; if (s.y < -0.08 && s.done) { if (m.visible) { if (n) this.balls.drop(n, true); m.visible = false; } continue; } if (s.done && s.y < 0) continue; m.position.set(s.x, this.H + s.y, s.z); const w = Math.hypot(s.wx, s.wy, s.wz); if (!s.done && Math.abs(s.y - this.spec.ballRadius) < 0.004) { sum += w * this.spec.ballRadius; mid.addScaledVector(m.position, w * this.spec.ballRadius); } if (w > 0.01 && p.t > 0 && !s.done) m.quaternion.premultiply(dq.setFromAxisAngle(ax.set(s.wx / w, s.wy / w, s.wz / w), w * dt * p.speed)); }
    this.balls.sync(); sound.rolling(sum > 0.01 ? mid.divideScalar(sum) : null, sum * p.speed);
  }
  impact(e: SimEvent) { const at = { x: 'x' in e ? e.x : 0, y: this.H + 0.03, z: 'z' in e ? e.z : 0 }; if (e.k === 'ball') sound.impact('bola', at, e.v); else if (e.k === 'cushion') sound.impact('borracha', at, e.v); else if (e.k === 'strike') sound.impact(e.miss ? 'falha' : 'sola', at, 1.5 + e.v * 0.5); else if (e.k === 'land') sound.play(e.wood ? 'quique' : 'pano', at, Math.min(1, e.v * 0.45)); else if (e.k === 'off') this.copa.ballOff(e); else if (e.k === 'glass') this.copa.knock(e); else if (e.k === 'pocket') { sound.play('couro', at, Math.min(1, 0.45 + e.v * 0.2)); if (e.a) sound.play('trilho', this.table.tray, 0.5, 1, 'bolas', 9000, 0.35); } }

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
    let open = 0, held = false; for (const a of this.actors.values()) if (a.inp.gesture === 'pegar') { const g = a.av.gestT; if (g > 0.3 && g < 1.75) open = 1; if (g > ACTS.pegar.at && g < 2.4) held = true; } this.doorA += (open - this.doorA) * (1 - Math.exp(-7 * dt)); this.room.fridge.door.rotation.y = this.doorA * 1.75; this.room.fridge.pick.visible = !held;
    this.room.update(t, dt, this.streak); setRoomLights(this.soft); this.clockMin += dt / 12; this.room.setClock(this.clockMin); this.balls.update(); this.pour(); this.copa.update(dt); this.balls.sync(); const m = this.mirror?.userData.r as THREE.Object3D | undefined; if (m) { const c = this.eng.cam, d = c.position.distanceTo(this.room.mirror.pos), n = V(Math.sin(this.room.mirror.yaw), 0, Math.cos(this.room.mirror.yaw)); m.visible = this.studio || (d < 4.5 && c.position.clone().sub(this.room.mirror.pos).dot(n) > 0 && c.getWorldDirection(V()).dot(n) < 0.3); }
  }
  /** Quem está servindo: o fio que cai da garrafa ao copo do amigo. */
  private pour() { for (const a of this.actors.values()) if (a.inp.gesture === 'servir' && a.av.gestT > 0.72 && a.av.gestT < 1.5 && a.av.bottlePos) { const o = this.partner(a, true); if (!o) continue; const from = V(0, 0.226, 0).applyQuaternion(a.av.bottleQ).add(a.av.bottlePos), to = o.av.bottlePos?.clone().add(V(0, 0.03, 0)) ?? from.clone().add(V(0, -0.12, 0)); if (to.y > from.y) to.y = from.y - 0.05; return this.copa.pour(from, to); } this.copa.pour(null); }
  /** Antes dos avatares: campo de visão do quadro, para não desenhar quem está fora dele. */
  look() { const c = this.eng.cam; c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)); }
  render(moving = true) { this.eng.shadows(moving); this.eng.r.render(this.eng.scene, this.eng.cam); }
}
