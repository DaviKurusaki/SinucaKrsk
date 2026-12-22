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
export const CUE_BODIES = [['#2a120a', '#7b3a1c', '#d8c08a'], ['#0f1a14', '#1d4a35', '#c9a14a'], ['#120f1c', '#3a1f52', '#d9d3c4'], ['#111', '#26272b', '#b8322a'], ['#0b0d18', '#1b2a5c', '#ffcf5a']];
export const CUE_WRAPS = ['#1a1715', '#d9cfb8', '#5b1f1c', '#23402f'];
/** Taco com a sola na origem, apontando para +z. O corpo se estende para -z. */
export function makeCue(body = 0, wrap = 0) {
  const g = new THREE.Group(), [d, l, inlay] = CUE_BODIES[body] ?? CUE_BODIES[0];
  const lathe = (pts: [number, number][], m: THREE.Material) => { const q = new THREE.LatheGeometry(pts.map(([r, z]) => new THREE.Vector2(r, z)), 20); q.rotateX(-Math.PI / 2); const k = new THREE.Mesh(q, m); k.castShadow = pts[pts.length - 1][1] - pts[0][1] > 0.2; g.add(k); return k; };
  const maple = wood('#c79a5e', '#ecd0a0', 31, 3), bw = wood(d, l, 41, 4);
  lathe([[0, 0], [0.0045, 0.0004], [0.0062, 0.003], [0.0064, 0.006]], std({ color: '#3f79b5', roughness: 0.95 }));
  lathe([[0.0064, 0.006], [0.0066, 0.03]], std({ color: '#f1ece0', roughness: 0.35 }));
  const mt = tex(maple.map, [3, 1]); mt.rotation = Math.PI / 2; lathe([[0.0066, 0.03], [0.0072, 0.3], [0.0103, 0.735]], std({ map: mt, roughness: 0.38 }));
  lathe([[0.0106, 0.735], [0.0106, 0.755]], std({ color: '#c9ae6a', metalness: 0.9, roughness: 0.25 }));
  const map = canvas(256, 512, (c) => { c.drawImage(bw.map, 0, 0, 256, 512); c.fillStyle = inlay; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 64 + 10, 0); c.lineTo(i * 64 + 32, 330); c.lineTo(i * 64 + 54, 0); c.closePath(); c.fill(); } c.globalCompositeOperation = 'source-atop'; c.drawImage(bw.map, 0, 0, 0, 0, 0, 0, 1, 1); c.fillStyle = l; for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(i * 64 + 17, 0); c.lineTo(i * 64 + 32, 260); c.lineTo(i * 64 + 47, 0); c.closePath(); c.fill(); } });
  lathe([[0.0106, 0.755], [0.0124, 1.02]], std({ map: tex(map, [1, 1]), roughness: 0.22 }));
  lathe([[0.0126, 1.02], [0.0136, 1.32]], std({ color: CUE_WRAPS[wrap] ?? CUE_WRAPS[0], roughness: 0.85 }));
  lathe([[0.0137, 1.32], [0.0145, CUE_LEN - 0.03]], std({ map: tex(canvas(256, 128, (c) => { c.drawImage(bw.map, 0, 0, 256, 128); c.fillStyle = inlay; for (let i = 0; i < 8; i++) { c.save(); c.translate(i * 32 + 16, 64); c.rotate(0.785); c.fillRect(-7, -7, 14, 14); c.restore(); } }), [1, 1]), roughness: 0.22 }));
  lathe([[0.0145, CUE_LEN - 0.03], [0.0142, CUE_LEN - 0.004], [0, CUE_LEN]], std({ color: '#141312', roughness: 0.8 }));
  return g;
}
/** Descanso mecânico: haste com cruzeta apoiada no pano. Origem no apoio, haste para -z. */
export function makeRest() {
  const g = new THREE.Group(), st = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.011, 1.3, 14).rotateX(Math.PI / 2), std({ color: '#a8743f', roughness: 0.4 })); st.position.set(0, 0.012, -0.66); st.rotation.x = 0.045;
  const br = std({ color: '#c9a14a', metalness: 0.9, roughness: 0.3 }), h = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.004, 8, 24, Math.PI), br), v = new THREE.Mesh(new THREE.TorusGeometry(0.012, 0.0035, 8, 16, Math.PI), br); v.rotation.z = Math.PI; v.position.y = 0.043; h.castShadow = st.castShadow = true;
  g.add(st, h, v); return g;
}
export const makeChalk = () => { const g = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.018, 0.022), std({ color: '#26508a', roughness: 1 })), b = new THREE.Mesh(new THREE.BoxGeometry(0.0225, 0.014, 0.0225), std({ color: '#e8e2d2', roughness: 0.9 })); b.position.y = -0.0035; g.add(a, b); a.castShadow = true; return g; };
