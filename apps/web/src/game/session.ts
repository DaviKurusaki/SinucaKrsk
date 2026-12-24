/** Sessões de jogo. Local e online expõem a mesma interface e tocam a mesma linha do tempo física. */
import { TABLES, sampleTrack, simulate, strike, minElevation, rng, type BallPos, type Key, type SimEvent, type Stand } from '@krsk/physics';
import { LEVELS, MODULES, Match, POWERS, cueSetup, modsOf, teamOf, type BotMove, type DecisionOpt, type Intent, type Level, type MatchPublic, type MatchSettings, type PowerId, type ShotRecord } from '@krsk/rules';
import { DEFAULT_LOOK, type Fx, type Look, type Pose, type RoomPublic, type ServerMsg, type Stroke } from '@krsk/protocol';
import { net } from '../core/net.ts';

export interface Note { lines: string[]; foul: boolean; seat: number }
export interface ShotInfo { seat: number; dir: number; elev: number; ox: number; oy: number; force: number; own: boolean; before: BallPos[] }
export interface Hooks { shot(i: ShotInfo): void; event(e: SimEvent): void; state(n?: Note): void; error(m: string): void; best(r: ShotRecord | null): void; room?(): void; pose?(seat: number, p: Pose): void; chat?(seat: number, name: string, text: string, quick: boolean): void; left?(why: string): void; fx?(seat: number, e: Fx): void; quadro?(s: Stroke[], all: boolean): void; /** Garrafas de pé na tabela. */ glass?(): Stand[] }

/** Reproduz trilhas de bolas. Aceita dados completos (local) ou em fluxo (rede), com buffer e eventos sem repetição. */
export class Playback {
  tracks = new Map<number, { k: Key[]; q: [number, number, number, number] }>(); events: SimEvent[] = []; private fired = new Set<number>(); private byId = new Map<number, SimEvent>(); t = 0; dur = Infinity; active = false; n = 0; speed = 1; onEvent: (e: SimEvent) => void = () => {}; onDone: () => void = () => {}; private last = new Map<number, number>();
  start(n: number, before: BallPos[], R: number, t0: number, dur: number) { this.n = n; this.tracks.clear(); this.byId.clear(); this.fired.clear(); this.last.clear(); for (const b of before) if (b.on) this.tracks.set(b.n, { k: [[0, b.x, R, b.z, 0, 0, 0]], q: [0, 0, 0, 1] }); this.t = t0; this.dur = dur; this.active = true; }
  push(keys: [number, Key[]][], ev: [number, SimEvent][]) { for (const [n, ks] of keys) { const tr = this.tracks.get(n); if (!tr) continue; for (const k of ks) { const l = tr.k[tr.k.length - 1]; if (k[0] > l[0] + 1e-7) tr.k.push(k); else if (Math.abs(k[0] - l[0]) < 1e-6) tr.k[tr.k.length - 1] = k; } } for (const [i, e] of ev) if (!this.byId.has(i)) this.byId.set(i, e); }
  update(dt: number) {
    if (!this.active) return; this.t += dt * this.speed;
    for (const [i, e] of this.byId) if (!this.fired.has(i) && e.t <= this.t) { this.fired.add(i); if (this.t - e.t < 0.5 * this.speed + 0.1) this.onEvent(e); }
    if (this.t >= this.dur + 0.05) { this.active = false; this.onDone(); }
  }
  sample(n: number) { const tr = this.tracks.get(n); return tr ? sampleTrack(tr.k, this.t) : null; }
}

export abstract class Session {
  kind: 'local' | 'online' = 'local'; m!: MatchPublic; me = 0; play = new Playback(); hooks: Hooks; busy = false; readonly room: RoomPublic | null = null; deadline = 0; physMs = 0;
  constructor(h: Hooks) { this.hooks = h; }
  get spec() { return TABLES[this.m.g.table]; }
  get simulating() { return this.play.active || this.busy; }
  get myTurn() { return !this.simulating && !this.m.over && this.m.g.phase === 'aim' && this.m.g.turn === this.me; }
  abstract shoot(i: Intent): string | null; abstract place(x: number, z: number): string | null; abstract power(p: PowerId): string | null; abstract decide(o: DecisionOpt): void; /** Triângulo montado à mão, da ponta para a base. */ abstract rack(order: number[]): string | null; abstract chalk(color: number): void; abstract nameOf(seat: number): string; abstract lookOf(seat: number): Look | null;
  /** Molhar e secar o pano: muda a física, então passa pelo árbitro. */
  abstract spill(x: number, z: number, amount: number): void; abstract wipe(x: number, z: number): void;
  /** Avisa os outros; em casa não há ninguém para avisar. */
  fx(_e: Fx) { /* só online */ }
  draw(_s?: Stroke) { /* só online */ }
  update(dt: number) { this.play.update(dt); }
  dispose() { this.play.active = false; }
  protected info(seat: number, i: Pick<Intent, 'dir' | 'ox' | 'oy' | 'force'>, elev: number, own: boolean, before: BallPos[]): ShotInfo { return { seat, dir: i.dir, elev, ox: i.ox, oy: i.oy, force: i.force, own, before }; }
}

export type Player = { type: 'humano' | 'bot'; level?: Level; name: string; look: Look };
interface Undo { state: string; rev: number; chalk: string }
export class LocalSession extends Session {
  match: Match; players: Player[]; private bot: Worker | null = null; private asked = false; private seed: number; undo: Undo[] = []; fast = false; botShot: { t: number; move: BotMove } | null = null; /** O bot passa giz antes de andar até a bola. */ botChalk = false; challenge: ((s: LocalSession, r: Note) => void) | null = null; private nextAt = 0; lastEnd: BallPos | null = null;
  constructor(h: Hooks, s: MatchSettings, players: Player[], powers?: PowerId[][], balls?: BallPos[]) {
    super(h); this.players = players; this.seed = Math.floor(Math.random() * 2 ** 31); this.match = new Match(s, this.seed, players.map((p) => p.name), powers, balls ? { balls } : {}); this.m = this.match.pub(); this.sync();
    if (players.some((p) => p.type === 'bot')) { this.bot = new Worker(new URL('./bot.worker.ts', import.meta.url), { type: 'module' }); this.bot.onmessage = (e: MessageEvent<BotMove>) => { this.botShot = { t: this.fast ? 0.1 : 1.5, move: e.data }; }; }
    this.play.onEvent = (e) => h.event(e); this.play.onDone = () => this.finish(); this.arm();
  }
  private sync() { this.m = this.match.pub(); const a = this.actor(), p = this.players[a]; this.me = p?.type === 'humano' ? a : Math.max(0, this.players.findIndex((q) => q.type === 'humano')); }
  actor() { const g = this.match.g; return g.phase === 'decision' ? g.decision!.seat : g.turn; }
  private arm() { const s = this.match.settings.shotClock; this.deadline = s && this.match.g.phase !== 'over' ? Date.now() + s * 1000 : 0; }
  nameOf(s: number) { return this.players[s]?.name ?? ''; } lookOf(s: number) { return this.players[s]?.look ?? null; }
  private exec(seat: number, i: Intent) {
    if (this.match.g.seats === 1) this.undo.push({ state: JSON.stringify(this.match.g), rev: this.match.rev, chalk: JSON.stringify(this.match.chalk) });
    this.match.stand = this.hooks.glass?.() ?? []; const r = this.match.shoot(seat, i); if ('err' in r) { this.undo.pop(); return r.err; }
    this.physMs = r.timeline.diag.ms; this.deadline = 0; this.play.speed = 1; this.play.start(this.match.rev, r.before, this.spec.ballRadius, 0, r.timeline.dur); this.play.push([...r.timeline.tracks], r.timeline.events.map((e, k) => [k, e])); this.m = this.match.pub(); this.hooks.shot(this.info(seat, i, r.elev, this.players[seat].type === 'humano', r.before)); return null;
  }
  shoot(i: Intent) { return this.exec(this.me, i); }
  private finish() { const seat = this.match.g.turn, r = this.match.settle(); this.lastEnd = this.match.g.balls.find((b) => b.n === 0) ?? null; if (this.match.last) this.lastEnd = this.match.last.final[0]; this.after({ lines: r.lines, foul: r.foul, seat }); }
  private after(n: Note) { this.sync(); this.arm(); this.hooks.state(n); this.challenge?.(this, n); if (this.match.over) this.hooks.best(this.match.best); else if (this.match.g.phase === 'over') this.nextAt = 5; this.asked = false; }
  place(x: number, z: number) { const e = this.match.place(this.me, x, z); if (!e) { this.sync(); this.hooks.state(); } return e; }
  power(p: PowerId) { const e = this.match.power(this.me, p); if (!e) { if (p === 'sangue' && this.deadline) this.deadline += 10000; this.sync(); this.hooks.state(); } return e; }
  decide(o: DecisionOpt) { const s = this.actor(); if (!this.match.decide(s, o)) this.after({ lines: [this.match.msg], foul: false, seat: s }); }
  rack(order: number[]) { const e = this.match.rack(this.me, order); if (!e) { this.sync(); this.arm(); this.hooks.state(); } return e; }
  chalk(color: number) { this.match.doChalk(this.me, color); this.sync(); }
  spill(x: number, z: number, a: number) { if (!this.match.spill(x, z, a)) { this.sync(); this.hooks.state(); } }
  wipe(x: number, z: number) { if (!this.match.wipe(x, z)) { this.sync(); this.hooks.state(); } }
  back() { const u = this.undo.pop(); if (!u || this.simulating) return false; this.match.g = JSON.parse(u.state) as Match['g']; this.match.chalk = JSON.parse(u.chalk) as number[]; this.match.rev++; this.match.over = false; this.match.winner = null; this.sync(); this.hooks.state(); return true; }
  setBalls(bs: BallPos[]) { const g = this.match.g; g.balls = bs.map((b) => ({ ...b })); g.phase = 'aim'; g.bih = null; g.isBreak = false; this.match.rev++; this.sync(); this.hooks.state(); }
  override update(dt: number) {
    super.update(dt); const g = this.match.g;
    if (this.nextAt && (this.nextAt -= dt) <= 0) { this.nextAt = 0; if (this.match.nextRack()) this.after({ lines: [`Partida ${this.match.rackNo} da série.`], foul: false, seat: this.match.g.turn }); }
    if (this.play.active || this.match.over || g.phase === 'over') return;
    if (g.clock && g.phase === 'aim' && g.shotNo > 0) { g.clock.left = Math.max(0, g.clock.left - dt); if (g.clock.left <= 0) { this.match.resign(0, 'O tempo acabou.'); this.after({ lines: ['O tempo acabou.'], foul: true, seat: 0 }); return; } }
    if (this.deadline && Date.now() > this.deadline) { const s = this.actor(); this.match.timeout(); this.after({ lines: [this.match.msg], foul: true, seat: s }); return; }
    const a = this.actor(); if (this.players[a]?.type !== 'bot') return;
    if (!this.asked) { this.asked = true; if (this.match.chalk[a] < 0.4) { this.match.doChalk(a); this.botChalk = true; this.sync(); } this.bot!.postMessage({ p: this.match.pub(), seat: a, level: this.players[a].level ?? 'medio', seed: this.seed + this.match.rev * 7919, budget: 420 }); }
    const b = this.botShot; if (!b || (b.t -= dt * (this.fast ? 6 : 1)) > 0) return; this.botShot = null;
    if (b.move.decision) { this.decideBot(a, b.move.decision); return; }
    if (b.move.place) { this.match.place(a, b.move.place.x, b.move.place.z); this.sync(); this.hooks.state(); }
    if (this.exec(a, b.move.intent!)) { this.match.timeout(); this.after({ lines: [this.match.msg], foul: true, seat: a }); }
  }
  private decideBot(a: number, o: DecisionOpt) { this.match.decide(a, o); this.after({ lines: [this.match.msg], foul: false, seat: a }); }
  override dispose() { super.dispose(); this.bot?.terminate(); }
}

export class OnlineSession extends Session {
  override kind = 'online' as const; override room: RoomPublic | null = null; private queue: Extract<ServerMsg, { t: 'match' }>[] = []; private pend: { id: string; msg: object; at: number; ack: boolean } | null = null; private own = -1; private restN = 0; private started = false; poses = new Map<number, Pose>(); strokes: Stroke[] = []; /** Garrafas apoiadas na mesa da sala, para refazer o salão ao voltar. */ stuff = new Map<number, Fx>();
  constructor(h: Hooks) { super(h); this.play.onEvent = (e) => { if (e.k === 'glass') this.stuff.delete(e.i); h.event(e); }; this.play.onDone = () => { if (this.own !== 0 && this.restN >= this.play.n) this.flush(); else this.busy = true; }; }
  get ready() { return !!this.m; }
  nameOf(s: number) { return this.room?.members.find((q) => q.seat === s)?.name ?? '—'; } lookOf(s: number) { return this.room?.members.find((q) => q.seat === s)?.look ?? null; }
  private flush() { this.busy = false; const q = this.queue.splice(0); for (const m of q) this.apply(m); }
  private apply(m: Extract<ServerMsg, { t: 'match' }>) { this.m = m.m; this.deadline = m.deadline ? m.deadline - net.offset : 0; this.started = true; this.hooks.state(m.note); }
  onMsg(m: ServerMsg) {
    switch (m.t) {
      case 'room': this.room = m.room; this.me = m.room.you; for (const k of [...this.poses.keys()]) if (!m.room.members.some((q) => q.seat === k)) this.poses.delete(k); this.hooks.room?.(); break;
      case 'match': if (this.play.active || this.busy) this.queue.push(m); else this.apply(m); break;
      case 'shot': {
        this.restN = Math.max(this.restN, m.n - 1);
        if (m.seat === this.me && this.own === 0) { this.own = m.n; this.play.n = m.n; break; } // já em reprodução local
        if (this.play.active && this.play.n === m.n) break; // repetição após reconexão
        const late = m.elapsed > 0.05; this.busy = false; this.play.start(m.n, m.before, this.spec.ballRadius, late ? m.elapsed - 0.12 : -0.12, m.dur); this.hooks.shot(this.info(m.seat, m, m.elev, false, m.before)); break;
      }
      case 'snap': if (m.n === this.play.n && m.n !== this.own) this.play.push(m.keys, m.ev); break;
      case 'rest': { this.restN = m.n; if (this.own === m.n) this.own = -1; if (!this.play.active || this.play.n !== m.n) this.flush(); break; }
      case 'ack': if (this.pend?.id === m.id) this.pend = null; break;
      case 'err': if (this.pend && ['tacada', 'desatualizado', 'vez', 'fase', 'power'].includes(m.code)) { this.pend = null; if (this.own === 0) { this.own = -1; this.play.active = false; this.busy = false; this.hooks.state(); } } this.hooks.error(m.msg); break;
      case 'pose': this.poses.set(m.seat, m.p); this.hooks.pose?.(m.seat, m.p); break;
      case 'chat': this.hooks.chat?.(m.seat, m.name, m.text, !!m.quick); break;
      case 'fx': this.keep(m.e); this.hooks.fx?.(m.seat, m.e); break;
      case 'quadro': if (m.all) this.strokes = []; this.strokes.push(...m.s); this.hooks.quadro?.(m.s, !!m.all); break;
      case 'best': this.hooks.best(m.best); break;
      case 'left': this.hooks.left?.(m.why); break;
    }
  }
  /** O atirador simula na hora com o mesmo núcleo. O servidor continua decidindo o resultado. */
  shoot(i: Intent) {
    if (!this.started) return 'Aguarde a partida.'; if (net.state !== 'online') return 'Sem conexão. Tentando voltar.';
    const g = this.m.g, T = this.spec, elev = Math.max(i.elev, minElevation(T, g.balls, i.dir, i.oy));
    const msg = { id: crypto.randomUUID(), rev: this.m.rev, turn: this.me, dir: i.dir, force: i.force, elev: i.elev, ox: i.ox, oy: i.oy, call: i.call, push: i.push || undefined, power: i.power ?? undefined };
    if (!net.send('shot', msg)) return 'Sem conexão.'; this.pend = { id: msg.id, msg, at: performance.now(), ack: false }; this.own = 0;
    const pw = i.power, cs = cueSetup(i, elev, this.m.chalk[this.me], pw), st = strike(T, cs.input, cs.lim);
    const tl = simulate(T, g.balls, st, { mods: modsOf(pw ?? null, () => MODULES[g.mode].legal(g, i.call), this.m.wet, this.hooks.glass?.()) }); this.physMs = tl.diag.ms;
    this.play.start(0, g.balls, T.ballRadius, 0, tl.dur); this.play.push([...tl.tracks], tl.events.map((e, k) => [k, e])); this.hooks.shot(this.info(this.me, i, elev, true, g.balls)); return null;
  }
  /** Depois de reconectar, reenvia a mesma tacada com o mesmo identificador: o servidor ignora repetição. */
  resume() { if (this.pend) net.send('shot', this.pend.msg); }
  place(x: number, z: number) { net.send('place', { rev: this.m.rev, x, z }); return null; }
  power(p: PowerId) { if (!POWERS[p].immediate) return 'Use junto com a tacada.'; net.send('power', { id: crypto.randomUUID(), rev: this.m.rev, power: p }); return null; }
  decide(o: DecisionOpt) { net.send('decide', { rev: this.m.rev, opt: o }); }
  rack(order: number[]) { return net.send('rack', { rev: this.m.rev, order }) ? null : 'Sem conexão.'; }
  chalk(color: number) { net.send('chalk', { c: color }); }
  spill(x: number, z: number, a: number) { net.send('spill', { x, z, a }); }
  wipe(x: number, z: number) { net.send('wipe', { x, z }); }
  /** Cadeiras que alguém tirou do lugar neste salão. */ chairs = new Map<number, Fx>(); private chairsAt = -1;
  private keep(e: Fx) { if (e.i === undefined) return; if (e.k === 'cadeira') { const r = this.room?.settings.room ?? -1; if (r !== this.chairsAt) { this.chairs.clear(); this.chairsAt = r; } if (!e.d) this.chairs.set(e.i, e); return; } if (e.k === 'por') this.stuff.set(e.i, e); else this.stuff.delete(e.i); }
  override fx(e: Fx) { this.keep(e); net.send('fx', { e }); }
  override draw(s?: Stroke) { if (s) this.strokes.push(s); else this.strokes = []; net.send('quadro', { s }); }
}
/** Os três da casa. Começam do padrão, e não do personagem de quem joga, para serem sempre os mesmos. */
const TURMA: Record<Level, Partial<Look>> = {
  facil: { pessoa: 25, hair: 9, beard: 5, brow: 2, skin: 2, eye: 0, hairC: 0, top: 3, jacketC: 1, pants: 0, pantsC: 1, shoes: 0, shoesC: 2, pierce: 4, metal: 1, ear: 1, watch: 0, build: 0.95, head: 1, height: 0.94 },
  medio: { pessoa: 23, hair: 8, beard: 4, brow: 1, skin: 2, eye: 0, hairC: 1, top: 0, topC: 4, pants: 0, pantsC: 4, shoes: 0, shoesC: 0, pierce: 1, metal: 0, ear: 2, neck: 2, mark: 3, watch: 0, build: 0.12, head: 2, height: 1.05, cueBody: 1, tattoo: 5, tatSide: 2, cueText: 'DAVI', engrave: 2 },
  dificil: { pessoa: 24, hair: 7, beard: 0, brow: 2, skin: 4, eye: 0, hairC: 0, top: 0, topC: 1, pants: 1, pantsC: 1, shoes: 0, shoesC: 2, metal: 1, ear: 1, neck: 2, watch: 2, build: 0, head: 2, height: 1.06, glove: 1, cueBody: 3, cueCase: 1, cueText: 'JOSÉ', engrave: 1, frame: 1 },
};
export const botLook = (l: Level): Look => ({ ...DEFAULT_LOOK, ...TURMA[l], name: LEVELS[l].name });
export { teamOf, rng };
