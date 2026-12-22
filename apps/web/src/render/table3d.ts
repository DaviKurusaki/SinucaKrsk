/** Malha da mesa construída a partir da mesma geometria usada nos contatos físicos. */
import * as THREE from 'three';
import { rng, tableGeo, type TableSpec } from '@krsk/physics';
import { Builder, GFX, boxUV, std, type V3 } from './build.ts';
import { canvas, cloth, label, tex, wood } from './tex.ts';

export interface TableStyle { cloth: string; woodDark: string; woodLight: string; metal: string; metalRough: number; legs: 'torneado' | 'laje' | 'torneio' | 'caixa'; /** Madeira da saia e dos pés, quando difere da tabela. */ base?: [string, string]; /** Preço da ficha colado na saia. */ tag?: string; /** Pano com fiapos e riscos de giz. */ worn?: boolean }
const D = 0.05; // profundidade da borracha até a madeira

export class Table3D {
  group = new THREE.Group(); top: number; marks: THREE.Mesh[] = []; tray: THREE.Vector3; trayDir = new THREE.Vector3(0, 0, 1);
  spec: TableSpec;
  constructor(spec: TableSpec, st: TableStyle) {
    this.spec = spec; this.top = spec.height;
    const geo = tableGeo(spec), L = spec.length / 2, W = spec.width / 2, RW = spec.railWidth, H = spec.height, rt = spec.railTop, b = new Builder();
    const ct = cloth(st.cloth), wd = wood(st.woodDark, st.woodLight, 3);
    const cm = { map: tex(ct.map, [5, 5]), normalMap: tex(ct.normal, [5, 5], false), normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.95 }, clothM = GFX.sheen ? new THREE.MeshPhysicalMaterial({ ...cm, sheen: 0.18, sheenRoughness: 0.5, sheenColor: new THREE.Color(st.cloth).lerp(new THREE.Color('#fff'), 0.35) }) : std(cm);
    const woodM = std({ map: tex(wd.map, [1, 3]), normalMap: tex(wd.normal, [1, 3], false), normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.32 });
    const bw = st.base && wood(...st.base, 6), baseM = bw ? std({ map: tex(bw.map, [1, 1]), roughness: 0.45 }) : woodM;
    const metal = std({ color: st.metal, roughness: st.metalRough, metalness: 0.9 }), dark = std({ color: '#0d0b0a', roughness: 0.9, side: THREE.DoubleSide }), leather = std({ color: '#241812', roughness: 0.6, side: THREE.DoubleSide }), pearl = std({ color: '#efe8d6', roughness: 0.25 });

    // Pano com os furos reais
    const bed = new THREE.Shape(); const X = L + D + 0.01, Z = W + D + 0.01;
    // contorno que desvia dos furos
    const pts: THREE.Vector2[] = [], arc = (h: { x: number; z: number; r: number }, a0: number, a1: number) => { for (let i = 0; i <= 18; i++) { const a = a0 + ((a1 - a0) * i) / 18; pts.push(new THREE.Vector2(h.x + Math.cos(a) * h.r, h.z + Math.sin(a) * h.r)); } };
    const h = geo.holes, ang = (q: { x: number; z: number; r: number }, xEdge: number | null, zEdge: number | null) => { if (xEdge !== null) { const c = (xEdge - q.x) / q.r; return c; } return (zEdge! - q.z) / q.r; };
    // canto 0 (-,-) -> meio 1 -> canto 2 -> canto 3 -> meio 4 -> canto 5
    const cut = (q: (typeof h)[0], sx: number, sz: number) => { const cx = Math.max(-1, Math.min(1, ang(q, sx * X, null))), cz = Math.max(-1, Math.min(1, ang(q, null, sz * Z))); return { ax: { x: sx * X, z: q.z - sz * Math.sqrt(1 - cx * cx) * q.r }, az: { x: q.x - sx * Math.sqrt(1 - cz * cz) * q.r, z: sz * Z } }; };
    const corner = (i: number, sx: number, sz: number, fromX: boolean) => { const q = h[i], c = cut(q, sx, sz), s = fromX ? c.ax : c.az, e = fromX ? c.az : c.ax; let a0 = Math.atan2(s.z - q.z, s.x - q.x), a1 = Math.atan2(e.z - q.z, e.x - q.x); const mid = Math.atan2(-sz, -sx); const near = (a: number) => { while (a - mid > Math.PI) a -= 2 * Math.PI; while (a - mid < -Math.PI) a += 2 * Math.PI; return a; }; a0 = near(a0); a1 = near(a1); arc(q, a0, a1); };
    const side = (i: number, sz: number, dir: number) => { const q = h[i], c = Math.asin(Math.min(1, Math.abs(q.z - sz * Z) / q.r)); const base = -sz * Math.PI / 2, w = Math.PI / 2 - c; arc(q, base - dir * sz * w * 1, base + dir * sz * w * 1); };
    corner(0, -1, -1, true); side(1, -1, 1); corner(2, 1, -1, false); corner(3, 1, 1, true); side(4, 1, -1); corner(5, -1, 1, false);
    bed.setFromPoints(pts);
    const bg = new THREE.ExtrudeGeometry(bed, { depth: 0.03, bevelEnabled: false, curveSegments: 8 }); bg.rotateX(Math.PI / 2); // (x,y)->(x,z), espessura para baixo
    b.add(clothM, boxUV(bg), [0, H, 0]);

    // Borrachas: perfil com nariz a 62,5% da altura da bola
    const noseY = spec.ballRadius * 1.25;
    for (const cu of geo.cushions) {
      const n = cu.nose, a = n[Math.floor(n.length / 2) - 1], c = n[Math.floor(n.length / 2)], len = Math.hypot(c[0] - a[0], c[1] - a[1]), dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len, nx = -dz, nz = dx; // normal para dentro
      const base = -(a[0] * nx + a[1] * nz), depth = (p: [number, number]) => -(p[0] * nx + p[1] * nz) - base;
      const poly: [number, number][] = [];
      n.forEach((p, i) => { const d = depth(p); if (d <= D) { const pr = n[i - 1]; if (pr && depth(pr) > D) poly.push(clip(pr, p)); poly.push(p); } else { const pr = n[i - 1]; if (pr && depth(pr) <= D) poly.push(clip(p, pr)); } });
      function clip(o: [number, number], i: [number, number]): [number, number] { const t = (depth(o) - D) / (depth(o) - depth(i)); return [o[0] + (i[0] - o[0]) * t, o[1] + (i[1] - o[1]) * t]; }
      const pos: number[] = [], tri = (...v: [number, number, number][]) => { for (const q of v) pos.push(...q); };
      const rows = (p: [number, number]): [number, number, number][] => { const d = Math.max(0, depth(p)), bx = p[0] - nx * (D - d), bz = p[1] - nz * (D - d), k = (f: number, y: number): [number, number, number] => [p[0] + (bx - p[0]) * f, y, p[1] + (bz - p[1]) * f]; return [k(0.28, 0), k(0.02, noseY - 0.006), k(0, noseY), k(0.05, noseY + 0.0035), k(1, rt - 0.002)]; };
      for (let i = 0; i + 1 < poly.length; i++) { const p = rows(poly[i]), q = rows(poly[i + 1]); for (let j = 0; j + 1 < p.length; j++) tri(p[j], q[j], q[j + 1], p[j], q[j + 1], p[j + 1]); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals();
      const nm = g.attributes.normal; if (nm.getX(2) * nx + nm.getZ(2) * nz + nm.getY(2) < 0) { for (let i = 0; i < pos.length; i += 9) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; } g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); }
      b.add(clothM, boxUV(g), [0, H, 0]);
    }

    // Madeira das tabelas, cortada em arco ao redor das caçapas, e cantoneiras
    const ext = (s: THREE.Shape, mat: THREE.Material, y: number, dep: number, bev: number) => { const g = new THREE.ExtrudeGeometry(s, { depth: dep - bev, bevelEnabled: true, bevelSize: bev, bevelThickness: bev, bevelSegments: 3, bevelOffset: -bev, curveSegments: 14 }); g.rotateX(Math.PI / 2); b.add(mat, boxUV(g), [0, y, 0]); };
    const rc = (q: { r: number }) => q.r + 0.012, K = 0.9, S = Math.sqrt(1 - K * K);
    const railPiece = (long: boolean, sg: number, from: (typeof h)[0], to: (typeof h)[0]) => {
      const inner = (long ? W : L) + D, outer = (long ? W : L) + RW, steps = 14, at = (q: (typeof h)[0], dir: number, d: number) => { const cs = long ? q.x : q.z, cd = Math.abs(long ? q.z : q.x), r = rc(q), lim = cs + dir * r * K, dd = d - cd; return Math.abs(dd) < r ? (dir > 0 ? Math.max : Math.min)(lim, cs + dir * Math.sqrt(r * r - dd * dd)) : lim; };
      const A: THREE.Vector2[] = [], B: THREE.Vector2[] = [];
      for (let i = 0; i <= steps; i++) { const d = inner + ((outer - inner) * i) / steps, s0 = at(from, 1, d) + 0.0004, s1 = at(to, -1, d) - 0.0004; A.push(long ? new THREE.Vector2(s0, sg * d) : new THREE.Vector2(sg * d, s0)); B.push(long ? new THREE.Vector2(s1, sg * d) : new THREE.Vector2(sg * d, s1)); }
      ext(new THREE.Shape([...A, ...B.reverse()]), woodM, H + rt, 0.075, 0.005);
    };
    railPiece(true, -1, h[0], h[1]); railPiece(true, -1, h[1], h[2]); railPiece(true, 1, h[5], h[4]); railPiece(true, 1, h[4], h[3]); railPiece(false, -1, h[0], h[5]); railPiece(false, 1, h[2], h[3]);
    for (const q of h) {
      const r = rc(q), s: THREE.Vector2[] = [];
      if (q.side) { const sz = q.oz, o = sz * (W + RW + 0.004); s.push(new THREE.Vector2(r * K, o), new THREE.Vector2(-r * K, o)); for (let i = 0; i <= 20; i++) { const a = Math.PI - Math.asin(S) - ((Math.PI - 2 * Math.asin(S)) * i) / 20; s.push(new THREE.Vector2(Math.cos(a) * r, q.z + sz * Math.sin(a) * r)); } }
      else { const sx = Math.sign(q.ox), sz = Math.sign(q.oz), ox = L + RW + 0.004, oz = W + RW + 0.004, R = 0.07; s.push(new THREE.Vector2(q.x - sx * r * K, sz * oz)); for (let i = 0; i <= 10; i++) { const a = Math.PI / 2 - (Math.PI / 2) * (i / 10); s.push(new THREE.Vector2(sx * (ox - R + Math.cos(a) * R), sz * (oz - R + Math.sin(a) * R))); } s.push(new THREE.Vector2(sx * ox, q.z - sz * r * K)); const a0 = -Math.asin(K), a1 = Math.PI / 2 + Math.asin(K); for (let i = 0; i <= 26; i++) { const a = a0 + ((a1 - a0) * i) / 26; s.push(new THREE.Vector2(q.x + sx * Math.cos(a) * r, q.z + sz * Math.sin(a) * r)); } }
      ext(new THREE.Shape(s), metal, H + rt + 0.0015, 0.077, 0.004);
      // forro, garganta e fundo escuro
      const t = new THREE.CylinderGeometry(r - 0.0015, r * 0.86, 0.17 + rt - 0.003, 32, 1, true); b.add(leather, t, [q.x, H - 0.0865 + rt / 2, q.z]);
      b.cyl(dark, r * 0.86, r * 0.86, 0.004, [q.x, H - 0.17, q.z], [0, 0, 0], 20);
      const ring = new THREE.TorusGeometry(r - 0.001, 0.0045, 8, 40); b.add(leather, ring, [q.x, H + rt - 0.004, q.z], [Math.PI / 2, 0, 0]);
      // marcador para a caçapa anunciada
      const mk = new THREE.Mesh(new THREE.RingGeometry(r + 0.002, r + 0.02, 48), new THREE.MeshBasicMaterial({ color: '#ffbf4d', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })); mk.rotation.x = -Math.PI / 2; mk.position.set(q.x, H + rt + 0.009, q.z); mk.visible = false; this.marks.push(mk); this.group.add(mk);
    }
    // diamantes e parafusos
    const dia = (x: number, z: number) => b.add(pearl, new THREE.CylinderGeometry(0.0055, 0.0055, 0.002, 4), [x, H + rt + 0.0004, z], [0, Math.PI / 4, 0], [1, 1, 1.6]);
    const mid = D + (RW - D) * 0.5;
    for (const sz of [-1, 1]) for (let i = 1; i < 8; i++) if (i !== 4) dia(-L + (i * spec.length) / 8, sz * (W + mid));
    for (const sx of [-1, 1]) for (let i = 1; i < 4; i++) dia(sx * (L + mid), -W + (i * spec.width) / 4);
    for (const sz of [-1, 1]) for (let i = 0; i < 6; i++) b.cyl(metal, 0.009, 0.009, 0.004, [-L + 0.25 + (i * (spec.length - 0.5)) / 5, H - 0.015, sz * (W + RW + 0.001)], [Math.PI / 2, 0, 0], 12);
    // saia, base e pés
    const ox = L + RW, oz = W + RW;
    for (const sz of [-1, 1]) b.box(baseM, [ox * 2 - 0.02, 0.17, 0.04], [0, H - 0.115, sz * (oz - 0.02)], [0, 0, 0], 0.006);
    for (const sx of [-1, 1]) b.box(baseM, [0.04, 0.17, oz * 2 - 0.02], [sx * (ox - 0.02), H - 0.115, 0], [0, 0, 0], 0.006);
    b.box(dark, [ox * 2 - 0.08, 0.02, oz * 2 - 0.08], [0, H - 0.2, 0]);
    const cx = st.legs === 'caixa', lx = cx ? ox - 0.15 : L * 0.74, lz = cx ? oz - 0.15 : W * 0.62, lh = H - 0.2;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      if (cx) { // pé-caixão das mesas de bar, com almofada, losango e parafusos à mostra
        b.box(baseM, [0.25, lh - 0.05 + 0.1, 0.25], [sx * lx, (lh + 0.1 + 0.05) / 2, sz * lz], [0, 0, 0], 0.006); b.cyl(dark, 0.045, 0.06, 0.05, [sx * lx, 0.025, sz * lz], [0, 0, 0], 16);
        for (const [dx, dz] of [[sx, 0], [0, sz]]) { const at = (u: number, y: number, o: number): V3 => [sx * lx + dx * (0.125 + o) + (dx ? 0 : u), y, sz * lz + dz * (0.125 + o) + (dz ? 0 : u)], ry = dx ? Math.PI / 2 : 0; for (const u of [-0.115, 0.115]) b.box(baseM, [0.022, lh - 0.06, 0.02], at(u, lh / 2 + 0.02, 0.008), [0, ry, 0], 0.004); b.add(baseM, new THREE.CylinderGeometry(0.062, 0.075, 0.018, 4), at(0, lh * 0.42, 0.006), dx ? [0, 0, -dx * Math.PI / 2] : [dz * Math.PI / 2, 0, 0], dx ? [1, 1, 0.55] : [0.55, 1, 1]); for (const y of [lh * 0.7, lh * 0.88]) b.add(metal, new THREE.SphereGeometry(0.009, 10, 6), at(0, y, 0.002)); }
      } else if (st.legs === 'laje') { b.box(baseM, [0.16, lh, 0.16], [sx * lx, lh / 2, sz * lz], [0, 0, 0], 0.008); b.box(metal, [0.175, 0.03, 0.175], [sx * lx, 0.016, sz * lz], [0, 0, 0], 0.005); }
      else { const f = st.legs === 'torneio' ? 1.15 : 1; b.lathe(baseM, [[0, 0], [0.075, 0], [0.082, 0.02], [0.07, 0.05], [0.05, 0.075], [0.062, 0.11], [0.085, 0.2], [0.09, 0.3], [0.07, 0.38], [0.055, 0.43], [0.075, 0.45], [0.08, 0.47], [0.08, lh], [0, lh]].map(([r, y]) => [r * f, y]) as [number, number][], [sx * lx, 0, sz * lz], 28); }
    }
    if (!cx) b.box(baseM, [lx * 2, 0.09, 0.07], [0, lh * 0.35, 0], [0, 0, 0], 0.01); if (!cx) for (const sx of [-1, 1]) b.box(baseM, [0.07, 0.09, lz * 2], [sx * lx, lh * 0.35, 0], [0, 0, 0], 0.01);
    if (st.tag) { const t = std({ map: tex(label(256, 128, '#e9e7df', (c) => { c.fillStyle = '#17181c'; c.textAlign = 'center'; c.font = '600 22px "Barlow Semi Condensed", sans-serif'; c.fillText('VALOR DA FICHA', 128, 34); c.font = '64px Bevan, serif'; c.fillText(st.tag!, 128, 98, 236); }), null), roughness: 0.7 }), pg = new THREE.PlaneGeometry(0.2, 0.1); b.add(t, pg, [-0.55, H - 0.115, -oz - 0.0015], [0, Math.PI, 0]); b.add(t, pg, [ox + 0.0015, H - 0.115, 0.1], [0, Math.PI / 2, 0]); }
    if (st.worn) { const q = rng(77), t = tex(canvas(1024, 512, (c) => { for (let k = 0; k < 420; k++) { c.fillStyle = `rgba(255,250,240,${0.12 + q() * 0.4})`; c.beginPath(); c.arc(60 + q() * 904, 40 + q() * 432, 0.6 + q() * 1.1, 0, 7); c.fill(); } for (let k = 0; k < 26; k++) { c.strokeStyle = `rgba(255,250,240,${0.05 + q() * 0.12})`; c.lineWidth = 1 + q() * 2; const x = 80 + q() * 860, y = 60 + q() * 390, a = q() * 6.3; c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * 22, y + Math.sin(a) * 22, x + Math.cos(a + 0.5) * 46, y + Math.sin(a + 0.5) * 46); c.stroke(); } }), null); b.add(std({ map: t, transparent: true, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, depthWrite: false }), new THREE.PlaneGeometry(spec.length - 0.1, spec.width - 0.1), [0, H + 0.0004, 0], [-Math.PI / 2, 0, 0]); }
    // calha de retorno visível no lado do espectador
    const tz = oz + 0.075, tw = 16 * spec.ballRadius * 2 + 0.05; this.tray = new THREE.Vector3(-tw / 2 + 0.03 + spec.ballRadius, H - 0.17 + spec.ballRadius + 0.012, tz);
    b.box(woodM, [tw, 0.012, 0.09], [0, H - 0.17, tz], [0, 0, 0], 0.003); b.box(woodM, [tw, 0.05, 0.012], [0, H - 0.15, tz + 0.045], [0, 0, 0], 0.004); for (const s of [-1, 1]) b.box(woodM, [0.014, 0.05, 0.095], [s * tw / 2, H - 0.15, tz], [0, 0, 0], 0.004);
    // linha de cabeceira e marca
    const mark = std({ color: '#e9e4d2', roughness: 1, transparent: true, opacity: 0.42, polygonOffset: true, polygonOffsetFactor: -2 });
    b.add(mark, new THREE.CircleGeometry(0.007, 18), [spec.footX, H + 0.0006, 0], [-Math.PI / 2, 0, 0]);
    if (spec.id === 'snooker12') { b.add(mark, new THREE.PlaneGeometry(0.003, spec.width - 0.03), [spec.headX, H + 0.0006, 0], [-Math.PI / 2, 0, 0]); b.add(mark, new THREE.RingGeometry(0.2905, 0.2935, 48, 1, Math.PI / 2, Math.PI), [spec.headX, H + 0.0006, 0], [-Math.PI / 2, 0, 0]); for (const x of [0, spec.length / 4]) b.add(mark, new THREE.CircleGeometry(0.005, 14), [x, H + 0.0006, 0], [-Math.PI / 2, 0, 0]); }
    this.group.add(b.build());
  }
  showPocket(i: number | null) { this.marks.forEach((m, k) => { m.visible = k === i; }); }
}
