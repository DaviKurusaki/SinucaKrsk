/** Preferências, personagem, progresso e recordes em armazenamento local versionado. */
import { DEFAULT_LOOK, parseLook, type Look } from '@krsk/protocol';
import type { Quality } from '../render/engine.ts';
export const KEYS = { frente: 'KeyW', tras: 'KeyS', esquerda: 'KeyA', direita: 'KeyD', agachar: 'KeyC', interagir: 'KeyE', efeito: 'KeyF', poder: 'KeyQ', giz: 'KeyG', placar: 'Tab', chat: 'KeyT', gesto: 'KeyR', cacapa: 'KeyV', defesa: 'KeyN', push: 'KeyP', fino: 'ShiftLeft', mira: 'Space', beber: 'KeyH', soltar: 'KeyO', estojo: 'KeyU', atirar: 'KeyY', pod: 'KeyK', truque: 'KeyI', trocagiz: 'KeyJ', voltar: 'KeyZ', previa: 'KeyX', editar: 'KeyB', painel: 'KeyL' };
export type KeyName = keyof typeof KEYS;
export const KEY_LABEL: Record<KeyName, string> = { frente: 'Andar para frente', tras: 'Andar para trás', esquerda: 'Andar à esquerda', direita: 'Andar à direita', agachar: 'Agachar; na mira, levantar o taco (salto e massé)', interagir: 'Interagir', efeito: 'Segurar para escolher efeito', poder: 'Escolher poder (Arcade)', giz: 'Passar giz', trocagiz: 'Trocar a cor do giz', atirar: 'Atirar tralha (ou a bebida que está na mão)', pod: 'Pod: tirar do bolso; segurar para tragar, soltar para soprar', truque: 'Trocar o truque de fumaça', beber: 'Beber', soltar: 'Soltar o que está na mão (o pod volta ao bolso)', estojo: 'Guardar ou montar o taco (estojo)', placar: 'Placar e jogadores', chat: 'Abrir chat', gesto: 'Gestos e frases', cacapa: 'Trocar caçapa anunciada', defesa: 'Anunciar defesa', push: 'Push-out (bolas 9 e 10)', fino: 'Ajuste fino', voltar: 'Voltar jogada (treino)', previa: 'Mostrar previsão (treino)', editar: 'Mover bolas (treino)', painel: 'Painel do laboratório', mira: 'Entrar ou sair da mira (alternativa ao botão direito)' };
export interface Settings { quality: Quality; autoQ: boolean; sens: number; sensAim: number; invertY: boolean; motion: boolean; bob: boolean; hold: boolean; approach: boolean; lefty: boolean; fov: number; eye: number; vol: { geral: number; bolas: number; ambiente: number; passos: number; musica: number }; captions: boolean; contrast: boolean; scale: number; flash: boolean; chalk: number; /** Bolas da mesa: as do salão, listradas ou todas lisas. */ balls: 'salao' | 'listradas' | 'lisas'; /** A cerveja mexe com a mira. */ tipsy: boolean; /** Bots falam em voz alta. */ voz: boolean; keys: Record<KeyName, string>; server: string }
export interface Progress { /** Bichos ganhos na máquina, por tipo. */ pets: number[]; wins: number; games: number; done: string[]; best: Record<string, number>; stats: Record<string, { j: number; v: number; bolas: number; faltas: number; tacadas: number }>; title: string; tutorial: boolean }
interface Data { v: 2; set: Settings; look: Look; saved: (Look | null)[]; prog: Progress; layouts: { name: string; code: string }[] }
const base = (): Data => ({ v: 2, look: { ...DEFAULT_LOOK, name: 'Jogador ' + Math.floor(100 + Math.random() * 900), pessoa: 4 + Math.floor(Math.random() * 11) }, saved: [null, null, null], layouts: [], prog: { pets: [], wins: 0, games: 0, done: [], best: {}, stats: {}, title: '', tutorial: false },
  set: { quality: 'medio', autoQ: true, sens: 1, sensAim: 1, invertY: false, motion: true, bob: true, hold: false, approach: true, lefty: false, fov: 60, eye: 0, vol: { geral: 0.9, bolas: 1, ambiente: 0.6, passos: 0.6, musica: 0.35 }, captions: false, contrast: false, scale: 1, flash: true, chalk: 0, balls: 'salao', tipsy: true, voz: true, keys: { ...KEYS }, server: '' } });
const K = 'sinucakrsk';
function load(): Data {
  const d = base();
  try {
    const j = JSON.parse(localStorage.getItem(K) ?? 'null') as Partial<Data> | null;
    if (!j) return d;
    Object.assign(d.set, j.set, { vol: { ...d.set.vol, ...j.set?.vol }, keys: { ...KEYS, ...j.set?.keys } }); Object.assign(d.prog, j.prog);
    const old = (l: unknown, p: number) => (l && typeof l === 'object' && !('pessoa' in l) ? { ...l, pessoa: p } : l), wom = (j.look as { sex?: number } | undefined)?.sex === 1; d.look = parseLook(old(j.look, wom ? 15 + Math.floor(Math.random() * 8) : 4 + Math.floor(Math.random() * 11))) ?? d.look; d.saved = (j.saved ?? []).map((l) => parseLook(old(l, 0))).concat([null, null, null]).slice(0, 3); d.layouts = Array.isArray(j.layouts) ? j.layouts.slice(0, 30) : [];
  } catch { /* armazenamento indisponível ou corrompido: segue com o padrão */ }
  return d;
}
export const db = load();
export function save() { try { localStorage.setItem(K, JSON.stringify(db)); } catch { /* modo privado */ } }

export interface Achievement { id: string; name: string; desc: string; prize: string }
export const ACHIEVEMENTS: Achievement[] = [
  { id: 'primeira', name: 'Primeira ficha', desc: 'Vença uma partida.', prize: 'Título "Da casa" e o Desafio da Meia-Noite' },
  { id: 'tabela', name: 'De tabela', desc: 'Encaçape uma bola depois de ela tocar uma tabela.', prize: 'Taco verde e latão' },
  { id: 'combo', name: 'Carambola', desc: 'Encaçape por combinação.', prize: 'Taco roxo' },
  { id: 'serie', name: 'Mesa quente', desc: 'Encaçape quatro bolas seguidas na mesma vez.', prize: 'Título "Mesa quente"' },
  { id: 'dificil', name: 'Dono do salão', desc: 'Vença o José, no difícil.', prize: 'Taco preto e vermelho e luva preta' },
  { id: 'relogio', name: 'Contra o tempo', desc: 'Limpe a mesa no Contra o relógio.', prize: 'Título "Ligeiro"' },
  { id: 'meianoite', name: 'Meia-noite em ponto', desc: 'Complete o Desafio da Meia-Noite.', prize: 'Taco e luva dourados da Meia-Noite' },
];
export const TITLES: Record<string, string> = { primeira: 'Da casa', serie: 'Mesa quente', relogio: 'Ligeiro', meianoite: 'Da meia-noite' };
export const has = (id: string) => db.prog.done.includes(id);
export const cueUnlocked = (i: number) => i === 0 || i > 4 || has(['', 'tabela', 'combo', 'dificil', 'meianoite'][i]);
export const gloveUnlocked = (i: number) => i === 0 || has(['', 'dificil', 'meianoite'][i]);
let onUnlock: (a: Achievement) => void = () => {};
export const setUnlock = (f: typeof onUnlock) => { onUnlock = f; };
export function unlock(id: string) { if (has(id)) return; db.prog.done.push(id); save(); onUnlock(ACHIEVEMENTS.find((a) => a.id === id)!); }
