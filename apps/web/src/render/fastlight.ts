/**
 * Luzes de ambiente calculadas por vértice. As luzes pontuais do salão custavam um BRDF completo por pixel cada uma;
 * aqui entram como irradiância difusa somada ao termo indireto. A luminária da mesa continua por pixel, com sombra.
 */
import * as THREE from 'three';
const N = 3, pos = Array.from({ length: N }, () => new THREE.Vector3()), col = Array.from({ length: N }, () => new THREE.Vector3()), dec = Array.from({ length: N }, () => new THREE.Vector2(0, 1));
/** Luz ambiente medida nas seis direções, usada pelos materiais foscos no lugar do reflexo por pixel. */
const amb = Array.from({ length: 6 }, () => new THREE.Vector3());
for (const k of ['standard', 'physical', 'lambert'] as const) Object.assign(THREE.ShaderLib[k].uniforms, { uPLp: { value: pos }, uPLc: { value: col }, uPLd: { value: dec }, uAmb: { value: amb } });
const C = THREE.ShaderChunk as unknown as Record<string, string>;
C.normal_pars_vertex += `
#if defined(STANDARD)||defined(LAMBERT)
uniform vec3 uPLp[${N}];uniform vec3 uPLc[${N}];uniform vec2 uPLd[${N}];uniform vec3 uAmb[6];varying vec3 vPL;
#endif`;
C.normal_pars_fragment += `
#if defined(STANDARD)||defined(LAMBERT)
varying vec3 vPL;
#endif`;
C.fog_vertex += `
#if defined(STANDARD)||defined(LAMBERT)
{vPL=vec3(0.);vec3 plP=(modelMatrix*vec4(transformed,1.)).xyz,plN=inverseTransformDirection(transformedNormal,viewMatrix);
for(int i=0;i<${N};i++){vec3 d=uPLp[i]-plP;float l=max(length(d),.05),a=pow(l,-uPLd[i].y);if(uPLd[i].x>0.){float q=l/uPLd[i].x;q=clamp(1.-q*q*q*q,0.,1.);a*=q*q;}vPL+=uPLc[i]*max(dot(plN,d/l),0.)*a;}
#ifdef LAMBERT
vec3 n2=plN*plN;vPL+=n2.x*(plN.x>0.?uAmb[0]:uAmb[1])+n2.y*(plN.y>0.?uAmb[2]:uAmb[3])+n2.z*(plN.z>0.?uAmb[4]:uAmb[5]);
#endif
}
#endif`;
const key = 'vec3 irradiance = getAmbientLightIrradiance( ambientLightColor );';
if (!C.lights_fragment_begin.includes(key)) throw new Error('fastlight: shader do three mudou');
C.lights_fragment_begin = C.lights_fragment_begin.replace(key, `${key}\n#if defined(STANDARD)||defined(LAMBERT)\nirradiance += vPL;\n#endif`);
/** Copia posição, cor e alcance das luzes. Direcionais viram pontos distantes sem atenuação. */
export function setRoomLights(ls: THREE.Light[]) {
  for (let i = 0; i < N; i++) {
    const l = ls[i]; if (!l?.visible) { col[i].set(0, 0, 0); continue; }
    const p = l as THREE.PointLight; pos[i].copy(l.position); col[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.intensity);
    if (p.isPointLight) dec[i].set(p.distance, p.decay); else { pos[i].multiplyScalar(20); dec[i].set(0, 0); }
  }
}
/** Média de cada face do cubo capturado no salão. */
export function measureAmbient(r: THREE.WebGLRenderer, rt: THREE.WebGLCubeRenderTarget, k: number) {
  const n = rt.width, b = new Uint16Array(n * n * 4), h = THREE.DataUtils.fromHalfFloat;
  for (let f = 0; f < 6; f++) { r.readRenderTargetPixels(rt, 0, 0, n, n, b, f); let x = 0, y = 0, z = 0, c = 0; for (let i = 0; i < b.length; i += 4 * 7) { x += Math.min(4, h(b[i])); y += Math.min(4, h(b[i + 1])); z += Math.min(4, h(b[i + 2])); c++; } amb[f < 2 ? 1 - f : f].set(x, y, z).multiplyScalar((Math.PI * k) / c); }
}
/** Claridade geral do salão, medida na mesma captura. */
export const ambientLevel = () => amb.reduce((a, q) => a + (q.x + q.y + q.z) / 18, 0);
export const clearAmbient = () => amb.forEach((a) => a.set(0, 0, 0));
