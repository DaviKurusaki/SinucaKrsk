/** Leitura da tacada no celular. Recebe aceleração (sensor) ou posição (dedo) ao longo do taco e devolve recuo e batida. */
export interface Leitura { /** Recuo aproximado, em metros. */ pull: number; /** Força de 0 a 1, só no instante da batida. */ hit: number | null }
/** Velocidade da mão que vale força máxima, em m/s. */
export const FULL = 2.6;
export class Gesto {
  v = 0; pull = 0.05; private peak = 0; private last = 0; private dead = 0; private back = 0; private y: number | null = null; gain = 1;
  reset() { this.v = this.peak = this.back = 0; this.pull = 0.05; this.last = 0; this.y = null; }
  force(v: number) { return Math.min(1, Math.max(0.03, Math.pow((v * this.gain) / FULL, 1.15))); }
  /** `a`: aceleração para a frente em m/s², já sem a gravidade; `t` em ms. */
  accel(a: number, t: number): Leitura {
    const dt = this.last ? Math.min(0.05, Math.max(0, (t - this.last) / 1000)) : 0; this.last = t; if (!Number.isFinite(a) || !dt) return { pull: this.pull, hit: null };
    // o vazamento apaga o erro que a soma da aceleração acumula com a mão parada
    this.v = (this.v + (Math.abs(a) < 0.35 ? 0 : a) * dt) * Math.exp(-dt / 0.55); return this.step(dt, t, a < -3);
  }
  /** `y`: posição do dedo para a frente, em metros. */
  touch(y: number, t: number): Leitura { const dt = this.last ? (t - this.last) / 1000 : 0; if (this.y === null || dt <= 0) { this.y ??= y; this.last ||= t; return { pull: this.pull, hit: null }; } if (dt < 0.004) return { pull: this.pull, hit: null }; const v = (y - this.y) / dt; this.y = y; this.last = t; this.v += (v - this.v) * (1 - Math.exp(-dt / 0.025)); return this.step(dt, t, false); }
  private step(dt: number, t: number, brake: boolean): Leitura {
    this.pull = Math.min(0.3, Math.max(0, this.pull - this.v * dt)); if (this.v < -0.12) this.back = Math.min(0.4, this.back - this.v * dt);
    if (this.v > this.peak) this.peak = this.v;
    // bate quando a mão que vinha para a frente começa a frear; sem recuo antes, só um avanço bem decidido conta
    const need = this.back > 0.03 ? 0.4 : 0.9;
    if (this.peak > need && t > this.dead && (this.v < this.peak * 0.86 || brake || this.pull <= 0)) { const hit = this.force(this.peak); this.dead = t + 900; this.v = this.peak = this.back = 0; this.pull = 0.05; return { pull: 0, hit }; }
    if (this.v < 0) this.peak = 0; return { pull: this.pull, hit: null };
  }
}
/** Une dois aparelhos: usa a ligação direta quando ela existe e o servidor de salas no resto do tempo. */
export class Elo {
  private pc: RTCPeerConnection | null = null; private ch: RTCDataChannel | null = null; private wait: RTCIceCandidateInit[] = []; private relay: (d: string) => void; private on: (m: Record<string, unknown>) => void; private caller: boolean;
  constructor(caller: boolean, relay: (d: string) => void, on: (m: Record<string, unknown>) => void) { this.caller = caller; this.relay = relay; this.on = on; }
  get direct() { return this.ch?.readyState === 'open'; }
  send(m: object) { const s = JSON.stringify(m); if (this.direct) { try { this.ch!.send(s); return; } catch { /* cai para o servidor */ } } this.relay(s); }
  private signal(m: object) { this.relay(JSON.stringify(m)); }
  private open() { this.close(); if (typeof RTCPeerConnection === 'undefined') return null; const pc = (this.pc = new RTCPeerConnection({ iceServers: [] })); pc.onicecandidate = (e) => { if (e.candidate) this.signal({ ice: e.candidate.toJSON() }); }; return pc; }
  private bind(c: RTCDataChannel) { this.ch = c; c.onmessage = (e) => this.read(String(e.data)); }
  async call() { const pc = this.open(); if (!pc || !this.caller) return; try { this.bind(pc.createDataChannel('taco')); await pc.setLocalDescription(await pc.createOffer()); this.signal({ sdp: pc.localDescription!.sdp, kind: 'offer' }); } catch { this.close(); } }
  /** Entrada única: recados da ligação direta e do servidor passam por aqui. */
  read(s: string) {
    let m: Record<string, unknown>; try { m = JSON.parse(s) as Record<string, unknown>; } catch { return; } if (!m || typeof m !== 'object' || Array.isArray(m)) return;
    if (typeof m.sdp === 'string') return void this.sdp(m.sdp, m.kind === 'offer'); if (m.ice && typeof m.ice === 'object') { const c = m.ice as RTCIceCandidateInit; if (this.pc?.remoteDescription) void this.pc.addIceCandidate(c).catch(() => {}); else if (this.wait.length < 30) this.wait.push(c); return; } this.on(m);
  }
  private async sdp(sdp: string, offer: boolean) { try { if (offer) { if (this.caller) return; const w = this.wait; const pc = this.open(); if (!pc) return; this.wait = w; pc.ondatachannel = (e) => this.bind(e.channel); await pc.setRemoteDescription({ type: 'offer', sdp }); await pc.setLocalDescription(await pc.createAnswer()); this.signal({ sdp: pc.localDescription!.sdp, kind: 'answer' }); } else if (this.caller && this.pc) await this.pc.setRemoteDescription({ type: 'answer', sdp }); for (const c of this.wait.splice(0)) void this.pc?.addIceCandidate(c).catch(() => {}); } catch { /* segue pelo servidor */ } }
  close() { this.ch?.close(); this.pc?.close(); this.ch = this.pc = null; this.wait = []; }
}
