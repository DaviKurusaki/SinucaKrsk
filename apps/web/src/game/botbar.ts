/** O bot também bebe: busca a garrafa, dá uns goles na vez do outro e apoia na tabela antes de jogar. */
import * as THREE from 'three';
import { ACTS } from '../render/avatar.ts';
import { sound } from '../core/audio.ts';
import { sip } from './beer.ts';
import { TRICKS } from '../render/fumaca.ts';
import { tipsy } from './festa.ts';
import type { LocalSession } from './session.ts';
import type { Actor, World } from './world.ts';

type G = 'pegar' | 'apoiar' | 'beber' | 'brindar' | 'tragar' | 'baforar';
/** O bot puxa sempre o mesmo tanto. */
const LEN = (g: G) => (g === 'tragar' ? 1.7 : ACTS[g].dur);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export class BotBar {
  private g: G | null = null; private t = 0; private fx: (() => void) | null = null; private face: number | undefined; private goal: '' | G = ''; private next = 6; private put: { x: number; z: number } | null = null; /** A garrafa dele que está na madeira, se ninguém derrubou. */ private own = -1; get rest() { return this.w.copa.items.get(this.own); }
  /** Vontade de usar o pod: renova a cada tacada dele. */ private puffs = 1; private wait = 9;
  private w: World; constructor(w: World) { this.w = w; }
  reset() { this.g = null; this.fx = null; this.goal = ''; this.next = 6; this.put = null; this.own = -1; this.puffs = 1; this.wait = 9; }
  /** Começa a noite com a garrafa já na tabela, perto do lugar dele. */
  greet(a: Actor) { const s = this.w.copa.spot(a.inp.pos.x, a.inp.pos.z); if (s) this.own = this.w.copa.put(0, 1, s.x, s.z); }
  /** Alguém está servindo: estende o copo, e quando `f` chega ele está cheio. */
  serve(a: Actor, from: THREE.Vector3, f: number) { if (!f) { a.beer = { k: 1, f: a.beer?.k === 1 ? a.beer.f : 0 }; this.toast(a, from); } else if (a.beer) { a.beer.f = f; this.next = 2.5; } }
  private start(g: G, face: number | undefined, fx: () => void) { this.g = g; this.t = 0; this.face = face; this.fx = fx; }
  toast(a: Actor, to: THREE.Vector3) { if (!this.g && !a.inp.aim) { a.path = []; this.goal = ''; this.start('brindar', Math.atan2(to.x - a.inp.pos.x, to.z - a.inp.pos.z), () => {}); this.next = 0.1; } }
  /** De pé, do lado de fora da tabela, em frente à garrafa. */
  private side(p: { x: number; z: number }) { const S = this.w.spec, long = Math.abs(p.z) > S.width / 2, k = S.railWidth + 0.34; return long ? V(p.x, 0, Math.sign(p.z) * (S.width / 2 + k)) : V(Math.sign(p.x) * (S.length / 2 + k), 0, p.z); }
  /** Lugar livre na madeira: perto de onde ele está e longe da linha do próprio taco. */
  private spot(a: Actor, c: { x: number; z: number }, dir: number) {
    const dx = Math.cos(dir), dz = Math.sin(dir), C = this.w.copa; return C.spot(a.inp.pos.x, a.inp.pos.z, (x, z) => { const rx = x - c.x, rz = z - c.z; return rx * dx + rz * dz > 0.12 || Math.abs(rx * -dz + rz * dx) > 0.62; }) ?? C.spot(a.inp.pos.x, a.inp.pos.z);
  }
  /** Devolve verdadeiro enquanto o bot está ocupado com a garrafa; a tacada espera. */
  update(s: LocalSession, a: Actor, dt: number, me: THREE.Vector3): boolean {
    const I = a.inp, b = s.botShot, mine = !!b?.move.intent, w = this.w; if (s.fast) { this.g = null; a.vape.at = 'bolso'; this.goal = ''; if (a.beer) { const q = w.copa.spot(I.pos.x, I.pos.z); if (q) this.own = w.copa.put(a.beer.k, a.beer.f, q.x, q.z); a.beer = null; } return false; }
    if (this.g) {
      this.t += dt; I.speed = 0; if (this.face !== undefined) I.yaw += ((((this.face - I.yaw) % 6.28318) + 9.42478) % 6.28318 - 3.14159) * (1 - Math.exp(-8 * dt)); if (this.fx && this.t >= ACTS[this.g].at) { this.fx(); this.fx = null; }
      if (this.t >= LEN(this.g)) { const last = this.g; this.g = null; I.gesture = undefined; if (last === 'tragar') { const k = Math.floor(Math.random() * (TRICKS.length - 1)); this.start('baforar', undefined, () => w.exhale(a, k, 0.75 + Math.random() * 0.25)); I.gesture = 'baforar'; return true; } if (last === 'baforar') a.vape.at = 'bolso'; } else { I.gesture = this.g; return true; }
    }
    if (I.aim || a.strike || (b as { seen?: boolean } | null)?.seen) return false; const beer = a.beer, rest = this.rest;
    if (mine) {
      this.puffs = Math.random() < 0.7 ? 1 : 0; this.wait = 1.5 + Math.random() * 3;
      if (!beer) { if (this.goal) { this.goal = ''; a.path = []; } return false; }
      if (this.goal !== 'apoiar' || !this.put) { const c = b!.move.place ?? s.m.g.balls[0]; this.put = this.spot(a, c, b!.move.intent!.dir); if (!this.put) { a.beer = null; return false; } this.goal = 'apoiar'; a.path = w.walk(I.pos, this.side(this.put)); }
      if (a.path.length) return true; const p = this.put; this.goal = ''; this.put = null; a.r = V(p.x, w.H + w.spec.railTop, p.z); this.start('apoiar', Math.atan2(p.x - I.pos.x, p.z - I.pos.z), () => { this.own = w.copa.put(beer.k, beer.f, p.x, p.z); a.beer = null; sound.play('vidro', V(p.x, w.H, p.z), 0.5, 0.8, 'passos'); }); I.gesture = 'apoiar'; return true;
    }
    this.put = null; /* ia apoiar, mas a vez passou */ if (this.goal === 'apoiar' && beer) { this.goal = ''; a.path = []; }
    if (this.goal) {
      if (a.path.length) return true; const g = this.goal, F = w.room.fridge; this.goal = '';
      if (g === 'pegar') this.start('pegar', F.yaw + Math.PI, () => { a.beer = { k: 0, f: 1 }; this.own = -1; sound.play('vidro', F.slot, 0.35, 1, 'passos'); }); else if (rest) { a.r = V(rest.x, w.H + w.spec.railTop, rest.z); this.start('apoiar', Math.atan2(rest.x - I.pos.x, rest.z - I.pos.z), () => { const t = w.copa.take(rest.i); this.own = -1; if (t) a.beer = { k: t.n, f: t.f }; sound.play('vidro', V(rest.x, w.H, rest.z), 0.2, 1, 'passos'); }); } I.gesture = this.g ?? undefined; return !!this.g;
    }
    if (!s.myTurn || b || a.path.length) return false;
    // antes de buscar a garrafa, às vezes puxa o pod e mostra um truque
    if (!beer && rest && this.puffs) { if ((this.wait -= dt) > 0) return false; this.puffs = 0; a.vape.at = 'mao'; I.pitch = 0; this.start('tragar', Math.atan2(-I.pos.x, -I.pos.z), () => {}); I.gesture = 'tragar'; sound.play('traga', a.av.headPos, 0.3, 1, 'passos'); return true; }
    if ((!beer && !rest) || (beer && beer.f < 0.01)) { const F = w.room.fridge; if (Math.hypot(me.x - F.stand.x, me.z - F.stand.z) < 1) return false; this.goal = 'pegar'; a.path = w.walk(I.pos, F.stand.clone().setY(0)); return true; }
    if (!beer) { const at = this.side(rest!); if (Math.hypot(me.x - at.x, me.z - at.z) < 0.7) return false; this.goal = 'apoiar'; a.path = w.walk(I.pos, at); return true; }
    if ((this.next -= dt) <= 0) { this.next = 13 + Math.random() * 12; this.start('beber', undefined, () => { sip(a); a.alc = Math.min(3.2, a.alc); }); sound.play('gole', a.av.headPos, 0.35, 1, 'passos', 20000, 1.3); return true; }
    return false;
  }
  /** Bot alegre erra um pouco mais. */
  wobble(a: Actor) { return (Math.random() + Math.random() - 1) * 0.02 * tipsy(a.alc); }
}
