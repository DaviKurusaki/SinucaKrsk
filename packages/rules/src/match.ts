import { MAX_CUE_SPEED, STEEP_ELEV, TABLES, isFree, minElevation, simulate, strike, type BallPos, type CueInput, type CueLimits, type Mods, type SimEvent, type Stand, type Timeline, type Wet } from '@krsk/physics';
import { MODULES, createGame, rackByHand, decide, endTurnArcade, partnerNext, setTeam, teamGroup, timeoutFoul, usePower, win, type GameOpts } from './games.ts';
import { POWERS, factsOf, teamOf, type DecisionOpt, type GameState, type Intent, type Mode, type PowerId, type Ruling, type ShotRecord } from './types.ts';

export interface MatchSettings { mode: Mode; bestOf: 1 | 3 | 5; callAll: boolean; shotClock: number; assist: boolean; timeLimit?: number }
export interface MatchPublic { g: GameState; rev: number; wins: [number, number]; rackNo: number; bestOf: number; over: boolean; winner: number | null; chalk: number[]; /** Cor do giz na sola de cada um. */ chalkC: number[]; /** Cerveja derramada no pano. */ wet: Wet[]; callAll: boolean; assist: boolean; shotClock: number }
export interface Accepted { timeline: Timeline; before: BallPos[]; rec: ShotRecord; intent: Intent; elev: number }

/** Com giz na sola o taco não espana em nenhum ponto que o jogador alcança. Seco, espana assim que sai do centro. */
export const CHALKED_SAFE = 0.72, DRY_SAFE = 0.28;
export const safeZone = (chalk: number) => (chalk > 0 ? CHALKED_SAFE : DRY_SAFE);
/** Gasto por tacada: cerca de seis no centro da bola ou três com muito efeito. */
export const chalkAfter = (chalk: number, off: number) => { const c = chalk - 0.16 - 0.22 * off; return c > 0.02 ? c : 0; };
/** Taco pronto para a física, igual no servidor, na partida local e na prévia. O Giz de Mestre firma a sola e aumenta o efeito. */
export function cueSetup(i: Pick<Intent, 'dir' | 'force' | 'ox' | 'oy'>, elev: number, chalk: number, pw: PowerId | null = null): { input: CueInput; lim: CueLimits } {
  const k = pw === 'giz' ? 1.2 : 1;
  return { input: { dir: i.dir, elev, ox: i.ox * k, oy: i.oy * k, power: Math.min(1, i.force) }, lim: { vmax: MAX_CUE_SPEED * (pw === 'estilingue' ? 1.2 : 1), safe: pw === 'giz' ? 1 : safeZone(chalk) } };
}
export const bihOk = (g: GameState, x: number, z: number) => {
  const T = TABLES[g.table];
  if (!g.bih || !isFree(T, g.balls, x, z, 0)) return false;
  if (g.bih === 'kitchen') return x <= T.headX + 1e-9;
  if (g.bih === 'D') return x <= T.headX + 1e-9 && Math.hypot(x - T.headX, z) <= 0.292 + 1e-9;
  return true;
};

/** Quantas poças cabem no pano e quantas tacadas uma demora para secar. */
export const MAX_WET = 4, WET_SHOTS = 8;
/** O que muda a física desta tacada: poderes e pano molhado. Igual no servidor, na partida local e na prévia. */
export const modsOf = (pw: PowerId | null, legal: () => number[], wet: Wet[] = [], glass: Stand[] = []): Mods => ({ ...(pw === 'freio' && { brake: legal() }), ...(pw === 'borracha' && { rubber: true }), ...(wet.length && { wet: wet.map((q) => ({ ...q })) }), /* mesma ordem em todo lugar */ ...(glass.length && { glass: [...glass].sort((a, b) => a.i - b.i) }) });

const hitOnly = ({ glass, ...m }: Mods, tl: Timeline): Mods => { const l = glass?.filter((q) => tl.events.some((e) => e.k === 'glass' && e.i === q.i)); return l?.length ? { ...m, glass: l } : m; };
export class Match {
  g: GameState; rev = 1; wins: [number, number] = [0, 0]; rackNo = 1; over = false; winner: number | null = null;
  chalk: number[]; chalkC = [0, 0, 0, 0]; wet: Wet[] = []; /** Garrafas de pé na tabela; quem cuida do salão preenche antes da tacada. */ stand: Stand[] = []; best: ShotRecord | null = null; simulating = false; last: ShotRecord | null = null;
  settings: MatchSettings; seed: number; names: string[]; powers?: PowerId[][];
  private firstBreaker: number;
  constructor(settings: MatchSettings, seed: number, names: string[], powers?: PowerId[][], extra: Partial<GameOpts> = {}) {
    this.settings = settings; this.seed = seed; this.names = names; this.powers = powers;
    this.firstBreaker = seed % 2;
    this.g = createGame(settings.mode, { seed, breaker: this.firstBreaker, powers, timeLimit: settings.timeLimit, ...extra });
    this.chalk = Array(4).fill(1);
  }
  get mod() { return MODULES[this.settings.mode]; }
  pub(): MatchPublic { return { g: this.g, rev: this.rev, wins: this.wins, rackNo: this.rackNo, bestOf: this.settings.bestOf, over: this.over, winner: this.winner, chalk: this.chalk, chalkC: this.chalkC, wet: this.wet, callAll: this.settings.callAll, assist: this.settings.assist, shotClock: this.settings.shotClock }; }

  private guard(seat: number, phase: 'aim' | 'decision') {
    if (this.over || this.g.phase === 'over') return 'A partida acabou.';
    if (this.simulating) return 'As bolas ainda estão rolando.';
    if (this.g.phase !== phase) return phase === 'aim' ? 'Há uma decisão pendente.' : 'Não há decisão pendente.';
    if ((phase === 'aim' ? this.g.turn : this.g.decision!.seat) !== seat) return 'Não é a sua vez.';
    return null;
  }
  place(seat: number, x: number, z: number): string | null {
    const e = this.guard(seat, 'aim');
    if (e) return e;
    if (!bihOk(this.g, x, z)) return 'A branca não pode ficar aí.';
    this.g.balls[0].x = x; this.g.balls[0].z = z; this.rev++;
    return null;
  }
  /** Só antes da saída, com todas as bolas na mesa. */
  canRack(seat: number) { return !this.guard(seat, 'aim') && this.g.isBreak && !!this.mod.hand && this.g.balls.every((b) => b.on || !b.n); }
  rack(seat: number, order: number[]): string | null {
    const e = this.guard(seat, 'aim'); if (e) return e; if (!this.canRack(seat)) return 'A mesa só é montada antes da saída.';
    const r = rackByHand(this.mod, order, this.seed + this.rev * 17); if (typeof r === 'string') return r;
    const c = this.g.balls[0], T = TABLES[this.g.table]; this.g.balls = [c, ...r]; if (c.on && !isFree(T, this.g.balls, c.x, c.z, 0)) { c.x = T.headX; c.z = 0; }
    this.rev++; return null;
  }
  doChalk(seat: number, color = this.chalkC[seat]) { this.chalk[seat] = 1; this.chalkC[seat] = color; }
  /** Derramou bebida no pano. A mancha freia as bolas e seca depois de algumas tacadas. */
  spill(x: number, z: number, amount: number): string | null {
    const T = TABLES[this.g.table];
    if (this.over || this.simulating) return 'Espere as bolas pararem.';
    if (Math.abs(x) > T.length / 2 || Math.abs(z) > T.width / 2) return 'Isso não é o pano.';
    if (this.wet.length >= MAX_WET) this.wet.shift();
    this.wet.push({ x, z, r: 0.07 + 0.09 * Math.sqrt(Math.min(1, Math.max(0, amount))), d: WET_SHOTS }); this.rev++;
    return null;
  }
  /** Passa um pano seco na poça mais próxima do ponto. */
  wipe(x: number, z: number): string | null {
    if (this.simulating) return 'Espere as bolas pararem.';
    const i = this.wet.reduce((b, q, k) => { const d = Math.hypot(q.x - x, q.z - z); return d < q.r + 0.1 && (b < 0 || d < Math.hypot(this.wet[b].x - x, this.wet[b].z - z)) ? k : b; }, -1);
    if (i < 0) return 'O pano está seco.';
    this.wet.splice(i, 1); this.rev++;
    return null;
  }
  power(seat: number, id: PowerId): string | null {
    const e = this.guard(seat, 'aim');
    if (e) return e;
    if (!POWERS[id].immediate) return 'Esse poder é usado junto com a tacada.';
    const r = usePower(this.g, seat, id);
    if (!r) this.rev++;
    return r;
  }
  decide(seat: number, opt: DecisionOpt): string | null {
    const e = this.guard(seat, 'decision');
    if (e) return e;
    if (!this.g.decision!.opts.includes(opt)) return 'Opção inválida.';
    this.msg = decide(this.g, opt, this.seed + this.rev * 13); this.rev++;
    return null;
  }
  msg = '';
  timeout() { this.msg = timeoutFoul(this.g); this.rev++; this.closeRack(); }
  resign(team: number, why: string) { win(this.g, team ^ 1, why); this.over = true; this.winner = team ^ 1; this.simulating = false; this.rev++; }

  /** Valida e simula. O resultado só entra no estado em `settle`, quando a animação termina. */
  shoot(seat: number, i: Intent): { err: string } | Accepted {
    const e = this.guard(seat, 'aim');
    if (e) return { err: e };
    const g = this.g, T = TABLES[g.table], cue = g.balls[0];
    if (!cue.on) return { err: 'Posicione a branca.' };
    if (i.push && !g.canPush) return { err: 'Push-out não está disponível.' };
    if (this.mod.needsCall(g, this.settings.callAll) && !i.push) {
      if (!i.call) return { err: 'Anuncie a bola e a caçapa, ou uma defesa.' };
      if (typeof i.call === 'object' && !g.balls.some((b) => b.on && b.n === (i.call as { ball: number }).ball && b.n > 0)) return { err: 'A bola anunciada não está na mesa.' };
    }
    const min = minElevation(T, g.balls, i.dir, i.oy);
    if (min > STEEP_ELEV) return { err: 'O taco não tem espaço nessa direção.' };
    if (i.power) {
      if (POWERS[i.power].immediate) return { err: 'Esse poder é ativado antes da tacada.' };
      const r = usePower(g, seat, i.power);
      if (r) return { err: r };
    }
    const elev = Math.min(STEEP_ELEV, Math.max(min, i.elev)), pw = i.power ?? null;
    const cs = cueSetup(i, elev, this.chalk[seat], pw), s = strike(T, cs.input, cs.lim);
    const mods = modsOf(pw, () => this.mod.legal(g, i.call), this.wet, this.stand), before = g.balls.map((b) => ({ ...b }));
    const timeline = simulate(T, before, s, { mods });
    this.simulating = true; this.rev++;
    if (pw !== 'giz') this.chalk[seat] = chalkAfter(this.chalk[seat], Math.hypot(i.ox, i.oy));
    const rec: ShotRecord = { table: g.table, mode: g.mode, before, strike: s, /* o replay só precisa das garrafas atingidas */ mods: hitOnly(mods, timeline), dir: i.dir, elev, seat, by: this.names[seat] ?? '', score: 0, label: '', final: timeline.final };
    this.pending = { timeline, before, rec, intent: i, elev };
    return this.pending;
  }
  pending: Accepted | null = null;

  settle(): Ruling {
    const p = this.pending!, g = this.g, seat = g.turn, team = teamOf(seat), f = factsOf(p.timeline.events);
    for (const b of p.timeline.final) { const q = g.balls.find((k) => k.n === b.n)!; if (b.on) { q.x = b.x; q.z = b.z; } }
    g.bih = null; g.shotNo++; this.wet = this.wet.map((q) => ({ ...q, d: q.d - 1 })).filter((q) => q.d > 0);
    if (g.seats === 4) g.partner[team] = 1 - g.partner[team];
    const r = this.mod.resolve(g, f, p.intent, { callAll: this.settings.callAll });
    g.run = r.keeps ? g.run + 1 : 0;
    if (g.arcade) {
      if (!r.foul && r.potted.length) g.scores[team] += 10 * r.potted.length + 5 * (g.run - 1 > 0 ? g.run - 1 : 0);
      g.arcade.active = null; g.arcade.used = false;
      // Turno encerrado: recupera energia e avança a recarga.
      if (!r.keeps) endTurnArcade(g, seat);
    }
    const h = shotScore(p, r);
    p.rec.score = h.score; p.rec.label = h.label;
    if (h.score > 0 && h.score > (this.best?.score ?? 0)) this.best = p.rec;
    this.last = p.rec; this.pending = null; this.simulating = false; this.rev++;
    this.closeRack();
    return r;
  }
  private closeRack() {
    if (this.g.phase !== 'over') return;
    const w = this.g.winner!;
    this.wins[w]++;
    if (this.wins[w] > this.settings.bestOf / 2 || this.g.seats === 1) { this.over = true; this.winner = w; }
  }
  /** Próxima partida da série: a saída alterna. */
  nextRack() {
    if (this.over || this.g.phase !== 'over') return false;
    this.rackNo++; this.seed += 101;
    this.g = createGame(this.settings.mode, { seed: this.seed, breaker: (this.firstBreaker + this.rackNo - 1) % 2, powers: this.powers, timeLimit: this.settings.timeLimit });
    this.rev++;
    return true;
  }
  legal(i: Intent['call'] = null) { return this.mod.legal(this.g, i); }
}

/** Pontua a jogada para "A tacada da noite". */
export function shotScore(p: Accepted, r: Ruling): { score: number; label: string } {
  if (r.foul || !r.potted.length || p.intent.push) return { score: 0, label: '' };
  let best = 0, label = '';
  const ev = p.timeline.events, pos = new Map(p.before.map((b) => [b.n, b]));
  for (const n of r.potted) {
    const end = ev.findIndex((e) => e.k === 'drop' && e.a === n);
    if (end < 0) continue;
    let banks = 0, kicks = 0, combo = -1, firstHit = false;
    const chain: SimEvent[] = ev.slice(0, end);
    for (const e of chain) {
      if (e.k === 'cushion' && !e.jaw) { if (e.a === n) banks++; if (e.a === 0 && !firstHit) kicks++; }
      if (e.k === 'ball') { firstHit = true; if (e.a === n || e.b === n) combo += e.a === 0 || e.b === 0 ? 1 : 2; }
    }
    combo = Math.max(0, combo);
    const h = ev[end] as { x: number; z: number }, o = pos.get(n)!, c = pos.get(0)!;
    const d1 = Math.hypot(o.x - c.x, o.z - c.z), d2 = Math.hypot(h.x - o.x, h.z - o.z);
    const cos = ((o.x - c.x) * (h.x - o.x) + (o.z - c.z) * (h.z - o.z)) / (d1 * d2 || 1), cut = 1 - Math.max(0, cos);
    const s = 10 + 22 * Math.min(2, combo) + 25 * Math.min(3, banks) + 18 * Math.min(3, kicks) + 8 * d1 + 10 * d2 + 25 * cut + 12 * (r.potted.length - 1);
    if (s > best) { best = s; label = [combo && 'combinação', banks && `${banks} tabela${banks > 1 ? 's' : ''}`, kicks && 'branca pela tabela', r.potted.length > 1 && `${r.potted.length} bolas`, cut > 0.4 && 'corte fino', d1 + d2 > 2 && 'bola longa'].filter(Boolean).join(', ') || 'bola na conta'; }
  }
  return { score: Math.round(best), label };
}

export { MODULES, partnerNext, setTeam, teamGroup };
