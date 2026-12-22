/** O bot também bebe: busca a garrafa, dá uns goles na vez do outro e apoia na tabela antes de jogar. */
import * as THREE from 'three';
import { ACTS } from '../render/avatar.ts';
import { sound } from '../core/audio.ts';
import { railSpot } from './beer.ts';
import { ALC, tipsy } from './festa.ts';
import type { LocalSession } from './session.ts';
import type { Actor, World } from './world.ts';

type G = 'pegar' | 'apoiar' | 'beber' | 'brindar';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class BotBar {
  private g: G | null = null; private t = 0; private fx: (() => void) | null = null; private face: number | undefined; private goal: '' | G = ''; private next = 6; private put: { x: number; z: number } | null = null;
  private w: World; constructor(w: World) { this.w = w; }
  reset() { this.g = null; this.fx = null; this.goal = ''; this.next = 6; this.put = null; }
  /** Começa a noite com a garrafa já na tabela, perto do lugar dele. */
  greet(a: Actor) { const s = railSpot(this.w.spec, a.inp.pos.x, a.inp.pos.z); a.beer = { w: 'mesa', f: 1, x: s.x, z: s.z }; }
  private start(g: G, face: number | undefined, fx: () => void) { this.g = g; this.t = 0; this.face = face; this.fx = fx; }
  toast(a: Actor, to: THREE.Vector3) { if (!this.g && !a.inp.aim) { a.path = []; this.goal = ''; this.start('brindar', Math.atan2(to.x - a.inp.pos.x, to.z - a.inp.pos.z), () => {}); this.next = 0.1; } }
  /** De pé, do lado de fora da tabela, em frente à garrafa. */
  private side(p: { x: number; z: number }) { const S = this.w.spec, long = Math.abs(p.z) > S.width / 2, k = S.railWidth + 0.34; return long ? V(p.x, 0, Math.sign(p.z) * (S.width / 2 + k)) : V(Math.sign(p.x) * (S.length / 2 + k), 0, p.z); }
  /** Lugar livre na madeira: perto de onde ele está e longe da linha do próprio taco. */
  private spot(a: Actor, c: { x: number; z: number }, dir: number) {
    const S = this.w.spec, dx = Math.cos(dir), dz = Math.sin(dir); let best = railSpot(S, a.inp.pos.x, a.inp.pos.z), bs = 1e9; for (let i = 0; i < 28; i++) { const u = (i / 28) * Math.PI * 2, s = railSpot(S, Math.cos(u) * S.length, Math.sin(u) * S.length * 0.8), rx = s.x - c.x, rz = s.z - c.z, al = rx * dx + rz * dz, si = Math.abs(rx * -dz + rz * dx); if (al < 0.12 && si < 0.62) continue; const d = this.side(s).distanceTo(a.inp.pos); if (d < bs) { bs = d; best = s; } } return best;
  }
  /** Devolve verdadeiro enquanto o bot está ocupado com a garrafa; a tacada espera. */
  update(s: LocalSession, a: Actor, dt: number, me: THREE.Vector3): boolean {
    const I = a.inp, b = s.botShot, mine = !!b?.move.intent, w = this.w; if (s.fast) { if (a.beer?.w === 'mao') { const q = railSpot(w.spec, I.pos.x, I.pos.z); a.beer = { ...a.beer, w: 'mesa', x: q.x, z: q.z }; } this.reset(); return false; }
    if (this.g) {
      this.t += dt; I.speed = 0; if (this.face !== undefined) I.yaw += ((((this.face - I.yaw) % 6.28318) + 9.42478) % 6.28318 - 3.14159) * (1 - Math.exp(-8 * dt)); if (this.fx && this.t >= ACTS[this.g].at) { this.fx(); this.fx = null; }
      if (this.t >= ACTS[this.g].dur) { this.g = null; I.gesture = undefined; } else { I.gesture = this.g; return true; }
    }
    if (I.aim || a.strike || (b as { seen?: boolean } | null)?.seen) return false; const beer = a.beer;
    if (mine) {
      if (beer?.w !== 'mao') { if (this.goal) { this.goal = ''; a.path = []; } return false; }
      if (this.goal !== 'apoiar' || !this.put) { const c = b!.move.place ?? s.m.g.balls[0]; this.put = this.spot(a, c, b!.move.intent!.dir); this.goal = 'apoiar'; a.path = w.walk(I.pos, this.side(this.put)); }
      if (a.path.length) return true; const p = this.put; this.goal = ''; this.put = null; beer.x = p.x; beer.z = p.z; this.start('apoiar', Math.atan2(p.x - I.pos.x, p.z - I.pos.z), () => { beer.w = 'mesa'; sound.play('vidro', V(p.x, w.H, p.z), 0.5, 0.8, 'passos'); }); I.gesture = 'apoiar'; return true;
    }
    this.put = null; /* ia apoiar, mas a vez passou */ if (this.goal === 'apoiar' && beer?.w === 'mao') { this.goal = ''; a.path = []; }
    if (this.goal) {
      if (a.path.length) return true; const g = this.goal, F = w.room.fridge; this.goal = '';
      if (g === 'pegar') this.start('pegar', F.yaw + Math.PI, () => { a.beer = { w: 'mao', f: 1, x: 0, z: 0 }; sound.play('vidro', F.slot, 0.35, 1, 'passos'); }); else if (beer) this.start('apoiar', Math.atan2(beer.x - I.pos.x, beer.z - I.pos.z), () => { beer.w = 'mao'; sound.play('vidro', V(beer.x, w.H, beer.z), 0.2, 1, 'passos'); }); I.gesture = this.g ?? undefined; return !!this.g;
    }
    if (!s.myTurn || b || a.path.length) return false;
    if (!beer || (beer.w === 'mao' && beer.f < 0.01)) { const F = w.room.fridge; if (Math.hypot(me.x - F.stand.x, me.z - F.stand.z) < 1) return false; this.goal = 'pegar'; a.path = w.walk(I.pos, F.stand.clone().setY(0)); return true; }
    if (beer.w === 'mesa') { const at = this.side(beer); if (Math.hypot(me.x - at.x, me.z - at.z) < 0.7) return false; this.goal = 'apoiar'; a.path = w.walk(I.pos, at); return true; }
    if ((this.next -= dt) <= 0) { this.next = 13 + Math.random() * 12; this.start('beber', undefined, () => { if (!a.beer) return; a.beer.f = a.beer.f - 0.2 < 0.05 ? 0 : a.beer.f - 0.2; a.alc = Math.min(3.2, a.alc + ALC.sip); }); sound.play('gole', a.av.headPos, 0.35, 1, 'passos', 20000, 1.3); return true; }
    return false;
  }
  /** Bot alegre erra um pouco mais. */
  wobble(a: Actor) { return (Math.random() + Math.random() - 1) * 0.02 * tipsy(a.alc); }
}
