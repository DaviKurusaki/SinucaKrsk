/** Salões montados por código. Todos usam a mesma área livre ao redor da mesa. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';
import { Builder, freshRoom, matte as std, type V3 } from './build.ts';
import { canvas, hydraulic, label, plaster, planks, tex, wood } from './tex.ts';
import type { Lamp } from './props.ts';
import { X, Z, ROOM_NAMES, board, bottles, cueRack, snackPlate, frame, frameEdge, fridge, halo, keyLight, lampBody, poster, shell, wallClock, type Box, type Chair, type Common, type Kit, type Room, type Seat } from './salao.ts';
import { foldChair, zumm } from './lugares.ts';
import { partsSeals } from './partsSeals.ts';

export { ROOM_NAMES } from './salao.ts';
export type { BoardData, Box, Fridge, Room, Seat } from './salao.ts';

export function buildRoom(id: number, shadowSize: number, tableTop: number, snooker: boolean): Room {
  freshRoom(); const g = new THREE.Group(), boxes: Box[] = [], seats: Seat[] = [], chairs: Chair[] = [], b = new Builder();
  const common: Common = { id, name: ROOM_NAMES[id], group: g, boxes, seats, chairs, bounds: { x0: -X + 0.25, x1: X - 0.25, z0: -Z + 0.25, z1: Z - 0.25 }, music: new THREE.Vector3(), rack: new THREE.Vector3() };
  const solid = (x: number, z: number, w: number, d: number) => boxes.push({ x0: x - w / 2, x1: x + w / 2, z0: z - d / 2, z1: z + d / 2 });
  const lampLen = snooker ? 1.25 : 0.95, lampY = tableTop + 0.93;
  const lampOf = (half: [number, number], color: string, y: number, tubes: number): Lamp => ({ pos: new THREE.Vector3(0, y, 0), half: new THREE.Vector2(...half), color: new THREE.Color(color), tubes });

  const chair: Kit['chair'] = (make, x, z, yaw) => { const cb = new Builder(); make(cb); const m = cb.build(), box = { x0: x - 0.21, x1: x + 0.21, z0: z - 0.21, z1: z + 0.21 }, seat = { x, y: 0.45, z, yaw }; m.position.set(x, 0, z); m.rotation.y = yaw; g.add(m); boxes.push(box); seats.push(seat); chairs.push({ g: m, x, z, yaw, y: 0.45, home: [x, z, yaw], box, seat }); };
  const made = id === 0 ? ultimaFicha() : id === 1 ? cobertura() : id === 2 ? clube() : (id === 3 ? partsSeals : zumm)({ chair, g, b, boxes, seats, common, solid, lampOf, lampLen, lampY, shadowSize });
  // estes dois só tinham sofá e poltrona presos: ganham duas cadeiras de abrir
  for (const [x, z, yaw] of (id === 1 ? [[4.95, -1.6, -Math.PI / 2], [4.95, 0.6, -Math.PI / 2]] : id === 2 ? [[1.2, -3.95, 0], [1.85, -3.95, 0]] : []) as [number, number, number][]) chair((c) => foldChair(c, std({ color: '#7d4c2a', roughness: 0.6 }), 0, 0, 0), x, z, yaw);
  if (snooker && id !== 3) { made.key.angle = 1.26; made.key.penumbra = 0.55; made.key.intensity *= 1.45; made.key.decay = 1.35; }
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
      for (const s of [-1, 1]) chair((c) => { c.box(yellow, [0.4, 0.02, 0.38], [0, 0.45, 0], [0, 0, 0], 0.008); c.box(yellow, [0.4, 0.2, 0.018], [0, 0.78, -0.2], [-0.12, 0, 0], 0.008); for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) c.cyl(steel, 0.01, 0.01, j < 0 ? 0.86 : 0.45, [i * 0.18, j < 0 ? 0.43 : 0.225, j * 0.17], [0, 0, 0], 8); }, x, z + s * 0.62, s > 0 ? Math.PI : 0);
    };
    cafe(4.55, -1.2, 0); cafe(4.55, 1.5, 0);
    // caixas de cerveja, rádio
    for (let i = 0; i < 3; i++) b.box(i % 2 ? yellow : red, [0.42, 0.28, 0.32], [-4.95, 0.14 + i * 0.285, 3.85], [0, 0.05 * i, 0], 0.012); solid(-4.95, 3.85, 0.5, 0.45);
    b.box(woodM, [0.5, 0.26, 0.2], [0.35, 1.225, -3.55], [0, 0.15, 0], 0.02); b.cyl(dark, 0.075, 0.075, 0.01, [0.24, 1.225, -3.44], [Math.PI / 2, 0, 0], 24); common.music.set(0.35, 1.25, -3.5); snackPlate(b, -0.95, 1.088, -3.42); const snack = { pos: new THREE.Vector3(-0.95, 1.13, -3.42), stand: new THREE.Vector3(-0.95, 0, -2.86) };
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
    return { ...common, snack, fridge: fz.f, table: { cloth: '#1d6b3c', woodDark: '#2a1008', woodLight: '#7d3c1a', metal: '#b08a3a', metalRough: 0.35, legs: 'torneado' }, lamp: lampOf([lampLen, 0.12], '#ffe2b0', lampY, 2), lights: [key, l1, l2, l3, amb], key, board: bd.t, drawBoard: bd.draw, floor: () => 0, clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-1.35, 1.12, Z - 0.03), yaw: Math.PI, w: 0.95, h: 1.95 }, rain: wm.position, exposure: 1.05, update: (t, dt) => { win.uniforms.t.value = t; fan.rotation.y += dt * 4.2; } };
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
    snackPlate(b, -5.02, 1.091, -2.2); const snack = { pos: new THREE.Vector3(-4.95, 1.13, -2.2), stand: new THREE.Vector3(-4.42, 0, -2.2) }; const fz = fridge(-5.05, -3.24, Math.PI / 2, black, 'RESERVA 019', '#15110e', '#c29a52'); g.add(fz.g); solid(-5.05, -3.24, 0.7, 0.72);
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
    return { ...common, snack, fridge: fz.f, table: { cloth: '#1f4f8f', woodDark: '#15110e', woodLight: '#3d3026', metal: '#c29a52', metalRough: 0.36, legs: 'laje' }, lamp: lampOf([lampLen, 0.05], '#fff1da', lampY, 1), lights: [key, l1, l2, l3, amb], key, board: bd.t, drawBoard: bd.draw, floor: () => 0, clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-1.75, 1.12, Z - 0.03), yaw: Math.PI, w: 0.95, h: 1.95 }, exposure: 1.0, update: (t) => { sky.uniforms.t.value = t; } };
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
    b.lathe(brass, [[0, 0], [0.2, 0], [0.2, 0.015], [0.03, 0.04], [0.025, 1.0], [0.08, 1.02]], [-4.75, 0, -3.35], 22); b.cyl(woodM, 0.3, 0.3, 0.03, [-4.75, 1.035, -3.35], [0, 0, 0], 30); solid(-4.75, -3.35, 0.5, 0.5); snackPlate(b, -4.84, 1.051, -3.35); const snack = { pos: new THREE.Vector3(-4.8, 1.09, -3.35), stand: new THREE.Vector3(-4.2, 0, -3.3) }; const fz = fridge(5.05, 2.32, -Math.PI / 2, black, 'MEIA-NOITE', '#ff5a86', '#1a1014'); g.add(fz.g); solid(5.05, 2.32, 0.7, 0.72);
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
    return { ...common, snack, fridge: fz.f, table: { cloth: '#176a55', woodDark: '#120a08', woodLight: '#43200f', metal: '#a8843c', metalRough: 0.3, legs: 'torneio' }, lamp: lampOf([lampLen + 0.15, 0.4], '#fff3e0', lampY + 0.06, 3), lights: [key, nl, l1, l2, amb], key, board: bd.t, drawBoard: bd.draw, floor: (x, z) => (Math.abs(x) < 4.2 ? (z > 3.855 ? 0.36 : z > 2.925 ? 0.18 : 0) : 0), clock: ck.g.position, setClock: ck.set, mirror: { pos: new THREE.Vector3(-X + 0.03, 1.12, 2.45), yaw: Math.PI / 2, w: 0.95, h: 1.95 }, exposure: 1.05,
      update: (t, _dt, streak) => { const k = Math.min(1, streak / 4), p = 0.85 + 0.15 * Math.sin(t * (1.2 + k * 3)); col.setHSL((0.955 + k * 0.17) % 1, 1, 0.62).multiplyScalar(p); neonM.color.copy(col); nl.color.copy(col); nl.intensity = 9 * p * (1 + k * 0.6); } };
  }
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
