/** O que vai na mão: pegar na geladeira ou no carrinho, beber, apoiar na tabela, soltar, secar o pano e juntar o que caiu. */
import * as THREE from 'three';
import { DRINKS, type Pose } from '@krsk/protocol';
import { ACTS } from '../render/avatar.ts';
import { VESSELS } from '../render/copa.ts';
import { sound } from '../core/audio.ts';
import { ALC } from './festa.ts';
import type { Player } from './player.ts';
import type { Session } from './session.ts';
import type { Actor, World } from './world.ts';

export type Beer = NonNullable<Pose['b']>;
/** Uma ação possível no lugar em que se está. Várias juntas: a roda do mouse escolhe. */
export interface Prompt { t: string; f: () => void }
export type Look = (v: THREE.Vector3) => number;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const NAMES = ['a garrafa', 'o copo', 'a xícara', 'a lata', 'a garrafinha'];
/** Um gole: quanto sobra no copo e como fica a cabeça. O café acaba com a tontura no último gole. */
export function sip(a: Actor) { const b = a.beer; if (!b) return; const D = DRINKS[b.k]; b.f = b.f - D.sip < 0.06 ? 0 : b.f - D.sip; a.alc = Math.min(ALC.max, a.alc * D.cura + D.alc); if (D.id === 'cafe' && !b.f) a.alc = 0; }

export class BeerBar {
  private p: Player; private w: World; private hint: (s: string) => void; session: () => Session | null = () => null; self: Actor | null = null;
  constructor(p: Player, w: World, hint: (s: string) => void) { this.p = p; this.w = w; this.hint = hint; }
  get inHand() { return !!this.self?.beer; }
  /** O que dá para fazer com E no lugar em que o jogador está. */
  near(look: Look): Prompt[] {
    const a = this.self, p = this.p, w = this.w, F = w.room.fridge, C = w.moveis.bar, b = a?.beer, H = w.H; if (!a || p.act || p.state !== 'livre') return []; const d = (v: { x: number; z: number }) => Math.hypot(v.x - p.pos.x, v.z - p.pos.z);
    const ball = [...w.copa.balls.values()].filter((q) => q.still && d(q.p) < 1.3 && look(q.p) > 0.6).sort((x, y) => d(x.p) - d(y.p))[0]; if (ball) return [{ t: ball.n ? `Pegar a bola ${ball.n} do chão` : 'Pegar a branca do chão', f: () => this.fetch(ball.n) }];
    const full = b ? { t: b.f > 0.01 ? `Guardar ${NAMES[b.k]}` : `Devolver ${NAMES[b.k]}`, f: () => this.fetchDrink(null) } : null, df = d(F.pos);
    if (df < 1.45 && look(V(F.pos.x, df < 0.8 ? p.camPos.y : 1.25, F.pos.z)) > 0.6) return b && b.f > 0.01 ? [full!] : [0, 3, 4].map((k) => ({ t: `${b ? 'Trocar por' : 'Pegar'} ${['uma cerveja', '', '', 'um guaraná', 'uma água'][k]}`, f: () => this.fetchDrink(k) }));
    if (d(C.pos) < 1.25 && look(C.pos) > 0.7) { const go = (k: number, f: number) => () => this.cart(k, f); if (b?.k === 1 && b.f < 0.9) return [{ t: 'Encher o copo', f: go(1, 1) }, { t: 'Devolver o copo', f: go(-1, 0) }]; if (b) return [{ t: `Deixar ${NAMES[b.k]} no carrinho`, f: go(-1, 0) }]; return [{ t: 'Tomar um café', f: go(2, 1) }, { t: 'Encher um copo de cerveja', f: go(1, 1) }, { t: 'Pegar um copo vazio', f: go(1, 0) }]; }
    const out: Prompt[] = [];
    if (!b) { const q = [...w.copa.items.values()].filter((q) => d(q) < 1.15).map((q) => ({ q, l: look(V(q.x, H + 0.1, q.z)) })).filter((q) => q.l > 0.86).sort((x, y) => y.l - x.l)[0]?.q; if (q) out.push({ t: `Pegar ${NAMES[q.n]}`, f: () => this.lift(q.i) }); }
    else { const s = this.railAt(); if (s && d(s) < 0.8 && look(V(s.x, H, s.z)) > 0.15) out.push({ t: `Apoiar ${NAMES[b.k]} na tabela`, f: () => this.set(s) }); }
    const wet = this.session()?.m?.wet ?? [], pool = wet.map((q) => ({ q, l: look(V(q.x, H, q.z)), d: d(q) })).filter((q) => q.d < 1.35 && q.l > 0.85).sort((x, y) => y.l - x.l)[0]?.q; if (pool && !this.session()?.simulating) out.push({ t: 'Secar o pano', f: () => this.dry(pool.x, pool.z) });
    const m = w.copa.nearMess(p.pos); if (m && look(m.p) > 0.72) out.push({ t: 'Limpar a sujeira', f: () => this.clean(m.p) }); return out;
  }
  /** Ponto da madeira para onde a pessoa olha, ou o mais perto dela. */
  private railAt() { const p = this.p, f = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)); return this.w.copa.spot(p.pos.x + f.x * 0.45, p.pos.z + f.z * 0.45); }
  private fetchDrink(k: number | null) {
    const a = this.self!, p = this.p, f = this.w.room.fridge; p.crouch = 0;
    p.start('pegar', { focus: () => f.slot, stand: f.stand, face: f.yaw + Math.PI, marks: [[0.35, () => sound.play('porta', f.pos, 0.5, 1, 'passos')], [ACTS.pegar.at, () => { sound.play(k === 3 ? 'lata' : 'vidro', f.slot, 0.35, 1, 'passos'); a.beer = k === null ? null : { k, f: 1 }; }], [1.95, () => sound.play('porta', f.pos, 0.6, 0.8, 'passos')], [2.35, () => { if (k !== null) sound.play('tampa', p.camPos, 0.5, k === 3 ? 1.2 : 1, 'passos'); }]] });
  }
  private cart(k: number, f: number) {
    const a = this.self!, p = this.p, c = this.w.moveis.bar, at = c.pos.clone().add(V(0, -0.02, 0)); p.crouch = 0;
    p.start('apoiar', { at, focus: () => at, stand: c.stand, face: c.yaw + Math.PI, marks: [[0.3, () => { if (k >= 0 && f) sound.play('liquido', at, 0.6, k === 2 ? 1.15 : 1, 'passos'); }], [ACTS.apoiar.at, () => { sound.play('vidro', at, 0.35, 1, 'passos'); a.beer = k < 0 ? null : { k, f }; if (k === 2) this.hint('Café passado na hora. Dois goles e a tontura some.'); }]] });
  }
  private set(s: { x: number; z: number }) {
    const a = this.self!, p = this.p, at = V(s.x, this.w.H + this.w.spec.railTop, s.z); p.crouch = 0;
    p.start('apoiar', { at, focus: () => at, face: Math.atan2(s.x - p.pos.x, s.z - p.pos.z), marks: [[ACTS.apoiar.at, () => { const b = a.beer; if (!b) return; a.beer = null; this.w.copa.put(b.k, b.f, s.x, s.z); sound.play(VESSELS[b.k].glass ? 'vidro' : 'lata', at, 0.4, 0.8, 'passos'); }]] });
  }
  private lift(i: number) {
    const a = this.self!, p = this.p, q = this.w.copa.items.get(i); if (!q) return; const at = V(q.x, this.w.H + this.w.spec.railTop, q.z); p.crouch = 0;
    p.start('apoiar', { at, focus: () => at, face: Math.atan2(q.x - p.pos.x, q.z - p.pos.z), marks: [[ACTS.apoiar.at, () => { const t = this.w.copa.take(i); if (t && !a.beer) { a.beer = { k: t.n, f: t.f }; sound.play(VESSELS[t.n].glass ? 'vidro' : 'lata', at, 0.2, 1, 'passos'); } }]] });
  }
  private dry(x: number, z: number) { const p = this.p, at = V(x, this.w.H + 0.02, z), rub = () => sound.play('pano-seco', at, 0.5, 1, 'passos'); p.crouch = 0; p.start('mexer', { at, focus: () => at, face: Math.atan2(x - p.pos.x, z - p.pos.z), marks: [[0.35, rub], [0.9, rub], [ACTS.mexer.at, () => this.session()?.wipe(x, z)]] }); }
  private clean(q: THREE.Vector3) { const p = this.p, at = V(q.x, p.pos.y + 0.05, q.z); p.crouch = 1; p.start('catar', { at, focus: () => at, face: Math.atan2(q.x - p.pos.x, q.z - p.pos.z), marks: [[0.5, () => sound.play('pano-seco', at, 0.6, 0.9, 'passos')], [ACTS.catar.at, () => { this.w.copa.sweepUp(q.x, q.z); this.w.copa.send({ k: 'limpar', x: q.x, z: q.z }); sound.play('tilintar', at, 0.4, 1.2, 'passos'); }]], end: () => { p.crouch = 0; } }); }
  private fetch(n: number) { const p = this.p, b = this.w.copa.balls.get(n); if (!b) return; const at = b.p.clone(); p.crouch = 1; p.start('catar', { at, focus: () => at, face: Math.atan2(at.x - p.pos.x, at.z - p.pos.z), marks: [[ACTS.catar.at, () => { if (!this.w.copa.pick(n)) return; sound.play('pano', at, 0.4, 1.2, 'passos'); this.hint(n ? `Bola ${n} de volta à calha.` : 'Branca na mão. Aponte para o pano e clique para colocar.'); }]], end: () => { p.crouch = 0; } }); }
  drink() {
    const a = this.self, b = a?.beer, p = this.p; if (!a || p.act) return; if (p.aiming) return this.hint('Levante da mira antes de beber.');
    if (!b) return this.hint('Sua mão está vazia. Tem bebida na geladeira e café no carrinho.'); if (b.f < 0.01) return this.hint(b.k === 1 ? 'O copo está vazio. Encha no carrinho.' : 'Acabou. Troque na geladeira, ou solte no chão.');
    const was = a.alc; p.start('beber', { move: true, marks: [[1.25, () => sound.play('gole', p.camPos, 0.5, 1, 'passos')], [1.6, () => sound.play('gole', p.camPos, 0.45, 1.06, 'passos')], [ACTS.beber.at, () => { sip(a); if (b.k === 2 && !b.f && was > 1.2) this.hint('Cabeça no lugar de novo.'); }]] });
  }
  /** Abre a mão e pronto. O que é de vidro não volta. */
  letGo() {
    const p = this.p; if (!this.inHand) return this.hint('Não tem nada na sua mão para soltar.'); if (p.act && p.act.g !== 'beber') return; p.stopAct(); this.spill();
  }
  /** O que está na mão vai para o chão, com a velocidade de quem segurava. */
  spill() {
    const a = this.self, p = this.p, b = a?.beer; if (!a || !b) return; const f = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)), at = a.av.bottlePos?.clone() ?? p.pos.clone().addScaledVector(f, 0.35).setY(p.pos.y + 1.1), e = { k: 'cair' as const, n: b.k, f: b.f, x: at.x, y: at.y, z: at.z, vx: p.vel.x + f.x * 0.35, vz: p.vel.z + f.z * 0.35 };
    a.beer = null; this.w.copa.fall(e, true); this.w.copa.send(e);
  }
}
