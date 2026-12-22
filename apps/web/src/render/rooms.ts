/** Três salões originais, montados por código. Todos usam a mesma área livre ao redor da mesa. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';
import { Builder, GFX, boxUV, freshRoom, matte as std, type V3 } from './build.ts';
import { canvas, hydraulic, label, plaster, planks, tex, wood } from './tex.ts';
import { beerLabel, bottleGeo, type Lamp } from './props.ts';
import type { TableStyle } from './table3d.ts';

export interface Box { x0: number; z0: number; x1: number; z1: number }
export interface Seat { x: number; y: number; z: number; yaw: number }
export interface Room {
  id: number; name: string; group: THREE.Group; boxes: Box[]; seats: Seat[]; bounds: Box; floor(x: number, z: number): number;
  table: TableStyle; lamp: Lamp; lights: THREE.Light[]; key: THREE.SpotLight; board: THREE.CanvasTexture; drawBoard(lines: BoardData): void;
  clock: THREE.Vector3; setClock(min: number): void; mirror: { pos: THREE.Vector3; yaw: number; w: number; h: number }; music: THREE.Vector3; rack: THREE.Vector3; fridge: Fridge; rain?: THREE.Vector3;
  update(t: number, dt: number, streak: number): void; exposure: number; fog?: THREE.Fog;
}
export interface BoardData { title: string; a: string; b: string; sa: string; sb: string; foot: string; best?: string }
export const ROOM_NAMES = ['Última Ficha', 'Cobertura 019', 'Clube Meia-Noite', 'Parts Seals'];
const X = 5.4, Z = 4.4;

const glowTex = () => tex(canvas(128, 128, (c) => { const g = c.createRadialGradient(64, 64, 4, 64, 64, 63); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,.28)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, 128, 128); }), null);
const halo = (color: string, s: number, p: V3, o = 0.5) => { if (!GFX.detail) return new THREE.Group(); const q = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending })); q.scale.setScalar(s); q.position.set(...p); return q; };

/** Oclusão ambiente pré-calculada: escurece piso e paredes perto de móveis e cantos (cor de vértice). */
function bakedPlane(w: number, h: number, nx: number, nz: number, occ: (x: number, y: number) => number) {
  const g = new THREE.PlaneGeometry(w, h, nx, nz), p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = occ(p.getX(i), p.getY(i)); c.fill(v, i * 3, i * 3 + 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
const boxDist = (b: Box, x: number, z: number) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));

function shell(r: { group: THREE.Group; boxes: Box[] }, floorM: THREE.MeshStandardMaterial, wallM: THREE.MeshStandardMaterial, ceilM: THREE.MeshStandardMaterial, h: number, k: number, walls = [1, 1, 1, 1]) {
  const uvScale = (g: THREE.BufferGeometry, w: number, hh: number, s: number) => { const u = g.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w * s, u.getY(i) * hh * s); return g; };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, p: V3, rot: V3) => { const q = new THREE.Mesh(g, m); q.position.set(...p); q.rotation.set(...rot); q.receiveShadow = true; r.group.add(q); return q; };
  floorM.vertexColors = wallM.vertexColors = true;
  const all = [...r.boxes, { x0: -1.2, x1: 1.2, z0: -0.55, z1: 0.55 }];
  add(uvScale(bakedPlane(X * 2, Z * 2, 72, 60, (x, y) => { let v = 1; for (const b of all) v *= 1 - 0.5 * Math.exp(-boxDist(b, x, -y) / 0.16); return v * (1 - 0.35 * Math.exp(-Math.min(X - Math.abs(x), Z - Math.abs(y)) / 0.25)); }), X * 2, Z * 2, k), floorM, [0, 0, 0], [-Math.PI / 2, 0, 0]);
  const wall = (w: number) => uvScale(bakedPlane(w, h, 30, 14, (x, y) => (1 - 0.4 * Math.exp(-(h / 2 + y) / 0.2)) * (1 - 0.45 * Math.exp(-(h / 2 - y) / 0.35)) * (1 - 0.35 * Math.exp(-(w / 2 - Math.abs(x)) / 0.3))), w, h, 0.33);
  if (walls[0]) add(wall(X * 2), wallM, [0, h / 2, -Z], [0, 0, 0]);
  if (walls[1]) add(wall(X * 2), wallM, [0, h / 2, Z], [0, Math.PI, 0]);
  if (walls[2]) add(wall(Z * 2), wallM, [-X, h / 2, 0], [0, Math.PI / 2, 0]);
  if (walls[3]) add(wall(Z * 2), wallM, [X, h / 2, 0], [0, -Math.PI / 2, 0]);
  add(uvScale(new THREE.PlaneGeometry(X * 2, Z * 2, 24, 20), X * 2, Z * 2, 0.4), ceilM, [0, h, 0], [Math.PI / 2, 0, 0]);
}

function keyLight(color: string, power: number, h: number, ang: number, size: number) {
  const s = new THREE.SpotLight(color, power, 9, ang, 0.75, 1.6); s.position.set(0, h, 0); s.target.position.set(0, 0, 0); s.castShadow = true; s.shadow.mapSize.set(size, size); s.shadow.bias = -0.0004; s.shadow.normalBias = 0.006; s.shadow.radius = 5; s.shadow.camera.near = 0.35; s.shadow.camera.far = 5; return s;
}
function board(w: number, h: number, style: 'giz' | 'led' | 'placa') {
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
function wallClock(face: string, ink: string) {
  const g = new THREE.Group(), c = canvas(256, 256, (q) => { q.fillStyle = face; q.fillRect(0, 0, 256, 256); q.fillStyle = ink; q.textAlign = 'center'; q.textBaseline = 'middle'; q.font = '30px Bevan, serif'; for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; q.fillText(String(i), 128 + Math.sin(a) * 96, 130 - Math.cos(a) * 96); } });
  const f = new THREE.Mesh(new THREE.CircleGeometry(0.17, 40), std({ map: tex(c, null), roughness: 0.6, emissive: '#fff', emissiveMap: tex(c, null), emissiveIntensity: 0.15 })), rim = new THREE.Mesh(new THREE.TorusGeometry(0.175, 0.016, 10, 48), std({ color: '#6b4a22', roughness: 0.35, metalness: 0.4 }));
  const hand = (l: number, w: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, l, 0.004).translate(0, l * 0.42, 0), std({ color: ink })); m.position.z = 0.012; g.add(m); return m; }, hh = hand(0.09, 0.012), mh = hand(0.135, 0.008);
  g.add(f, rim); return { g, set: (min: number) => { mh.rotation.z = -((min % 60) / 60) * Math.PI * 2; hh.rotation.z = -((min % 720) / 720) * Math.PI * 2; } };
}
function bottles(b: Builder, seed: number, y: number, x0: number, x1: number, z: number, axis: 'x' | 'z' = 'x') {
  const r = rng(seed), mats = [['#3b1f0a', 0.1], ['#0e3a1e', 0.1], ['#8f6a28', 0.12], ['#c9c4b4', 0.08], ['#5a1414', 0.12]].map(([c, q]) => std({ color: c as string, roughness: q as number, envMapIntensity: 1.6 })), lab = std({ color: '#d8c99b', roughness: 0.9 }), cap = std({ color: '#a6852f', metalness: 0.7, roughness: 0.4 });
  for (let x = x0; x < x1; x += 0.085 + r() * 0.05) { const h = 0.2 + r() * 0.11, w = 0.028 + r() * 0.012, m = mats[Math.floor(r() * 5)], p: V3 = axis === 'x' ? [x, y, z + (r() - 0.5) * 0.05] : [z + (r() - 0.5) * 0.05, y, x]; b.lathe(m, [[0, 0], [w, 0], [w, h * 0.55], [w * 0.45, h * 0.72], [0.011, h * 0.8], [0.011, h]], p, 12); b.cyl(cap, 0.012, 0.012, 0.016, [p[0], y + h, p[2]], [0, 0, 0], 8); b.cyl(lab, w + 0.0006, w + 0.0006, h * 0.25, [p[0], y + h * 0.3, p[2]], [0, 0, 0], 12); }
}
function cueRack(b: Builder, m: THREE.Material, p: V3, yaw: number) {
  const at = (x: number, y: number, z: number): V3 => [p[0] + Math.cos(yaw) * x + Math.sin(yaw) * z, p[1] + y, p[2] - Math.sin(yaw) * x + Math.cos(yaw) * z], cue = std({ color: '#d2a566', roughness: 0.4 }), butt = std({ color: '#3a1a10', roughness: 0.3 }); b.box(m, [0.74, 1.25, 0.02], at(0, 0.95, 0.012), [0, yaw, 0], 0.005);
  b.box(m, [0.7, 0.07, 0.09], at(0, 0.35, 0.045), [0, yaw, 0], 0.008); b.box(m, [0.7, 0.06, 0.08], at(0, 1.45, 0.04), [0, yaw, 0], 0.008);
  for (let i = 0; i < 5; i++) { const x = -0.26 + i * 0.13; b.cyl(cue, 0.0065, 0.0102, 0.75, at(x, 1.46, 0.055), [0, 0, 0], 10); b.cyl(butt, 0.0105, 0.0145, 0.7, at(x, 0.735, 0.055), [0, 0, 0], 10); }
}
export interface Fridge { pos: THREE.Vector3; yaw: number; /** Ponto onde o jogador para, puxador e lugar da garrafa. */ stand: THREE.Vector3; handle: THREE.Vector3; slot: THREE.Vector3; door: THREE.Group; pick: THREE.Object3D }
/** Geladeira de cerveja com porta de vidro que abre. A frente fica virada para `yaw`. */
function fridge(x: number, z: number, yaw: number, shell: THREE.Material, title: string, ink: string, paper: string): { g: THREE.Group; f: Fridge } {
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
const frame = (b: Builder, wm: THREE.Material, c: HTMLCanvasElement, w: number, h: number, p: V3, yaw: number) => { b.box(wm, [w + 0.06, h + 0.06, 0.025], p, [0, yaw, 0], 0.006); b.add(std({ map: tex(c, null), roughness: 0.7 }), new THREE.PlaneGeometry(w, h), [p[0] + Math.sin(yaw) * 0.0135, p[1], p[2] + Math.cos(yaw) * 0.0135], [0, yaw, 0]); };
const poster = (a: string, bg: string, t1: string, t2: string) => label(256, 360, bg, (c) => { c.fillStyle = a; c.beginPath(); c.arc(128, 150, 82, 0, 7); c.fill(); c.fillStyle = bg; c.beginPath(); c.arc(128, 150, 36, 0, 7); c.fill(); c.fillStyle = '#efe6cf'; c.textAlign = 'center'; c.font = '34px Bevan, serif'; c.fillText(t1, 128, 285, 230); c.font = '600 22px "Barlow Semi Condensed"'; c.fillText(t2, 128, 322, 230); });

export function buildRoom(id: number, shadowSize: number, tableTop: number, snooker: boolean): Room {
  freshRoom(); const g = new THREE.Group(), boxes: Box[] = [], seats: Seat[] = [], b = new Builder();
  const common = { id, name: ROOM_NAMES[id], group: g, boxes, seats, bounds: { x0: -X + 0.25, x1: X - 0.25, z0: -Z + 0.25, z1: Z - 0.25 }, music: new THREE.Vector3(), rack: new THREE.Vector3() };
  const solid = (x: number, z: number, w: number, d: number) => boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  const lampLen = snooker ? 1.25 : 0.95, lampY = tableTop + 0.93;
  const lampOf = (half: [number, number], color: string, y: number, tubes: number): Lamp => ({ pos: new THREE.Vector3(0, y, 0), half: new THREE.Vector2(...half), color: new THREE.Color(color), tubes });

  const made = id === 0 ? ultimaFicha() : id === 1 ? cobertura() : id === 2 ? clube() : partsSeals();
  if (snooker) { made.key.angle = 1.26; made.key.penumbra = 0.55; made.key.intensity *= 1.45; made.key.decay = 1.35; }
  return made;

  // ------------------------------------------------------------------ Última Ficha
  function ultimaFicha(): Room {
    const H = 3.1, hy = hydraulic(), wd = wood('#2c140a', '#7a4522', 5), pl = plaster('#c8b48b', '#7d6643', 0.8), ce = plaster('#6e624f', '#3d352a', 0.6, 9);
    const woodM = std({ map: tex(wd.map, [1, 1]), normalMap: tex(wd.normal, [1, 1], false), normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.42 });
    const steel = std({ color: '#9aa0a3', metalness: 0.85, roughness: 0.35 }), yellow = std({ color: '#c99a1b', roughness: 0.45 }), red = std({ color: '#8e1f1a', roughness: 0.5 }), tileW = std({ color: '#d9d6c6', roughness: 0.22 }), dark = std({ color: '#17120e', roughness: 0.8 }), green = std({ color: '#0f3a25', roughness: 0.35, metalness: 0.3 }), blade = std({ color: '#4a2a16', roughness: 0.6 });
    // balcão ao fundo (z negativo)
    b.box(woodM, [4.6, 1.04, 0.5], [-1.6, 0.52, -3.55], [0, 0, 0], 0.01); b.box(std({ color: '#5b5e60', metalness: 0.6, roughness: 0.28 }), [4.75, 0.045, 0.62], [-1.6, 1.065, -3.55], [0, 0, 0], 0.012); for (let i = 0; i < 6; i++) b.box(woodM, [0.6, 0.78, 0.03], [-3.55 + i * 0.78, 0.52, -3.29], [0, 0, 0], 0.012);
    b.cyl(std({ color: '#b08a3a', metalness: 0.9, roughness: 0.3 }), 0.018, 0.018, 4.4, [-1.6, 0.17, -3.2], [0, 0, Math.PI / 2]); solid(-1.6, -3.75, 4.75, 1.3);
    for (let s = 0; s < 3; s++) { b.box(woodM, [4.2, 0.03, 0.2], [-1.6, 1.5 + s * 0.42, -4.28], [0, 0, 0], 0.005); bottles(b, 3 + s, 1.515 + s * 0.42, -3.6, 0.4, -4.28); }
    b.box(std({ color: '#7d8688', roughness: 0.15, metalness: 0.9 }), [4.2, 1.35, 0.01], [-1.6, 2.0, -4.385]);
    // geladeira de cerveja
    const fz = fridge(1.35, -4.0, 0, red, 'BEM GELADA', '#8e1f1a', '#efe6cf'); g.add(fz.g); solid(1.35, -4.0, 0.72, 0.7);
    // banquetas do balcão
    for (const x of [-3.2, -2.3, -1.4, -0.5]) { b.lathe(steel, [[0, 0], [0.19, 0], [0.19, 0.015], [0.03, 0.04], [0.022, 0.7], [0.05, 0.72]], [x, 0, -2.86], 20); b.lathe(red, [[0, 0.72], [0.17, 0.72], [0.185, 0.745], [0.175, 0.785], [0, 0.795]], [x, 0, -2.86], 24); solid(x, -2.86, 0.3, 0.3); seats.push({ x, y: 0.79, z: -2.86, yaw: 0 }); }
    // mesinhas de lata amarelas com cadeiras
    const cafe = (x: number, z: number, yaw: number) => {
      b.box(yellow, [0.68, 0.022, 0.68], [x, 0.72, z], [0, yaw, 0], 0.008); for (const [i, j] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) b.cyl(steel, 0.011, 0.011, 0.76, [x + i * 0.24, 0.36, z + j * 0.24], [j * 0.16, 0, -i * 0.16], 8); solid(x, z, 0.72, 0.72);
      bottles(b, Math.round(x * 10 + 99), 0.731, x - 0.1, x + 0.12, z); b.cyl(std({ color: '#d9e4e0', roughness: 0.05, transparent: true, opacity: 0.35 }), 0.028, 0.022, 0.09, [x + 0.2, 0.776, z + 0.16]);
      for (const s of [-1, 1]) { const cz = z + s * 0.62; b.box(yellow, [0.4, 0.02, 0.38], [x, 0.45, cz], [0, 0, 0], 0.008); b.box(yellow, [0.4, 0.2, 0.018], [x, 0.78, cz + s * 0.2], [s * -0.12, 0, 0], 0.008); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.cyl(steel, 0.01, 0.01, j === s ? 0.86 : 0.45, [x + i * 0.18, j === s ? 0.43 : 0.225, cz + j * 0.17], [0, 0, 0], 8); solid(x, cz, 0.42, 0.42); seats.push({ x, y: 0.46, z: cz, yaw: s > 0 ? Math.PI : 0 }); }
    };
    cafe(4.55, -1.2, 0); cafe(4.55, 1.5, 0);
    // caixas de cerveja, rádio
    for (let i = 0; i < 3; i++) b.box(i % 2 ? yellow : red, [0.42, 0.28, 0.32], [-4.95, 0.14 + i * 0.285, 3.85], [0, 0.05 * i, 0], 0.012); solid(-4.95, 3.85, 0.5, 0.45);
    b.box(woodM, [0.5, 0.26, 0.2], [0.35, 1.225, -3.55], [0, 0.15, 0], 0.02); b.cyl(dark, 0.075, 0.075, 0.01, [0.24, 1.225, -3.44], [Math.PI / 2, 0, 0], 24); common.music.set(0.35, 1.25, -3.5);
    // azulejo até meia altura
    const tl = tex(canvas(256, 256, (c) => { c.fillStyle = '#e4e0cf'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#9f9a86'; for (let i = 0; i <= 2; i++) { c.fillRect(i * 128 - 2, 0, 4, 256); c.fillRect(0, i * 128 - 2, 256, 4); } }), [1, 1]); tileW.map = tl;
    for (const [w, p, yaw] of [[X * 2, [0, 0.62, -Z + 0.01], 0], [Z * 2, [-X + 0.01, 0.62, 0], Math.PI / 2], [Z * 2, [X - 0.01, 0.62, 0], -Math.PI / 2], [X * 2, [0, 0.62, Z - 0.01], Math.PI]] as [number, V3, number][]) { b.box(tileW, [w, 1.24, 0.02], p, [0, yaw, 0], 0, 3.3); b.box(green, [w, 0.05, 0.03], [p[0], 1.26, p[2]], [0, yaw, 0]); }
    // porta de aço e janela com chuva (parede x negativa)
    const win = new THREE.ShaderMaterial({ uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: RAIN });
    const wm = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.35), win); wm.position.set(-X + 0.05, 1.98, 0.6); wm.rotation.y = Math.PI / 2; g.add(wm);
    b.box(woodM, [0.08, 0.08, 2.76], [-X + 0.07, 2.69, 0.6]); b.box(woodM, [0.12, 0.06, 2.8], [-X + 0.09, 1.28, 0.6], [0, 0, 0], 0.01); for (const z of [-0.74, -0.27, 0.6, 1.47, 1.94]) b.box(woodM, [0.07, 1.4, 0.05], [-X + 0.07, 1.98, z]); b.box(woodM, [0.06, 0.04, 2.7], [-X + 0.07, 2.25, 0.6]);
    b.box(green, [0.04, 2.3, 1.1], [-X + 0.04, 1.15, -2.2], [0, 0, 0], 0.01); for (let i = 0; i < 11; i++) b.cyl(green, 0.03, 0.03, 1.06, [-X + 0.055, 0.15 + i * 0.2, -2.2], [Math.PI / 2, 0, 0], 8);
    // quadros e flâmula
    frame(b, woodM, poster('#d8a52a', '#7a1f1a', 'FICHA 5 TACOS', 'Desde a primeira mesa'), 0.42, 0.6, [X - 0.02, 2.05, -0.1], -Math.PI / 2); frame(b, woodM, poster('#c9c2a8', '#1f4a3a', 'TORNEIO DA RUA', 'Sexta, 20 horas'), 0.42, 0.6, [X - 0.02, 2.05, 0.75], -Math.PI / 2);
    frame(b, woodM, label(420, 200, '#efe6cf', (c) => { c.fillStyle = '#7a1f1a'; c.textAlign = 'center'; c.font = '52px Bevan'; c.fillText('FIADO', 210, 80); c.font = '30px Bevan'; c.fillStyle = '#1f3a2c'; c.fillText('só amanhã', 210, 135); }), 0.55, 0.26, [2.5, 2.25, -Z + 0.03], 0);
    cueRack(b, woodM, [-3.6, 0, Z - 0.02], Math.PI); common.rack.set(-3.6, 1, Z - 0.2);
    // luminária comprida
    lampBody(b, lampLen, lampY, green, std({ color: '#c9a14a', metalness: 0.9, roughness: 0.3 }), H);
    // ventilador
    const fan = new THREE.Group(); fan.position.set(2.9, H - 0.42, 1.6); for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.012, 0.15).translate(0.5, 0, 0), blade); q.rotation.set(0.12, (i * Math.PI * 2) / 3, 0, 'YXZ'); fan.add(q); } fan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.14, 24), std({ color: '#b08a3a', metalness: 0.8, roughness: 0.35 }))); g.add(fan); b.cyl(steel, 0.012, 0.012, 0.4, [2.9, H - 0.2, 1.6]);
    shell({ group: g, boxes }, std({ map: tex(hy.map), normalMap: tex(hy.normal, [1, 1], false), roughnessMap: tex(hy.rough, [1, 1], false), roughness: 1 }), std({ map: tex(pl.map), normalMap: tex(pl.normal, [1, 1], false), roughness: 0.95 }), std({ map: tex(ce.map), roughness: 1 }), H, 1.25);
    g.add(b.build({ cast: false, receive: false }));
    const bd = board(1.75, 1.09, 'giz'); bd.m.position.set(1.4, 2.0, Z - 0.03); bd.m.rotation.y = Math.PI; g.add(bd.m); frameEdge(g, woodM, 1.75, 1.09, bd.m);
    const ck = wallClock('#e9dfc4', '#2a1a10'); ck.g.position.set(3.35, 2.25, Z - 0.04); ck.g.rotation.y = Math.PI; g.add(ck.g);
    const key = keyLight('#ffd9a0', 18, lampY - 0.03, 1.12, shadowSize), l1 = new THREE.PointLight('#ff9d4a', 7, 7, 1.8), l2 = new THREE.PointLight('#5f95ff', 9, 6.5, 1.7), l3 = new THREE.PointLight('#ffca86', 6, 6, 1.8); l1.position.set(-1.6, 2.5, -3.2); l2.position.set(-4.6, 1.95, 0.6); l3.position.set(3.6, 2.6, 0.4);
    const amb = new THREE.HemisphereLight('#a3b2cc', '#6a4a30', 0.8); g.add(halo('#ffcf8a', 1.1, [-1.6, 2.6, -3.9], 0.25), halo('#5f8dff', 2.6, [-X + 0.3, 1.95, 0.6], 0.2));
    return { ...common, fridge: fz.f, table: { cloth: '#1d6b3c', woodDark: '#2a1008', woodLight: '#7d3c1a', metal: '#b08a3a', metalRough: 0.35, legs: 'torneado' }, lamp: lampOf([lampLen, 0.12], '#ffe2b0', lampY, 2), lights: [key, l1, l2, l3, amb], key, board: bd.t, drawBoard: bd.draw, floor: () => 0, clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-1.35, 1.12, Z - 0.03), yaw: Math.PI, w: 0.95, h: 1.95 }, rain: wm.position, exposure: 1.05, update: (t, dt) => { win.uniforms.t.value = t; fan.rotation.y += dt * 4.2; } };
  }
  // ------------------------------------------------------------------ Cobertura 019
  function cobertura(): Room {
    const H = 3.3, co = plaster('#8b8d8e', '#5f6264', 0.7, 14), fl = plaster('#4d5053', '#35383b', 0.7, 16), wd = wood('#4a3524', '#9c7a56', 7);
    const conc = std({ map: tex(co.map), normalMap: tex(co.normal, [1, 1], false), roughness: 0.85 }), brass = std({ color: '#b8924a', metalness: 0.95, roughness: 0.32 }), woodM = std({ map: tex(wd.map), roughness: 0.5 }), black = std({ color: '#121315', roughness: 0.5, metalness: 0.4 }), sofaM = std({ color: '#2b3c55', roughness: 0.95 }), leaf = std({ color: '#2f5a34', roughness: 0.6, side: THREE.DoubleSide }), white = std({ color: '#d5d3cc', roughness: 0.5 });
    // janela panorâmica: z negativo e x positivo
    const sky = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { t: { value: 0 } }, vertexShader: 'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}', fragmentShader: CITY });
    const cy = new THREE.Mesh(new THREE.CylinderGeometry(30, 30, 30, 48, 1, true), sky); cy.position.y = 2; g.add(cy);
    for (let i = 0; i <= 6; i++) b.box(black, [0.05, H, 0.09], [-X + (i * X * 2) / 6, H / 2, -Z + 0.02]); for (let i = 1; i <= 5; i++) b.box(black, [0.09, H, 0.05], [X - 0.02, H / 2, -Z + (i * Z * 2) / 5]);
    b.box(black, [X * 2, 0.08, 0.12], [0, 0.04, -Z]); b.box(black, [X * 2, 0.1, 0.12], [0, H - 0.05, -Z]); b.box(black, [0.12, 0.08, Z * 2], [X, 0.04, 0]); b.box(black, [0.12, 0.1, Z * 2], [X, H - 0.05, 0]);
    b.cyl(brass, 0.022, 0.022, X * 2, [0, 1.02, -Z + 0.14], [0, 0, Math.PI / 2]); b.cyl(brass, 0.022, 0.022, Z * 2, [X - 0.14, 1.02, 0], [Math.PI / 2, 0, 0]);
    // sofá em L
    const sofa = (x: number, z: number, w: number, d: number, bx: number, bz: number) => { b.box(sofaM, [w, 0.24, d], [x, 0.28, z], [0, 0, 0], 0.05); b.box(sofaM, [bx ? 0.2 : w, 0.42, bz ? 0.2 : d], [x + bx * (w / 2 - 0.1), 0.58, z + bz * (d / 2 - 0.1)], [0, 0, 0], 0.07); b.box(brass, [w * 0.9, 0.03, d * 0.85], [x, 0.13, z]); solid(x, z, w, d); };
    sofa(-4.6, 1.6, 0.9, 2.6, -1, 0); for (const z of [0.75, 1.6, 2.45]) { b.box(sofaM, [0.66, 0.12, 0.8], [-4.5, 0.44, z], [0, 0, 0], 0.05); seats.push({ x: -4.45, y: 0.49, z, yaw: Math.PI / 2 }); }
    b.box(std({ color: '#c98b2b', roughness: 0.95 }), [0.14, 0.38, 0.4], [-4.72, 0.68, 0.7], [0.1, 0.2, 0.35], 0.06);
    b.box(woodM, [1.0, 0.05, 0.55], [2.6, 0.38, 3.9], [0, 0, 0], 0.01); solid(2.6, 3.9, 1.0, 0.55); for (const s of [-1, 1]) b.box(black, [0.03, 0.36, 0.5], [2.6 + s * 0.44, 0.18, 3.9]);
    for (const x of [1.45, 3.75]) { b.lathe(sofaM, [[0, 0.2], [0.33, 0.2], [0.36, 0.26], [0.35, 0.42], [0.3, 0.46], [0, 0.46]], [x, 0, 3.75], 28); b.add(sofaM, new THREE.TorusGeometry(0.33, 0.075, 12, 28, Math.PI), [x, 0.6, 3.75], [Math.PI / 2, 0, 0], [1, 1, 2.4]); b.lathe(brass, [[0, 0], [0.2, 0], [0.2, 0.012], [0.03, 0.03], [0.025, 0.2]], [x, 0, 3.75], 24); solid(x, 3.8, 0.75, 0.75); seats.push({ x, y: 0.47, z: 3.72, yaw: Math.PI }); }
    // bar suspenso, estante
    b.box(woodM, [0.45, 1.05, 2.1], [-5.0, 0.525, -1.7], [0, 0, 0], 0.01); b.box(white, [0.55, 0.04, 2.2], [-4.98, 1.07, -1.7], [0, 0, 0], 0.01); solid(-5.0, -1.7, 0.6, 2.2); for (const y of [1.55, 1.95]) { b.box(brass, [0.24, 0.015, 1.9], [-5.24, y, -1.7]); bottles(b, y * 10, y + 0.008, -2.55, -0.85, -5.24, 'z'); }
    const r = rng(4); const plant = (x: number, z: number, h: number) => { b.lathe(white, [[0, 0], [0.16, 0], [0.21, 0.4], [0.18, 0.4], [0.17, 0.36], [0, 0.36]], [x, 0, z], 20); for (let i = 0; i < 16; i++) { const a = r() * 6.28, t = 0.35 + r() * 0.75, l = h * (0.5 + r() * 0.5); const s = new THREE.PlaneGeometry(0.13, l, 2, 8), p = s.attributes.position; for (let k = 0; k < p.count; k++) { const u = (p.getY(k) + l / 2) / l; p.setXYZ(k, p.getX(k) * Math.sin(Math.min(1, u * 1.15 + 0.08) * 3.0), u * l * Math.cos(t * u), u * l * Math.sin(t * u) * 0.8); } s.computeVertexNormals(); b.add(leaf, s, [x, 0.36, z], [0, a, 0]); } solid(x, z, 0.45, 0.45); };
    plant(-4.95, -3.9, 1.25); plant(4.9, 3.9, 1.35); plant(4.95, -3.95, 0.95);
    frame(b, black, canvas(512, 340, (c) => { const cs = ['#24476f', '#d8d2c2', '#b8924a', '#141a22', '#5f7f9f']; c.fillStyle = '#d8d2c2'; c.fillRect(0, 0, 512, 340); for (let i = 0; i < 9; i++) { c.fillStyle = cs[i % 5]; c.beginPath(); c.arc(60 + ((i * 137) % 400), 60 + ((i * 89) % 230), 30 + ((i * 41) % 70), 0, i % 2 ? 7 : 3.14); c.fill(); } }), 1.5, 1.0, [-X + 0.03, 2.0, 1.6], Math.PI / 2);
    cueRack(b, woodM, [-3.4, 0, Z - 0.02], Math.PI); common.rack.set(-3.4, 1, Z - 0.2); common.music.set(-4.9, 1.2, -0.9); b.box(black, [0.18, 0.28, 0.16], [-4.95, 1.23, -0.85], [0, 0, 0], 0.02);
    const fz = fridge(-5.05, -3.24, Math.PI / 2, black, 'RESERVA 019', '#15110e', '#c29a52'); g.add(fz.g); solid(-5.05, -3.24, 0.7, 0.72);
    // luminária linear de latão
    b.box(brass, [lampLen * 2 + 0.06, 0.07, 0.12], [0, lampY + 0.045, 0], [0, 0, 0], 0.008); b.add(new THREE.MeshBasicMaterial({ color: '#fff3dd' }), new THREE.PlaneGeometry(lampLen * 2, 0.09), [0, lampY + 0.008, 0], [Math.PI / 2, 0, 0]); for (const s of [-1, 1]) b.cyl(black, 0.003, 0.003, H - lampY, [s * lampLen * 0.8, (H + lampY) / 2, 0], [0, 0, 0], 6);
    for (let i = 0; i < 4; i++) b.box(conc, [X * 2, 0.22, 0.2], [0, H - 0.11, -3.2 + i * 2.1]);
    shell({ group: g, boxes }, std({ map: tex(fl.map), roughness: 0.28, normalMap: tex(fl.normal, [1, 1], false), normalScale: new THREE.Vector2(0.15, 0.15) }), conc, conc.clone(), H, 0.35, [0, 1, 1, 0]);
    const glass = std({ color: '#8fb0c8', transparent: true, opacity: 0.06, roughness: 0.03, metalness: 0.1, depthWrite: false }); for (const [w, p, y] of [[X * 2, [0, H / 2, -Z], 0], [Z * 2, [X, H / 2, 0], -Math.PI / 2]] as [number, V3, number][]) { const q = new THREE.Mesh(new THREE.PlaneGeometry(w, H), glass); q.position.set(...p); q.rotation.y = y; g.add(q); }
    g.add(b.build({ cast: false, receive: false }));
    const bd = board(1.6, 1.0, 'placa'); bd.m.position.set(0.1, 2.05, Z - 0.03); bd.m.rotation.y = Math.PI; g.add(bd.m); frameEdge(g, brass, 1.6, 1.0, bd.m);
    const ck = wallClock('#1b1e22', '#d9b25a'); ck.g.position.set(-X + 0.05, 2.35, -0.25); ck.g.rotation.y = Math.PI / 2; g.add(ck.g);
    const key = keyLight('#fff0d8', 16, lampY, 1.12, shadowSize), l1 = new THREE.DirectionalLight('#ff9a6a', 0.55), l2 = new THREE.PointLight('#ffd7a0', 13, 7, 1.6), l3 = new THREE.PointLight('#6f8fd8', 8, 8, 1.6); l1.position.set(6, 3, -7); l2.position.set(-4.4, 2.3, 1.2); l3.position.set(3, 2.4, -3);
    const amb = new THREE.HemisphereLight('#b3bcd8', '#5a4c40', 1.25);
    return { ...common, fridge: fz.f, table: { cloth: '#1f4f8f', woodDark: '#15110e', woodLight: '#3d3026', metal: '#c29a52', metalRough: 0.36, legs: 'laje' }, lamp: lampOf([lampLen, 0.05], '#fff1da', lampY, 1), lights: [key, l1, l2, l3, amb], key, board: bd.t, drawBoard: bd.draw, floor: () => 0, clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-1.75, 1.12, Z - 0.03), yaw: Math.PI, w: 0.95, h: 1.95 }, exposure: 1.0, update: (t) => { sky.uniforms.t.value = t; } };
  }
  // ------------------------------------------------------------------ Clube Meia-Noite
  function clube(): Room {
    const H = 3.0, fl = planks('#20110a', '#5a3018', 8), wd = wood('#1a0c08', '#4d2414', 9), wl = plaster('#2b2230', '#171219', 0.6, 22);
    const woodM = std({ map: tex(wd.map), roughness: 0.35 }), velvet = std({ color: '#5a1022', roughness: 1 }), brass = std({ color: '#a8843c', metalness: 0.95, roughness: 0.3 }), black = std({ color: '#0e0c10', roughness: 0.6 }), carpet = std({ color: '#2a1420', roughness: 1 });
    // arquibancada baixa em dois lados
    const step = (x: number, z: number, w: number, d: number, y: number) => { b.box(woodM, [w, y, d], [x, y / 2, z], [0, 0, 0], 0.008); b.box(carpet, [w - 0.04, 0.012, d - 0.04], [x, y + 0.006, z]); };
    step(0, 3.4, 8.4, 0.95, 0.18); step(0, 4.13, 8.4, 0.55, 0.36);
    for (let i = 0; i < 9; i++) { const x = -3.8 + i * 0.95; if (Math.abs(x) < 0.3) continue; b.box(velvet, [0.52, 0.1, 0.42], [x, 0.36 + 0.4, 4.1], [0, 0, 0], 0.035); b.box(velvet, [0.52, 0.42, 0.09], [x, 1.02, 4.31], [0.08, 0, 0], 0.035); b.box(black, [0.46, 0.36, 0.34], [x, 0.54, 4.12]); solid(x, 4.18, 0.54, 0.5); seats.push({ x, y: 0.82, z: 4.02, yaw: Math.PI }); }
    for (const [x, z] of [[-4.2, 3.0], [4.2, 3.0], [-1.4, 3.0], [1.4, 3.0]]) b.lathe(brass, [[0, 0.18], [0.03, 0.18], [0.02, 0.24], [0.016, 1.0], [0.03, 1.03], [0, 1.06]], [x, 0, z], 14);
    for (const x of [-2.8, 2.8]) b.cyl(velvet, 0.02, 0.02, 2.8, [x, 0.98, 3.0], [0, 0, Math.PI / 2], 10); boxes.push({ x0: -4.25, x1: -1.35, z0: 2.95, z1: 3.05 }, { x0: 1.35, x1: 4.25, z0: 2.95, z1: 3.05 });
    // cortina ao fundo
    const cur = new THREE.PlaneGeometry(X * 2, H - 0.1, 200, 8), cp = cur.attributes.position; for (let i = 0; i < cp.count; i++) cp.setZ(i, Math.sin(cp.getX(i) * 21) * 0.045 + Math.sin(cp.getX(i) * 7.3) * 0.03); cur.computeVertexNormals(); b.add(velvet, cur, [0, H / 2, -Z + 0.12]); b.box(brass, [X * 2, 0.05, 0.05], [0, H - 0.12, -Z + 0.2]);
    // bancos laterais e vitrine de troféus
    for (const sx of [-1, 1]) { b.box(woodM, [0.45, 0.4, 2.4], [sx * 4.95, 0.2, -1.2], [0, 0, 0], 0.01); b.box(velvet, [0.46, 0.09, 2.4], [sx * 4.93, 0.44, -1.2], [0, 0, 0], 0.035); b.box(velvet, [0.09, 0.5, 2.4], [sx * 5.17, 0.78, -1.2], [0, 0, 0], 0.035); solid(sx * 4.98, -1.2, 0.55, 2.4); for (const z of [-2.0, -1.2, -0.4]) seats.push({ x: sx * 4.86, y: 0.49, z, yaw: sx > 0 ? -Math.PI / 2 : Math.PI / 2 }); }
    b.box(woodM, [0.42, 2.0, 1.1], [5.08, 1.0, 1.2], [0, 0, 0], 0.01); solid(5.08, 1.2, 0.5, 1.1); b.box(std({ color: '#ffe0a0', emissive: '#ffbf6a', emissiveIntensity: 0.5, roughness: 0.4 }), [0.01, 1.5, 0.94], [4.868, 1.15, 1.2]);
    for (let s = 0; s < 3; s++) for (let i = 0; i < 3; i++) { const h = 0.16 + ((s * 3 + i) % 4) * 0.045; b.lathe(brass, [[0, 0], [0.05, 0], [0.05, 0.025], [0.014, 0.05], [0.014, h * 0.45], [0.055, h * 0.7], [0.062, h], [0.05, h], [0, h * 0.75]], [4.82, 0.55 + s * 0.45, 0.9 + i * 0.3], 18); b.box(black, [0.12, 0.012, 0.94], [4.82, 0.545 + s * 0.45, 1.2]); }
    cueRack(b, woodM, [-X + 0.02, 0, 1.4], Math.PI / 2); common.rack.set(-X + 0.2, 1, 1.4); common.music.set(0, 2.6, -4);
    const fz = fridge(5.05, 2.32, -Math.PI / 2, black, 'MEIA-NOITE', '#ff5a86', '#1a1014'); g.add(fz.g); solid(5.05, 2.32, 0.7, 0.72);
    // refletores de torneio e letreiro
    for (const x of [-3.5, 0, 3.5]) { b.box(black, [0.07, 0.07, Z * 1.8], [x, H - 0.1, 0]); }
    b.box(black, [lampLen * 2 + 0.5, 0.05, 1.0], [0, lampY + 0.09, 0], [0, 0, 0], 0.01); for (let i = 0; i < 3; i++) b.add(new THREE.MeshBasicMaterial({ color: '#fff6e6' }), new THREE.PlaneGeometry(lampLen * 2 + 0.3, 0.14), [0, lampY + 0.062, (i - 1) * 0.3], [Math.PI / 2, 0, 0]); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.cyl(black, 0.006, 0.006, H - lampY - 0.1, [sx * lampLen, (H + lampY + 0.1) / 2, sz * 0.4], [0, 0, 0], 6);
    shell({ group: g, boxes }, std({ map: tex(fl.map), normalMap: tex(fl.normal, [1, 1], false), normalScale: new THREE.Vector2(0.3, 0.3), roughness: 0.42 }), std({ map: tex(wl.map), roughness: 0.95 }), std({ color: '#0b090d', roughness: 1 }), H, 0.55);
    g.add(b.build({ cast: false, receive: false }));
    const nc = canvas(1024, 256, (c) => { c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = '118px Bevan, serif'; c.shadowColor = '#fff'; c.shadowBlur = 26; c.strokeStyle = '#fff'; c.lineWidth = 7; c.strokeText('Meia-Noite', 512, 128, 940); }), nt = tex(nc, null), neonM = new THREE.MeshBasicMaterial({ map: nt, transparent: true, color: '#ff5a86', blending: THREE.AdditiveBlending, depthWrite: false }), neon = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 0.9), neonM); neon.position.set(0, 2.2, -Z + 0.3); g.add(neon);
    const nl = new THREE.PointLight('#ff4a78', 9, 7, 1.6); nl.position.set(0, 2.1, -Z + 0.8);
    const bd = board(1.75, 1.09, 'led'); bd.m.position.set(-X + 0.04, 2.05, -0.1); bd.m.rotation.y = Math.PI / 2; g.add(bd.m); frameEdge(g, black, 1.75, 1.09, bd.m);
    const ck = wallClock('#e8dfc8', '#1a1014'); ck.g.position.set(X - 0.05, 2.35, -0.05); ck.g.rotation.y = -Math.PI / 2; g.add(ck.g);
    const key = keyLight('#fff1dc', 30, lampY + 0.05, 1.05, shadowSize), l1 = new THREE.PointLight('#ffb870', 10, 7, 1.6), l2 = new THREE.PointLight('#ff9a60', 12, 7.5, 1.6); l1.position.set(4.3, 1.9, 1.2); l2.position.set(-3.6, 2.4, 2.6);
    const amb = new THREE.HemisphereLight('#8a78a8', '#5a3626', 2.4), col = new THREE.Color();
    return { ...common, fridge: fz.f, table: { cloth: '#176a55', woodDark: '#120a08', woodLight: '#43200f', metal: '#a8843c', metalRough: 0.3, legs: 'torneio' }, lamp: lampOf([lampLen + 0.15, 0.4], '#fff3e0', lampY + 0.06, 3), lights: [key, nl, l1, l2, amb], key, board: bd.t, drawBoard: bd.draw, floor: (x, z) => (Math.abs(x) < 4.2 ? (z > 3.855 ? 0.36 : z > 2.925 ? 0.18 : 0) : 0), clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-X + 0.03, 1.12, 2.45), yaw: Math.PI / 2, w: 0.95, h: 1.95 }, exposure: 1.05,
      update: (t, _dt, streak) => { const k = Math.min(1, streak / 4), p = 0.85 + 0.15 * Math.sin(t * (1.2 + k * 3)); col.setHSL((0.955 + k * 0.17) % 1, 1, 0.62).multiplyScalar(p); neonM.color.copy(col); nl.color.copy(col); nl.intensity = 9 * p * (1 + k * 0.6); } };
  }

  // ------------------------------------------------------------------ Parts Seals
  /** Primeira versão, a partir do nome: loja de vedações com balcão, gaveteiro e anéis. Espera as referências do dono. */
  function partsSeals(): Room {
    const H = 3.2, fl = plaster('#5b6267', '#474d52', 0.6, 31), wl = plaster('#dcdcd4', '#b9b9b0', 0.45, 32), wd = wood('#4a3422', '#a07a50', 33);
    const woodM = std({ map: tex(wd.map), roughness: 0.55 }), navy = std({ color: '#16294a', roughness: 0.5 }), orange = std({ color: '#d9601f', roughness: 0.5 }), steel = std({ color: '#a4abb0', metalness: 0.85, roughness: 0.35 }), grey = std({ color: '#6d757b', roughness: 0.6 }), rubber = std({ color: '#17181a', roughness: 0.75 }), green = std({ color: '#2f6b45', roughness: 0.7 }), viton = std({ color: '#6b2f1c', roughness: 0.7 }), ptfe = std({ color: '#eeece4', roughness: 0.5 }), card = std({ color: '#b08a5a', roughness: 0.95 }), brass = std({ color: '#b8924a', metalness: 0.9, roughness: 0.32 });
    const r = rng(19), seals = [rubber, rubber, green, viton, ptfe, orange];
    // faixa azul e laranja que corre pelas paredes
    for (const [w, p, yaw] of [[X * 2, [0, 0, -Z + 0.008], 0], [Z * 2, [-X + 0.008, 0, 0], Math.PI / 2], [Z * 2, [X - 0.008, 0, 0], -Math.PI / 2], [X * 2, [0, 0, Z - 0.008], Math.PI]] as [number, V3, number][]) { b.box(navy, [w, 1.02, 0.014], [p[0], 0.51, p[2]], [0, yaw, 0]); b.box(orange, [w, 0.06, 0.018], [p[0], 1.05, p[2]], [0, yaw, 0]); }
    // balcão de atendimento com tampo de aço e anéis expostos
    b.box(navy, [4.2, 1.0, 0.5], [-1.7, 0.5, -3.45], [0, 0, 0], 0.01); b.box(steel, [4.35, 0.04, 0.62], [-1.7, 1.02, -3.45], [0, 0, 0], 0.01); b.box(orange, [4.2, 0.09, 0.012], [-1.7, 0.82, -3.195]); solid(-1.7, -3.75, 4.35, 1.3);
    for (let i = 0; i < 15; i++) { const R = 0.03 + r() * 0.05; b.add(seals[Math.floor(r() * 6)], new THREE.TorusGeometry(R, 0.004 + R * 0.09, 8, 28), [-3.2 + i * 0.15 + r() * 0.04, 1.048, -3.55 + r() * 0.2], [Math.PI / 2, 0, 0]); }
    b.box(rubber, [0.4, 0.26, 0.03], [-0.35, 1.23, -3.5], [-0.12, 0.35, 0], 0.01); b.box(rubber, [0.2, 0.012, 0.16], [-0.35, 1.047, -3.5]); b.box(grey, [0.36, 0.015, 0.13], [-0.42, 1.05, -3.3], [0, 0.35, 0], 0.004);
    // gaveteiro de peças na parede do fundo
    const nx = 22, ny = 9; b.box(grey, [4.2, 1.36, 0.16], [-1.7, 1.98, -4.31], [0, 0, 0], 0.01); for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const px = -1.7 + (i - (nx - 1) / 2) * 0.187, py = 1.98 + (j - (ny - 1) / 2) * 0.147; b.box((i * 7 + j * 3) % 11 === 0 ? orange : (i + j * 5) % 7 === 0 ? ptfe : navy, [0.172, 0.13, 0.02], [px, py, -4.222]); b.box(steel, [0.05, 0.012, 0.014], [px, py - 0.03, -4.206]); }
    // painel com vedações penduradas (parede direita)
    b.box(woodM, [0.03, 1.5, 2.6], [X - 0.03, 1.95, 0.9], [0, 0, 0], 0.005); for (let i = 0; i < 10; i++) for (let j = 0; j < 5; j++) { const R = 0.045 + r() * 0.055, z0 = -0.25 + i * 0.255, y0 = 2.55 - j * 0.29; b.cyl(steel, 0.004, 0.004, 0.06, [X - 0.07, y0, z0], [0, 0, Math.PI / 2], 6); const m = seals[Math.floor(r() * 6)]; for (let k = 0; k < 2; k++) b.add(m, new THREE.TorusGeometry(R, 0.005 + R * 0.1, 8, 26), [X - 0.06 - k * 0.018, y0 - R + 0.006, z0], [0, Math.PI / 2, 0]); }
    // estante de caixas (parede esquerda)
    for (const z of [-3.0, -1.5, 0]) b.box(steel, [0.4, 2.2, 0.035], [-5.15, 1.1, z]); for (let s = 0; s < 5; s++) { b.box(steel, [0.42, 0.02, 3.0], [-5.15, 0.15 + s * 0.48, -1.5]); if (s < 4 || r() > 0) for (let z = -2.8; z < -0.15;) { const w = 0.2 + r() * 0.22, h = 0.16 + r() * 0.18; if (Math.abs(z + w / 2 + 1.5) > w / 2 + 0.03) { b.box(r() > 0.75 ? orange : card, [0.32, h, w - 0.03], [-5.13, 0.16 + s * 0.48 + h / 2, z + w / 2], [0, 0, 0], 0.004); b.box(ptfe, [0.004, h * 0.35, w * 0.5], [-4.968, 0.16 + s * 0.48 + h / 2, z + w / 2]); } z += w; } } solid(-5.15, -1.5, 0.5, 3.1);
    // retentores gigantes de decoração, que servem de banco
    for (const [x, z] of [[-4.6, 1.1], [-4.6, 2.1], [4.5, -1.4], [4.5, -2.4]]) { for (let k = 0; k < 3; k++) b.add(k === 1 ? orange : rubber, new THREE.TorusGeometry(0.21, 0.075, 12, 32), [x, 0.075 + k * 0.145, z], [Math.PI / 2, 0, 0]); b.cyl(navy, 0.24, 0.24, 0.04, [x, 0.455, z], [0, 0, 0], 28); solid(x, z, 0.5, 0.5); seats.push({ x, y: 0.48, z, yaw: x < 0 ? Math.PI / 2 : -Math.PI / 2 }); }
    // bancada com prensa
    b.box(woodM, [1.5, 0.06, 0.6], [4.1, 0.9, 3.95], [0, 0, 0], 0.01); for (const s of [-1, 1]) b.box(steel, [0.05, 0.88, 0.5], [4.1 + s * 0.68, 0.44, 3.95]); solid(4.1, 3.95, 1.5, 0.6); b.box(green, [0.26, 0.05, 0.26], [4.4, 0.955, 3.98]); b.box(green, [0.08, 0.55, 0.08], [4.4, 1.23, 4.08], [0, 0, 0], 0.01); b.box(green, [0.1, 0.1, 0.26], [4.4, 1.47, 3.99], [0, 0, 0], 0.01); b.cyl(steel, 0.022, 0.022, 0.3, [4.4, 1.32, 3.92]); b.cyl(steel, 0.008, 0.008, 0.34, [4.5, 1.5, 3.84], [0, 0, 1.0], 8); b.add(brass, new THREE.TorusGeometry(0.06, 0.014, 10, 28), [3.75, 0.945, 3.9], [Math.PI / 2, 0, 0]);
    // letreiro
    const sg = label(1024, 200, '#16294a', (c) => { c.fillStyle = '#d9601f'; c.fillRect(0, 176, 1024, 24); c.strokeStyle = '#d9601f'; c.lineWidth = 22; c.beginPath(); c.arc(104, 90, 54, 0, 7); c.stroke(); c.strokeStyle = '#f4f1e8'; c.lineWidth = 6; c.beginPath(); c.arc(104, 90, 32, 0, 7); c.stroke(); c.fillStyle = '#f4f1e8'; c.font = '104px Bevan, serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('PARTS SEALS', 200, 96, 790); });
    b.box(steel, [2.94, 0.62, 0.05], [2.9, 2.62, -Z + 0.05], [0, 0, 0], 0.01); b.add(std({ map: tex(sg, null), emissive: '#fff', emissiveMap: tex(sg, null), emissiveIntensity: 0.5 }), new THREE.PlaneGeometry(2.86, 0.56), [2.9, 2.62, -Z + 0.08]);
    frame(b, steel, label(420, 280, '#f4f1e8', (c) => { c.strokeStyle = '#16294a'; c.lineWidth = 3; for (const [x, R] of [[110, 70], [300, 56]]) { c.beginPath(); c.arc(x, 130, R, 0, 7); c.stroke(); c.beginPath(); c.arc(x, 130, R * 0.7, 0, 7); c.stroke(); c.beginPath(); c.moveTo(x - R - 14, 130); c.lineTo(x + R + 14, 130); c.moveTo(x, 130 - R - 14); c.lineTo(x, 130 + R + 14); c.stroke(); } c.fillStyle = '#d9601f'; c.font = '600 24px "Barlow Semi Condensed"'; c.textAlign = 'center'; c.fillText('CORTE DO RETENTOR', 210, 252); }), 0.84, 0.56, [X - 0.02, 2.0, -1.9], -Math.PI / 2);
    cueRack(b, woodM, [-3.6, 0, Z - 0.02], Math.PI); common.rack.set(-3.6, 1, Z - 0.2); b.box(orange, [0.4, 0.22, 0.16], [0.15, 1.15, -3.5], [0, -0.2, 0], 0.03); b.cyl(rubber, 0.07, 0.07, 0.01, [0.13, 1.15, -3.415], [Math.PI / 2, 0, -0.2], 22); common.music.set(0.15, 1.2, -3.4);
    lampBody(b, lampLen, lampY, orange, steel, H); for (const z of [-2.6, 2.6]) { b.box(steel, [3.4, 0.05, 0.16], [0, H - 0.09, z]); b.add(new THREE.MeshBasicMaterial({ color: '#eef6ff' }), new THREE.PlaneGeometry(3.3, 0.1), [0, H - 0.116, z], [Math.PI / 2, 0, 0]); }
    const fz = fridge(1.35, -4.0, 0, navy, 'BEM GELADA', '#f4f1e8', '#d9601f'); solid(1.35, -4.0, 0.72, 0.7);
    shell({ group: g, boxes }, std({ map: tex(fl.map), normalMap: tex(fl.normal, [1, 1], false), normalScale: new THREE.Vector2(0.2, 0.2), roughness: 0.34 }), std({ map: tex(wl.map), roughness: 0.95 }), std({ color: '#8d9194', roughness: 1 }), H, 0.4);
    g.add(b.build({ cast: false, receive: false }), fz.g);
    const bd = board(1.75, 1.09, 'placa'); bd.m.position.set(1.4, 2.0, Z - 0.03); bd.m.rotation.y = Math.PI; g.add(bd.m); frameEdge(g, steel, 1.75, 1.09, bd.m);
    const ck = wallClock('#f4f1e8', '#16294a'); ck.g.position.set(3.35, 2.35, Z - 0.04); ck.g.rotation.y = Math.PI; g.add(ck.g);
    const key = keyLight('#fff0dc', 17, lampY - 0.03, 1.12, shadowSize), l1 = new THREE.PointLight('#e8f1ff', 8, 8, 1.7), l2 = new THREE.PointLight('#e8f1ff', 8, 8, 1.7), l3 = new THREE.PointLight('#ff9a55', 5, 6, 1.8); l1.position.set(0, 2.8, -2.6); l2.position.set(0, 2.8, 2.6); l3.position.set(3, 2.3, -3.4);
    const amb = new THREE.HemisphereLight('#c6d2e2', '#5c5148', 0.9);
    return { ...common, fridge: fz.f, table: { cloth: '#1f5f73', woodDark: '#1a1512', woodLight: '#5a4130', metal: '#b9c0c4', metalRough: 0.3, legs: 'laje' }, lamp: lampOf([lampLen, 0.12], '#fff0dc', lampY, 2), lights: [key, l1, l2, l3, amb], key, board: bd.t, drawBoard: bd.draw, floor: () => 0, clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-1.35, 1.12, Z - 0.03), yaw: Math.PI, w: 0.95, h: 1.95 }, exposure: 1.0, update: () => {} };
  }
}
function frameEdge(g: THREE.Group, m: THREE.Material, w: number, h: number, at: THREE.Mesh) { const b = new Builder(); for (const s of [-1, 1]) { b.box(m, [w + 0.1, 0.05, 0.05], [0, s * (h / 2 + 0.02), 0], [0, 0, 0], 0.01); b.box(m, [0.05, h + 0.09, 0.05], [s * (w / 2 + 0.02), 0, 0], [0, 0, 0], 0.01); } const q = b.build(); q.position.copy(at.position); q.quaternion.copy(at.quaternion); g.add(q); }
/** Cúpula metálica comprida com as lâmpadas à mostra por baixo. */
function lampBody(b: Builder, len: number, y: number, shade: THREE.Material, metal: THREE.Material, H: number) {
  const s = new THREE.Shape(); s.moveTo(-0.17, 0); s.lineTo(-0.075, 0.14); s.lineTo(0.075, 0.14); s.lineTo(0.17, 0); s.lineTo(0.163, 0); s.lineTo(0.07, 0.132); s.lineTo(-0.07, 0.132); s.lineTo(-0.163, 0); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: len * 2, bevelEnabled: false }); g.translate(0, 0, -len); g.rotateY(Math.PI / 2); b.add(shade, boxUV(g), [0, y, 0]);
  const bulb = new THREE.MeshBasicMaterial({ color: '#ffe9c0' }); for (const z of [-0.055, 0.055]) b.cyl(bulb, 0.016, 0.016, len * 1.9, [0, y + 0.045, z], [0, 0, Math.PI / 2], 12);
  b.box(metal, [len * 2 + 0.02, 0.02, 0.16], [0, y + 0.147, 0], [0, 0, 0], 0.006); for (const q of [-1, 1]) { b.cyl(metal, 0.006, 0.006, H - y - 0.15, [q * len * 0.75, (H + y + 0.15) / 2, 0], [0, 0, 0], 8); b.add(shade, new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.17, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.075, 0.14), new THREE.Vector2(-0.075, 0.14)])), [q * len, y, 0], [0, q * Math.PI / 2, 0]); }
}
const RAIN = `varying vec2 u;uniform float t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
vec3 street(vec2 p){vec3 c=mix(vec3(.010,.022,.055),vec3(.03,.06,.13),smoothstep(0.,1.,p.y));
 for(int i=0;i<14;i++){float f=float(i);vec2 q=vec2(h(vec2(f,1.))*1.1-.05,.12+h(vec2(f,2.))*.62);float r=.02+h(vec2(f,3.))*.05;float d=length((p-q)*vec2(1.93,1.));vec3 k=h(vec2(f,4.))>.62?vec3(1.,.55,.2):h(vec2(f,5.))>.5?vec3(.35,.6,1.):vec3(.9,.25,.3);c+=k*(smoothstep(r,r*.72,d)*.34+.05*exp(-d*14.));}
 c+=vec3(.9,.2,.35)*exp(-abs(p.y-.72)*60.)*smoothstep(.62,.66,p.x)*smoothstep(.92,.88,p.x);return c;}
void main(){vec2 p=u,o=vec2(0.);float s=0.;
 for(int l=0;l<3;l++){float n=9.+float(l)*8.;vec2 g=vec2(p.x*n*1.93,p.y*n*.55+t*(.10+.05*float(l)));vec2 id=floor(g);g.y+=h(vec2(id.x,float(l)))*7.;id=floor(g);vec2 f=fract(g)-.5;float k=h(id+float(l)*17.);if(k>.55){f.x+=(k-.77)*.8;float y=f.y+.32*sin(t*(.6+k)+k*40.);float d=length(vec2(f.x*1.,y*.62));float m=smoothstep(.13,.05,d);o+=vec2(f.x,y)*m*.28;s+=m;float tr=smoothstep(.05,.0,abs(f.x))*smoothstep(0.,.45,f.y-y+.0)*.35;s+=tr*.4;o.x+=f.x*tr*.4;}}
 vec3 c=street(clamp(p-o*1.6,0.,1.));c+=vec3(.10,.14,.2)*s*.35;c*=.75+.25*smoothstep(0.,.12,min(min(p.x,1.-p.x)*1.9,min(p.y,1.-p.y)));gl_FragColor=vec4(c*2.6,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
const CITY = `varying vec3 w;uniform float t;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5);}
void main(){vec3 d=normalize(w-vec3(0.,1.6,0.));float a=atan(d.z,d.x),y=d.y/length(d.xz);
 vec3 c=mix(vec3(.95,.42,.20),vec3(.35,.22,.42),smoothstep(-.02,.22,y));c=mix(c,vec3(.05,.07,.17),smoothstep(.12,.62,y));float s=smoothstep(.9,1.,dot(normalize(d.xz),normalize(vec2(.62,-.78))));c+=vec3(.7,.28,.08)*s*exp(-abs(y-.02)*9.);
 c+=vec3(.9,.5,.4)*.12*smoothstep(.5,.8,sin(a*5.+y*30.+sin(a*13.)*1.5)*.5+.5)*smoothstep(.0,.1,y)*smoothstep(.4,.12,y);
 for(int q=0;q<4;q++){float f=3.-float(q),n=26.+f*16.,x=a*n+f*7.3,id=floor(x),fx=fract(x);float k=h(vec2(id,f));float top=-.05+k*k*(.27-.03*f)+.022*f;
  if(y<top){vec3 b=mix(vec3(.022,.026,.045),vec3(.24,.14,.20),f*.22);vec2 g=vec2(fx*(4.+floor(k*4.)),(top-y)*(150.+f*70.));vec2 gi=floor(g),gf=fract(g);float on=step(.72+.08*sin(id*2.3),h(gi+vec2(id*3.1,f*11.)))*step(.2,gf.x)*step(gf.x,.8)*step(.25,gf.y)*step(gf.y,.75);float tw=.8+.2*sin(t*.4+h(gi+id)*60.);vec3 lc=h(gi*1.7+id)>.8?vec3(.7,.85,1.):vec3(1.,.72,.36);c=b+lc*on*tw*(.62-.12*f);if(fx<.03)c*=.6;}}
 if(y<-.02)c=mix(c,vec3(.03,.03,.05),smoothstep(-.02,-.5,y));gl_FragColor=vec4(c*.95,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
