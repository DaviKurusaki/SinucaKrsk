/** Cadeiras soltas: dá para puxar, largar e sentar em qualquer lugar. Quem precisa passar empurra a que estiver no caminho. */
import * as THREE from 'three';
import type { Fx } from '@krsk/protocol';
import type { Chair } from '../render/salao.ts';
import { sound } from '../core/audio.ts';
import type { World } from './world.ts';
import type { Player } from './player.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Raio ocupado no chão e distância entre quem puxa e o assento. */
const R = 0.24, ARM = 0.62, AWAY = 1e4;
export class Cadeiras {
  list: Chair[] = []; private by = new Map<number, number>(); private w: World; private room = -1; private from = V(); private scrape = 0; private moved = new Map<number, number>();
  /** Cadeira nas minhas mãos. */ mine = -1;
  send: (e: Fx) => void = () => {};
  constructor(w: World) { this.w = w; }
  /** Salão montado de novo: as cadeiras ficam onde estavam se o lugar é o mesmo. */
  load() { const old = this.w.room.id === this.room ? this.list.map((c) => [c.x, c.z, c.yaw]) : []; this.by.clear(); this.moved.clear(); this.mine = -1; this.room = this.w.room.id; this.list = this.w.room.chairs; this.list.forEach((c, i) => this.put(i, ...((old[i] ?? [c.x, c.z, c.yaw]) as [number, number, number]))); }
  /** Todas de volta ao lugar de origem. */
  reset() { this.by.clear(); this.moved.clear(); this.mine = -1; this.list.forEach((c, i) => this.put(i, ...c.home)); }
  private put(i: number, x: number, z: number, yaw: number, held = false) {
    const c = this.list[i], y = this.w.room.floor(x, z); c.x = x; c.z = z; c.yaw = yaw; c.g.position.set(x, y + (held ? 0.03 : 0), z); c.g.rotation.set(held ? -0.13 : 0, yaw, 0, 'YXZ'); const o = held ? AWAY : 0;
    c.box.x0 = x - 0.21 + o; c.box.x1 = x + 0.21 + o; c.box.z0 = z - 0.21; c.box.z1 = z + 0.21; c.seat.x = x + o; c.seat.z = z; c.seat.y = y + c.y; c.seat.yaw = yaw;
  }
  /** Empurra um círculo para fora de móveis, mesa e paredes; diz quanto ele precisou andar. */
  private fit(p: THREE.Vector3, skip: Chair | null) {
    const S = this.w.spec, b = this.w.room.bounds, a = p.clone(), bx = [...this.w.room.boxes, { x0: -S.length / 2 - S.railWidth, x1: S.length / 2 + S.railWidth, z0: -S.width / 2 - S.railWidth, z1: S.width / 2 + S.railWidth }];
    for (let k = 0; k < 3; k++) for (const q of bx) { if (skip && q === skip.box) continue; const cx = THREE.MathUtils.clamp(p.x, q.x0, q.x1), cz = THREE.MathUtils.clamp(p.z, q.z0, q.z1), dx = p.x - cx, dz = p.z - cz, d = Math.hypot(dx, dz); if (d >= R) continue; if (d > 1e-6) { p.x = cx + (dx / d) * R; p.z = cz + (dz / d) * R; } else { const o = [[p.x - q.x0, -1, 0], [q.x1 - p.x, 1, 0], [p.z - q.z0, 0, -1], [q.z1 - p.z, 0, 1]].sort((m, n) => m[0] - n[0])[0]; p.x += o[1] * (o[0] + R); p.z += o[2] * (o[0] + R); } }
    p.x = THREE.MathUtils.clamp(p.x, b.x0, b.x1); p.z = THREE.MathUtils.clamp(p.z, b.z0, b.z1); return a.sub(p).length();
  }
  /** Lugar livre para ficar em pé ao lado de um assento, de preferência à frente. */
  exit(x: number, z: number, yaw: number) { let best = V(x + Math.sin(yaw) * 0.55, 0, z + Math.cos(yaw) * 0.55), bd = 1e9; for (const a of [0, 0.8, -0.8, 1.57, -1.57, 2.4, -2.4, 3.14]) { const p = V(x + Math.sin(yaw + a) * 0.55, 0, z + Math.cos(yaw + a) * 0.55), d = this.fit(p, null); if (d < bd - 0.02) { bd = d; best = p; } } return best; }
  of(seat: object | null) { return this.list.findIndex((c) => c.seat === seat); }
  heldBy(i: number) { return this.by.get(i); }
  private tell(i: number, d: boolean) { const c = this.list[i], f = (n: number) => Math.round(n * 1e3) / 1e3; this.send({ k: 'cadeira', i, x: f(c.x), z: f(c.z), a: f(((c.yaw % 6.28318) + 9.42478) % 6.28318 - 3.14159), d }); }
  grab(i: number, p: Player) { if (this.by.has(i)) return; this.mine = i; const c = this.list[i]; p.yaw = Math.atan2(c.x - p.pos.x, c.z - p.pos.z); p.pitch = -0.35; p.crouch = 0; this.from.set(c.x, 0, c.z); this.put(i, c.x, c.z, c.yaw, true); this.tell(i, true); sound.play('arrasta', this.from, 0.5, 1, 'passos', 6000); }
  /** Larga onde está. Devolve o assento, para quem quer sentar em seguida. */
  release() { const i = this.mine; if (i < 0) return null; this.mine = -1; const c = this.list[i], p = V(c.x, 0, c.z); this.fit(p, c); this.put(i, p.x, p.z, c.yaw); this.tell(i, false); sound.play('tombo', c.g.position, 0.25, 1.7, 'passos', 5000); return c.seat; }
  /** Depois do passo do jogador: a cadeira vai na frente dele, e o que segura a cadeira segura os dois. */
  follow(p: Player) {
    if (this.mine < 0) return; const c = this.list[this.mine], f = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)), t = p.pos.clone().setY(0).addScaledVector(f, ARM), q = t.clone(); if (this.fit(q, c) > 1e-4) { p.pos.x += q.x - t.x; p.pos.z += q.z - t.z; }
    const k = 0.35; this.put(this.mine, c.x + (q.x - c.x) * k, c.z + (q.z - c.z) * k, p.yaw, true);
  }
  /** Alguém precisa do espaço: a cadeira escorrega para o lado, com quem estiver nela. */
  private shove(i: number, at: THREE.Vector3, need: number, p: Player | null) {
    const c = this.list[i]; let dx = c.x - at.x, dz = c.z - at.z; const d = Math.hypot(dx, dz); if (d >= need) return; if (d < 1e-3) { dx = Math.sin(c.yaw); dz = Math.cos(c.yaw); } else { dx /= d; dz /= d; }
    let best: THREE.Vector3 | null = null, bd = -1; for (const a of [0, 0.7, -0.7, 1.4, -1.4, 2.4, -2.4]) { const cs = Math.cos(a), sn = Math.sin(a), q = V(at.x + (dx * cs - dz * sn) * need, 0, at.z + (dx * sn + dz * cs) * need); this.fit(q, c); const l = Math.min(need, Math.hypot(q.x - at.x, q.z - at.z)) - Math.abs(a) * 0.02; if (l > bd) { bd = l; best = q; } }
    if (!best) return; const s = Math.hypot(best.x - c.x, best.z - c.z); if (s < 0.004) return; const k = Math.min(1, 0.09 / s), nx = c.x + (best.x - c.x) * k, nz = c.z + (best.z - c.z) * k; if (p) { p.pos.x += nx - c.x; p.pos.z += nz - c.z; } this.put(i, nx, nz, c.yaw); this.moved.set(i, 0.25); sound.play('arrasta', c.g.position, 0.35, 1, 'passos', 6000);
  }
  update(dt: number, p: Player, me: number, local: boolean) {
    // nas mãos dos outros, a cadeira anda com eles; se a pessoa sai da sala, fica onde parou
    for (const [i, s] of this.by) { const a = this.w.actors.get(s), c = this.list[i]; if (!a) { this.by.delete(i); this.put(i, c.x, c.z, c.yaw); continue; } const I = a.inp, k = 1 - Math.exp(-14 * dt); this.put(i, c.x + (I.pos.x + Math.sin(I.yaw) * ARM - c.x) * k, c.z + (I.pos.z + Math.cos(I.yaw) * ARM - c.z) * k, I.yaw, true); }
    if (this.mine >= 0) { const c = this.list[this.mine], at = V(c.x, 0, c.z), v = at.distanceTo(this.from) / Math.max(dt, 1e-3); this.from.copy(at); if ((this.scrape -= dt) <= 0 && v > 0.15) { this.scrape = 0.33; sound.play('arrasta', c.g.position, Math.min(0.45, 0.15 + v * 0.25), 0.95 + Math.random() * 0.1, 'passos', 6000); } }
    const sat = p.state === 'sentado' ? this.of(p.seat) : -1;
    this.list.forEach((_, i) => { if (this.by.has(i) || i === this.mine) return; if (p.aiming && i !== sat) this.shove(i, p.pos, 0.5, null); for (const [id, a] of this.w.actors) { if (id === me || a.inp.state === 'sentado') continue; if (i === sat) this.shove(i, a.inp.pos, 0.52, p); else if (local) this.shove(i, a.inp.pos, 0.46, null); } });
    for (const [i, t] of this.moved) if (t - dt <= 0) { this.moved.delete(i); this.tell(i, false); } else this.moved.set(i, t - dt);
  }
  hear(seat: number, e: Fx) { const i = e.i ?? -1, c = this.list[i]; if (!c) return; if (e.d && this.w.actors.has(seat)) { if (i === this.mine) { if (seat > (this.me ?? 0)) return; this.mine = -1; } this.by.set(i, seat); return; } this.by.delete(i); if (i !== this.mine) this.put(i, e.x ?? c.x, e.z ?? c.z, e.a ?? c.yaw); }
  /** Meu lugar na sala, para desempatar quando dois pegam juntos. */ me: number | null = null;
}
