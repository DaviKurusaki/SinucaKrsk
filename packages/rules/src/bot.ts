import { MAX_CUE_SPEED, MAX_ELEV, TABLES, minElevation, rng, simulate, spotBall, strike, tableGeo, type BallPos } from '@krsk/physics';
import { MODULES } from './games.ts';
import { bihOk, safeZone, type MatchPublic } from './match.ts';
import { factsOf, teamOf, type Call, type DecisionOpt, type GameState, type Intent, type PowerId } from './types.ts';

export type Level = 'facil' | 'medio' | 'dificil';
export const LEVELS: Record<Level, { name: string; ang: number; force: number; spins: boolean; top: number; defend: boolean }> = {
  facil: { name: 'Zé do Balcão', ang: 0.017, force: 0.14, spins: false, top: 3, defend: false },
  medio: { name: 'Dona Cida', ang: 0.0055, force: 0.07, spins: true, top: 5, defend: true },
  dificil: { name: 'Seu Osvaldo', ang: 0.0022, force: 0.035, spins: true, top: 9, defend: true },
};
export interface BotMove { place?: { x: number; z: number }; intent?: Intent; decision?: DecisionOpt; evals: number }
interface Line { ball: number; pocket: number; dir: number; diff: number; dist: number; bank: boolean }

const clear = (bs: BallPos[], ax: number, az: number, bx: number, bz: number, R: number, skip: number[]) => {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
  return bs.every((b) => { if (!b.on || skip.includes(b.n)) return true; const u = Math.max(0, Math.min(1, ((b.x - ax) * dx + (b.z - az) * dz) / l2)); return Math.hypot(ax + dx * u - b.x, az + dz * u - b.z) > 2 * R * 0.995; });
};

/** Linhas de corte diretas e com uma tabela, ordenadas pela dificuldade. */
export function lines(g: GameState, targets: number[], from: { x: number; z: number }): Line[] {
  const T = TABLES[g.table], geo = tableGeo(T), R = T.ballRadius, out: Line[] = [], L = T.length / 2 - R, W = T.width / 2 - R;
  for (const n of targets) {
    const o = g.balls.find((b) => b.n === n && b.on);
    if (!o) continue;
    for (const h of geo.holes) {
      const aims: { x: number; z: number; bank: boolean; wx: number; wz: number }[] = [{ x: h.mx, z: h.mz, bank: false, wx: h.mx, wz: h.mz }];
      for (const [mx, mz, ax] of [[2 * L - h.mx, h.mz, 1], [-2 * L - h.mx, h.mz, -1], [h.mx, 2 * W - h.mz, 2], [h.mx, -2 * W - h.mz, -2]]) {
        const u = Math.abs(ax) === 1 ? (Math.sign(ax) * L - o.x) / (mx - o.x) : (Math.sign(ax) * W - o.z) / (mz - o.z);
        if (!(u > 0.1 && u < 0.95)) continue;
        const wx = o.x + (mx - o.x) * u, wz = o.z + (mz - o.z) * u;
        if (Math.abs(ax) === 1 ? Math.abs(wz) > W - 0.12 : Math.abs(wx) > L - 0.12 || Math.abs(wx) < 0.12) continue;
        aims.push({ x: mx, z: mz, bank: true, wx, wz });
      }
      for (const a of aims) {
        const px = a.x - o.x, pz = a.z - o.z, pd = Math.hypot(px, pz) || 1e-6, gx = o.x - (px / pd) * 2 * R, gz = o.z - (pz / pd) * 2 * R;
        const cx = gx - from.x, cz = gz - from.z, cd = Math.hypot(cx, cz) || 1e-6, cos = (cx * px + cz * pz) / (cd * pd);
        if (cos < 0.2) continue;
        if (!clear(g.balls, from.x, from.z, gx, gz, R, [0, n])) continue;
        if (!clear(g.balls, o.x, o.z, a.wx, a.wz, R, [0, n]) || (a.bank && !clear(g.balls, a.wx, a.wz, h.mx, h.mz, R, [0, n]))) continue;
        const ent = a.bank ? 0.8 : (px * h.ox + pz * h.oz) / pd;
        if (ent < (h.side ? 0.55 : 0.35)) continue;
        out.push({ ball: n, pocket: h.id, dir: Math.atan2(cz, cx), dist: cd + pd, bank: a.bank, diff: ((0.4 + cd) * (0.3 + pd)) / (cos * cos * ent) + (a.bank ? 2.5 : 0) });
      }
    }
  }
  return out.sort((a, b) => a.diff - b.diff);
}

const clone = (g: GameState): GameState => structuredClone(g);
export const ease = (g: GameState, targets: number[], from: { x: number; z: number }) => lines(g, targets, from).slice(0, 3).reduce((s, l, i) => s + 1 / ((1 + l.diff) * (1 + i)), 0);

export function botMove(p: MatchPublic, seat: number, level: Level, seed: number, budgetMs = 350): BotMove {
  const cfg = LEVELS[level], r = rng(seed), t0 = performance.now(), g = clone(p.g), T = TABLES[g.table], mod = MODULES[g.mode];
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  let evals = 0;
  if (g.phase === 'decision') {
    const o = g.decision!.opts;
    if (o.includes('recolocar8')) return { decision: 'recolocar8', evals };
    if (o.includes('rearmar')) return { decision: 'aceitar', evals };
    const c = g.balls[0], e = ease(g, mod.legal(g, null), c);
    return { decision: e > 0.18 ? 'jogar' : 'devolver', evals };
  }
  const cue = g.balls[0], move: BotMove = { evals };
  if (g.isBreak && g.mode !== 'snooker6') {
    if (g.bih) { const z = (r() - 0.5) * 0.5; if (bihOk(g, T.headX, z)) { move.place = { x: T.headX, z }; cue.x = T.headX; cue.z = z; } }
    const apex = g.balls.filter((b) => b.n > 0 && b.on).reduce((a, b) => (b.x < a.x ? b : a));
    const dir = Math.atan2(apex.z - cue.z, apex.x - cue.x) + gauss() * cfg.ang * 0.5;
    return { ...move, intent: { dir, force: 0.88 + r() * 0.1, elev: 0, ox: 0, oy: 0.05, call: null } };
  }
  const targets = mod.legal(g, null);
  if (g.bih) {
    let best = -1, spot = spotBall(T, g.balls, T.headX, 0, 0);
    for (let i = 0; i < 260; i++) {
      const x = (r() - 0.5) * (T.length - 0.1), z = (r() - 0.5) * (T.width - 0.1);
      const px = g.bih === 'D' ? T.headX - r() * 0.28 : g.bih === 'kitchen' ? -Math.abs(x) * 0.5 - T.length / 4 : x;
      if (!bihOk(g, px, z)) continue;
      const e = ease(g, targets, { x: px, z });
      if (e > best) { best = e; spot = { x: px, z }; }
    }
    if (bihOk(g, spot.x, spot.z)) { move.place = spot; cue.x = spot.x; cue.z = spot.z; }
  }
  const safe = Math.min(0.48, safeZone(p.chalk[seat]) - 0.02), ls = lines(g, targets, cue).slice(0, cfg.top);
  const team = teamOf(seat);
  type Cand = { i: Intent; s: number };
  let best: Cand | null = null;
  const evaluate = (i: Intent): number => {
    evals++;
    const min = minElevation(T, g.balls, i.dir, i.oy);
    if (min > MAX_ELEV) return -99;
    const tl = simulate(T, g.balls, strike(T, { dir: i.dir, power: i.force, elev: min, ox: i.ox, oy: i.oy }, { vmax: MAX_CUE_SPEED, safe: safeZone(p.chalk[seat]) }), { keys: false, mods: p.wet?.length ? { wet: p.wet } : {} });
    const h = clone(g);
    for (const b of tl.final) { const q = h.balls.find((k) => k.n === b.n)!; if (b.on) { q.x = b.x; q.z = b.z; } }
    const s0 = h.scores[team] - h.scores[1 - team], rr = mod.resolve(h, factsOf(tl.events), i, { callAll: p.callAll });
    if (h.phase === 'over') return h.winner === team ? 100 : -100;
    let s = (h.scores[team] - h.scores[1 - team] - s0) * 0.6;
    if (rr.foul) s -= 12;
    const mine = teamOf(h.turn) === team, e = ease(h, mod.legal(h, null), h.balls[0]);
    s += mine ? 10 + 14 * e : -14 * e;
    return s;
  };
  const tryIt = (i: Intent, pen = 0) => { const s = evaluate(i) - pen; if (!best || s > best.s) best = { i, s }; return s; };
  const left = () => performance.now() - t0 < budgetMs;
  for (const l of ls) {
    if (!left()) break;
    const call: Call = { ball: l.ball, pocket: l.pocket }, base = Math.min(0.85, 0.13 + 0.12 * l.dist + (l.bank ? 0.1 : 0));
    const spins = cfg.spins ? [[0, 0], [0, 0.3], [0, -safe * 0.8]] : [[0, 0]];
    for (const [ox, oy] of spins) for (const f of cfg.spins ? [1, 1.6] : [1.15]) {
      if (!left()) break;
      // Corrige o desvio por atrito testando ângulos vizinhos na própria física.
      for (const d of cfg.spins ? [0, 0.004, -0.004, 0.009, -0.009] : [0]) if (tryIt({ dir: l.dir + d, force: Math.min(1, base * f), elev: 0, ox, oy, call }, l.diff * 0.25) > 8) break;
    }
  }
  if ((!best || (best as Cand).s < 5) && (cfg.defend || !best)) {
    // Defesa: tacadas legais que deixam a pior mesa para o rival.
    const call: Call = mod.needsCall(g, p.callAll) ? (g.mode === 'snooker6' ? { ball: targets[0], pocket: 0 } : 'defesa') : null, cands = targets.map((n) => g.balls.find((b) => b.n === n)!).filter(Boolean);
    const end = performance.now() + budgetMs * 0.6;
    for (let k = 0; k < 160 && performance.now() < end; k++) {
      const o = cands[k % cands.length], d = Math.hypot(o.x - cue.x, o.z - cue.z), direct = k < 80;
      const dir = direct ? Math.atan2(o.z - cue.z, o.x - cue.x) + (r() - 0.5) * 2 * Math.asin(Math.min(1, (2 * T.ballRadius) / d)) : r() * Math.PI * 2;
      const c: Call = g.mode === 'snooker6' && call ? { ball: o.n, pocket: 0 } : call;
      if (tryIt({ dir, force: 0.1 + r() * 0.45, elev: 0, ox: 0, oy: 0, call: c }) > 3 && k > 40) break;
    }
  }
  const chosen: Intent = best ? (best as Cand).i : { dir: r() * 6.28, force: 0.3, elev: 0, ox: 0, oy: 0, call: mod.needsCall(g, p.callAll) ? 'defesa' : null };
  const intent: Intent = { ...chosen, dir: chosen.dir + gauss() * cfg.ang, force: Math.max(0.05, Math.min(1, chosen.force * (1 + gauss() * cfg.force))) };
  if (g.arcade && level !== 'facil') { const a = g.arcade, id: PowerId = 'freio'; if (a.powers[seat]?.includes(id) && a.energy[seat] >= 4 && !a.cd[seat][id]) intent.power = id; }
  return { ...move, intent, evals };
}
