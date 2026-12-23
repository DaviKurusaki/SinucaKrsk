/** Repertório original de cada salão, em semicolcheias. Notas em MIDI; acorde = baixo e depois as vozes. */
export const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);
export interface Style { bpm: number; swing: number; chords: number[][]; /** 9 fundamental, 5 quinta, 8 oitava. */ bass: number[][]; comp: string[]; /** Por compasso: posição, nota, duração. */ melody: [number, number, number][][]; tone: string; lead: string; bassTone: string; strum: number; hold: number; drum?: [string, string] }
const B = (...p: [number, number][]) => { const l = Array<number>(16).fill(0); for (const [i, v] of p) l[i] = v; return l; };
export const STYLES: Style[] = [
  // Última Ficha: bossa de violão
  { bpm: 116, swing: 0, chords: [[41, 57, 60, 64, 67], [41, 57, 60, 64, 67], [43, 59, 62, 65, 69], [43, 59, 62, 65, 69], [38, 57, 60, 65, 69], [43, 58, 62, 65, 69], [41, 57, 60, 64, 67], [48, 58, 62, 64, 69]], bass: [B([0, 9], [6, 9], [8, 5], [14, 5])], comp: ['x..x..x...x..x..', '..x..x..x..x..x.'],
    melody: [[[0, 72, 6], [6, 69, 2], [8, 67, 6]], [[2, 69, 2], [4, 72, 8]], [[0, 74, 6], [6, 71, 2], [8, 69, 6]], [[4, 71, 8]], [[0, 72, 4], [4, 69, 4], [8, 65, 6]], [[2, 65, 2], [4, 67, 2], [6, 70, 6]], [[0, 69, 10]], []], tone: 'violao', lead: 'violao', bassTone: 'baixo', strum: 0.006, hold: 2.6 },
  // Cobertura 019: noite calma de piano elétrico
  { bpm: 78, swing: 0.12, chords: [[36, 59, 62, 64, 67], [45, 60, 64, 67, 71], [38, 60, 65, 69, 76], [43, 59, 65, 69, 74]], bass: [B([0, 9], [10, 5]), B([0, 9], [7, 9], [12, 5])], comp: ['x.....x.........', 'x.........x.....'],
    melody: [[[4, 76, 4], [8, 74, 6]], [[2, 72, 4], [6, 71, 8]], [[4, 69, 4], [8, 72, 4], [12, 76, 4]], [[0, 74, 12]], [[4, 79, 4], [8, 76, 6]], [[2, 74, 4], [6, 72, 8]], [[4, 77, 4], [8, 76, 2], [10, 72, 6]], [[0, 71, 12]]], tone: 'eletrico', lead: 'eletrico', bassTone: 'baixo', strum: 0.012, hold: 5 },
  // Clube Meia-Noite: baixo andante e órgão
  { bpm: 104, swing: 0.3, chords: [[38, 60, 65, 69], [43, 59, 65, 69], [36, 59, 64, 67], [45, 61, 67, 70]], bass: [B([0, 9], [4, 3], [8, 5], [12, 10]), B([0, 9], [4, 4], [8, 5], [12, 6])], comp: ['...x......x.....', '......x.......x.'],
    melody: [[[0, 69, 3], [4, 72, 3], [8, 77, 5]], [[2, 76, 2], [4, 74, 3], [8, 71, 5]], [[0, 72, 6], [8, 67, 4]], [], [[0, 74, 3], [4, 77, 3], [8, 76, 5]], [[4, 74, 3], [8, 71, 3], [12, 74, 3]], [[0, 76, 10]], [[8, 73, 3], [12, 70, 3]]], tone: 'orgao', lead: 'eletrico', bassTone: 'baixo', strum: 0, hold: 1.6, drum: ['x.......x.......', '....x.......x...'] },
  // Parts Seals: samba de violão no radinho do galpão
  { bpm: 96, swing: 0.06, chords: [[48, 60, 64, 67, 69], [45, 61, 64, 67, 73], [50, 60, 65, 69, 72], [43, 59, 65, 67, 71], [48, 60, 64, 67, 69], [48, 58, 64, 67, 72], [41, 60, 65, 69, 72], [43, 59, 65, 67, 71]], bass: [B([0, 9], [4, 9], [8, 5], [12, 5])], comp: ['x.xx.x.x.xx.x.x.', '.x.x.xx.x.x.xx.x'],
    melody: [[[0, 76, 2], [2, 79, 2], [4, 76, 3], [8, 72, 4]], [[2, 73, 2], [4, 76, 2], [6, 79, 6]], [[0, 77, 3], [4, 74, 2], [6, 72, 4]], [[2, 71, 2], [4, 74, 2], [6, 71, 6]], [[0, 76, 2], [2, 79, 2], [4, 84, 6]], [[2, 82, 2], [4, 79, 6]], [[0, 77, 2], [2, 81, 2], [4, 77, 3], [8, 72, 4]], [[0, 74, 3], [4, 71, 2], [6, 67, 6]]], tone: 'violao', lead: 'violao', bassTone: 'baixo', strum: 0.004, hold: 1.5, drum: ['....x.......x...', 'x..x..x...x.x...'] },
  // Zumm: levada de pub
  { bpm: 108, swing: 0.1, chords: [[40, 59, 64, 67], [40, 59, 64, 67], [43, 59, 62, 67], [45, 57, 61, 64]], bass: [B([0, 9], [3, 9], [6, 8], [8, 9], [11, 5], [14, 10])], comp: ['x...x.x...x.x...', 'x..x..x.x..x..x.'],
    melody: [[[0, 71, 3], [4, 74, 2], [6, 76, 6]], [], [[0, 74, 3], [4, 71, 2], [6, 67, 6]], [[8, 69, 3], [12, 71, 3]], [[0, 76, 3], [4, 79, 2], [6, 76, 6]], [[8, 74, 2], [10, 71, 4]], [[0, 71, 3], [4, 74, 6]], [[0, 73, 3], [4, 69, 8]]], tone: 'violao', lead: 'violao', bassTone: 'baixo', strum: 0.003, hold: 1.8, drum: ['x.......x.x.....', '....x.......x...'] },
];
