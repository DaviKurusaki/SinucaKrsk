import { TABLES, rng, spotBall, isFree, type BallPos } from '@krsk/physics';
import { MAX_ENERGY, POWERS, SN_NAMES, ballName, groupOf, snValue, teamOf, type Call, type DecisionOpt, type Facts, type GameState, type Group, type Intent, type Mode, type PowerId, type Ruling } from './types.ts';

export interface GameOpts { seed: number; breaker?: number; callAll?: boolean; timeLimit?: number; powers?: PowerId[][]; balls?: BallPos[] }

export interface Module {
  title: string; summary: string; source: string; seats: number; table: 'pool9' | 'snooker12';
  rack(seed: number): BallPos[];
  /** Montagem à mão: quantas bolas em cada fileira e o que a regra exige. `check` devolve o motivo da recusa. */
  hand?: { rows: number[]; check(order: number[]): string | null };
  init?(g: GameState, o: GameOpts): void;
  /** Bolas que podem ser tocadas primeiro. */
  legal(g: GameState, call: Call): number[];
  needsCall(g: GameState, callAll: boolean): boolean;
  resolve(g: GameState, f: Facts, i: Intent, o: { callAll: boolean }): Ruling;
}

const P = TABLES.pool9, S = TABLES.snooker12;
const on = (g: GameState) => g.balls.filter((b) => b.on && b.n > 0).map((b) => b.n);
const other = (t: number) => 1 - t;
const list = (ns: (number | string)[]) => (ns.length < 2 ? ns.join('') : ns.slice(0, -1).join(', ') + ' e ' + ns[ns.length - 1]);

function triangle(rows: number[][], seed: number, x0 = P.footX, R = P.ballRadius): BallPos[] {
  const r = rng(seed), out: BallPos[] = [];
  rows.forEach((row, i) => row.forEach((n, j) => out.push({ n, x: x0 + i * (R * Math.sqrt(3) + 6e-5) + r() * 3e-5, z: (j - (row.length - 1) / 2) * (2 * R + 6e-5) + r() * 3e-5, on: true })));
  return out.sort((a, b) => a.n - b.n);
}
const cue = (x = P.headX, z = 0): BallPos => ({ n: 0, x, z, on: true });
/** Refaz o triângulo na ordem escolhida pelo jogador, com a mesma folga da montagem automática. */
export function rackByHand(m: Module, order: number[], seed: number): BallPos[] | string {
  if (!m.hand) return 'Esta modalidade não tem montagem à mão.';
  const need = m.rack(seed).map((b) => b.n).filter((n) => n > 0).sort((a, b) => a - b), got = [...order].sort((a, b) => a - b);
  if (got.length !== need.length || got.some((n, i) => n !== need[i])) return 'Faltam bolas no triângulo.';
  const e = m.hand.check(order); if (e) return e;
  let k = 0; return triangle(m.hand.rows.map((n) => order.slice(k, (k += n))), seed);
}
function shuffle<T>(a: T[], seed: number) { const r = rng(seed); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export function spot(g: GameState, n: number, x = P.footX, z = 0) {
  const b = g.balls.find((q) => q.n === n)!;
  Object.assign(b, spotBall(TABLES[g.table], g.balls, x, z, n), { on: true });
}

/** Passa a vez. Em duplas alterna os parceiros a cada tacada, mesmo quando a dupla continua. */
export function setTeam(g: GameState, team: number) { g.turn = g.seats === 4 ? team + 2 * g.partner[team] : g.seats === 1 ? 0 : team; }
export function nextSeat(g: GameState): number { const t = other(teamOf(g.turn)); return g.seats === 4 ? t + 2 * g.partner[t] : g.seats === 1 ? 0 : t; }
/** Quem joga depois se a dupla continuar na mesa. */
export const partnerNext = (g: GameState) => (g.seats === 4 ? teamOf(g.turn) + 2 * (1 - g.partner[teamOf(g.turn)]) : g.turn);

export function win(g: GameState, team: number, reason: string) { g.phase = 'over'; g.winner = team; g.reason = reason; g.bih = null; g.decision = null; }
const ask = (g: GameState, team: number, opts: DecisionOpt[], why: string) => { setTeam(g, team); g.phase = 'decision'; g.decision = { seat: g.turn, opts, why }; };

function commonFouls(g: GameState, f: Facts, needRail: boolean): string[] {
  const l: string[] = [];
  if (f.cue) l.push('A branca caiu.');
  if (f.first === null) l.push('A branca não tocou em nenhuma bola.');
  else if (needRail && !f.rail && !f.potted.length) l.push('Depois do contato, nenhuma bola chegou a uma tabela.');
  if (f.off.length) l.push(`Bola fora da mesa: ${list(f.off.map((n) => ballName(g.mode, n)))}.`);
  return l;
}
const applyPots = (g: GameState, f: Facts) => { for (const n of [...f.potted.map((p) => p.n), ...f.off]) g.balls.find((b) => b.n === n)!.on = false; if (f.cue) g.balls[0].on = false; };
const giveHand = (g: GameState, team: number, kind: 'any' | 'kitchen' | 'D') => { setTeam(g, team); g.bih = kind; if (!g.balls[0].on || (kind !== 'any' && g.balls[0].x > TABLES[g.table].headX) || (kind === 'D' && Math.hypot(g.balls[0].x - TABLES[g.table].headX, g.balls[0].z) > 0.292)) { g.balls[0].on = false; const T = TABLES[g.table]; Object.assign(g.balls[0], spotBall(T, g.balls, T.headX, 0, 0), { on: true }); } };

export const teamGroup = (g: GameState, team: number) => g.groups?.[team] ?? null;
const groupLeft = (g: GameState, gr: Group) => on(g).filter((n) => (gr === 'pares' ? n % 2 === 0 : gr === 'impares' ? n % 2 === 1 : groupOf(n) === gr));

const eight: Module = {
  title: 'Bola 8', seats: 2, table: 'pool9',
  summary: 'Encaçape todas as bolas do seu grupo (lisas 1 a 7 ou listradas 9 a 15) e depois a 8 na caçapa anunciada. Os grupos são definidos na primeira bola anunciada que cair depois da saída. Falta dá branca na mão ao rival. Encaçapar a 8 antes da hora, na caçapa errada ou com falta perde a partida.',
  source: 'Baseado nas regras WPA de Bola 8, edição de 15/09/2025. Simplificação: após suicídio na saída, a branca fica atrás da linha, sem restrição de direção.',
  rack(seed) {
    const rest = shuffle([2, 3, 4, 5, 6, 7, 10, 11, 12, 13, 14, 15], seed), [a, b] = seed % 2 ? [2, 10] : [10, 2];
    const r = rest.filter((n) => n !== a && n !== b);
    return [cue(), ...triangle([[1], [9, r[0]], [r[1], 8, r[2]], [r[3], r[4], r[5], r[6]], [a, r[7], r[8], r[9], b]], seed)];
  },
  hand: { rows: [1, 2, 3, 4, 5], check: (o) => (o[4] !== 8 ? 'A 8 vai no centro, no meio da terceira fileira.' : groupOf(o[10]) === groupOf(o[14]) ? 'Nos dois cantos da base vai uma bola de 1 a 7 e uma de 9 a 15.' : null) },
  legal(g) {
    const all = on(g), gr = teamGroup(g, teamOf(g.turn));
    if (g.isBreak) return all;
    if (!gr) return all.filter((n) => n !== 8);
    const mine = groupLeft(g, gr);
    return mine.length ? mine : [8];
  },
  needsCall(g, callAll) { return !g.isBreak && (callAll || this.legal(g, null)[0] === 8); },
  resolve(g, f, i, o) {
    const me = teamOf(g.turn), opp = other(me), legal = this.legal(g, null), gr = teamGroup(g, me), ns = f.potted.map((p) => p.n), eightDown = ns.includes(8) || f.off.includes(8);
    const lines = commonFouls(g, f, !g.isBreak);
    if (f.first !== null && !legal.includes(f.first)) lines.push(f.first === 8 ? 'Você tocou primeiro na 8. Ela só vale quando seu grupo acabar.' : `Você tocou primeiro na ${f.first}, ${groupOf(f.first)}. Seu grupo é ${gr}.`);
    const foul = lines.length > 0;
    applyPots(g, f);
    if (g.isBreak) {
      if (eightDown) { ask(g, foul ? opp : me, ['recolocar8', 'rearmar'], foul ? 'A 8 caiu na saída, com falta.' : 'A 8 caiu na saída.'); g.bih = foul ? 'kitchen' : null; return { foul, lines: [...lines, 'A 8 caiu na saída: ela pode voltar para a mesa ou a saída é refeita.'], potted: ns, keeps: !foul }; }
      if (foul) { g.isBreak = false; giveHand(g, opp, 'kitchen'); return { foul, lines, potted: ns, keeps: false }; }
      if (!ns.length && f.railBalls < 4) { ask(g, opp, ['aceitar', 'rearmar'], 'Saída fraca: menos de quatro bolas nas tabelas.'); return { foul: false, lines: ['Saída irregular: nenhuma bola caiu e menos de quatro foram às tabelas.'], potted: ns, keeps: false }; }
      g.isBreak = false;
      setTeam(g, ns.length ? me : opp);
      return { foul, lines: ns.length ? [`Boa saída: caiu ${list(ns)}. A mesa continua aberta.`] : ['Saída válida. Mesa aberta.'], potted: ns, keeps: ns.length > 0 };
    }
    if (eightDown) {
      const h = f.potted.find((p) => p.n === 8)?.hole, okCall = typeof i.call === 'object' && i.call?.ball === 8 && i.call.pocket === h;
      if (legal[0] === 8 && !foul && okCall) { win(g, me, 'A 8 caiu na caçapa anunciada.'); return { foul, lines: ['A 8 caiu na caçapa anunciada. Fim de jogo!'], potted: ns, keeps: true }; }
      const why = legal[0] !== 8 ? 'A 8 caiu antes da hora.' : foul ? 'A 8 caiu com falta.' : 'A 8 caiu em caçapa diferente da anunciada.';
      win(g, opp, why); return { foul, lines: [...lines, why], potted: ns, keeps: false };
    }
    if (foul) { giveHand(g, opp, 'any'); return { foul, lines, potted: ns, keeps: false }; }
    if (i.call === 'defesa') { setTeam(g, opp); return { foul, lines: ['Defesa anunciada. A vez passa.'], potted: ns, keeps: false }; }
    const call = i.call, called = o.callAll ? f.potted.filter((p) => call && p.n === call.ball && p.hole === call.pocket).map((p) => p.n) : ns;
    const out: string[] = [];
    let keeps = false;
    if (!g.groups) {
      const k = called.map(groupOf).find(Boolean);
      if (k) { const o2: Group = k === 'lisas' ? 'listradas' : 'lisas'; g.groups = me === 0 ? [k, o2] : [o2, k]; out.push(`Você fica com as ${k}.`); keeps = true; }
    } else keeps = called.some((n) => groupOf(n) === gr);
    if (ns.length) out.unshift(`Caiu ${list(ns)}.`);
    if (ns.length && !keeps) out.push(o.callAll ? 'Não era a bola e a caçapa anunciadas. A vez passa.' : 'Nenhuma era do seu grupo. A vez passa.');
    setTeam(g, keeps ? me : opp);
    return { foul, lines: out.length ? out : ['Nada caiu. A vez passa.'], potted: ns, keeps };
  },
};

function rotation(money: 9 | 10): Module {
  const ten = money === 10;
  return {
    title: `Bola ${money}`, seats: 2, table: 'pool9',
    summary: ten
      ? 'Toque sempre primeiro na menor bola. Anuncie bola e caçapa. Vence quem encaçapar a 10 anunciada quando ela for a última bola. Se cair antes, ela volta para a marca. Bola não anunciada que cai dá ao rival a escolha de jogar ou devolver. Três faltas seguidas perdem.'
      : 'Toque sempre primeiro na menor bola. Vence quem encaçapar a 9 em tacada legal, inclusive por combinação. Depois da saída válida há direito a um push-out. Três faltas seguidas perdem.',
    source: `Baseado nas regras WPA de Bola ${money}, edição de 15/09/2025.${ten ? '' : ' Simplificação: a saída não exige três bolas além da linha de cabeceira.'}`,
    rack(seed) {
      if (ten) { const r = shuffle([2, 3, 4, 5, 6, 7, 8, 9], seed); return [cue(), ...triangle([[1], [r[0], r[1]], [r[2], 10, r[3]], [r[4], r[5], r[6], r[7]]], seed)]; }
      const r = shuffle([2, 3, 4, 5, 6, 7, 8], seed);
      return [cue(), ...triangle([[1], [r[0], r[1]], [r[2], 9, r[3]], [r[4], r[5]], [r[6]]], seed)];
    },
    hand: { rows: ten ? [1, 2, 3, 4] : [1, 2, 3, 2, 1], check: (o) => (o[0] !== 1 ? 'A 1 vai na ponta.' : o[4] !== money ? `A ${money} vai no centro.` : null) },
    legal: (g) => [Math.min(...on(g))],
    needsCall: (g) => ten && !g.isBreak,
    resolve(g, f, i) {
      const me = teamOf(g.turn), opp = other(me), low = Math.min(...on(g)), ns = f.potted.map((p) => p.n), push = !!i.push && g.canPush, wasBreak = g.isBreak;
      const lines = push ? commonFouls(g, { ...f, first: f.first ?? -1 }, false) : commonFouls(g, f, !wasBreak);
      if (!push && f.first !== null && f.first !== low) lines.push(`Você tocou primeiro na ${f.first}. A menor em jogo era a ${low}.`);
      if (ten && wasBreak && !f.potted.length && f.railBalls < 4 && !lines.length) lines.push('Saída fraca: menos de quatro bolas nas tabelas.');
      const foul = lines.length > 0, money_ = ns.includes(money) || f.off.includes(money);
      applyPots(g, f);
      g.canPush = false; g.isBreak = false;
      if (foul) {
        if (money_) { spot(g, money); lines.push(`A ${money} volta para a marca.`); }
        g.fouls[me]++;
        if (g.fouls[me] >= 3) { win(g, opp, 'Três faltas consecutivas.'); return { foul, lines: [...lines, 'Terceira falta seguida: fim de jogo.'], potted: ns, keeps: false }; }
        if (g.fouls[me] === 2) lines.push('Atenção: duas faltas seguidas. A próxima perde a partida.');
        giveHand(g, opp, 'any');
        return { foul, lines, potted: ns, keeps: false };
      }
      g.fouls[me] = 0;
      if (push) { if (money_) spot(g, money); ask(g, opp, ['jogar', 'devolver'], 'Push-out: escolha quem joga desta posição.'); return { foul, lines: ['Push-out. O rival escolhe se joga ou devolve.'], potted: ns, keeps: false }; }
      if (wasBreak) {
        if (!ns.length && f.railBalls < 4) { g.isBreak = true; ask(g, opp, ['aceitar', 'rearmar'], 'Saída fraca: menos de quatro bolas nas tabelas.'); return { foul, lines: ['Saída irregular: nada caiu e menos de quatro bolas foram às tabelas.'], potted: ns, keeps: false }; }
        if (money_ && !ten) { win(g, me, 'A 9 caiu na saída.'); return { foul, lines: ['A 9 caiu direto na saída!'], potted: ns, keeps: true }; }
        if (money_) spot(g, 10);
        g.canPush = true; setTeam(g, ns.length ? me : opp);
        return { foul, lines: [ns.length ? `Caiu ${list(ns)} na saída.` : 'Saída válida.', ...(money_ ? ['A 10 volta para a marca.'] : []), 'Push-out disponível.'], potted: ns, keeps: ns.length > 0 };
      }
      if (!ten) {
        if (money_) { win(g, me, 'A 9 caiu em tacada legal.'); return { foul, lines: ['A 9 caiu em tacada legal. Fim de jogo!'], potted: ns, keeps: true }; }
        setTeam(g, ns.length ? me : opp);
        return { foul, lines: [ns.length ? `Caiu ${list(ns)}.` : 'Nada caiu. A vez passa.'], potted: ns, keeps: ns.length > 0 };
      }
      const c = i.call, ok = typeof c === 'object' && c !== null && f.potted.some((p) => p.n === c.ball && p.hole === c.pocket);
      if (ok && c.ball === 10 && !on(g).length) { win(g, me, 'A 10 anunciada caiu.'); return { foul, lines: ['A 10 anunciada caiu. Fim de jogo!'], potted: ns, keeps: true }; }
      if (money_) { spot(g, 10); lines.push('A 10 ainda não era a última bola e volta para a marca.'); }
      if (ok) { setTeam(g, me); return { foul, lines: [`Caiu ${list(ns)}, como anunciado.`, ...lines], potted: ns, keeps: true }; }
      if (c === 'defesa' && !ns.length) { setTeam(g, opp); return { foul, lines: ['Defesa anunciada. A vez passa.'], potted: ns, keeps: false }; }
      if (ns.length) { ask(g, opp, ['jogar', 'devolver'], 'Caiu bola não anunciada.'); return { foul, lines: [`Caiu ${list(ns)} sem anúncio correto. O rival escolhe quem joga.`, ...lines], potted: ns, keeps: false }; }
      setTeam(g, opp);
      return { foul, lines: ['Nada caiu. A vez passa.'], potted: ns, keeps: false };
    },
  };
}

const parity = (n: number): Group => (n % 2 ? 'impares' : 'pares');
const parimpar: Module = {
  title: 'Par ou Ímpar de boteco', seats: 2, table: 'pool9',
  summary: 'Seis bolas: pares 2, 4, 6 contra ímpares 1, 3, 5, grupos por sorteio. Toque primeiro em uma bola sua. Se cair bola do rival, conta para ele. Falta dá branca na mão. Vence quem limpar o grupo primeiro em tacada legal.',
  source: 'Variante própria da casa. Desempate: se os dois grupos acabarem na mesma tacada legal, vence quem jogou. A última bola de qualquer grupo que cair em falta volta para a marca. Na saída vale tocar qualquer bola.',
  rack: (seed) => { const o = shuffle([1, 3, 5], seed), e = shuffle([2, 4, 6], seed + 9); return [cue(), ...triangle([[o[0]], [e[0], o[1]], [e[1], o[2], e[2]]], seed)]; },
  hand: { rows: [1, 2, 3], check: () => null },
  init(g, o) { g.groups = rng(o.seed * 31 + 7)() < 0.5 ? ['pares', 'impares'] : ['impares', 'pares']; },
  legal: (g) => (g.isBreak ? on(g) : groupLeft(g, g.groups![teamOf(g.turn)])),
  needsCall: () => false,
  resolve(g, f) {
    const me = teamOf(g.turn), opp = other(me), mine = g.groups![me], ns = f.potted.map((p) => p.n), legal = this.legal(g, null);
    const lines = commonFouls(g, f, false);
    if (f.first !== null && !legal.includes(f.first)) lines.push(`Você tocou primeiro na ${f.first}. Suas bolas são as ${mine === 'pares' ? 'pares' : 'ímpares'}.`);
    const foul = lines.length > 0;
    applyPots(g, f); g.isBreak = false;
    if (foul) {
      for (const t of [0, 1]) if (!groupLeft(g, g.groups![t]).length) { const last = [...ns, ...f.off].reverse().find((n) => parity(n) === g.groups![t])!; spot(g, last); lines.push(`A ${last} era a última do grupo e volta para a marca.`); }
      giveHand(g, opp, 'any');
      return { foul, lines, potted: ns, keeps: false };
    }
    if (!groupLeft(g, mine).length) { win(g, me, 'Grupo limpo em tacada legal.'); return { foul, lines: ['Grupo limpo. Fim de jogo!'], potted: ns, keeps: true }; }
    if (!groupLeft(g, g.groups![opp]).length) { win(g, opp, 'A última bola do rival caiu e contou para ele.'); return { foul, lines: ['Você derrubou a última bola do rival. Ela conta para ele.'], potted: ns, keeps: false }; }
    const keeps = ns.some((n) => parity(n) === mine);
    setTeam(g, keeps ? me : opp);
    const theirs = ns.filter((n) => parity(n) !== mine);
    return { foul, lines: [ns.length ? `Caiu ${list(ns)}.` : 'Nada caiu. A vez passa.', ...(theirs.length ? [`${list(theirs)} conta para o rival.`] : [])], potted: ns, keeps };
  },
};

const SPOTS: Record<number, [number, number]> = { 7: [S.headX, 0.292], 8: [S.headX, -0.292], 9: [S.headX, 0], 10: [0, 0], 11: [S.length / 4, 0], 12: [S.footX, 0] };
function snRespot(g: GameState, n: number) {
  const free = (k: number) => isFree(S, g.balls, SPOTS[k][0], SPOTS[k][1], n);
  const k = free(n) ? n : [12, 11, 10, 9, 8, 7].find(free);
  const b = g.balls.find((q) => q.n === n)!;
  if (k) Object.assign(b, { x: SPOTS[k][0], z: SPOTS[k][1], on: true }); else spot(g, n, ...SPOTS[n]);
}
const snooker: Module = {
  title: 'Snooker de seis vermelhas', seats: 2, table: 'snooker12',
  summary: 'Alterne vermelha (1 ponto) e uma cor anunciada (2 a 7 pontos). As cores voltam enquanto houver vermelhas. Depois, limpe em ordem: amarela, verde, marrom, azul, rosa e preta. Falta dá de 4 a 7 pontos ao rival. Vence a maior pontuação. Empate volta a preta à marca.',
  source: 'Baseado nas regras de snooker (WPBSA/IBSF) para seis vermelhas. Simplificações: sem bola livre e sem regra de "miss". Após falta, o rival escolhe jogar ou devolver.',
  rack(seed) {
    const R = S.ballRadius;
    return [cue(S.headX - 0.12, 0.14), ...triangle([[1], [2, 3], [4, 5, 6]], seed, SPOTS[11][0] + 2 * R + 0.002, R), ...[7, 8, 9, 10, 11, 12].map((n) => ({ n, x: SPOTS[n][0], z: SPOTS[n][1], on: true }))];
  },
  init(g) { g.sn = { target: 'red' }; g.bih = 'D'; },
  legal(g, call) { const t = g.sn!.target; return t === 'red' ? on(g).filter((n) => n <= 6) : t === 'color' ? (call && typeof call === 'object' && call.ball >= 7 ? [call.ball] : on(g).filter((n) => n >= 7)) : [t]; },
  needsCall: (g) => g.sn!.target === 'color',
  resolve(g, f, i) {
    const me = teamOf(g.turn), opp = other(me), t = g.sn!.target, ns = f.potted.map((p) => p.n);
    const nominated = t === 'color' ? (typeof i.call === 'object' && i.call && i.call.ball >= 7 ? i.call.ball : f.first && f.first >= 7 ? f.first : 7) : t === 'red' ? 0 : t;
    const okBall = (n: number) => (t === 'red' ? n <= 6 : n === nominated), alvo = t === 'red' ? 'vermelha' : SN_NAMES[nominated];
    const lines: string[] = [];
    if (f.cue) lines.push('A branca caiu.');
    if (f.first === null) lines.push('A branca não tocou em nenhuma bola.');
    else if (!okBall(f.first)) lines.push(`Você tocou primeiro na ${ballName(g.mode, f.first)}. A bola da vez era ${alvo}.`);
    const wrong = [...ns, ...f.off].filter((n) => !okBall(n) || f.off.includes(n));
    if (wrong.length) lines.push(`Caiu ${list(wrong.map((n) => ballName(g.mode, n)))}, fora da vez.`);
    const foul = lines.length > 0, clearing = typeof t === 'number';
    applyPots(g, f); g.isBreak = false;
    const reds = () => on(g).filter((n) => n <= 6).length;
    const fresh = () => { g.sn!.target = reds() ? 'red' : Math.min(...on(g)); };
    if (foul) {
      const pts = Math.max(4, nominated ? snValue(nominated) : 1, f.first ? snValue(f.first) : 0, ...wrong.map(snValue));
      g.scores[opp] += pts; lines.push(`Falta de ${pts} pontos.`);
      for (const n of [...ns, ...f.off].filter((q) => q >= 7).sort((a, b) => b - a)) snRespot(g, n);
      if (clearing && t === 12) return this_end(g, lines, ns);
      if (f.cue) { giveHand(g, opp, 'D'); fresh(); return { foul, lines, potted: ns, keeps: false }; }
      fresh(); ask(g, opp, ['jogar', 'devolver'], `Falta do rival: ${pts} pontos para você.`);
      return { foul, lines, potted: ns, keeps: false };
    }
    if (!ns.length) { setTeam(g, opp); fresh(); return { foul, lines: ['Nada caiu. A vez passa.'], potted: ns, keeps: false }; }
    const pts = t === 'red' ? ns.length : snValue(nominated);
    g.scores[me] += pts; lines.push(`${t === 'red' ? 'Vermelha' : SN_NAMES[nominated][0].toUpperCase() + SN_NAMES[nominated].slice(1)}: ${pts} ponto${pts > 1 ? 's' : ''}.`);
    if (t === 'red') g.sn!.target = 'color';
    else if (t === 'color') { snRespot(g, nominated); fresh(); }
    else if (t === 12) return this_end(g, lines, ns);
    else g.sn!.target = Math.min(...on(g));
    setTeam(g, me);
    return { foul, lines, potted: ns, keeps: true };
  },
};
function this_end(g: GameState, lines: string[], ns: number[]): Ruling {
  const [a, b] = g.scores, foul = lines.some((l) => l.startsWith('Falta'));
  if (a === b) {
    snRespot(g, 12); g.sn!.target = 12;
    giveHand(g, rng(g.shotNo * 97 + a)() < 0.5 ? 0 : 1, 'D');
    return { foul, lines: [...lines, 'Empate! A preta volta à marca e decide a partida.'], potted: ns, keeps: false };
  }
  win(g, a > b ? 0 : 1, `Placar final ${a} a ${b}.`);
  return { foul, lines: [...lines, `Fim: ${a} a ${b}.`], potted: ns, keeps: false };
}

const solo = (title: string, summary: string, timed: boolean): Module => ({
  title, summary, source: 'Modalidade própria do SinucaKrsk.', seats: 1, table: 'pool9',
  rack: (seed) => eight.rack(seed), hand: eight.hand,
  init(g, o) { if (timed) g.clock = { left: o.timeLimit ?? 240, limit: o.timeLimit ?? 240, streak: 0 }; else { g.bih = 'any'; if (o.balls) { g.balls = o.balls.map((b) => ({ ...b })); g.bih = null; g.isBreak = false; } } },
  legal: (g) => on(g), needsCall: () => false,
  resolve(g, f) {
    const ns = f.potted.map((p) => p.n), lines: string[] = [], foul = f.cue || f.off.length > 0 || (timed && f.first === null);
    applyPots(g, f); g.isBreak = false;
    if (f.cue || (timed && foul)) giveHand(g, 0, 'any');
    if (timed && g.clock) {
      if (foul) { g.clock.left = Math.max(0, g.clock.left - 10); g.clock.streak = 0; lines.push('Falta: menos 10 segundos.'); }
      else if (ns.length) { g.clock.streak++; const s = 3 * ns.length + 2 * g.clock.streak; g.clock.left += s; lines.push(`Série de ${g.clock.streak}: mais ${s} segundos.`); }
      else { g.clock.streak = 0; lines.push('Série zerada.'); }
      if (!on(g).length) win(g, 0, `Mesa limpa com ${Math.round(g.clock.left)} segundos sobrando.`);
      else if (g.clock.left <= 0) win(g, 1, 'O tempo acabou.');
    } else { if (ns.length) lines.push(`Caiu ${list(ns)}.`); if (f.cue) lines.push('A branca caiu. Recoloque onde quiser.'); if (!lines.length) lines.push('Nada caiu.'); }
    return { foul, lines, potted: ns, keeps: true };
  },
});

export const MODULES: Record<Mode, Module> = {
  bola8: eight,
  bola9: rotation(9),
  bola10: rotation(10),
  parimpar,
  snooker6: snooker,
  duplas: { ...eight, title: 'Duplas 2×2', seats: 4, summary: 'Bola 8 em duplas. Os parceiros alternam a cada tacada, inclusive quando a dupla continua na mesa. ' + eight.summary },
  arcade: { ...eight, title: 'Arcade', summary: 'Bola 8 rápida com poderes. Cada um escolhe três, começa com duas energias e recupera uma por turno, até quatro. Um poder por tacada. Só a 8 precisa de caçapa anunciada.', source: 'Variante própria da casa sobre Bola 8.' },
  relogio: solo('Contra o relógio', 'Limpe a mesa antes que o tempo acabe. Bolas em sequência dão bônus crescente. Falta custa dez segundos.', true),
  treino: solo('Treino livre', 'Sem regras. Mova bolas, veja a previsão, volte jogadas e tente de novo.', false),
  lab: solo('Laboratório', 'Monte posições, enfrente desafios e compartilhe cenários por código.', false),
};

export function createGame(mode: Mode, o: GameOpts): GameState {
  const m = MODULES[mode], g: GameState = {
    mode, table: m.table, seats: m.seats, balls: m.rack(o.seed), turn: o.breaker ?? 0, partner: [0, 0], phase: 'aim', isBreak: true, bih: 'kitchen', groups: null,
    scores: [0, 0], fouls: [0, 0], decision: null, canPush: false, winner: null, reason: '', shotNo: 0, run: 0, sn: null, clock: null, arcade: null,
  };
  if (m.seats === 1) g.turn = 0;
  if (mode === 'arcade') g.arcade = { powers: o.powers ?? [['aguia', 'freio', 'giz'], ['aguia', 'freio', 'giz']], energy: [2, 2], cd: [{}, {}], active: null, used: false };
  m.init?.(g, o);
  return g;
}

export function decide(g: GameState, opt: DecisionOpt, seed: number): string {
  const seat = g.decision!.seat, team = teamOf(seat);
  g.decision = null; g.phase = 'aim';
  if (opt === 'rearmar') { g.balls = MODULES[g.mode].rack(seed); g.isBreak = true; g.bih = 'kitchen'; g.canPush = false; setTeam(g, team); return 'Nova saída.'; }
  if (opt === 'recolocar8') { spot(g, 8); g.isBreak = false; if (g.bih) giveHand(g, team, 'kitchen'); return 'A 8 voltou para a marca.'; }
  if (opt === 'aceitar') { g.isBreak = false; g.canPush = g.mode === 'bola9' || g.mode === 'bola10'; return 'Mesa aceita.'; }
  if (opt === 'devolver') { setTeam(g, other(team)); return 'A vez foi devolvida.'; }
  return 'Joga desta posição.';
}

/** Estouro do relógio da tacada. */
export function timeoutFoul(g: GameState): string {
  const me = teamOf(g.turn);
  if (g.phase === 'decision') { decide(g, g.decision!.opts[0], g.shotNo + 5); return 'Tempo esgotado: valeu a primeira opção.'; }
  if (g.mode === 'snooker6') { g.scores[other(me)] += 4; giveHand(g, other(me), 'D'); g.sn!.target = on(g).some((n) => n <= 6) ? 'red' : Math.min(...on(g)); return 'Tempo esgotado: falta de 4 pontos.'; }
  if (g.mode === 'bola9' || g.mode === 'bola10') { g.fouls[me]++; if (g.fouls[me] >= 3) { win(g, other(me), 'Três faltas consecutivas.'); return 'Tempo esgotado: terceira falta seguida.'; } }
  endTurnArcade(g, g.turn);
  giveHand(g, other(me), g.isBreak ? 'kitchen' : 'any');
  return 'Tempo esgotado: branca na mão para o rival.';
}

export function endTurnArcade(g: GameState, seat: number) {
  const a = g.arcade;
  if (!a) return;
  a.energy[seat] = Math.min(MAX_ENERGY, a.energy[seat] + 1);
  for (const k of Object.keys(a.cd[seat]) as PowerId[]) if (!--a.cd[seat][k]!) delete a.cd[seat][k];
  a.active = null; a.used = false;
}
/** Consome o poder de forma atômica. Devolve o motivo da recusa ou null. */
export function usePower(g: GameState, seat: number, id: PowerId): string | null {
  const a = g.arcade;
  if (!a) return 'Poderes só existem no Arcade.';
  if (g.phase !== 'aim' || g.turn !== seat) return 'Não é a sua vez.';
  if (!a.powers[seat]?.includes(id)) return 'Você não escolheu esse poder.';
  if (a.used) return 'Só um poder por tacada.';
  if (a.cd[seat][id]) return `Recarregando: faltam ${a.cd[seat][id]} turnos seus.`;
  if (a.energy[seat] < POWERS[id].cost) return 'Energia insuficiente.';
  a.energy[seat] -= POWERS[id].cost; a.cd[seat][id] = 3; a.active = id; a.used = true; // 3: o turno atual não conta como recarga
  return null;
}
