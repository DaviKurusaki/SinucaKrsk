/** Texturas geradas em canvas: nenhum arquivo externo, resolução ajustada ao perfil. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';

export const canvas = (w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void) => {
  const e = document.createElement('canvas'); e.width = w; e.height = h;
  draw(e.getContext('2d', { willReadFrequently: true })!, w, h); return e;
};
let aniso = 8;
export const setAniso = (n: number) => { aniso = n; };
export function tex(c: HTMLCanvasElement, rep: [number, number] | null = [1, 1], srgb = true) {
  const t = new THREE.CanvasTexture(c);
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...rep); }
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = aniso; return t;
}
/** Ruído periódico em várias oitavas, 0..1. */
export function noiseField(n: number, cells: number, oct: number, seed: number, sx = 1, sy = 1) {
  const out = new Float32Array(n * n); let amp = 1, tot = 0;
  for (let o = 0; o < oct; o++) {
    const cx = Math.max(1, Math.round(cells * sx) << o), cy = Math.max(1, Math.round(cells * sy) << o), r = rng(seed + o * 71), g = Float32Array.from({ length: cx * cy }, r);
    for (let y = 0; y < n; y++) { const fy = (y / n) * cy, y0 = Math.floor(fy), ty = fy - y0, vy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) { const fx = (x / n) * cx, x0 = Math.floor(fx), tx = fx - x0, vx = tx * tx * (3 - 2 * tx), a = g[(y0 % cy) * cx + (x0 % cx)], b = g[(y0 % cy) * cx + ((x0 + 1) % cx)], c = g[((y0 + 1) % cy) * cx + (x0 % cx)], d = g[((y0 + 1) % cy) * cx + ((x0 + 1) % cx)]; out[y * n + x] += amp * (a + (b - a) * vx + (c + (d - c) * vx - a - (b - a) * vx) * vy); } }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
/** Pinta um canvas por pixel a partir de f(i, x, y) -> [r,g,b] 0..255. */
export const pixels = (n: number, f: (i: number, x: number, y: number) => [number, number, number]) => canvas(n, n, (c) => {
  const d = c.createImageData(n, n);
  for (let i = 0; i < n * n; i++) { const p = f(i, i % n, (i / n) | 0); d.data[i * 4] = p[0]; d.data[i * 4 + 1] = p[1]; d.data[i * 4 + 2] = p[2]; d.data[i * 4 + 3] = 255; }
  c.putImageData(d, 0, 0);
});
export const normalFrom = (h: Float32Array, n: number, k: number) => pixels(n, (_i, x, y) => {
  const at = (a: number, b: number) => h[((b + n) % n) * n + ((a + n) % n)], dx = (at(x - 1, y) - at(x + 1, y)) * k, dy = (at(x, y - 1) - at(x, y + 1)) * k, l = Math.hypot(dx, dy, 1);
  return [127.5 + (dx / l) * 127.5, 127.5 - (dy / l) * 127.5, 127.5 + 127.5 / l];
});
const hex = (s: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)) as [number, number, number];
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t) as [number, number, number];

/** Madeira com veio orientado em x. */
export function wood(dark: string, light: string, seed = 1, rings = 7) {
  const n = 512, g = noiseField(n, 3, 5, seed, 0.6, 5), f = noiseField(n, 4, 4, seed + 5, 1, 40), a = hex(dark), b = hex(light);
  const h = new Float32Array(n * n);
  const c = pixels(n, (i, _x, y) => { const v = (y / n) * rings + g[i] * 3.2, r = 0.5 + 0.5 * Math.sin(v * 6.283), k = r * 0.55 + f[i] * 0.65 - 0.12, pore = f[i] < 0.34 ? 0.72 : 1; h[i] = f[i] * pore; return mix(a, b, Math.max(0, Math.min(1, k))).map((q) => q * pore) as [number, number, number]; });
  return { map: c, normal: normalFrom(h, n, 1.4) };
}
export function cloth(color: string) {
  const n = 512, a = noiseField(n, 64, 3, 3), b = noiseField(n, 6, 3, 9), f = noiseField(n, 40, 2, 21, 1, 0.35), c = hex(color), h = new Float32Array(n * n);
  const map = pixels(n, (i) => { const v = 0.8 + (a[i] - 0.5) * 0.2 + (b[i] - 0.5) * 0.08 + (f[i] - 0.5) * 0.1; h[i] = a[i] * 0.7 + f[i] * 0.5; return [c[0] * v, c[1] * v, c[2] * v]; });
  return { map, normal: normalFrom(h, n, 1.6) };
}
export function plaster(base: string, stain: string, amt = 0.5, seed = 4) {
  const n = 512, a = noiseField(n, 3, 6, seed), b = noiseField(n, 30, 3, seed + 3), p = hex(base), q = hex(stain);
  return { map: pixels(n, (i) => { const t = Math.max(0, Math.min(1, (a[i] - 0.45) * 2.4 * amt + (b[i] - 0.5) * 0.25)); return mix(p, q, t); }), normal: normalFrom(b, n, 0.8) };
}
/** Alvenaria aparente: blocos pintados descascando ou tijolo baiano com ranhuras. */
export function masonry(o: { cols: number; rows: number; base: string; tone: string; joint: string; stain: string; wear: number; rib?: boolean; seed?: number }) {
  const n = 1024, sd = o.seed ?? 41, a = noiseField(n, 4, 6, sd), g = noiseField(n, 50, 3, sd + 2), h = new Float32Array(n * n), B = hex(o.base), T = hex(o.tone), J = hex(o.joint), S = hex(o.stain), bw = n / o.cols, bh = n / o.rows, r = rng(sd + 9), tone = Float32Array.from({ length: o.cols * o.rows }, r);
  const map = pixels(n, (i, x, y) => {
    const row = Math.min(o.rows - 1, Math.floor(y / bh)), xx = (x + (row % 2 ? bw / 2 : 0)) % n, col = Math.min(o.cols - 1, Math.floor(xx / bw)), ex = Math.min(xx % bw, bw - (xx % bw)), ey = Math.min(y % bh, bh - (y % bh)), e = Math.min(ex, ey), jw = 3 + (g[i] - 0.5) * 4, inJ = e < jw;
    const rib = o.rib && !inJ ? 0.82 + 0.18 * Math.min(1, Math.abs(Math.sin(((y % bh) / bh) * Math.PI * 5)) * 2.2) : 1; h[i] = inJ ? 0.1 : 0.75 * rib + g[i] * 0.25;
    let c = inJ ? J : mix(B, T, tone[row * o.cols + col]); const w = Math.max(0, Math.min(1, (a[i] - 0.56) * 9 + (g[i] - 0.5) * 2.4)); c = mix(c, S, w * o.wear); const k = rib * (0.93 + g[i] * 0.14); return [c[0] * k, c[1] * k, c[2] * k];
  });
  return { map, normal: normalFrom(h, n, 1.6) };
}
/** Ladrilho hidráulico gasto: um módulo com quatro peças. */
export function hydraulic() {
  const n = 1024, w = noiseField(n, 4, 5, 8), sc = noiseField(n, 60, 2, 9), h = new Float32Array(n * n).fill(1);
  const base = canvas(n, n, (c) => {
    const s = n / 2;
    for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
      c.save(); c.translate(i * s + s / 2, j * s + s / 2); c.rotate(((i + j) % 2) * Math.PI / 2);
      c.fillStyle = '#c9b793'; c.fillRect(-s / 2, -s / 2, s, s);
      c.fillStyle = '#6f2f25'; for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(-s / 2, -s / 2); c.arc(-s / 2, -s / 2, s * 0.36, 0, Math.PI / 2); c.fill(); }
      c.fillStyle = '#c9b793'; for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(-s / 2, -s / 2); c.arc(-s / 2, -s / 2, s * 0.24, 0, Math.PI / 2); c.fill(); }
      c.fillStyle = '#2f4a48'; for (let k = 0; k < 4; k++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(s * 0.17, -s * 0.13, s * 0.4, 0); c.quadraticCurveTo(s * 0.17, s * 0.13, 0, 0); c.fill(); }
      c.fillStyle = '#6f2f25'; c.beginPath(); c.arc(0, 0, s * 0.06, 0, 7); c.fill(); c.restore();
    }
    c.fillStyle = '#4a4035'; for (let k = 0; k <= 2; k++) { c.fillRect(k * s - 3, 0, 6, n); c.fillRect(0, k * s - 3, n, 6); }
  }), d = base.getContext('2d')!.getImageData(0, 0, n, n).data;
  const map = pixels(n, (i, x, y) => { const s = n / 2, e = Math.min(x % s, s - (x % s), y % s, s - (y % s)); h[i] = e < 4 ? 0 : 1; const t = Math.max(0, (w[i] - 0.42) * 1.5) + (sc[i] > 0.68 ? 0.12 : 0); return mix([d[i * 4], d[i * 4 + 1], d[i * 4 + 2]], [120, 106, 84], Math.min(0.75, t)); });
  return { map, normal: normalFrom(h, n, 0.6), rough: pixels(n, (i) => { const v = 90 + w[i] * 120 + (h[i] ? 0 : 60); return [v, v, v]; }) };
}
export function planks(dark: string, light: string, rows = 6) {
  const { map } = wood(dark, light, 12, 9), n = 1024, r = rng(5), h = new Float32Array(n * n).fill(1);
  const c = canvas(n, n, (g) => { const s = n / rows; for (let j = 0; j < rows; j++) { let x = -r() * n * 0.6; while (x < n) { const w = n * (0.45 + r() * 0.4); g.save(); g.beginPath(); g.rect(x, j * s, w, s); g.clip(); g.translate(x, j * s - r() * 400); g.drawImage(map, 0, 0, n, n); g.fillStyle = `rgba(0,0,0,${r() * 0.28})`; g.fillRect(0, 0, n, n); g.restore(); g.fillStyle = 'rgba(10,6,3,.85)'; g.fillRect(x, j * s, 3, s); x += w; } g.fillStyle = 'rgba(10,6,3,.85)'; g.fillRect(0, j * s, n, 3); } });
  const d = c.getContext('2d')!.getImageData(0, 0, n, n).data; for (let i = 0; i < n * n; i++) h[i] = d[i * 4] / 255;
  return { map: c, normal: normalFrom(h, n, 1.2) };
}
export function label(w: number, h: number, bg: string | null, fn: (c: CanvasRenderingContext2D) => void) { return canvas(w, h, (c) => { if (bg) { c.fillStyle = bg; c.fillRect(0, 0, w, h); } fn(c); }); }

const SOLID: Record<number, string> = { 1: '#e8b31a', 2: '#1c3f9c', 3: '#c1201f', 4: '#4c2a77', 5: '#e0641c', 6: '#16633a', 7: '#6e1a1c', 8: '#121214' };
/** Jogo brasileiro: as quinze de cor cheia. As de 9 a 15 são tons claros, para não se confundirem com as de 1 a 7. */
const FULL: Record<number, string> = { 9: '#f3e08a', 10: '#5fa9e6', 11: '#ee8fa8', 12: '#a985d6', 13: '#f4b183', 14: '#8fcf7e', 15: '#a9876a' };
export const ballStyle = { smooth: false };
export const ballColor = (n: number, snooker: boolean) => (ballStyle.smooth && !snooker && FULL[n]) || baseColor(n, snooker);
const baseColor = (n: number, snooker: boolean) => snooker ? (n === 0 ? '#efe9dc' : n <= 6 ? '#a5141a' : ['#dcb224', '#0f6b3f', '#5e3218', '#1d4fae', '#dd7f98', '#131316'][n - 7]) : n === 0 ? '#efe9dc' : SOLID[n > 8 ? n - 8 : n];
/** Textura equirretangular: faixa e números presos à esfera. */
export function ballTex(n: number, snooker: boolean) {
  const W = 1024, H = 512, ivory = '#efe9dc', col = ballColor(n, snooker);
  return canvas(W, H, (c) => {
    c.fillStyle = n > 8 && !snooker && !ballStyle.smooth ? ivory : col; c.fillRect(0, 0, W, H);
    if (snooker) return;
    if (n === 0) { c.fillStyle = '#b5241f'; for (const [x, y] of [[0.25, 0.5], [0.75, 0.5], [0, 0.5], [0.5, 0.5]]) for (const q of [x, x + 1]) { c.beginPath(); c.arc(q * W, y * H, 11, 0, 7); c.fill(); } c.beginPath(); c.rect(0, 0, W, 10); c.rect(0, H - 10, W, 10); c.fill(); return; }
    if (n > 8 && !ballStyle.smooth) { c.fillStyle = col; c.fillRect(0, H * 0.235, W, H * 0.53); }
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 74px "Barlow Semi Condensed", sans-serif';
    for (const x of [W * 0.25, W * 0.75]) { c.fillStyle = ivory; c.beginPath(); c.arc(x, H / 2, 58, 0, 7); c.fill(); c.fillStyle = '#17161a'; c.fillText(String(n), x, H / 2 + 5); if (n === 6 || n === 9) c.fillRect(x - 17, H / 2 + 33, 34, 5); }
  });
}
