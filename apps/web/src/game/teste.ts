/** Teste de desempenho: roda a mesma cena em cada perfil de imagem, com a resolução travada, e escolhe o melhor que segura 60 quadros. */
import { db, save } from '../core/store.ts';
import { QUALITY, type Quality } from '../render/engine.ts';
import { btn, h } from '../ui/dom.ts';
import type { App } from '../main.ts';

const K = 'sinucakrsk-teste', LAST = 'sinucakrsk-teste-ultimo';
export interface Linha { q: Quality; fps: number; low: number; p95: number; ok: boolean }
interface Estado { next: Quality | null; rows: Linha[]; sec: number; had: { quality: Quality; autoQ: boolean }; end?: boolean }
export interface Resultado { rows: Linha[]; pick: Quality; gpu: string; w: number; h: number; when: number }
const read = (): Estado | null => { try { const e = JSON.parse(sessionStorage.getItem(K) ?? 'null') as Estado | null; return e && Array.isArray(e.rows) ? e : null; } catch { return null; } };
const write = (e: Estado | null) => { try { if (e) sessionStorage.setItem(K, JSON.stringify(e)); else sessionStorage.removeItem(K); return true; } catch { return false; } };
export const lastResult = (): Resultado | null => { try { return JSON.parse(localStorage.getItem(LAST) ?? 'null') as Resultado | null; } catch { return null; } };
/** Perfil que esta carga da página deve usar, quando há um teste em andamento. */
export const testQuality = (): Quality | null => read()?.next ?? null;
/** Médias a partir dos tempos de quadro. A meta é 60 por segundo sem engasgo: a média chega e 95% dos quadros cabem em 22 ms. */
export function measure(ms: number[]): Omit<Linha, 'q'> { const f = [...ms].sort((a, b) => a - b), n = f.length || 1, sum = f.reduce((a, b) => a + b, 0) || 1, worst = f.slice(-Math.max(1, Math.round(n / 100))), p95 = f[Math.min(n - 1, Math.floor(n * 0.95))] ?? 0, fps = (1000 * n) / sum; return { fps, low: 1000 / (worst.reduce((a, b) => a + b, 0) / worst.length || 1), p95, ok: fps >= 57 && p95 <= 22 }; }
/** Começa no médio: se couber tenta o alto, senão o econômico. */
export const nextQuality = (rows: Linha[]): Quality | null => { const l = rows[rows.length - 1]; if (!l) return 'medio'; return l.q === 'medio' ? (l.ok ? 'alto' : 'economico') : null; };
export const pickQuality = (rows: Linha[]): Quality => (rows.find((r) => r.q === 'alto' && r.ok) ?? rows.find((r) => r.q === 'medio' && r.ok) ?? { q: 'economico' as Quality }).q;

export class Teste {
  on = false; private a: App; private t = 0; private ms: number[] = []; private st: Estado | null = null; private sub = h('p');
  constructor(a: App) { this.a = a; }
  start(sec = 10) { if (!write({ next: 'medio', rows: [], sec, had: { quality: db.set.quality, autoQ: db.set.autoQ } })) { this.a.hud.toast('O navegador bloqueou o armazenamento. Saia da janela anônima para testar.'); return; } location.reload(); }
  /** Depois de carregar: continua o teste ou mostra o resultado. */
  resume(): boolean {
    const e = read(); if (!e) return false; if (e.end || !e.next) { write(null); const r = lastResult(); if (r) this.a.sc.bench(r); return !!r; }
    this.st = e; this.t = -1.5; this.ms = []; const a = this.a, c = a.sc.cfg, keep = { ...c }; Object.assign(c, { mode: 'bola8', room: 3, level: 'medio', bestOf: 1, clock: 0 }); a.startLocal(true); Object.assign(c, keep); a.world.eng.dynamic = false; a.player.freeCam = true; a.player.enabled = false; this.on = true;
    a.sc.show('teste', h('section', { class: 'panel right' }, h('h2', null, 'Testando o desempenho'), h('p', null, `Imagem no perfil ${QUALITY[e.next].name.toLowerCase()}, etapa ${e.rows.length + 1} de 2.`), this.sub, h('p', { class: 'dim' }, 'Deixe esta aba na frente e não mexa em nada. A página recarrega entre as etapas.'), btn('Cancelar', () => this.cancel(), 'flat'))); return true;
  }
  cancel(why = '') { const e = this.st; this.on = false; write(null); if (e) { db.set.quality = e.had.quality; db.set.autoQ = e.had.autoQ; save(); } if (why) { try { sessionStorage.setItem(K + '-aviso', why); } catch { /* segue sem aviso */ } } location.reload(); }
  notice() { try { const w = sessionStorage.getItem(K + '-aviso'); sessionStorage.removeItem(K + '-aviso'); if (w) this.a.hud.toast(w); } catch { /* sem armazenamento */ } }
  frame(raw: number) { if (!this.on || this.t < 0) return; if (document.hidden) return this.cancel('O teste parou porque a aba saiu da frente.'); this.ms.push(raw); }
  /** Câmera de roteiro: atrás da branca, em volta da mesa e o salão inteiro, com as bolas em movimento. */
  update(dt: number) {
    if (!this.on || !this.st) return; const a = this.a, w = a.world, s = a.session, c = w.eng.cam; this.t += dt; const T = this.st.sec, u = Math.max(0, this.t) / T, H = w.H;
    if (s && !s.simulating && 'match' in s) { const m = (s as unknown as { match: { g: { turn: number }; rev: number } }).match; m.g.turn = 0; if (!s.m.over && s.m.g.phase === 'aim' && s.m.g.balls[0].on) s.shoot({ dir: 0.004 + Math.floor(this.t) * 0.7, force: 0.9, elev: 0.03, ox: 0, oy: 0, call: null }); }
    if (u < 0.4) { const x = -0.62 + Math.sin(this.t * 0.5) * 0.1; c.position.set(x - 0.6, H + 0.24, 0.12 * Math.sin(this.t)); c.lookAt(x + 0.8, H, 0); c.fov = 50; } else if (u < 0.75) { const g = 2.4 + (u - 0.4) * 9; c.position.set(Math.cos(g) * 2.5, 1.62, Math.sin(g) * 1.95); c.lookAt(0, H, 0); c.fov = 60; } else { c.position.set(-2.7, 1.66, -2.0); const g = (u - 0.75) * 4; c.lookAt(Math.cos(g + 0.2) * 4 - 2.7, 1.2, Math.sin(g + 0.2) * 4 - 2.0); c.fov = 66; } c.updateProjectionMatrix();
    this.sub.textContent = this.t < 0 ? 'Preparando a cena…' : `Faltam ${Math.max(0, Math.ceil(T - this.t))} segundos.`; if (this.t >= T) this.finish();
  }
  private finish() {
    this.on = false; const e = this.st!; e.rows.push({ q: e.next!, ...measure(this.ms.length ? this.ms : [1000]) }); e.next = nextQuality(e.rows);
    if (!e.next) { const pick = pickQuality(e.rows); db.set.quality = pick; db.set.autoQ = false; save(); const r: Resultado = { rows: e.rows, pick, gpu: this.a.world.eng.gpu(), w: innerWidth, h: innerHeight, when: Date.now() }; try { localStorage.setItem(LAST, JSON.stringify(r)); } catch { /* mostra só agora */ } e.end = true; } write(e); location.reload();
  }
}
export const resultText = (r: Resultado) => [`SinucaKrsk, teste de desempenho de ${new Date(r.when).toLocaleString('pt-BR')}`, `Placa: ${r.gpu}`, `Tela: ${r.w}×${r.h}`, ...r.rows.map((l) => `${QUALITY[l.q].name}: média ${l.fps.toFixed(0)} FPS, piores momentos ${l.low.toFixed(0)} FPS, 95% dos quadros em até ${l.p95.toFixed(1)} ms`), `Escolhido: ${QUALITY[r.pick].name}`].join('\n');
