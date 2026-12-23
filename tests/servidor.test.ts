import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { DEFAULT_LOOK, GESTURES, PROTOCOL, parseLook, decodeScenario, encodeClient, encodeScenario, parseClient, parseReplay, standOf, type RoomSettings, type ServerMsg } from '@krsk/protocol';
import { TABLES, simulate, strike } from '@krsk/physics';
import { createGame, cueSetup, modsOf } from '@krsk/rules';
import { startServer } from '../apps/server/src/server.ts';
import { supabaseStore } from '../apps/server/src/store.ts';

let srv: Awaited<ReturnType<typeof startServer>>;
beforeAll(async () => { srv = await startServer({ port: 0, host: '127.0.0.1', graceMs: 1500, rackDelay: 200, quiet: true, perIp: 100 }); });
afterAll(() => srv.close());
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const S = (o: Partial<RoomSettings> = {}): RoomSettings => ({ mode: 'bola8', bestOf: 1, callAll: false, shotClock: 0, assist: false, isPublic: true, password: '', room: 0, maxSpec: 4, ...o });
type Msg<K> = Extract<ServerMsg, { t: K }>;

class Bot {
  log: ServerMsg[] = []; ws!: WebSocket; token = ''; name: string; delay: number;
  constructor(name: string, delay = 0) { this.name = name; this.delay = delay; }
  async open(token?: string) {
    this.ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`, { origin: 'http://localhost:5173' });
    this.ws.on('message', (d) => { const m = JSON.parse(d.toString()) as ServerMsg; if (this.delay) setTimeout(() => this.log.push(m), this.delay * (0.7 + Math.random() * 0.6)); else this.log.push(m); });
    await new Promise((r) => this.ws.once('open', r));
    this.send('hello', { v: PROTOCOL, look: { ...DEFAULT_LOOK, name: this.name }, token });
    this.token = (await this.until('welcome')).token; return this;
  }
  send(t: Parameters<typeof encodeClient>[0], d: object = {}) { const s = encodeClient(t, d); if (this.delay) setTimeout(() => this.ws.send(s), this.delay); else this.ws.send(s); }
  last<K extends ServerMsg['t']>(t: K) { return this.log.filter((m) => m.t === t).at(-1) as Msg<K> | undefined; }
  async until<K extends ServerMsg['t']>(t: K, f: (m: Msg<K>) => boolean = () => true, ms = 25000): Promise<Msg<K>> { const end = Date.now() + ms; for (;;) { const m = [...this.log].reverse().find((q) => q.t === t && f(q as Msg<K>)); if (m) return m as Msg<K>; if (Date.now() > end) throw new Error(`${this.name}: sem ${t}`); await wait(5); } }
  get m() { return this.last('match')!.m; }
  shot(o: object = {}) { return { id: crypto.randomUUID(), rev: this.m.rev, turn: this.m.g.turn, dir: 0, force: 0.5, elev: 0, ox: 0, oy: 0, call: null, ...o }; }
}
const room = async (n: number, s = S(), delay = 0) => {
  const bs = await Promise.all(Array.from({ length: n }, (_, i) => new Bot('J' + i, delay).open()));
  bs[0].send('create', { settings: s });
  const code = (await bs[0].until('room')).room.code;
  for (let i = 1; i < n; i++) { bs[i].send('join', { code, password: s.password }); await bs[i].until('room'); }
  return { bs, code };
};
const start = async (bs: Bot[]) => { bs.forEach((b) => b.send('ready', { on: true })); await Promise.all(bs.map((b) => b.until('match'))); return bs[0].m.g.turn; };

describe('personagem salvo antes das novas opções', () => {
  it('é aceito e completa o que falta', () => { const old: Record<string, unknown> = { ...DEFAULT_LOOK, name: 'Davi', skin: 5 }; for (const k of ['hat', 'neck', 'ear', 'lens', 'mark', 'pattern', 'tattoo', 'patC', 'hatC']) delete old[k]; expect(parseLook(old)).toMatchObject({ name: 'Davi', skin: 5, hat: 0, pattern: 0, patC: 0 }); expect(parseLook({ ...old, hat: 99 })).toBeNull(); });
});
describe('protocolo', () => {
  it('rejeita valores não finitos, campos trocados e tamanho', () => {
    const ok = { id: 'abcdefgh1', rev: 1, turn: 0, dir: 0, force: 0.5, elev: 0, ox: 0, oy: 0, call: null };
    expect(parseClient(encodeClient('shot', ok))).toMatchObject({ t: 'shot', force: 0.5 });
    for (const d of [{ dir: null }, { force: 2 }, { ox: '1' }, { elev: -1 }, { rev: 1.5 }, { call: { ball: 99, pocket: 0 } }]) expect(parseClient(encodeClient('shot', { ...ok, ...d }))).toBeNull();
    expect(parseClient('{"t":"shot","d":{"dir":1e999}}')).toBeNull(); expect(parseClient('{"t":"__proto__"}')).toBeNull(); expect(parseClient('x'.repeat(9000))).toBeNull();
    expect(parseClient(encodeClient('pose', { p: { s: 'livre', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, sp: 0, final: [1] } }))).not.toHaveProperty('p.final');
  });
  it('pose: danças, petiscos, tontura e churrasqueira passam; fora do limite não', () => {
    const base = { s: 'livre', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, sp: 0 }, q = { n: 3, l: true, m: 7, t: 41.5, u: true }, go = (o: object) => parseClient(encodeClient('pose', { p: { ...base, ...o } } as never));
    for (const g of [...GESTURES, 'mexer', 'servir', 'catar', 'comer', 'brindar', 'churras']) expect(go({ g }), g).toMatchObject({ p: { g } });
    expect(go({ d: 0.4, c: true, q })).toMatchObject({ p: { d: 0.4, c: true, q } });
    for (const o of [{ g: 'voar' }, { d: 2 }, { q: { ...q, m: 16 } }, { q: { ...q, t: -1 } }, { q: { n: 1 } }, { b: { k: 9, f: 1 } }, { r: { x: 1 } }]) expect(go(o), JSON.stringify(o)).toBeNull();
  });
  it('copa e quadro: aceita o que cabe, recusa o resto', () => {
    const fx = (e: object) => parseClient(encodeClient('fx', { e } as never)), st = (s: object) => parseClient(encodeClient('quadro', { s } as never));
    expect(fx({ k: 'por', i: 7, n: 0, f: 1, x: 0, z: 0.7 })).toMatchObject({ e: { k: 'por', i: 7 } }); expect(fx({ k: 'explodir' })).toBeNull(); expect(fx({ k: 'atirar', n: 3, x: 0, y: 1.4, z: 1, vx: 1, vy: 2, vz: -3, a: 1 })).toMatchObject({ e: { n: 3, vy: 2 } }); expect(fx({ k: 'atirar', vy: 40 })).toBeNull(); expect(fx({ k: 'cadeira', i: 1, x: 2, z: 1, a: 9 })).toBeNull(); expect(fx({ k: 'cair', x: 1e9 })).toBeNull();
    expect(st({ c: 1, p: [0, 0, 1023, 1023] })).toMatchObject({ s: { c: 1 } }); expect(st({ c: 6, p: [0, 0] })).toBeNull(); expect(st({ c: 1, p: [0, 5000] })).toBeNull(); expect(parseClient(encodeClient('quadro', {}))).toMatchObject({ t: 'quadro' });
  });
  it('cenário e replay validados', () => {
    const g = createGame('bola9', { seed: 2 }), c = encodeScenario(g.balls);
    expect(decodeScenario(c).balls!.length).toBe(10); expect(decodeScenario(c.slice(0, -4)).err).toBeTruthy();
    expect(decodeScenario(encodeScenario([{ n: 0, x: 0, z: 0, on: true }, { n: 1, x: 0.01, z: 0, on: true }])).err).toMatch(/sobrepostas/);
    expect(parseReplay('{').err).toBeTruthy(); expect(parseReplay('a'.repeat(70000)).err).toMatch(/grande/); expect(parseReplay('{"kind":"sinucakrsk-replay","v":2}').err).toMatch(/Versão/);
  });
  it('Supabase grava com a chave só no cabeçalho', async () => {
    let q: [string, RequestInit] | null = null;
    await supabaseStore('https://x.supabase.co/', 'k', (async (u: string, i: RequestInit) => { q = [u, i]; return new Response(null, { status: 201 }); }) as typeof fetch).saveMatch({ mode: 'bola8', wins: [1, 0], winner: 0, reason: '', players: [], highlight: null });
    expect(q![0]).toBe('https://x.supabase.co/rest/v1/partidas'); expect(String(q![1].body)).not.toContain('"k"');
  });
});

describe('salas', () => {
  it('origem desconhecida é recusada e /health responde', async () => {
    const code = await new Promise((r) => { const w = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`, { origin: 'https://mal.example' }); w.on('unexpected-response', (_q, s) => r(s.statusCode)); w.on('error', () => {}); });
    expect(code).toBe(403); expect(await (await fetch(`http://127.0.0.1:${srv.port}/health`)).json()).toMatchObject({ ok: true });
  });
  it('senha não vaza, sala some da lista quando privada, código errado explica', async () => {
    const { bs, code } = await room(1, S({ password: 'segredo-x', isPublic: true }));
    const o = await new Bot('X').open(); o.send('list'); const l = (await o.until('rooms')).rooms.find((r) => r.code === code)!; expect(l.locked).toBe(true);
    o.send('join', { code, password: 'nao' }); expect((await o.until('err')).code).toBe('senha');
    expect(JSON.stringify([...bs[0].log, ...o.log])).not.toContain('segredo-x');
    o.send('join', { code: 'ZZZZZZ' }); await o.until('err', (e) => e.code === 'nao_encontrada');
  });
  it('dois jogadores e um espectador que entra durante o golpe convergem', async () => {
    const { bs, code } = await room(2), t = await start(bs), A = bs[t], B = bs[1 - t];
    B.send('shot', B.shot()); await B.until('err'); // fora da vez
    A.send('shot', A.shot({ power: 'freio' })); expect((await A.until('err')).msg).toMatch(/Arcade/);
    A.send('shot', A.shot({ force: 0.9 })); await B.until('shot'); await wait(500);
    const C = await new Bot('C').open(); C.send('join', { code });
    const sh = await C.until('shot'); expect(sh.elapsed).toBeGreaterThan(0.3); expect((await C.until('snap')).keys.length).toBeGreaterThan(0);
    A.send('place', { rev: A.m.rev, x: -0.7, z: 0 }); // bolas rolando
    const f = await Promise.all([A, B, C].map(async (b) => { const r = await b.until('rest'); const m = await b.until('match', (q) => q.m.g.shotNo === 1); return { r: r.final, g: m.m }; }));
    expect(f[1]).toEqual(f[0]); expect(f[2]).toEqual(f[0]);
    const ev = B.log.filter((m) => m.t === 'snap').flatMap((m) => (m as Msg<'snap'>).ev.map((e) => e[0])); expect(new Set(ev).size).toBe(ev.length);
    C.send('shot', C.shot()); expect((await C.until('err')).msg).toMatch(/Espectadores/);
    const r = [...srv.rooms.values()].find((q) => q.code === code)!; console.log('Tráfego da sala (3 pessoas, 1 abertura):', r.bytes);
  });
  it('rede degradada: queda após envio, retomada sem repetir tacada', async () => {
    const { bs } = await room(2, S({ mode: 'arcade', shotClock: 30 }), 150), t = await start(bs), A = bs[t];
    await wait(400); // chegada da última revisão
    const s = A.shot({ force: 0.7 }), raw = encodeClient('shot', s);
    A.ws.send(raw); await wait(60); A.ws.terminate();
    const seen = A.log.length; A.log.splice(0, seen);
    await A.open(A.token); A.ws.send(raw); // reenvio do mesmo identificador
    await A.until('ack', (m) => m.id === s.id); await A.until('match', (m) => m.m.g.shotNo === 1); await wait(500);
    expect(A.m.g.shotNo).toBe(1); expect(bs[1 - t].log.filter((m) => m.t === 'shot').length).toBe(1); expect(A.m.g.arcade!.energy.every((e) => e <= 3)).toBe(true);
  });
  it('ausência: prazo, vitória por abandono e bot substituto', async () => {
    for (const action of ['vitoria', 'bot'] as const) {
      const { bs } = await room(2), t = await start(bs), A = bs[t], B = bs[1 - t];
      A.ws.terminate(); await B.until('room', (m) => m.room.members.some((q) => q.back > 0 && !q.online));
      B.send('absent', { action }); expect((await B.until('err')).code).toBe('prazo');
      await wait(1700); B.send('absent', { action });
      if (action === 'vitoria') { const m = await B.until('match', (q) => q.m.over); expect(m.m.winner).toBe(1 - t); } else { await B.until('room', (m) => m.room.members.some((q) => q.bot)); await B.until('shot', (m) => m.seat === t); }
    }
  });
  it('quatro jogadores: rotação, saída do anfitrião e retorno pelo convite', async () => {
    const { bs, code } = await room(4, S({ mode: 'duplas' }));
    expect((await bs[3].until('room', (m) => m.room.members.length === 4)).room.seatsMax).toBe(4);
    bs[0].send('leave'); await bs[1].until('room', (m) => m.room.members.length === 3 && !!m.room.members.find((q) => q.seat === 1)?.host);
    bs[0].send('join', { code }); await bs[0].until('room', (m) => m.room.you === 0 && m.room.members.length === 4);
    const t = await start(bs), order: number[] = [];
    for (let k = 1; k <= 4; k++) { const g = bs[0].m.g, who = g.phase === 'decision' ? g.decision!.seat : g.turn; if (g.phase === 'decision') { bs[who].send('decide', { rev: bs[who].m.rev, opt: g.decision!.opts[0] }); await wait(80); } const s = bs[0].m.g.turn; order.push(s); await wait(30); bs[s].send('shot', bs[s].shot({ dir: 1.57, force: 0.05 })); await Promise.all(bs.map((b) => b.until('match', (m) => m.m.g.shotNo === k))); }
    console.log('Ordem em duplas:', order); expect(order[0]).toBe(t); expect(new Set(order.map((s) => s % 2)).size).toBe(2); expect(new Set(order).size).toBe(4);
  });
  it('garrafas sem limite, quadro e poça chegam a todos e a quem entra depois', async () => {
    const { bs, code } = await room(2); await start(bs); const [a, b] = bs;
    for (let i = 1; i <= 30; i++) a.send('fx', { e: { k: 'por', i, n: i % 5, f: 1, x: -1 + i * 0.06, z: 0.7 } }); a.send('fx', { e: { k: 'cair', i: 30, n: 0, f: 1, x: 0, y: 0.8, z: 0.7, vx: 0, vz: 1, d: false } }); a.send('quadro', { s: { c: 2, p: [1, 2, 300, 400] } });
    await b.until('fx', (m) => m.e.k === 'cair'); await b.until('quadro', (m) => m.s.length === 1); a.send('spill', { x: 0.2, z: 0.1, a: 1 }); await b.until('match', (m) => m.m.wet.length === 1);
    const c = await new Bot('Tarde').open(); c.send('join', { code, password: '' }); await c.until('quadro', (m) => !!m.all); await wait(80); expect(c.log.filter((m) => m.t === 'fx' && m.e.k === 'por').length).toBe(29); expect((await c.until('match')).m.wet.length).toBe(1);
    b.send('wipe', { x: 0.2, z: 0.1 }); await a.until('match', (m) => m.m.wet.length === 0); b.send('quadro', {}); await a.until('quadro', (m) => !!m.all && !m.s.length); for (const q of [a, b, c]) q.ws.close();
  });
  it('cadeira largada fica guardada para quem entra depois; a que está sendo puxada e a tralha atirada, não', async () => {
    const { bs, code } = await room(2); await start(bs); const [a, b] = bs; a.send('fx', { e: { k: 'cadeira', i: 0, x: 1, z: 2, a: 0.5, d: true } }); a.send('fx', { e: { k: 'cadeira', i: 0, x: 1.5, z: 2, a: 1, d: false } }); a.send('fx', { e: { k: 'cadeira', i: 1, x: 3, z: 2, a: 1, d: true } }); a.send('fx', { e: { k: 'atirar', n: 2, x: 0, y: 1.4, z: 1, vx: 0, vy: 2, vz: -2, a: 0 } });
    expect(await b.until('fx', (m) => m.e.k === 'atirar')).toMatchObject({ seat: 0, e: { n: 2 } }); const c = await new Bot('Tarde').open(); c.send('join', { code, password: '' }); await c.until('match'); await wait(80);
    expect(c.log.flatMap((m) => (m.t === 'fx' ? [m.e] : []))).toEqual([expect.objectContaining({ k: 'cadeira', i: 0, x: 1.5 })]); for (const q of [a, b, c]) q.ws.close();
  });
  it('garrafa atingida pela bola some da mesa para todos, e a física do servidor é a do cliente', async () => {
    const { bs, code } = await room(2, S({ mode: 'bola9' })); const turn = await start(bs), a = bs[turn], b = bs[1 - turn]; const fx = { k: 'por', i: 5, n: 0, f: 1, x: 0, z: 0.72 }, m = a.m, c = m.g.balls[0]; let hit: { dir: number; force: number } | null = null, fim: unknown;
    for (let x = -0.9; x < 1 && !hit; x += 0.1) for (const force of [0.7, 0.8, 0.9, 1]) { const e = { ...fx, x: Math.round(x * 1e3) / 1e3 }, i = { dir: Math.atan2(e.z - c.z, e.x - c.x), force, elev: 0.62, ox: 0, oy: 0 }, cs = cueSetup(i, 0.62, m.chalk[turn]), tl = simulate(TABLES[m.g.table], m.g.balls, strike(TABLES[m.g.table], cs.input, cs.lim), { mods: modsOf(null, () => [], [], [standOf(e)]) }); if (tl.events.some((q) => q.k === 'glass')) { hit = i; fx.x = e.x; fim = tl.events.find((q) => q.k === 'glass'); break; } }
    expect(hit).not.toBeNull(); a.send('fx', { e: fx }); a.send('shot', a.shot({ ...hit, elev: 0.62 })); const snap = await b.until('snap', (q) => q.ev.some(([, e]) => e.k === 'glass')); const ev = snap.ev.find(([, e]) => e.k === 'glass')![1]; expect(ev).toMatchObject({ i: 5, a: 0 }); expect((ev as { x: number }).x).toBeCloseTo((fim as { x: number }).x, 6);
    const d = await new Bot('Depois').open(); d.send('join', { code, password: '' }); await d.until('room'); await wait(80); expect(d.log.some((q) => q.t === 'fx')).toBe(false); for (const q of [a, b, d]) q.ws.close();
  });
  it('estouro do relógio passa a vez', async () => {
    const { bs, code } = await room(2, S({ shotClock: 30 })), t = await start(bs); (srv.rooms.get(code) as unknown as { deadline: number }).deadline = Date.now();
    const m = await bs[0].until('match', (q) => !!q.note?.foul); expect(m.m.g.turn).toBe(1 - t); expect(m.note!.lines[0]).toMatch(/Tempo/);
  });
  it('sala vazia expira', async () => { const { bs, code } = await room(1); bs[0].ws.close(); await wait(3000); expect(srv.rooms.has(code)).toBe(false); });
});

describe('celular como taco', () => {
  const phone = async (code: string, v = PROTOCOL) => { const log: ServerMsg[] = [], ws = new WebSocket(`ws://127.0.0.1:${srv.port}/ws`, { origin: 'http://localhost:5173', headers: { 'x-forwarded-for': '10.9.0.' + Math.floor(Math.random() * 250) } }); let closed = 0; ws.on('message', (d) => log.push(JSON.parse(d.toString()) as ServerMsg)); ws.on('close', (c) => { closed = c; }); await new Promise((r) => ws.once('open', r)); ws.send(encodeClient('parear', { v, code })); await wait(80); return { log, ws, closed: () => closed }; };
  it('pareia por código, leva recados nos dois sentidos, avisa a queda e troca de aparelho', async () => {
    const a = await new Bot('PC').open(), b = await new Bot('Outro').open(); a.send('taco', { on: true }); const { code, on } = await a.until('taco'); expect(code).toMatch(/^[A-Z2-9]{6}$/); expect(on).toBe(false);
    const p = await phone(code.toLowerCase()); await a.until('taco', (m) => m.on); expect(p.log.at(-1)).toMatchObject({ t: 'taco', on: true });
    p.ws.send(encodeClient('tk', { d: '{"h":0.5}' })); expect((await a.until('tk')).d).toBe('{"h":0.5}'); a.send('tk', { d: 'volta' }); await wait(60); expect(p.log.at(-1)).toEqual({ t: 'tk', d: 'volta' }); expect(b.last('tk')).toBeUndefined();
    p.ws.send(encodeClient('create', { settings: S() })); await wait(60); expect(p.log.some((m) => m.t === 'room')).toBe(false); // celular não entra em sala
    const q = await phone(code); expect(p.closed()).toBe(4010); expect(a.last('taco')!.on).toBe(true); q.ws.close(); await a.until('taco', (m) => !m.on && a.log.indexOf(m) > 2);
    const r = await phone(code); a.send('taco', { on: false }); await wait(80); expect(r.closed()).toBe(4010); const z = await phone(code); expect(z.log.at(-1)).toMatchObject({ t: 'err', code: 'nao_encontrada' }); z.ws.close(); expect((await phone('AAAAAA', 1)).closed()).toBe(4003);
  });
  it('queda do PC mantém o celular ligado à mesma pessoa', async () => { const a = await new Bot('PC').open(); a.send('taco', { on: true }); const { code } = await a.until('taco'), p = await phone(code); a.ws.close(); await wait(60); const n = new Bot('PC'); await n.open(a.token); p.ws.send(encodeClient('tk', { d: 'oi' })); expect((await n.until('tk')).d).toBe('oi'); p.ws.close(); });
});
describe('montagem à mão online', () => {
  it('quem sai monta, todos recebem igual; o outro não pode', async () => {
    const { bs } = await room(2), t = await start(bs), o = [...bs[t].m.g.balls].filter((b) => b.n).sort((a, b) => (Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.z - b.z)).map((b) => b.n); [o[1], o[3]] = [o[3], o[1]]; const rev = bs[t].m.rev;
    bs[1 - t].send('rack', { rev, order: o }); expect((await bs[1 - t].until('err')).msg).toMatch(/vez/); bs[t].send('rack', { rev, order: o }); const [x, y] = await Promise.all(bs.map((b) => b.until('match', (m) => m.m.rev > rev))); expect(y.m.g.balls).toEqual(x.m.g.balls); expect(x.m.g.balls.filter((b) => b.n).sort((a, b) => (Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.z - b.z)).map((b) => b.n)).toEqual(o);
  });
});
