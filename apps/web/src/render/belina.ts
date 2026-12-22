/** Perua nacional dos anos 70, branca encardida, com pneus de lama. Montada por código, com a frente virada para +z. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';
import { Builder, matte as std, type V3 } from './build.ts';
import { canvas, tex } from './tex.ts';

const L = 4.36, LIFT = 0.17;
/** Pintura suja: terra grossa embaixo, respingo atrás das rodas e poeira leve em cima. `u` corre pelo comprimento e `v` pela altura. */
const dirt = () => canvas(1024, 512, (c) => {
  const r = rng(64), soil = (a: number) => `rgba(${120 + r() * 26},${82 + r() * 18},${48 + r() * 14},${a})`; c.fillStyle = '#e9e4d3'; c.fillRect(0, 0, 1024, 512);
  const g = c.createLinearGradient(0, 512, 0, 120); g.addColorStop(0, 'rgba(118,80,46,.95)'); g.addColorStop(0.3, 'rgba(128,90,54,.72)'); g.addColorStop(0.62, 'rgba(146,112,74,.28)'); g.addColorStop(1, 'rgba(160,130,92,.10)'); c.fillStyle = g; c.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 260; i++) { const x = r() * 1024, y = 512 - Math.pow(r(), 1.7) * 330, R = 8 + r() * 44, q = c.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, soil(0.14 + r() * 0.24)); q.addColorStop(1, 'rgba(120,84,50,0)'); c.fillStyle = q; c.fillRect(x - R, y - R, R * 2, R * 2); }
  for (const w of [0.19, 0.79]) for (let i = 0; i < 420; i++) { const a = -r() * 2.4 - 0.2, d = 60 + Math.pow(r(), 1.6) * 210, x = w * 1024 + Math.cos(a) * d * 1.1, y = 440 + Math.sin(a) * d; c.fillStyle = soil(0.5 + r() * 0.45); c.beginPath(); c.ellipse(x, y, 1 + r() * 4.2, 1 + r() * 2.8, a, 0, 7); c.fill(); }
  for (let i = 0; i < 60; i++) { const x = r() * 1024, y = 90 + r() * 180; c.strokeStyle = soil(0.05 + r() * 0.13); c.lineWidth = 1 + r() * 3; c.beginPath(); c.moveTo(x, y); c.lineTo(x + (r() - 0.5) * 8, y + 40 + r() * 130); c.stroke(); }
});
export function belina(): THREE.Group {
  const b = new Builder(), paint = std({ map: tex(dirt(), null), roughness: 0.6 }), glass = std({ color: '#2b3431', roughness: 0.12, metalness: 0.1, envMapIntensity: 1.4, side: THREE.DoubleSide }), black = std({ color: '#17181a', roughness: 0.8 }), rubber = std({ color: '#262320', roughness: 1 }), mud = std({ color: '#6f4c2c', roughness: 1 }), chrome = std({ color: '#a59c8c', metalness: 0.75, roughness: 0.42 }), rim = std({ color: '#8d8371', roughness: 0.75 }), lamp = std({ color: '#e9e6d6', roughness: 0.15, emissive: '#fff4d6', emissiveIntensity: 0.12 }), amber = std({ color: '#d07a1e', roughness: 0.3 }), red = std({ color: '#8f1d18', roughness: 0.3 }), seam = std({ color: '#4c3b2a', roughness: 1 });
  // o perfil é desenhado de lado (comprimento em x, altura em y) e depois gira para o comprimento cair em z
  const uv = (g: THREE.BufferGeometry) => { const p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / L + 0.5, (p.getY(i) - 0.2) / 1.45); return g; };
  const slab = (pts: [number, number][], half: number, bev: number, arches = false) => {
    const s = new THREE.Shape(); if (arches) { s.moveTo(-2.1, 0.32); for (const x of [-1.27, 1.33]) { s.lineTo(x - 0.4, 0.3); s.absarc(x, 0.34, 0.4, Math.PI, 0, true); s.lineTo(x + 0.4, 0.3); } for (const [x, y] of pts) s.lineTo(x, y); s.closePath(); } else s.setFromPoints(pts.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.ExtrudeGeometry(s, { depth: half * 2 - bev * 2, bevelEnabled: true, bevelSize: bev * 0.7, bevelThickness: bev, bevelSegments: 3, curveSegments: 14 }); g.translate(0, 0, -half + bev); return uv(g);
  };
  const T = (p: V3, r: V3 = [0, 0, 0]): [V3, V3] => [[p[2], p[1] + LIFT, p[0]], [r[2], r[1], -r[0]]];
  const turn: V3 = [0, -Math.PI / 2, 0], body = slab([[2.13, 0.34], [2.17, 0.5], [2.12, 0.78], [2.02, 0.84], [0.86, 0.93], [-2.02, 0.95], [-2.13, 0.86], [-2.14, 0.4]], 0.79, 0.05, true); b.add(paint, body, [0, LIFT, 0], turn);
  // cabine: teto que cai reto na traseira, típico das peruas
  const cab = slab([[0.92, 0.9], [0.30, 1.36], [0.16, 1.405], [-1.78, 1.40], [-1.9, 1.35], [-2.07, 0.9]], 0.70, 0.045); { const p = cab.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1.07 - 0.17 * Math.max(0, (p.getY(i) - 0.9) / 0.5))); cab.computeVertexNormals(); } b.add(paint, cab, [0, LIFT, 0], turn);
  const quad = (a: V3, c: V3, d: V3, e: V3) => { const g = new THREE.BufferGeometry(), f = (q: V3) => [q[2], q[1] + LIFT, q[0]]; g.setAttribute('position', new THREE.Float32BufferAttribute([...f(a), ...f(c), ...f(d), ...f(a), ...f(d), ...f(e)], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(12).fill(0), 2)); g.computeVertexNormals(); return g; };
  const side = (y: number) => 0.7035 * (1.07 - 0.17 * ((y - 0.9) / 0.5)) + 0.012;
  for (const s of [-1, 1]) { const win = (x0: number, x1: number, t0: number, t1: number) => { const y0 = 0.965, y1 = 1.32, A: V3 = [x0, y0, s * side(y0)], B: V3 = [x1, y0, s * side(y0)], C: V3 = [t1, y1, s * side(y1)], D: V3 = [t0, y1, s * side(y1)]; b.add(glass, s > 0 ? quad(A, B, C, D) : quad(B, A, D, C)); }; win(-0.36, 0.72, -0.36, 0.27); win(-1.12, -0.44, -1.12, -0.44); win(-1.9, -1.2, -1.78, -1.2);
    b.box(black, [0.012, 0.03, 4.0], ...T([-0.02, 0.62, s * 0.797])); b.box(seam, [0.004, 0.55, 0.012], ...T([-0.42, 0.66, s * 0.7925])); b.box(seam, [0.004, 0.55, 0.012], ...T([0.74, 0.62, s * 0.7925])); b.box(chrome, [0.02, 0.025, 0.13], ...T([-0.26, 0.8, s * 0.8])); b.box(chrome, [0.06, 0.09, 0.02], ...T([0.62, 0.99, s * 0.85])); b.cyl(chrome, 0.006, 0.006, 0.09, ...T([0.62, 0.96, s * 0.81], [0, 0, 0.9]), 6); }
  b.add(glass, quad([0.905, 0.975, 0.66], [0.905, 0.975, -0.66], [0.395, 1.35, -0.6], [0.395, 1.35, 0.6])); b.add(glass, quad([-2.082, 0.98, -0.62], [-2.082, 0.98, 0.62], [-1.955, 1.32, 0.57], [-1.955, 1.32, -0.57]));
  for (const s of [-1, 1]) b.cyl(black, 0.006, 0.006, 0.5, [s * 0.22, 1.06 + LIFT, 0.79], [0.72, 0, 1.25], 5);
  // frente: grade preta, faróis redondos, para-choque cromado; atrás, lanternas e placa
  b.box(black, [1.16, 0.2, 0.03], ...T([2.165, 0.66, 0])); for (let i = 0; i < 6; i++) b.box(chrome, [1.14, 0.006, 0.012], ...T([2.185, 0.585 + i * 0.03, 0])); for (const s of [-1, 1]) { b.cyl(chrome, 0.108, 0.108, 0.05, [s * 0.68, 0.67 + LIFT, 2.155], [Math.PI / 2, 0, 0], 26); b.add(lamp, new THREE.SphereGeometry(0.094, 22, 12), [s * 0.68, 0.67 + LIFT, 2.165], [0, 0, 0], [1, 1, 0.38]); b.box(amber, [0.13, 0.05, 0.03], [s * 0.64, 0.5 + LIFT, 2.17], [0, 0, 0], 0.008); b.box(red, [0.12, 0.26, 0.03], [s * 0.7, 0.72 + LIFT, -2.145], [0, 0, 0], 0.01); }
  for (const [z, y] of [[2.24, 0.41], [-2.22, 0.41]]) { b.box(chrome, [1.62, 0.1, 0.07], [0, y + LIFT, z], [0, 0, 0], 0.03); for (const s of [-1, 1]) b.box(black, [0.06, 0.16, 0.06], [s * 0.42, y + LIFT, z + Math.sign(z) * 0.03], [0, 0, 0], 0.015); }
  for (const s of [-1, 1]) b.box(black, [0.4, 0.13, 0.012], [0, 0.42 + LIFT, s * 2.29], [0, 0, 0], 0.004); b.box(black, [1.3, 0.2, 3.9], [0, 0.36 + LIFT, 0]); b.box(seam, [1.4, 0.006, 0.01], [0, 0.735 + LIFT, -2.146]);
  // pneus de lama: gomos altos em volta
  for (const z of [-1.27, 1.33]) for (const s of [-1, 1]) { const x = s * 0.72, y = 0.355; b.lathe(rubber, [[0.2, -0.1], [0.32, -0.11], [0.345, -0.085], [0.345, 0.085], [0.32, 0.11], [0.2, 0.1]], [x, y, z], 30, [0, 0, Math.PI / 2]); for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; for (const q of [-1, 1]) b.box(i % 3 ? rubber : mud, [0.1, 0.026, 0.05], [x + q * 0.056, y + Math.cos(a + q * 0.08) * 0.349, z + Math.sin(a + q * 0.08) * 0.349], [a + q * 0.08, 0, 0]); } b.cyl(rim, 0.2, 0.2, 0.17, [x, y, z], [0, 0, Math.PI / 2], 24); b.cyl(mud, 0.13, 0.15, 0.03, [x + s * 0.095, y, z], [0, 0, -s * Math.PI / 2], 18); b.cyl(chrome, 0.055, 0.06, 0.05, [x + s * 0.11, y, z], [0, 0, -s * Math.PI / 2], 16); for (let i = 0; i < 4; i++) { const a = i * 1.571 + 0.78; b.cyl(chrome, 0.011, 0.011, 0.03, [x + s * 0.115, y + Math.cos(a) * 0.085, z + Math.sin(a) * 0.085], [0, 0, Math.PI / 2], 6); } }
  return b.build({ cast: false, receive: false });
}
