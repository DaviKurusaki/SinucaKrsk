/** Tudo o que sai da mão e fica no salão: garrafas apoiadas (quantas couberem), coisas que caem e quebram, poças, cacos e bolas no chão. */
import * as THREE from 'three';
import { DRINKS, standOf, type Fx } from '@krsk/protocol';
import type { SimEvent, Stand, Wet } from '@krsk/physics';
import { StandSet, VESSELS, makeShards, makeStain, makeVessel, type Stood } from '../render/copa.ts';
import { disposeTree } from '../render/build.ts';
import { sound } from '../core/audio.ts';
import type { AimLine } from '../render/avatar.ts';
import type { World } from './world.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, G = 9.8, UP = V(0, 1, 0);
interface Drop { m: THREE.Group; n: number; f: number; p: THREE.Vector3; v: THREE.Vector3; w: THREE.Vector3; mine: boolean; t: number; /** Tombou para dentro: deita na tabela e derrama antes de rolar para fora. */ lay: { out: THREE.Vector3; wet: boolean } | null; rest: number }
interface Mess { g: THREE.Group; p: THREE.Vector3; t: number; /** Raio da poça; zero para cacos secos. */ r: number }
export interface FloorBall { n: number; m: THREE.Mesh; p: THREE.Vector3; v: THREE.Vector3; t: number; still: boolean }
/** Distância mínima entre duas peças na madeira. */
const GAP = 0.078;
export class Copa {
  items = new Map<number, Stood>(); balls = new Map<number, FloorBall>(); mess: Mess[] = []; private drops: Drop[] = []; private stand = new StandSet(); root = new THREE.Group(); private dirty = true; private touching = new Set<number>(); private pools: THREE.Mesh[] = []; private wetKey = ''; private acc = 0;
  /** Avisa os outros. */ send: (e: Fx) => void = () => {};
  /** Derramou no pano: quem derrubou avisa o árbitro. */ spill: (x: number, z: number, a: number) => void = () => {};
  hint: (s: string) => void = () => {};
  /** Outras coisas deitadas na madeira, que também ocupam lugar: os pods. */ extra: () => { x: number; z: number }[] = () => [];
  private w: World;
  constructor(w: World) { this.w = w; this.root.add(this.stand.group); w.eng.scene.add(this.root); }
  clear() { this.items.clear(); this.touching.clear(); for (const d of this.drops) disposeTree(d.m); for (const q of this.mess) disposeTree(q.g); for (const b of this.balls.values()) b.m.removeFromParent(); this.drops = []; this.mess = []; this.balls.clear(); this.wet([]); this.dirty = true; }

  // ---- garrafas apoiadas: sem limite, só não dá para pôr uma dentro da outra
  /** Lugar livre na madeira mais perto do ponto pedido, longe das caçapas. `ok` afasta lugares ruins. */
  spot(x: number, z: number, ok: (x: number, z: number) => boolean = () => true, skip = -1): { x: number; z: number } | null {
    const S = this.w.spec, L = S.length / 2, W = S.width / 2, m = 0.05 + (S.railWidth - 0.05) / 2, all: [number, number][] = [];
    for (const s of [-1, 1]) { for (let q = 0.17; q <= L - 0.16; q += 0.02) for (const t of [-1, 1]) all.push([q * t, s * (W + m)]); for (let q = 0; q <= W - 0.16; q += 0.02) all.push([s * (L + m), q], [s * (L + m), -q]); }
    let b: { x: number; z: number } | null = null, bd = 1e9; const near = [...[...this.items.values()].filter((q) => q.i !== skip), ...this.extra()]; for (const [px, pz] of all) { const d = Math.hypot(px - x, pz - z); if (d >= bd || near.some((q) => Math.hypot(q.x - px, q.z - pz) < GAP) || !ok(px, pz)) continue; bd = d; b = { x: px, z: pz }; } return b;
  }
  put(n: number, f: number, x: number, z: number) { const q: Stood = this.r({ i: Math.floor(Math.random() * 2 ** 31), n, f, x, z }); this.items.set(q.i, q); this.dirty = true; this.send({ k: 'por', ...q }); return q.i; }
  take(i: number) { const q = this.items.get(i); if (!q) return null; this.items.delete(i); this.dirty = true; this.send({ k: 'tirar', i }); return q; }
  /** Obstáculos para a física. */
  stands(): Stand[] { return [...this.items.values()].map(standOf); }
  private shown = new Set<number>();
  /** Replay: põe de volta na mesa só as garrafas que a jogada derrubou. */
  props(l: Stand[]) { for (const i of this.shown) this.items.delete(i); this.shown.clear(); for (const q of l) if (!this.items.has(q.i)) { this.items.set(q.i, { i: q.i, n: Math.min(VESSELS.length - 1, q.n), f: q.f, x: q.x, z: q.z }); this.shown.add(q.i); } this.dirty = true; }
  /** A bola acertou em cheio. A física é a mesma para todos, então cada um derruba a sua sem avisar ninguém. */
  knock(e: SimEvent & { k: 'glass' }) {
    const q = this.items.get(e.i); if (!q) return; this.items.delete(e.i); this.dirty = true; const v = V(e.vx, 0, e.vz), out = this.outward(q.x, q.z), go = v.dot(out); if (go < 0.7) v.addScaledVector(out, 0.7 - go); const at = V(q.x, this.w.H + this.w.spec.railTop + VESSELS[q.n].r + 0.01, q.z);
    sound.play(VESSELS[q.n].glass ? 'brinde' : 'lata', at, Math.min(1, 0.5 + e.v * 0.15), 0.9, 'bolas'); this.fall({ k: 'cair', i: q.i, n: q.n, f: q.f, x: at.x, y: at.y, z: at.z, vx: v.x, vz: v.z }, false, 0.9 + Math.min(0.8, e.v * 0.15)); if (!this.shown.has(e.i)) this.hint(e.a ? `A bola ${e.a} acertou em cheio!` : 'Strike! A branca acertou em cheio.');
  }
  private r(q: Stood) { const f = (v: number) => Math.round(v * 1e3) / 1e3; return { i: q.i, n: q.n, f: f(q.f), x: f(q.x), z: f(q.z) }; }
  /** Ao entrar na mira, o jogador abre espaço: o que estava bem debaixo do taco vai para o lado. */
  makeRoom(l: AimLine) { const dx = Math.cos(l.dir), dz = Math.sin(l.dir), side = (x: number, z: number) => Math.abs((x - l.cue.x) * -dz + (z - l.cue.z) * dx), behind = (x: number, z: number) => (x - l.cue.x) * dx + (z - l.cue.z) * dz < 0.05; let n = 0; for (const q of this.items.values()) { if (!behind(q.x, q.z) || side(q.x, q.z) > 0.12) continue; const s = this.spot(q.x, q.z, (x, z) => !behind(x, z) || side(x, z) > 0.17, q.i); if (!s) continue; Object.assign(q, this.r({ ...q, ...s })); n++; this.send({ k: 'por', ...q }); } if (n) { this.dirty = true; sound.play('vidro', l.cue, 0.15, 0.8, 'passos', 5000); } this.touching.clear(); }
  /** O taco passou por cima da madeira: o que ele encosta de lado, ele derruba. */
  sweep(l: AimLine) {
    if (!this.items.size) return; const dx = Math.cos(l.dir), dz = Math.sin(l.dir), t = Math.tan(l.elev), top = this.w.H + this.w.spec.railTop, y0 = l.cue.y + l.oy * this.w.spec.ballRadius;
    for (const q of [...this.items.values()]) { const rx = q.x - l.cue.x, rz = q.z - l.cue.z, al = -(rx * dx + rz * dz), si = rx * -dz + rz * dx, K = VESSELS[q.n], y = y0 + al * t, hit = al > 0.02 && al < 1.5 && Math.abs(si) < K.r + 0.012 && y < top + K.h && y > top; if (!hit) { if (Math.abs(si) > K.r + 0.02) this.touching.delete(q.i); continue; } if (this.touching.has(q.i)) continue; this.topple(q, Math.random() < 0.5, V(-dz * Math.sign(si || 1), 0, dx * Math.sign(si || 1))); }
  }
  /** Marca o que já encosta no taco no começo da mira, para não cair do nada. */
  settle(l: AimLine) { const dx = Math.cos(l.dir), dz = Math.sin(l.dir); for (const q of this.items.values()) if (Math.abs((q.x - l.cue.x) * -dz + (q.z - l.cue.z) * dx) < 0.05) this.touching.add(q.i); }
  outward(x: number, z: number) { const S = this.w.spec; return Math.abs(z) - S.width / 2 > Math.abs(x) - S.length / 2 ? V(0, 0, Math.sign(z)) : V(Math.sign(x), 0, 0); }
  topple(q: Stood, inside: boolean, push = V()) {
    this.items.delete(q.i); this.dirty = true; const v = this.outward(q.x, q.z).multiplyScalar(0.55 + Math.random() * 0.4).addScaledVector(push, 0.35); const e: Fx = { k: 'cair', i: q.i, n: q.n, f: q.f, x: q.x, y: this.w.H + this.w.spec.railTop, z: q.z, vx: v.x, vz: v.z, d: inside }; this.fall(e, true); this.send(e);
    if (inside && q.f > 0.02) this.hint(`${DRINKS[q.n].name} derramada no pano! A poça freia as bolas até secar.`.replace('Copo de cerveja derramada', 'Cerveja derramada').replace(/^(Café|Guaraná) derramada/, '$1 derramado')); else this.hint('Eita, derrubou!');
  }
  /** Algo começa a cair: da mão, com a velocidade de quem soltou, ou da madeira. */
  fall(e: Fx, mine: boolean, up = e.vy ?? 0) {
    const n = Math.min(VESSELS.length - 1, e.n ?? 0), f = e.f ?? 0, m = makeVessel(n), p = V(e.x, e.y, e.z), out = this.outward(p.x, p.z), v = V(e.vx, up, e.vz); m.userData.level(f); m.position.copy(p); this.root.add(m); const fromTable = e.i !== undefined;
    if (fromTable) { sound.play(VESSELS[n].glass ? 'vidro' : 'lata', p, 0.6, 0.9, 'passos'); }
    const ax = UP.clone().cross(v.lengthSq() > 0.01 ? v : out).normalize(); this.drops.push({ m, n, f, p, v, w: ax.multiplyScalar(fromTable ? 7 : 2 + Math.random() * 3), mine, t: 0, lay: e.d ? { out, wet: false } : null, rest: 0 });
  }
  private onCloth(p: THREE.Vector3) { const S = this.w.spec; return Math.abs(p.x) < S.length / 2 && Math.abs(p.z) < S.width / 2; }
  private stepDrop(d: Drop, dt: number): boolean {
    const S = this.w.spec, K = VESSELS[d.n], top = this.w.H + S.railTop, q = d.m.quaternion; d.t += dt;
    if (d.lay) {
      // tomba para dentro girando na base, gorgoleja um pouco e rola de volta para fora da madeira
      const { out } = d.lay, a = Math.min(1, d.t / 0.32), ax = UP.clone().cross(out.clone().negate()); if (d.t < 1.7) { q.setFromAxisAngle(ax, a * a * 1.62); d.m.position.copy(d.p).addScaledVector(out, K.r * a).add(V(0, K.r * a, 0)); }
      if (!d.lay.wet && a >= 1) { d.lay.wet = true; sound.play(K.glass ? 'vidro' : 'lata', d.p, 0.8, 0.8, 'passos'); if (d.f > 0.02) { sound.play('liquido', d.p, 0.7, 1, 'passos'); const c = d.p.clone().addScaledVector(out, -(K.h + 0.09)); if (d.mine) this.spill(clamp(c.x, -S.length / 2, S.length / 2), clamp(c.z, -S.width / 2, S.width / 2), d.f); } }
      if (d.t > 0.4) { d.f = Math.max(0, d.f - dt * 0.9); d.m.userData.level(d.f); } if (d.t < 1.7) return true;
      d.p.copy(d.m.position); d.v.copy(out).multiplyScalar(0.75).setY(0.5); d.w.copy(UP.clone().cross(out)).multiplyScalar(6); d.lay = null; return true;
    }
    d.v.y -= G * dt; d.p.addScaledVector(d.v, dt); const wl = d.w.length(); if (wl > 0.01) q.premultiply(new THREE.Quaternion().setFromAxisAngle(d.w.clone().divideScalar(wl), wl * dt)); d.m.position.copy(d.p); this.walls(d.p, d.v, K.r, d.p.y < this.w.H - 0.1);
    const floor = this.w.room.floor(d.p.x, d.p.z), over = Math.abs(d.p.x) < S.length / 2 + S.railWidth && Math.abs(d.p.z) < S.width / 2 + S.railWidth;
    if (over && d.v.y < 0 && d.p.y < top + K.r && d.p.y > this.w.H - 0.12) {
      // caiu em cima da mesa: derrama se pegou no pano e escorrega para o chão pelo lado mais perto
      const on = this.onCloth(d.p), out = this.outward(d.p.x, d.p.z); d.p.y = top + K.r; if (d.f > 0.02 && on) { sound.play('liquido', d.p, 0.7, 1, 'passos'); if (d.mine) this.spill(d.p.x, d.p.z, d.f); d.f = 0; d.m.userData.level(0); } sound.play(K.glass ? 'vidro' : 'lata', d.p, 0.7, 0.85, 'passos'); d.v.copy(out).multiplyScalar(1.5).setY(1.1); d.w.copy(UP.clone().cross(out)).multiplyScalar(8);
    } else if (d.p.y < floor + K.r && d.v.y < 0) {
      if (K.glass) { this.smash(d, floor); return false; }
      const hit = -d.v.y; d.p.y = floor + K.r; d.v.y = hit > 0.7 ? hit * 0.36 : 0; d.v.x *= 0.75; d.v.z *= 0.75; if (hit > 0.7) { sound.play('lata', d.p, Math.min(1, hit * 0.2), d.n === 4 ? 0.6 : 1, 'passos', d.n === 4 ? 1800 : 20000); if (d.f > 0.02) { this.stain(d.p.x, floor, d.p.z, d.n, d.f); d.f = 0; d.m.userData.level(0); } }
      // deita de lado e rola até parar
      const sp = Math.hypot(d.v.x, d.v.z), up = UP.clone().applyQuaternion(q), flat = up.clone().setY(0); if (flat.lengthSq() < 0.01) flat.set(1, 0, 0); q.premultiply(new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(up, flat.normalize()), Math.min(1, dt * 14))); d.w.set(d.v.z, 0, -d.v.x).divideScalar(K.r); const k = Math.max(0, 1 - (dt * 0.7) / Math.max(0.05, sp)); d.v.x *= k; d.v.z *= k; if (sp < 0.05 && !d.v.y) { d.w.set(0, 0, 0); d.rest += dt; }
    }
    d.m.position.copy(d.p).addScaledVector(UP.clone().applyQuaternion(q), d.p.y < floor + 0.2 ? -K.h / 2 : 0); return d.rest < 40;
  }
  private smash(d: Drop, y: number) { sound.play('quebra', d.p, 1, d.n === 0 ? 0.9 : 1.08, 'passos'); const g = new THREE.Group(), s = makeShards(d.n, Math.floor(d.p.x * 997 + d.p.z * 331) | 1); g.add(s); g.position.set(d.p.x, y, d.p.z); this.addMess(g, d.p); if (d.f > 0.02) { sound.play('liquido', d.p, 0.45, 1.1, 'passos', 20000, 0.12); this.stain(d.p.x, y, d.p.z, d.n, d.f); } }
  private stain(x: number, y: number, z: number, n: number, f: number) { const m = makeStain(n === 2 ? '#1d0f07' : n === 4 ? '#3f4a50' : '#4f2f0c'), g = new THREE.Group(), r = 0.12 + 0.2 * Math.sqrt(f); m.scale.setScalar(r); g.add(m); g.position.set(x, y + 0.008, z); this.addMess(g, V(x, y, z), r); }
  private addMess(g: THREE.Group, p: THREE.Vector3, r = 0) { this.root.add(g); this.mess.push({ g, p: p.clone(), t: 0, r }); while (this.mess.length > 40) disposeTree(this.mess.shift()!.g); }
  /** Poça debaixo do pé. */
  slick(p: THREE.Vector3) { return this.mess.find((q) => q.r > 0 && q.t > 0.4 && q.t < 150 && Math.hypot(q.p.x - p.x, q.p.z - p.z) < q.r * 0.75 + 0.06) ?? null; }
  /** Sujeira ao alcance da vassoura. */
  nearMess(p: THREE.Vector3) { return this.mess.filter((q) => Math.hypot(q.p.x - p.x, q.p.z - p.z) < 1.1).sort((a, b) => a.p.distanceTo(p) - b.p.distanceTo(p))[0] ?? null; }
  sweepUp(x: number, z: number) { this.mess = this.mess.filter((q) => { if (Math.hypot(q.p.x - x, q.p.z - z) > 0.45) return true; disposeTree(q.g); return false; }); for (const d of this.drops) if (d.rest > 0 && Math.hypot(d.p.x - x, d.p.z - z) < 1) d.rest = 99; }

  // ---- poças no pano
  wet(l: Wet[]) {
    const k = JSON.stringify(l) + this.w.H; if (k === this.wetKey) return; this.wetKey = k; while (this.pools.length < l.length) { const m = makeStain('#120903'); m.rotation.y = this.pools.length * 1.7; this.root.add(m); this.pools.push(m); }
    this.pools.forEach((m, i) => { const q = l[i]; m.visible = !!q; if (!q) return; m.position.set(q.x, this.w.H + 0.0013, q.z); m.scale.setScalar(q.r); (m.material as THREE.MeshStandardMaterial).opacity = 0.22 + 0.4 * Math.min(1, q.d / 8); });
  }

  // ---- bola que pulou da mesa
  /** Continua a queda a partir do que a física entregou na beirada. O passo é fixo: todos veem a bola parar no mesmo lugar. */
  ballOff(e: SimEvent & { k: 'off' }) { const src = this.w.balls.mesh.get(e.a); if (!src) return; this.pick(e.a, false); const m = new THREE.Mesh(src.geometry, src.material); m.castShadow = true; m.quaternion.copy(src.quaternion); this.root.add(m); this.balls.set(e.a, { n: e.a, m, p: V(e.x, this.w.H + e.y, e.z), v: V(e.vx, e.vy, e.vz), t: 0, still: false }); src.visible = false; }
  /** Recolhe todas as bolas do chão. */
  gather() { for (const n of [...this.balls.keys()]) this.pick(n, false); }
  /** A bola volta para a mesa: apanhada, ou recolocada pela regra. */
  pick(n: number, tell = true) { const b = this.balls.get(n); if (!b) return false; b.m.removeFromParent(); this.balls.delete(n); if (tell) this.send({ k: 'bola', n }); return true; }
  walls(p: THREE.Vector3, v: THREE.Vector3, R: number, table: boolean) {
    const B = this.w.room.bounds, S = this.w.spec, e = 0.45, x0 = B.x0 - 0.2 + R, x1 = B.x1 + 0.2 - R, z0 = B.z0 - 0.2 + R, z1 = B.z1 + 0.2 - R; let hit = 0;
    if (p.x < x0 && v.x < 0) { p.x = x0; hit = -v.x; v.x *= -e; } if (p.x > x1 && v.x > 0) { p.x = x1; hit = v.x; v.x *= -e; } if (p.z < z0 && v.z < 0) { p.z = z0; hit = -v.z; v.z *= -e; } if (p.z > z1 && v.z > 0) { p.z = z1; hit = v.z; v.z *= -e; }
    const bx = table ? [...this.w.room.boxes, { x0: -S.length / 2 + 0.12, x1: S.length / 2 - 0.12, z0: -S.width / 2 + 0.12, z1: S.width / 2 - 0.12 }] : this.w.room.boxes;
    if (p.y < 1) for (const q of bx) { const cx = clamp(p.x, q.x0, q.x1), cz = clamp(p.z, q.z0, q.z1); let nx = p.x - cx, nz = p.z - cz; const d = Math.hypot(nx, nz); if (d >= R) continue; if (d < 1e-6) { const o = [[p.x - q.x0, -1, 0], [q.x1 - p.x, 1, 0], [p.z - q.z0, 0, -1], [q.z1 - p.z, 0, 1]].sort((a, c) => a[0] - c[0])[0]; nx = o[1]; nz = o[2]; p.x += nx * (o[0] + R); p.z += nz * (o[0] + R); } else { nx /= d; nz /= d; p.x = cx + nx * R; p.z = cz + nz * R; } const vn = v.x * nx + v.z * nz; if (vn < 0) { hit = Math.max(hit, -vn); v.x -= (1 + e) * vn * nx; v.z -= (1 + e) * vn * nz; } } return hit;
  }
  private stepBall(b: FloorBall, h: number) {
    if (b.still) return; const R = this.w.spec.ballRadius; b.v.y -= G * h; b.p.addScaledVector(b.v, h); const wall = this.walls(b.p, b.v, R, b.p.y < this.w.H - 0.1), y = this.w.room.floor(b.p.x, b.p.z) + R; if (wall > 0.4) sound.play('quique', b.p, Math.min(1, wall * 0.25), 0.9, 'bolas', 5000);
    if (b.p.y <= y) { b.p.y = y; const hit = -b.v.y; if (hit > 0.35) { sound.play('quique', b.p, Math.min(1, hit * 0.24)); b.v.y = hit * 0.52; b.v.x *= 0.86; b.v.z *= 0.86; } else { b.v.y = 0; const s = Math.hypot(b.v.x, b.v.z), k = s > 0 ? Math.max(0, 1 - (0.32 * h) / s) : 0; b.v.x *= k; b.v.z *= k; if (s < 0.015) b.still = true; } }
    const s = Math.hypot(b.v.x, b.v.z); if (s > 0.01) b.m.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(b.v.z / s, 0, -b.v.x / s), (s * h) / R));
  }
  /** Fio que cai enquanto alguém serve. */ private stream: THREE.Mesh | null = null;
  pour(from: THREE.Vector3 | null, to?: THREE.Vector3) { if (!from || !to) { if (this.stream) this.stream.visible = false; return; } this.stream ??= (() => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.0028, 0.0018, 1, 8), new THREE.MeshStandardMaterial({ color: '#d9921c', transparent: true, opacity: 0.85, roughness: 0.1 })); this.root.add(m); return m; })(); this.stream.visible = true; const d = to.clone().sub(from); this.stream.position.copy(from).addScaledVector(d, 0.5); this.stream.scale.y = d.length(); this.stream.quaternion.setFromUnitVectors(UP, d.normalize()); }
  update(dt: number) {
    if (this.dirty) { this.dirty = false; this.stand.set(this.items.values(), this.w.H + this.w.spec.railTop + 0.001); }
    this.drops = this.drops.filter((d) => { let on = true; for (let t = dt; t > 0 && on; t -= 1 / 90) on = this.stepDrop(d, Math.min(t, 1 / 90)); if (!on) disposeTree(d.m); return on; });
    this.mess = this.mess.filter((q) => { q.t += dt; if (q.t > 150) q.g.scale.setScalar(Math.max(0.01, 1 - (q.t - 150) / 6)); if (q.t < 156) return true; disposeTree(q.g); return false; });
    if (this.balls.size) { this.acc = Math.min(0.5, this.acc + dt); while (this.acc >= 1 / 120) { this.acc -= 1 / 120; for (const b of this.balls.values()) this.stepBall(b, 1 / 120); } for (const b of this.balls.values()) { b.m.position.copy(b.p); if (b.still) b.t += dt; const t = this.w.balls.mesh.get(b.n); if (t) t.visible = false; } } else this.acc = 0;
  }
  /** Notícias de outra pessoa. */
  hear(e: Fx) {
    if (e.k === 'por' && e.i !== undefined) { this.items.set(e.i, { i: e.i, n: Math.min(VESSELS.length - 1, e.n ?? 0), f: e.f ?? 0, x: e.x ?? 0, z: e.z ?? 0 }); this.dirty = true; }
    else if (e.k === 'tirar' && e.i !== undefined) { this.items.delete(e.i); this.dirty = true; } else if (e.k === 'cair') { if (e.i !== undefined) { this.items.delete(e.i); this.dirty = true; } this.fall(e, false); }
    else if (e.k === 'bola') this.pick(e.n ?? -1, false); else if (e.k === 'limpar') this.sweepUp(e.x ?? 0, e.z ?? 0);
  }
}
