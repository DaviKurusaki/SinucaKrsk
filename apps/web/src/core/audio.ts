/** Áudio espacial sintetizado: cada fonte tem posição, ganho e timbre conforme a velocidade do contato. Nada de ruído contínuo no salão. */
import type * as THREE from 'three';
import { rng } from '@krsk/physics';
import { db } from './store.ts';
import { STYLES, hz } from './musica.ts';
type Cat = 'bolas' | 'ambiente' | 'passos' | 'musica';
type At = { x: number; y: number; z: number };
/** Piso, eco e barulhos soltos de cada salão. `eco`: quanto volta e por quantos segundos. */
const ROOMS: { piso: string; eco: [number, number]; soltos: [string, number, number][] }[] = [
  { piso: 'tabua', eco: [0.13, 0.55], soltos: [['tilintar', 0.10, 1], ['rangido', 0.07, 1], ['tilintar', 0.07, 0.8]] },
  { piso: 'pedra', eco: [0.16, 0.8], soltos: [['pingo', 0.10, 1], ['pingo', 0.08, 1.3], ['tilintar', 0.05, 1.1]] },
  { piso: 'tapete', eco: [0.10, 0.45], soltos: [['tilintar', 0.07, 0.9], ['rangido', 0.06, 0.8]] },
  { piso: 'cimento', eco: [0.22, 1.25], soltos: [['passarinho', 0.09, 1], ['passarinho', 0.06, 1.15], ['metal', 0.07, 1], ['passarinho', 0.07, 0.9]] },
  { piso: 'cimento', eco: [0.15, 0.6], soltos: [['tilintar', 0.09, 1.05], ['metal', 0.03, 1.4], ['tilintar', 0.06, 0.85]] },
];
export class Sound {
  ctx: BaseAudioContext | null = null; private bus: Record<string, GainNode> = {}; private buf: Record<string, AudioBuffer[]> = {}; private live = 0; private amb: AudioNode[] = []; private musicT = 0; private step = 0; musicOn = true; private musicAt: THREE.Vector3 | null = null; caption: (s: string) => void = () => {};
  private room = 0; private eco: ConvolverNode | null = null; private ecoG: GainNode | null = null; private soltoT = 0; private roll: { g: GainNode; f: BiquadFilterNode; p: PannerNode } | null = null; private strings = new Map<string, AudioBuffer>();
  /** Navegadores só liberam áudio após um gesto. `test`: contexto fora do tempo real, para medir o som. */
  unlock(test?: BaseAudioContext) {
    if (this.ctx) { void (this.ctx as AudioContext).resume?.(); return; }
    try { this.ctx = test ?? new AudioContext(); } catch { return; }
    const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.12; comp.connect(c.destination);
    this.bus.geral = c.createGain(); this.bus.geral.connect(comp); this.eco = c.createConvolver(); this.ecoG = c.createGain(); this.eco.connect(this.ecoG).connect(this.bus.geral);
    for (const k of ['bolas', 'ambiente', 'passos', 'musica']) { this.bus[k] = c.createGain(); this.bus[k].connect(this.bus.geral); if (k !== 'musica') this.bus[k].connect(this.eco); }
    this.volumes(); this.synth();
  }
  private make(n: string, len: number, f: (d: Float32Array, sr: number, q: () => number, v: number) => void, vars = 3) {
    const c = this.ctx!, sr = c.sampleRate; this.buf[n] = Array.from({ length: vars }, (_, k) => {
      const b = c.createBuffer(1, Math.floor(sr * len), sr), d = b.getChannelData(0); f(d, sr, rng(k * 91 + n.length * 7 + n.charCodeAt(0)), 1 + (k - (vars - 1) / 2) * 0.03);
      let mx = 0; for (const s of d) mx = Math.max(mx, Math.abs(s)); const end = Math.floor(sr * 0.006); for (let i = 0; i < d.length; i++) d[i] *= Math.min(1, (d.length - i) / end) / (mx || 1); return b;
    });
  }
  private synth() {
    const M = this.make.bind(this);
    /** Soma de modos amortecidos: frequência, ganho e queda, começando em `t0`. */
    const modes = (d: Float32Array, sr: number, t0: number, ms: [number, number, number][], v = 1, g = 1) => { const i0 = Math.floor(t0 * sr); for (const [f, a, k] of ms) { const w = 6.28318 * f * v; for (let i = i0; i < d.length; i++) { const t = (i - i0) / sr, e = Math.exp(-t * k); if (e < 1e-4) break; d[i] += Math.sin(w * t) * e * a * g; } } };
    /** Sopro de ruído filtrado em banda (dois polos), com envelope próprio. */
    const puff = (d: Float32Array, sr: number, q: () => number, t0: number, len: number, f: number, res: number, env: (t: number) => number) => { const i0 = Math.floor(t0 * sr), n = Math.min(d.length - i0, Math.floor(len * sr)), w = (6.28318 * Math.min(f, sr * 0.45)) / sr, al = Math.sin(w) / (2 * res), a0 = 1 + al, b0 = al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < n; i++) { const x = q() * 2 - 1, y = b0 * (x - x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; d[i0 + i] += y * env(i / sr); } };
    /** Estalo de dois corpos duros: um pulso curto e largo em frequência, sem nota nenhuma. */
    const click = (d: Float32Array, sr: number, t0: number, f: number, g: number) => { const s = 0.2251 / f; for (let i = Math.max(0, Math.floor((t0 - s * 5) * sr)); i < Math.min(d.length, (t0 + s * 6) * sr); i++) { const u = (i / sr - t0) / s; d[i] += (1 - u * u) * Math.exp(-u * u / 2) * g; } };
    const ex = (k: number) => (t: number) => Math.exp(-t * k);

    // ---- mesa: a resina não canta, ela estala; o corpo da mesa responde baixinho logo depois
    for (const [n, f, body] of [['bola', 2500, 0.16], ['bolaF', 3900, 0.10]] as const) M(n, 0.11, (d, sr, q, v) => { click(d, sr, 0.0012, f * v, 1); click(d, sr, 0.0019, f * 1.7 * v, -0.35); modes(d, sr, 0.0012, [[f * 1.9, 0.20, 620], [f * 0.62, 0.22, 300], [410, body, 75], [188, body * 0.9, 48]], v); puff(d, sr, q, 0.001, 0.02, f * 1.4, 0.8, (t) => 0.5 * Math.exp(-t * 330)); }, 5);
    M('sola', 0.16, (d, sr, q, v) => { click(d, sr, 0.002, 950 * v, 0.8); modes(d, sr, 0.002, [[325, 0.55, 42], [640, 0.32, 70], [1240, 0.16, 120], [148, 0.35, 34]], v); puff(d, sr, q, 0.001, 0.03, 1700, 0.7, (t) => 0.5 * Math.exp(-t * 170)); }, 4);
    M('borracha', 0.26, (d, sr, q, v) => { modes(d, sr, 0, [[94, 1, 24], [151, 0.5, 34], [268, 0.18, 60]], v); puff(d, sr, q, 0, 0.09, 420, 0.7, (t) => 0.9 * Math.min(1, t * 700) * Math.exp(-t * 55)); }, 4);
    M('couro', 0.55, (d, sr, q, v) => { modes(d, sr, 0, [[82, 1, 15], [133, 0.4, 24]], v); puff(d, sr, q, 0, 0.3, 330, 0.8, (t) => 1.5 * Math.min(1, t * 200) * Math.exp(-t * 16)); for (const [t0, g] of [[0.11 * v, 0.32], [0.19 * v, 0.17]]) { modes(d, sr, t0, [[230, 1, 60], [560, 0.4, 95]], v, g); click(d, sr, t0, 1500, g * 0.4); } }, 3);
    M('trilho', 1.6, (d, sr, q, v) => { const len = 1.22 * v; puff(d, sr, q, 0, len, 210, 1.1, (t) => 1.3 * Math.min(1, t * 6) * (0.75 + 0.25 * Math.sin(t * (38 + t * 16))) * Math.min(1, (len - t) * 14)); for (let k = 0; k < 7; k++) modes(d, sr, 0.09 + k * 0.155 + q() * 0.03, [[290, 0.10, 90], [118, 0.12, 50]], v); click(d, sr, len, 2400, 0.9); modes(d, sr, len, [[330, 0.25, 60]], v); }, 3);
    M('falha', 0.2, (d, sr, q, v) => { click(d, sr, 0.002, 2900 * v, 0.7); modes(d, sr, 0.002, [[1180, 0.4, 85], [2050, 0.25, 130], [260, 0.35, 45]], v); puff(d, sr, q, 0.004, 0.08, 3100, 1.1, (t) => 0.7 * Math.exp(-t * 60)); }, 2);
    M('quique', 0.3, (d, sr, q, v) => { click(d, sr, 0.0015, 1500 * v, 0.9); modes(d, sr, 0.0015, [[172, 0.8, 30], [96, 0.6, 24], [740, 0.22, 110]], v); puff(d, sr, q, 0, 0.03, 900, 0.7, ex(150)); }, 3);
    M('pano', 0.2, (d, sr, q, v) => { modes(d, sr, 0, [[112, 1, 34], [205, 0.35, 60]], v); puff(d, sr, q, 0, 0.05, 700, 0.7, (t) => 0.5 * Math.exp(-t * 90)); }, 3);

    // ---- passos: calcanhar e ponta, cada piso com seu corpo
    const step = (n: string, heel: [number, number, number][], air: number, res: number, noise: number, toe: number) => M(n, 0.3, (d, sr, q, v) => { const t2 = 0.075 + q() * 0.03; modes(d, sr, 0, heel, v); puff(d, sr, q, 0, 0.09, air * v, res, (t) => noise * Math.min(1, t * 900) * Math.exp(-t * 62)); modes(d, sr, t2, heel, v * 1.12, toe); puff(d, sr, q, t2, 0.1, air * 1.35 * v, res, (t) => noise * toe * 1.5 * Math.min(1, t * 260) * Math.exp(-t * 48)); }, 6);
    step('passo-tabua', [[78, 1, 26], [143, 0.6, 34], [262, 0.28, 52]], 620, 0.8, 0.8, 0.45); step('passo-pedra', [[118, 0.55, 60], [410, 0.22, 120]], 1500, 0.7, 1.1, 0.5); step('passo-tapete', [[70, 1, 42], [120, 0.4, 60]], 300, 0.6, 0.9, 0.3); step('passo-cimento', [[96, 0.7, 52], [240, 0.2, 90]], 980, 0.6, 1.2, 0.6);

    // ---- objetos
    const glass: [number, number, number][] = [[2350, 0.5, 26], [3920, 0.4, 34], [5610, 0.24, 46], [820, 0.2, 70]];
    M('vidro', 0.35, (d, sr, _q, v) => { click(d, sr, 0.0015, 2600, 0.5); modes(d, sr, 0.0015, glass, v); }, 4);
    M('brinde', 1.3, (d, sr, _q, v) => { click(d, sr, 0.0015, 3200, 0.35); modes(d, sr, 0.0015, [[2510, 0.6, 5], [3790, 0.45, 7], [6020, 0.22, 11]], v); modes(d, sr, 0.045, [[2690, 0.4, 6], [4110, 0.25, 9]], v); }, 3);
    M('tilintar', 0.9, (d, sr, q, v) => { for (let k = 0; k < 2 + Math.floor(q() * 2); k++) modes(d, sr, k * (0.09 + q() * 0.13), [[1900 + q() * 900, 0.5, 14], [3600 + q() * 900, 0.25, 20]], v, 1 - k * 0.3); }, 5);
    // cadeira arrastada: pernas pulando no piso; sola que perde o chão; corpo que senta de uma vez
    M('arrasta', 0.42, (d, sr, q, v) => { puff(d, sr, q, 0, 0.40, 520, 0.8, (t) => 0.7 * Math.min(1, t * 30) * Math.min(1, (0.40 - t) * 9)); for (let k = 0; k < 13; k++) modes(d, sr, 0.005 + k * 0.028 + q() * 0.008, [[196, 0.30, 75], [415, 0.20, 110], [760, 0.09, 170]], v * (0.96 + q() * 0.08)); }, 4);
    M('escorrega', 0.5, (d, sr, q, v) => { let ph = 0; const n = Math.floor(sr * 0.26); for (let i = 0; i < n; i++) { const t = i / sr; ph += (6.28318 * (620 + 900 * t + 60 * Math.sin(t * 190)) * v) / sr; d[i] += Math.sin(ph + 0.8 * Math.sin(ph)) * 0.34 * Math.sin((Math.PI * i) / n); } puff(d, sr, q, 0, 0.46, 1250, 0.8, (t) => 0.8 * Math.min(1, t * 40) * Math.exp(-t * 9)); }, 3);
    M('tombo', 0.6, (d, sr, q, v) => { modes(d, sr, 0.002, [[58, 1, 13], [91, 0.7, 19], [163, 0.3, 38]], v); puff(d, sr, q, 0, 0.2, 300, 0.7, (t) => 1.1 * Math.exp(-t * 26)); modes(d, sr, 0.10, [[74, 0.4, 24], [140, 0.2, 40]], v); }, 3);
    M('pato', 0.34, (d, sr, q, v) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr, up = t < 0.13, u = up ? t / 0.13 : (t - 0.16) / 0.18; if (u < 0 || u > 1) continue; ph += (6.28318 * (up ? 860 + 420 * u : 1180 - 420 * u) * v) / sr; d[i] += (Math.sin(ph) + 0.55 * Math.sin(2 * ph) + 0.35 * Math.sin(3 * ph)) * Math.sin(Math.PI * u) * (up ? 0.5 : 0.32); } puff(d, sr, q, 0, 0.3, 1900, 0.8, (t) => 0.16 * Math.exp(-t * 6)); }, 3);
    M('panela', 1.1, (d, sr, q, v) => { click(d, sr, 0.001, 2100, 0.7); modes(d, sr, 0.001, [[412, 0.8, 5.5], [983, 0.55, 7.5], [1710, 0.35, 11], [2630, 0.2, 17], [130, 0.4, 30]], v); puff(d, sr, q, 0, 0.03, 1500, 0.7, ex(130)); }, 3);
    M('quebra', 1.5, (d, sr, q, v) => { click(d, sr, 0.002, 1800, 1); modes(d, sr, 0.002, [[210, 0.6, 40]], v); puff(d, sr, q, 0, 0.25, 4300, 0.6, (t) => 1.5 * Math.exp(-t * 26)); for (let k = 0; k < 46; k++) { const t0 = 0.004 + q() ** 2.1 * 0.95, g = (0.16 + q() * 0.4) * Math.exp(-t0 * 2.3), f = 2100 + q() * 5200; modes(d, sr, t0, [[f, g, 32 + q() * 50], [f * 1.53, g * 0.5, 60]], v); } }, 3);
    M('lata', 0.4, (d, sr, q, v) => { click(d, sr, 0.002, 1900, 0.6); modes(d, sr, 0.002, [[690, 0.5, 34], [1430, 0.42, 42], [2380, 0.24, 60]], v); puff(d, sr, q, 0, 0.04, 2600, 1, ex(120)); }, 4);
    M('liquido', 1.5, (d, sr, q, v) => { for (let k = 0; k < 34; k++) { const t0 = q() * 1.15, f = 330 + q() * 620 + t0 * 260, i0 = Math.floor(t0 * sr), g = 0.25 + q() * 0.4; let ph = 0; for (let i = i0; i < Math.min(d.length, i0 + sr * 0.1); i++) { const t = (i - i0) / sr; ph += (6.28318 * f * v * (1 + t * 5)) / sr; d[i] += Math.sin(ph) * g * Math.min(1, t * 400) * Math.exp(-t * 52); } } puff(d, sr, q, 0, 1.3, 900, 0.8, (t) => 0.22 * Math.min(1, t * 8) * Math.min(1, (1.3 - t) * 4)); }, 3);
    M('gole', 0.3, (d, sr, _q, v) => { for (const [t0, f, g] of [[0, 210, 1], [0.1, 170, 0.6]]) { const i0 = Math.floor(t0 * sr); let ph = 0; for (let i = i0; i < Math.min(d.length, i0 + sr * 0.16); i++) { const t = (i - i0) / sr; ph += (6.28318 * (f + 900 * t) * v) / sr; d[i] += Math.sin(ph) * g * Math.min(1, t * 60) * Math.exp(-t * 26); } } }, 3);
    // ---- pod: chiado de quem puxa, sopro comprido, estalo da argola e tosse
    M('traga', 0.5, (d, sr, q, v) => { puff(d, sr, q, 0, 0.5, 3300 * v, 1.1, (t) => 0.8 * Math.sin(Math.min(1, t / 0.5) * 3.1416) ** 0.7); for (let k = 0; k < 16; k++) click(d, sr, 0.03 + q() * 0.43, 2600 + q() * 2200, 0.08 + 0.18 * q() ** 2); }, 4);
    M('sopro', 1.3, (d, sr, q, v) => { puff(d, sr, q, 0, 1.3, 720 * v, 0.6, (t) => 1.1 * Math.min(1, t * 14) * Math.min(1, (1.3 - t) * 1.5)); puff(d, sr, q, 0, 1.3, 1900 * v, 0.8, (t) => 0.32 * Math.min(1, t * 9) * Math.min(1, (1.3 - t) * 1.2)); }, 3);
    M('argola', 0.13, (d, sr, q, v) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += (6.28318 * (190 + 330 * Math.exp(-t * 45)) * v) / sr; d[i] += Math.sin(ph) * Math.min(1, t * 500) * Math.exp(-t * 42); } puff(d, sr, q, 0, 0.05, 1300, 0.7, (t) => 0.45 * Math.exp(-t * 80)); }, 4);
    M('tosse', 1.25, (d, sr, q, v) => { for (const [t0, g] of [[0, 1], [0.27, 0.8], [0.54, 0.62], [0.81, 0.4]]) { puff(d, sr, q, t0, 0.2, 1050 * v, 0.8, (t) => 1.6 * g * Math.min(1, t * 260) * Math.exp(-t * 21)); puff(d, sr, q, t0, 0.2, 480 * v, 1.4, (t) => 1.7 * g * Math.min(1, t * 120) * Math.exp(-t * 17)); modes(d, sr, t0, [[168, 0.4, 26], [240, 0.2, 30]], v, g); } }, 3);
    M('tampa', 0.5, (d, sr, q, v) => { click(d, sr, 0.002, 2300, 1); modes(d, sr, 0.002, [[1750, 0.35, 70], [3050, 0.2, 90]], v); puff(d, sr, q, 0.01, 0.4, 5200, 0.7, (t) => 0.75 * Math.exp(-t * 13)); modes(d, sr, 0.24, [[3300, 0.10, 30], [4900, 0.06, 40]], v); }, 2);
    M('porta', 0.45, (d, sr, q, v) => { modes(d, sr, 0, [[64, 1, 20], [118, 0.45, 28]], v); puff(d, sr, q, 0, 0.12, 380, 0.7, (t) => 1.1 * Math.exp(-t * 34)); modes(d, sr, 0.055, [[290, 0.2, 48]], v); }, 2);
    M('giz', 0.62, (d, sr, q, v) => { for (let k = 0; k < 3; k++) puff(d, sr, q, k * 0.19, 0.17, (k % 2 ? 2100 : 1750) * v, 1.3, (t) => (0.75 + 0.25 * Math.sin(t * 900)) * Math.sin(Math.min(1, t / 0.17) * 3.1416) ** 1.4); }, 3);
    M('risco', 0.16, (d, sr, q, v) => { click(d, sr, 0.004, 2000, 0.25); puff(d, sr, q, 0, 0.15, 2700 * v, 1.6, (t) => (0.7 + 0.3 * Math.sin(t * 1300)) * Math.sin(Math.min(1, t / 0.15) * 3.1416)); }, 5);
    M('pano-seco', 0.5, (d, sr, q, v) => { for (let k = 0; k < 2; k++) puff(d, sr, q, k * 0.23, 0.22, 640 * v, 0.7, (t) => Math.sin(Math.min(1, t / 0.22) * 3.1416) ** 2); }, 3);
    M('brasa', 1.3, (d, sr, q) => { for (let k = 0; k < 60; k++) { const t0 = q() * 1.15; click(d, sr, t0, 1200 + q() * 3400, (q() ** 3) * 0.9); } puff(d, sr, q, 0, 1.25, 2600, 0.6, (t) => 0.10 * Math.sin((t / 1.25) * 3.1416)); }, 4);
    M('mastiga', 0.6, (d, sr, q, v) => { for (let k = 0; k < 3; k++) { puff(d, sr, q, k * 0.2, 0.08, 1300 * v, 0.7, (t) => (1 - k * 0.25) * Math.exp(-t * 60)); modes(d, sr, k * 0.2, [[190, 0.3, 50]], v); } }, 3);
    M('sino', 1.1, (d, sr) => { modes(d, sr, 0, [[1046, 0.6, 5], [1568, 0.4, 6.5], [3140, 0.10, 12]]); modes(d, sr, 0.09, [[1318, 0.5, 5], [2637, 0.12, 10]]); }, 1);
    M('garra', 0.5, (d, sr, _q, v) => { for (let i = 0; i < d.length; i++) { const t = i / sr, e = Math.min(1, t * 30) * Math.min(1, (0.5 - t) * 30); d[i] += (Math.sin(6.28318 * 96 * v * t) + 0.5 * Math.sin(6.28318 * 192 * v * t + 0.4) + 0.2 * Math.sin(6.28318 * 480 * v * t)) * e; } }, 2);
    M('premio', 1.2, (d, sr) => { [523, 659, 784, 1046].forEach((f, k) => modes(d, sr, k * 0.12, [[f, 0.6, 6], [f * 2, 0.2, 9]])); }, 1);
    M('palma', 0.09, (d, sr, q, v) => { puff(d, sr, q, 0, 0.08, 1250 * v, 0.8, ex(75)); click(d, sr, 0.001, 1500, 0.3); }, 5);

    // ---- soltos no ambiente
    M('rangido', 0.7, (d, sr, q, v) => { for (let k = 0; k < 15; k++) modes(d, sr, 0.04 + k * 0.036 + q() * 0.012, [[330 + k * 9, 0.4, 85], [760, 0.15, 120]], v, Math.sin((k / 15) * 3.1416)); }, 3);
    M('pingo', 0.3, (d, sr, _q, v) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; ph += (6.28318 * (780 + 2600 * t) * v) / sr; d[i] += Math.sin(ph) * Math.min(1, t * 300) * Math.exp(-t * 34); } }, 4);
    M('metal', 1.6, (d, sr, _q, v) => { click(d, sr, 0.002, 1200, 0.3); modes(d, sr, 0.002, [[517, 0.5, 3.6], [1093, 0.3, 5], [1741, 0.2, 7], [2630, 0.1, 10]], v); }, 3);
    M('passarinho', 1.3, (d, sr, q, v) => { const n = 3 + Math.floor(q() * 3); for (let k = 0; k < n; k++) { const i0 = Math.floor((k * 0.17 + q() * 0.05) * sr), f = 2700 + q() * 900, u = q() > 0.5 ? 1 : -1; let ph = 0; for (let i = i0; i < Math.min(d.length, i0 + sr * 0.11); i++) { const t = (i - i0) / sr; ph += (6.28318 * v * (f + u * 9000 * t * (0.11 - t) * 4 + 240 * Math.sin(t * 190))) / sr; d[i] += Math.sin(ph) * Math.sin((t / 0.11) * 3.1416) ** 2; } } }, 5);
  }
  volumes() { if (!this.ctx) return; for (const [k, v] of Object.entries(db.set.vol)) if (this.bus[k]) this.bus[k].gain.value = v; }
  listen(p: THREE.Vector3, f: THREE.Vector3) { const l = this.ctx?.listener; if (!l) return; if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); } }
  private pan(at: At, ref = 1.2) { const p = this.ctx!.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; return p; }
  play(n: string, at: At | null, gain = 1, rate = 1, cat: Cat = 'bolas', bright = 20000, delay = 0) {
    const c = this.ctx, bs = this.buf[n]; if (!c || !bs || gain < 0.004 || this.live > 32) return;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = bs[Math.floor(Math.random() * bs.length)]; s.playbackRate.value = rate * (0.975 + Math.random() * 0.05); g.gain.value = gain * (0.92 + Math.random() * 0.16);
    if (bright < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = bright; f.Q.value = 0.5; s.connect(f).connect(g); } else s.connect(g);
    if (at) g.connect(this.pan(at)).connect(this.bus[cat]); else g.connect(this.bus[cat]); this.live++; s.onended = () => { this.live--; }; s.start(c.currentTime + delay);
  }
  /** Passo no piso do salão; quem corre pisa mais forte. */
  foot(at: At, gain = 0.4) { this.play('passo-' + ROOMS[this.room].piso, at, gain * (0.85 + Math.random() * 0.3), 0.96 + Math.random() * 0.08, 'passos'); }
  /** Impactos do mesmo instante viram poucas vozes, para a abertura não saturar. */
  private recent: number[] = [];
  impact(kind: 'bola' | 'borracha' | 'couro' | 'sola' | 'falha', at: At, v: number) {
    if (!this.ctx) return; const now = this.ctx.currentTime; this.recent = this.recent.filter((t) => now - t < 0.05); const n = this.recent.length; if (n > 7) return; this.recent.push(now);
    // contato rápido dura menos e soa mais claro: mistura a camada macia com a dura
    const g = Math.min(1, Math.pow(v / (kind === 'bola' ? 5 : 5.5), 0.85)) / (1 + n * 0.35);
    if (kind === 'bola') { const k = Math.min(1, v / 3.2); this.play('bola', at, g * (1 - k * 0.55), 0.9 + k * 0.12, 'bolas', 2600 + k * 15000); if (k > 0.25) this.play('bolaF', at, g * 0.8 * k, 0.96 + k * 0.08); } else this.play(kind, at, g, 0.95 + Math.min(0.1, v * 0.015), 'bolas', kind === 'borracha' ? 700 + v * 700 : 2500 + v * 4000);
  }
  /** Bolas correndo no pano: um ronco grave que só existe enquanto algo anda. `v` é a velocidade somada. */
  rolling(at: At | null, v: number) {
    const c = this.ctx; if (!c) return;
    if (!this.roll) { if (!at || v < 0.05) return; const sr = c.sampleRate, b = c.createBuffer(1, sr * 3, sr), d = b.getChannelData(0), q = rng(5); let y = 0, z = 0; for (let i = 0; i < d.length; i++) { y += (q() * 2 - 1 - y) * 0.02; z += (y - z) * 0.05; d[i] = z * 9; } const n = Math.floor(sr * 0.3); for (let i = 0; i < n; i++) { const k = i / n; d[d.length - n + i] = d[d.length - n + i] * (1 - k) + d[i] * k; } const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(), p = this.pan(at); s.buffer = b; s.loop = true; s.loopStart = 0.3; f.type = 'lowpass'; f.frequency.value = 200; g.gain.value = 0; s.connect(f).connect(g).connect(p).connect(this.bus.bolas); s.start(); this.roll = { g, f, p }; }
    const { g, f, p } = this.roll, t = c.currentTime; g.gain.setTargetAtTime(at ? Math.min(0.30, v * 0.055) : 0, t, 0.06); if (at) { f.frequency.setTargetAtTime(130 + Math.min(5, v) * 70, t, 0.08); p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; }
  }
  ambience(room: number, at: { rain?: THREE.Vector3; music: THREE.Vector3 }) {
    for (const n of this.amb) { try { (n as AudioBufferSourceNode).stop?.(); } catch { /* já parado */ } n.disconnect(); } this.amb = []; const c = this.ctx; if (this.musicAt !== at.music) { this.step = 0; } this.room = ROOMS[room] ? room : 0; this.musicAt = at.music; if (!c) return; this.soltoT = c.currentTime + 4;
    const [wet, len] = ROOMS[this.room].eco, sr = c.sampleRate, ir = c.createBuffer(2, Math.floor(sr * len), sr); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch), q = rng(11 + ch * 7 + room); let y = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; y += (q() * 2 - 1 - y) * (0.55 * Math.exp(-t * 3) + 0.08); d[i] = t < 0.004 ? 0 : y * Math.exp((-6.9 * t) / len); } } this.eco!.buffer = ir; this.ecoG!.gain.value = wet;
    // chuva só onde chove: gotas e um fundo grave e distante, longe do chiado de rádio fora de estação
    if (at.rain) { const b = c.createBuffer(1, sr * 5, sr), d = b.getChannelData(0), q = rng(61); let y = 0; for (let i = 0; i < d.length; i++) { y += (q() * 2 - 1 - y) * 0.045; d[i] = y * 0.7; } for (let k = 0; k < 420; k++) { const i0 = Math.floor(q() * (d.length - 900)), f = 900 + q() * 1700, g = q() ** 3 * 0.35; for (let i = 0; i < 800; i++) { const t = i / sr; d[i0 + i] += Math.sin(6.28318 * f * t) * g * Math.exp(-t * 190); } } const n = Math.floor(sr * 0.5); for (let i = 0; i < n; i++) { const k = i / n; d[d.length - n + i] = d[d.length - n + i] * (1 - k) + d[i] * k; } const s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.loop = true; s.loopStart = 0.5; g.gain.value = 0.28; s.connect(g).connect(this.pan(at.rain, 2)).connect(this.bus.ambiente); s.start(); this.amb.push(s, g); }
  }
  /** Corda dedilhada (Karplus-Strong): uma gravação por nota, feita na primeira vez que aparece. */
  private pluck(m: number, soft: number) {
    const k = `${m}:${soft}`, c = this.ctx!; let b = this.strings.get(k); if (b) return b; const sr = c.sampleRate, N = sr / hz(m), L = Math.floor(N), fr = N - L, len = Math.floor(sr * (m < 50 ? 1.6 : 1.3)); b = c.createBuffer(1, len, sr); const d = b.getChannelData(0), q = rng(m * 13), line = new Float32Array(L + 1); let y = 0; for (let i = 0; i <= L; i++) { y += (q() * 2 - 1 - y) * soft; line[i] = y; } let mean = 0; for (const x of line) mean += x / line.length; for (let i = 0; i <= L; i++) line[i] -= mean;
    const damp = Math.exp(-6.9 / (hz(m) * (m < 50 ? 1.9 : 1.25))); let p = 0, last = 0, mx = 0; for (let i = 0; i < len; i++) { const a = line[p], n = line[(p + 1) % (L + 1)], x = a * (1 - fr) + n * fr; d[i] = a; line[p] = (x * 0.62 + last * 0.38) * damp; last = x; p = (p + 1) % (L + 1); mx = Math.max(mx, Math.abs(d[i])); } for (let i = 0; i < len; i++) d[i] *= Math.min(1, i / 40) * Math.min(1, (len - i) / (sr * 0.12)) / (mx || 1); this.strings.set(k, b); return b;
  }
  /** Música original, tocada nota a nota numa caixinha do salão. Também cuida dos barulhos soltos. */
  music() {
    const c = this.ctx; if (!c) return; if (this.soltoT && c.currentTime > this.soltoT) { const l = ROOMS[this.room].soltos, [n, g, r] = l[Math.floor(Math.random() * l.length)], a = Math.random() * 6.28; this.soltoT = c.currentTime + 7 + Math.random() * 16; this.play(n, { x: Math.cos(a) * 4.5, y: n === 'passarinho' ? 5 : 1.1, z: Math.sin(a) * 4 }, g * 3, r, 'ambiente', 9000); }
    if (!this.musicOn || db.set.vol.musica <= 0 || !this.musicAt) return; const S = STYLES[this.room] ?? STYLES[0], len = 60 / S.bpm / 4; if (this.musicT < c.currentTime) this.musicT = c.currentTime + 0.1;
    while (this.musicT < c.currentTime + 0.6) {
      const st = this.step % 16, bar = Math.floor(this.step / 16), t = this.musicT + (st % 2 ? len * S.swing : 0), ch = S.chords[bar % S.chords.length], part = Math.floor(bar / S.chords.length);
      for (const [i, m] of S.bass[bar % S.bass.length].entries()) if (m && i === st) this.note(ch[0] + (m === 9 ? 0 : m === 5 ? 7 : m === 8 ? 12 : m), 0.55, t, S.bassTone, len * 3.4);
      if (S.comp[bar % S.comp.length][st] === 'x') for (let k = 1; k < ch.length; k++) this.note(ch[k], 0.17, t + k * S.strum, S.tone, len * S.hold);
      const mel = part % 4 === 3 ? undefined : S.melody[(bar + (part % 2) * 4) % S.melody.length]; for (const [i, m, d] of mel ?? []) if (i === st) this.note(m, 0.26, t, S.lead, len * d);
      if (S.drum) { if (S.drum[0][st] === 'x') this.beat(true, t); if (S.drum[1][st] === 'x') this.beat(false, t); }
      this.musicT += len; this.step++;
    }
  }
  private note(m: number, g: number, t: number, tone: string, d: number) {
    const c = this.ctx!, e = c.createGain(), out = this.mus();
    if (tone === 'violao' || tone === 'baixo') { const s = c.createBufferSource(); s.buffer = this.pluck(m, tone === 'baixo' ? 0.14 : 0.26); e.gain.setValueAtTime(g, t); e.gain.setValueAtTime(g, t + d); e.gain.exponentialRampToValueAtTime(0.0008, t + d + 0.16); s.connect(e).connect(out); s.start(t); s.stop(t + d + 0.2); return; }
    // piano elétrico: seno com um pouco de brilho que some antes da nota
    const o = c.createOscillator(), h = c.createOscillator(), hg = c.createGain(); o.frequency.value = h.frequency.value = hz(m); h.frequency.value *= tone === 'orgao' ? 2 : 4; hg.gain.setValueAtTime(tone === 'orgao' ? 0.4 : 0.22, t); if (tone !== 'orgao') hg.gain.exponentialRampToValueAtTime(0.002, t + 0.25); e.gain.setValueAtTime(0.0001, t); e.gain.exponentialRampToValueAtTime(g, t + 0.012); e.gain.setTargetAtTime(g * (tone === 'orgao' ? 0.75 : 0.25), t + 0.02, d * 0.45); e.gain.setTargetAtTime(0.0001, t + d, 0.05); o.connect(e); h.connect(hg).connect(e); e.connect(out); for (const x of [o, h]) { x.start(t); x.stop(t + d + 0.35); }
  }
  /** Marcação grave e aro: dois toques com altura definida, sem prato nem chocalho. */
  private beat(low: boolean, t: number) { const c = this.ctx!, o = c.createOscillator(), e = c.createGain(); o.frequency.setValueAtTime(low ? 105 : 830, t); o.frequency.exponentialRampToValueAtTime(low ? 52 : 610, t + (low ? 0.09 : 0.02)); e.gain.setValueAtTime(low ? 0.5 : 0.10, t); e.gain.exponentialRampToValueAtTime(0.0008, t + (low ? 0.22 : 0.045)); o.connect(e).connect(this.mus()); o.start(t); o.stop(t + 0.25); }
  private mb: GainNode | null = null; private mbAt: THREE.Vector3 | null = null; private mbOut: AudioNode | null = null;
  /** Alto-falante pequeno: corta o subgrave e arredonda o agudo. */
  private mus() {
    if (this.mb && this.mbAt === this.musicAt) return this.mb; this.mb?.disconnect(); this.mbOut?.disconnect(); const c = this.ctx!, hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), p = this.pan(this.musicAt!, 2.4); hp.type = 'highpass'; hp.frequency.value = 70; lp.type = 'lowpass'; lp.frequency.value = 2600; lp.Q.value = 0.4;
    this.mb = c.createGain(); this.mb.gain.value = 0.62; this.mb.connect(hp).connect(lp).connect(p).connect(this.bus.musica); this.mbAt = this.musicAt; this.mbOut = p; return this.mb;
  }
}
export const sound = new Sound();
