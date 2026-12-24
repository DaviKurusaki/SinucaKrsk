/** Pessoas realistas: malha com expressões do Microsoft Rocketbox (MIT), já nas medidas do esqueleto do jogo. Carregadas só quando alguém as usa. */
import * as THREE from 'three';
import { GFX } from './build.ts';
import { noiseField, normalFrom, tex } from './tex.ts';

type V = THREE.Vector3;
export interface Rig { names: string[]; parent: number[]; rest: V[]; restQ: THREE.Quaternion[]; idx: Record<string, number> }
/** `fio`: cabelo modelado mecha a mecha. `metal`: brinco, corrente e piercing. */
interface Part { k: 'head' | 'body' | 'opacity' | 'fio' | 'metal'; geo: THREE.BufferGeometry; /** Quantas mechas entram no perfil econômico. */ few?: number }
export interface Pessoa { rig: Rig; parts: Part[]; skin: THREE.Color; map: Record<string, THREE.Texture> }
export const GENTE = ['Rafa', 'Bruno', 'Léo', 'Caio', 'Seu Jorge', 'Vini', 'Marcos', 'Guto', 'Samuel', 'Alê', 'Fábio', 'Careca', 'Murilo', 'Tião', 'Bia', 'Carol', 'Dani', 'Lívia', 'Manu', 'Nanda', 'Paula', 'Tati'];
/** Da 15 em diante são mulheres; o corpo de origem é mais baixo. */
export const WOMEN = 15;
/** 23 a 25 são o Davi, o José e o Thomas, só dos bots: ficam fora da escolha, do sorteio e do que a rede aceita. */

const PARENT = (n: string): string | null => { const s = /[LR]$/.test(n) ? n.slice(-1) : '', b = s ? n.slice(0, -1) : n; if (!s) return ({ hips: null, spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck' } as Record<string, string | null>)[n]; if (/^f\d/.test(b)) return b[2] === 'a' ? 'hand' + s : `${b.slice(0, 2)}${b[2] === 'b' ? 'a' : 'b'}${s}`; return ({ clav: 'chest', uarm: 'clav' + s, farm: 'uarm' + s, hand: 'farm' + s, tw: 'farm' + s, thigh: 'hips', shin: 'thigh' + s, foot: 'shin' + s, toe: 'foot' + s, eye: 'head' } as Record<string, string>)[b]; };

interface Raw { pos: Float32Array; nor: Float32Array; uv: Float32Array; j: Uint8Array; w: Float32Array; ao: Float32Array; eye: Float32Array; idx: ArrayLike<number>; morph: Record<string, Float32Array> }
const keyOf = (p: Float32Array, i: number) => `${Math.round(p[i * 3] * 8000)},${Math.round(p[i * 3 + 1] * 8000)},${Math.round(p[i * 3 + 2] * 8000)}`;
/** Divide cada triângulo em quatro e arredonda pela curvatura das normais: some o recorte de poucos polígonos sem mudar o desenho. */
function refine(r: Raw, smooth: Map<string, V>): Raw {
  const n0 = r.pos.length / 3, edge = new Map<number, number>(), pairs: [number, number][] = [], T = r.idx.length / 3, out = new Uint32Array(T * 12); const mid = (a: number, b: number) => { const k = a < b ? a * 65536 + b : b * 65536 + a; let m = edge.get(k); if (m === undefined) { m = n0 + pairs.length; edge.set(k, m); pairs.push([a, b]); } return m; };
  for (let t = 0; t < T; t++) { const a = r.idx[t * 3], b = r.idx[t * 3 + 1], c = r.idx[t * 3 + 2], x = mid(a, b), y = mid(b, c), z = mid(c, a); out.set([a, x, z, x, b, y, z, y, c, x, y, z], t * 12); }
  const N = n0 + pairs.length, grow = (a: Float32Array, k: number) => { const o = new Float32Array(N * k); o.set(a); pairs.forEach(([p, q], i) => { for (let c = 0; c < k; c++) o[(n0 + i) * k + c] = (a[p * k + c] + a[q * k + c]) / 2; }); return o; };
  const pos = grow(r.pos, 3), nor = grow(r.nor, 3), j = new Uint8Array(N * 4), w = new Float32Array(N * 4); j.set(r.j); w.set(r.w); const m = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
  pairs.forEach(([p, s], i) => {
    const k = n0 + i, na = smooth.get(keyOf(r.pos, p))!, nb = smooth.get(keyOf(r.pos, s))!; m.fromArray(pos, k * 3); a.fromArray(r.pos, p * 3); b.fromArray(r.pos, s * 3); const d = na.dot(nb);
    if (d > 0.1) { const f = 0.62 * Math.min(1, (d - 0.1) / 0.3), ka = q.copy(m).sub(a).dot(na), kb = q.copy(m).sub(b).dot(nb); m.addScaledVector(na, (-ka * f) / 2).addScaledVector(nb, (-kb * f) / 2).toArray(pos, k * 3); }
    q.fromArray(nor, k * 3).normalize().toArray(nor, k * 3); const acc = new Map<number, number>(); for (const v of [p, s]) for (let c = 0; c < 4; c++) if (r.w[v * 4 + c]) acc.set(r.j[v * 4 + c], (acc.get(r.j[v * 4 + c]) ?? 0) + r.w[v * 4 + c]); const top = [...acc].sort((x, y) => y[1] - x[1]).slice(0, 4), sum = top.reduce((x, y) => x + y[1], 0); top.forEach(([bone, wt], c) => { j[k * 4 + c] = bone; w[k * 4 + c] = wt / sum; });
  });
  const morph: Record<string, Float32Array> = {}; for (const k in r.morph) morph[k] = grow(r.morph[k], 3); return { pos, nor, uv: grow(r.uv, 2), j, w, ao: grow(r.ao, 1), eye: grow(r.eye, 1), idx: out, morph };
}
/** Ordem fixa das expressões, igual em todas as malhas. */
export const FACE = ['piscaL', 'piscaR', 'boca', 'aa', 'oh', 'ih', 'sorriso', 'bravo', 'susto', 'bico', 'triste', 'olho'] as const;
export type Face = (typeof FACE)[number];

async function image(url: string, half: boolean, srgb: boolean) {
  const r = await fetch(url); if (!r.ok) throw new Error(url); const b = await r.blob(), o: ImageBitmapOptions = { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }; let m = await createImageBitmap(b, o); if (half && m.width > 1024) { const s = await createImageBitmap(b, { ...o, resizeWidth: 1024, resizeHeight: Math.round((1024 * m.height) / m.width), resizeQuality: 'high' }); m.close(); m = s; }
  const t = new THREE.Texture(m as unknown as HTMLImageElement); t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = GFX.detail ? 8 : 2; t.needsUpdate = true; return t;
}
const done = new Map<number, Pessoa>(), going = new Map<number, Promise<Pessoa | null>>();
export const personNow = (id: number) => done.get(id) ?? null;
export function loadPerson(id: number): Promise<Pessoa | null> {
  let p = going.get(id); if (p) return p; p = fetchPerson(id).then((q) => { done.set(id, q); return q; }).catch(() => { going.delete(id); return null; }); going.set(id, p); return p;
}
async function fetchPerson(id: number): Promise<Pessoa> {
  const base = `/modelos/pessoas/${id}`, r = await fetch(base + '.bin'); if (!r.ok || !r.body) throw new Error('sem modelo'); const buf = await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(), jl = new DataView(buf).getUint32(0, true), M = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, jl))) as { bones: string[]; rest: Record<string, number[]>; pele: number[]; parts: { k: Part['k']; few?: number; nv: number; ni: number; p: number; n: number; u: number; j: number; w: number; a: number; i: number; m: Record<string, [number, number, number]> }[] }, B = 4 + jl;
  const eyes = [M.bones.indexOf('eyeL'), M.bones.indexOf('eyeR')], raws = M.parts.map((q): Raw => {
    const f = (a: ArrayLike<number>, k: number) => Float32Array.from(a, (x) => x / k), j = new Uint8Array(buf, B + q.j, q.nv * 4).slice(), w = f(new Uint8Array(buf, B + q.w, q.nv * 4), 255), eye = new Float32Array(q.nv), morph: Record<string, Float32Array> = {}; for (let i = 0; i < q.nv; i++) for (let c = 0; c < 4; c++) if (eyes.includes(j[i * 4 + c])) eye[i] += w[i * 4 + c];
    for (const k in q.m) { const [n, a, b] = q.m[k], ix = new Uint16Array(buf, B + a, n), d = new Int16Array(buf, B + b, n * 3), o = new Float32Array(q.nv * 3); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) o[ix[i] * 3 + c] = d[i * 3 + c] / 30000; morph[k] = o; }
    return { pos: f(new Int16Array(buf, B + q.p, q.nv * 3), 16000), nor: f(new Int8Array(buf, B + q.n, q.nv * 3), 127), uv: f(new Int16Array(buf, B + q.u, q.nv * 2), 20000), j, w, ao: f(new Uint8Array(buf, B + q.a, q.nv), 255), eye, idx: new Uint16Array(buf, B + q.i, q.ni), morph };
  });
  // normal lisa por posição, somada entre rosto e corpo para a emenda do pescoço não abrir
  const smooth = new Map<string, V>(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(); for (const [n, q] of raws.entries()) if (M.parts[n].k === 'head' || M.parts[n].k === 'body') for (let t = 0; t < q.idx.length; t += 3) { const I = [q.idx[t], q.idx[t + 1], q.idx[t + 2]]; a.fromArray(q.pos, I[0] * 3); b.fromArray(q.pos, I[1] * 3).sub(a); c.fromArray(q.pos, I[2] * 3).sub(a); b.cross(c); for (const i of I) { const k = keyOf(q.pos, i), s = smooth.get(k); if (s) s.add(b); else smooth.set(k, b.clone()); } } for (const s of smooth.values()) s.normalize();
  const parts = M.parts.map((q, i): Part => {
    // mechas: iluminadas como o volume do cabelo, não como folhas soltas
    if (q.k === 'opacity') { const r = raws[i], h = new THREE.Vector3(0, 1.64, -0.01); for (let v = 0; v < q.nv; v++) { a.fromArray(r.pos, v * 3).sub(h).normalize(); b.fromArray(r.nor, v * 3).multiplyScalar(0.25).add(a).normalize().toArray(r.nor, v * 3); r.ao[v] = Math.max(0.8, r.ao[v]); } }
    const g = new THREE.BufferGeometry(), d = (q.k === 'head' || q.k === 'body') && GFX.detail ? refine(raws[i], smooth) : raws[i], A = (n: string, x: THREE.TypedArray, k: number, norm = false) => g.setAttribute(n, new THREE.BufferAttribute(x, k, norm)); A('position', d.pos, 3); A('normal', d.nor, 3); A('uv', d.uv, 2); A('skinIndex', d.j, 4); A('skinWeight', d.w, 4); A('aO', d.ao, 1); A('aE', d.eye, 1); g.setIndex(new THREE.BufferAttribute(d.idx instanceof Uint32Array ? d.idx : new Uint16Array(d.idx), 1));
    if (Object.keys(d.morph).length) { g.morphAttributes.position = FACE.map((k) => new THREE.BufferAttribute(d.morph[k] ?? new Float32Array(d.pos.length), 3)); g.morphTargetsRelative = true; } if (q.few && !GFX.detail) g.setDrawRange(0, q.few); return { k: q.k, geo: g };
  });
  const names = M.bones, idx: Record<string, number> = {}; names.forEach((n, i) => { idx[n] = i; }); const map: Record<string, THREE.Texture> = {}, half = !GFX.detail;
  await Promise.all(M.parts.filter((q) => q.k !== 'metal').flatMap((q) => [image(`${base}-${q.k}.avif`, half, true).then((t) => { map[q.k] = t; }), ...(q.k === 'opacity' || q.k === 'fio' ? [] : [image(`${base}-${q.k}-n.avif`, half, false).then((t) => { map[q.k + 'N'] = t; })])]));
  return { rig: { names, parent: names.map((n) => { const p = PARENT(n); return p ? idx[p] : -1; }), rest: names.map((n) => new THREE.Vector3(...M.rest[n])), restQ: names.map(() => new THREE.Quaternion()), idx }, parts, skin: new THREE.Color().setRGB(M.pele[0], M.pele[1], M.pele[2], THREE.SRGBColorSpace), map };
}

/** Poros: relevo miúdo que se repete, visível só de perto. */
let pores: THREE.Texture | null = null;
const poreTex = () => (pores ??= (() => { const n = 256, a = noiseField(n, 40, 2, 5), b = noiseField(n, 11, 3, 8), h = Float32Array.from(a, (x, i) => 0.62 * Math.min(0.5, x) * 2 + 0.38 * b[i]); return tex(normalFrom(h, n, 2.6), [1, 1], false); })());
const COMMON = 'attribute float aO;attribute float aE;varying float vO;varying float vE;uniform float uPorte;';
/** Barriga, tronco, braços e coxas crescem ou afinam; mãos, pés e rosto ficam como são. O tronco anda para fora do eixo do corpo, e não pela normal, para o avesso da camisa acompanhar a barra. */
const PORTE = `{float ax=abs(position.x),y=position.y,tr=smoothstep(.24,.17,ax)*smoothstep(.80,.92,y)*smoothstep(1.50,1.40,y),be=exp(-pow((y-1.06)/.13,2.))*mix(.45,1.,smoothstep(-.03,.05,position.z)),ar=smoothstep(.17,.23,ax)*smoothstep(1.02,1.16,y),lg=smoothstep(.30,.55,y)*smoothstep(.98,.84,y)*smoothstep(.30,.24,ax);vec2 rd=normalize(vec2(position.x,position.z+.012));transformed+=vec3(rd.x,0.,rd.y)*uPorte*tr*(.012+.050*be)+normal*uPorte*(ar*.010+lg*.011);}`;
const DIFF = 'reflectedLight.directDiffuse += irradiance * diffuseBRDF * ( 1.0 - F );', LIGHT = THREE.ShaderChunk.lights_physical_pars_fragment.replace(DIFF, 'vec3 wr=vec3(.36,.13,.07);vec3 wL=clamp((dot(geometryNormal,directLight.direction)+wr)/((1.+wr)*(1.+wr)),0.,1.)*directLight.color;reflectedLight.directDiffuse+=mix(irradiance,wL,gSk)*diffuseBRDF*(1.-F);');
if (LIGHT.indexOf('wr') < 0) throw new Error('pessoa: shader do three mudou');
/** Pele: a luz entra e sai avermelhada na borda da sombra. `k`: rosto, corpo ou fios. */
export function personMaterial(p: Pessoa, k: Part['k'], porte: { value: number }): THREE.MeshStandardMaterial {
  if (k === 'metal') return new THREE.MeshStandardMaterial({ color: '#d3d6da', metalness: 0.95, roughness: 0.24, envMapIntensity: 1.3 });
  const fio = k === 'fio', hair = fio || k === 'opacity', det = GFX.detail, m = new THREE.MeshStandardMaterial({ map: p.map[k], roughness: fio ? 0.56 : hair ? 0.9 : 0.8, envMapIntensity: fio ? 0.45 : hair ? 0.3 : 1.15, ...(hair ? { side: THREE.DoubleSide, alphaTest: fio ? 0.36 : 0.45, alphaToCoverage: det } : { normalMap: p.map[k + 'N'], normalScale: new THREE.Vector2(1, 1) }) }); m.customProgramCacheKey = () => `gente${k}${det}`;
  m.onBeforeCompile = (s) => {
    s.uniforms.uPorte = porte; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + COMMON).replace('#include <begin_vertex>', '#include <begin_vertex>\nvO=aO;vE=aE;' + (k === 'body' ? PORTE : ''));
    if (hair) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vO;varying float vE;uniform vec3 uSkin;uniform sampler2D uPore;float gSk=0.;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\n{vec3 o=mix(vec3(vO),pow(vec3(max(vO,.02)),vec3(.62,.95,1.08)),gSk);reflectedLight.indirectDiffuse*=o;reflectedLight.indirectSpecular*=vO*vO*mix(1.,.75,gSk);reflectedLight.directDiffuse*=mix(vec3(1.),o,.45);reflectedLight.directSpecular*=mix(1.,vO,.7);' + (fio ? 'reflectedLight.directDiffuse*=mix(.25,1.,vO);reflectedLight.indirectSpecular*=.55*vO;reflectedLight.directSpecular*=vO*.4;' : hair ? 'reflectedLight.indirectSpecular*=.2;reflectedLight.directSpecular*=.35;' : '') + '}');
    if (!hair) {
      s.uniforms.uSkin = { value: p.skin }; s.uniforms.uPore = { value: poreTex() };
      // quanto deste ponto é pele: proporção entre as cores parecida com a da bochecha
      f = f.replace('#include <color_fragment>', `#include <color_fragment>\n{vec3 a=diffuseColor.rgb/(dot(diffuseColor.rgb,vec3(1.))+1e-4),b=uSkin/dot(uSkin,vec3(1.));gSk=smoothstep(.17,.06,length(a-b))*smoothstep(.012,.05,dot(diffuseColor.rgb,vec3(.33)))*(1.-vE);}`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor=roughness;float spc=texture2D(normalMap,vNormalMapUv).b;roughnessFactor=mix(mix(.86,.45,smoothstep(.02,.55,spc)),mix(.60,.36,smoothstep(.03,.30,spc)),gSk);roughnessFactor=mix(roughnessFactor,.07,vE);`)
        .replace('#include <normal_fragment_maps>', `vec2 nXY=texture2D(normalMap,vNormalMapUv).rg*2.-1.;${det ? 'nXY+=(texture2D(uPore,vNormalMapUv*26.).rg*2.-1.)*.34*gSk*smoothstep(.0011,.0002,length(fwidth(vNormalMapUv)));' : ''}nXY*=(1.-vE);normal=normalize(tbn*vec3(nXY,sqrt(max(.05,1.-dot(nXY,nXY)))));`)
        .replace('#include <lights_physical_pars_fragment>', LIGHT)
        .replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*vec3(.13,.045,.022)*gSk*vO*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.5);\n#include <opaque_fragment>');
    }
    // luz de rosto: quem está de costas para a luminária da mesa continua com feição, como num filme
    s.fragmentShader = f.replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*vec3(.225,.207,.190)*mix(.35,1.,vO)*pow(max(0.,dot(normal,normalize(vViewPosition))),1.5);\n#include <opaque_fragment>');
  }; return m;
}
