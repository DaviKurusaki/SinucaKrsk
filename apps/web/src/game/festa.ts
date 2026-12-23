/** O que se faz no salão além de jogar: brindar, comer, e cuidar da churrasqueira. */
import * as THREE from 'three';
import type { Pose } from '@krsk/protocol';
import { ACTS } from '../render/avatar.ts';
import { OPS, nextOp, type Grill } from '../render/churrasqueira.ts';
import { sound } from '../core/audio.ts';
import { db } from '../core/store.ts';
import type { Player } from './player.ts';
import type { Actor, World } from './world.ts';
import type { Look, Prompt } from './beer.ts';

/** Garrafas bebidas viram tontura: a primeira não faz nada, da segunda em diante a mira começa a balançar. */
export const tipsy = (alc: number) => THREE.MathUtils.smoothstep(alc, 1.2, 5);
export const ALC = { max: 6, snack: 0.5, skewer: 1, perSec: 1 / 240 };
export class Party {
  private p: Player; private w: World; private hint: (s: string) => void; self: Actor | null = null; private sizzle = 0; /** Versão da churrasqueira em que fui o último a mexer. */ private mine = -1; private ver = 0; private grill: Grill | null = null;
  private raised = new WeakSet<Actor>();
  /** O bot aceita o brinde por aqui. */ onToast: (a: Actor) => void = () => {};
  constructor(p: Player, w: World, hint: (s: string) => void) { this.p = p; this.w = w; this.hint = hint; }
  get grillPose(): Pose['q'] | undefined { const g = this.w.room.grill; return g && this.mine === this.ver && this.ver > 0 ? { n: this.ver, l: g.lit, m: g.meat.reduce((a, on, i) => a + (on ? 1 << i : 0), 0), t: Math.round(Math.min(9999, g.t) * 10) / 10, u: g.turned } : undefined; }
  near(look: Look): Prompt[] {
    const a = this.self, p = this.p, r = this.w.room; if (!a || p.act || p.state !== 'livre') return []; const d = (v: THREE.Vector3) => Math.hypot(v.x - p.pos.x, v.z - p.pos.z);
    if (a.beer && a.beer.f > 0.01) { const l: Prompt[] = [], seen = (o: Actor | null) => !!o && !o.inp.gesture && !o.inp.aim && look(o.av.headPos.clone().add(new THREE.Vector3(0, -0.15, 0))) > 0.8, o = this.w.partner(a), q = this.w.partner(a, true); if (seen(o)) l.push({ t: `Brindar com ${o!.name}`, f: () => this.toast(o!) }); if (a.beer.k === 0 && a.beer.f > 0.15 && seen(q) && (!q!.beer || (q!.beer.k === 1 && q!.beer.f < 0.7))) l.push({ t: `Servir um copo para ${q!.name}`, f: () => this.serve(q!) }); if (l.length) return l; }
    const g = r.grill; if (g && d(g.pos) < 1.35 && look(g.pos) > 0.72) { const n = nextOp(g); if (n) return [{ t: n.t, f: () => this.cook(g, n.op) }]; }
    if (r.snack && d(r.snack.pos) < 1.35 && look(r.snack.pos) > 0.78) return [{ t: 'Comer um petisco', f: () => this.eat(false) }];
    return [];
  }
  private yawTo(v: THREE.Vector3) { return Math.atan2(v.x - this.p.pos.x, v.z - this.p.pos.z); }
  toast(o: Actor) {
    const p = this.p, a = this.self!; p.crouch = 0; this.onToast(o);
    p.start('brindar', { face: this.yawTo(o.inp.pos), marks: [[ACTS.brindar.at, () => { sound.play('brinde', p.camPos.clone().lerp(o.av.headPos, 0.4), 0.6, 1, 'passos'); this.hint(`Saúde! Um brinde com ${o.name}.`); }]], end: () => { if (a === this.self && a.beer) this.onDrink(); } });
  }
  /** Serve um amigo: ele estende o copo, a garrafa inclina e o copo enche. `onServe` avisa quem recebe, vazio no começo e cheio no fim. */ onServe: (o: Actor, f: number) => void = () => {};
  private serve(o: Actor) {
    const p = this.p, a = this.self!; p.crouch = 0; this.onServe(o, 0);
    p.start('servir', { face: this.yawTo(o.inp.pos), marks: [[0.7, () => sound.play('liquido', o.av.headPos, 0.7, 1, 'passos')], [ACTS.servir.at, () => { if (a.beer) a.beer.f = Math.max(0, a.beer.f - 0.3); this.onServe(o, 1); this.hint(`${o.name} agradece a gentileza.`); }]] });
  }
  /** Depois do brinde vem o gole. */ onDrink: () => void = () => {};
  eat(skewer: boolean) {
    const p = this.p, a = this.self!, s = this.w.room.snack; p.crouch = 0; p.espeto = skewer; const bite = () => { sound.play('mastiga', p.camPos, 0.5, 1, 'passos'); a.alc = Math.max(0, a.alc - (skewer ? ALC.skewer / 2 : ALC.snack)); };
    p.start('comer', { ...(skewer || !s ? { move: true } : { focus: () => (p.act!.t < 0.75 ? s.pos : p.camPos.clone().add(new THREE.Vector3(Math.sin(p.yaw), -0.25, Math.cos(p.yaw)))), stand: s.stand, face: Math.atan2(s.pos.x - s.stand.x, s.pos.z - s.stand.z) }), marks: skewer ? [[1.1, bite], [2.0, bite]] : [[ACTS.comer.at, bite]] });
  }
  private cook(g: Grill, op: number) {
    const p = this.p; p.crouch = 0; const face = Math.atan2(g.pos.x - g.stand.x, g.pos.z - g.stand.z);
    p.start('churras', { focus: () => g.pos, stand: g.stand, face, marks: [[ACTS.churras.at, () => { const burnt = op === OPS.limpar; g.apply(op); this.mine = ++this.ver; sound.play('brasa', g.pos, op === OPS.acender ? 0.35 : 0.6, op === OPS.acender ? 0.6 : 1, 'passos'); if (op === OPS.acender) this.hint('Carvão aceso. Agora é só pôr os espetinhos.'); if (op === OPS.por) this.hint('Espetinhos na brasa. Volte logo para virar.'); if (burnt) this.hint('Esses viraram carvão.'); }]], end: () => { if (op === OPS.pegar) this.eat(true); } });
  }
  /** O estado mais novo da churrasqueira vence; assim quem entra depois vê a brasa acesa. */
  private hear(q: NonNullable<Pose['q']>) { const g = this.w.room.grill; if (!g || q.n <= this.ver) return; this.ver = q.n; if (g.lit !== q.l) g.apply(OPS.acender); const had = g.meat.some(Boolean); g.meat = g.meat.map((_, i) => !!(q.m & (1 << i))); g.t = q.t; g.turned = q.u; if (had !== !!q.m) sound.play('brasa', g.pos, 0.5, 1, 'passos'); }
  update(dt: number, on = true) {
    const a = this.self, g = this.w.room.grill ?? null; if (g !== this.grill) { this.grill = g; this.ver = 0; this.mine = -1; }
    for (const [, o] of this.w.actors) { o.alc = Math.max(0, Math.min(ALC.max, o.alc - dt * ALC.perSec)); if (o !== a && o.want?.q) this.hear(o.want.q); }
    if (a) { this.p.drunk = db.set.tipsy ? tipsy(a.alc) : 0; this.p.grill = this.grillPose; } else { this.p.drunk = 0; }
    if (g && g.heat > 0.5 && g.meat.some(Boolean) && (this.sizzle -= dt) < 0) { this.sizzle = 1.1 + Math.random() * 0.6; sound.play('brasa', g.pos, 0.3, 1, 'ambiente'); }
    // alguém levantou a garrafa para mim: acompanho, se eu estiver de mãos livres
    if (on && a && !this.p.act && this.p.state === 'livre' && a.beer) for (const [, o] of this.w.actors) if (o !== a && o.want && o.inp.gesture === 'brindar' && (!this.raised.has(o) || o.av.gestT < 0.5) && this.w.partner(o) === a) { this.toast(o); break; }
    /* o primeiro quadro em que o braço sobe vale sempre: com poucos quadros por segundo, o meio segundo passa sem ninguém ver */ for (const [, o] of this.w.actors) if (o.inp.gesture === 'brindar') this.raised.add(o); else this.raised.delete(o);
  }
}
