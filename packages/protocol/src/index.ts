/** Mensagens cliente/servidor com validação em runtime. Tudo que chega da rede passa por `parseClient`. */
import { POOL9, SNOOKER12, type BallPos, type Key, type SimEvent, type Stand } from '@krsk/physics';
import { MODES, ONLINE_MODES, POWER_IDS, type DecisionOpt, type GameState, type MatchPublic, type Mode, type PowerId, type ShotRecord } from '@krsk/rules';

export const PROTOCOL = 10;
export const MAX_MSG = 4096;
export const MAX_REPLAY = 64 * 1024;

// ---- validadores mínimos ----
export type V<T> = (x: unknown) => T;
class Bad extends Error {}
const bad = (m: string): never => { throw new Bad(m); };
export const num = (min: number, max: number): V<number> => (x) => (typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : bad('número inválido'));
export const int = (min: number, max: number): V<number> => (x) => (Number.isInteger(num(min, max)(x)) ? (x as number) : bad('inteiro inválido'));
export const str = (max: number, min = 0): V<string> => (x) => (typeof x === 'string' && x.length <= max && x.length >= min ? x : bad('texto inválido'));
export const bool: V<boolean> = (x) => (typeof x === 'boolean' ? x : bad('booleano inválido'));
export const one = <T extends string | number>(...o: readonly T[]): V<T> => (x) => (o.includes(x as T) ? (x as T) : bad('opção inválida'));
export const opt = <T>(v: V<T>): V<T | undefined> => (x) => (x === undefined || x === null ? undefined : v(x));
export const arr = <T>(v: V<T>, max: number, min = 0): V<T[]> => (x) => (Array.isArray(x) && x.length <= max && x.length >= min ? x.map(v) : bad('lista inválida'));
type Shape = Record<string, V<unknown>>;
type Out<S extends Shape> = { [K in keyof S as undefined extends ReturnType<S[K]> ? never : K]: ReturnType<S[K]> } & { [K in keyof S as undefined extends ReturnType<S[K]> ? K : never]?: ReturnType<S[K]> };
export const obj = <S extends Shape>(s: S): V<Out<S>> => (x) => {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return bad('objeto inválido');
  const o: Record<string, unknown> = {};
  for (const k in s) { const v = s[k]((x as Record<string, unknown>)[k]); if (v !== undefined) o[k] = v; }
  return o as Out<S>;
};
const tryV = <T>(v: V<T>, x: unknown): T | null => { try { return v(x); } catch { return null; } };

// ---- personagem ----
export const LOOK_OPTS = {
  sex: 2, head: 4, hair: 10, beard: 6, brow: 3, glasses: 3, top: 4, pants: 2, shoes: 2, watch: 4, glove: 3, cueBody: 8, cueWrap: 6,
  hat: 12, neck: 4, ear: 3, lens: 3, mark: 4, pattern: 6, tattoo: 10, tatSide: 3, pierce: 5, metal: 2, frame: 7, cueCase: 5, engrave: 4, pod: 8, /** 0: corpo montado no editor; daí em diante, uma pessoa realista. */ pessoa: 23,
} as const;
export const LOOK_COLORS = ['skin', 'eye', 'hairC', 'topC', 'jacketC', 'pantsC', 'shoesC', 'patC', 'hatC'] as const;
export const PALETTES: Record<(typeof LOOK_COLORS)[number], string[]> = {
  skin: ['#f3cdb0', '#e4b08c', '#cf9468', '#b37a50', '#8f5a38', '#6b402a', '#4a2c1e', '#33201a'],
  eye: ['#3b2616', '#5d3d1f', '#6d7a3a', '#3f6b8c', '#74818c', '#3f8f5a', '#8a5fb0'],
  hairC: ['#15110f', '#2e1d14', '#533220', '#8a5a2c', '#c79a55', '#8d2f1c', '#8b8a88', '#e6e3dc', '#2f5fb0', '#c2407e', '#2f8f5b', '#6a3fa0'],
  topC: ['#e9e2d0', '#1d1f24', '#7c1f22', '#224a36', '#28406b', '#c98b2b', '#6b6f73', '#8a5e7e', '#d9601f', '#1f8a8a', '#e3a9b8', '#b3141f'],
  jacketC: ['#3a2a20', '#16181c', '#5b1c1c', '#1f3d2f', '#23314f', '#b07a34', '#59606a', '#d8cfb8', '#8e1f2c', '#2b6f77'],
  pantsC: ['#1f2736', '#17181b', '#4b4136', '#6f6552', '#3a4a5e', '#5a2f28', '#cfc7b2', '#34503a'],
  shoesC: ['#1a1613', '#5a3620', '#d9d4c7', '#7c2222', '#2b3f5c', '#c98b2b', '#2f6b4a'],
  patC: ['#f1ead8', '#15171b', '#b3141f', '#1f5a3c', '#2a4a8a', '#e0a52e', '#d9601f', '#c2407e'],
  hatC: ['#e8dcc0', '#17181c', '#5a3a22', '#7c1f22', '#1f4a36', '#28406b', '#6b6f73', '#d9601f', '#e9b41c', '#f3f1ea', '#c0202c'],
};
/** `cueText`: o que está gravado no cabo do taco. */
export type Look = { name: string; cueText: string; height: number; build: number; arms: number } & { -readonly [K in keyof typeof LOOK_OPTS]: number } & { [K in (typeof LOOK_COLORS)[number]]: number };
export const DEFAULT_LOOK: Look = { name: 'Jogador', cueText: '', height: 1, build: 0.4, arms: 1, sex: 0, head: 0, hair: 1, beard: 0, brow: 1, glasses: 0, top: 2, pants: 0, shoes: 0, watch: 1, glove: 0, cueBody: 0, cueWrap: 0, skin: 2, eye: 0, hairC: 1, topC: 0, jacketC: 0, pantsC: 0, shoesC: 1, hat: 0, neck: 0, ear: 0, lens: 0, mark: 0, pattern: 0, tattoo: 0, pierce: 0, metal: 0, patC: 0, hatC: 0, tatSide: 0, frame: 0, cueCase: 0, engrave: 0, pod: 0, pessoa: 1 };
const lookShape: Shape = { name: str(18, 1), cueText: str(16), height: num(0.84, 1.16), build: num(0, 1), arms: num(0.95, 1.05) };
for (const k in LOOK_OPTS) lookShape[k] = int(0, LOOK_OPTS[k as keyof typeof LOOK_OPTS] - 1);
for (const k of LOOK_COLORS) lookShape[k] = int(0, PALETTES[k].length - 1);
/** Opções criadas depois da primeira versão: personagens salvos antes delas entram com o padrão, em vez de se perderem. */
for (const k of ['hat', 'neck', 'ear', 'lens', 'mark', 'pattern', 'tattoo', 'pierce', 'metal', 'patC', 'hatC', 'tatSide', 'frame', 'cueCase', 'engrave', 'cueText', 'pod', 'pessoa'] as const) { const v = lookShape[k]; lookShape[k] = (x) => v(x ?? DEFAULT_LOOK[k]); }
export const vLook = obj(lookShape) as unknown as V<Look>;
export const parseLook = (x: unknown): Look | null => { const l = tryV(vLook, x); return l && { ...l, name: cleanName(l.name) || 'Jogador', cueText: cleanName(l.cueText).slice(0, 16) }; };
export const cleanName = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 18);
export const cleanChat = (s: string) => s.normalize('NFC').replace(/[\p{Cc}\p{Cf}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 140);

export const QUICK = ['Boa!', 'Que azar…', 'Bela tacada!', 'Minha vez?', 'Capricha!', 'Foi por pouco', 'Revanche?', 'Valeu o jogo!'] as const;
export const GESTURES = ['palmas', 'aceno', 'joinha', 'cabeca', 'comemorar', 'reverencia', 'testa', 'bracos', 'silencio', 'chamar', 'samba', 'forro', 'passinho', 'robo'] as const;
/** As que tomam o corpo inteiro e param quando a pessoa anda. */
export const DANCES = ['samba', 'forro', 'passinho', 'robo'] as const;
export const BODY = ['livre', 'sentado', 'alinhando', 'mirando', 'preparando', 'golpeando', 'recuperando'] as const;
export type BodyState = (typeof BODY)[number];

const vCall: V<Intent2['call']> = (x) => (x === null || x === undefined ? null : x === 'defesa' ? 'defesa' : obj({ ball: int(1, 15), pocket: int(0, 5) })(x));
interface Intent2 { call: { ball: number; pocket: number } | 'defesa' | null }

/** Cores de giz, na ordem usada por `chalkC`. */
export const CHALKS = [{ name: 'azul', color: '#3f79b5' }, { name: 'branco', color: '#f2efe6' }, { name: 'verde', color: '#3f8a5a' }, { name: 'vinho', color: '#8e2f3c' }] as const;

/** Cores do pod, na ordem usada por `look.pod`: corpo, líquido e luz. */
export const PODS = [{ name: 'Preto', color: '#23252b', juice: '#7fd0ff', led: '#6fd0ff' }, { name: 'Azul gelo', color: '#4f9fd8', juice: '#d8f3ff', led: '#ffffff' }, { name: 'Rosa', color: '#e0709c', juice: '#ffd0e2', led: '#ff8fc0' }, { name: 'Verde', color: '#3f9a62', juice: '#c8f07a', led: '#9cff8a' }, { name: 'Roxo', color: '#7547b8', juice: '#e0b8ff', led: '#c890ff' }, { name: 'Dourado', color: '#c9983a', juice: '#ffb547', led: '#ffd27a' }, { name: 'Vermelho', color: '#b8272d', juice: '#ff9a7a', led: '#ff6a4a' }, { name: 'Prata', color: '#b9bfc4', juice: '#8affea', led: '#7affea' }] as const;
/** O que se bebe. O índice viaja na pose. `alc`: cervejas por gole; `cura`: fração da tontura que sobra depois do gole. */
export const DRINKS = [
  { id: 'cerveja', name: 'Cerveja', vessel: 'garrafa', sip: 0.2, alc: 0.2, cura: 1 },
  { id: 'copo', name: 'Copo de cerveja', vessel: 'copo', sip: 0.34, alc: 0.14, cura: 1 },
  { id: 'cafe', name: 'Café', vessel: 'xícara', sip: 0.5, alc: 0, cura: 0.35 },
  { id: 'refri', name: 'Guaraná', vessel: 'lata', sip: 0.25, alc: 0, cura: 0.92 },
  { id: 'agua', name: 'Água', vessel: 'garrafinha', sip: 0.25, alc: 0, cura: 0.85 },
] as const;
/** Traço do quadro de giz: cor (0 apaga) e pontos em 0..1023, x e y alternados. */
export const vStroke = obj({ c: int(0, 5), p: arr(int(0, 1023), 300, 2) });
export type Stroke = ReturnType<typeof vStroke>;
export const MAX_STROKES = 220;
/** Coisas do salão que todos veem na hora. `i`: qual objeto; `n`: tipo de bebida ou número da bola; `to`: lugar de quem recebe; `d`: tombou para dentro da mesa.
 * fumaca: soprou o truque `n` com `f` do pulmão, e x, y, z é onde o tornado nasce.
 * por: apoiou (ou empurrou) na madeira; tirar: pegou de volta; cair: soltou da mão ou derrubou; bola: apanhou do chão; servir: encheu o copo de alguém; limpar: varreu a sujeira. */
export const vFx = obj({ k: one('por', 'tirar', 'cair', 'bola', 'servir', 'limpar', 'cadeira', 'atirar', 'fumaca'), i: opt(int(0, 2 ** 31)), n: opt(int(0, 15)), to: opt(int(0, 15)), f: opt(num(0, 1)), x: opt(num(-15, 15)), y: opt(num(-1, 3)), z: opt(num(-15, 15)), vx: opt(num(-14, 14)), vy: opt(num(-14, 14)), vz: opt(num(-14, 14)), /** Para onde a cadeira olha; `d`: está sendo puxada. */ a: opt(num(-7, 7)), d: opt(bool) });
export type Fx = ReturnType<typeof vFx>;
/** Altura, raio no corpo e no gargalo, massa vazia e massa da bebida, na ordem de `DRINKS`. */
const SIZE = [[0.228, 0.0305, 0.0135, 0.2, 0.3], [0.098, 0.034, 0.034, 0.12, 0.15], [0.072, 0.038, 0.038, 0.13, 0.08], [0.122, 0.033, 0.033, 0.03, 0.3], [0.205, 0.0315, 0.0145, 0.03, 0.4]];
/** Garrafa apoiada como obstáculo da física, igual no servidor e no cliente. */
export function standOf(e: { i?: number; n?: number; f?: number; x?: number; z?: number }): Stand { const n = Math.min(SIZE.length - 1, e.n ?? 0), [h, r, rt, m, l] = SIZE[n], f = e.f ?? 0; return { i: e.i ?? 0, n, f, x: e.x ?? 0, z: e.z ?? 0, h, r, rt, m: m + l * f }; }

/** Pose compacta: posição do corpo, olhar e dados do taco. */
export const vPose = obj({
  s: one(...BODY), x: num(-15, 15), y: num(-1, 3), z: num(-15, 15), yaw: num(-7, 7), pitch: num(-1.6, 1.6), crouch: num(0, 1), sp: num(0, 6),
  aim: opt(obj({ x: num(-3, 3), z: num(-2, 2), dir: num(-7, 7), elev: num(0, 1.45), pull: num(-0.2, 0.6), ox: num(-1, 1), oy: num(-1, 1), rest: bool })), g: opt(one(...GESTURES, 'giz', 'beber', 'pegar', 'apoiar', 'comer', 'brindar', 'churras', 'mexer', 'servir', 'catar', 'puxar', 'escorregar', 'atirar', 'estojo', 'tragar', 'baforar', 'tossir')), l: opt(bool), /** Taco guardado no estojo. */ e: opt(bool),
  /** Ponto que a mão alcança em `mexer`: quadro, carrinho, máquina, pano ou bola no chão. */
  r: opt(obj({ x: num(-15, 15), y: num(-1, 3), z: num(-15, 15) })),
  /** Pod fora do bolso: vazio, está na mão; com x e z, deitado na tabela. */
  v: opt(obj({ x: opt(num(-3, 3)), z: opt(num(-2, 2)), a: opt(num(-7, 7)) })),
  /** Garrafa: na mão ou apoiada na tabela, e quanto resta. */
  b: opt(obj({ k: int(0, DRINKS.length - 1), f: num(0, 1) })), k: opt(int(0, CHALKS.length - 1)),
  /** Tontura da cerveja, só para o corpo balançar; `c`: o que se come é um espetinho. */
  d: opt(num(0, 1)), c: opt(bool),
  /** Churrasqueira, enviada por quem mexeu nela por último: versão, acesa, espetinhos (bits), segundos na brasa e se já virou. */
  q: opt(obj({ n: int(0, 9999), l: bool, m: int(0, 15), t: num(0, 9999), u: bool })),
});
export type Pose = ReturnType<typeof vPose>;

export const vSettings = obj({
  mode: one(...ONLINE_MODES), bestOf: one(1, 3, 5), callAll: bool, shotClock: one(0, 30, 45, 60, 90), assist: bool, isPublic: bool, password: str(32), room: one(0, 1, 2, 3, 4), maxSpec: int(0, 8),
});
export type RoomSettings = { mode: Mode; bestOf: 1 | 3 | 5; callAll: boolean; shotClock: number; assist: boolean; isPublic: boolean; password: string; room: number; maxSpec: number };

const M = {
  hello: { v: int(1, 99), look: vLook, token: opt(str(64)) },
  look: { look: vLook },
  create: { settings: vSettings },
  join: { code: str(8, 4), password: opt(str(32)), spec: opt(bool) },
  list: {}, leave: {},
  ready: { on: bool },
  seat: { seat: int(-1, 3) },
  settings: { settings: vSettings },
  loadout: { powers: arr(one(...POWER_IDS), 3, 3) },
  shot: { id: str(40, 8), rev: int(0, 1e9), turn: int(0, 3), dir: num(-7, 7), force: num(0, 1), elev: num(0, 1.45), ox: num(-0.75, 0.75), oy: num(-0.75, 0.75), call: vCall, push: opt(bool), power: opt(one(...POWER_IDS)) },
  place: { rev: int(0, 1e9), x: num(-3, 3), z: num(-2, 2) },
  power: { id: str(40, 8), rev: int(0, 1e9), power: one(...POWER_IDS) },
  decide: { rev: int(0, 1e9), opt: one<DecisionOpt>('aceitar', 'rearmar', 'recolocar8', 'jogar', 'devolver') },
  /** Montagem à mão: o número da bola de cada lugar, da ponta para a base. */
  rack: { rev: int(0, 1e9), order: arr(int(1, 15), 15, 3) },
  /** Celular como taco. O PC pede um código; o celular entra com ele; `tk` leva recados entre os dois sem o servidor interpretar. */
  taco: { on: bool }, parear: { v: int(1, 99), code: str(8, 6) }, tk: { d: str(3000, 1) },
  chalk: { c: opt(int(0, CHALKS.length - 1)) },
  spill: { x: num(-3, 3), z: num(-2, 2), a: num(0, 1) },
  wipe: { x: num(-3, 3), z: num(-2, 2) },
  fx: { e: vFx },
  quadro: { s: opt(vStroke) },
  pose: { p: vPose },
  chat: { text: str(200, 1) },
  quick: { i: int(0, QUICK.length - 1) },
  kick: { seat: int(0, 15) },
  host: { seat: int(0, 15) },
  absent: { action: one('vitoria', 'bot') },
  ping: { at: num(0, 1e15), rtt: opt(num(0, 60000)) },
} satisfies Record<string, Shape>;
type Defs = typeof M;
export type ClientMsg = { [K in keyof Defs]: { t: K } & Out<Defs[K]> }[keyof Defs];
export type ClientMsgOf<K extends keyof Defs> = Extract<ClientMsg, { t: K }>;

const VAL = Object.fromEntries(Object.entries(M).map(([k, s]) => [k, obj(s as Shape)]));
export function parseClient(raw: string): ClientMsg | null {
  if (raw.length > MAX_MSG) return null;
  try {
    const j = JSON.parse(raw) as { t?: unknown; d?: unknown };
    if (typeof j?.t !== 'string' || !Object.hasOwn(M, j.t)) return null;
    return { ...(VAL[j.t](j.d ?? {}) as object), t: j.t } as unknown as ClientMsg;
  } catch { return null; }
}
export const encodeClient = (t: keyof Defs, d: object = {}) => JSON.stringify({ t, d });

// ---- servidor -> cliente ----
export interface Member { seat: number; name: string; look: Look; ready: boolean; online: boolean; spec: boolean; host: boolean; bot: boolean; back: number; ping: number }
export interface RoomPublic { code: string; settings: Omit<RoomSettings, 'password'> & { locked: boolean }; phase: 'espera' | 'jogo' | 'fim'; members: Member[]; you: number; seatsMax: number; serverNow: number }
export interface RoomListItem { code: string; mode: Mode; players: number; seats: number; specs: number; locked: boolean; phase: string; host: string; room: number }
export type SnapKeys = [number, Key[]][];
export type ServerMsg =
  | { t: 'welcome'; v: number; token: string }
  | { t: 'room'; room: RoomPublic } | { t: 'left'; why: string } | { t: 'rooms'; rooms: RoomListItem[] }
  | { t: 'match'; m: MatchPublic; deadline: number; note?: { lines: string[]; foul: boolean; seat: number } }
  | { t: 'shot'; n: number; seat: number; at: number; before: BallPos[]; dir: number; elev: number; ox: number; oy: number; force: number; dur: number; power: PowerId | null; elapsed: number }
  | { t: 'snap'; n: number; seq: number; time: number; keys: SnapKeys; ev: [number, SimEvent][] }
  | { t: 'rest'; n: number; final: BallPos[] }
  | { t: 'pose'; seat: number; p: Pose } | { t: 'chat'; seat: number; name: string; text: string; quick?: boolean }
  | { t: 'fx'; seat: number; e: Fx } | { t: 'quadro'; s: Stroke[]; all?: boolean }
  | { t: 'taco'; code: string; on: boolean } | { t: 'tk'; d: string }
  | { t: 'best'; best: ShotRecord | null }
  | { t: 'err'; code: string; msg: string } | { t: 'ack'; id: string } | { t: 'pong'; at: number; now: number };

// ---- arquivo de replay e código de cenário ----
export interface ReplayFile { v: 1; kind: 'sinucakrsk-replay'; shot: ShotRecord }
const vBalls: V<BallPos[]> = (x) => {
  const bs = arr(obj({ n: int(0, 15), x: num(-1.9, 1.9), z: num(-1, 1), on: bool }), 16, 1)(x);
  return new Set(bs.map((b) => b.n)).size === bs.length && bs[0].n === 0 ? bs : bad('bolas repetidas ou sem branca');
};
/** Nenhuma bola em jogo pode estar fora do pano ou sobreposta a outra. */
export function layoutError(table: 'pool9' | 'snooker12', bs: BallPos[]): string | null {
  const T = table === 'pool9' ? POOL9 : SNOOKER12, on = bs.filter((b) => b.on), D = 2 * T.ballRadius - 1e-5;
  for (const b of on) if (Math.abs(b.x) > T.length / 2 + 0.03 || Math.abs(b.z) > T.width / 2 + 0.03) return `A bola ${b.n} está fora da mesa.`;
  for (const a of on) for (const b of on) if (a.n < b.n && Math.hypot(a.x - b.x, a.z - b.z) < D) return `As bolas ${a.n} e ${b.n} estão sobrepostas.`;
  return null;
}
const w = num(-2500, 2500);
const vReplay = obj({
  v: one(1), kind: one('sinucakrsk-replay'),
  shot: obj({ table: one('pool9', 'snooker12'), mode: one(...MODES), before: vBalls, final: vBalls, strike: obj({ vx: num(-14, 14), vy: opt(num(0, 14)), vz: num(-14, 14), wx: w, wy: w, wz: w, miss: bool }), mods: obj({ brake: opt(arr(int(1, 15), 15)), rubber: opt(bool), wet: opt(arr(obj({ x: num(-3, 3), z: num(-2, 2), r: num(0, 0.4), d: num(0, 99) }), 8)), glass: opt(arr(obj({ i: int(0, 2 ** 31), n: int(0, 15), f: num(0, 1), x: num(-3, 3), z: num(-2, 2), h: num(0, 0.5), r: num(0, 0.1), rt: num(0, 0.1), m: num(0.01, 2) }), 40)) }), dir: num(-7, 7), elev: num(0, 1.45), seat: int(0, 3), by: str(18), score: num(0, 1000), label: str(120) }),
});
export function parseReplay(text: string): { file?: ReplayFile; err?: string } {
  if (text.length > MAX_REPLAY) return { err: 'Arquivo grande demais.' };
  let j: unknown;
  try { j = JSON.parse(text); } catch { return { err: 'O arquivo não é um replay válido.' }; }
  if ((j as { kind?: string })?.kind === 'sinucakrsk-replay' && (j as { v?: number }).v !== 1) return { err: 'Versão de replay não suportada.' };
  const f = tryV(vReplay, j) as unknown as ReplayFile | null;
  if (!f) return { err: 'O arquivo não é um replay válido.' };
  const e = layoutError(f.shot.table, f.shot.before);
  return e ? { err: e } : { file: { ...f, shot: { ...f.shot, by: cleanName(f.shot.by), label: cleanChat(f.shot.label) } } };
}
const b64 = (s: string) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
/** Código de cenário: K1 + bolas em milímetros + soma de verificação. */
export function encodeScenario(bs: BallPos[]): string {
  const body = bs.filter((b) => b.on).map((b) => `${b.n},${Math.round(b.x * 1e4)},${Math.round(b.z * 1e4)}`).join(';');
  return 'K1' + b64(`${sum(body)}|${body}`);
}
const sum = (s: string) => { let h = 7; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 9973; return h; };
export function decodeScenario(code: string): { balls?: BallPos[]; err?: string } {
  const c = code.trim();
  if (c.length > 600 || !c.startsWith('K1')) return { err: 'Código não reconhecido.' };
  try {
    const [s, body] = atob(c.slice(2).replace(/-/g, '+').replace(/_/g, '/')).split('|');
    if (Number(s) !== sum(body)) return { err: 'Código incompleto ou alterado.' };
    const bs = vBalls(body.split(';').map((q) => { const [n, x, z] = q.split(',').map(Number); return { n, x: x / 1e4, z: z / 1e4, on: true }; }));
    const e = layoutError('pool9', bs);
    return e ? { err: e } : { balls: bs };
  } catch { return { err: 'Código inválido.' }; }
}
export type { GameState };
