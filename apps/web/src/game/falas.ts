/** O que os três amigos falam durante o jogo: balão em cima da cabeça, boca mexendo e, se o navegador tiver voz em português, som. */
import * as THREE from 'three';
import type { Level } from '@krsk/rules';
import { db } from '../core/store.ts';
import type { Actor, World } from './world.ts';

export type Momento = 'acertou' | 'errou' | 'mataramMinha' | 'bola';
/** Texto do balão e, quando a pronúncia pede, como a voz lê. */
type Fala = [string, string?];
export const FALAS: Record<Level, Partial<Record<Momento, Fala[]>>> = {
  medio: { acertou: [['Vai tomano!', 'Vai, tomãno!'], ['Mirado, paizão!']], errou: [['Não cago uma!']] },
  facil: { mataramMinha: [['Gremioooo!', 'Grêmiôôôôô!']] },
  dificil: { bola: [['Por mim!']] },
};
const VOZ: Record<Level, { pitch: number; rate: number }> = { facil: { pitch: 0.75, rate: 0.85 }, medio: { pitch: 1.05, rate: 1.15 }, dificil: { pitch: 0.55, rate: 0.95 } };
/** Quem mata a bola e de quem ela é: decide se o Thomas grita. Sem grupos definidos, vale qualquer bola. */
export const daBola = (n: number, group: string | null) => group === null || (group === 'lisas' ? n < 8 : group === 'listradas' ? n > 8 : group === 'pares' ? n % 2 === 0 : n % 2 === 1);

export class Falas {
  private el: HTMLElement | null = null; private who: Actor | null = null; private left = 0; private last = ''; /** Tudo o que já foi dito, para os testes. */ said: string[] = []; private w: World;
  constructor(w: World) { this.w = w; }
  say(a: Actor | undefined, l: Level | undefined, m: Momento) {
    const op = l && FALAS[l][m]; if (!a || !l || !op) return; const pool = op.length > 1 ? op.filter(([t]) => t !== this.last) : op, [t, v] = pool[Math.floor(Math.random() * pool.length)]; this.last = t; this.said.push(t); if (this.said.length > 40) this.said.shift();
    const long = Math.max(1.1, t.length * 0.085); this.who = a; this.left = long + 1.3; a.av.talk(long); this.el ??= (() => { const e = document.createElement('div'); e.className = 'fala'; document.getElementById('ui')!.append(e); return e; })(); this.el.textContent = t; this.el.classList.remove('on'); void this.el.offsetWidth; this.el.classList.add('on'); this.speak(v ?? t, l, a);
  }
  private speak(t: string, l: Level, a: Actor) {
    if (!db.set.voz || !('speechSynthesis' in window)) return; const S = speechSynthesis, vs = S.getVoices().filter((v) => /^pt/i.test(v.lang)); if (!vs.length) return; const br = vs.filter((v) => /br/i.test(v.lang)), v = (br.length ? br : vs).find((q) => /daniel|antonio|antônio|felipe|ricardo|male|masc/i.test(q.name)) ?? br[0] ?? vs[0];
    const u = new SpeechSynthesisUtterance(t), d = this.w.eng.cam.position.distanceTo(a.inp.pos); u.voice = v; u.lang = v.lang; u.pitch = VOZ[l].pitch; u.rate = VOZ[l].rate; u.volume = Math.min(1, db.set.vol.geral * (1.15 - Math.min(0.75, d * 0.11))); if (S.pending || S.speaking) S.cancel(); S.speak(u);
  }
  clear() { this.left = 0; this.who = null; if (this.el) this.el.hidden = true; }
  update(dt: number, show: boolean) {
    const e = this.el, a = this.who; if (!e) return; if (!a || (this.left -= dt) <= 0 || !show) { e.hidden = true; return; }
    const p = a.av.headPos.clone().add(new THREE.Vector3(0, 0.36, 0)).project(this.w.eng.cam), on = p.z < 1 && Math.abs(p.x) < 1.15; e.hidden = !on; if (on) { e.style.left = `${((p.x + 1) / 2) * innerWidth}px`; e.style.top = `${Math.max(64, ((1 - p.y) / 2) * innerHeight)}px`; }
  }
}
