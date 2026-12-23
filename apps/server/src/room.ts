import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import type { Key, SimEvent, Timeline } from '@krsk/physics';
import { BODY, MAX_STROKES, QUICK, cleanChat, standOf, type ClientMsg, type ClientMsgOf, type Look, type Member, type Pose, type RoomPublic, type RoomSettings, type ServerMsg, type Fx, type SnapKeys, type Stroke } from '@krsk/protocol';
import { LEVELS, MODULES, Match, botMove, teamOf, type PowerId } from '@krsk/rules';
import type { Store } from './store.ts';

export interface Client { token: string; look: Look; room: Room | null; send(raw: string): void; online: boolean; buffered(): number; ping: number }
interface M { c: Client | null; look: Look; seat: number; spec: boolean; ready: boolean; back: number; bot: boolean; powers: PowerId[]; pose: Pose | null; ids: string[]; lastPose: number; /** Limites simples: quando pode derramar e quantos traços e efeitos ainda cabem. */ spillAt: number; ink: number; inkAt: number }
export interface RoomCfg { graceMs: number; tickMs: number; rackDelay: number; store: Store; log(o: object): void; closed(r: Room): void }

const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newCode = () => Array.from({ length: 6 }, () => ALPHA[randomInt(ALPHA.length)]).join('');
export const newToken = () => randomBytes(24).toString('base64url');
const eq = (a: string, b: string) => { const x = Buffer.from(a.padEnd(32)), y = Buffer.from(b.padEnd(32)); return x.length === y.length && timingSafeEqual(x, y); };

export class Room {
  code = newCode(); members: M[] = []; phase: RoomPublic['phase'] = 'espera'; match: Match | null = null; host: Client | null;
  bytes = { in: 0, out: 0 }; created = Date.now(); emptySince = 0;
  private shotN = 0; private live: { tl: Timeline; start: number; sent: number; seq: number; ev: number; tracks: [number, Key[], number][]; msg: Extract<ServerMsg, { t: 'shot' }> } | null = null;
  private deadline = 0; private paused = 0; private timer: ReturnType<typeof setInterval>; private botAt = 0; private nextAt = 0; private lastRoom = '';
  private chalk: Stroke[] = []; /** O que está apoiado na madeira da mesa. Cabe quanto a madeira couber; o teto só protege a memória. */ private copa = new Map<number, Fx>(); /** Cadeiras fora do lugar, válidas só no salão em que foram movidas. */ private chairs = new Map<number, Fx>(); private chairsAt = -1; settings: RoomSettings; private cfg: RoomCfg;
  constructor(settings: RoomSettings, owner: Client, cfg: RoomCfg) {
    this.settings = settings; this.cfg = cfg; this.host = owner;
    this.timer = setInterval(() => this.tick(), cfg.tickMs);
  }
  get seats() { return MODULES[this.settings.mode].seats; }
  get players() { return this.members.filter((m) => !m.spec); }
  find(c: Client) { return this.members.find((m) => m.c === c); }

  // ---- envio ----
  private to(c: Client | null, m: ServerMsg | string) { if (!c?.online) return; const s = typeof m === 'string' ? m : JSON.stringify(m); this.bytes.out += s.length; c.send(s); }
  all(m: ServerMsg, except?: Client | null, drop = false) { const s = JSON.stringify(m); for (const q of this.members) if (q.c && q.c !== except && !(drop && q.c.buffered() > 65536)) this.to(q.c, s); }
  err(c: Client, code: string, msg: string) { this.to(c, { t: 'err', code, msg }); }
  view(c: Client | null): RoomPublic {
    const { password, ...s } = this.settings;
    return {
      code: this.code, settings: { ...s, locked: !!password }, phase: this.phase, seatsMax: this.seats, you: this.members.find((m) => m.c === c)?.seat ?? -1, serverNow: Date.now(),
      members: this.members.map((m): Member => ({ seat: m.seat, name: m.look.name, look: m.look, ready: m.ready, online: m.bot || !!m.c?.online, spec: m.spec, host: !!m.c && m.c === this.host, bot: m.bot, back: m.back, ping: m.c?.ping ?? 0 })),
    };
  }
  pushRoom() { for (const m of this.members) if (m.c) this.to(m.c, { t: 'room', room: this.view(m.c) }); }
  private matchMsg(note?: Extract<ServerMsg, { t: 'match' }>['note']): ServerMsg { return { t: 'match', m: this.match!.pub(), deadline: this.paused ? 0 : this.deadline, note }; }

  // ---- entrada e saída ----
  join(c: Client, password: string | undefined, asSpec: boolean): string | null {
    if (this.settings.password && c !== this.host && !eq(this.settings.password, password ?? '')) return 'Senha incorreta.';
    const used = new Set(this.members.map((m) => m.seat));
    let seat = -1;
    if (!asSpec && this.phase === 'espera') for (let s = 0; s < this.seats; s++) if (!used.has(s)) { seat = s; break; }
    const spec = seat < 0;
    if (spec) {
      if (this.members.filter((m) => m.spec).length >= this.settings.maxSpec) return 'A sala está cheia.';
      for (seat = 4; used.has(seat); seat++);
    }
    this.members.push({ c, look: c.look, seat, spec, ready: false, back: 0, bot: false, powers: ['aguia', 'freio', 'giz'], pose: null, ids: [], lastPose: 0, spillAt: 0, ink: 40, inkAt: Date.now() });
    c.room = this; this.emptySince = 0;
    this.pushRoom(); this.catchUp(c);
    return null;
  }
  /** Entrada tardia ou retorno: estado completo, poses e o ponto atual da tacada em curso. */
  catchUp(c: Client) {
    for (const m of this.members) if (m.pose && m.c !== c) this.to(c, { t: 'pose', seat: m.seat, p: m.pose });
    if (this.chalk.length) for (let i = 0; i < this.chalk.length; i += 20) this.to(c, { t: 'quadro', s: this.chalk.slice(i, i + 20), all: i === 0 });
    for (const e of [...this.copa.values(), ...(this.chairsAt === this.settings.room ? this.chairs.values() : [])]) this.to(c, { t: 'fx', seat: -1, e });
    if (!this.match) return;
    this.to(c, this.matchMsg());
    const L = this.live;
    if (L) {
      const now = (Date.now() - L.start) / 1000;
      this.to(c, { ...L.msg, elapsed: now });
      this.to(c, { t: 'snap', n: L.msg.n, seq: L.seq, time: now, ev: [], keys: L.tracks.map(([n, k, i]) => [n, k.slice(Math.max(0, i - 2), i)] as [number, Key[]]).filter(([, k]) => k.length) });
    }
    if (this.match.over) this.to(c, { t: 'best', best: this.match.best });
  }
  resume(c: Client) { const m = this.find(c); if (!m) return; m.back = 0; this.emptySince = 0; this.unpause(); this.pushRoom(); this.catchUp(c); }
  /** Queda de conexão: guarda o assento. A simulação corrente termina normalmente. */
  dropped(c: Client) {
    const m = this.find(c);
    if (!m) return;
    m.back = Date.now() + this.cfg.graceMs;
    if (!m.spec && this.phase === 'jogo') this.maybePause();
    this.pushRoom(); this.touchEmpty();
  }
  leave(c: Client, why = '') {
    const m = this.find(c);
    if (!m) return;
    c.room = null;
    if (why) this.to(c, { t: 'left', why });
    if (this.phase === 'jogo' && !m.spec) { m.c = null; m.back = Date.now(); this.maybePause(); } else this.members = this.members.filter((q) => q !== m);
    if (this.host === c) this.host = this.members.find((q) => q.c?.online)?.c ?? null;
    this.pushRoom(); this.touchEmpty();
  }
  private touchEmpty() { if (!this.members.some((m) => m.c?.online)) this.emptySince ||= Date.now(); }
  close() { clearInterval(this.timer); for (const m of this.members) if (m.c) m.c.room = null; this.cfg.log({ ev: 'sala_encerrada', modo: this.settings.mode, seg: Math.round((Date.now() - this.created) / 1000), bytes: this.bytes }); this.cfg.closed(this); }

  // ---- mensagens ----
  handle(c: Client, msg: ClientMsg, size: number) {
    this.bytes.in += size;
    const me = this.find(c);
    if (!me) return;
    const isHost = this.host === c, g = this.match;
    switch (msg.t) {
      case 'pose': return this.pose(me, msg.p);
      case 'look': me.look = c.look = msg.look; return this.pushRoom();
      case 'ready':
        if (me.spec || this.phase === 'jogo') return;
        me.ready = msg.on; this.pushRoom(); return this.tryStart();
      case 'seat': {
        if (this.phase !== 'espera') return this.err(c, 'fase', 'Troque de lugar antes da partida.');
        const used = new Set(this.members.map((m) => m.seat));
        if (msg.seat < 0) { if (me.spec || this.members.filter((m) => m.spec).length >= this.settings.maxSpec) return; me.spec = true; for (me.seat = 4; used.has(me.seat); me.seat++); } else { if (msg.seat >= this.seats || used.has(msg.seat)) return this.err(c, 'lugar', 'Lugar ocupado.'); me.seat = msg.seat; me.spec = false; }
        me.ready = false; return this.pushRoom();
      }
      case 'settings': {
        if (!isHost) return this.err(c, 'permissao', 'Só o anfitrião muda a sala.');
        if (this.phase === 'jogo') return this.err(c, 'fase', 'A partida já começou.');
        this.settings = msg.settings; this.phase = 'espera'; this.match = null;
        for (const m of this.members) { m.ready = false; if (!m.spec && m.seat >= this.seats) { m.spec = true; const used = new Set(this.members.map((q) => q.seat)); for (m.seat = 4; used.has(m.seat); m.seat++); } }
        return this.pushRoom();
      }
      case 'loadout': if (this.phase === 'jogo') return this.err(c, 'fase', 'Escolha os poderes antes da partida.'); if (new Set(msg.powers).size !== 3) return this.err(c, 'poder', 'Escolha três poderes diferentes.'); me.powers = msg.powers; return;
      case 'kick': case 'host': {
        if (!isHost) return this.err(c, 'permissao', 'Só o anfitrião pode fazer isso.');
        const o = this.members.find((m) => m.seat === msg.seat);
        if (!o?.c || o.c === c) return;
        if (msg.t === 'host') { this.host = o.c; return this.pushRoom(); }
        if (this.phase === 'jogo' && !o.spec) return this.err(c, 'fase', 'Durante a partida só dá para remover espectadores.');
        return this.leave(o.c, 'Você foi removido pelo anfitrião.');
      }
      case 'chat': { const text = cleanChat(msg.text); if (text) this.all({ t: 'chat', seat: me.seat, name: me.look.name, text }); return; }
      case 'quick': return this.all({ t: 'chat', seat: me.seat, name: me.look.name, text: QUICK[msg.i], quick: true });
      case 'absent': return this.absent(me, msg.action);
      case 'quadro':
        if (!this.ink(me)) return;
        if (!msg.s) { this.chalk = []; return this.all({ t: 'quadro', s: [], all: true }, c); }
        this.chalk.push(msg.s); if (this.chalk.length > MAX_STROKES) this.chalk.shift();
        return this.all({ t: 'quadro', s: [msg.s] }, c);
      case 'fx': {
        const e = msg.e; if (!this.ink(me)) return;
        if (e.k === 'cadeira') { if (this.chairsAt !== this.settings.room) { this.chairs.clear(); this.chairsAt = this.settings.room; } if (e.i !== undefined && e.i < 64 && !e.d) this.chairs.set(e.i, e); }
        else if (e.k === 'por' && e.i !== undefined && (this.copa.size < 500 || this.copa.has(e.i))) this.copa.set(e.i, e); else if (e.i !== undefined) this.copa.delete(e.i);
        return this.all({ t: 'fx', seat: me.seat, e }, c);
      }
      case 'spill': case 'wipe': {
        if (!g || this.phase !== 'jogo' || me.spec) return;
        const now = Date.now(); if (msg.t === 'spill' && now < me.spillAt) return;
        const e = msg.t === 'spill' ? g.spill(msg.x, msg.z, msg.a) : g.wipe(msg.x, msg.z);
        if (e) return this.err(c, 'pano', e);
        if (msg.t === 'spill') me.spillAt = now + 3000;
        return this.all(this.matchMsg());
      }
      case 'shot': case 'place': case 'power': case 'decide': case 'chalk': case 'rack':
        if (!g || this.phase !== 'jogo' || me.spec) return this.err(c, 'fase', me.spec ? 'Espectadores não jogam.' : 'Não há partida em andamento.');
        return this.play(me, msg);
    }
  }
  /** Balde de 40, enchendo 8 por segundo: dá para escrever rápido, não para inundar a sala. */
  private ink(me: M) { const now = Date.now(); me.ink = Math.min(40, me.ink + (now - me.inkAt) * 0.008); me.inkAt = now; if (me.ink < 1) return false; me.ink--; return true; }
  private pose(me: M, p: Pose) {
    const now = Date.now();
    if (now - me.lastPose < 45) return;
    me.lastPose = now;
    // Só quem está na vez pode exibir mira.
    if (p.aim && (this.phase !== 'jogo' || this.match?.g.turn !== me.seat || me.spec)) { delete p.aim; if (BODY.indexOf(p.s) > 1) p.s = 'livre'; }
    me.pose = p;
    this.all({ t: 'pose', seat: me.seat, p }, me.c, true);
  }
  private play(me: M, msg: ClientMsgOf<'shot'> | ClientMsgOf<'place'> | ClientMsgOf<'power'> | ClientMsgOf<'decide'> | ClientMsgOf<'chalk'> | ClientMsgOf<'rack'>) {
    const g = this.match!, c = me.c!;
    if (msg.t === 'chalk') { g.doChalk(me.seat, msg.c); return this.all(this.matchMsg()); }
    if ('id' in msg) { if (me.ids.includes(msg.id)) return this.to(c, { t: 'ack', id: msg.id }); }
    if (msg.rev !== g.rev) { this.err(c, 'desatualizado', 'A mesa mudou. Tente de novo.'); return this.to(c, this.matchMsg()); }
    if (msg.t === 'shot') {
      if (msg.turn !== me.seat) return this.err(c, 'vez', 'Não é a sua vez.');
      const e = this.shoot(me.seat, { dir: msg.dir, force: msg.force, elev: msg.elev, ox: msg.ox, oy: msg.oy, call: msg.call, push: msg.push, power: msg.power });
      if (e) { this.err(c, 'tacada', e); return this.to(c, this.matchMsg()); }
      this.remember(me, msg.id); return this.to(c, { t: 'ack', id: msg.id });
    }
    if (msg.t === 'rack') { const e = g.rack(me.seat, msg.order); if (e) return this.err(c, 'rack', e); this.arm(); return this.all(this.matchMsg({ lines: [`${me.look.name} montou a mesa.`], foul: false, seat: me.seat })); }
    const e = msg.t === 'place' ? g.place(me.seat, msg.x, msg.z) : msg.t === 'power' ? g.power(me.seat, msg.power) : g.decide(me.seat, msg.opt);
    if (e) return this.err(c, msg.t, e);
    if (msg.t === 'power') { this.remember(me, msg.id); this.to(c, { t: 'ack', id: msg.id }); if (msg.power === 'sangue' && this.deadline) this.deadline += 10000; }
    if (msg.t === 'decide') this.arm();
    this.all(this.matchMsg(msg.t === 'decide' ? { lines: [g.msg], foul: false, seat: me.seat } : undefined));
  }
  private remember(me: M, id: string) { me.ids.push(id); if (me.ids.length > 20) me.ids.shift(); }

  // ---- partida ----
  private tryStart() {
    const ps = this.players;
    if (ps.length !== this.seats || !ps.every((m) => m.ready && (m.c?.online || m.bot))) return;
    ps.sort((a, b) => a.seat - b.seat);
    const { mode, bestOf, callAll, shotClock, assist } = this.settings;
    this.match = new Match({ mode, bestOf, callAll, shotClock, assist }, randomInt(1, 2 ** 31), ps.map((m) => m.look.name), ps.map((m) => m.powers));
    this.phase = 'jogo'; this.nextAt = 0;
    for (const m of ps) m.ready = false;
    this.arm(); this.pushRoom(); this.all(this.matchMsg({ lines: ['Partida iniciada. ' + ps[this.match.g.turn].look.name + ' dá a saída.'], foul: false, seat: this.match.g.turn }));
  }
  private actor() { const g = this.match!.g; return g.phase === 'decision' ? g.decision!.seat : g.turn; }
  private arm() {
    const g = this.match!;
    this.deadline = this.settings.shotClock && g.g.phase !== 'over' ? Date.now() + this.settings.shotClock * 1000 : 0;
    this.paused = 0; this.maybePause();
    const m = this.members.find((q) => q.seat === this.actor());
    this.botAt = m?.bot && g.g.phase !== 'over' ? Date.now() + 1800 : 0;
  }
  private maybePause() {
    if (this.phase !== 'jogo' || !this.match || this.live || this.paused || this.match.g.phase === 'over') return;
    const m = this.members.find((q) => q.seat === this.actor());
    if (m && !m.bot && !m.c?.online && this.deadline) { this.paused = Math.max(5000, this.deadline - Date.now()); this.all(this.matchMsg()); }
  }
  private unpause() { if (!this.paused || !this.match) return; const m = this.members.find((q) => q.seat === this.actor()); if (m?.c?.online || m?.bot) { this.deadline = Date.now() + this.paused; this.paused = 0; this.all(this.matchMsg()); } }
  private shoot(seat: number, i: Parameters<Match['shoot']>[1]): string | null {
    const g = this.match!; g.stand = [...this.copa.values()].map(standOf); const r = g.shoot(seat, i);
    if ('err' in r) return r.err;
    for (const e of r.timeline.events) if (e.k === 'glass') this.copa.delete(e.i);
    const msg = { t: 'shot', n: ++this.shotN, seat, at: Date.now(), before: r.before, dir: i.dir, elev: r.elev, ox: i.ox, oy: i.oy, force: i.force, dur: r.timeline.dur, power: i.power ?? null, elapsed: 0 } as const;
    this.live = { tl: r.timeline, start: Date.now(), sent: 0, seq: 0, ev: 0, tracks: [...r.timeline.tracks].map(([n, k]) => [n, k, 0]), msg };
    this.deadline = 0; this.paused = 0;
    this.all(msg); this.stream();
    return null;
  }
  /** Envia só quadros novos das bolas em movimento, mais os eventos do intervalo. */
  private stream() {
    const L = this.live!, now = (Date.now() - L.start) / 1000, keys: SnapKeys = [], ev: [number, SimEvent][] = [], r = (v: number, k: number) => Math.round(v * k) / k;
    for (const t of L.tracks) {
      const from = t[2];
      while (t[2] < t[1].length && t[1][t[2]][0] <= now) t[2]++;
      if (t[2] > from) keys.push([t[0], t[1].slice(from, t[2]).map((k) => [r(k[0], 1e4), r(k[1], 1e5), r(k[2], 1e4), r(k[3], 1e5), r(k[4], 10), r(k[5], 10), r(k[6], 10)] as Key)]);
    }
    while (L.ev < L.tl.events.length && L.tl.events[L.ev].t <= now) { const e = L.tl.events[L.ev]; ev.push([L.ev++, { ...e, t: r(e.t, 1e4), x: r(e.x, 1e3), z: r(e.z, 1e3), v: r(e.v, 1e3) }]); }
    if (keys.length || ev.length) this.all({ t: 'snap', n: L.msg.n, seq: ++L.seq, time: r(now, 1e3), keys, ev });
    if (now >= L.tl.dur) this.rest();
  }
  private rest() {
    const L = this.live!, g = this.match!, seat = g.g.turn;
    this.live = null;
    this.all({ t: 'rest', n: L.msg.n, final: L.tl.final });
    const r = g.settle();
    this.after({ lines: r.lines, foul: r.foul, seat });
  }
  private after(note: { lines: string[]; foul: boolean; seat: number }) {
    const g = this.match!;
    this.arm(); this.all(this.matchMsg(note));
    if (g.over) this.finish(); else if (g.g.phase === 'over') this.nextAt = Date.now() + this.cfg.rackDelay;
  }
  private finish() {
    const g = this.match!;
    this.phase = 'fim'; this.nextAt = 0; this.botAt = 0; this.deadline = 0;
    this.all({ t: 'best', best: g.best });
    void this.cfg.store.saveMatch({ mode: this.settings.mode, wins: g.wins, winner: g.winner, reason: g.g.reason, players: this.players.map((m) => ({ seat: m.seat, name: m.look.name, bot: m.bot })), highlight: g.best ? { by: g.best.by, score: g.best.score, label: g.best.label } : null }).catch(() => this.cfg.log({ ev: 'persistencia_falhou' }));
    this.members = this.members.filter((m) => m.spec || m.c);
    for (const m of this.members) m.ready = false;
    this.pushRoom();
  }
  private absent(me: M, action: 'vitoria' | 'bot') {
    if (this.phase !== 'jogo' || me.spec || !this.match) return;
    const gone = this.players.filter((m) => !m.bot && !m.c?.online && m.back && m.back <= Date.now() && teamOf(m.seat) !== teamOf(me.seat));
    if (!gone.length) return this.err(me.c!, 'prazo', 'O prazo de retorno ainda não terminou.');
    if (action === 'vitoria') { this.live = null; this.match.pending = null; this.match.resign(teamOf(gone[0].seat), 'Vitória por abandono.'); this.all(this.matchMsg({ lines: ['Vitória por abandono.'], foul: false, seat: me.seat })); return this.finish(); }
    for (const m of gone) { if (m.c) { m.c.room = null; m.c = null; } m.bot = true; m.back = 0; m.look = { ...m.look, name: LEVELS.medio.name }; }
    this.pushRoom(); if (!this.live) { this.arm(); this.all(this.matchMsg()); }
  }

  private tick() {
    const now = Date.now(), g = this.match;
    if (this.live) this.stream();
    else if (g && this.phase === 'jogo') {
      if (this.nextAt && now >= this.nextAt) { this.nextAt = 0; g.nextRack(); this.arm(); this.all(this.matchMsg({ lines: [`Partida ${g.rackNo} da série.`], foul: false, seat: g.g.turn })); }
      else if (this.botAt && now >= this.botAt) this.botTurn();
      else if (this.deadline && !this.paused && now >= this.deadline) { const seat = this.actor(); g.timeout(); this.after({ lines: [g.msg], foul: true, seat }); }
    }
    for (const m of [...this.members]) {
      if (!m.back || now < m.back) continue;
      if (m.spec || this.phase !== 'jogo') { if (m.c) { m.c.room = null; if (this.host === m.c) this.host = null; } this.members = this.members.filter((q) => q !== m); }
      if (!this.host || !this.host.online) this.host = this.members.find((q) => q.c?.online)?.c ?? this.host;
      const s = JSON.stringify(this.view(null).members);
      if (s !== this.lastRoom) { this.lastRoom = s; this.pushRoom(); }
    }
    this.touchEmpty();
    if (this.emptySince && now - this.emptySince > this.cfg.graceMs + 1000) this.close();
  }
  private botTurn() {
    this.botAt = 0;
    const g = this.match!, seat = this.actor(); if (g.chalk[seat] < 0.4) g.doChalk(seat);
    const b = botMove(g.pub(), seat, 'medio', randomInt(2 ** 31), 60);
    if (b.decision) { g.decide(seat, b.decision); this.arm(); return this.all(this.matchMsg({ lines: [g.msg], foul: false, seat })); }
    if (b.place) g.place(seat, b.place.x, b.place.z);
    if (this.shoot(seat, b.intent!)) { g.timeout(); this.after({ lines: [g.msg], foul: true, seat }); }
  }
}
