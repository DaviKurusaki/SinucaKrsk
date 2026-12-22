/** Áudio espacial sintetizado: cada fonte tem posição, ganho e timbre conforme a velocidade do contato. */
import type * as THREE from 'three';
import { rng } from '@krsk/physics';
import { db } from './store.ts';
type Cat = 'bolas' | 'ambiente' | 'passos' | 'musica';
export class Sound {
  ctx: AudioContext | null = null; private bus: Record<string, GainNode> = {}; private buf: Record<string, AudioBuffer[]> = {}; private noise!: AudioBuffer; private live = 0; private amb: AudioNode[] = []; private musicT = 0; private bar = 0; musicOn = true; private musicAt: THREE.Vector3 | null = null; caption: (s: string) => void = () => {};
  /** Navegadores só liberam áudio após um gesto. */
  unlock() {
    if (this.ctx) { void this.ctx.resume(); return; }
    try { this.ctx = new AudioContext(); } catch { return; }
    const c = this.ctx, comp = c.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.attack.value = 0.002; comp.connect(c.destination);
    this.bus.geral = c.createGain(); this.bus.geral.connect(comp); for (const k of ['bolas', 'ambiente', 'passos', 'musica']) { this.bus[k] = c.createGain(); this.bus[k].connect(this.bus.geral); }
    this.volumes(); const sr = c.sampleRate, r = rng(77);
    this.noise = c.createBuffer(1, sr * 2, sr); const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = r() * 2 - 1;
    const make = (n: string, len: number, f: (t: number, i: number, q: () => number, v: number) => number, vars = 3) => { this.buf[n] = Array.from({ length: vars }, (_, k) => { const b = c.createBuffer(1, Math.floor(sr * len), sr), d = b.getChannelData(0), q = rng(k * 91 + n.length * 7), v = 1 + (k - 1) * 0.035; let mx = 0; for (let i = 0; i < d.length; i++) { d[i] = f(i / sr, i, q, v); mx = Math.max(mx, Math.abs(d[i])); } for (let i = 0; i < d.length; i++) d[i] /= mx || 1; return b; }); };
    const S = (f: number, t: number) => Math.sin(6.28318 * f * t), E = (t: number, k: number) => Math.exp(-t * k);
    make('bola', 0.09, (t, _i, q, v) => S(3150 * v, t) * E(t, 95) + 0.75 * S(5230 * v, t) * E(t, 130) + 0.5 * S(7900 * v, t) * E(t, 190) + 0.35 * S(1450 * v, t) * E(t, 70) + (q() * 2 - 1) * E(t, 900) * 0.8);
    make('sola', 0.12, (t, _i, q, v) => S(410 * v, t) * E(t, 55) + 0.6 * S(980 * v, t) * E(t, 80) + 0.4 * S(2300 * v, t) * E(t, 160) + (q() * 2 - 1) * E(t, 420) * 0.7);
    make('borracha', 0.2, (t, _i, q, v) => S((125 - 90 * t) * v, t) * E(t, 26) + 0.5 * S(265 * v, t) * E(t, 42) + (q() * 2 - 1) * E(t, 150) * 0.25);
    let lp = 0; make('couro', 0.35, (t, _i, q, v) => { lp += ((q() * 2 - 1) - lp) * 0.12; return S(92 * v, t) * E(t, 17) + lp * E(t, 13) * 1.6 + 0.35 * S(620, Math.max(0, t - 0.09)) * (t > 0.09 ? E(t - 0.09, 70) : 0); });
    lp = 0; make('trilho', 1.5, (t, _i, q) => { lp += ((q() * 2 - 1) - lp) * 0.06; const e = Math.min(1, t * 5) * (t < 1.15 ? 1 : E(t - 1.15, 12)); return lp * e * (0.7 + 0.3 * S(17 + t * 9, t)) + (t > 1.12 ? S(2600, t) * E(t - 1.12, 80) * 0.5 : 0); }, 2);
    make('porta', 0.4, (t, _i, q, v) => S(70 * v, t) * E(t, 18) + (q() * 2 - 1) * E(t, 60) * 0.35 + S(310 * v, Math.max(0, t - 0.06)) * (t > 0.06 ? E(t - 0.06, 40) : 0) * 0.3, 2);
    make('vidro', 0.35, (t, _i, q, v) => S(2150 * v, t) * E(t, 20) + 0.6 * S(3480 * v, t) * E(t, 28) + 0.4 * S(640 * v, t) * E(t, 45) + (q() * 2 - 1) * E(t, 500) * 0.4, 3);
    make('tampa', 0.7, (t, _i, q) => (t < 0.02 ? (q() * 2 - 1) : 0) + (q() * 2 - 1) * Math.min(1, t * 60) * E(t, 7) * 0.45 + S(1900, t) * E(t, 70) * 0.5, 2);
    make('gole', 0.24, (t, _i, q, v) => S((190 + 520 * t) * v, t) * Math.min(1, t * 30) * E(t, 17) + (q() * 2 - 1) * E(t, 45) * 0.06, 3);
    make('giz', 0.75, (t, _i, q) => { const s = Math.abs(Math.sin(t * 13)); return (q() * 2 - 1) * s * s * Math.min(1, t * 20) * E(Math.max(0, t - 0.6), 25) * (0.6 + 0.4 * S(3900, t)); }, 2);
    lp = 0; make('passo', 0.16, (t, _i, q, v) => { lp += ((q() * 2 - 1) - lp) * 0.22; return S(88 * v, t) * E(t, 45) + lp * E(t, 38) * 1.5; }, 4);
    make('falha', 0.16, (t, _i, q) => S(1700 - 5000 * t, t) * E(t, 40) + (q() * 2 - 1) * E(t, 70) * 0.7, 1);
    make('brinde', 1.1, (t, _i, q, v) => S(2480 * v, t) * E(t, 5) + 0.7 * S(3710 * v, t) * E(t, 7) + 0.45 * S(5930 * v, t) * E(t, 11) + 0.5 * S(2610 * v, Math.max(0, t - 0.05)) * (t > 0.05 ? E(t - 0.05, 6) : 0) + (q() * 2 - 1) * E(t, 420) * 0.6, 3);
    let hp = 0; make('chiado', 1.5, (t, _i, q) => { const w = q() * 2 - 1, d = w - hp; hp = w; return d * Math.min(1, t * 8) * E(t, 1.9) * (0.55 + 0.45 * Math.abs(S(3.1, t))) + (q() > 0.9985 ? (q() * 2 - 1) * 3 * E(t, 1) : 0); }, 3);
    make('mastiga', 0.5, (t, _i, q) => { const p = (t * 5) % 1; return (q() * 2 - 1) * Math.exp(-p * 9) * E(t, 3) * (0.6 + 0.4 * S(240, t)); }, 3);
    make('sino', 0.9, (t) => S(1320, t) * E(t, 6) + 0.5 * S(1980, t) * E(t, 8) + 0.2 * S(3960, t) * E(t, 16), 1);
    make('palma', 0.06, (t, _i, q) => (q() * 2 - 1) * E(t, 90) + S(1100, t) * E(t, 120) * 0.4, 4);
  }
  volumes() { if (!this.ctx) return; for (const [k, v] of Object.entries(db.set.vol)) if (this.bus[k]) this.bus[k].gain.value = v; }
  listen(p: THREE.Vector3, f: THREE.Vector3) { const l = this.ctx?.listener; if (!l) return; if (l.positionX) { l.positionX.value = p.x; l.positionY.value = p.y; l.positionZ.value = p.z; l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z; } else { l.setPosition(p.x, p.y, p.z); l.setOrientation(f.x, f.y, f.z, 0, 1, 0); } }
  private pan(at: { x: number; y: number; z: number }, ref = 1.2) { const p = this.ctx!.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = ref; p.rolloffFactor = 1.1; p.positionX.value = at.x; p.positionY.value = at.y; p.positionZ.value = at.z; return p; }
  play(n: string, at: { x: number; y: number; z: number } | null, gain = 1, rate = 1, cat: Cat = 'bolas', bright = 20000, delay = 0) {
    const c = this.ctx; if (!c || !this.buf[n] || gain < 0.004 || this.live > 28) return;
    const s = c.createBufferSource(), g = c.createGain(), f = c.createBiquadFilter(); s.buffer = this.buf[n][Math.floor(Math.random() * this.buf[n].length)]; s.playbackRate.value = rate * (0.985 + Math.random() * 0.03); g.gain.value = gain; f.type = 'lowpass'; f.frequency.value = bright; s.connect(f).connect(g);
    if (at) g.connect(this.pan(at)).connect(this.bus[cat]); else g.connect(this.bus[cat]); this.live++; s.onended = () => { this.live--; }; s.start(c.currentTime + delay);
  }
  /** Impactos do mesmo instante viram poucas vozes, para a abertura não saturar. */
  private recent: number[] = [];
  impact(kind: 'bola' | 'borracha' | 'couro' | 'sola' | 'falha', at: { x: number; y: number; z: number }, v: number) {
    if (!this.ctx) return; const now = this.ctx.currentTime; this.recent = this.recent.filter((t) => now - t < 0.05); const n = this.recent.length; if (n > 7) return; this.recent.push(now);
    const g = Math.min(1, Math.pow(v / (kind === 'bola' ? 4.5 : 5), 0.75)) / (1 + n * 0.35); this.play(kind, at, g * (kind === 'bola' ? 0.9 : 1), 0.94 + Math.min(0.12, v * 0.02), 'bolas', 1800 + Math.min(1, v / 3) * 16000);
  }
  ambience(room: number, at: { rain?: THREE.Vector3; music: THREE.Vector3 }) {
    for (const n of this.amb) { try { (n as AudioBufferSourceNode).stop?.(); } catch { /* já parado */ } n.disconnect(); } this.amb = []; const c = this.ctx; if (!c) return; this.musicAt = at.music;
    const loop = (type: BiquadFilterType, freq: number, q: number, gain: number, p: { x: number; y: number; z: number } | null) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain; s.connect(f).connect(g); if (p) g.connect(this.pan(p, 2)).connect(this.bus.ambiente); else g.connect(this.bus.ambiente); s.start(); this.amb.push(s, g); };
    loop('lowpass', room === 1 ? 160 : 230, 0.4, 0.05, null); if (at.rain) { loop('bandpass', 2600, 0.5, 0.20, at.rain); loop('highpass', 6000, 0.4, 0.05, at.rain); } if (room === 0) loop('bandpass', 118, 9, 0.35, { x: 1.35, y: 1, z: -4 });
  }
  /** Música original gerada na hora: violão em bossa lenta, baixo e escovinha. */
  music() {
    const c = this.ctx; if (!c || !this.musicOn || db.set.vol.musica <= 0 || !this.musicAt) return; const beat = 60 / 104;
    if (this.musicT < c.currentTime) this.musicT = c.currentTime + 0.1;
    while (this.musicT < c.currentTime + 0.6) {
      const ch = [[45, 60, 64, 67, 71], [50, 60, 65, 69, 72], [43, 59, 62, 65, 69], [48, 59, 62, 64, 67], [41, 57, 60, 64, 67], [47, 57, 62, 65, 68], [40, 56, 59, 62, 68], [45, 55, 60, 64, 71]][Math.floor(this.bar / 8) % 8], st = this.bar % 8, t = this.musicT, hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
      const pl = (m: number, g: number, d: number, type: OscillatorType = 'triangle') => { const o = c.createOscillator(), e = c.createGain(), f = c.createBiquadFilter(); o.type = type; o.frequency.value = hz(m); f.type = 'lowpass'; f.frequency.setValueAtTime(2400, t); f.frequency.exponentialRampToValueAtTime(500, t + d); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(g, t + 0.008); e.gain.exponentialRampToValueAtTime(0.0008, t + d); o.connect(f).connect(e).connect(this.mus()); o.start(t); o.stop(t + d + 0.05); };
      if (st % 4 === 0) pl(ch[0] - (st ? 5 : 0), 0.20, 0.7, 'sine'); if ([0, 3, 6].includes(st) || (st === 5 && this.bar % 16 > 8)) for (let k = 1; k < 5; k++) pl(ch[k], 0.05, 0.42); if (st % 2) this.play('giz', this.musicAt, 0.03, 2.6, 'musica'); if ((this.bar * 7919) % 11 < 3) pl(ch[1 + ((this.bar * 31) % 4)] + 12, 0.045, 0.6);
      this.musicT += (beat / 2) * (st % 2 ? 0.92 : 1.08); this.bar++;
    }
  }
  private mb: GainNode | null = null; private mbAt: THREE.Vector3 | null = null;
  private mus() { if (this.mb && this.mbAt === this.musicAt) return this.mb; this.mb?.disconnect(); this.mb = this.ctx!.createGain(); this.mb.connect(this.pan(this.musicAt!, 2.4)).connect(this.bus.musica); this.mbAt = this.musicAt; return this.mb; }
}
export const sound = new Sound();
