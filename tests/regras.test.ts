import { describe, expect, it } from 'vitest';
import { TABLES, simulate, type SimEvent } from '@krsk/physics';
import { MODES, MODULES, Match, ONLINE_MODES, POWERS, botMove, createGame, decide, factsOf, setTeam, shotScore, timeoutFoul, usePower, type GameState, type Intent, type Mode } from '@krsk/rules';

const I = (o: Partial<Intent> = {}): Intent => ({ dir: 0, force: 0.5, elev: 0, ox: 0, oy: 0, call: null, ...o });
let t = 0;
const hit = (b: number): SimEvent => ({ t: (t += 0.1), k: 'ball', a: 0, b, x: 0, z: 0, v: 1 });
const rail = (a: number): SimEvent => ({ t: (t += 0.1), k: 'cushion', a, x: 0, z: 0, v: 1, jaw: false });
const pot = (a: number, hole = 0): SimEvent => ({ t: (t += 0.1), k: 'pocket', a, hole, x: 0, z: 0, v: 1 });
const game = (mode: Mode, opened = true, o = {}) => { const g = createGame(mode, { seed: 4, breaker: 0, ...o }); if (opened) { g.isBreak = false; g.bih = null; } return g; };
const play = (g: GameState, ev: SimEvent[], i: Partial<Intent> = {}, callAll = true) => { g.bih = null; return MODULES[g.mode].resolve(g, factsOf(ev), I(i), { callAll }); };
const remove = (g: GameState, ...ns: number[]) => g.balls.forEach((b) => { if (ns.includes(b.n)) b.on = false; });
const isOn = (g: GameState, n: number) => g.balls.find((b) => b.n === n)!.on;

describe('montagem', () => {
  it.each(MODES)('%s começa sem bolas sobrepostas', (m) => {
    const g = createGame(m, { seed: 3 }), R = TABLES[g.table].ballRadius;
    for (const a of g.balls) for (const b of g.balls) if (a.n < b.n) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThanOrEqual(2 * R);
  });
});

describe('Bola 8', () => {
  it('grupo definido após a saída e bola anunciada', () => {
    const g = game('bola8');
    expect(play(g, [hit(3), pot(3, 2)], { call: { ball: 3, pocket: 2 } }).keeps).toBe(true);
    expect(g.groups).toEqual(['lisas', 'listradas']);
    const r = play(g, [hit(11), rail(11)], { call: { ball: 3, pocket: 0 } });
    expect(r.foul).toBe(true); expect(r.lines[0]).toContain('11'); expect(g.turn).toBe(1); expect(g.bih).toBe('any');
  });
  it('caçapa errada não mantém a vez', () => { const g = game('bola8'); expect(play(g, [hit(3), pot(3, 2)], { call: { ball: 3, pocket: 1 } }).keeps).toBe(false); expect(g.groups).toBeNull(); expect(g.turn).toBe(1); });
  it('8 antecipada perde', () => { const g = game('bola8'); g.groups = ['lisas', 'listradas']; play(g, [hit(3), pot(8)], { call: { ball: 3, pocket: 0 } }); expect(g.winner).toBe(1); });
  it('8 legal vence, caçapa errada ou suicídio perde', () => {
    for (const [pocket, extra, w] of [[4, [], 0], [1, [], 1], [4, [pot(0)], 1]] as [number, SimEvent[], number][]) {
      const g = game('bola8'); g.groups = ['lisas', 'listradas']; remove(g, 1, 2, 3, 4, 5, 6, 7);
      play(g, [hit(8), pot(8, 4), ...extra], { call: { ball: 8, pocket } }); expect(g.winner).toBe(w);
    }
  });
  it('8 na saída oferece recolocar ou rearmar', () => {
    const g = game('bola8', false); play(g, [hit(1), pot(8)]);
    expect(g.decision).toMatchObject({ seat: 0, opts: ['recolocar8', 'rearmar'] }); decide(g, 'recolocar8', 1); expect(isOn(g, 8)).toBe(true); expect(g.phase).toBe('aim');
  });
  it('saída fraca e falta sem tabela', () => {
    const g = game('bola8', false); play(g, [hit(1), rail(1)]); expect(g.decision?.seat).toBe(1);
    const h = game('bola8'); expect(play(h, [hit(2)], { call: { ball: 2, pocket: 0 } }).lines[0]).toContain('tabela');
  });
  it('rotação em duplas alterna mesmo mantendo a vez', () => {
    const m = new Match({ mode: 'duplas', bestOf: 1, callAll: false, shotClock: 0, assist: false }, 2, ['a', 'b', 'c', 'd']);
    const step = (ev: SimEvent[]) => { const g = m.g; g.bih = null; const s = g.turn; m.pending = { timeline: { events: ev, final: g.balls, dur: 1 } as never, before: g.balls, rec: {} as never, intent: I(), elev: 0 }; m.settle(); return s; };
    m.g.isBreak = false;
    const seats = [step([hit(1), pot(1)]), step([hit(2), pot(2)]), step([hit(3), rail(3)]), step([hit(9), rail(9)]), step([hit(4), rail(4)]), step([hit(9), rail(9)])];
    expect(seats).toEqual([0, 2, 0, 1, 2, 3]);
  });
});

describe('Bola 9 e 10', () => {
  it('menor primeiro, combinação vence, 9 em falta volta', () => {
    const g = game('bola9'); expect(play(g, [hit(5), pot(9)]).lines.join()).toContain('A menor em jogo era a 1'); expect(isOn(g, 9)).toBe(true);
    const h = game('bola9'); play(h, [hit(1), pot(9)]); expect(h.winner).toBe(0);
  });
  it('push-out e devolução', () => {
    const g = game('bola9', false); play(g, [hit(1), pot(3)]); expect(g.canPush).toBe(true);
    expect(play(g, [hit(6)], { push: true }).foul).toBe(false); expect(g.decision?.seat).toBe(1); decide(g, 'devolver', 0); expect(g.turn).toBe(0); expect(g.canPush).toBe(false);
  });
  it('três faltas com aviso', () => {
    const g = game('bola9'); play(g, [hit(5)]); setTeam(g, 0); expect(play(g, [hit(5)]).lines.join()).toContain('duas faltas'); setTeam(g, 0); play(g, [hit(5)]); expect(g.winner).toBe(1);
  });
  it('10: vence só como última; antes disso volta; saída fraca é falta', () => {
    const g = game('bola10'); remove(g, 1, 2, 3, 4, 5, 6, 7, 8, 9); play(g, [hit(10), pot(10, 3)], { call: { ball: 10, pocket: 3 } }); expect(g.winner).toBe(0);
    const e = game('bola10'), r = play(e, [hit(1), pot(10, 3)], { call: { ball: 10, pocket: 3 } }); expect(e.winner).toBeNull(); expect(r.keeps).toBe(true); expect(isOn(e, 10)).toBe(true);
    const b = game('bola10', false); expect(play(b, [hit(1), rail(1)]).foul).toBe(true); expect(b.bih).toBe('any');
    const h = game('bola10'); play(h, [hit(1), pot(10, 3)], { call: { ball: 1, pocket: 3 } }); expect(isOn(h, 10)).toBe(true); expect(h.decision?.opts).toEqual(['jogar', 'devolver']);
  });
});

describe('Par ou Ímpar', () => {
  const mk = () => { const g = game('parimpar'); g.groups = ['pares', 'impares']; return g; };
  it('bola do rival conta para ele', () => { const g = mk(); const r = play(g, [hit(2), pot(1)]); expect(r.keeps).toBe(false); expect(r.lines.join()).toContain('conta para o rival'); });
  it('primeira bola errada é falta', () => { const g = mk(); expect(play(g, [hit(3)]).foul).toBe(true); expect(g.bih).toBe('any'); });
  it('última em falta volta, limpar vence, empate é de quem jogou', () => {
    const g = mk(); remove(g, 2, 4); play(g, [hit(6), pot(6), pot(0)]); expect(isOn(g, 6)).toBe(true); expect(g.phase).toBe('aim');
    const h = mk(); remove(h, 2, 4, 1, 3); play(h, [hit(6), pot(5), pot(6)]); expect(h.winner).toBe(0);
    const k = mk(); remove(k, 1, 3); play(k, [hit(6), pot(5)]); expect(k.winner).toBe(1);
  });
});

describe('Snooker 6', () => {
  it('alternância, reposição e sequência', () => {
    const g = game('snooker6'); play(g, [hit(1), pot(1)]); expect(g.scores[0]).toBe(1); expect(g.sn!.target).toBe('color');
    play(g, [hit(12), pot(12)], { call: { ball: 12, pocket: 0 } }); expect(g.scores[0]).toBe(8); expect(isOn(g, 12)).toBe(true); expect(g.sn!.target).toBe('red');
    remove(g, 2, 3, 4, 5); play(g, [hit(6), pot(6)]); play(g, [hit(11), pot(11)], { call: { ball: 11, pocket: 0 } }); expect(g.sn!.target).toBe(7);
    play(g, [hit(7), pot(7)]); expect(g.sn!.target).toBe(8); expect(isOn(g, 7)).toBe(false);
  });
  it('falta vale a maior bola envolvida', () => { const g = game('snooker6'); play(g, [hit(12), pot(0)]); expect(g.scores).toEqual([0, 7]); expect(g.bih).toBe('D'); });
  it('preta de desempate', () => {
    const g = game('snooker6'); remove(g, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11); g.sn!.target = 12; g.scores = [10, 17];
    play(g, [hit(12), pot(12)]); expect(g.phase).toBe('aim'); expect(isOn(g, 12)).toBe(true);
    setTeam(g, 1); play(g, [hit(12), pot(12)]); expect(g.winner).toBe(1);
  });
});

describe('Contra o relógio e treino', () => {
  it('bônus, falta e fim', () => {
    const g = game('relogio', true, { timeLimit: 100 }); play(g, [hit(1), pot(1)]); expect(g.clock!.left).toBe(105); play(g, [hit(2), pot(0)]); expect(g.clock!.left).toBe(95);
    remove(g, ...Array.from({ length: 14 }, (_, i) => i + 2)); play(g, [hit(15), pot(15)]);
    const h = game('relogio'); remove(h, ...Array.from({ length: 14 }, (_, i) => i + 1)); play(h, [hit(15), pot(15)]); expect(h.winner).toBe(0);
  });
  it('treino e laboratório aceitam posição e repõem a branca', () => { for (const m of ['treino', 'lab'] as const) { const g = game(m, true, { balls: [{ n: 0, x: 0, z: 0, on: true }, { n: 5, x: 0.3, z: 0, on: true }] }); play(g, [hit(5), pot(5), pot(0)]); expect(isOn(g, 0)).toBe(true); expect(g.phase).toBe('aim'); } });
});

describe('Giz', () => {
  const S = { mode: 'treino', bestOf: 1, callAll: false, shotClock: 0, assist: false } as const, hitAt = (m: Match, ox: number, oy = 0) => { const r = m.shoot(0, I({ dir: Math.PI / 2, force: 0.05, ox, oy })); if ('err' in r) throw new Error(r.err); m.settle(); return r.rec.strike.miss; };
  it('com giz não espana nem no efeito máximo; seco espana fora do centro', () => {
    for (let k = 0; k < 24; k++) { const m = new Match(S, 3, ['a']), a = (k / 24) * 6.2832; m.chalk[0] = 0.03; expect(hitAt(m, Math.cos(a) * 0.7, Math.sin(a) * 0.7)).toBe(false); }
    const m = new Match(S, 3, ['a']); m.chalk[0] = 0; expect(hitAt(m, 0.4)).toBe(true); expect(hitAt(m, 0.1)).toBe(false); m.doChalk(0, 1); expect(m.pub().chalkC[0]).toBe(1); expect(hitAt(m, 0.4)).toBe(false);
  });
  it('a camada gasta mais com efeito e acaba', () => {
    const shots = (ox: number) => { const m = new Match(S, 3, ['a']); let n = 0; while (m.chalk[0] > 0 && n < 20) { hitAt(m, ox); n++; } return n; }; expect(shots(0)).toBe(7); expect(shots(0.7)).toBeLessThan(5); expect(shots(0.7)).toBeGreaterThan(2);
  });
});
describe('Arcade', () => {
  const S = { mode: 'arcade', bestOf: 1, callAll: false, shotClock: 30, assist: false } as const;
  const mk = (pw: (keyof typeof POWERS)[]) => { const m = new Match(S, 2, ['a', 'b'], [pw, pw]); m.g.isBreak = false; m.g.bih = null; m.g.arcade!.energy = [4, 4]; return m; };
  it('energia, custo, recarga e um por tacada', () => {
    const g = mk(['aguia', 'freio', 'sangue']).g; expect(usePower(g, 0, 'estilingue')).toMatch(/não escolheu/); expect(usePower(g, 0, 'aguia')).toBeNull(); expect(g.arcade!.energy[0]).toBe(2);
    expect(usePower(g, 0, 'sangue')).toMatch(/Só um/); expect(usePower(g, 1, 'sangue')).toMatch(/vez/);
  });
  it('recarga dura dois turnos próprios', () => {
    const m = mk(['freio', 'giz', 'sangue']); const turn = (seat: number, power?: 'freio') => { setTeam(m.g, seat); m.g.bih = null; const r = m.shoot(seat, I({ dir: Math.PI / 2, force: 0.05, power })); if ('err' in r) return r.err; m.settle(); return null; };
    m.g.arcade!.energy = [2, 2]; m.g.arcade!.energy[0] = 4;
    expect(turn(0, 'freio')).toBeNull(); m.g.arcade!.energy[0] = 4; expect(turn(0, 'freio')).toMatch(/Recarregando/); expect(turn(0)).toBeNull(); expect(turn(0, 'freio')).toMatch(/Recarregando/); expect(turn(0)).toBeNull(); expect(turn(0, 'freio')).toBeNull();
  });
  it('cada poder altera só o previsto e expira', () => {
    const cue = (m: Match, i: Partial<Intent>) => { m.g.turn = 0; m.g.arcade!.used = false; const r = m.shoot(0, I({ dir: 0, force: 0.6, ...i })); if ('err' in r) throw new Error(r.err); const out = { tl: r.timeline, s: r.rec.strike }; m.pending = null; m.simulating = false; return out; };
    const m = mk(['freio', 'estilingue', 'giz']), base = cue(m, {});
    const v = (s: { vx: number; vz: number }) => Math.hypot(s.vx, s.vz);
    m.g.arcade!.energy = [4, 4]; expect(v(cue(m, { power: 'estilingue' }).s) / v(base.s)).toBeCloseTo(1.2, 6);
    m.g.arcade!.energy = [4, 4]; const fr = cue(m, { power: 'freio' }); expect(fr.s).toEqual(base.s); expect(fr.tl.final[0]).not.toEqual(base.tl.final[0]);
    m.g.arcade!.energy = [4, 4]; m.chalk[0] = 0; expect(cue(m, { ox: 0.55 }).s.miss).toBe(true); const gz = cue(m, { power: 'giz', ox: 0.55 }).s; expect(gz.miss).toBe(false); expect(m.chalk[0]).toBe(0); m.chalk[0] = 1; expect(Math.abs(gz.wy)).toBeGreaterThan(Math.abs(cue(m, { ox: 0.55 }).s.wy)); m.chalk[0] = 1;
    expect(cue(m, {}).tl.final).toEqual(base.tl.final);
    const b = mk(['borracha', 'giz', 'sangue']); b.g.balls = b.g.balls.filter((q) => q.n === 0 || q.n === 1); const lone = (o: object) => simulate(TABLES.pool9, [{ n: 0, x: 0, z: 0, on: true }], { vx: 3, vz: 0, wx: 0, wy: 0, wz: 0, miss: false }, { mods: o, trackEnergy: true });
    const n = lone({}), k = lone({ rubber: true }); expect(k.dur).toBeGreaterThan(n.dur); expect(Math.max(...k.diag.energy)).toBeLessThanOrEqual(k.diag.e0);
  });
  it('clássico rejeita poder', () => { const m = new Match({ ...S, mode: 'bola8' }, 2, ['a', 'b']); m.g.bih = null; expect(m.shoot(0, I({ power: 'freio' }))).toMatchObject({ err: expect.stringContaining('Arcade') }); });
});

describe('partida', () => {
  it('estouro do tempo, série e reinício', () => {
    const m = new Match({ mode: 'bola9', bestOf: 3, callAll: false, shotClock: 30, assist: false }, 2, ['a', 'b']);
    timeoutFoul(m.g); expect(m.g.turn).toBe(1); m.g.isBreak = false; m.g.bih = null; setTeam(m.g, 0); m.g.fouls = [2, 0]; m.timeout(); expect(m.wins).toEqual([0, 1]); expect(m.over).toBe(false); expect(m.nextRack()).toBe(true); expect(m.g.turn).toBe(1); expect(m.g.isBreak).toBe(true);
  });
  it('recusa fora da vez, durante a simulação e branca inválida', () => {
    const m = new Match({ mode: 'bola8', bestOf: 1, callAll: true, shotClock: 0, assist: false }, 2, ['a', 'b']);
    expect(m.shoot(1, I())).toHaveProperty('err'); expect(m.place(0, 0.5, 0)).toBeTruthy(); expect(m.place(0, -0.9, 0.1)).toBeNull();
    expect(m.shoot(0, I({ force: 0.9 }))).toHaveProperty('timeline'); expect(m.shoot(0, I())).toHaveProperty('err'); expect(m.place(0, -0.9, 0)).toBeTruthy(); m.settle();
  });
  it('destaque pontua combinação acima de bola simples', () => {
    const m = new Match({ mode: 'treino', bestOf: 1, callAll: false, shotClock: 0, assist: false }, 1, ['a'], undefined, { balls: [{ n: 0, x: 0.6, z: 0, on: true }, { n: 1, x: 0.8, z: 0.2, on: true }] });
    const a = m.shoot(0, I({ dir: Math.PI / 4, force: 0.4 })); if ('err' in a) throw 0;
    expect(shotScore(a, { foul: false, lines: [], potted: [1], keeps: true }).score).toBeGreaterThan(5);
  });
});

describe('bot', () => {
  it.each(ONLINE_MODES)('termina uma partida de %s respeitando o árbitro', (mode) => {
    const m = new Match({ mode, bestOf: 1, callAll: mode !== 'arcade', shotClock: 0, assist: false }, 11, ['a', 'b', 'c', 'd']);
    let shots = 0, fouls = 0, pots = 0, rejected = 0;
    while (!m.over && shots < 260) {
      const s = m.g.phase === 'decision' ? m.g.decision!.seat : m.g.turn, b = botMove(m.pub(), s, 'dificil', 1000 + shots, 60);
      if (b.decision) { expect(m.decide(s, b.decision)).toBeNull(); continue; }
      if (b.place) expect(m.place(s, b.place.x, b.place.z)).toBeNull();
      const r = m.shoot(s, b.intent!);
      if ('err' in r) { rejected++; m.timeout(); continue; }
      const q = m.settle(); shots++; fouls += +q.foul; pots += q.potted.length;
    }
    console.log(mode, { shots, fouls, pots, rejected, fim: m.g.reason });
    expect(m.over).toBe(true); expect(rejected).toBeLessThan(4);
  }, 120000);
  it('mesma semente, mesma decisão dentro do orçamento folgado', () => {
    const m = new Match({ mode: 'parimpar', bestOf: 1, callAll: false, shotClock: 0, assist: false }, 5, ['a', 'b']);
    expect(botMove(m.pub(), 1, 'facil', 9).intent).toEqual(botMove(m.pub(), 1, 'facil', 9).intent);
  });
});
