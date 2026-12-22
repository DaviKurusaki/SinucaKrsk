/** Cerveja: pegar na geladeira, beber, apoiar na tabela e guardar. O estado vive no ator e viaja na pose. */
import * as THREE from 'three';
import type { Pose } from '@krsk/protocol';
import { ACTS } from '../render/avatar.ts';
import { sound } from '../core/audio.ts';
import { ALC } from './festa.ts';
import type { Player } from './player.ts';
import type { Actor, World } from './world.ts';

export type Beer = NonNullable<Pose['b']>;
const GOLE = 0.2, V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp;

/** Ponto livre da madeira mais próximo, longe das caçapas. */
export function railSpot(S: World['spec'], x: number, z: number) {
  const L = S.length / 2, W = S.width / 2, m = 0.05 + (S.railWidth - 0.05) / 2, long = Math.abs(z) - W > Math.abs(x) - L || Math.abs(x) < L;
  if (long) { const lim = L - 0.16; let q = clamp(x, -lim, lim); if (Math.abs(q) < 0.17) q = (Math.sign(q) || 1) * 0.17; return { x: q, z: (Math.sign(z) || 1) * (W + m) }; }
  return { x: Math.sign(x) * (L + m), z: clamp(z, -W + 0.16, W - 0.16) };
}
export class BeerBar {
  private p: Player; private w: World; private hint: (s: string) => void;
  constructor(p: Player, w: World, hint: (s: string) => void) { this.p = p; this.w = w; this.hint = hint; }
  get inHand() { return this.self?.beer?.w === 'mao'; }
  self: Actor | null = null;
  /** O que dá para fazer com E no lugar em que o jogador está. */
  near(look: (v: THREE.Vector3) => number): { t: string; f: () => void } | null {
    const a = this.self, p = this.p, f = this.w.room.fridge, b = a?.beer; if (!a || p.act || p.state !== 'livre') return null; const d = Math.hypot(f.pos.x - p.pos.x, f.pos.z - p.pos.z);
    if (d < 1.45 && look(V(f.pos.x, d < 0.8 ? p.camPos.y : 1.25, f.pos.z)) > 0.6) { if (!b) return { t: 'Pegar uma cerveja', f: () => this.fridge(true) }; if (b.w === 'mao') return b.f > 0.01 ? { t: 'Guardar a cerveja', f: () => this.fridge(false) } : { t: 'Trocar a garrafa vazia', f: () => this.fridge(true) }; return { t: 'Pegar outra cerveja', f: () => this.fridge(true) }; }
    if (b?.w === 'mesa') { const at = V(b.x, this.w.H + 0.1, b.z), r = Math.hypot(b.x - p.pos.x, b.z - p.pos.z); if (r < 0.95 && look(at) > 0.6) return { t: 'Pegar a garrafa', f: () => this.rail(false) }; }
    if (b?.w === 'mao') { const s = railSpot(this.w.spec, p.pos.x, p.pos.z), r = Math.hypot(s.x - p.pos.x, s.z - p.pos.z); if (r < 0.72 && look(V(s.x, this.w.H, s.z)) > 0.15) return { t: 'Apoiar a garrafa na tabela', f: () => this.rail(true) }; }
    return null;
  }
  private fridge(take: boolean) {
    const a = this.self!, p = this.p, f = this.w.room.fridge; p.crouch = 0;
    p.start('pegar', { focus: () => f.slot, stand: f.stand, face: f.yaw + Math.PI, marks: [[0.35, () => sound.play('porta', f.pos, 0.5, 1, 'passos')], [ACTS.pegar.at, () => { sound.play('vidro', f.slot, 0.35, 1, 'passos'); a.beer = take ? { w: 'mao', f: 1, x: 0, z: 0 } : null; }], [1.95, () => sound.play('porta', f.pos, 0.6, 0.8, 'passos')], [2.35, () => { if (take) sound.play('tampa', p.camPos, 0.5, 1, 'passos'); }]] });
  }
  private rail(put: boolean) {
    const a = this.self!, p = this.p, b = a.beer!, s = put ? railSpot(this.w.spec, p.pos.x, p.pos.z) : { x: b.x, z: b.z }, at = V(s.x, this.w.H + this.w.spec.railTop, s.z); p.crouch = 0; b.x = s.x; b.z = s.z;
    p.start('apoiar', { focus: () => at.clone().add(V((s.x - p.pos.x) * 0.2, 0, (s.z - p.pos.z) * 0.2)), face: Math.atan2(s.x - p.pos.x, s.z - p.pos.z), marks: [[ACTS.apoiar.at, () => { b.w = put ? 'mesa' : 'mao'; sound.play('vidro', at, put ? 0.5 : 0.2, put ? 0.8 : 1, 'passos'); }]] });
  }
  drink() {
    const a = this.self, b = a?.beer, p = this.p; if (!a || p.act) return; if (p.aiming) return this.hint('Levante da mira antes de beber.');
    if (!b) return this.hint('Pegue uma cerveja na geladeira primeiro.'); if (b.w === 'mesa') return this.hint('A garrafa está na tabela. Chegue perto e pegue de volta.'); if (b.f < 0.01) return this.hint('Acabou. Troque a garrafa na geladeira.');
    p.start('beber', { move: true, marks: [[1.25, () => sound.play('gole', p.camPos, 0.5, 1, 'passos')], [1.6, () => sound.play('gole', p.camPos, 0.45, 1.06, 'passos')], [ACTS.beber.at, () => { b.f = b.f - GOLE < 0.05 ? 0 : b.f - GOLE; a.alc = Math.min(ALC.max, a.alc + ALC.sip); }]] });
  }
  /** Afasta a garrafa quando ela ficaria debaixo do taco, do braço de apoio ou do corpo. */
  clear(dt: number) { for (const a of this.w.actors.values()) if (!a.want) this.shove(a.beer, dt); }
  private shove(b: Beer | null | undefined, dt: number) {
    const l = this.p.aimLine(), S = this.w.spec; if (!b || b.w !== 'mesa' || !l) return; const dx = Math.cos(l.dir), dz = Math.sin(l.dir), rx = b.x - l.cue.x, rz = b.z - l.cue.z, al = rx * dx + rz * dz, si = rx * -dz + rz * dx; if (al > 0.05 || Math.abs(si) > 0.42) return;
    const long = Math.abs(b.z) > S.width / 2, ax = long ? 'x' : 'z', k = long ? -dz : dx, go = (Math.sign(si) || 1) * (Math.sign(k) || 1), old = b[ax]; let to = old + go * dt * 1.4; if (long && Math.abs(to) < 0.17) to = go * 0.17; const lim = (long ? S.length : S.width) / 2 - 0.16; b[ax] = Math.abs(to) > lim ? Math.sign(to) * lim : to;
  }
}
