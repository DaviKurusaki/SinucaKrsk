import type { BallPos, SimEvent } from '@krsk/physics';
export interface Ctx { potted: number[]; cue: BallPos; ev: SimEvent[]; foul: boolean }
export interface Challenge { id: string; name: string; desc: string; balls: BallPos[]; tut?: boolean; circle?: { x: number; z: number; r: number }; ok(c: Ctx): boolean; tip: string }
const B = (...l: [number, number, number][]): BallPos[] => l.map(([n, x, z]) => ({ n, x, z, on: true }));
export const banks = (ev: SimEvent[], n: number) => { const end = ev.findIndex((e) => e.k === 'drop' && e.a === n); return ev.slice(0, end < 0 ? undefined : end).filter((e) => e.k === 'cushion' && e.a === n && !e.jaw).length; };
const inC = (c: { x: number; z: number; r: number }) => (q: Ctx) => q.cue.on && Math.hypot(q.cue.x - c.x, q.cue.z - c.z) <= c.r;
const near = { x: 0.62, z: 0, r: 0.15 }, mid = { x: 0.05, z: -0.18, r: 0.3 };
export const CHALLENGES: Challenge[] = [
  { id: 'forca', tut: true, name: 'Força', desc: 'Role a branca e pare dentro do círculo de giz.', tip: 'Recuo curto e avanço suave dão pouca força.', balls: B([0, -0.8, 0]), circle: near, ok: inC(near) },
  { id: 'corte', tut: true, name: 'Corte', desc: 'Encaçape a 3 em ângulo na caçapa do canto.', tip: 'Mire para a branca encostar no lado da bola oposto à caçapa.', balls: B([0, 0.2, 0.05], [3, 0.85, 0.38]), ok: (c) => c.potted.includes(3) && c.cue.on },
  { id: 'puxada', tut: true, name: 'Retrocesso', desc: 'Encaçape a 5 e traga a branca de volta, para trás de onde ela saiu.', tip: 'Segure a tecla de efeito e desça a sola abaixo do centro da branca.', balls: B([0, 0.62, 0.075], [5, 0.95, 0.35]), ok: (c) => c.potted.includes(5) && c.cue.on && c.cue.x < 0.62 },
  { id: 'umatab', name: 'Uma tabela', desc: 'Encaçape a 2 depois de ela tocar uma tabela.', tip: 'O ângulo de saída é parecido com o de entrada. Mais força fecha o ângulo.', balls: B([0, -0.35, 0.1], [2, 0.1, 0.3]), ok: (c) => c.potted.includes(2) && c.cue.on && banks(c.ev, 2) >= 1 },
  { id: 'comb', name: 'Combinação', desc: 'Toque na 1 primeiro e encaçape a 9.', tip: 'Olhe a linha da 9 até a caçapa. A 1 precisa chegar nesse ponto.', balls: B([0, 0.1, 0.0], [1, 0.74, 0.27], [9, 0.98, 0.43]), ok: (c) => c.potted.includes(9) && c.cue.on },
  { id: 'posicao', name: 'Jogar com a próxima em mente', desc: 'Encaçape a 4 e deixe a branca no círculo.', tip: 'A branca sai a 90 graus do corte e depois segue o efeito.', balls: B([0, -0.35, 0.18], [4, -0.02, 0.5]), circle: mid, ok: (c) => c.potted.includes(4) && inC(mid)(c) },
];
const chalk = { x: -0.55, z: 0.12, r: 0.32 };
/** Desafio escondido: última bola com duas tabelas e a branca no círculo de giz. */
export const MIDNIGHT: Challenge = { id: 'meianoite', name: 'Desafio da Meia-Noite', desc: 'Encaçape a 8 depois de duas tabelas e deixe a branca dentro do círculo de giz.', tip: 'Pense no caminho da 8 em V, de uma tabela longa para a outra.', balls: B([0, -0.55, 0.12], [8, -0.1, 0.2]), circle: chalk, ok: (c) => c.potted.includes(8) && banks(c.ev, 8) >= 2 && inC(chalk)(c) };
