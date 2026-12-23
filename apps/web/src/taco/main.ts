/** Tela do celular quando ele vira o taco. Página própria e leve: não carrega o jogo. */
import '@fontsource/bevan/latin-400.css';
import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './taco.css';
import { PROTOCOL, encodeClient, type ServerMsg } from '@krsk/protocol';
import { serverUrl } from '../core/net.ts';
import { Elo, Gesto } from '../core/gesto.ts';
import { h } from '../ui/dom.ts';

const root = document.getElementById('taco')!, K = 'sinucakrsk-taco';
type Modo = 'braco' | 'dedo';
const pref = (() => { try { return JSON.parse(localStorage.getItem(K) ?? '{}') as { modo?: Modo; gain?: number }; } catch { return {}; } })();
const keep = () => { try { localStorage.setItem(K, JSON.stringify({ modo, gain: gesto.gain })); } catch { /* só nesta visita */ } };
let ws: WebSocket | null = null, code = location.hash.slice(1).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8), tries = 0, wanted = false, modo: Modo = pref.modo ?? 'braco', sensor = false, sign = 1, state = { s: 'fora', n: '', c: 100, e: [0, 0], d: false };
const gesto = new Gesto(); gesto.gain = Math.min(2, Math.max(0.5, pref.gain ?? 1));
const elo = new Elo(false, (d) => { if (ws?.readyState === 1) ws.send(encodeClient('tk', { d })); }, (m) => hear(m));
const buzz = (p: number | number[]) => { try { navigator.vibrate?.(p); } catch { /* sem motor */ } };

// ---------- telas ----------
function start(msg = '') {
  wanted = false; const i = h('input', { type: 'text', value: code, maxLength: 8, autocapitalize: 'characters', autocomplete: 'off', 'aria-label': 'Código mostrado no PC', placeholder: 'CÓDIGO' });
  root.replaceChildren(h('div', { class: 'carta' }, h('h1', null, 'Seu celular vira o taco'), h('p', null, msg || 'Deixe o aparelho na palma da mão, com a tela para cima, e toque no botão.'), i, h('button', { class: 'main', onclick: () => { code = i.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); if (code.length < 6) { start('Digite o código de 6 letras que aparece no PC.'); return; } void begin(); } }, 'Conectar'), h('p', { style: 'margin-top:1rem;color:var(--ivory2)' }, 'O sensor de movimento é usado só para sentir a tacada. Nada é gravado.')));
}
async function begin() {
  // o pedido de sensor precisa sair direto do toque, senão o iPhone recusa
  const D = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined; let ok = !!D; try { if (D?.requestPermission) ok = (await D.requestPermission()) === 'granted'; } catch { ok = false; }
  if (ok) { addEventListener('devicemotion', motion); await new Promise((r) => setTimeout(r, 500)); } if (!sensor) modo = 'dedo'; void awake(); wanted = true; tries = 0; void link();
}
async function awake() { try { await (navigator as unknown as { wakeLock?: { request(t: string): Promise<unknown> } }).wakeLock?.request('screen'); } catch { /* a tela pode apagar */ } }
document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted) { void awake(); if (ws?.readyState !== 1) void link(); } else release(); });

// ---------- conexão ----------
async function link() {
  if (ws && ws.readyState < 2) return; const u = await serverUrl(''); if (!u) return start('Este site está sem o endereço do servidor de salas.'); root.childElementCount && !ui && root.replaceChildren(h('div', { class: 'carta' }, h('h1', null, 'Procurando o PC'), h('p', null, 'Se o servidor estava parado, leva cerca de um minuto.')));
  const w = (ws = new WebSocket(u)); w.onopen = () => w.send(encodeClient('parear', { v: PROTOCOL, code }));
  w.onmessage = (e) => { let m: ServerMsg; try { m = JSON.parse(String(e.data)) as ServerMsg; } catch { return; } if (m.t === 'taco') { tries = 0; play(); elo.send({ b: 'oi' }); } else if (m.t === 'tk') elo.read(m.d); else if (m.t === 'err') { wanted = false; w.close(); ui = null; start(m.msg); } };
  w.onclose = (e) => { if (ws !== w) return; elo.close(); if (e.code === 4010) { wanted = false; ui = null; return start('O PC desligou o celular. Para voltar, gere o código de novo.'); } if (!wanted) return; if (++tries > 40) { ui = null; return start('Perdi a ligação com o PC.'); } if (ui) { state.s = 'caiu'; paint(); } setTimeout(() => { if (wanted) void link(); }, Math.min(5000, 600 * 1.5 ** tries)); };
}
function hear(m: Record<string, unknown>) { if (Array.isArray(m.v)) return buzz(m.v as number[]); if (m.no) return flash('Toque em Mirar primeiro'); if (typeof m.s === 'string') { state = { s: m.s, n: String(m.n ?? ''), c: Number(m.c ?? 100), e: Array.isArray(m.e) ? (m.e as number[]) : [0, 0], d: !!m.d }; paint(); } }

// ---------- controle ----------
let ui: { sit: HTMLElement; sub: HTMLElement; mira: HTMLElement; bate: HTMLElement; txt: HTMLElement; nivel: HTMLElement; dot: HTMLElement; aim: HTMLButtonElement; giz: HTMLButtonElement; modo: HTMLButtonElement } | null = null, armed = false, flashT = 0;
const can = () => state.s === 'mira';
function play() {
  if (ui) return paint(); const el = (id: string, ...k: (Node | string)[]) => h('div', { id }, ...k), sit = h('b'), sub = h('small'), mira = el('mira'), dot = h('i'), ef = el('efeito', dot), nivel = el('nivel'), txt = h('span'), bate = el('bate', nivel, txt);
  const aim = h('button', { onclick: () => elo.send({ b: 'mira' }) }, 'Mirar'), giz = h('button', { onclick: () => elo.send({ b: 'giz' }) }, 'Passar giz'), mo = h('button', { onclick: () => { if (modo === 'dedo' && !sensor) return flash('Este aparelho não liberou o sensor'); modo = modo === 'dedo' ? 'braco' : 'dedo'; keep(); paint(); } });
  ui = { sit, sub, mira, bate, txt, nivel, dot, aim, giz, modo: mo };
  // mira: o dedo faz o papel do mouse, juntando o movimento para mandar 30 vezes por segundo
  let mx = 0, my = 0, lx = 0, ly = 0, id = -1, t = 0; const flush = () => { t = 0; if (mx || my) { elo.send({ a: [Math.round(mx * 10) / 10, Math.round(my * 10) / 10] }); mx = my = 0; } };
  mira.addEventListener('pointerdown', (e) => { if (id >= 0) return; id = e.pointerId; mira.setPointerCapture(id); lx = e.clientX; ly = e.clientY; }); mira.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; const dx = e.clientX - lx, dy = e.clientY - ly, k = 0.18 + Math.min(1.1, Math.hypot(dx, dy) * 0.08); lx = e.clientX; ly = e.clientY; mx += dx * k; my += dy * k; if (!t) t = window.setTimeout(flush, 33); }); for (const n of ['pointerup', 'pointercancel']) mira.addEventListener(n, (e) => { if ((e as PointerEvent).pointerId === id) id = -1; });
  let st = 0; const spin = (e: PointerEvent) => { if (!can()) return; const r = ef.getBoundingClientRect(); let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = 1 - ((e.clientY - r.top) / r.height) * 2; const l = Math.hypot(x, y); if (l < 0.14) x = y = 0; else if (l > 0.7) { x *= 0.7 / l; y *= 0.7 / l; } state.e = [x, y]; paint(); if (e.timeStamp - st > 33 || e.type !== 'pointermove') { st = e.timeStamp; elo.send({ e: [Math.round(x * 100) / 100, Math.round(y * 100) / 100] }); } };
  ef.addEventListener('pointerdown', (e) => { ef.setPointerCapture(e.pointerId); spin(e); }); ef.addEventListener('pointermove', (e) => { if (ef.hasPointerCapture(e.pointerId)) spin(e); }); ef.addEventListener('pointerup', spin);
  bate.addEventListener('pointerdown', (e) => { if (!can()) return flash(state.s === 'vez' ? 'Toque em Mirar primeiro' : 'Espere a sua vez'); bate.setPointerCapture(e.pointerId); armed = true; gesto.reset(); buzz(10); if (modo === 'dedo') gesto.touch(-e.clientY * PX, e.timeStamp); paint(); });
  bate.addEventListener('pointermove', (e) => { if (armed && modo === 'dedo') feed(gesto.touch(-e.clientY * PX, e.timeStamp)); }); for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) bate.addEventListener(n, release);
  root.replaceChildren(h('div', { id: 'sit' }, sit, sub), h('div', { class: 'linha' }, aim, giz, mo), h('div', { id: 'meio' }, mira, ef), bate, h('div', { class: 'linha', style: 'grid-template-columns:auto 1fr;align-items:center' }, h('span', null, 'Força do braço'), (() => { const r = h('input', { type: 'range', min: 0.5, max: 2, step: 0.05, 'aria-label': 'Força do braço', style: 'width:100%;accent-color:var(--amber);touch-action:pan-x', oninput: () => { gesto.gain = Number(r.value); keep(); } }); r.value = String(gesto.gain); return r; })())); paint();
}
/** Metros de braço por ponto de tela, no modo de deslizar o dedo. */
const PX = 0.0008; let sent = 0;
function feed(r: { pull: number; hit: number | null }) { if (!armed || !ui) return; if (r.hit !== null) { armed = false; elo.send({ h: Math.round(r.hit * 1000) / 1000 }); ui.nivel.style.height = `${Math.round(r.hit * 100)}%`; flash(`Força ${Math.round(r.hit * 100)}%`); return; } ui.nivel.style.height = `${Math.round((r.pull / 0.3) * 60)}%`; const now = performance.now(); if (now - sent > 33) { sent = now; elo.send({ p: Math.round(r.pull * 1000) / 1000 }); } }
function release() { if (!armed) return; armed = false; elo.send({ p: null }); paint(); }
/** O eixo comprido do aparelho é o taco: o topo aponta para a mesa. A gravidade diz se o sistema usa o sinal trocado, como no iPhone. */
function motion(e: DeviceMotionEvent) { const a = e.acceleration, g = e.accelerationIncludingGravity; if (g?.z != null && !ui && Math.abs(g.z) > 4) sign = g.z > 0 ? 1 : -1; let y = a?.y ?? null; if (y === null && g?.y != null) { grav += (g.y - grav) * 0.04; y = g.y - grav; } if (y === null) return; sensor = true; if (armed && modo === 'braco') feed(gesto.accel(y * sign, e.timeStamp || performance.now())); }
let grav = 0;
function flash(s: string) { if (!ui) return; ui.txt.textContent = s; clearTimeout(flashT); flashT = window.setTimeout(() => { flashT = 0; paint(); }, 1400); }
function paint() {
  if (!ui) return; const S: Record<string, string> = { fora: 'Entre numa partida no PC', fim: 'Fim de partida', rolando: 'Bolas rolando', mira: 'Mirando', vez: 'Sua vez', espera: `Vez de ${state.n || 'outra pessoa'}`, caiu: 'Reconectando…' }; ui.sit.textContent = S[state.s] ?? ''; ui.sub.textContent = state.s === 'caiu' ? '' : `${state.d ? 'ligação direta' : 'pela internet'}, giz ${state.c}%`;
  ui.aim.textContent = can() ? 'Levantar' : 'Mirar'; ui.aim.disabled = !['vez', 'mira'].includes(state.s); ui.aim.className = state.s === 'vez' ? 'on' : ''; ui.giz.disabled = ['fora', 'fim', 'caiu'].includes(state.s); ui.giz.className = state.c < 35 ? 'on' : ''; ui.modo.textContent = modo === 'braco' ? 'Bater: braço' : 'Bater: dedo';
  ui.mira.textContent = can() ? 'Arraste para mirar.\nDevagar é mais fino.' : 'A mira fica aqui'; ui.mira.className = can() ? 'on' : ''; ui.dot.style.left = `${50 + state.e[0] * 50}%`; ui.dot.style.top = `${50 - state.e[1] * 50}%`; ui.bate.className = armed ? 'on' : can() ? '' : 'no'; if (!armed && !flashT) ui.nivel.style.height = '0';
  if (!flashT) ui.txt.textContent = armed ? (modo === 'braco' ? 'Puxe o braço\ne empurre' : 'Puxe para baixo\ne empurre para cima') : modo === 'braco' ? 'Segure aqui\npara bater com o braço' : 'Segure aqui\ne deslize para bater';
}
start(code ? '' : 'Digite o código que aparece no PC. Depois deixe o aparelho na palma da mão, com a tela para cima, e toque no botão.');
/** Porta dos testes de ponta a ponta. */
if (new URLSearchParams(location.search).has('ws')) (window as unknown as { __taco: unknown }).__taco = { state: () => ({ ...state, armed, modo, direct: elo.direct }), swing: (peak: number) => { gesto.reset(); armed = true; let t = 1e6 + performance.now(); const f = (a: number, n: number) => { for (let i = 0; i < n; i++) feed(gesto.accel(a, (t += 16))); }; f(-3, 12); f(3, 12); f(peak / 0.16, 10); f(-peak / 0.08, 8); } };
