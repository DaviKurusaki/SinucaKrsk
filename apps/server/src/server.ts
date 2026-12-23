import { createServer, type IncomingMessage } from 'node:http';
import { WebSocketServer, type WebSocket } from 'ws';
import { DEFAULT_LOOK, MAX_MSG, PROTOCOL, parseClient, parseLook, type RoomListItem, type ServerMsg } from '@krsk/protocol';
import { Room, newCode, newToken, type Client, type RoomCfg } from './room.ts';
import { memoryStore, type Store } from './store.ts';

export interface ServerOpts { port: number; host?: string; origins?: string[]; graceMs?: number; tickMs?: number; rackDelay?: number; store?: Store; quiet?: boolean; maxRooms?: number; perIp?: number }
/** `code` e `phone`: celular emprestado como taco a esta pessoa. */
interface Conn extends Client { ws: WebSocket | null; goneAt: number; code?: string; phone?: { send(m: ServerMsg): void; close(): void } | null }

class Bucket { private n: number; private t = Date.now(); private cap: number; private rate: number; constructor(cap: number, rate: number) { this.cap = this.n = cap; this.rate = rate; } take() { const now = Date.now(); this.n = Math.min(this.cap, this.n + ((now - this.t) / 1000) * this.rate); this.t = now; if (this.n < 1) return false; this.n--; return true; } }

export async function startServer(o: ServerOpts) {
  const grace = o.graceMs ?? 60000, rooms = new Map<string, Room>(), sessions = new Map<string, Conn>(), ips = new Map<string, number>(), tries = new Map<string, Bucket>(), tacos = new Map<string, Conn>();
  const untaco = (c: Conn) => { if (c.code) tacos.delete(c.code); c.code = undefined; const p = c.phone; c.phone = null; p?.close(); };
  const log = (x: object) => { if (!o.quiet) console.log(JSON.stringify({ hora: new Date().toISOString(), ...x })); };
  const cfg: RoomCfg = { graceMs: grace, tickMs: o.tickMs ?? 40, rackDelay: o.rackDelay ?? 7000, store: o.store ?? memoryStore, log, closed: (r) => rooms.delete(r.code) };
  const boot = Date.now();
  const http = createServer((q, r) => {
    if (q.url === '/health') { r.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify({ ok: true, versao: PROTOCOL, salas: rooms.size, conexoes: wss.clients.size, segundos: Math.round((Date.now() - boot) / 1000) })); return; }
    r.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); r.end('SinucaKrsk: use /health ou /ws');
  });
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/;
  const okOrigin = (x?: string) => !!x && (o.origins?.length ? o.origins.includes(x) : local.test(x));
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MSG });
  const ipOf = (q: IncomingMessage) => String(q.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || q.socket.remoteAddress || '?';
  http.on('upgrade', (q, s, h) => {
    const ip = ipOf(q), deny = (c: string) => { s.write(`HTTP/1.1 ${c}\r\nConnection: close\r\n\r\n`); s.destroy(); };
    if (q.url?.split('?')[0] !== '/ws') return deny('404 Not Found');
    if (!okOrigin(q.headers.origin)) { log({ ev: 'origem_recusada', origem: String(q.headers.origin).slice(0, 80) }); return deny('403 Forbidden'); }
    if ((ips.get(ip) ?? 0) >= (o.perIp ?? 24)) return deny('429 Too Many Requests');
    wss.handleUpgrade(q, s, h, (ws) => accept(ws, ip));
  });
  const list = (): RoomListItem[] => [...rooms.values()].filter((r) => r.settings.isPublic).slice(0, 50).map((r) => ({ code: r.code, mode: r.settings.mode, players: r.players.length, seats: r.seats, specs: r.members.length - r.players.length, locked: !!r.settings.password, phase: r.phase, host: r.host?.look.name ?? '', room: r.settings.room }));

  function accept(ws: WebSocket, ip: string) {
    ips.set(ip, (ips.get(ip) ?? 0) + 1);
    const flow = new Bucket(90, 45), chat = new Bucket(5, 0.5), join = tries.get(ip) ?? new Bucket(20, 0.33);
    tries.set(ip, join);
    let ph: Conn | null = null, c: Conn | null = null, bad = 0, alive = true;
    const send = (m: ServerMsg) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m)); };
    const err = (code: string, msg: string) => send({ t: 'err', code, msg });
    const beat = setInterval(() => { if (!alive) return ws.terminate(); alive = false; ws.ping(); }, 15000);
    ws.on('pong', () => { alive = true; });
    const helloBy = setTimeout(() => { if (!c && !ph) ws.close(4001, 'sem identificação'); }, 8000);
    ws.on('message', (data, bin) => {
      const raw = data.toString();
      if (!flow.take()) { if (++bad > 60) ws.close(4008, 'mensagens demais'); return; }
      const m = bin ? null : parseClient(raw);
      if (!m) { if (++bad > 20) ws.close(4002, 'mensagens inválidas'); return err('formato', 'Mensagem inválida.'); }
      if (m.t === 'ping') { if (c && m.rtt !== undefined) c.ping = Math.round(m.rtt); return send({ t: 'pong', at: m.at, now: Date.now() }); }
      if (m.t === 'parear') {
        if (c || ph) return; if (m.v !== PROTOCOL) { err('versao', 'Atualize a página do celular e a do PC.'); return ws.close(4003, 'versão'); }
        if (!join.take()) return err('limite', 'Muitas tentativas. Espere um pouco.');
        const o = tacos.get(m.code.toUpperCase()); if (!o) return err('nao_encontrada', 'Código não encontrado. Gere outro na tela do PC.');
        clearTimeout(helloBy); o.phone?.close(); ph = o; o.phone = { send, close: () => ws.close(4010, 'pareamento encerrado') };
        send({ t: 'taco', code: o.code!, on: true }); return o.send(JSON.stringify({ t: 'taco', code: o.code!, on: true } satisfies ServerMsg));
      }
      if (ph) { if (m.t === 'tk') ph.send(JSON.stringify({ t: 'tk', d: m.d } satisfies ServerMsg)); return; }
      if (m.t === 'hello') {
        if (c) return;
        if (m.v !== PROTOCOL) { err('versao', 'Atualize a página: há uma versão nova do jogo.'); return ws.close(4003, 'versão'); }
        const look = parseLook(m.look) ?? DEFAULT_LOOK, old = m.token ? sessions.get(m.token) : undefined;
        if (old) { const prev = old.ws; old.ws = null; if (prev) prev.close(4009, 'aberto em outra aba'); c = old; c.look = look; } else c = { token: newToken(), look, room: null, ws, goneAt: 0, online: true, ping: 0, send: () => {}, buffered: () => 0 };
        const me = c;
        Object.assign(me, { ws, online: true, goneAt: 0, send: (s: string) => { if (me.ws === ws && ws.readyState === ws.OPEN) ws.send(s); }, buffered: () => ws.bufferedAmount });
        sessions.set(me.token, me); clearTimeout(helloBy);
        send({ t: 'welcome', v: PROTOCOL, token: me.token });
        if (me.room) me.room.resume(me); else if (m.token) err('sem_sala', old ? 'A sala não existe mais.' : 'O servidor reiniciou ou a sessão expirou. A sala foi perdida.');
        return;
      }
      if (!c) return err('sessao', 'Identifique-se primeiro.');
      if (m.t === 'taco') { if (!m.on) return untaco(c); if (!c.code) { do c.code = newCode(); while (tacos.has(c.code)); tacos.set(c.code, c); } return send({ t: 'taco', code: c.code, on: !!c.phone }); }
      if (m.t === 'tk') { c.phone?.send({ t: 'tk', d: m.d }); return; }
      if (m.t === 'list') return send({ t: 'rooms', rooms: list() });
      if (m.t === 'leave') { c.room?.leave(c); return send({ t: 'left', why: '' }); }
      if (m.t === 'create' || m.t === 'join') {
        if (!join.take()) return err('limite', 'Muitas tentativas. Espere um pouco.');
        if (m.t === 'create') {
          if (rooms.size >= (o.maxRooms ?? 300)) return err('lotado', 'O servidor está cheio. Tente mais tarde.');
          c.room?.leave(c);
          const r = new Room(m.settings, c, cfg); rooms.set(r.code, r); r.join(c, m.settings.password, false); log({ ev: 'sala_criada', modo: m.settings.mode });
          return;
        }
        const r = rooms.get(m.code.toUpperCase());
        if (!r) return err('nao_encontrada', 'Sala não encontrada. Confira o código ou peça outro convite.');
        if (c.room === r) return r.resume(c);
        c.room?.leave(c);
        const e = r.join(c, m.password, !!m.spec);
        return e ? err(e.startsWith('Senha') ? 'senha' : 'cheia', e) : undefined;
      }
      if (m.t === 'look' && !c.room) { c.look = parseLook(m.look) ?? c.look; return; }
      if (m.t === 'look') { const l = parseLook(m.look); if (!l) return; m.look = l; }
      if ((m.t === 'chat' || m.t === 'quick') && !chat.take()) return err('limite', 'Calma no chat.');
      if (!c.room) return err('sem_sala', 'Entre em uma sala primeiro.');
      c.room.handle(c, m, raw.length);
    });
    ws.on('close', () => {
      clearInterval(beat); clearTimeout(helloBy); ips.set(ip, Math.max(0, (ips.get(ip) ?? 1) - 1));
      if (ph && ph.phone?.send === send) { ph.phone = null; if (ph.code) ph.send(JSON.stringify({ t: 'taco', code: ph.code, on: false } satisfies ServerMsg)); }
      if (c && c.ws === ws) { c.ws = null; c.online = false; c.goneAt = Date.now(); c.room?.dropped(c); }
    });
    ws.on('error', () => ws.terminate());
  }
  const sweep = setInterval(() => { const now = Date.now(); for (const [k, s] of sessions) if (!s.online && !s.room && now - s.goneAt > grace) { untaco(s); sessions.delete(k); } if (tries.size > 5000) tries.clear(); for (const [k, n] of ips) if (!n) ips.delete(k); }, 10000);
  await new Promise<void>((ok) => http.listen(o.port, o.host ?? '0.0.0.0', ok));
  const port = (http.address() as { port: number }).port;
  log({ ev: 'pronto', porta: port, persistencia: cfg.store.kind, origens: o.origins?.length ? o.origins : 'somente localhost' });
  return {
    port, rooms,
    async close() { clearInterval(sweep); for (const w of wss.clients) w.close(1012, 'servidor reiniciando'); for (const r of [...rooms.values()]) r.close(); await new Promise<void>((ok) => { setTimeout(() => { for (const w of wss.clients) w.terminate(); http.close(() => ok()); http.closeAllConnections(); }, 100); }); },
  };
}
