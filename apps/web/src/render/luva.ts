/** Luva de três dedos recortada da própria malha da mão: mesmos vértices e pesos, então a pele nunca fura o tecido. */
import * as THREE from 'three';

type V = THREE.Vector3; type At = [string, number];
const ATTR: At[] = [['position', 3], ['normal', 3], ['skinIndex', 4], ['skinWeight', 4]];
const THICK = 0.0011, HEM = 0.0008;

/** Divide a mão em luva e pele. `rest(osso)` dá a junta em repouso; `idx` o número do osso. */
export function splitGlove(hand: THREE.BufferGeometry, idx: Record<string, number>, rest: (n: string) => V): { glove: THREE.BufferGeometry; skin: THREE.BufferGeometry } {
  const src = ATTR.map(([n]) => hand.attributes[n] as THREE.BufferAttribute), color = hand.attributes.color as THREE.BufferAttribute | undefined, N = src[0].count, F = new Float32Array(N), p = new THREE.Vector3();
  // onde a malha acaba em cada dedo: polegar, indicador e médio cobertos até a última junta; os outros, só a base
  const cut: { b: number[]; o: V; d: V; at: number }[] = [];
  for (const s of ['L', 'R']) for (let f = 0; f < 5; f++) { const j = f < 3 ? ['b', 'c'] : ['a', 'b'], a = rest(`f${f}${j[0]}${s}`), c = rest(`f${f}${j[1]}${s}`), d = c.clone().sub(a), l = d.length(); cut.push({ b: 'abc'.split('').map((k) => idx[`f${f}${k}${s}`]), o: a, d: d.divideScalar(l), at: f < 3 ? l - 0.003 : l * 0.42 }); }
  const cuff = (['L', 'R'] as const).map((s) => { const w = rest('hand' + s), k = rest('f2a' + s); return { b: idx['hand' + s], o: w, d: k.sub(w).normalize() }; });
  for (let i = 0; i < N; i++) {
    p.fromBufferAttribute(src[0], i); let best = -1, bw = -1; for (let k = 0; k < 4; k++) if (src[3].getComponent(i, k) > bw) { bw = src[3].getComponent(i, k); best = src[2].getComponent(i, k); }
    const c = cut.find((q) => q.b.includes(best)), w = cuff[p.x > 0 ? 0 : 1]; F[i] = Math.min(w.d.dot(p.clone().sub(w.o)) + 0.010, c ? c.at - c.d.dot(p.sub(c.o)) : 1);
  }
  type Vx = number[]; const out = { g: [] as Vx[], s: [] as Vx[] }, C = color ? 3 : 0;
  const read = (i: number): Vx => { const r: Vx = []; ATTR.forEach(([, n], a) => { for (let k = 0; k < n; k++) r.push(src[a].getComponent(i, k)); }); if (C) for (let k = 0; k < 3; k++) r.push(color!.getComponent(i, k)); return r; };
  // no corte, os pesos vêm da ponta mais próxima; a posição é a do plano
  const mid = (a: Vx, b: Vx, t: number): Vx => a.map((x, k) => (k >= 6 && k < 14 ? (t < 0.5 ? x : b[k]) : x + (b[k] - x) * t)); const lift = (q: Vx, h: number): Vx => { const r = q.slice(), l = Math.hypot(q[3], q[4], q[5]) || 1; for (let k = 0; k < 3; k++) r[k] += (q[3 + k] / l) * h; return r; };
  const I = hand.index!;
  for (let t = 0; t < I.count; t += 3) {
    const v = [I.getX(t), I.getX(t + 1), I.getX(t + 2)], f = v.map((i) => F[i]), inn = f.filter((q) => q > 0).length; if (inn === 3) { for (const i of v) out.g.push(lift(read(i), THICK)); continue; } if (!inn) { for (const i of v) out.s.push(read(i)); continue; }
    const k = f.findIndex((q) => (q > 0) === (inn === 1)), o = [k, (k + 1) % 3, (k + 2) % 3], [a, b, c] = o.map((q) => read(v[q])), ab = mid(a, b, f[o[0]] / (f[o[0]] - f[o[1]])), ac = mid(a, c, f[o[0]] / (f[o[0]] - f[o[2]])), one = [a, ab, ac], two = [ab, b, c, ab, c, ac];
    for (const q of inn === 1 ? one : two) out.g.push(lift(q, THICK)); for (const q of inn === 1 ? two : one) out.s.push(q);
    // barra: fecha a espessura do tecido na borda
    const [m, n] = inn === 1 ? [ac, ab] : [ab, ac], M = lift(m, THICK), K = lift(n, THICK), m0 = lift(m, -HEM), n0 = lift(n, -HEM); out.g.push(M, m0, K, K, m0, n0);
  }
  const make = (vs: Vx[]) => {
    // vértices iguais voltam a ser um só, para o arquivo da mão não triplicar na memória
    const map = new Map<string, number>(), ix: number[] = [], u: Vx[] = []; for (const q of vs) { const key = q.slice(0, 6).map((x) => Math.round(x * 1e5)).join(); let i = map.get(key); if (i === undefined) { i = u.length; map.set(key, i); u.push(q); } ix.push(i); }
    const g = new THREE.BufferGeometry(); let o = 0; for (const [n, k] of ATTR) { const a = n === 'skinIndex' ? new Uint8Array(u.length * k) : new Float32Array(u.length * k); u.forEach((q, i) => { for (let j = 0; j < k; j++) a[i * k + j] = q[o + j]; }); g.setAttribute(n, new THREE.BufferAttribute(a, k)); o += k; }
    if (C) { const a = new Float32Array(u.length * 3); u.forEach((q, i) => { for (let j = 0; j < 3; j++) a[i * 3 + j] = q[o + j]; }); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); } g.setIndex(ix); return g;
  };
  const glove = make(out.g), skin = make(out.s); glove.deleteAttribute('color'); return { glove, skin };
}
