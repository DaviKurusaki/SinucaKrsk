/** Louça do salão: garrafa, copo americano, xícara, lata e garrafinha; mais cacos, manchas e poças. */
import * as THREE from 'three';
import { rng } from '@krsk/physics';
import { matte as std } from './build.ts';
import { canvas, tex } from './tex.ts';
import { BOTTLE, bottleGeo, beerLabel } from './props.ts';

/** Medidas por tipo de bebida, na ordem de `DRINKS`: altura, raio, altura da pegada e se quebra ao cair. */
export const VESSELS = [{ h: BOTTLE.h, r: BOTTLE.r, grip: BOTTLE.grip, glass: true, liquid: '#c9780f' }, { h: 0.098, r: 0.034, grip: 0.046, glass: true, liquid: '#d9921c' }, { h: 0.072, r: 0.038, grip: 0.034, glass: true, liquid: '#24130a' }, { h: 0.122, r: 0.033, grip: 0.06, glass: false, liquid: '#b86a1c' }, { h: 0.205, r: 0.0315, grip: 0.075, glass: false, liquid: '#a9c6d4' }] as const;
type P = [number, number][];
const lathe = (p: P, n = 22) => new THREE.LatheGeometry(p.map((q) => new THREE.Vector2(...q)), n);
interface Part { geo: THREE.BufferGeometry; mat: THREE.Material; liquid?: boolean; order?: number }
/** Copo americano: dez gomos retos embaixo e boca lisa. */
function fluted() { const g = lathe([[0, 0.004], [0.025, 0.004], [0.032, 0.095], [0.034, 0.098], [0.0345, 0.096], [0.0335, 0.07], [0.029, 0.01], [0.027, 0], [0, 0]], 40), q = g.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i), r = Math.hypot(x, z), a = Math.atan2(z, x); if (y > 0.003 && y < 0.074 && r > 0.026) { const k = 1 - 0.055 * Math.abs(Math.cos(a * 5)); q.setX(i, x * k); q.setZ(i, z * k); } } g.computeVertexNormals(); return g; }
const can = () => tex(canvas(512, 256, (c) => { const g = c.createLinearGradient(0, 0, 0, 256); g.addColorStop(0, '#1f8a3f'); g.addColorStop(1, '#0f5a2a'); c.fillStyle = g; c.fillRect(0, 0, 512, 256); c.textAlign = 'center'; c.textBaseline = 'middle'; for (const x of [128, 384]) { c.fillStyle = '#c4241f'; c.beginPath(); c.ellipse(x, 120, 84, 48, -0.12, 0, 7); c.fill(); c.fillStyle = '#fff6da'; c.font = '46px Bevan, serif'; c.fillText('Tucano', x, 122, 150); c.fillStyle = '#ffd34a'; c.font = '700 22px "Barlow Semi Condensed"'; c.fillText('GUARANÁ DA CASA', x, 200); } }), [1, 1]);
const water = () => tex(canvas(512, 96, (c) => { c.fillStyle = '#e8f3fa'; c.fillRect(0, 0, 512, 96); c.fillStyle = '#2b7fc0'; c.fillRect(0, 70, 512, 26); c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 40px "Barlow Semi Condensed"'; for (const x of [128, 384]) c.fillText('ÁGUA MINERAL', x, 38); }), [1, 1]);
/** O líquido é um cilindro de altura 1, esticado conforme o nível. Nas garrafas ele afina junto com o ombro e o gargalo; sem isso, a cerveja cheia furava o vidro. */
const fill = (r: number, tall = false) => new THREE.CylinderGeometry(r, r, 1, 18, tall ? 22 : 1).translate(0, 0.5, 0);
/** Raio por dentro do vidro em alturas crescentes, a partir da base da garrafa. */
const INSIDE: Record<number, [number, number][]> = { 0: [[0, 0.0262], [0.007, 0.0288], [0.122, 0.0288], [0.146, 0.0248], [0.168, 0.0146], [0.19, 0.0108], [0.23, 0.0104]], 4: [[0, 0.0262], [0.008, 0.0298], [0.05, 0.0284], [0.06, 0.0298], [0.13, 0.0298], [0.158, 0.0243], [0.178, 0.0118], [0.2, 0.0118]] };
function follow(m: THREE.Material, k: number) {
  const p = INSIDE[k]; if (!p) return m; const steps = p.slice(1).map(([y, r], i) => `r=mix(r,${r.toFixed(5)},clamp((y-${p[i][0].toFixed(4)})/${(y - p[i][0]).toFixed(4)},0.,1.));`).join(''); m.customProgramCacheKey = () => 'gole' + k;
  m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
{float sy=length(modelMatrix[1].xyz);
#ifdef USE_INSTANCING
sy=length(instanceMatrix[1].xyz);
#endif
float y=position.y*sy+${LEVEL[k].y.toFixed(4)},r=${p[0][1].toFixed(5)};${steps}transformed.xz*=r/${LEVEL[k].r.toFixed(5)};}`); }; return m;
}
const LEVEL = [{ r: 0.0282, y: 0.005, h: 0.178 }, { r: 0.0258, y: 0.006, h: 0.078 }, { r: 0.031, y: 0.008, h: 0.052 }, { r: 0.001, y: 0.01, h: 0.01 }, { r: 0.0295, y: 0.004, h: 0.166 }];
function partsOf(k: number): Part[] {
  const clear = (color: string, opacity: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.06, transparent: true, opacity, side: THREE.DoubleSide, envMapIntensity: 1.6, depthWrite: false }), liq: Part = { geo: fill(LEVEL[k].r, k in INSIDE), mat: follow(k in INSIDE ? new THREE.MeshLambertMaterial(k ? { color: VESSELS[k].liquid } : { color: '#a85a0a', emissive: '#5a2c00', emissiveIntensity: 0.3 }) : std({ color: VESSELS[k].liquid, roughness: 0.25, ...(k < 2 && { emissive: '#5a2c00', emissiveIntensity: 0.35 }) }), k), liquid: true };
  if (k === 0) return [liq, { geo: bottleGeo(20), mat: clear('#3d1b06', 0.7), order: 2 }, { geo: new THREE.CylinderGeometry(0.0309, 0.0309, 0.062, 20, 1, true).translate(0, 0.072, 0), mat: std({ map: beerLabel(), roughness: 0.8 }) }];
  if (k === 1) return [liq, { geo: fluted(), mat: clear('#dfeaea', 0.34), order: 2 }];
  if (k === 2) { const white = std({ color: '#f1ede2', roughness: 0.35, side: THREE.DoubleSide }), ring = new THREE.TorusGeometry(0.017, 0.0045, 8, 18).translate(0.045, 0.036, 0); return [liq, { geo: lathe([[0, 0.006], [0.026, 0.006], [0.035, 0.03], [0.038, 0.071], [0.036, 0.072], [0.0405, 0.068], [0.0375, 0.028], [0.027, 0.002], [0, 0]], 28), mat: white }, { geo: ring, mat: white }]; }
  if (k === 3) { const al = std({ color: '#c3c8ca', metalness: 0.85, roughness: 0.28 }); return [{ geo: new THREE.CylinderGeometry(0.033, 0.033, 0.1, 24, 1, true).translate(0, 0.061, 0), mat: std({ map: can(), roughness: 0.35, metalness: 0.3 }) }, { geo: lathe([[0.033, 0.111], [0.0285, 0.121], [0.0275, 0.122], [0.026, 0.119], [0, 0.119]], 24), mat: al }, { geo: lathe([[0, 0.003], [0.026, 0], [0.033, 0.011]], 24), mat: al }, { geo: new THREE.CylinderGeometry(0.008, 0.008, 0.001, 12).scale(1, 1, 1.4).translate(0, 0.1195, 0.013), mat: std({ color: '#1b1b1b' }) }]; }
  return [liq, { geo: lathe([[0, 0], [0.028, 0], [0.0315, 0.008], [0.03, 0.05], [0.0315, 0.06], [0.0315, 0.13], [0.026, 0.158], [0.0135, 0.178], [0.0135, 0.187]], 22), mat: clear('#cfe6f2', 0.36), order: 2 }, { geo: new THREE.CylinderGeometry(0.0318, 0.0318, 0.045, 22, 1, true).translate(0, 0.098, 0), mat: std({ map: water(), roughness: 0.7 }) }, { geo: new THREE.CylinderGeometry(0.0145, 0.0145, 0.018, 18).translate(0, 0.196, 0), mat: std({ color: '#2b7fc0', roughness: 0.5 }) }];
}
const M = new THREE.Matrix4(), M2 = new THREE.Matrix4();
const liquidM = (k: number, f: number) => M2.makeScale(1, Math.max(0.0001, LEVEL[k].h * f), 1).setPosition(0, LEVEL[k].y, 0);
/** Uma peça para a mão ou em queda. `level(f)` ajusta o líquido. */
export function makeVessel(k: number) {
  const g = new THREE.Group(); let liq: THREE.Mesh | null = null; for (const p of partsOf(k)) { const m = new THREE.Mesh(p.geo, p.mat); if (p.order) m.renderOrder = p.order; else m.castShadow = true; if (p.liquid) { liq = m; m.matrixAutoUpdate = false; } g.add(m); }
  // tampinha: só na garrafa que acabou de sair da geladeira
  if (k === 0) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.0145, 0.0158, 0.0085, 21), std({ color: '#c9a53a', roughness: 0.35, metalness: 0.6 })); c.position.y = BOTTLE.h - 0.0015; c.visible = false; g.add(c); g.userData.cap = (on: boolean) => { c.visible = on; }; }
  g.userData.level = (f: number) => { if (liq) { liq.visible = f > 0.01; liq.matrix.copy(liquidM(k, f)); liq.matrixWorldNeedsUpdate = true; } }; return g;
}
export interface Stood { i: number; n: number; f: number; x: number; z: number }
/** Tudo o que está de pé na madeira, numa chamada por peça: dá para encher a mesa sem pesar. */
export class StandSet {
  group = new THREE.Group(); private sets: { k: number; p: Part; m: THREE.InstancedMesh }[] = [];
  private grow(k: number, need: number) { let l = this.sets.filter((s) => s.k === k); if (l.length && l[0].m.instanceMatrix.count >= need) return l; const cap = Math.max(16, need * 2), ps = l.length ? l.map((s) => s.p) : partsOf(k); for (const s of l) { s.m.removeFromParent(); s.m.dispose(); } this.sets = this.sets.filter((s) => s.k !== k); l = ps.map((p) => { const m = new THREE.InstancedMesh(p.geo, p.mat, cap); m.frustumCulled = false; if (p.order) m.renderOrder = p.order; else m.castShadow = true; this.group.add(m); return { k, p, m }; }); this.sets.push(...l); return l; }
  set(items: Iterable<Stood>, y: number) { const by = new Map<number, Stood[]>(); for (const q of items) { const l = by.get(q.n) ?? []; l.push(q); by.set(q.n, l); } for (const s of this.sets) if (!by.has(s.k)) s.m.count = 0; for (const [k, l] of by) for (const s of this.grow(k, l.length)) { l.forEach((q, i) => { M.makeTranslation(q.x, y, q.z); if (s.p.liquid) M.multiply(liquidM(k, q.f)); s.m.setMatrixAt(i, M); }); s.m.count = l.length; s.m.instanceMatrix.needsUpdate = true; } }
}

/** Mancha irregular: miolo escuro, borda marcada e respingos em volta. */
let blot: THREE.Texture | null = null;
const blotTex = () => (blot ??= tex(canvas(256, 256, (c) => { const r = rng(9), path = (R: number, x = 128, y = 128) => { c.beginPath(); for (let i = 0; i <= 40; i++) { const a = (i / 40) * 6.2832, q = R * (1 + 0.13 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 5 + 2.2) + 0.05 * Math.sin(a * 9)); c.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } c.fill(); }; c.filter = 'blur(5px)'; c.fillStyle = 'rgba(255,255,255,.75)'; path(92); c.fillStyle = 'rgba(255,255,255,.55)'; path(80); c.filter = 'blur(2px)'; c.fillStyle = 'rgba(255,255,255,.8)'; for (let i = 0; i < 14; i++) { const a = r() * 6.28, d = 100 + r() * 18; path(2 + r() * 6, 128 + Math.cos(a) * d, 128 + Math.sin(a) * d); } }), null));
export function makeStain(color: string, wet = true) { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.7, 2.7).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, map: blotTex(), transparent: true, opacity: 0.6, roughness: wet ? 0.12 : 0.6, envMapIntensity: 1.2, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 })); m.rotation.y = Math.random() * 6; m.renderOrder = 1; return m; }
/** Cacos espalhados no chão, parados: uma chamada só. */
export function makeShards(k: number, seed: number) {
  const r = rng(seed), n = k === 0 ? 34 : 22, q = new THREE.InstancedMesh(new THREE.TetrahedronGeometry(1), new THREE.MeshStandardMaterial({ color: k === 0 ? '#6a3512' : k === 2 ? '#f1ede2' : '#d5e4e4', roughness: 0.12, transparent: k !== 2, opacity: k === 2 ? 1 : 0.75, envMapIntensity: 1.8 }), n), e = new THREE.Euler();
  for (let i = 0; i < n; i++) { const a = r() * 6.28, d = 0.02 + r() ** 1.4 * 0.42, s = 0.004 + r() * 0.012; M.makeRotationFromEuler(e.set((r() - 0.5) * 0.5, r() * 6, (r() - 0.5) * 0.5)); M.scale(new THREE.Vector3(s * 1.6, s * 0.28, s)); M.setPosition(Math.cos(a) * d, 0.003 + s * 0.1, Math.sin(a) * d); q.setMatrixAt(i, M); } q.castShadow = false; return q;
}
