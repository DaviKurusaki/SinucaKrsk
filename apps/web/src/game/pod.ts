/** O pod de cada um: sai do bolso, fica na mão ou deitado na tabela, e a fumaça vira truque. Segurar a tecla enche o pulmão; soltar sopra. */
import * as THREE from 'three';
import type { Fx } from '@krsk/protocol';
import { ACTS } from '../render/avatar.ts';
import { COUGH, TRICKS } from '../render/fumaca.ts';
import { sound } from '../core/audio.ts';
import type { Look, Prompt } from './beer.ts';
import type { Player } from './player.ts';
import type { Actor, World } from './world.ts';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** Segundos: até encher o pulmão, até o aviso e até engasgar. */
export const LUNG = { full: 1.7, warn: 2.7, cough: 3.6 };
/** Gestos em que o pod continua na mão. Qualquer outro o manda de volta ao bolso. */
const KEEP = new Set(['tragar', 'baforar', 'tossir', 'apoiar']);
export class PodBar {
  self: Actor | null = null; trick = 0; drawing = false; private t = 0; private armed = -1; private fresh = false; private taught = false; private hiss = 0; private was: Actor | null = null; private p: Player; private w: World; private hint: (s: string) => void;
  /** Avisa os outros. */ send: (e: Fx) => void = () => {}; /** Nomes das teclas, para as dicas. */ keys: () => { pod: string; truque: string; interagir: string } = () => ({ pod: 'K', truque: 'I', interagir: 'E' });
  constructor(p: Player, w: World, hint: (s: string) => void) { this.p = p; this.w = w; this.hint = hint; }
  get inHand() { return this.self?.vape.at === 'mao'; }
  get lung() { return this.drawing ? Math.min(1, this.t / LUNG.full) : 0; }
  /** O que o HUD mostra, só com o pod na mão. */
  get info() { return this.inHand ? { name: TRICKS[this.trick].name, lung: this.lung, min: TRICKS[this.trick].min, hot: this.drawing && this.t > LUNG.warn } : null; }
  reset() { this.drawing = false; this.armed = -1; this.t = 0; }

  /** Olhando bem para ele, o pod vem antes da garrafa ao lado. */ first = false;
  near(look: Look): Prompt[] {
    const a = this.self, p = this.p, w = this.w, H = w.H; if (!a || p.act || p.state !== 'livre' || a.beer) return []; const d = (v: { x: number; z: number }) => Math.hypot(v.x - p.pos.x, v.z - p.pos.z), q = a.vape;
    this.first = false; if (q.at === 'mesa') { const l = look(V(q.x, H + 0.05, q.z)); this.first = l > 0.95; return d(q) < 1.15 && l > 0.74 ? [{ t: 'Pegar o seu pod', f: () => this.lift() }] : []; }
    if (q.at !== 'mao') return []; const s = w.copa.spot(p.pos.x + Math.sin(p.yaw) * 0.45, p.pos.z + Math.cos(p.yaw) * 0.45); return s && d(s) < 0.8 && look(V(s.x, H, s.z)) > 0.15 ? [{ t: 'Deixar o pod na tabela', f: () => this.lay(s) }] : [];
  }
  /** Aperta a tecla: tira do bolso e, se continuar apertada, começa a tragar. */
  press() {
    const a = this.self, p = this.p, K = this.keys(); if (!a) return; if (p.state === 'recuperando') p.leave(); if (p.aiming) return this.hint('Saia da mira para usar o pod.'); if (p.act) return;
    if (this.w.cad.mine >= 0) return this.hint('Largue a cadeira antes.'); if (a.beer) return this.hint(`Apoie a bebida na tabela para usar o pod: chegue na mesa e aperte ${K.interagir}.`); if (a.vape.at === 'mesa') return this.hint(`Seu pod está na tabela. Chegue nele e aperte ${K.interagir}.`);
    this.fresh = a.vape.at === 'bolso'; if (this.fresh) { a.vape.at = 'mao'; sound.play('sola', p.camPos, 0.18, 1.7, 'passos'); if (!this.taught) { this.taught = true; this.hint(`Segure ${K.pod} para tragar e solte para soprar. ${K.truque} troca o truque.`); } } this.armed = 0;
  }
  cycle(d = 1) { const n = TRICKS.length; this.trick = (this.trick + d + n) % n; const k = TRICKS[this.trick]; this.hint(`${k.name}${k.min > 0.5 ? ': pede o pulmão cheio' : ''}. Segure ${this.keys().pod} para tragar.`); }
  pocket() { const a = this.self; if (!a || a.vape.at !== 'mao') return; if (this.p.act && KEEP.has(this.p.act.g)) this.p.stopAct(); a.vape.at = 'bolso'; this.reset(); }
  private lay(s: { x: number; z: number }) {
    const a = this.self!, p = this.p, w = this.w, at = V(s.x, w.H + w.spec.railTop, s.z), long = Math.abs(s.z) > w.spec.width / 2; p.crouch = 0;
    p.start('apoiar', { at, focus: () => at, face: Math.atan2(s.x - p.pos.x, s.z - p.pos.z), marks: [[ACTS.apoiar.at, () => { a.vape = { at: 'mesa', x: s.x, z: s.z, a: (long ? Math.PI / 2 : 0) + (Math.random() - 0.5) * 0.5 }; sound.play('sola', at, 0.35, 1.5, 'passos'); }]] });
  }
  private lift() {
    const a = this.self!, p = this.p, q = a.vape, at = V(q.x, this.w.H + this.w.spec.railTop, q.z); p.crouch = 0;
    p.start('apoiar', { at, focus: () => at, face: Math.atan2(q.x - p.pos.x, q.z - p.pos.z), marks: [[ACTS.apoiar.at, () => { a.vape = { ...a.vape, at: 'mao' }; sound.play('sola', at, 0.2, 1.7, 'passos'); }]] });
  }
  private exhale() {
    const p = this.p, f = this.lung, k = TRICKS[this.trick]; this.drawing = false; p.stopAct(); if (f < 0.1) return; const ok = f >= k.min; if (!ok) this.hint(`Pouca fumaça para ${k.name.toLowerCase()}: segure ${this.keys().pod} por mais tempo.`);
    p.start('baforar', { move: true, marks: [[ACTS.baforar.at, () => this.blow(ok ? this.trick : 0, f)]] });
  }
  private cough() { this.drawing = false; this.p.stopAct(); this.hint('Cof, cof! Puxou demais.'); this.p.start('tossir', { move: true, marks: [[ACTS.tossir.at, () => this.blow(COUGH, 1)]] }); }
  private blow(n: number, f: number) { const a = this.self; if (!a) return; const r = (x: number) => Math.round(x * 1e3) / 1e3, b = TRICKS[n]?.id === 'tornado' ? this.ground() : null; this.w.exhale(a, n, f, b); this.send({ k: 'fumaca', n, f: r(f), ...(b && { x: r(b.x), y: r(b.y), z: r(b.z) }) }); }
  /** Onde o tornado nasce: no ponto olhado da mesa, se der para alcançar, ou logo à frente. */
  private ground() {
    const p = this.p, w = this.w, S = w.spec, c = p.cloth(), f = V(Math.sin(p.yaw), 0, Math.cos(p.yaw)), q = c ? V(c.x, 0, c.z) : p.pos.clone().addScaledVector(f, 0.85).setY(0), d = q.clone().sub(p.pos).setY(0), l = d.length(); if (l > 1.25) q.copy(p.pos).addScaledVector(d, 1.25 / l);
    const B = w.room.bounds, near = Math.abs(q.x) < S.length / 2 + S.railWidth && Math.abs(q.z) < S.width / 2 + S.railWidth; if (near) { q.x = THREE.MathUtils.clamp(q.x, -S.length / 2 + 0.12, S.length / 2 - 0.12); q.z = THREE.MathUtils.clamp(q.z, -S.width / 2 + 0.12, S.width / 2 - 0.12); } else { q.x = THREE.MathUtils.clamp(q.x, B.x0, B.x1); q.z = THREE.MathUtils.clamp(q.z, B.z0, B.z1); } return q.setY(w.top(q.x, q.z));
  }
  /** `mine`: as pessoas controladas neste computador; só elas tiram o próprio pod do caminho do taco. */
  update(dt: number, mine: Iterable<Actor>) {
    const a = this.self, p = this.p; if (a !== this.was) { this.was = a; this.reset(); }
    if (a?.vape.at === 'mao' && (p.aiming || a.beer || this.w.cad.mine >= 0 || (p.act && !KEEP.has(p.act.g)))) { a.vape.at = 'bolso'; this.reset(); }
    if (a && this.armed >= 0) {
      this.armed += dt; if (a.vape.at !== 'mao' || p.act) this.armed = -1; else if (!p.keys.has('pod')) { this.armed = -1; if (!this.fresh) this.hint(`Segure ${this.keys().pod} para tragar.`); } else if (this.armed > 0.16) { this.armed = -1; this.drawing = true; this.t = 0; this.hiss = 0; p.start('tragar', { move: true, marks: [] }); }
    } else if (this.drawing) {
      if (p.act?.g !== 'tragar') this.reset(); else { this.t += dt; if ((this.hiss -= dt) <= 0) { this.hiss = 0.36; sound.play('traga', p.camPos, 0.22 + 0.12 * this.lung, 0.95 + 0.15 * this.lung, 'passos'); } if (this.t > LUNG.cough) this.cough(); else if (!p.keys.has('pod')) this.exhale(); }
    }
    p.vape = !a || a.vape.at === 'bolso' ? undefined : a.vape.at === 'mao' ? {} : { x: a.vape.x, z: a.vape.z, a: a.vape.a }; for (const o of mine) this.clear(o);
  }
  /** O pod debaixo de um taco em mira vai para o lado. */
  private clear(o: Actor) {
    const q = o.vape; if (q.at !== 'mesa') return; for (const s of this.w.actors.values()) {
      const l = s.inp.aim; if (!l) continue; const dx = Math.cos(l.dir), dz = Math.sin(l.dir), side = (x: number, z: number) => Math.abs((x - l.cue.x) * -dz + (z - l.cue.z) * dx), back = (x: number, z: number) => (x - l.cue.x) * dx + (z - l.cue.z) * dz < 0.05; if (!back(q.x, q.z) || side(q.x, q.z) > 0.07) continue;
      q.at = 'bolso'; const to = this.w.copa.spot(q.x, q.z, (x, z) => !back(x, z) || side(x, z) > 0.17); q.at = 'mesa'; if (to) Object.assign(q, to, { a: (Math.abs(to.z) > this.w.spec.width / 2 ? Math.PI / 2 : 0) + 0.15 });
    }
  }
}
