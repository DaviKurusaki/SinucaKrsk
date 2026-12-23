/** Celular como taco, do lado do PC: gera o código, mostra o QR e traduz os recados do aparelho em mira, recuo e batida. */
import qrcode from 'qrcode-generator';
import type { SimEvent } from '@krsk/physics';
import type { ServerMsg } from '@krsk/protocol';
import { net, serverUrl } from '../core/net.ts';
import { Elo } from '../core/gesto.ts';
import { db } from '../core/store.ts';
import { btn, h } from '../ui/dom.ts';
import type { App } from '../main.ts';

const n = (x: unknown, a: number, b: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : 0);
export class Celular {
  on = false; code = ''; elo: Elo; private a: App; private want = false; private last = ''; private said = '';
  constructor(a: App) { this.a = a; this.elo = new Elo(true, (d) => { net.send('tk', { d }); }, (m) => this.act(m)); }
  /** Endereço que o celular abre. O código vai depois do #, que não chega aos registros do site. */
  get link() { const ws = new URLSearchParams(location.search).get('ws') ?? db.set.server; return `${location.origin}/taco.html${ws ? '?ws=' + encodeURIComponent(ws) : ''}#${this.code}`; }
  async open() {
    this.said = ''; this.draw('Falando com o servidor… Se ele estava parado, leva cerca de um minuto.'); const u = await serverUrl(db.set.server); if (!u || !(await net.connect(u, this.a.lookOut()))) { this.said = 'O servidor de salas não respondeu. O celular precisa dele para achar o PC.'; if (this.a.sc.name === 'celular') this.draw(this.said); return; }
    this.want = true; net.send('taco', { on: true });
  }
  /** Reconectou: o servidor pode ter esquecido o código. */
  again() { if (this.want) net.send('taco', { on: true }); }
  stop() { this.want = this.on = false; this.code = ''; this.elo.close(); net.send('taco', { on: false }); this.a.player.draw(null); this.back(); }
  private back() { const s = this.a.session; if (s) this.a.walk(); else this.a.sc.menu(); }
  hear(m: Extract<ServerMsg, { t: 'taco' } | { t: 'tk' }>) {
    if (m.t === 'tk') return this.elo.read(m.d); if (!this.want) return; const had = this.on, moved = !!this.code && this.code !== m.code; this.code = m.code; this.on = m.on; this.last = '';
    if (m.on && !had) { void this.elo.call(); this.a.hud.toast('Celular conectado. Ele agora é o seu taco.'); } if (!m.on && had) { this.elo.close(); this.a.player.draw(null); this.a.hud.toast(moved ? 'O servidor reiniciou. Leia o código de novo no celular.' : 'O celular desconectou. O mouse continua funcionando.'); } if (this.a.sc.name === 'celular') this.draw();
  }
  private draw(wait = '') {
    const kids: Node[] = []; if (wait) kids.push(h('p', null, wait)); else if (this.on) kids.push(h('p', null, 'O celular está conectado. Entre numa partida e, na sua vez, toque em Mirar no aparelho.'), h('p', { class: 'dim' }, 'Segure o celular como quem segura o taco, com a parte de cima virada para a mesa. Aperte e segure o botão grande, puxe o braço para trás e empurre.'));
    else { const q = qrcode(0, 'M'); q.addData(this.link); q.make(); const c = q.getModuleCount(), z = 6, cv = h('canvas', { width: (c + 8) * z, height: (c + 8) * z, 'aria-label': 'QR code para abrir no celular', role: 'img', style: 'position:static;display:block;margin:0 auto;width:min(15rem,60vw);height:auto;image-rendering:pixelated' }), g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.fillStyle = '#0b1c14'; for (let y = 0; y < c; y++) for (let x = 0; x < c; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * z, (y + 4) * z, z, z); kids.push(h('p', null, 'Aponte a câmera do celular para o código e abra o endereço.'), cv, h('p', { style: 'text-align:center;margin-top:.7rem' }, 'Ou abra ', h('b', null, `${location.host}/taco.html`), ' e digite ', h('b', { style: 'color:var(--amber);letter-spacing:.12em' }, this.code)), h('p', { class: 'dim' }, 'No mesmo Wi-Fi do PC a resposta é mais rápida. Quem tiver este código controla o seu taco: não mostre em live.')); }
    this.a.sc.show('celular', h('section', { class: 'panel center' }, h('h2', null, 'Celular como taco'), ...kids, h('div', { class: 'row', style: 'margin-top:1rem' }, btn(this.on ? 'Jogar' : 'Voltar', () => this.back(), this.on ? 'main' : 'flat'), this.want && btn('Desligar o celular', () => this.stop(), 'flat'))));
  }
  /** Recado do aparelho. Tudo é limitado aqui: ele só faz o que o mouse já faria. */
  private act(m: Record<string, unknown>) {
    if (!this.on) return; const p = this.a.player; if (this.a.sc.name === 'celular' && this.a.session) this.a.walk(); if (!p.enabled) return;
    if (Array.isArray(m.a)) p.nudge(n(m.a[0], -400, 400), n(m.a[1], -400, 400)); if ('p' in m) p.draw(m.p === null ? null : n(m.p, 0, 0.3)); if (Array.isArray(m.e)) p.setSpin(n(m.e[0], -1, 1), n(m.e[1], -1, 1));
    if ('h' in m) { if (!p.shootRemote(n(m.h, 0.02, 1))) this.elo.send({ no: 1 }); }
    if (m.b === 'mira') { if (!this.a.sc.cur) p.toggleAim(); } else if (m.b === 'giz' && !this.a.sc.cur) this.a.key('giz'); else if (m.b === 'oi') this.last = '';
  }
  /** Só manda quando algo muda. */
  tell() {
    if (!this.on) return; const s = this.a.session, p = this.a.player, m = s?.m, aim = ['alinhando', 'mirando', 'preparando'].includes(p.state), o = { s: !m ? 'fora' : m.over ? 'fim' : s.simulating ? 'rolando' : aim ? 'mira' : s.myTurn ? 'vez' : 'espera', n: m ? s.nameOf(m.g.turn) : '', c: m && s.me >= 0 ? Math.round((m.chalk[s.me] ?? 1) * 100) : 100, e: [Math.round(p.aim.ox * 100) / 100, Math.round(p.aim.oy * 100) / 100], d: this.elo.direct }, k = JSON.stringify(o); if (k === this.last) return; this.last = k; this.elo.send(o);
  }
  /** Tremor no aparelho quando a sola pega e no primeiro choque da branca. */
  event(e: SimEvent) { if (!this.on || !this.a.session?.myTurn && this.a.session?.m.g.turn !== this.a.session?.me) return; if (e.k === 'strike') this.elo.send({ v: e.miss ? [40, 40, 40] : [Math.round(18 + 30 * Math.min(1, e.v / 6))] }); else if (e.k === 'ball' && (e.a === 0 || e.b === 0) && e.v > 0.6) this.elo.send({ v: [12] }); }
}
