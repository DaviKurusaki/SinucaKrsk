/** Peças comuns dos salões: casca com oclusão, placar, relógio, geladeira, tacos na parede, luminária. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';
import { Builder, GFX, boxUV, matte as std, type V3 } from './build.ts';
import { canvas, label, tex } from './tex.ts';
import { beerLabel, bottleGeo, type Lamp } from './props.ts';
import type { TableStyle } from './table3d.ts';
import type { Grill } from './churrasqueira.ts';

export interface Box { x0: number; z0: number; x1: number; z1: number }
export interface Seat { x: number; y: number; z: number; yaw: number }
export interface Room {
  id: number; name: string; group: THREE.Group; boxes: Box[]; seats: Seat[]; bounds: Box; floor(x: number, z: number): number;
  table: TableStyle; lamp: Lamp; lights: THREE.Light[]; key: THREE.SpotLight; board: THREE.CanvasTexture; drawBoard(lines: BoardData): void;
  clock: THREE.Vector3; setClock(min: number): void; mirror: { pos: THREE.Vector3; yaw: number; w: number; h: number }; music: THREE.Vector3; rack: THREE.Vector3; fridge: Fridge; rain?: THREE.Vector3;
  update(t: number, dt: number, streak: number): void; exposure: number; fog?: THREE.Fog;
  /** Porção de petiscos: onde está e onde se para. */ snack?: { pos: THREE.Vector3; stand: THREE.Vector3 }; grill?: Grill; /** Mesa de bar brasileira: bolas todas lisas. */ smooth?: boolean;
  /** Fachada vista da rua, só nos menus. */ facade?: { g: THREE.Group; from: THREE.Vector3; to: THREE.Vector3 };
}
export interface BoardData { title: string; a: string; b: string; sa: string; sb: string; foot: string; best?: string }
export const ROOM_NAMES = ['Última Ficha', 'Cobertura 019', 'Clube Meia-Noite', 'Parts Seals', 'Zumm'];
export type Common = Pick<Room, 'id' | 'name' | 'group' | 'boxes' | 'seats' | 'bounds' | 'music' | 'rack'>;
/** O que cada salão recebe para se montar. */
export interface Kit { g: THREE.Group; b: Builder; boxes: Box[]; seats: Seat[]; common: Common; solid(x: number, z: number, w: number, d: number): unknown; lampOf(half: [number, number], color: string, y: number, tubes: number): Lamp; lampLen: number; lampY: number; shadowSize: number }
export const X = 5.4, Z = 4.4;

export const glowTex = () => tex(canvas(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 63); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), null);
export const halo = (color: string, s: number, p: V3, o = 0.5) => { if (!GFX.detail) return new THREE.Group(); const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })); q.scale.setScalar(s); q.position.set(...p); return q; };

/** Oclusão ambiente pré-calculada: escurece piso e paredes perto de móveis e cantos (cor de vértice). */
export function bakedPlane(w: number, h: number, nx: number, nz: number, occ: (x: number, y: number) => number) {
  const g = new THREE.PlaneGeometry(w, h, nx, nz), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = occ(p.getX(i), p.getY(i)); c.fill(v, i * 3, i * 3 + 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
/** Parede com as quinas escurecidas; o desenho se repete a cada 3 m. */
export const wallGeo = (w: number, h: number, foot = 0.4) => uvScale(bakedPlane(w, h, 30, 14, (x, y) => (1 - foot * Math.exp(-(h / 2 + y) / 0.2)) * (1 - 0.45 * Math.exp(-(h / 2 - y) / 0.35)) * (1 - 0.35 * Math.exp(-(w / 2 - Math.abs(x)) / 0.3))), w, h, 0.33);
export const uvScale = (g: THREE.BufferGeometry, w: number, hh: number, s: number) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w * s, u.getY(i) * hh * s); return g; };
export const boxDist = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

export function shell(r: { group: THREE.Group; boxes: Box[] }, floorM: THREE.MeshStandardMaterial, wallM: THREE.MeshStandardMaterial, ceilM: THREE.MeshStandardMaterial, h: number, k: number, walls = [1, 1, 1, 1]) {
  const add = (g: THREE.BufferGeometry, m: THREE.Material, p: V3, rot: V3) => { const q = new THREE.Mesh(g, m); q.position.set(...p); q.rotation.set(...rot); q.receiveShadow = true; r.group.add(q); return q; };
  floorM.vertexColors = wallM.vertexColors = true;
  const all = [...r.boxes, { x0: -1.2, x1: 1.2, z0: -0.55, z1: 0.55 }];
  add(uvScale(bakedPlane(X * 2, Z * 2, 72, 60, (x, y) => { let v = 1; for (const b of all) v *= 1 - 0.5 * Math.exp(-boxDist(b, x, -y) / 0.16); return v * (1 - 0.35 * Math.exp(-Math.min(X - Math.abs(x), Z - Math.abs(y)) / 0.25)); }), X * 2, Z * 2, k), floorM, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  const wall = (w: number) => wallGeo(w, h);
  if (walls[0]) add(wall(X * 2), wallM, [0, h / 2, -Z], [0, 0, 0]);
  if (walls[1]) add(wall(X * 2), wallM, [0, h / 2, Z], [0, Math.PI, 0]);
  if (walls[2]) add(wall(Z * 2), wallM, [-X, h / 2, 0], [0, Math.PI / 2, 0]);
  if (walls[3]) add(wall(Z * 2), wallM, [X, h / 2, 0], [0, -Math.PI / 2, 0]);
  add(uvScale(new THREE.PlaneGeometry(X * 2, Z * 2, 24, 20), X * 2, Z * 2, 0.4), ceilM, [0, h, 0], [Math.PI / 2, 0, 0]);
}

export function keyLight(color: string, power: number, h: number, ang: number, size: number) {
  const s = new THREE.SpotLight(color, power, 9, ang, 0.75, 1.6); s.position.set(0, h, 0); s.target.position.set(0, 0, 0); s.castShadow = true; s.shadow.mapSize.set(size, size); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.006; s.shadow.radius = 5; s.shadow.camera.near = 0.35; s.shadow.camera.far = 5; return s;
}
export function board(w: number, h: number, style: 'giz' | 'led' | 'placa') {
  const c = canvas(1024, 640, () => {}), t = tex(c, null), g = c.getContext('2d')!;
  const draw = (d: BoardData) => {
    const giz = style === 'giz', W = 1024, H = 640;
    g.fillStyle = giz ? '#1d2623' : style === 'led' ? '#0a0b0d' : '#143325'; g.fillRect(0, 0, W, H);
    if (giz) { const r = rng(8); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(235,240,230,${r() * 0.035})`; g.beginPath(); g.ellipse(r() * W, r() * H, 40 + r() * 170, 10 + r() * 34, r() * 3, 0, 7); g.fill(); } }
    const ink = giz ? '#eee9dc' : style === 'led' ? '#ffb23e' : '#f1e9d2', sub = giz ? '#e2c46a' : style === 'led' ? '#ff7a2f' : '#e2b04a';
    g.textAlign = 'center'; g.textBaseline = 'middle'; const f = (s: number, d2 = false) => { g.font = d2 ? `${s}px Bevan, serif` : `600 ${s}px "Barlow Semi Condensed", sans-serif`; };
    const fit = (s: string, x: number, y: number, size: number, max: number, d2 = false) => { f(size, d2); while (g.measureText(s).width > max && size > 14) f((size -= 3), d2); g.fillText(s, x, y); };
    g.fillStyle = sub; fit(d.title, W / 2, 62, 58, 900, true); g.fillStyle = ink; g.fillRect(60, 112, W - 120, 4);
    fit(d.a, 280, 170, 54, 420); fit(d.b, 744, 170, 54, 420); fit(d.sa, 280, 322, 200, 400, true); fit(d.sb, 744, 322, 200, 400, true); g.fillRect(510, 140, 4, 290);
    g.fillStyle = sub; fit(d.foot, W / 2, 478, 44, 920); if (d.best) { g.fillStyle = ink; fit('A tacada da noite: ' + d.best, W / 2, 560, 42, 940); }
    t.needsUpdate = true;
  };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), std({ map: t, roughness: 0.9, emissive: '#fff', emissiveMap: t, emissiveIntensity: style === 'led' ? 0.9 : 0.22 }));
  return { t, m, draw };
}
export function wallClock(face: string, ink: string) {
  const g = new THREE.Group(), c = canvas(256, 256, (q) => { q.fillStyle = face; q.fillRect(0, 0, 256, 256); q.fillStyle = ink; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '30px Bevan, serif'; for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; q.fillText(String(i), 128 + Math.sin(a) * 96, 130 - Math.cos(a) * 96); } });
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), std({ map: tex(c, null), roughness: 0.6, emissive: '#fff', emissiveMap: tex(c, null), emissiveIntensity: 0.15 })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.016, 10, 48), std({ color: '#6b4a22', roughness: 0.35, metalness: 0.4 }));
  const hand = (l: number, w: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.004).translate(0, l * 0.42, 0), std({ color: ink })); m.position.z = 0.012; g.add(m); return m; }, hh = hand(0.09, 0.012), mh = hand(0.135, 0.008);
  g.add(f, rim); return { g, set: (min: number) => { mh.rotation.z = -((min % 60) / 60) * Math.PI * 2; hh.rotation.z = -((min % 720) / 720) * Math.PI * 2; } };
}
export function bottles(b: Builder, seed: number, y: number, x0: number, x1: number, z: number, axis: 'x' | 'z' = 'x') {
  const r = rng(seed), mats = [['#3b1f0a', 0.1], ['#0e3a1e', 0.1], ['#8f6a28', 0.12], ['#c9c4b4', 0.08], ['#5a1414', 0.12]].map(([c, q]) => std({ color: c as string, roughness: q as number, envMapIntensity: 1.6 })), lab = std({ color: '#d8c99b', roughness: 0.9 }), cap = std({ color: '#a6852f', metalness: 0.7, roughness: 0.4 });
  for (let x = x0; x < x1; x += 0.085 + r() * 0.05) { const h = 0.2 + r() * 0.11, w = 0.028 + r() * 0.012, m = mats[Math.floor(r() * 5)], p: V3 = axis === 'x' ? [x, y, z + (r() - 0.5) * 0.05] : [z + (r() - 0.5) * 0.05, y, x]; b.lathe(m, [[0, 0], [w, 0], [w, h * 0.55], [w * 0.45, h * 0.72], [0.011, h * 0.8], [0.011, h]], p, 12); b.cyl(cap, 0.012, 0.012, 0.016, [p[0], y + h, p[2]], [0, 0, 0], 8); b.cyl(lab, w + 0.0006, w + 0.0006, h * 0.25, [p[0], y + h * 0.3, p[2]], [0, 0, 0], 12); }
}
export function cueRack(b: Builder, m: THREE.Material, p: V3, yaw: number) {
  const at = (x: number, y: number, z: number): V3 => [p[0] + Math.cos(yaw) * x + Math.sin(yaw) * z, p[1] + y, p[2] - Math.sin(yaw) * x + Math.cos(yaw) * z], cue = std({ color: '#d2a566', roughness: 0.4 }), butt = std({ color: '#3a1a10', roughness: 0.3 }); b.box(m, [0.74, 1.25, 0.02], at(0, 0.95, 0.012), [0, yaw, 0], 0.005);
  b.box(m, [0.7, 0.07, 0.09], at(0, 0.35, 0.045), [0, yaw, 0], 0.008); b.box(m, [0.7, 0.06, 0.08], at(0, 1.45, 0.04), [0, yaw, 0], 0.008);
  for (let i = 0; i < 5; i++) { const x = -0.26 + i * 0.13; b.cyl(cue, 0.0065, 0.0102, 0.75, at(x, 1.46, 0.055), [0, 0, 0], 10); b.cyl(butt, 0.0105, 0.0145, 0.7, at(x, 0.735, 0.055), [0, 0, 0], 10); }
  // prateleirinha com o pote de talco
  const can = std({ color: '#f2efe6', roughness: 0.6 }), lid = std({ color: '#2f6fae', roughness: 0.5 }); b.box(m, [0.18, 0.02, 0.12], at(0.5, 1.06, 0.06), [0, yaw, 0], 0.004); b.cyl(can, 0.034, 0.034, 0.14, at(0.5, 1.14, 0.065), [0, 0, 0], 20); b.cyl(lid, 0.0345, 0.0345, 0.035, at(0.5, 1.15, 0.065), [0, 0, 0], 20); b.cyl(lid, 0.022, 0.03, 0.03, at(0.5, 1.225, 0.065), [0, 0, 0], 16);
}
/** Porção de boteco: travessa com coxinhas, pastéis e uma cumbuca de amendoim. */
export function snackPlate(b: Builder, x: number, y: number, z: number) {
  const tin = std({ color: '#b9bec1', metalness: 0.7, roughness: 0.35 }), gold = std({ color: '#c07a2c', roughness: 0.8 }), dough = std({ color: '#d9a95c', roughness: 0.75 }), nut = std({ color: '#a8642f', roughness: 0.9 }), clay = std({ color: '#7a3a22', roughness: 0.7 }), r = rng(21);
  b.lathe(tin, [[0, 0], [0.13, 0], [0.165, 0.016], [0.168, 0.018], [0.13, 0.006], [0, 0.006]], [x, y, z], 28); for (let i = 0; i < 6; i++) { const a = i * 1.05, q: V3 = [x + Math.cos(a) * 0.075, y + 0.03, z + Math.sin(a) * 0.075]; b.add(gold, new THREE.SphereGeometry(0.024, 12, 9), q); b.add(gold, new THREE.ConeGeometry(0.0225, 0.045, 12), [q[0], q[1] + 0.026, q[2]]); }
  for (let i = 0; i < 4; i++) b.box(dough, [0.075, 0.016, 0.05], [x + (r() - 0.5) * 0.05, y + 0.02 + i * 0.017, z + (r() - 0.5) * 0.04], [(r() - 0.5) * 0.2, r() * 3, 0], 0.007);
  b.lathe(clay, [[0, 0], [0.035, 0], [0.06, 0.035], [0.055, 0.036], [0.03, 0.008], [0, 0.008]], [x + 0.25, y, z], 22); for (let i = 0; i < 26; i++) { const a = r() * 6.3, R = r() * 0.042; b.add(nut, new THREE.SphereGeometry(0.0065, 6, 5), [x + 0.25 + Math.cos(a) * R, y + 0.028 + r() * 0.01, z + Math.sin(a) * R], [0, a, 0], [1.5, 1, 1]); }
}
export interface Fridge { pos: THREE.Vector3; yaw: number; /** Ponto onde o jogador para, puxador e lugar da garrafa. */ stand: THREE.Vector3; handle: THREE.Vector3; slot: THREE.Vector3; door: THREE.Group; pick: THREE.Object3D }
/** Geladeira de cerveja com porta de vidro que abre. A frente fica virada para `yaw`. */
export function fridge(x: number, z: number, yaw: number, shell: THREE.Material, title: string, ink: string, paper: string): { g: THREE.Group; f: Fridge } {
  const g = new THREE.Group(), b = new Builder(), W = 0.68, D = 0.6, H = 1.92, F = D / 2, t = 0.035, lo = 0.3, hi = 1.62, inner = std({ color: '#e6ecee', roughness: 0.5 }), glow = std({ color: '#d5ecf4', emissive: '#bfe2ff', emissiveIntensity: 0.55 }), rack = std({ color: '#b9c1c4', metalness: 0.7, roughness: 0.35 }), black = std({ color: '#15171a', roughness: 0.6 });
  g.position.set(x, 0, z); g.rotation.y = yaw;
  b.box(shell, [W, H, t], [0, H / 2, -F + t / 2]); for (const s of [-1, 1]) b.box(shell, [t, H, D - 0.05], [s * (W - t) / 2, H / 2, -0.025], [0, 0, 0], 0.006);
  b.box(shell, [W, lo, D - 0.05], [0, lo / 2, -0.025]); b.box(shell, [W, H - hi, D - 0.05], [0, (H + hi) / 2, -0.025], [0, 0, 0], 0.01); for (let i = 0; i < 5; i++) b.box(black, [W - 0.14, 0.012, 0.006], [0, 0.07 + i * 0.035, F - 0.049]);
  b.box(glow, [W - 2 * t, hi - lo, 0.006], [0, (lo + hi) / 2, -F + t + 0.004]); for (const s of [-1, 1]) b.box(inner, [0.004, hi - lo, D - 0.09], [s * (W / 2 - t - 0.002), (lo + hi) / 2, -0.02]); b.box(inner, [W - 2 * t, 0.004, D - 0.09], [0, lo + 0.003, -0.02]);
  b.add(std({ map: tex(label(512, 96, paper, (c) => { c.fillStyle = ink; c.font = '56px Bevan'; c.textAlign = 'center'; c.fillText(title, 256, 68, 480); }), null), emissive: '#fff', emissiveIntensity: 0.06 }), new THREE.PlaneGeometry(0.6, 0.12), [0, 1.77, F - 0.0485]);
  const glass = std({ color: '#3f1d07', roughness: 0.42 }), cap = std({ color: '#c9a640', metalness: 0.7, roughness: 0.4 }), paperM = std({ map: beerLabel(), roughness: 0.8 }), geo = bottleGeo(10), lab = new THREE.CylinderGeometry(0.0309, 0.0309, 0.062, 10, 1, true), sx = -0.13, sz = 0.1, sy = 1.13;
  const beer = (q: Builder, bx: number, by: number, bz: number) => { q.add(glass, geo, [bx, by, bz]); q.add(paperM, lab, [bx, by + 0.072, bz], [0, bx * 9, 0]); q.cyl(cap, 0.0145, 0.0145, 0.007, [bx, by + 0.229, bz], [0, 0, 0], 8); };
  for (const y of [0.31, 0.72, 1.13]) { if (y > 0.4) for (let i = 0; i < 9; i++) b.cyl(rack, 0.003, 0.003, W - 2 * t, [0, y - 0.004, -0.2 + i * 0.05], [0, 0, Math.PI / 2], 5); for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) { const bx = -0.23 + i * 0.1 - 0, bz = 0.1 - r * 0.12; if (y === sy && r === 0 && i === 1) continue; beer(b, bx, y, bz); } }
  g.add(b.build({ cast: false, receive: false }));
  const pb = new Builder(); beer(pb, sx, sy, sz); const pick = pb.build({ cast: false, receive: false }); g.add(pick);
  // porta: gira pela dobradiça da direita de quem olha
  const door = new THREE.Group(), d = new Builder(), w = W - 0.01, y0 = lo - 0.01, y1 = hi + 0.02, my = (y0 + y1) / 2; door.position.set(w / 2, 0, F - 0.045);
  for (const s of [0, 1]) d.box(black, [0.05, y1 - y0, 0.04], [-0.025 - s * (w - 0.05), my, 0.022], [0, 0, 0], 0.006); for (const y of [y0 + 0.025, y1 - 0.025]) d.box(black, [w, 0.05, 0.04], [-w / 2, y, 0.022], [0, 0, 0], 0.006);
  d.box(rack, [0.02, 0.42, 0.02], [-w + 0.025, 1.05, 0.075], [0, 0, 0], 0.008); for (const s of [-1, 1]) d.box(rack, [0.016, 0.016, 0.04], [-w + 0.025, 1.05 + s * 0.18, 0.055]); door.add(d.build({ cast: false, receive: false }));
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, y1 - y0 - 0.1), new THREE.MeshStandardMaterial({ color: '#bfe0ea', transparent: true, opacity: 0.14, roughness: 0.05, depthWrite: false, side: THREE.DoubleSide })); pane.position.set(-w / 2, my, 0.022); door.add(pane); g.add(door);
  g.updateMatrixWorld(true); const at = (a: number, c: number, e: number) => new THREE.Vector3(a, c, e).applyMatrix4(g.matrixWorld);
  return { g, f: { pos: at(0, 1.1, F), yaw, stand: at(-0.2, 0, F + 0.4), handle: at(-w / 2 + 0.025, 1.05, F + 0.05), slot: at(sx, sy, sz), door, pick } };
}
export const frame = (b: Builder, wm: THREE.Material, c: HTMLCanvasElement, w: number, h: number, p: V3, yaw: number) => { b.box(wm, [w + 0.06, h + 0.06, 0.025], p, [0, yaw, 0], 0.006); b.add(std({ map: tex(c, null), roughness: 0.7 }), new THREE.PlaneGeometry(w, h), [p[0] + Math.sin(yaw) * 0.0135, p[1], p[2] + Math.cos(yaw) * 0.0135], [0, yaw, 0]); };
export const poster = (a: string, bg: string, t1: string, t2: string) => label(256, 360, bg, (c) => { c.fillStyle = a; c.beginPath(); c.arc(128, 150, 82, 0, 7); c.fill(); c.fillStyle = bg; c.beginPath(); c.arc(128, 150, 36, 0, 7); c.fill(); c.fillStyle = '#efe6cf'; c.textAlign = 'center'; c.font = '34px Bevan, serif'; c.fillText(t1, 128, 285, 230); c.font = '600 22px "Barlow Semi Condensed"'; c.fillText(t2, 128, 322, 230); });

export function frameEdge(g: THREE.Group, m: THREE.Material, w: number, h: number, at: THREE.Mesh) { const b = new Builder(); for (const s of [-1, 1]) { b.box(m, [w + 0.1, 0.05, 0.05], [0, s * (h / 2 + 0.02), 0], [0, 0, 0], 0.01); b.box(m, [0.05, h + 0.09, 0.05], [s * (w / 2 + 0.02), 0, 0], [0, 0, 0], 0.01); } const q = b.build(); q.position.copy(at.position); q.quaternion.copy(at.quaternion); g.add(q); }
/** Cúpula metálica comprida com as lâmpadas à mostra por baixo. */
export function lampBody(b: Builder, len: number, y: number, shade: THREE.Material, metal: THREE.Material, H: number) {
  const s = new THREE.Shape(); s.moveTo(-0.17, 0); s.lineTo(-0.075, 0.14); s.lineTo(0.075, 0.14); s.lineTo(0.17, 0); s.lineTo(0.163, 0); s.lineTo(0.07, 0.132); s.lineTo(-0.07, 0.132); s.lineTo(-0.163, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len * 2, bevelEnabled: false }); g.translate(0, 0, -len); g.rotateY(Math.PI / 2); b.add(shade, boxUV(g), [0, y, 0]);
  const bulb = new THREE.MeshBasicMaterial({ color: '#ffe9c0' }); for (const z of [-0.055, 0.055]) b.cyl(bulb, 0.016, 0.016, len * 1.9, [0, y + 0.045, z], [0, 0, Math.PI / 2], 12);
  b.box(metal, [len * 2 + 0.02, 0.02, 0.16], [0, y + 0.147, 0], [0, 0, 0], 0.006); for (const q of [-1, 1]) { b.cyl(metal, 0.006, 0.006, H - y - 0.15, [q * len * 0.75, (H + y + 0.15) / 2, 0], [0, 0, 0], 8); b.add(shade, new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.17, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.075, 0.14), new THREE.Vector2(-0.075, 0.14)])), [q * len, y, 0], [0, q * Math.PI / 2, 0]); }
}