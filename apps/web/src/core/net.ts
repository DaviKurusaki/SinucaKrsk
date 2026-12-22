import { PROTOCOL, encodeClient, type Look, type ServerMsg } from '@krsk/protocol';
export type NetState = 'fora' | 'conectando' | 'online' | 'reconectando' | 'falhou';
const TK = 'sinucakrsk-sessao';
/** Precedência: ?ws= (só em localhost) > ajuste manual > config.json publicado > VITE_WS_URL > localhost em desenvolvimento. */
export function checkWs(u: unknown): string | null {
  if (typeof u !== 'string' || !u.trim()) return null;
  try { const p = new URL(u.trim().replace(/^https:/i, 'wss:')); const loc = ['localhost', '127.0.0.1'].includes(p.hostname); if (p.protocol !== 'wss:' && !(p.protocol === 'ws:' && loc)) return null; if (p.username || p.password) return null; if (p.pathname === '/') p.pathname = '/ws'; return p.toString(); } catch { return null; }
}
export async function serverUrl(manual: string): Promise<string | null> {
  const loc = ['localhost', '127.0.0.1'].includes(location.hostname), q = loc ? checkWs(new URLSearchParams(location.search).get('ws')) : null;
  if (q) return q; const m = checkWs(manual); if (m) return m;
  try { const r = await fetch('/config.json', { cache: 'no-store' }); if (r.ok) { const c = checkWs(((await r.json()) as { wsUrl?: string }).wsUrl); if (c) return c; } } catch { /* sem config.json */ }
  return checkWs(import.meta.env.VITE_WS_URL) ?? (import.meta.env.DEV ? 'ws://localhost:8787/ws' : null);
}
export class Net {
  state: NetState = 'fora'; ws: WebSocket | null = null; rtt = 0; jitter = 0; offset = 0; bytesIn = 0; bytesOut = 0; rateIn = 0; rateOut = 0; private lastIn = 0; private lastOut = 0; private tries = 0; private wanted = false; private url = ''; private timer = 0; look!: Look; why = '';
  on: (m: ServerMsg) => void = () => {}; onState: (s: NetState) => void = () => {};
  constructor() { setInterval(() => { this.rateIn = this.bytesIn - this.lastIn; this.rateOut = this.bytesOut - this.lastOut; this.lastIn = this.bytesIn; this.lastOut = this.bytesOut; }, 1000); setInterval(() => { if (this.state === 'online') this.send('ping', { at: performance.now(), rtt: this.rtt }); }, 2000); addEventListener('online', () => { if (this.state === 'reconectando') { clearTimeout(this.timer); this.open(); } }); }
  private set(s: NetState) { this.state = s; this.onState(s); }
  connect(url: string, look: Look): Promise<boolean> {
    this.look = look; if (this.state === 'online' && this.url === url) return Promise.resolve(true);
    this.url = url; this.wanted = true; this.tries = 0; this.set('conectando'); this.open();
    // Servidores gratuitos podem levar cerca de um minuto para acordar.
    return new Promise((ok) => { const t0 = Date.now(), i = setInterval(() => { if (this.state === 'online') { clearInterval(i); ok(true); } else if (!this.wanted || Date.now() - t0 > 75000) { clearInterval(i); this.wanted = false; this.set('falhou'); ok(false); } }, 100); });
  }
  private open() {
    try { this.ws = new WebSocket(this.url); } catch { this.set('falhou'); return; }
    const w = this.ws; w.onopen = () => { let token: string | undefined; try { token = sessionStorage.getItem(TK) ?? undefined; } catch { /* sem armazenamento */ } this.send('hello', { v: PROTOCOL, look: this.look, token }); };
    w.onmessage = (e) => {
      const s = String(e.data); this.bytesIn += s.length; let m: ServerMsg; try { m = JSON.parse(s) as ServerMsg; } catch { return; }
      if (m.t === 'welcome') { try { sessionStorage.setItem(TK, m.token); } catch { /* sem armazenamento */ } this.tries = 0; this.set('online'); this.send('ping', { at: performance.now() }); }
      if (m.t === 'pong') { const r = performance.now() - m.at; this.jitter = this.jitter * 0.8 + Math.abs(r - this.rtt) * 0.2; this.rtt = this.rtt ? this.rtt * 0.7 + r * 0.3 : r; this.offset = m.now + r / 2 - Date.now(); return; }
      this.on(m);
    };
    w.onclose = (e) => { if (this.ws !== w) return; this.why = e.code === 1012 ? 'reinicio' : e.code === 4009 ? 'outra' : ''; if (!this.wanted || e.code === 4009 || e.code === 4003) { this.wanted = false; this.set(e.code === 4009 ? 'falhou' : 'fora'); return; } if (this.state === 'online') this.set('reconectando'); const d = Math.min(12000, 500 * 1.8 ** this.tries++) * (0.8 + Math.random() * 0.4); this.timer = window.setTimeout(() => { if (this.wanted) this.open(); }, d); };
  }
  send(t: Parameters<typeof encodeClient>[0], d: object = {}) { if (this.ws?.readyState !== 1) return false; const s = encodeClient(t, d); this.bytesOut += s.length; this.ws.send(s); return true; }
  close() { this.wanted = false; clearTimeout(this.timer); this.ws?.close(); this.ws = null; try { sessionStorage.removeItem(TK); } catch { /* sem armazenamento */ } this.set('fora'); }
  drop() { this.ws?.close(); }
}
export const net = new Net();
