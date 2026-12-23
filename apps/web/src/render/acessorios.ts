/** Acessórios montados por código no espaço do corpo em repouso e presos ao esqueleto do personagem. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

type G = THREE.BufferGeometry;
const v2 = (p: [number, number][]) => p.map((q) => new THREE.Vector2(...q));
/** Medidas da cabeça na altura da aba. */
const RX = 0.0985, RZ = 0.122, CZ = -0.012, BRIM = 1.688;
const clean = (g: G) => { const q = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(q.attributes)) if (k !== 'position' && k !== 'normal') q.deleteAttribute(k); return q; };
const join = (...g: G[]) => mergeGeometries(g.map(clean), false)!;
/** Copa ou aba: perfil em raios da cabeça, girado e achatado na forma do crânio. */
const crown = (p: [number, number][], seg = 40) => new THREE.LatheGeometry(v2(p), seg).scale(RX, 1, RZ);
const place = (g: G, tilt = -0.09, dy = 0) => g.rotateX(tilt).translate(0, BRIM + dy, CZ);
const bend = (g: G, f: (p: THREE.Vector3) => void) => { const a = g.attributes.position, p = new THREE.Vector3(); for (let i = 0; i < a.count; i++) { f(p.fromBufferAttribute(a, i)); a.setXYZ(i, p.x, p.y, p.z); } g.computeVertexNormals(); return g; };
const visor = (back: boolean) => { const s = new THREE.Shape(); s.absellipse(0, 0, RX * 0.98, RZ * 0.98, 0.12, Math.PI - 0.12, false); s.absellipse(0, 0.012, RX * 1.02, RZ * 1.62, Math.PI - 0.16, 0.16, true); const g = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 20 }).rotateX(Math.PI / 2); bend(g, (p) => { p.y -= p.x * p.x * 2.2 + Math.max(0, p.z - 0.1) * 0.18; }); return back ? g.rotateY(Math.PI) : g; };

/** Peças do chapéu: a principal usa a cor escolhida; a segunda é a fita ou o detalhe. */
export function hatParts(n: number): { main: G; trim: G | null } | null {
  if (n === 1 || n === 4) {
    const cow = n === 4, c = crown(cow ? [[1.0, -0.004], [1.0, 0.03], [0.95, 0.085], [0.82, 0.118], [0.5, 0.122], [0, 0.112]] : [[1.0, -0.004], [1.0, 0.03], [0.96, 0.075], [0.84, 0.104], [0.5, 0.108], [0, 0.1]]); bend(c, (p) => { if (p.y > 0.07) p.y -= Math.exp(-((p.x / 0.024) ** 2)) * 0.02 * ((p.y - 0.07) / 0.04); });
    const w = cow ? 1.95 : 1.62, brim = crown([[1.0, 0.003], [1.2, 0.001], [w * 0.8, -0.001], [w, 0], [w, -0.004], [w * 0.8, -0.005], [1.0, -0.003]], 56); bend(brim, (p) => { const r = Math.hypot(p.x / RX, p.z / RZ) - 1; p.y += cow ? Math.max(0, r) ** 1.6 * 0.095 * (p.x / RX / (r + 1)) ** 2 : -0.016 * Math.max(0, r) * Math.max(0, p.z / RZ); });
    return { main: place(join(c, brim)), trim: place(crown([[1.012, 0.002], [1.016, 0.006], [1.012, 0.028], [1.004, 0.03]])) };
  }
  if (n === 2) { const c = new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.25).scale(RX * 1.14, 0.074, RZ * 1.13); bend(c, (p) => { p.y += -0.13 * p.z + 0.012; if (p.z > 0.05) p.y = Math.max(p.y, 0); }); return { main: place(join(c, visor(false).scale(0.98, 1, 0.92)), -0.02, 0.002), trim: null }; }
  if (n === 3) { const c = new THREE.SphereGeometry(1, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(RX * 1.02, 0.105, RZ * 1.02), hem = new THREE.TorusGeometry(1, 0.13, 10, 44).rotateX(Math.PI / 2).scale(RX * 1.0, 0.115, RZ * 1.0); return { main: place(join(c, hem), -0.12, -0.004), trim: null }; }
  if (n === 5) { const c = new THREE.SphereGeometry(1, 34, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.12).scale(RX * 1.0, 0.092, RZ * 1.0), k = new THREE.SphereGeometry(0.014, 10, 8).translate(0, -0.004, -RZ * 1.05), t = (s: number) => new THREE.ConeGeometry(0.018, 0.075, 6).scale(1, 1, 0.25).rotateZ(s * 0.35).translate(s * 0.016, -0.045, -RZ * 1.1); return { main: place(join(c, k, t(1), t(-1)), -0.12, -0.002), trim: place(crown([[1.012, -0.008], [1.02, 0], [1.012, 0.01]]), -0.12, -0.002) }; }
  if (n === 6) { const c = new THREE.SphereGeometry(1, 34, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.06).scale(RX * 1.01, 0.098, RZ * 1.01); return { main: place(join(c, visor(true)), -0.1), trim: place(new THREE.SphereGeometry(0.007, 10, 8).scale(1, 0.6, 1).translate(0, 0.098, 0), -0.1) }; }
  if (n === 7) { const c = new THREE.SphereGeometry(1, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(RX * 1.17, 0.122, RZ * 1.14), brim = crown([[1.12, 0.004], [1.24, 0.002], [1.26, -0.004], [1.12, -0.004]], 48); bend(brim, (p) => { const f = Math.max(0, p.z / RZ); p.z += f * 0.022; p.y -= f * 0.008; }); const rib = (x: number, w: number) => new THREE.TorusGeometry(1, 0.045, 6, 30, Math.PI).rotateY(Math.PI / 2).scale(w / 0.045, 0.126 / 1.0, RZ * 1.14).translate(x, 0, 0); return { main: place(join(c, brim, rib(0, 0.011), rib(0.034, 0.006).scale(1, 0.95, 0.96), rib(-0.034, 0.006).scale(1, 0.95, 0.96)), -0.05, 0.004), trim: place(new THREE.BoxGeometry(0.05, 0.022, 0.006).translate(0, 0.052, RZ * 1.075), -0.05, 0.004) }; }
  if (n === 8) { const c = crown([[1.02, -0.004], [1.02, 0.035], [0.97, 0.082], [0.80, 0.104], [0.45, 0.108], [0, 0.106]]), brim = crown([[1.0, 0.003], [1.4, 0.001], [2.1, -0.004], [2.1, -0.007], [1.4, -0.003], [1.0, -0.003]], 72); bend(c, (p) => { p.x *= 1 + 0.012 * Math.sin(p.y * 900); p.z *= 1 + 0.012 * Math.sin(p.y * 900); }); bend(brim, (p) => { const r = Math.hypot(p.x / RX, p.z / RZ), a = Math.atan2(p.z, p.x); p.y += 0.0012 * Math.sin(r * 90) - 0.018 * Math.max(0, r - 1) ** 1.5 + 0.006 * Math.sin(a * 3) * (r - 1); if (r > 1.9) { const k = 1 + 0.025 * Math.sin(a * 41) * Math.sin(a * 17); p.x *= k; p.z *= k; } }); return { main: place(join(c, brim)), trim: place(crown([[1.032, 0.002], [1.045, 0.006], [1.04, 0.026], [1.03, 0.03]])) }; }
  if (n === 9) { const c = crown([[1.0, -0.004], [0.99, 0.05], [0.98, 0.12], [1.03, 0.186], [1.0, 0.191], [0, 0.191]]), brim = crown([[1.0, 0.004], [1.35, 0.002], [1.52, 0.006], [1.52, 0.002], [1.35, -0.002], [1.0, -0.003]], 56); bend(brim, (p) => { p.y += 0.018 * (p.x / RX / 1.5) ** 2 * Math.max(0, Math.hypot(p.x / RX, p.z / RZ) - 1) * 2; }); return { main: place(join(c, brim), -0.07), trim: place(crown([[1.008, 0.003], [1.014, 0.006], [1.008, 0.036], [0.998, 0.039]]), -0.07) }; }
  if (n === 10) { const c = new THREE.SphereGeometry(1, 34, 14, 0, Math.PI * 2, 0, Math.PI / 2 + 0.06).scale(RX * 1.02, 0.112, RZ * 1.02); bend(c, (p) => { if (p.z > 0.02 && p.y > 0.02) p.z += 0.010 * Math.min(1, p.y / 0.06); }); const s = new THREE.Shape(); s.absellipse(0, 0, RX * 0.98, RZ * 0.98, 0.12, Math.PI - 0.12, false); s.absellipse(0, 0.012, RX * 1.05, RZ * 1.68, Math.PI - 0.16, 0.16, true); const f = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelSize: 0.0015, bevelThickness: 0.0015, bevelSegments: 2, curveSegments: 20 }).rotateX(Math.PI / 2); return { main: place(join(c, f), -0.05), trim: place(new THREE.SphereGeometry(0.007, 10, 8).scale(1, 0.6, 1).translate(0, 0.112, 0), -0.05) }; }
  if (n === 11) { const c = new THREE.CylinderGeometry(0.06, 1, 1, 36, 14, true).translate(0, 0.5, 0); bend(c, (p) => { const t = p.y, a = t * t, r = 1 - 0.18 * Math.sin(t * Math.PI); p.set(p.x * RX * 1.03 * r + 0.115 * a, 0.17 * (t - 0.42 * t ** 3), p.z * RZ * 1.03 * r - 0.055 * a); }); const hem = new THREE.TorusGeometry(1, 0.17, 12, 44).rotateX(Math.PI / 2).scale(RX * 1.01, 0.135, RZ * 1.01), pom = new THREE.IcosahedronGeometry(0.023, 3).translate(0.118, 0.094, -0.056); return { main: place(join(c, new THREE.SphereGeometry(1, 34, 14, 0, Math.PI * 2, 0, Math.PI / 2).scale(RX * 1.035, 0.104, RZ * 1.035)), -0.10, -0.004), trim: place(join(hem, pom), -0.10, -0.004) }; }
  return null;
}
/** Cabelo sob o chapéu é acomodado dentro da copa. */
export function tuckHair(p: Float32Array) {
  for (let i = 0; i < p.length; i += 3) { if (p[i + 1] < 1.66) continue; const x = p[i] / 0.095, y = Math.max(0, p[i + 1] - 1.672) / 0.088, z = (p[i + 2] - CZ) / 0.117, l = Math.hypot(x, y, z); if (l <= 1) continue; const k = 1 + (1 / l - 1) * Math.min(1, (p[i + 1] - 1.66) / 0.018); p[i] *= k; p[i + 2] = CZ + (p[i + 2] - CZ) * k; if (p[i + 1] > 1.672) p[i + 1] = 1.672 + (p[i + 1] - 1.672) * k; }
}

const near = (ref: THREE.BufferAttribute, x: number, y: number, z: number) => { let b = 0, d = 1e9; for (let i = 0; i < ref.count; i++) { const q = (ref.getX(i) - x) ** 2 + (ref.getY(i) - y) ** 2 + (ref.getZ(i) - z) ** 2; if (q < d) { d = q; b = i; } } return b; };
/** Prende a peça a um osso, ou copia os pesos do ponto mais próximo da roupa. */
export function skin(g: G, bone: number, like?: G): G {
  const q = clean(g), n = q.attributes.position.count, si = new Uint8Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { if (like) { const p = q.attributes.position, j = near(like.attributes.position as THREE.BufferAttribute, p.getX(i), p.getY(i), p.getZ(i)); for (let k = 0; k < 4; k++) { si[i * 4 + k] = like.attributes.skinIndex.getComponent(j, k); sw[i * 4 + k] = like.attributes.skinWeight.getComponent(j, k); } } else { si[i * 4] = bone; sw[i * 4] = 1; } }
  q.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); q.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); q.setIndex([...Array(n).keys()]); return q;
}
/** Corrente que acompanha a superfície da roupa, ou cachecol em volta do pescoço. */
export function neckPart(n: number, top: G): G {
  if (n === 3) { const a = new THREE.TorusGeometry(0.074, 0.03, 12, 36).rotateX(Math.PI / 2).scale(1, 0.95, 1.12).rotateX(0.24).translate(0, 1.487, -0.018), e = new THREE.CapsuleGeometry(0.03, 0.16, 4, 12).scale(1, 1, 0.45).rotateZ(-0.12).translate(0.035, 1.37, surface(top, 0.035, 1.37) + 0.008); return join(a, e); }
  const pts: THREE.Vector3[] = [], N = 40; for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2, f = Math.max(0, Math.cos(a)), x = Math.sin(a) * (0.075 - 0.012 * f), y = 1.5 - 0.145 * f ** 1.3 - 0.012 * (1 - f); pts.push(new THREE.Vector3(x, y, Math.cos(a) > 0.12 ? surface(top, x, y) + (n === 1 ? 0.008 : 0.006) : -0.02 + Math.cos(a) * 0.078)); }
  for (let k = 0; k < 2; k++) { const z = pts.map((p) => p.z); pts.forEach((p, i) => { p.z = Math.max(z[i], (z[(i + 1) % N] + z[i] + z[(i + N - 1) % N]) / 3); }); }
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 120, n === 1 ? 0.0032 : 0.002, 6, true); if (n === 1) return clean(tube); const p0 = pts[0]; return join(tube, new THREE.CylinderGeometry(0.012, 0.012, 0.003, 20).rotateX(Math.PI / 2 - 0.15).translate(p0.x, p0.y - 0.012, surface(top, 0, p0.y - 0.012) + 0.005));
}
function surface(g: G, x: number, y: number) { const p = g.attributes.position; let z = -1, w = 0, s = 0; for (let i = 0; i < p.count; i++) { if (p.getZ(i) < 0) continue; const d = Math.hypot(p.getX(i) - x, p.getY(i) - y); if (d < 0.018) { const k = (1 - d / 0.018) ** 2; s += p.getZ(i) * k; w += k; z = Math.max(z, p.getZ(i)); } } return w ? (s / w) * 0.15 + z * 0.85 : 0.05; }
export function earPart(n: number, head: G): G {
  const p = head.attributes.position, one = (s: number) => { let b = 0, m = -1; for (let i = 0; i < p.count; i++) if (p.getY(i) > 1.592 && p.getY(i) < 1.608 && p.getZ(i) < 0.03 && p.getZ(i) > -0.05 && p.getX(i) * s > m) { m = p.getX(i) * s; b = i; } const x = p.getX(b), y = p.getY(b), z = p.getZ(b); return n === 1 ? new THREE.SphereGeometry(0.0042, 12, 10).translate(x + s * 0.001, y, z) : new THREE.TorusGeometry(0.0105, 0.0016, 8, 24).rotateY(Math.PI / 2 - s * 0.25).translate(x + s * 0.0015, y - 0.0095, z); };
  return join(one(1), one(-1));
}
/** Lentes encaixadas na armação, lidas da própria peça dos óculos. */
export function lensPart(kind: number, frame: G): G {
  const p = frame.attributes.position, z = (a: number, b: number) => { let s = 0, n = 0; for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)); if (x > a && x < b && p.getZ(i) > 0.06) { s += p.getZ(i); n++; } } return n ? s / n : 0.09; }, zi = z(0.008, 0.018), zo = z(0.046, 0.058), sl = (zo - zi) / 0.039;
  const one = (s: number) => { const g = kind === 1 ? new THREE.CircleGeometry(0.0215, 28) : new THREE.PlaneGeometry(0.044, 0.034, 6, 4); return bend(g, (q) => { q.x += s * 0.0315; q.y += 1.6345; q.z = zi + (Math.abs(q.x) - 0.013) * sl + 0.0006; }); };
  return join(one(1), one(-1));
}
