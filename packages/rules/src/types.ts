import type { BallPos, CueInput, Mods, SimEvent, Strike, TableId } from '@krsk/physics';

export const MODES = ['bola8', 'bola9', 'bola10', 'parimpar', 'snooker6', 'duplas', 'arcade', 'relogio', 'treino', 'lab'] as const;
export type Mode = (typeof MODES)[number];
export const ONLINE_MODES: readonly Mode[] = ['bola8', 'bola9', 'bola10', 'parimpar', 'snooker6', 'duplas', 'arcade'];
export type Group = 'lisas' | 'listradas' | 'pares' | 'impares';
export type Bih = null | 'any' | 'kitchen' | 'D';
export type Call = { ball: number; pocket: number } | 'defesa' | null;
/** Ângulos em radianos; `force` de 0 a 1; `ox`, `oy` em raios da bola; `power` é o poder do Arcade. */
export interface Intent extends Omit<CueInput, 'power'> { force: number; call: Call; push?: boolean; power?: PowerId | null }

export const POWERS = {
  aguia: { name: 'Olho de Águia', cost: 2, immediate: true, desc: 'Mostra o primeiro choque e uma tabela prevista' },
  freio: { name: 'Freio de Mão', cost: 2, immediate: false, desc: 'Dobra a resistência da branca após o primeiro contato' },
  estilingue: { name: 'Estilingue', cost: 3, immediate: false, desc: '20% a mais no limite de força' },
  giz: { name: 'Giz de Mestre', cost: 2, immediate: false, desc: 'Não espana nem seco, dá 20% mais efeito e não gasta o giz' },
  borracha: { name: 'Borracha Viva', cost: 3, immediate: false, desc: 'O primeiro rebote da branca perde menos velocidade' },
  sangue: { name: 'Sangue Frio', cost: 1, immediate: true, desc: 'Mais dez segundos no relógio da tacada' },
} as const;
export type PowerId = keyof typeof POWERS;
export const POWER_IDS = Object.keys(POWERS) as PowerId[];
export const MAX_ENERGY = 4;

export interface Decision { seat: number; opts: DecisionOpt[]; why: string }
export type DecisionOpt = 'aceitar' | 'rearmar' | 'recolocar8' | 'jogar' | 'devolver';
export const DECISION_LABEL: Record<DecisionOpt, string> = {
  aceitar: 'Aceitar a mesa como está', rearmar: 'Rearmar e sair eu', recolocar8: 'Recolocar a 8 e seguir', jogar: 'Eu jogo daqui', devolver: 'Devolver a vez',
};

export interface GameState {
  mode: Mode; table: TableId; seats: number; balls: BallPos[]; turn: number; partner: [number, number];
  phase: 'aim' | 'decision' | 'over'; isBreak: boolean; bih: Bih; groups: [Group, Group] | null;
  scores: [number, number]; fouls: [number, number]; decision: Decision | null; canPush: boolean;
  winner: number | null; reason: string; shotNo: number; run: number;
  sn: { target: 'red' | 'color' | number } | null;
  clock: { left: number; limit: number; streak: number } | null;
  arcade: { powers: PowerId[][]; energy: number[]; cd: Partial<Record<PowerId, number>>[]; active: PowerId | null; used: boolean } | null;
}

export interface Facts {
  first: number | null; rail: boolean; railBalls: number; potted: { n: number; hole: number }[]; cue: boolean; off: number[]; miss: boolean; touched: Set<number>;
}
export interface Ruling { foul: boolean; lines: string[]; potted: number[]; keeps: boolean }

export function factsOf(events: SimEvent[]): Facts {
  const f: Facts = { first: null, rail: false, railBalls: 0, potted: [], cue: false, off: [], miss: false, touched: new Set() };
  const rails = new Set<number>(), down = new Set<number>();
  for (const e of events) {
    if (e.k === 'strike') f.miss = e.miss;
    else if (e.k === 'ball') { f.touched.add(e.a).add(e.b); if (f.first === null && (e.a === 0 || e.b === 0)) f.first = e.a === 0 ? e.b : e.a; }
    else if (e.k === 'cushion') { if (down.has(e.a)) continue; if (f.first !== null) f.rail = true; if (e.a) rails.add(e.a); }
    else if (e.k === 'pocket') { down.add(e.a); if (e.a === 0) f.cue = true; else f.potted.push({ n: e.a, hole: e.hole }); }
    else if (e.k === 'drop') down.add(e.a);
    else if (e.k === 'off') { if (e.a === 0) f.cue = true; else f.off.push(e.a); }
  }
  f.railBalls = rails.size;
  return f;
}

export interface ShotRecord { table: TableId; mode: Mode; before: BallPos[]; strike: Strike; mods: Mods; dir: number; elev: number; seat: number; by: string; score: number; label: string; final: BallPos[] }

export const teamOf = (seat: number) => seat % 2;
export const groupOf = (n: number): Group | null => (n >= 1 && n <= 7 ? 'lisas' : n >= 9 && n <= 15 ? 'listradas' : null);
export const snValue = (n: number) => (n <= 6 ? 1 : n - 5);
export const SN_NAMES: Record<number, string> = { 7: 'amarela', 8: 'verde', 9: 'marrom', 10: 'azul', 11: 'rosa', 12: 'preta' };
export const ballName = (mode: Mode, n: number) => (mode === 'snooker6' ? (n <= 6 ? 'vermelha' : SN_NAMES[n]) : String(n));
