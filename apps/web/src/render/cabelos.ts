/** Cabelos por mecha, piercings e capuz, montados por código no espaço do corpo em repouso. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '@krsk/physics';

type G = THREE.BufferGeometry; type V = THREE.Vector3;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = THREE.MathUtils.clamp, ss = THREE.MathUtils.smoothstep;
/** Crânio: centro e raios, os mesmos do gerador do personagem. */
const C = v(0, 1.668, -0.012), R = v(0.0755, 0.083, 0.096);
/** Ponto fora do crânio: `th` desce do topo, `ph` dá a volta (0 é a frente) e `up` é a distância da pele. */
const over = (th: number, ph: number, up: number) => { const s = Math.sin(th); return v(C.x + (R.x + up) * s * Math.sin(ph), C.y + (R.y + up) * Math.cos(th), C.z + (R.z + up) * s * Math.cos(ph)); };
interface Lock { p: V[]; w: number; h: number; /** Voltas do cacho. */ turns: number; phase: number; /** Clareia ou escurece a mecha; a ponta é sempre um pouco mais clara. */ tone?: number }
/** Fecha cada mecha num tubo achatado que afina na ponta; com voltas, vira um cacho em espiral. */
function locks(ls: Lock[], rows: number, sides: number): G {
  const pos: number[] = [], col: number[] = [], idx: number[] = [], t0 = v(), n = v(), b = v();
  for (const l of ls) {
    const c = new THREE.CatmullRomCurve3(l.p), base = pos.length / 3;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, p = c.getPoint(t); c.getTangent(t, t0); n.copy(p).sub(C).normalize(); b.crossVectors(t0, n).normalize(); n.crossVectors(b, t0).normalize(); const k = l.turns ? Math.min(1, 0.55 + t * 3) * (1 - 0.45 * ss(t, 0.8, 1)) : Math.min(1, 0.5 + t * 2.5) * (1 - 0.80 * ss(t, 0.62, 1));
      for (let j = 0; j < sides; j++) { const a = (j / sides) * Math.PI * 2, q = l.turns ? 1 + 0.27 * Math.sin(t * l.turns * 6.2832 + a + l.phase) : 1, x = Math.cos(a) * l.w * k * q, y = Math.sin(a) * l.h * k * q; pos.push(p.x + b.x * x + n.x * y, p.y + b.y * x + n.y * y, p.z + b.z * x + n.z * y); if (l.tone) { const c0 = l.tone * (0.72 + 0.55 * t); col.push(c0 * 1.05, c0, c0 * 0.94); } }
    }
    for (let i = 0; i < rows; i++) for (let j = 0; j < sides; j++) { const a = base + i * sides + j, d = base + i * sides + ((j + 1) % sides); idx.push(a, d, a + sides, d, d + sides, a + sides); }
    for (let j = 1; j + 1 < sides; j++) { const e = base + rows * sides; idx.push(e, e + j, e + j + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** Cachinhos definidos: volume no topo, franja solta na testa e laterais curtas. */
function curls(rows: number, sides: number, every: number): G {
  const r = rng(77), ls: Lock[] = [], N = 215;
  for (let i = 0; i < N; i++) {
    const y = 1 - ((i + 0.5) / N) * 0.93, th = Math.acos(y), ph = i * 2.39996 + r() * 0.3, front = Math.max(0, Math.cos(ph)), k = r(), len = 0.05 + 0.024 * r(); if (i % every) continue;
    const lift = 0.017 + 0.030 * (1 - th / 1.6) + 0.010 * k, p: V[] = [over(th, ph, 0.004)], out = Math.min(1.62, th + 0.10), a = over(out, ph, lift); p.push(a); const dir = v(Math.sin(ph), 0, Math.cos(ph)), fall = ss(th, 0.25, 0.95);
    for (let q = 1; q <= 3; q++) { const s = (q / 3) * len; p.push(a.clone().addScaledVector(dir, s * (0.62 - 0.52 * fall) * (1 - 0.18 * q) + 0.002 * fall).add(v((r() - 0.5) * 0.007, -s * (0.25 + 0.75 * fall) + (1 - fall) * 0.007 * Math.sin(q), (r() - 0.5) * 0.007))); }
    // franja para na testa; atrás e dos lados, para acima das orelhas
    const stop = front > 0.55 ? 1.677 + 0.010 * r() : 1.652 + 0.012 * r(); for (const e of p) if (e.y < stop) e.y = stop + (e.y - stop) * 0.12;
    ls.push({ p, w: 0.0086 + 0.0018 * r(), h: 0.0086 + 0.0018 * r(), turns: 3.6 + r() * 1.2, phase: r() * 6.28 });
  }
  return locks(ls, rows, sides);
}
/** Ondulado médio com risca de lado: cada mecha nasce na risca, sobe, tomba sobre a cabeça e termina numa onda. As vizinhas ondulam juntas, senão vira esfregão. */
function waves(rows: number, sides: number, every: number): G {
  const r = rng(23), ls: Lock[] = [], dir = (p: V) => p.sub(C).divide(R).normalize(), U = 27; let n = 0;
  for (let layer = 0; layer < 3; layer++) for (const s of [1, -1]) for (let i = 0; i < U; i++) {
    const u = clamp((i + 0.5 * (layer % 2) + (r() - 0.5) * 0.5) / (U - 1), 0, 1), q = r(), w = r(), sh = r(); if (n++ % every) continue;
    const root = dir(v(0.016 + 0.004 * Math.sin(u * 7), 1.70 + 0.05 * Math.sin((0.30 + 0.62 * u) * Math.PI), 0.074 - 0.158 * u)), ph = s * (0.86 + 2.22 * u ** 0.92 + (q - 0.5) * 0.16), th = 1.42 - 0.20 * layer * (0.5 + w) + 0.10 * (w - 0.5) + 0.30 * ss(u, 0.5, 0.85), to = v(Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)), om = Math.acos(clamp(root.dot(to), -1, 1)), so = Math.sin(om), wave = u * 4.2 + s * 0.9 + layer * 1.1 + (q - 0.5) * 0.7, long = (0.012 + 0.046 * ss(u, 0.40, 0.90) + 0.012 * w) * (1 - 0.22 * layer), side = v(Math.cos(ph), 0, -Math.sin(ph)), out = v(Math.sin(ph), 0, Math.cos(ph)), p: V[] = [];
    for (let k = 0; k <= 9; k++) {
      const t = k / 9, a = Math.min(1, t / 0.74), d = so < 1e-3 ? to.clone() : root.clone().multiplyScalar(Math.sin((1 - a) * om) / so).addScaledVector(to, Math.sin(a * om) / so), up = 0.008 + 0.0040 * (2 - layer) + 0.019 * Math.sin(Math.min(1, a * 1.25 + 0.12) * Math.PI * 0.82) * (1 - 0.35 * ss(a, 0.5, 1)), e = v(C.x + (R.x + up) * d.x, C.y + (R.y + up) * d.y, C.z + (R.z + up) * d.z), b = Math.max(0, (t - 0.74) / 0.26), W = ss(t, 0.18, 0.6), S = Math.sin(t * 9.6 + wave);
      e.addScaledVector(out, 0.0055 * W * S - (0.030 * b + 0.012 * ss(t, 0.45, 0.8)) * ss(u, 0.45, 0.8) + 0.007 * b * b * (w - 0.35)).addScaledVector(side, 0.0085 * W * Math.cos(t * 9.6 + wave) + s * 0.006 * b * (q - 0.3)); e.y -= long * b; p.push(e);
    }
    ls.push({ p, w: 0.0165 + 0.006 * q, h: 0.0062, turns: 0, phase: 0, tone: 0.80 + 0.5 * sh });
  }
  return locks(ls, rows, sides);
}
/** Empurra uma peça pronta para longe do crânio (ou para perto), com a força dada por altura. */
function puff(src: G, f: (p: V) => number): G { const g = src.clone(), a = g.attributes.position as THREE.BufferAttribute, p = v(), d = v(); for (let i = 0; i < a.count; i++) { p.fromBufferAttribute(a, i); d.copy(p).sub(C).divide(R).normalize(); p.addScaledVector(d, f(p)); a.setXYZ(i, p.x, p.y, p.z); } return g; }
const cache = new Map<string, G>();
/** Cabelos 7 (cachinhos), 8 (ondulado) e 9 (máquina): camada de baixo e mechas. `base` é o cabelo curto do modelo. */
export function hairGeo(n: number, base: G, low: boolean): { under: G; locks: G | null } {
  const get = (k: string, f: () => G) => { let g = cache.get(k); if (!g) cache.set(k, (g = f())); return g.clone(); }, l = low ? 'l' : 'h';
  if (n === 9) return { under: get('u9' + l, () => puff(base, () => -0.0052)), locks: null };
  if (n === 7) return { under: get('u7' + l, () => puff(base, (p) => -0.003 + 0.024 * ss(p.y, 1.695, 1.725))), locks: get('c' + l, () => (low ? curls(4, 4, 2) : curls(22, 6, 1))) };
  return { under: get('u8' + l, () => puff(base, (p) => 0.002 - 0.020 * ss(p.z, 0.015, 0.045) + 0.010 * ss(p.y, 1.715, 1.75))), locks: get('w' + l, () => (low ? waves(7, 4, 2) : waves(24, 8, 1))) };
}
/** Prende tudo a um osso só, sem perder o índice. */
export function rigid(g: G, bone: number): G { const n = g.attributes.position.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4); for (let i = 0; i < n; i++) { si[i * 4] = bone; sw[i * 4] = 1; } for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g; }

/** Ponto do rosto à frente de (x, y) e a normal ali. */
function face(head: G, x: number, y: number) { const p = head.attributes.position, n = head.attributes.normal; let b = 0, m = 1e9; for (let i = 0; i < p.count; i++) { if (p.getZ(i) < 0.03) continue; const d = (p.getX(i) - x) ** 2 + (p.getY(i) - y) ** 2; if (d < m) { m = d; b = i; } } return { p: v(x, y, p.getZ(b)), n: v(n.getX(b), n.getY(b), n.getZ(b)) }; }
/** 1 nariz, 2 sobrancelha, 3 lábio, 4 sobrancelha e lábio. */
export function piercing(k: number, head: G): G {
  const out: G[] = [], ball = (p: V, r = 0.0021) => out.push(new THREE.SphereGeometry(r, 12, 10).translate(p.x, p.y, p.z)), ring = (x: number, y: number, r: number, yaw: number, dy: number) => { const f = face(head, x, y); out.push(new THREE.TorusGeometry(r, 0.0009, 8, 24).rotateY(yaw).translate(f.p.x, f.p.y + dy, f.p.z + 0.0008)); };
  if (k === 1) ring(0.0125, 1.5985, 0.0045, 1.15, -0.0005);
  if (k === 2 || k === 4) for (const [x, y] of [[-0.0405, 1.6655], [-0.0435, 1.6535]]) { const f = face(head, x, y); ball(f.p.addScaledVector(f.n, 0.0022), 0.0024); }
  if (k >= 3) { ring(0.0165, 1.5575, 0.0042, 1.25, 0); const f = face(head, 0.0165, 1.5535); ball(f.p.addScaledVector(f.n, 0.002), 0.0019); }
  return mergeGeometries(out.map((g) => { const q = g.toNonIndexed(); q.deleteAttribute('uv'); return q; }), false)!;
}
/** Capuz caído nas costas, cordões, bolso e barra do moletom, apoiados na roupa. */
export function hood(shirt: G, pants: G): { cloth: G; cords: G; hem: G } {
  const pos = shirt.attributes.position, front = (x: number, y: number) => { let z = -1; for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getX(i) - x) < 0.03 && Math.abs(pos.getY(i) - y) < 0.03) z = Math.max(z, pos.getZ(i)); return z; }, soft = (x: number, y: number) => { let z = 0, w = 0; for (let i = 0; i < pos.count; i++) { const a = pos.getX(i) - x, b = pos.getY(i) - y; if (pos.getZ(i) < 0.03 || Math.abs(a) > 0.06 || Math.abs(b) > 0.06) continue; const k = Math.exp(-(a * a + b * b) / 0.0005); z += pos.getZ(i) * k; w += k; } return w > 1e-6 ? z / w : front(x, y); }, clean = (g: G) => { const q = g.index ? g.toNonIndexed() : g; q.deleteAttribute('uv'); return q; };
  // gola grossa que cruza na frente e engorda atrás, onde o capuz descansa
  const S = 72, T = 16, P: number[] = [], I: number[] = []; for (let i = 0; i < S; i++) { const a = (i / S) * Math.PI * 2, b = (1 - Math.cos(a)) / 2, f = 1 - b, c = v(Math.sin(a) * (0.079 + 0.022 * b), 1.482 - 0.060 * f ** 2 + 0.010 * b, Math.cos(a) * (0.082 + 0.012 * b) - 0.018 - 0.012 * b), w = 0.018 + 0.018 * b, h = 0.028 + 0.030 * b, o = v(Math.sin(a), 0, Math.cos(a)); for (let j = 0; j < T; j++) { const q = (j / T) * Math.PI * 2, fold = 1 + 0.09 * Math.sin(a * 9 + q * 2) * b; P.push(c.x + o.x * Math.cos(q) * w * fold, c.y + Math.sin(q) * h * fold - Math.max(0, Math.cos(q)) * 0.026 * b, c.z + o.z * Math.cos(q) * w * fold); } }
  for (let i = 0; i < S; i++) for (let j = 0; j < T; j++) { const a = i * T + j, b = i * T + ((j + 1) % T), c = ((i + 1) % S) * T + j, d = ((i + 1) % S) * T + ((j + 1) % T); I.push(a, c, b, b, c, d); }
  const roll = new THREE.BufferGeometry(); roll.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); roll.setIndex(I); roll.computeVertexNormals();
  // bolso canguru: placa que acompanha a barriga
  const pk = new THREE.PlaneGeometry(0.25, 0.135, 14, 8), q = pk.attributes.position; for (let i = 0; i < q.count; i++) { const u = q.getY(i) / 0.0675, x = q.getX(i) * (u > 0 ? 1 - 0.34 * u : 1), y = 1.075 + q.getY(i), e = Math.max(Math.abs(q.getX(i)) / 0.125, Math.abs(u)); q.setXYZ(i, x, y, soft(x, y) + 0.010 - (e > 0.97 ? 0.013 : 0)); } pk.computeVertexNormals();
  const cord = (s: number) => { const pts = [0, 1, 2, 3].map((i) => { const y = 1.425 - i * 0.043, x = s * (0.030 + 0.004 * Math.sin(i * 1.3)); return v(x, y, front(x, y) + (i ? 0.005 : 0.02)); }); return clean(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 18, 0.0026, 7)); };
  // barra canelada: contorna a cintura por fora da calça e esconde o fim da camisa
  const N = 60, rad = new Float32Array(N).fill(0.1); for (const g of [shirt, pants]) { const a = g.attributes.position; for (let i = 0; i < a.count; i++) { const y = a.getY(i); if (y < 0.88 || y > 1.0 || Math.abs(a.getX(i)) > 0.21) continue; const x = a.getX(i), z = a.getZ(i), k = Math.round(((Math.atan2(x, z) / 6.28318 + 1) % 1) * N) % N; rad[k] = Math.max(rad[k], Math.hypot(x, z)); } }
  for (let q = 0; q < 3; q++) { const c = rad.slice(); for (let i = 0; i < N; i++) rad[i] = Math.max(c[i], (c[(i + 1) % N] + c[(i + N - 1) % N] + c[i]) / 3); }
  const HP: number[] = [], HI: number[] = [], prof: [number, number][] = [[-0.012, 0.872], [0.005, 0.876], [0.009, 0.90], [0.009, 0.925], [0.004, 0.942], [0.013, 0.955], [0.010, 0.985], [-0.006, 1.03]]; for (let i = 0; i < N; i++) { const a = (i / N) * 6.28318; for (const [o, y] of prof) { const r = rad[i] + o + (y < 0.94 ? (i % 2 ? 0.0016 : 0) : 0); HP.push(Math.sin(a) * r, y, Math.cos(a) * r); } }
  const K = prof.length; for (let i = 0; i < N; i++) for (let j = 0; j + 1 < K; j++) { const a = i * K + j, b = ((i + 1) % N) * K + j; HI.push(a, b, a + 1, b, b + 1, a + 1); } const band = new THREE.BufferGeometry(); band.setAttribute('position', new THREE.Float32BufferAttribute(HP, 3)); band.setIndex(HI); band.computeVertexNormals();
  return { hem: band, cloth: mergeGeometries([clean(roll), clean(pk)], false)!, cords: mergeGeometries([cord(1), cord(-1)], false)! };
}
export const fadeColors = (g: G, hair: THREE.Color, skin: THREE.Color) => { const p = g.attributes.position, a = new Float32Array(p.count * 3), c = new THREE.Color(); for (let i = 0; i < p.count; i++) { c.copy(skin).lerp(hair, clamp(0.58 + 0.42 * ss(p.getY(i) + 0.25 * Math.max(0, p.getZ(i)), 1.655, 1.715), 0, 1)); c.toArray(a, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
