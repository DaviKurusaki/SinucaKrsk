import * as THREE from 'three';
import type { BallPos, TableSpec } from '@krsk/physics';
import { ballTex, canvas, tex, wood } from './tex.ts';
import { std } from './build.ts';

/** Retângulo da luminária usado no reflexo analítico das bolas. */
export interface Lamp { pos: THREE.Vector3; half: THREE.Vector2; color: THREE.Color; tubes: number }

function ballMaterial(map: THREE.Texture, lamp: Lamp, cloth: THREE.Color, top: number) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.12, envMapIntensity: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLp: { value: lamp.pos }, uLh: { value: lamp.half }, uLc: { value: lamp.color }, uTb: { value: lamp.tubes }, uCl: { value: cloth }, uTop: { value: top } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <project_vertex>', '#include <project_vertex>\nvWp=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;uniform vec3 uLp,uLc,uCl;uniform vec2 uLh;uniform float uTb,uTop;')
      .replace('#include <opaque_fragment>', `
      vec3 Vw=normalize(vWp-cameraPosition),Nw=normalize(inverseTransformDirection(normal,viewMatrix)),Rw=reflect(Vw,Nw);
      float fr=.045+.955*pow(1.-max(0.,dot(-Vw,Nw)),5.);
      if(Rw.y>.02){float ed=smoothstep(.02,.22,Rw.y);vec3 h=vWp+Rw*((uLp.y-vWp.y)/Rw.y)-uLp;vec2 e=vec2(fwidth(h.x),fwidth(h.z))+.012;
        float mx=smoothstep(uLh.x+e.x,uLh.x-e.x,abs(h.x));float z=h.z/uLh.y;float mz=smoothstep(1.+e.y/uLh.y,1.-e.y/uLh.y,abs(z));
        float tb=uTb>1.?mix(.35,1.,smoothstep(.25,.75,abs(sin(z*1.5708*uTb)))):1.;
        outgoingLight+=uLc*mx*mz*tb*ed*(fr*7.+.12);}
      // tom do pano no hemisfério de baixo e oclusão junto ao contato
      float dn=clamp(-Nw.y,0.,1.);outgoingLight=mix(outgoingLight,outgoingLight*uCl*2.2+uCl*.045,dn*.55);
      outgoingLight*=mix(1.,.34,smoothstep(.55,1.,dn));
      #include <opaque_fragment>`);
  };
  return m;
}

export class Balls3D {
  group = new THREE.Group(); mesh = new Map<number, THREE.Mesh>(); private blobs: THREE.InstancedMesh; private casters: THREE.InstancedMesh; private spec: TableSpec; ghost: THREE.Mesh;
  private pocketed = new Map<number, number>(); tray: THREE.Vector3; private order: number[] = [];
  constructor(spec: TableSpec, lamp: Lamp, clothColor: string, tray: THREE.Vector3, detail = 1) {
    this.spec = spec; this.tray = tray;
    const R = spec.ballRadius, g = new THREE.SphereGeometry(R, detail ? 40 : 20, detail ? 28 : 14), sn = spec.id === 'snooker12', cl = new THREE.Color(clothColor);
    for (let n = 0; n <= (sn ? 12 : 15); n++) { const m = new THREE.Mesh(g, ballMaterial(tex(ballTex(n, sn), null), lamp, cl, spec.height)); m.visible = false; m.quaternion.set(Math.sin(n), Math.cos(n * 2.1), Math.sin(n * 3.3), Math.cos(n)).normalize(); this.mesh.set(n, m); this.group.add(m); }
    const bt = canvas(64, 64, (c) => { const q = c.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(0.35, 'rgba(0,0,0,.5)'); q.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = q; c.fillRect(0, 0, 64, 64); });
    this.blobs = new THREE.InstancedMesh(new THREE.PlaneGeometry(R * 2.9, R * 2.9).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex(bt, null), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), 16);
    this.blobs.frustumCulled = false; this.group.add(this.blobs);
    // Uma única chamada projeta a sombra de todas as bolas.
    this.casters = new THREE.InstancedMesh(new THREE.SphereGeometry(R, 16, 10), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }), 16); this.casters.castShadow = true; this.casters.frustumCulled = false; this.group.add(this.casters);
    this.ghost = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.35, depthWrite: false })); this.ghost.visible = false; this.group.add(this.ghost);
  }
  /** Coloca as bolas no estado informado; as encaçapadas vão para a calha na ordem em que caíram. */
  set(bs: BallPos[]) {
    for (const b of bs) { const m = this.mesh.get(b.n); if (!m) continue; if (b.on) { this.drop(b.n, false); m.visible = true; m.position.set(b.x, this.spec.height + this.spec.ballRadius, b.z); } else if (b.n && !this.pocketed.has(b.n)) this.drop(b.n, true, -9); else if (!b.n) m.visible = false; }
    for (const [n, m] of this.mesh) if (!bs.some((b) => b.n === n)) { m.visible = false; this.drop(n, false); }
    this.sync();
  }
  drop(n: number, on: boolean, delay = 0) { if (on) { if (!this.pocketed.has(n)) { this.pocketed.set(n, performance.now() / 1000 + delay); this.order.push(n); } } else if (this.pocketed.delete(n)) this.order = this.order.filter((q) => q !== n); }
  /** Bolas rolando na calha de retorno. */
  update() {
    const now = performance.now() / 1000, R = this.spec.ballRadius;
    this.order.forEach((n, i) => { if (!n) return; const m = this.mesh.get(n)!, t = now - this.pocketed.get(n)! - 0.55; if (t < 0) { if (t > -0.45) m.visible = false; return; } m.visible = true; const end = this.tray.x + (this.order.length > i ? i : 0) * R * 2.02, from = this.tray.x + 15.5 * R * 2.02, x = Math.max(end, from - t * 0.8 - t * t * 0.25); if (m.position.x !== x) m.rotateZ((m.position.x - x) / R * 0.2); m.position.set(x, this.tray.y, this.tray.z); });
  }
  private tmp = new THREE.Matrix4();
  sync() {
    const M = this.tmp; let i = 0, c = 0; const H = this.spec.height, R = this.spec.ballRadius;
    for (const m of this.mesh.values()) if (m.visible && Math.abs(m.position.y - H - R) < 0.004) this.blobs.setMatrixAt(i++, M.makeTranslation(m.position.x, H + 0.0008, m.position.z));
    for (const m of this.mesh.values()) if (m.visible && m.position.y > H) this.casters.setMatrixAt(c++, M.makeTranslation(m.position.x, m.position.y, m.position.z));
    this.blobs.count = i; this.blobs.instanceMatrix.needsUpdate = true; this.casters.count = c; this.casters.instanceMatrix.needsUpdate = true;
  }
}

export const CUE_LEN = 1.47;
export const CUE_BODIES = [['#2a120a', '#7b3a1c', '#d8c08a'], ['#0f1a14', '#1d4a35', '#c9a14a'], ['#120f1c', '#3a1f52', '#d9d3c4'], ['#111', '#26272b', '#b8322a'], ['#0b0d18', '#1b2a5c', '#ffcf5a'], ['#0d2f3a', '#1c7f92', '#efe8d6'], ['#cfc8b8', '#f1ece0', '#b8923f'], ['#3a1206', '#b5501c', '#15171b']];
export const CUE_WRAPS = ['#1a1715', '#d9cfb8', '#5b1f1c', '#23402f', '#23345c', '#b5501c'];
/** Sola: couro cru quando seca, cor do giz quando coberta. */
const LEATHER = new THREE.Color('#6b4a30');
export function tintTip(cue: THREE.Object3D, level: number, color: string) { const m = cue.userData.tip as THREE.MeshStandardMaterial | undefined; if (m) m.color.set(color).lerp(LEATHER, 1 - Math.min(1, level * 1.6)); }
/** Taco com a sola na origem, apontando para +z. O corpo se estende para -z. */
export function makeCue(body = 0, wrap = 0, text = '', ink = 0) {
  const g = new THREE.Group(), [d, l, inlay] = CUE_BODIES[body] ?? CUE_BODIES[0];
  const lathe = (pts: [number, number][], m: THREE.Material) => { const q = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), 20); q.rotateX(-Math.PI / 2); const k = new THREE.Mesh(q, m); k.castShadow = pts[pts.length - 1][1] - pts[0][1] > 0.2; g.add(k); return k; };
  const maple = wood('#c79a5e', '#ecd0a0', 31, 3), bw = wood(d, l, 41, 4);
  const tip = std({ color: '#3f79b5', roughness: 0.95 }); g.userData.tip = tip; lathe([[0, 0], [0.0045, 0.0004], [0.0062, 0.003], [0.0064, 0.006]], tip);
  lathe([[0.0064, 0.006], [0.0066, 0.03]], std({ color: '#f1ece0', roughness: 0.35 }));
  const mt = tex(maple.map, [3, 1]); mt.rotation = Math.PI / 2; lathe([[0.0066, 0.03], [0.0072, 0.3], [0.0103, 0.735]], std({ map: mt, roughness: 0.38 }));
  lathe([[0.0106, 0.735], [0.0106, 0.755]], std({ color: '#c9ae6a', metalness: 0.9, roughness: 0.25 }));
  const said = ink > 0 && !!text, map = canvas(256, 512, (c) => { c.drawImage(bw.map, 0, 0, 256, 512); if (said) c.setTransform(1, 0, 0, 0.42, 0, 0); c.fillStyle = inlay; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 64 + 10, 0); c.lineTo(i * 64 + 32, 330); c.lineTo(i * 64 + 54, 0); c.closePath(); c.fill(); } c.globalCompositeOperation = 'source-atop'; c.drawImage(bw.map, 0, 0, 0, 0, 0, 0, 1, 1); c.fillStyle = l; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 64 + 17, 0); c.lineTo(i * 64 + 32, 260); c.lineTo(i * 64 + 47, 0); c.closePath(); c.fill(); } c.setTransform(1, 0, 0, 1, 0, 0); });
  lathe([[0.0106, 0.755], [0.0124, 1.02]], std({ map: tex(said ? engraved(map, text, ink) : map, [1, 1]), roughness: 0.22 }));
  lathe([[0.0126, 1.02], [0.0136, 1.32]], std({ color: CUE_WRAPS[wrap] ?? CUE_WRAPS[0], roughness: 0.85 }));
  lathe([[0.0137, 1.32], [0.0145, CUE_LEN - 0.03]], std({ map: tex(canvas(256, 128, (c) => { c.drawImage(bw.map, 0, 0, 256, 128); c.fillStyle = inlay; for (let i = 0; i < 8; i++) { c.save(); c.translate(i * 32 + 16, 64); c.rotate(0.785); c.fillRect(-7, -7, 14, 14); c.restore(); } }), [1, 1]), roughness: 0.22 }));
  lathe([[0.0145, CUE_LEN - 0.03], [0.0142, CUE_LEN - 0.004], [0, CUE_LEN]], std({ color: '#141312', roughness: 0.8 }));
  return g;
}
/** Nome gravado na madeira, ao longo do taco, nos dois lados. O filete claro ou escuro em volta imita o fundo do entalhe. */
function engraved(base: HTMLCanvasElement, text: string, ink: number) {
  const [fill, edge] = [['#e6b84a', '#3a2408'], ['#e4e8ea', '#23282b'], ['#150c06', '#d8b98a']][ink - 1];
  return canvas(1024, 2048, (c) => { c.drawImage(base, 0, 0, 1024, 2048); c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.font = '100px Bevan, serif';
    // 1024 px dão a volta (7,3 cm) e 2048 px cobrem 26,5 cm: a letra é esticada para sair na proporção certa
    const len = c.measureText(text).width, size = Math.min(2.1, 1240 / len); for (const u of [256, 768]) { c.save(); c.translate(u, 1290); c.rotate(Math.PI / 2); c.scale(size, size * 1.81); c.lineWidth = 9; c.strokeStyle = edge; c.strokeText(text, 0, 0); c.fillStyle = fill; c.fillText(text, 0, 0); c.restore(); } });
}
export const CASES: [string, string, string][] = [['#1b1a1c', '#0f0f10', '#8e1f2c'], ['#5b3419', '#3a2010', '#1f4a36'], ['#28406b', '#1a2740', '#d9cfb8'], ['#9aa1a6', '#5b6167', '#17181c']];
/** Estojo rígido de duas partes, com alça. Origem no centro, comprimento em x, tampa que abre para trás. */
export function makeCase(style: number, body = 0, wrap = 0) {
  const g = new THREE.Group(), [out, trim, velvet] = CASES[style - 1] ?? CASES[0], metal = style === 4, L = 0.80, W = 0.105, T = 0.034, sh = new THREE.Shape(), r = 0.03; sh.moveTo(-L / 2 + r, -W / 2); sh.lineTo(L / 2 - r, -W / 2); sh.quadraticCurveTo(L / 2, -W / 2, L / 2, -W / 2 + r); sh.lineTo(L / 2, W / 2 - r); sh.quadraticCurveTo(L / 2, W / 2, L / 2 - r, W / 2); sh.lineTo(-L / 2 + r, W / 2); sh.quadraticCurveTo(-L / 2, W / 2, -L / 2, W / 2 - r); sh.lineTo(-L / 2, -W / 2 + r); sh.quadraticCurveTo(-L / 2, -W / 2, -L / 2 + r, -W / 2);
  const shell = std({ color: out, roughness: metal ? 0.35 : 0.6, metalness: metal ? 0.75 : 0 }), edge = std({ color: trim, roughness: 0.55 }), brass = std({ color: '#c9a14a', metalness: 0.9, roughness: 0.3 }), lin = std({ color: velvet, roughness: 1 }), add = (p: THREE.Object3D, geo: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(x, y, z); q.castShadow = m === shell; p.add(q); return q; };
  const half = () => new THREE.ExtrudeGeometry(sh, { depth: T - 0.006, bevelEnabled: true, bevelSize: 0.004, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 6 }).rotateX(-Math.PI / 2), pad = new THREE.PlaneGeometry(L - 0.03, W - 0.022).rotateX(-Math.PI / 2);
  add(g, half(), shell, 0, -T, 0); add(g, pad, lin, 0, 0.0015, 0); const lid = new THREE.Group(); lid.position.z = -W / 2; g.add(lid); add(lid, half(), shell, 0, 0.0005, W / 2); add(lid, pad.clone().rotateX(Math.PI), lin, 0, -0.001, W / 2);
  for (const x of [-0.24, 0.24]) { add(g, new THREE.BoxGeometry(0.026, 0.02, 0.006), brass, x, -0.008, W / 2 + 0.004); add(lid, new THREE.BoxGeometry(0.022, 0.014, 0.006), brass, x, 0.009, W + 0.004); } for (const x of [-1, 1]) add(g, new THREE.BoxGeometry(0.02, T * 1.6, W + 0.012), edge, x * (L / 2 - 0.03), -T * 0.5 + 0.001, 0);
  const strap = new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.075, -T - 0.002, 0), new THREE.Vector3(0, -T - 0.055, 0), new THREE.Vector3(0.075, -T - 0.002, 0)), 14, 0.006, 6).scale(1, 1, 1.7); add(g, strap, edge);
  // o taco desmontado: as duas metades aparecem com a tampa aberta
  const [d, , inl] = CUE_BODIES[body] ?? CUE_BODIES[0], cue = new THREE.Group(), rod = (a: number, b: number, l: number, col: string, x: number, z: number) => add(cue, new THREE.CylinderGeometry(a, b, l, 12).rotateZ(Math.PI / 2), std({ color: col, roughness: 0.35 }), x, 0.008, z); rod(0.0066, 0.0102, 0.70, '#dcb881', 0, 0.022); rod(0.0108, 0.0124, 0.27, d, -0.21, -0.02); rod(0.0126, 0.0136, 0.28, CUE_WRAPS[wrap] ?? CUE_WRAPS[0], 0.065, -0.02); rod(0.0137, 0.0145, 0.12, inl, 0.265, -0.02); g.add(cue);
  g.userData.set = (open: number, full: boolean) => { lid.rotation.x = -open * 1.95; cue.visible = full && open > 0.02; }; g.userData.set(0, true); return g;
}
/** Descanso mecânico: haste com cruzeta apoiada no pano. Origem no apoio, haste para -z. */
export function makeRest() {
  const g = new THREE.Group(), st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 1.3, 14).rotateX(Math.PI / 2), std({ color: '#a8743f', roughness: 0.4 })); st.position.set(0, 0.012, -0.66); st.rotation.x = 0.045;
  const br = std({ color: '#c9a14a', metalness: 0.9, roughness: 0.3 }), h = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 8, 24, Math.PI), br), v = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0035, 8, 16, Math.PI), br); v.rotation.z = Math.PI; v.position.y = 0.043; h.castShadow = st.castShadow = true;
  g.add(st, h, v); return g;
}
/** Cubo de giz com a cavidade virada para -y, por onde a sola entra. Origem no fundo da cavidade. */
export function makeChalk(color = '#3f79b5') {
  const g = new THREE.Group(), chalk = std({ color, roughness: 1 }), paper = std({ color: new THREE.Color(color).lerp(new THREE.Color('#1c2430'), 0.55), roughness: 0.85 }), S = 0.0225;
  const cup = new THREE.Shape(); cup.moveTo(-S / 2, -S / 2); cup.lineTo(S / 2, -S / 2); cup.lineTo(S / 2, S / 2); cup.lineTo(-S / 2, S / 2); cup.closePath(); const hole = new THREE.Path(); hole.absarc(0, 0, 0.0074, 0, Math.PI * 2, true); cup.holes.push(hole);
  const ring = new THREE.Mesh(new THREE.ExtrudeGeometry(cup, { depth: 0.006, bevelEnabled: false, curveSegments: 14 }).rotateX(Math.PI / 2), chalk), body = new THREE.Mesh(new THREE.BoxGeometry(S, 0.004, S).translate(0, 0.002, 0), chalk), wrap = new THREE.Mesh(new THREE.BoxGeometry(S + 0.0006, 0.013, S + 0.0006).translate(0, 0.0105, 0), paper);
  g.add(ring, body, wrap); g.userData.setColor = (c: string) => { chalk.color.set(c); paper.color.set(c).lerp(new THREE.Color('#1c2430'), 0.55); }; return g;
}
/** Pó que se solta da sola. A animação sai do relógio do gesto, sem estado por partícula. */
export function makeDust() {
  const m = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.0011), new THREE.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0.75, depthWrite: false }), 26), M = new THREE.Matrix4(); m.frustumCulled = false; m.visible = false;
  const f = (n: number) => { const q = Math.sin(n * 91.7) * 43758.5; return q - Math.floor(q); };
  m.userData.set = (t: number, color: string) => { (m.material as THREE.MeshBasicMaterial).color.set(color); for (let i = 0; i < m.count; i++) { const life = 0.9, k = (t + f(i) * life) % life, a = f(i + 50) * 6.28, r = 0.008 + k * (0.012 + 0.03 * f(i + 90)), s = t < k ? 0 : (1 - k / life) * (0.5 + f(i + 20)); m.setMatrixAt(i, M.makeScale(s, s, s).setPosition(Math.cos(a) * r, -0.004 - k * k * 0.16, Math.sin(a) * r)); } m.instanceMatrix.needsUpdate = true; };
  return m;
}

/** Garrafa long neck. Origem na base, boca para +y. */
export const BOTTLE = { h: 0.228, r: 0.0305, grip: 0.075 };
const PROFILE: [number, number][] = [[0, 0], [0.028, 0], [0.0305, 0.006], [0.0305, 0.125], [0.027, 0.146], [0.0165, 0.168], [0.0128, 0.19], [0.0122, 0.215], [0.0142, 0.217], [0.0142, 0.226], [0.0112, 0.228]];
export const bottleGeo = (seg = 20) => new THREE.LatheGeometry(PROFILE.map((q) => new THREE.Vector2(...q)), seg);
export const beerLabel = () => tex(canvas(512, 128, (c) => { c.fillStyle = '#efe3c2'; c.fillRect(0, 0, 512, 128); c.fillStyle = '#a3231d'; c.fillRect(0, 0, 512, 16); c.fillRect(0, 112, 512, 16); c.textAlign = 'center'; c.textBaseline = 'middle'; for (const x of [128, 384]) { c.fillStyle = '#a3231d'; c.font = '50px Bevan, serif'; c.fillText('KRSK', x, 56); c.fillStyle = '#2a1a10'; c.font = '600 20px "Barlow Semi Condensed"'; c.fillText('CERVEJA DA CASA', x, 94); } }), [1, 1]);

/** O que vai à mão além da garrafa: coxinha e espetinho. Origem na pegada, eixo do objeto em +y. */
export type Prop = 'petisco' | 'espeto';
export function makeFood() {
  const g = new THREE.Group(), gold = std({ color: '#c07a2c', roughness: 0.8 }), wood_ = std({ color: '#c9a36a', roughness: 0.9 }), meat = std({ color: '#6b3517', roughness: 0.6 }), mk = (geo: THREE.BufferGeometry, m: THREE.Material, y = 0) => { const q = new THREE.Mesh(geo, m); q.position.y = y; q.castShadow = true; return q; };
  const parts: Record<Prop, THREE.Group> = { petisco: new THREE.Group(), espeto: new THREE.Group() };
  parts.petisco.add(mk(new THREE.SphereGeometry(0.024, 16, 12), gold), mk(new THREE.ConeGeometry(0.0225, 0.045, 16), gold, 0.026));
  parts.espeto.add(mk(new THREE.CylinderGeometry(0.0028, 0.0028, 0.36, 6), wood_, 0.13)); for (let i = 0; i < 4; i++) { const m = mk(new THREE.BoxGeometry(0.036, 0.036, 0.036), meat, 0.12 + i * 0.043); m.rotation.y = i * 0.7; parts.espeto.add(m); }
  g.add(parts.petisco, parts.espeto); g.userData.show = (k: Prop) => { for (const [n, q] of Object.entries(parts)) q.visible = n === k; }; return g;
}
