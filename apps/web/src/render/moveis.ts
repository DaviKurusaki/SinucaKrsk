/** Móveis que existem em todos os salões: carrinho de café e copos, quadro de giz de cavalete e a máquina de pelúcias. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '@krsk/physics';
import type { Stroke } from '@krsk/protocol';
import { Builder, matte as std, type V3 } from './build.ts';
import { canvas, tex } from './tex.ts';
import { makeVessel } from './copa.ts';
import type { Room } from './salao.ts';

type Spot = [x: number, z: number, yaw: number];
/** Onde cada móvel fica: carrinho, quadro e máquina, por salão. */
const SPOTS: { bar: Spot; quadro: Spot; garra: Spot }[] = [
  { bar: [2.55, -4.05, 0], quadro: [4.95, 3.1, -Math.PI / 2], garra: [4.85, -3.85, 0] },
  { bar: [0.3, -3.95, 0], quadro: [-2.1, -3.9, 0], garra: [3.4, -3.75, 0] },
  { bar: [0.3, -3.85, 0], quadro: [-2.2, -3.8, 0], garra: [3.0, -3.7, 0] },
  { bar: [-1.95, 5.9, Math.PI], quadro: [-0.62, 5.88, Math.PI], garra: [-3.72, -2.72, Math.PI / 2] },
  { bar: [-1.95, -4.05, 0], quadro: [-1.3, 3.95, Math.PI], garra: [4.92, -2.15, -Math.PI / 2] },
];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export interface Moveis { bar: { pos: THREE.Vector3; stand: THREE.Vector3; yaw: number }; quadro: Quadro; garra: Garra }

export const INKS = ['', '#f4f2ea', '#f3d15b', '#f08a9b', '#7fc4f0', '#8fd694'];
export const BOARD = { w: 1.0, h: 0.72, y: 1.2 };
/** Lousa em que se escreve de verdade: cada traço é um punhado de pontos, e a textura é redesenhada só onde mudou. */
export class Quadro {
  group = new THREE.Group(); strokes: Stroke[] = []; pos: THREE.Vector3; stand: THREE.Vector3; yaw: number; private c: HTMLCanvasElement; private t: THREE.CanvasTexture; private face: THREE.Mesh; private bg: HTMLCanvasElement;
  constructor(x: number, z: number, yaw: number) {
    const b = new Builder(), wood = std({ color: '#8a5a32', roughness: 0.8 }), W = BOARD.w, H = BOARD.h, y = BOARD.y, tray = std({ color: '#6f4626', roughness: 0.8 });
    for (const s of [-1, 1]) { b.box(wood, [0.045, 1.62, 0.035], [s * (W / 2 + 0.02), 0.81, 0], [-0.06, 0, 0], 0.005); b.box(wood, [0.04, 1.5, 0.03], [s * (W / 2 - 0.04), 0.74, -0.2], [0.17, 0, 0], 0.005); } b.box(wood, [W, 0.05, 0.03], [0, y + H / 2 + 0.02, -0.025], [-0.06, 0, 0], 0.005); b.box(wood, [W, 0.05, 0.03], [0, y - H / 2 - 0.02, 0.018], [-0.06, 0, 0], 0.005); b.box(tray, [W, 0.018, 0.075], [0, y - H / 2 - 0.05, 0.055], [0, 0, 0], 0.004); b.box(wood, [W, 0.05, 0.02], [0, 0.3, 0.04]);
    INKS.slice(1).forEach((c, i) => b.cyl(std({ color: c, roughness: 1 }), 0.006, 0.006, 0.07, [-0.3 + i * 0.1, y - H / 2 - 0.035, 0.065], [0, 0, Math.PI / 2 + i * 0.06], 8)); b.box(std({ color: '#3a3f45', roughness: 1 }), [0.12, 0.03, 0.045], [0.34, y - H / 2 - 0.026, 0.06], [0, 0, 0], 0.006); this.group.add(b.build());
    const r = rng(83); this.bg = canvas(1024, 737, (c) => { c.fillStyle = '#23352d'; c.fillRect(0, 0, 1024, 737); for (let i = 0; i < 46; i++) { const px = r() * 1024, py = r() * 737, R = 60 + r() * 150, g = c.createRadialGradient(px, py, 0, px, py, R); g.addColorStop(0, `rgba(214,226,214,${0.015 + r() * 0.03})`); g.addColorStop(1, 'rgba(214,226,214,0)'); c.fillStyle = g; c.fillRect(px - R, py - R, R * 2, R * 2); } });
    this.c = canvas(1024, 737, (c) => c.drawImage(this.bg, 0, 0)); this.t = tex(this.c, null); this.face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshStandardMaterial({ map: this.t, roughness: 0.95 })); this.face.position.set(0, y, 0.004); this.face.rotation.x = -0.06; this.face.receiveShadow = true; this.group.add(this.face); this.group.position.set(x, 0, z); this.group.rotation.y = yaw; this.group.updateMatrixWorld(true);
    this.pos = this.face.getWorldPosition(V()); this.yaw = yaw; this.stand = V(x + Math.sin(yaw) * 0.62, 0, z + Math.cos(yaw) * 0.62);
  }
  private ink(s: Stroke, from = 0) {
    const c = this.c.getContext('2d')!, X = (i: number) => (s.p[i] / 1023) * 1024, Y = (i: number) => (s.p[i + 1] / 1023) * 737; c.save(); c.lineCap = c.lineJoin = 'round'; c.beginPath(); const a = Math.max(0, from - 2); c.moveTo(X(a), Y(a)); if (s.p.length < 4) c.lineTo(X(a) + 0.1, Y(a)); for (let i = a + 2; i + 1 < s.p.length; i += 2) c.lineTo(X(i), Y(i));
    if (!s.c) { c.strokeStyle = '#23352d'; c.lineWidth = 58; c.stroke(); } else { c.strokeStyle = INKS[s.c]; c.lineWidth = 7.5; c.stroke(); /* falhas do giz na lousa */ c.globalCompositeOperation = 'source-atop'; c.strokeStyle = 'rgba(35,53,45,.35)'; c.lineWidth = 1.6; c.setLineDash([1.5, 5]); c.stroke(); } c.restore(); this.t.needsUpdate = true;
  }
  add(s: Stroke) { this.strokes.push(s); this.ink(s); }
  /** Traço em andamento: desenha só o pedaço novo. */
  live(s: Stroke, from: number) { this.ink(s, from); }
  set(l: Stroke[]) { this.c.getContext('2d')!.drawImage(this.bg, 0, 0); this.t.needsUpdate = true; this.strokes = []; for (const s of l) this.add(s); }
  /** Ponto da lousa sob o raio, em 0..1023, ou nada. */
  hit(ray: THREE.Raycaster): [number, number] | null { const h = ray.intersectObject(this.face)[0]?.uv; return h ? [Math.round(h.x * 1023), Math.round((1 - h.y) * 1023)] : null; }
  point(x: number, y: number) { return this.face.localToWorld(V((x / 1023 - 0.5) * BOARD.w, (0.5 - y / 1023) * BOARD.h, 0.02)); }
}

/** Bichinhos da máquina, todos inventados aqui. */
export const PETS = ['Capivara', 'Tucano', 'Onça', 'Sapo', 'Tatu', 'Boto'];
const petMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
function petGeo(k: number) {
  const l: THREE.BufferGeometry[] = [], S = new THREE.SphereGeometry(1, 14, 10), put = (color: string, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, rx = 0, rz = 0) => { const g = S.clone().scale(sx, sy, sz).rotateX(rx).rotateZ(rz).translate(x, y, z), c = new THREE.Color(color), a = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set([c.r, c.g, c.b], i); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); l.push(g); };
  const eyes = (y: number, z: number, d: number, r = 0.0055) => { for (const s of [-1, 1]) put('#111', s * d, y, z, r); }, limbs = (c: string, y = 0.018) => { for (const s of [-1, 1]) { put(c, s * 0.034, y, 0.034, 0.017, 0.014, 0.024); put(c, s * 0.046, 0.058, 0.014, 0.013, 0.022, 0.013, 0, s * 0.6); } };
  if (k === 0) { const c = '#a8713f'; put(c, 0, 0.048, 0, 0.046, 0.05, 0.044); put(c, 0, 0.112, 0.008, 0.036, 0.034, 0.04); put('#7f5130', 0, 0.104, 0.044, 0.024, 0.02, 0.018); eyes(0.122, 0.038, 0.021); for (const s of [-1, 1]) put('#7f5130', s * 0.026, 0.142, -0.006, 0.009); limbs('#8f5c34'); }
  if (k === 1) { put('#1b1c22', 0, 0.05, 0, 0.042, 0.052, 0.04); put('#f6f1e2', 0, 0.066, 0.02, 0.029, 0.034, 0.026); put('#1b1c22', 0, 0.112, 0, 0.033); put('#f08a1c', 0, 0.106, 0.056, 0.014, 0.017, 0.044, 0.16); put('#1b1c22', 0, 0.098, 0.096, 0.009, 0.011, 0.012); for (const s of [-1, 1]) { put('#3f8fd0', s * 0.021, 0.119, 0.021, 0.0115); put('#111', s * 0.024, 0.12, 0.031, 0.005); put('#1b1c22', s * 0.042, 0.052, -0.004, 0.012, 0.036, 0.024, 0, s * 0.2); put('#f08a1c', s * 0.018, 0.008, 0.026, 0.012, 0.007, 0.02); } }
  if (k === 2) { const c = '#e3a33a', d = '#2a1a10'; put(c, 0, 0.048, 0, 0.043, 0.05, 0.04); put('#f7ead0', 0, 0.046, 0.02, 0.027, 0.034, 0.024); put(c, 0, 0.114, 0, 0.039, 0.035, 0.036); put('#f7ead0', 0, 0.102, 0.03, 0.017, 0.013, 0.012); put(d, 0, 0.109, 0.041, 0.006, 0.004, 0.004); eyes(0.122, 0.033, 0.017); for (const s of [-1, 1]) put(c, s * 0.028, 0.146, -0.004, 0.012); limbs(c); const r = rng(4); for (let i = 0; i < 22; i++) { const a = 1.2 + r() * 3.9, y = 0.02 + r() * 0.07; put(d, Math.sin(a) * 0.043, y, Math.cos(a) * 0.04, 0.0065, 0.0065, 0.0065); } for (let i = 0; i < 9; i++) { const a = -1.1 + i * 0.27; put(d, Math.sin(a) * 0.028, 0.14 - Math.abs(a) * 0.006, -0.004 + Math.cos(a) * 0.022, 0.0048); } put(c, 0.02, 0.03, -0.05, 0.008, 0.008, 0.034, 0.5); }
  if (k === 3) { const c = '#5fae3c'; put(c, 0, 0.042, 0, 0.05, 0.042, 0.044); put('#d8e8a0', 0, 0.038, 0.018, 0.035, 0.032, 0.03); put(c, 0, 0.092, 0.006, 0.046, 0.029, 0.037); for (const s of [-1, 1]) { put(c, s * 0.026, 0.118, 0.012, 0.0155); put('#fbfbf0', s * 0.027, 0.121, 0.022, 0.0105); put('#111', s * 0.027, 0.121, 0.031, 0.005); put('#4b9130', s * 0.05, 0.02, 0.02, 0.017, 0.016, 0.034); } put('#c94b58', 0, 0.081, 0.041, 0.022, 0.003, 0.004); }
  if (k === 4) { put('#8f8a86', 0, 0.052, -0.006, 0.05, 0.05, 0.052); for (let i = 0; i < 5; i++) put('#6d6864', 0, 0.056, -0.04 + i * 0.017, 0.0515 - Math.abs(i - 2) * 0.004, 0.0505 - Math.abs(i - 2) * 0.004, 0.0035); put('#c9a68c', 0, 0.072, 0.052, 0.025, 0.024, 0.03); put('#c9a68c', 0, 0.064, 0.084, 0.011, 0.011, 0.018); eyes(0.082, 0.07, 0.015, 0.005); for (const s of [-1, 1]) { put('#c9a68c', s * 0.018, 0.103, 0.044, 0.008, 0.019, 0.006); put('#c9a68c', s * 0.032, 0.012, 0.03, 0.013, 0.012, 0.017); } }
  if (k === 5) { const c = '#ea93ac'; put(c, 0, 0.066, 0, 0.041, 0.064, 0.041, -0.15); put('#fbd9e2', 0, 0.056, 0.016, 0.028, 0.046, 0.029, -0.15); put(c, 0, 0.116, 0.036, 0.011, 0.0095, 0.031); put(c, 0, 0.066, -0.046, 0.006, 0.02, 0.018); eyes(0.128, 0.028, 0.024); for (const s of [-1, 1]) { put(c, s * 0.047, 0.066, 0.01, 0.008, 0.028, 0.016, 0, s * 0.75); put(c, s * 0.024, 0.008, 0.012, 0.026, 0.007, 0.018); } }
  const g = mergeGeometries(l, false)!; l.forEach((q) => q.dispose()); S.dispose(); return g.scale(1.15, 1.15, 1.15);
}
export interface Pet { k: number; m: THREE.Mesh; x: number; z: number }
/** Meia largura da área em que a garra anda; o buraco do prêmio fica no canto da frente, à esquerda de quem joga. */
export const CLAW = { half: 0.24, hole: { x: -0.23, z: 0.23 }, floor: 0.86, top: 1.52 };
export class Garra {
  group = new THREE.Group(); pets: Pet[] = []; pos: THREE.Vector3; stand: THREE.Vector3; yaw: number; x = CLAW.hole.x; z = CLAW.hole.z; y = CLAW.top; /** 0 aberta, 1 fechada. */ grip = 0; private head = new THREE.Group(); private cable: THREE.Mesh; private bridge: THREE.Mesh; private prongs: THREE.Group[] = []; private geos: THREE.BufferGeometry[] = []; private bulbs: THREE.Mesh; private bulbM: THREE.MeshBasicMaterial; private seed = 5;
  constructor(x: number, z: number, yaw: number) {
    const b = new Builder(), red = std({ color: '#c0302b', roughness: 0.4 }), cream = std({ color: '#f1e6c8', roughness: 0.5 }), dark = std({ color: '#1c1d21', roughness: 0.6 }), chrome = std({ color: '#c9ced1', metalness: 0.9, roughness: 0.25 }), felt = std({ color: '#2f6f9f', roughness: 1 });
    b.box(red, [0.78, 0.8, 0.78], [0, 0.42, 0], [0, 0, 0], 0.02); b.box(dark, [0.72, 0.05, 0.72], [0, 0.025, 0]); b.box(red, [0.8, 0.24, 0.8], [0, 1.8, 0], [0, 0, 0], 0.02); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(chrome, [0.028, 0.86, 0.028], [sx * 0.375, 1.25, sz * 0.375]);
    b.box(felt, [0.72, 0.02, 0.72], [0, CLAW.floor - 0.03, 0]); { const h = CLAW.hole; b.box(dark, [0.15, 0.012, 0.15], [h.x - 0.02, CLAW.floor - 0.016, h.z + 0.02]); for (const [px, pz, w, d] of [[h.x + 0.062, h.z + 0.02, 0.008, 0.16], [h.x - 0.02, h.z - 0.062, 0.16, 0.008]]) b.box(std({ color: '#d7e6ea', transparent: true, opacity: 0.4 }), [w, 0.13, d], [px, CLAW.floor + 0.045, pz]); }
    b.box(cream, [0.8, 0.1, 0.12], [0, 0.82, 0.42], [0.35, 0, 0], 0.015); b.cyl(chrome, 0.008, 0.008, 0.09, [-0.14, 0.91, 0.43], [0.2, 0, 0], 10); b.add(std({ color: '#e8b31a', roughness: 0.3 }), new THREE.SphereGeometry(0.022, 16, 12), [-0.14, 0.955, 0.44]); b.cyl(std({ color: '#2f9a4a', roughness: 0.4 }), 0.026, 0.028, 0.022, [0.12, 0.885, 0.432], [0.35, 0, 0], 20); b.box(dark, [0.24, 0.2, 0.02], [CLAW.hole.x + 0.02, 0.4, 0.39], [0, 0, 0], 0.01); b.box(chrome, [0.26, 0.015, 0.03], [CLAW.hole.x + 0.02, 0.51, 0.395]);
    const sign = tex(canvas(512, 144, (c) => { c.fillStyle = '#f1e6c8'; c.fillRect(0, 0, 512, 144); c.fillStyle = '#c0302b'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '74px Bevan, serif'; c.fillText('PEGA BICHO', 256, 78, 470); }), null); for (const [px, pz, r] of [[0, 0.402, 0], [0.402, 0, Math.PI / 2], [-0.402, 0, -Math.PI / 2]] as const) b.add(new THREE.MeshBasicMaterial({ map: sign }), new THREE.PlaneGeometry(0.64, 0.18), [px, 1.8, pz], [0, r, 0] as V3);
    b.add(std({ color: '#c0302b' }), new THREE.PlaneGeometry(0.74, 0.86), [0, 1.25, -0.386]); this.group.add(b.build());
    const glass = new THREE.MeshStandardMaterial({ color: '#cfe4ee', transparent: true, opacity: 0.09, roughness: 0.03, envMapIntensity: 1.4, depthWrite: false, side: THREE.DoubleSide }), gl = new THREE.Mesh(mergeGeometries([new THREE.PlaneGeometry(0.74, 0.86).translate(0, 1.25, 0.386), new THREE.PlaneGeometry(0.74, 0.86).rotateY(Math.PI / 2).translate(0.386, 1.25, 0), new THREE.PlaneGeometry(0.74, 0.86).rotateY(-Math.PI / 2).translate(-0.386, 1.25, 0)])!, glass); gl.renderOrder = 4; this.group.add(gl);
    this.bulbM = new THREE.MeshBasicMaterial({ color: '#ffe9a8' }); const bl: THREE.BufferGeometry[] = []; for (let i = 0; i < 9; i++) for (const y of [1.905, 1.695]) bl.push(new THREE.SphereGeometry(0.009, 8, 6).translate(-0.34 + i * 0.085, y, 0.405)); this.bulbs = new THREE.Mesh(mergeGeometries(bl)!, this.bulbM); const tube = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.015, 0.03).translate(0, 1.672, 0.33), new THREE.MeshBasicMaterial({ color: '#fff6e0' })); this.group.add(this.bulbs, tube);
    // ponte, cabo e a garra de três dedos
    this.bridge = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.022, 0.03), chrome); this.bridge.position.y = 1.65; this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 1, 6).translate(0, 0.5, 0), dark); const body = new Builder(); body.cyl(chrome, 0.024, 0.03, 0.05, [0, 0.03, 0], [0, 0, 0], 18); body.cyl(red, 0.014, 0.014, 0.02, [0, 0.063, 0], [0, 0, 0], 14); this.head.add(body.build());
    for (let i = 0; i < 3; i++) { const g = new THREE.Group(), p = new Builder(); p.box(chrome, [0.01, 0.075, 0.006], [0, -0.03, 0.021], [-0.6, 0, 0]); p.box(chrome, [0.01, 0.06, 0.006], [0, -0.084, 0.03], [0.42, 0, 0]); g.add(p.build()); g.position.set(Math.sin(i * 2.0944) * 0.02, 0.012, Math.cos(i * 2.0944) * 0.02); g.rotation.order = 'YXZ'; g.rotation.y = i * 2.0944; this.prongs.push(g); this.head.add(g); } this.group.add(this.bridge, this.cable, this.head);
    this.group.position.set(x, 0, z); this.group.rotation.y = yaw; this.yaw = yaw; this.pos = V(x, 1.2, z); this.stand = V(x + Math.sin(yaw) * 0.8, 0, z + Math.cos(yaw) * 0.8); this.geos = PETS.map((_, k) => petGeo(k)); this.stock(); this.pose(0);
  }
  /** Enche a máquina: bichos espalhados, sem ficar um dentro do outro. */
  stock() { for (const p of this.pets) p.m.removeFromParent(); this.pets = []; const r = rng(this.seed++); for (let t = 0; t < 400 && this.pets.length < 11; t++) this.lay(Math.floor(r() * PETS.length), (r() - 0.5) * 0.52, (r() - 0.5) * 0.52, r() * 6.28); }
  private lay(k: number, x: number, z: number, yaw: number) { if ((x < CLAW.hole.x + 0.13 && z > CLAW.hole.z - 0.13) || this.pets.some((p) => Math.hypot(p.x - x, p.z - z) < 0.118)) return; const m = new THREE.Mesh(this.geos[k], petMat); m.position.set(x, CLAW.floor - 0.02, z); m.rotation.y = yaw; this.group.add(m); this.pets.push({ k, m, x, z }); }
  pose(t: number, on = false) { this.bridge.position.z = this.z; this.cable.position.set(this.x, this.y + 0.05, this.z); this.cable.scale.y = Math.max(0.01, 1.65 - this.y - 0.05); this.head.position.set(this.x, this.y, this.z); this.head.rotation.z = Math.sin(t * 4) * (on ? 0.03 : 0); for (const p of this.prongs) p.rotation.x = -0.75 + this.grip * 0.72; this.bulbM.color.set(Math.floor(t * (on ? 6 : 1.5)) % 2 ? '#ffe9a8' : '#ffb23e'); }
  dispose() { for (const g of this.geos) if (!this.pets.some((p) => p.m.geometry === g)) g.dispose(); }
}

/** Monta os três móveis e avisa o salão onde não dá para andar. */
export function furnish(room: Room): Moveis {
  const S = SPOTS[room.id] ?? SPOTS[0], solid = (x: number, z: number, yaw: number, w: number, d: number) => { const q = Math.abs(Math.sin(yaw)) > 0.5, a = q ? d : w, c = q ? w : d; room.boxes.push({ x0: x - a / 2, x1: x + a / 2, z0: z - c / 2, z1: z + c / 2 }); }, shade = tex(canvas(64, 64, (c) => { const g = c.createRadialGradient(32, 32, 6, 32, 32, 32); g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, 64, 64); }), null);
  const under = ([x, z, yaw]: Spot, w: number, d: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false })); m.position.set(x, 0.006, z); m.rotation.y = yaw; m.renderOrder = 1; room.group.add(m); };
  const quadro = new Quadro(...S.quadro), garra = new Garra(...S.garra), [x, z, yaw] = S.bar, b = new Builder(), wood = std({ color: '#7a4a26', roughness: 0.7 }), iron = std({ color: '#24262a', roughness: 0.5 }), steel = std({ color: '#b9bfc3', metalness: 0.85, roughness: 0.28 }), red = std({ color: '#b3261f', roughness: 0.4 }), cloth = std({ color: '#e9e2cf', roughness: 1 });
  for (const y of [0.9, 0.42]) b.box(wood, [0.82, 0.03, 0.42], [0, y, 0], [0, 0, 0], 0.006); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.box(iron, [0.024, 0.86, 0.024], [sx * 0.38, 0.47, sz * 0.18]); b.cyl(iron, 0.035, 0.035, 0.02, [sx * 0.38, 0.035, sz * 0.18], [0, 0, Math.PI / 2], 16); } b.cyl(steel, 0.01, 0.01, 0.42, [0.47, 0.98, 0], [Math.PI / 2, 0, 0], 10); for (const s of [-1, 1]) b.cyl(steel, 0.008, 0.008, 0.1, [0.44, 0.94, s * 0.19], [0, 0, -0.9], 8);
  // garrafa térmica, açucareiro, pano de prato e engradado embaixo
  b.lathe(red, [[0, 0], [0.066, 0], [0.068, 0.02], [0.068, 0.2], [0.05, 0.24], [0.042, 0.25], [0, 0.25]], [-0.27, 0.915, -0.05], 26); b.lathe(steel, [[0.069, 0.03], [0.07, 0.035], [0.07, 0.05], [0.069, 0.055]], [-0.27, 0.915, -0.05], 26); b.cyl(iron, 0.036, 0.044, 0.05, [-0.27, 1.185, -0.05], [0, 0, 0], 20); b.box(iron, [0.022, 0.018, 0.05], [-0.27, 1.17, 0.01], [0.3, 0, 0], 0.004); b.add(iron, new THREE.TorusGeometry(0.045, 0.009, 8, 20, Math.PI).rotateZ(-Math.PI / 2), [-0.205, 1.05, -0.05]);
  b.lathe(steel, [[0, 0], [0.036, 0], [0.04, 0.05], [0.036, 0.075], [0.01, 0.085], [0, 0.085]], [-0.13, 0.915, -0.12], 20); b.box(cloth, [0.2, 0.012, 0.13], [0.05, 0.922, 0.13], [0, 0.2, 0], 0.004); const crate = std({ color: '#c99a1c', roughness: 0.6 }); for (const s of [-1, 1]) { b.box(crate, [0.44, 0.2, 0.015], [0, 0.54, s * 0.15]); b.box(crate, [0.015, 0.2, 0.3], [s * 0.22, 0.54, 0]); } b.box(crate, [0.44, 0.012, 0.3], [0, 0.445, 0]);
  const cart = new THREE.Group(); cart.add(b.build()); const cup = (k: number, px: number, py: number, pz: number, f = 0, flip = false) => { const v = makeVessel(k); v.userData.level(f); v.position.set(px, py + (flip ? 0.098 : 0), pz); if (flip) v.rotation.x = Math.PI; else v.rotation.y = px * 9; cart.add(v); };
  for (let i = 0; i < 6; i++) cup(1, 0.13 + (i % 3) * 0.085, 0.916, -0.13 + Math.floor(i / 3) * 0.085, 0, true); for (let i = 0; i < 3; i++) cup(2, -0.3 + i * 0.1, 0.916, 0.1); cup(0, 0.02, 0.916, -0.1, 1); for (let i = 0; i < 4; i++) cup(0, -0.12 + i * 0.08, 0.452, 0, i % 2);
  cart.position.set(x, 0, z); cart.rotation.y = yaw; room.group.add(cart, quadro.group, garra.group); solid(x, z, yaw, 0.92, 0.46); solid(S.quadro[0], S.quadro[1], S.quadro[2], 1.1, 0.42); solid(S.garra[0], S.garra[1], S.garra[2], 0.84, 0.88); under(S.bar, 1.1, 0.7); under(S.quadro, 1.3, 0.7); under(S.garra, 1.15, 1.15);
  return { bar: { pos: V(x, 1.0, z), stand: V(x + Math.sin(yaw) * 0.56, 0, z + Math.cos(yaw) * 0.56), yaw }, quadro, garra };
}
