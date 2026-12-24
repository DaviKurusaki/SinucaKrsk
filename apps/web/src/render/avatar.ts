/** Personagem articulado: peças do GLB, variações, postura por cinemática inversa e camadas aditivas. */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GFX } from './build.ts';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { DANCES, PALETTES, type Look, type Pose } from '@krsk/protocol';
import { TABLES, type TableSpec } from '@krsk/physics';
import { earPart, hatParts, lensPart, neckPart, skin, tuckHair } from './acessorios.ts';
import { fadeColors, hairGeo, hood, piercing, rigid } from './cabelos.ts';
import { splitGlove } from './luva.ts';
import { DRAWN, TATTOO_GLSL, tattooMap } from './tatuagem.ts';
import type { Prop } from './props.ts';
import { VESSELS } from './copa.ts';
import { POD } from './pod.ts';
import { FACE, loadPerson, personMaterial, personNow, type Face, type Pessoa, type Rig } from './pessoa.ts';

type V = THREE.Vector3; type Qt = THREE.Quaternion;
const v = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
interface Part { pos: Float32Array; geo: THREE.BufferGeometry }
let rig: Rig | null = null; const parts = new Map<string, Part>(); let loading: Promise<void> | null = null;

/** Carrega o GLB uma vez e devolve as posições em metros, desfazendo a quantização. */
export function loadAvatar(url: string): Promise<void> {
  return (loading ??= (async () => {
    const g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(url); g.scene.updateMatrixWorld(true);
    const m0: THREE.SkinnedMesh[] = []; g.scene.traverse((o) => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) m0.push(o as THREE.SkinnedMesh); });
    // Repouso real: a matriz do osso vezes a inversa guardada dá a escala da quantização.
    const bones = m0[0].skeleton.bones, idx: Record<string, number> = {}; bones.forEach((b, i) => { idx[b.name.replace(/[._]/g, '')] = i; });
    rig = { names: bones.map((b) => b.name.replace(/[._]/g, '')), parent: bones.map((b) => bones.indexOf(b.parent as THREE.Bone)), rest: bones.map((b) => b.getWorldPosition(v())), restQ: bones.map((b) => b.getWorldQuaternion(new THREE.Quaternion())), idx };
    const M = new THREE.Matrix4(), p = v();
    for (const m of m0) {
      const s = m.skeleton, src = m.geometry, map = s.bones.map((b) => idx[b.name.replace(/[._]/g, '')]); M.multiplyMatrices(s.bones[0].matrixWorld, s.boneInverses[0]);
      const n = src.attributes.position.count, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), si = new Uint8Array(n * 4), sw = new Float32Array(n * 4), a = src.attributes;
      for (let i = 0; i < n; i++) { p.fromBufferAttribute(a.position as THREE.BufferAttribute, i).applyMatrix4(M).toArray(pos, i * 3); p.fromBufferAttribute(a.normal as THREE.BufferAttribute, i).normalize().toArray(nor, i * 3); let t = 0; for (let k = 0; k < 4; k++) { si[i * 4 + k] = map[a.skinIndex.getComponent(i, k)]; t += sw[i * 4 + k] = a.skinWeight.getComponent(i, k); } for (let k = 0; k < 4; k++) sw[i * 4 + k] /= t || 1; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); geo.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); geo.setIndex(src.index);
      if (a.color) { const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) c[i * 3 + k] = a.color.getComponent(i, k); geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
      const name = ((m.parent as THREE.Object3D)?.name && !(m.material as THREE.Material).name ? m.parent!.name : m.name).replace(/_\d$/, ''); parts.set(name, { pos, geo });
    }
  })());
}

// ---- materiais: detalhe procedural no espaço do corpo em repouso, que acompanha a deformação ----
type Kind = 'pele' | 'malha' | 'camisa' | 'couro' | 'jeans' | 'sarja' | 'cabelo' | 'liso' | 'olho';
const DETAIL: Partial<Record<Kind, string>> = {
  malha: 'float hK=sin(vB.x*2600.)*sin(vB.y*2600.)*.5+n3(vB*90.)*.8;float aK=.00022;',
  camisa: 'float hK=sin(vB.x*3400.)*.5+sin(vB.y*3400.)*.5+n3(vB*60.)*.5;float aK=.00012;',
  couro: 'float hK=n3(vB*420.)*.8+n3(vB*170.)*.9;float aK=.00016;',
  jeans: 'float hK=sin((vB.x+vB.y*1.6+vB.z)*2100.);hK+=n3(vB*vec3(700.,60.,700.))*.8;float aK=.00022;',
  sarja: 'float hK=sin((vB.x-vB.y+vB.z)*2600.)+n3(vB*70.)*.4;float aK=.00012;',
  cabelo: 'float hK=n3(vB*vec3(900.,45.,700.))*1.6+n3(vB*vec3(300.,20.,260.));float aK=.0011;',
  pele: 'float hK=n3(vB*1300.)*.6+n3(vB*500.)*.7;float aK=.00011;',
};
/** Estampas no espaço do corpo em repouso: 1 listras, 2 risca de giz, 3 xadrez, 4 bolinhas, 5 florida. Devolve quanto da segunda cor entra. */
const PAT = `float sw(float x,float w){float f=fwidth(x)+1e-5,d=abs(fract(x)-.5);return smoothstep(w+f,w-f,d);}
float hp(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float pat(vec3 b){float s=step(.205,abs(b.x));vec2 q=mix(vec2(atan(b.x,b.z+.012)*.13,b.y),vec2(b.z,(abs(b.x)-b.y)*.707),s);
#if PATN==1
return sw(q.y*24.,.22);
#elif PATN==2
return sw(q.x*62.,.07);
#elif PATN==3
return sw(q.x*17.,.25)*.42+sw(q.y*17.,.25)*.42;
#elif PATN==4
vec2 g=q*34.;g.x+=.5*step(.5,fract(g.y*.5));float d=length(fract(g)-.5),f=fwidth(g.y)+1e-4;return smoothstep(.24+f,.24-f,d);
#else
vec2 g=q*15.,i=floor(g);float m=0.;for(int x=-1;x<2;x++)for(int y=-1;y<2;y++){vec2 c=i+vec2(x,y),o=g-c-.25-.5*vec2(hp(c),hp(c+9.1));float a=atan(o.y,o.x)+hp(c+3.3)*6.28,r=.30+.13*cos(5.*a),l=length(o),f=fwidth(g.y)+.02;m=max(m,smoothstep(r+f,r-f,l)*(1.-.8*smoothstep(.10,.07,l)));}return m;
#endif
}
`;
/** Marcas na pele. 1 sardas, 2 cicatriz, 3 pinta; 11 tribal e 12 braço fechado. */
const SKIN: Record<number, string> = {
  1: 'vec2 q=vB.xy*330.,c=floor(q);float k=h3(vec3(c,3.));float d=length(fract(q)-.5-.3*vec2(h3(vec3(c,1.))-.5,h3(vec3(c,2.))-.5));float mk=exp(-pow((vB.y-1.606)/.017,2.))*smoothstep(.066,.03,abs(vB.x))*smoothstep(.05,.075,vB.z);diffuseColor.rgb*=1.-.38*step(.55,k)*smoothstep(.36,.2,d)*mk;',
  2: 'vec2 a=vec2(.040,1.678),b=vec2(.057,1.592),p=vB.xy-a,e=b-a;float u=clamp(dot(p,e)/dot(e,e),0.,1.);float d=length(p-e*u+vec2(.0012*sin(u*19.),0.));float w=.0021*sin(3.14*clamp(u,.05,.95))+.0003;float on=step(.02,vB.z)*(1.-smoothstep(.34,.38,u)*smoothstep(.62,.58,u));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.25,.92,.88)+vec3(.05,.01,.01),on*smoothstep(w,w*.4,d));diffuseColor.rgb*=1.-.25*on*smoothstep(w*2.2,w,d)*smoothstep(w*.5,w,d);',
  3: 'float d=length(vB.xy-vec2(-.034,1.581));diffuseColor.rgb*=1.-.72*step(.03,vB.z)*smoothstep(.0021,.0013,d);',
  11: 'float s=(abs(vB.x)-vB.y)*.707,a=atan(vB.z+.012,(abs(vB.x)+vB.y)*.707-1.122);float z=abs(fract(a*1.2732)-.5)*2.;float m=0.;m=max(m,step(abs(s+.565-.012*z),.005));m=max(m,step(abs(s+.535),.011-.016*(z-.4)));m=max(m,step(abs(s+.505+.012*z),.005));m=max(m,step(abs(s+.470),.012*(1.-z)));m=max(m,step(abs(s+.392-.008*z),.004)+step(abs(s+.372+.008*z),.004));diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.13,.16,.18),clamp(m,0.,1.)*.92);',
  12: 'float s=(abs(vB.x)-vB.y)*.707;float n=n3(vB*42.)+.55*n3(vB*95.);float l=abs(n);float m=smoothstep(.16,.10,l)+.55*smoothstep(.15,.4,n3(vB*26.+7.));m*=smoothstep(-.86,-.84,s)*smoothstep(-.33,-.345,s);diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.15,.18,.20),clamp(m,0.,1.)*.88);',
};
/** Barba rala desenhada na pele: 1 buço e queixo, 2 cavanhaque curto e fechado. */
const STUB = (k: number) => `{float hR=.5+.5*n3(vB*vec3(1500.,520.,900.)),ax=abs(vB.x),fr=step(.045,vB.z);
float bg=smoothstep(.0085,.004,abs(vB.y-(1.5795-ax*.26)))*smoothstep(.036,.027,ax);float qx=smoothstep(.0085,.004,abs(vB.y-1.5505))*smoothstep(.013,.007,ax);
${k === 2 ? 'float an=length(vec2(ax/.032,(vB.y-1.5585)/.0265));float cv=smoothstep(1.12,.94,an)*smoothstep(.80,1.0,length(vec2(ax/.027,(vB.y-1.5655)/.0105)));bg=max(bg,cv);' : ''}
float jw=smoothstep(1.585,1.55,vB.y-.6*max(0.,ax-.045))*smoothstep(1.505,1.53,vB.y)*${k === 2 ? '.34' : '.08'}*step(-.01,vB.z);
float m=max(max(bg,qx)*fr*${k === 2 ? '.95' : '.44'},jw)*(.55+.6*hR);diffuseColor.rgb=mix(diffuseColor.rgb,uBc*.6,clamp(m,0.,.95));}`;
function material(kind: Kind, color: string, rough: number, vc = false, gaze?: THREE.Vector3, mark = 0, pat = 0, patC = '#fff', stub = 0, stubC = '#000', tat: { map: THREE.Texture | null; side: number } | null = null) {
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, vertexColors: vc, envMapIntensity: kind === 'pele' ? 0.8 : 0.9 });
  const det = GFX.detail; m.customProgramCacheKey = () => `av${kind}${det}.${mark}.${pat}.${stub}.${tat ? (tat.map ? 'd' : 'p') + tat.side : ''}`;
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;');
    const N3 = 'varying vec3 vB;float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z)*2.-1.;}\n';
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + N3);
    if (DETAIL[kind] && det) s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_maps>', `
      {${DETAIL[kind]} float px=length(fwidth(vB)); float fd=smoothstep(.0014,.00025,px); vec3 sx=dFdx(-vViewPosition),sy=dFdy(-vViewPosition),r1=cross(sy,normal),r2=cross(normal,sx);float dt=dot(sx,r1)*faceDirection;vec3 gr=sign(dt)*(dFdx(hK)*r1+dFdy(hK)*r2);normal=normalize(abs(dt)*normal-aK*fd*gr);
      diffuseColor.rgb*=1.+hK*${kind === 'cabelo' ? '.22' : kind === 'jeans' ? '.10' : kind === 'couro' ? '.06' : '.03'}*fd; ${kind === 'jeans' ? 'diffuseColor.rgb*=1.+.35*n3(vB*vec3(9.,4.,9.))*smoothstep(-.02,.09,vB.z);' : ''}}`);
    if (kind === 'pele') s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight+=diffuseColor.rgb*vec3(.16,.035,.015)*pow(1.-abs(dot(normal,normalize(vViewPosition))),2.);\n#include <opaque_fragment>');
    if (mark && SKIN[mark]) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${tat?.side ? `if(vB.x*${tat.side === 1 ? '1.' : '-1.'}>0.)` : ''}{${SKIN[mark]}}`);
    if (tat?.map) { s.uniforms.uTat = { value: tat.map }; s.fragmentShader = s.fragmentShader.replace('varying vec3 vB;', 'varying vec3 vB;uniform sampler2D uTat;').replace('#include <color_fragment>', `#include <color_fragment>\n${tat.side ? `if(vB.x*${tat.side === 1 ? '1.' : '-1.'}>0.)` : ''}${TATTOO_GLSL}`); }
    if (stub) { s.uniforms.uBc = { value: new THREE.Color(stubC) }; s.fragmentShader = s.fragmentShader.replace('varying vec3 vB;', 'varying vec3 vB;uniform vec3 uBc;').replace('#include <color_fragment>', '#include <color_fragment>\n' + STUB(stub)); }
    if (pat) { s.uniforms.uPc = { value: new THREE.Color(patC) }; s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define PATN ${pat}\nuniform vec3 uPc;`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,uPc,pat(vB));').replace('void main() {', PAT + 'void main() {'); }
    if (kind === 'olho') {
      s.uniforms.uGz = { value: gaze };
      s.fragmentShader = s.fragmentShader.replace('varying vec3 vB;', 'varying vec3 vB;uniform vec3 uGz;').replace('#include <color_fragment>', `
        vec3 eC=vec3(vB.x>0.?.0315:-.0315,1.6365,.0655),eD=normalize(vB-eC);float eA=acos(clamp(dot(eD,normalize(uGz)),-1.,1.));
        vec3 iris=diffuseColor.rgb*(.7+.6*n3(vec3(atan(eD.y-uGz.y,eD.x-uGz.x)*7.,eA*9.,1.)));vec3 wh=vec3(.86,.82,.78)*(1.-.25*smoothstep(.5,1.2,eA));
        diffuseColor.rgb=mix(wh,iris*1.5,smoothstep(.45,.41,eA));diffuseColor.rgb*=1.-.75*smoothstep(.05,.0,abs(eA-.43));diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.01),smoothstep(.20,.17,eA));diffuseColor.rgb*=smoothstep(.0075,.003,eD.y*.0128);`);
    }
  };
  return m;
}

// ---- repouso do esqueleto usado na cinemática ----
const S2 = Math.SQRT1_2, UP = v(0, 1, 0), FW = v(0, 0, 1);
const A = { L: v(S2, -S2, 0), R: v(-S2, -S2, 0) }, BN = { L: v(S2, S2, 0), R: v(-S2, S2, 0) };
const _m = new THREE.Matrix4(), _x = v(), _y = v(), _z = v();
/** Rotação cujo eixo principal é `d` e o secundário fica o mais perto possível de `s`. */
const basis = (d: V, s: V, out = new THREE.Quaternion()) => { _x.copy(d).normalize(); _z.crossVectors(_x, s).normalize(); _y.crossVectors(_z, _x); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); };
const delta = (d0: V, s0: V, d1: V, s1: V) => basis(d1, s1).multiply(basis(d0, s0).invert());
const RY = (a: number) => new THREE.Quaternion().setFromAxisAngle(UP, a), RX = (a: number) => new THREE.Quaternion().setFromAxisAngle(v(1, 0, 0), a);
const clamp = THREE.MathUtils.clamp;
const gloves = new Map<string, ReturnType<typeof splitGlove>>();
const gloveOf = (n: string) => { let g = gloves.get(n); if (!g) gloves.set(n, (g = splitGlove(parts.get(n)!.geo, rig!.idx, (b) => rig!.rest[rig!.idx[b]].clone()))); return g; };
/** Pinça do giz, medida na malha da mão: ângulos dos dedos, centro entre as polpas em relação ao punho, direção dos dedos e eixo polegar-indicador. */
const PINCH = { curl: [[0.153, 0.358, 0.706], [0.723, 0.513, -0.01], [0.669, 0.852, 0.293], [1.3, 1.35, 0.8], [1.35, 1.4, 0.85]], spread: [0.447, 0.166, -0.238, -0.12, -0.05], c: v(0.03075, -0.11854, 0.03553), f: v(-0.60935, -0.79286, 0.00806), n: v(0.73783, -0.57072, -0.36039) };

export interface AimLine { cue: V; dir: number; elev: number; pull: number; ox: number; oy: number; rest: boolean }
export interface AvatarInput { pos: V; yaw: number; pitch: number; crouch: number; speed: number; state: Pose['s']; aim: AimLine | null; gesture: Pose['g'] | undefined; hasCue: boolean; lookAt?: V | null; /** Quanto resta no que está na mão, e o que é (índice de `DRINKS`). */ bottle?: number | null; vessel?: number; /** Alvos da mão no mundo: puxador e garrafa, ou o ponto da tabela. */ reach?: V[] | null; /** Tontura, de 0 a 1. */ drunk?: number; /** O que se come é um espetinho. */ skewer?: boolean; /** Taco guardado no estojo. */ cased?: boolean; /** Pod na mão livre. */ pod?: boolean }
/** Duração de cada gesto com objeto e o instante em que ele faz efeito. */
export const ACTS = { giz: { dur: 3.3, at: 2.5 }, beber: { dur: 3, at: 1.9 }, pegar: { dur: 2.7, at: 1.15 }, apoiar: { dur: 1.2, at: 0.55 }, mexer: { dur: 1.5, at: 1.05 }, catar: { dur: 1.7, at: 0.8 }, servir: { dur: 2.2, at: 1.5 }, comer: { dur: 2.7, at: 1.6 }, brindar: { dur: 1.9, at: 0.7 }, escorregar: { dur: 2.5, at: 0.42 }, atirar: { dur: 0.9, at: 0.36 }, churras: { dur: 1.8, at: 0.8 }, estojo: { dur: 3.6, at: 1.75 }, tragar: { dur: 5, at: 1.5 }, baforar: { dur: 1.7, at: 0.2 }, tossir: { dur: 2, at: 0.12 } } as const;
/** Gestos que ocupam a mão da garrafa por conta própria. */
const HANDS = new Set<string>(['aceno', 'joinha', 'palmas', 'giz', 'comemorar', 'testa', 'bracos', 'silencio', 'chamar', 'reverencia', 'atirar', ...DANCES]), DANCE = new Set<string>(DANCES);
const ease = (t: number, a: number, b: number) => THREE.MathUtils.smoothstep(t, a, b);

/** Onde o corpo fica para uma linha de mira. Compartilhado pela câmera em primeira pessoa e pelo avatar. */
export function stance(spec: TableSpec, a: { x: number; z: number; dir: number }, lefty: boolean) {
  const dx = Math.cos(a.dir), dz = Math.sin(a.dir), ox = spec.length / 2 + spec.railWidth + 0.13, oz = spec.width / 2 + spec.railWidth + 0.13;
  let s = 0.98; while (s < 4 && Math.abs(a.x - dx * s) < ox && Math.abs(a.z - dz * s) < oz) s += 0.02; // quadril fora da mesa
  const rest = s > 1.42, hips = v(a.x - dx * s, 0, a.z - dz * s), k = lefty ? -1 : 1;
  return { s, rest, hips, side: k, d: v(dx, 0, dz), r: v(-dz, 0, dx) };
}

export class Avatar {
  group = new THREE.Group(); look: Look; meshes: THREE.SkinnedMesh[] = []; private bones: THREE.Bone[] = []; private skel!: THREE.Skeleton; private dq: Qt[] = []; private tq: Qt[] = []; private hipsOff = v(); private P: V[] = [];
  private phase = Math.random() * 6; private t = Math.random() * 20; gaze = v(0, 0, 1); lefty = false; headParts: THREE.Mesh[] = []; self = false; private lodNow = -1; private far: THREE.SkinnedMesh | null = null; private farMat: THREE.Material | null = null; private shMat: THREE.Material | null = null; cueTip = v(); cueDir = v(0, 0, 1); cueOn = false; private gt = 0; private lastG: string | undefined; private fresh = true; chalkPos: V | null = null; chalkQ = new THREE.Quaternion(); /** Tempo esfregando o giz, ou -1. */ rub = -1; cueRoll = 0; bottlePos: V | null = null; bottleQ = new THREE.Quaternion(); podPos: V | null = null; podQ = new THREE.Quaternion(); /** Objeto pequeno na mão. */ prop: { k: Prop; p: V; q: Qt } | null = null; private cube: { s: 'L' | 'R'; at: V; q: Qt } | null = null; private held: { k: Prop; s: 'L' | 'R' } | null = null; get gestT() { return this.gt; } headPos = v(0, 1.62, 0);
  /** Esqueleto em uso: o do corpo montado ou o da pessoa. */ private R: Rig = rig!; person: Pessoa | null = null; private porte = { value: 0 };
  constructor(look: Look) { this.look = look; this.rebuild(look); }

  /** Monta as peças escolhidas sobre um esqueleto compartilhado. */
  rebuild(look: Look) {
    this.look = look; this.skel?.dispose(); this.shed(); this.dropFar(); this.group.clear(); this.meshes = []; this.headParts = []; this.lodNow = -1; this.faded = 1; this.fresh = true;
    if (!rig) return;
    const who = look.pessoa ? personNow(look.pessoa) : null; if (look.pessoa && !who) void loadPerson(look.pessoa).then((q) => { if (q && !this.gone && this.look.pessoa === look.pessoa) this.rebuild(this.look); });
    this.person = who; const R = (this.R = who?.rig ?? rig); this.bones = R.names.map((n) => { const b = new THREE.Bone(); b.name = n; return b; }); R.parent.forEach((p, i) => { if (p >= 0) this.bones[p].add(this.bones[i]); else this.group.add(this.bones[i]); });
    this.skel = new THREE.Skeleton(this.bones, R.rest.map((p, i) => new THREE.Matrix4().compose(p, R.restQ[i], v(1, 1, 1)).invert()));
    this.dq = R.rest.map(() => new THREE.Quaternion()); this.tq = R.rest.map(() => new THREE.Quaternion()); this.P = R.rest.map((p) => p.clone());
    if (who) return this.dress(who);
    const c = (k: keyof typeof PALETTES) => PALETTES[k][look[k]], jacket = look.top === 2;
    const lows: THREE.BufferGeometry[] = [];
    const low = (g: THREE.BufferGeometry, k: THREE.Color, pat = false) => { const v0 = g.attributes.color, N = g.attributes.position.count, a = new Float32Array(N * 3); for (let i = 0; i < N; i++) { a[i * 3] = k.r * (v0 ? v0.getX(i) : 1); a[i * 3 + 1] = k.g * (v0 ? v0.getY(i) : 1); a[i * 3 + 2] = k.b * (v0 ? v0.getZ(i) : 1); } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.setAttribute('aP', new THREE.BufferAttribute(new Float32Array(N).fill(pat ? 1 : 0), 1)); lows.push(g); return g; };
    const mesh = (g: THREE.BufferGeometry, mat: THREE.Material, head: boolean) => { const m = new THREE.SkinnedMesh(g, mat); m.bind(this.skel, new THREE.Matrix4()); m.receiveShadow = true; m.frustumCulled = false; this.group.add(m); this.meshes.push(m); if (head) this.headParts.push(m); return m; };
    const done = new Map<string, THREE.BufferGeometry>(), acc = (g: THREE.BufferGeometry, color: string, rough: number, head: boolean, metal = 0, kind: Kind = 'liso', lo?: THREE.BufferGeometry) => { const vc = !!g.attributes.color, m = material(kind, color, rough, vc); m.metalness = metal; low(lo ?? g.clone(), new THREE.Color(color)); mesh(g, m, head); };
    const add = (n: string, kind: Kind, color: string, rough: number, head = false, both = true, mark = 0) => {
      for (const suf of both || n.startsWith('eye') ? ['', '_lo'] : ['']) {
        const p = parts.get(n + suf) ?? (n.startsWith('eye') ? parts.get(n) : undefined); if (!p) continue;
        const cutG = look.glove && (n === 'hand' || n === 'glove') ? gloveOf('hand' + suf) : null, g = (cutG ? (n === 'glove' ? cutG.glove : cutG.skin) : p.geo).clone(), pt = /^top[01]/.test(n) && look.pattern > 0; if (!cutG) this.shape(g, p.pos, n); if (look.hat && n.startsWith('hair')) tuckHair(g.attributes.position.array as Float32Array); done.set(n + suf, g);
        if (suf) { low(g, new THREE.Color(n.startsWith('eye') ? '#d8d2c8' : color), pt); continue; }
        mesh(g, material(kind, color, rough, !!g.attributes.color, this.gaze, mark, pt ? look.pattern : 0, c('patC'), n === 'head' && look.beard > 3 ? look.beard - 3 : 0, c('hairC'), n === 'arms' && look.tattoo ? { map: look.tattoo >= DRAWN ? tattooMap(look.tattoo, look.name) : null, side: look.tatSide } : null), head);
      }
    };
    add('head', 'pele', c('skin'), 0.56, true, true, look.mark); add('eyeL', 'olho', c('eye'), 0.12, true, false); add('eyeR', 'olho', c('eye'), 0.12, true, false); add('hand', 'pele', c('skin'), 0.55);
    add(`brow${look.brow}`, 'cabelo', c('hairC'), 0.7, true); if (look.beard && look.beard < 4) add(`beard${look.beard}`, 'cabelo', c('hairC'), 0.75, true);
    if (look.hair === 6 && look.hat) add('hair6b', 'cabelo', c('hairC'), 0.55, true); else if (look.hair > 6) { const H = (lo: boolean) => { const h = hairGeo(look.hair, parts.get('hair1' + (lo ? '_lo' : ''))!.geo, lo), l = [h.under, h.locks].map((g) => { if (!g) return null; if (look.hat) { tuckHair(g.attributes.position.array as Float32Array); } return rigid(g, R.idx.head); }); return l; }, a = H(false), b = H(true); if (look.hair === 9) { const hc = new THREE.Color(c('hairC')), sk = new THREE.Color(c('skin')); acc(fadeColors(a[0]!, hc, sk), '#ffffff', 0.8, true, 0, 'cabelo', fadeColors(b[0]!, hc, sk)); } else a.forEach((g, i) => g && acc(g, c('hairC'), i ? 0.5 : 0.7, true, 0, look.hair === 7 ? 'liso' : 'cabelo', b[i]!)); } else if (look.hair) { const cap = look.hair === 6; add(`hair${look.hair}`, cap ? 'sarja' : 'cabelo', cap ? c('jacketC') : c('hairC'), cap ? 0.85 : 0.5, true); if (look.hair === 4 && !look.hat) add('hair4b', 'cabelo', c('hairC'), 0.5, true); if (cap) add('hair6b', 'cabelo', c('hairC'), 0.55, true); }
    if (look.glasses) { add(`glasses${look.glasses}`, 'liso', '#15120f', 0.3, true, false); if (look.lens) acc(skin(lensPart(look.glasses, done.get(`glasses${look.glasses}`)!), R.idx.head), look.lens === 1 ? '#0b0c0f' : '#8a3a12', 0.07, true, look.lens === 1 ? 0 : 0.35); }
    if (look.top === 3) { add('top1', 'malha', c('jacketC'), 0.95); } else if (look.top === 0) { add('top0', 'malha', c('topC'), 0.92); add('arms', 'pele', c('skin'), 0.56, false, true, look.tattoo && look.tattoo < DRAWN ? 10 + look.tattoo : 0); } else { add('top1', 'camisa', c('topC'), 0.8); add('buttons1', 'liso', '#e9e2d2', 0.3, false, false); add('belt', 'couro', '#24160d', 0.5, false, false); add('buckle', 'liso', '#c5a862', 0.3, false, false); if (jacket) add('top2', 'couro', c('jacketC'), 0.52); }
    add(`pants${look.pants}`, look.pants ? 'sarja' : 'jeans', c('pantsC'), 0.88); add(`shoes${look.shoes}`, 'couro', c('shoesC'), 0.5); add(`sole${look.shoes}`, 'liso', look.shoes ? '#1a1410' : '#e5e0d4', 0.7); add(`laces${look.shoes}`, 'liso', look.shoes ? '#1c1511' : '#eee9dd', 0.8, false, false);
    const W = [['#1f1610', '#d8c48a'], ['#aeb4b8', '#1b2a44'], ['#c9a03e', '#f1ead6']][look.watch - 1]; if (W) { add('watch', look.watch === 1 ? 'couro' : 'liso', W[0], look.watch === 1 ? 0.5 : 0.28, false, false); add('watchface', 'liso', W[1], 0.25, false, false); }
    const hat = hatParts(look.hat), band = look.hat === 5 ? c('patC') : '#1d1510'; if (hat) { const cloth: Kind = look.hat === 3 || look.hat === 11 ? 'malha' : look.hat === 7 ? 'liso' : 'sarja'; acc(skin(hat.main, R.idx.head), c('hatC'), look.hat === 7 ? 0.32 : look.hat === 9 ? 0.6 : 0.88, true, 0, cloth); if (hat.trim) acc(skin(hat.trim, R.idx.head), look.hat === 11 ? '#f3f1ea' : look.hat === 7 ? '#d9dcdc' : [6, 10].includes(look.hat) ? c('hatC') : band, 0.7, true); }
    const shirt = done.get(jacket ? 'top2_lo' : look.top === 3 ? 'top1_lo' : look.top ? 'top1_lo' : 'top0_lo'); const fine = done.get(jacket ? 'top2' : look.top ? 'top1' : 'top0')!; if (look.neck && shirt) acc(skin(neckPart(look.neck, fine), 0, shirt), look.neck === 1 ? '#d2a63c' : look.neck === 2 ? '#c4c9cc' : c('patC'), look.neck === 3 ? 0.95 : 0.25, false, look.neck === 3 ? 0 : 0.85, look.neck === 3 ? 'malha' : 'liso');
    if (look.top === 3 && shirt) { const k = hood(fine, done.get(`pants${look.pants}_lo`)!), bn = R.idx.chest; acc(rigid(k.cloth, bn).setIndex([...Array(k.cloth.attributes.position.count).keys()]), c('jacketC'), 0.95, false, 0, 'malha'); acc(rigid(k.hem, R.idx.hips), c('jacketC'), 0.95, false, 0, 'malha'); acc(rigid(k.cords, bn).setIndex([...Array(k.cords.attributes.position.count).keys()]), '#cfcac0', 0.8, false); }
    const metal = look.metal ? '#cfd4d8' : '#d2a63c'; if (look.ear) acc(skin(earPart(look.ear, done.get('head')!), R.idx.head), metal, 0.22, true, 0.85); if (look.pierce) acc(skin(piercing(look.pierce, done.get('head')!), R.idx.head), metal, 0.2, true, 0.85);
    if (look.glove) add('glove', 'malha', look.glove === 2 ? '#c8962e' : '#15161a', 0.7);
    // Corpo leve fundido em uma peça: é o que se vê de longe e o que projeta a sombra sempre.
    const fg = mergeGeometries(lows, false)!; lows.forEach((g) => g.dispose()); const fm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, envMapIntensity: 0.85 }); this.farMat = fm;
    if (look.pattern) { const pn = look.pattern, pc = new THREE.Color(c('patC')); fm.customProgramCacheKey = () => 'avfar' + pn; fm.onBeforeCompile = (s) => { s.uniforms.uPc = { value: pc }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aP;varying float vP;varying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB=position;vP=aP;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n#define PATN ${pn}\nvarying float vP;varying vec3 vB;uniform vec3 uPc;`).replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,uPc,pat(vB)*step(.5,vP));').replace('void main() {', PAT + 'void main() {'); }; }
    this.shMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.far = new THREE.SkinnedMesh(fg, this.shMat); this.far.bind(this.skel, new THREE.Matrix4()); this.far.castShadow = this.far.receiveShadow = true; this.far.frustumCulled = false; this.group.add(this.far);
    this.group.scale.setScalar(look.height); this.setLod(0); this.setSelf(this.self);
  }
  private gone = false;
  /** A malha das pessoas é compartilhada entre quem as usa: só o material é de cada um. */
  private shed() { for (const m of this.meshes) { if (!this.person) m.geometry.dispose(); (m.material as THREE.Material).dispose(); } }
  private dress(q: Pessoa) {
    for (const p of q.parts) { const m = new THREE.SkinnedMesh(p.geo, personMaterial(q, p.k, this.porte)); m.bind(this.skel, new THREE.Matrix4()); m.receiveShadow = true; m.castShadow = p.k !== 'opacity' && p.k !== 'metal'; m.frustumCulled = false; if (p.geo.morphAttributes.position) m.morphTargetInfluences = FACE.map(() => 0); this.group.add(m); this.meshes.push(m); if (p.k !== 'body') this.headParts.push(m); }
    this.group.scale.setScalar(this.look.height); this.setSelf(this.self);
  }
  /** Rosto: quanto de cada expressão se quer agora; a pele chega lá suavemente. */
  private face: Record<Face, number> = Object.fromEntries(FACE.map((k) => [k, 0])) as Record<Face, number>; private faceNow = FACE.map(() => 0); private blinkAt = 1 + Math.random() * 3; private dart = v(); private dartAt = 0; private talkT = 0; private talkN = 0;
  /** Mexe a boca por `s` segundos. */ talk(s: number) { this.talkT = s; }
  private express2(dt: number, g: string | undefined, t: number, drunk: number) {
    const F = this.face; for (const k of FACE) F[k] = 0; if ((this.blinkAt -= dt) < 0) { if (this.blinkAt < -0.13) this.blinkAt = 1.6 + Math.random() * 3.6; else F.piscaL = F.piscaR = 1; } F.olho = 0.35 * drunk; F.sorriso = 0.25 * drunk;
    if (g === 'comemorar' || g === 'brindar' || g === 'aceno' || g === 'joinha' || (g && DANCE.has(g))) F.sorriso = 0.75; if (g === 'palmas') F.sorriso = 0.5; if (g === 'testa') { F.bravo = 0.8; F.triste = 0.5; F.piscaL = F.piscaR = 0.85; } if (g === 'tragar') { F.bico = 0.7; F.olho = 0.3; } if (g === 'baforar') { F.oh = 0.75 * ease(t, 0.1, 0.25) * (1 - ease(t, 1.1, 1.5)); F.bico = 0.35; } if (g === 'tossir') { F.boca = 0.35 + 0.3 * Math.sin(t * 23); F.piscaL = F.piscaR = 0.7; F.bravo = 0.5; }
    if (g === 'beber') { const w = ease(t, 0.5, 0.8) * (1 - ease(t, 2, 2.4)); F.bico = 0.6 * w; F.boca = 0.12 * w; } if (g === 'comer' && t > 1.1) F.boca = 0.16 + 0.14 * Math.sin(t * 14); if (g === 'silencio') F.bico = 0.6; if (g === 'escorregar') { F.susto = 0.9; F.boca = 0.5 * (1 - ease(t, 0.8, 1.6)); } if (g === 'atirar') F.bravo = 0.5;
    if (this.talkT > 0) { this.talkT -= dt; this.talkN += dt; const n = this.talkN, a = Math.max(0, Math.sin(n * 17) * 0.6 + Math.sin(n * 27.3 + 1) * 0.5), e = Math.min(1, this.talkT * 5); F.aa = Math.max(F.aa, a * 0.8 * e); F.oh = Math.max(F.oh, Math.max(0, Math.sin(n * 9.1 + 2)) * 0.45 * e); F.ih = Math.max(0, Math.sin(n * 13.7)) * 0.35 * e; F.susto = 0.25 * e; }
    if ((this.dartAt -= dt) < 0) { this.dartAt = 0.5 + Math.random() * 1.9; this.dart.set((Math.random() - 0.5) * 0.10, (Math.random() - 0.5) * 0.05, 0); }
    FACE.forEach((k, i) => { this.faceNow[i] += (F[k] - this.faceNow[i]) * (1 - Math.exp(-dt * (i < 2 ? 45 : this.talkT > 0 && i < 6 ? 30 : 11))); }); for (const m of this.meshes) if (m.morphTargetInfluences) this.faceNow.forEach((x, i) => { m.morphTargetInfluences![i] = x; });
    const hq = this.tq[this.i('head')], gz = this.gaze.clone().add(this.dart), eq = hq.clone().multiply(new THREE.Quaternion().setFromUnitVectors(FW, gz.set(clamp(gz.x, -0.42, 0.42), clamp(gz.y, -0.28, 0.28), 1).normalize())); this.set('eyeL', eq); this.set('eyeR', eq); this.porte.value = (this.look.build - 0.4) * 1.05;
  }
  /** Proporções: corpo cresce ao longo da normal, rosto é deformado por funções suaves. Camadas usam o mesmo deslocamento. */
  private shape(g: THREE.BufferGeometry, src: Float32Array, name: string) {
    const L = this.look, p = g.attributes.position.array as Float32Array, n = g.attributes.normal.array as Float32Array, f = L.sex === 1, b = L.build - 0.4, bump = (d: number, w: number) => Math.exp(-(d * d) / (w * w)); p.set(src);
    const head = /^(head|hair|beard|brow|glasses|eye)/.test(name), J = [[0, 0, 0], [0.004, -0.006, 0.001], [-0.005, 0.005, -0.001], [0.001, 0.003, 0.003]][L.head];
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2], ax = Math.abs(x), sx = Math.sign(x);
      if (head && y > 1.47) {
        const jaw = bump(y - 1.555, 0.045) * clamp((z + 0.03) / 0.08, 0, 1), ck = bump(y - 1.6, 0.03) * bump(ax - 0.045, 0.03); let nx = x + sx * (J[0] * jaw * Math.min(1, ax / 0.03) + b * (b > 0 ? 0.017 : 0.012) * ck + b * (b > 0 ? 0.012 : 0.007) * jaw), ny = y + J[1] * bump(y - 1.53, 0.04) * clamp((z - 0.0) / 0.05, 0, 1), nz = z;
        const nose = bump(x, 0.016) * bump(y - 1.602, 0.022) * clamp((z - 0.075) / 0.02, 0, 1); nz += nose * J[2] * 1.4; if (L.head === 3) nx += sx * nose * 0.0025;
        if (f) { nx -= sx * 0.0045 * jaw; nz -= nose * 0.003 + 0.003 * bump(y - 1.657, 0.012) * clamp((z - 0.05) / 0.03, 0, 1); nz += 0.0016 * bump(y - 1.564, 0.012) * bump(x, 0.024) * clamp((z - 0.07) / 0.02, 0, 1); ny += 0.0015 * jaw; }
        p[i] = nx; p[i + 1] = ny; p[i + 2] = nz; continue;
      }
      if (/^(hand|glove|watch|shoes|sole|laces)/.test(name)) continue;
      const tr = clamp((0.2 - ax) / 0.05, 0, 1) * (y > 0.8 ? 1 : 0), belly = tr * bump(y - 1.05, 0.16) * (z > 0 ? 1.5 : 0.6), bw = b < 0 ? b * 3.4 : b, grow = (name.startsWith('top2') ? 0.005 : L.top === 3 && /^(top1|belt)/.test(name) ? 0.011 : 0) + (bw * 0.010 + (b > 0 ? b * 0.135 * belly : b * 0.062 * tr * bump(y - 0.95, 0.11))) * (y < 0.16 ? 0.2 : 1) + this.bulk(ax, y, z, n[i + 2]) - (name.startsWith('top1') && L.top !== 3 ? /* camisa para dentro da calça */ 0.022 * clamp((0.965 - y) / 0.02, 0, 1) : 0); p[i] = x + n[i] * grow; p[i + 1] = y + n[i + 1] * grow * 0.3; p[i + 2] = z + n[i + 2] * grow;
      if (L.frame === 4) p[i] += sx * tr * 0.034 * bump(y - 0.93, 0.10); if (L.frame === 3) p[i + 2] += tr * clamp((z + 0.02) / 0.06, 0, 1) * (0.098 * bump(y - 1.03, 0.115) + 0.020 * bump(y - 1.17, 0.09)) * (1 - 0.35 * clamp(ax / 0.16, 0, 1));
      if (f) { p[i] -= sx * tr * (0.016 * bump(y - 1.1, 0.09) - 0.010 * bump(y - 0.92, 0.09)); p[i] -= sx * 0.010 * clamp((ax - 0.12) / 0.06, 0, 1) * bump(y - 1.41, 0.07); p[i + 2] += 0.030 * bump(ax - 0.07, 0.05) * bump(y - 1.285, 0.05) * clamp((z - 0.02) / 0.05, 0, 1); }
    }
    g.attributes.position.needsUpdate = true;
  }
  /** Tipos de corpo: quanto a superfície cresce em cada região. Some no punho e no tornozelo, onde começam as peças sem deformação. */
  private bulk(ax: number, y: number, z: number, nz: number) { return this.bulge(ax, y, z, nz) * 1.55; }
  private bulge(ax: number, y: number, z: number, nz: number) {
    const F = this.look.frame; if (!F || F === 3) return 0; const E = THREE.MathUtils.smoothstep, s = (ax - y) * 0.707, arm = E(ax, 0.17, 0.23) * (1 - E(s, -0.47, -0.37)), leg = (1 - E(y, 0.80, 0.90)) * E(y, 0.14, 0.32), tor = (1 - E(ax, 0.19, 0.24)) * E(y, 0.84, 0.95) * (1 - E(y, 1.42, 1.48)), g = (c: number, w: number) => Math.exp(-(((y - c) / w) ** 2)), up = arm * E(y, 1.0, 1.25), calf = leg * g(0.34, 0.10);
    if (F === 1) return 0.006 * arm + 0.008 * up + tor * (0.014 * g(1.33, 0.10) - 0.006 * g(1.05, 0.10)) + 0.004 * leg;
    if (F === 2) return 0.011 * arm + 0.013 * up + tor * (0.026 * g(1.33, 0.13) + 0.012 * g(1.05, 0.14)) + 0.011 * leg + tor * 0.006 * Math.max(0, nz) * E(z, 0, 0.05);
    if (F === 4) return leg * 0.012 * E(y, 0.45, 0.75) - tor * 0.005 * g(1.12, 0.08);
    if (F === 5) return -0.0055 * arm - 0.007 * leg - tor * 0.009;
    return leg * (0.010 + 0.008 * g(0.70, 0.12)) + 0.007 * calf - 0.002 * arm;
  }
  private dropFar() { this.far?.geometry.dispose(); this.farMat?.dispose(); this.shMat?.dispose(); this.far = null; }
  /** 0: peças detalhadas; 1: corpo fundido; 2: fora da tela, só sombra. */
  setLod(n: number) { if (this.person) return; if (n === this.lodNow || !this.far) return; this.lodNow = n; for (const m of this.meshes) m.visible = n === 0; this.far.material = n === 1 ? this.farMat! : this.shMat!; }
  /** Em primeira pessoa a cabeça não é desenhada, mas segue projetando sombra e aparecendo no espelho. */
  setSelf(on: boolean) { this.self = on; for (const m of this.headParts) { const t = m.material as THREE.Material; t.colorWrite = t.depthWrite = !on; } }
  private faded = 1;
  fade(o: number) { if (o === this.faded || (!this.farMat && !this.person)) return; this.faded = o; for (const t of [...this.meshes.map((m) => m.material as THREE.MeshStandardMaterial), ...(this.farMat ? [this.farMat] : [])]) { const tr = o < 0.99; if (t.transparent !== tr) { t.transparent = tr; t.needsUpdate = true; } t.opacity = o; } }
  dispose() { this.gone = true; this.dropFar(); this.shed(); this.skel?.dispose(); this.group.removeFromParent(); }

  private i(n: string) { return this.R.idx[n]; }
  private set(n: string, q: Qt) { this.tq[this.i(n)].copy(q); }
  /** Posição do osso a partir das rotações alvo já definidas dos ancestrais. */
  private at(n: string, D = this.tq): V { const R = this.R, k = this.i(n), p = R.parent[k]; if (p < 0) return this.P[k]; return this.P[k].copy(R.rest[k]).sub(R.rest[p]).applyQuaternion(D[p]).add(this.at(R.names[p], D)); }
  private limb(a: string, b: string, c: string, rd: V, rh: V, T: V, pole: V, max = 0.995) {
    const R = this.R, S = this.at(a).clone(), la = R.rest[this.i(a)].distanceTo(R.rest[this.i(b)]), lb = R.rest[this.i(b)].distanceTo(R.rest[this.i(c)]), to = T.clone().sub(S), d = clamp(to.length(), Math.abs(la - lb) + 0.02, (la + lb) * max); to.normalize();
    const ca = (la * la + d * d - lb * lb) / (2 * la * d), h = Math.sqrt(Math.max(0, 1 - ca * ca)) * la, pp = pole.clone().addScaledVector(to, -pole.dot(to)).normalize(), E = S.clone().addScaledVector(to, ca * la).addScaledVector(pp, h), W = S.clone().addScaledVector(to, d), u = E.clone().sub(S).normalize(), f = W.clone().sub(E).normalize(), hg = u.clone().cross(f); if (hg.lengthSq() < 1e-5) hg.copy(pp).cross(u).negate(); hg.normalize();
    this.set(a, delta(rd, rh, u, hg)); const f0 = R.rest[this.i(c)].clone().sub(R.rest[this.i(b)]).normalize(); this.set(b, delta(f0, rh, f, hg)); return { E, W, f, hg };
  }
  private arm(s: 'L' | 'R', T: V, handQ: Qt, pole: V) {
    const a0 = A[s], hinge = a0.clone().cross(FW).normalize(), r = this.limb('uarm' + s, 'farm' + s, 'hand' + s, a0, hinge, T, pole);
    // Metade da torção do punho vai para o antebraço.
    const fq = this.tq[this.i('farm' + s)], b1 = BN[s].clone().applyQuaternion(fq), b2 = BN[s].clone().applyQuaternion(handQ), p1 = b1.addScaledVector(r.f, -b1.dot(r.f)).normalize(), p2 = b2.addScaledVector(r.f, -b2.dot(r.f)).normalize(), ang = Math.atan2(p1.clone().cross(p2).dot(r.f), clamp(p1.dot(p2), -1, 1));
    const tw = new THREE.Quaternion().setFromAxisAngle(r.f, clamp(ang * (this.person ? 0.85 : 0.6), -1.7, 1.7)); /* nas pessoas o giro é de um osso próprio, que cresce até o punho: a manga não torce no cotovelo */ if (this.person) this.set('tw' + s, tw.multiply(fq)); else fq.premultiply(tw); this.set('hand' + s, handQ);
  }
  private leg(s: 'L' | 'R', T: V, toeYaw: number, pitch = 0) { const r0 = this.R, rd = r0.rest[this.i('shin' + s)].clone().sub(r0.rest[this.i('thigh' + s)]).normalize(), hinge = rd.clone().cross(v(0, 0, -1)).normalize(), fw = v(Math.sin(toeYaw), 0, Math.cos(toeYaw)); this.limb('thigh' + s, 'shin' + s, 'foot' + s, rd, hinge, T, fw, 0.999); const q = RY(toeYaw).multiply(RX(pitch)); this.set('foot' + s, q); this.set('toe' + s, pitch > 0 ? RY(toeYaw).multiply(RX(pitch * 0.35)) : q); }
  /** Dedos: flexão por falange e abertura lateral, relativas à mão. */
  private fingers(s: 'L' | 'R', H: Qt, curl: number[][], spread: number[]) {
    const ax = A[s].clone().cross(BN[s]).normalize().negate(), k = s === 'L' ? 1 : -1; // flexiona na direção da palma
    for (let f = 0; f < 5; f++) { let q = H.clone().multiply(new THREE.Quaternion().setFromAxisAngle(BN[s], spread[f] * k)); const th = f === 0; for (let j = 0; j < 3; j++) { const axis = th ? A[s].clone().multiplyScalar(0.55 * k).addScaledVector(ax, 0.8).normalize() : ax; q = q.clone().multiply(new THREE.Quaternion().setFromAxisAngle(axis, curl[f][j])); this.set(`f${f}${'abc'[j]}${s}`, q); } }
  }

  update(dt: number, I: AvatarInput, spec: TableSpec) {
    if (!rig) return;
    this.t += dt; const L = this.look, h = L.height, inv = RY(-I.yaw), toL = (p: V) => p.clone().sub(this.group.position).applyQuaternion(inv).divideScalar(h), dL = (p: V) => p.clone().applyQuaternion(inv);
    this.group.position.copy(I.pos); this.group.quaternion.copy(RY(I.yaw)); const breathe = Math.sin(this.t * 1.5) * 0.012, sway = Math.sin(this.t * 0.6) * 0.008 + Math.sin(this.t * 0.95) * 0.055 * (I.drunk ?? 0); const I0 = new THREE.Quaternion(); for (const q of this.tq) q.copy(I0);
    if (I.gesture !== this.lastG) { this.lastG = I.gesture; this.gt = 0; } this.gt += dt;
    const g = I.gesture, main: 'L' | 'R' = this.lefty ? 'L' : 'R', off: 'L' | 'R' = this.lefty ? 'R' : 'L', ms = this.lefty ? 1 : -1; // lado da mão que empunha em x local
    const relaxed = [[0.15, 0.2, 0.2], [0.35, 0.4, 0.3], [0.42, 0.45, 0.3], [0.5, 0.5, 0.35], [0.55, 0.5, 0.35]], fist = [[0.35, 0.5, 0.5], [1.2, 1.45, 0.9], [1.25, 1.5, 0.9], [1.3, 1.5, 0.9], [1.3, 1.45, 0.9]], zero = [0, 0, 0, 0, 0];
    let k = 16, hip = v(0, 0.95, 0); this.cueOn = false; this.chalkPos = null; this.rub = -1; this.cueRoll = 0; this.held = null; this.cube = null;
    const spine = (p: number, y: number, r = 0) => { const f = (a: number, b: number) => RY(y * b).multiply(RX(p * a)).multiply(new THREE.Quaternion().setFromAxisAngle(FW, r * b)); this.set('hips', f(0.25, 0.35)); this.set('spine', f(0.55, 0.6)); this.set('chest', f(1, 1)); for (const s of ['L', 'R']) this.set('clav' + s, f(1, 1)); };
    const headTo = (pitch: number, yaw: number) => { const q = RY(yaw).multiply(RX(pitch)); this.set('head', q); this.set('neck', this.tq[this.i('chest')].clone().slerp(q, 0.5)); };
    const hang = (s: 'L' | 'R', swing: number) => { const sx = s === 'L' ? 1 : -1, S = this.at('uarm' + s).clone(), T = S.clone().add(v(sx * 0.075, -0.50 + Math.abs(swing) * 0.05, 0.05 + swing * 0.26)); const H = delta(A[s], BN[s], v(sx * 0.05, -0.96, 0.18 + swing * 0.5).normalize(), v(sx, 0.05, 0.15)); this.arm(s, T, H, v(sx * 0.35, 0, -1)); this.fingers(s, H, relaxed, zero); };
    const grip = (s: 'L' | 'R', T: V, dir: V, palm: V) => { const H = delta(A[s], BN[s], dir, palm); this.arm(s, T, H, v(s === 'L' ? 0.6 : -0.6, -0.2, -1)); this.fingers(s, H, fist, zero); return H; };

    if (I.aim) {
      // ---------- mira e golpe ----------
      k = 22; const a = I.aim, st = stance(spec, { x: a.cue.x, z: a.cue.z, dir: a.dir }, this.lefty), R = spec.ballRadius, up = Math.sin(a.elev), fl = Math.cos(a.elev), D = v(st.d.x * fl, -up, st.d.z * fl), rt = st.r, top = spec.height;
      const tip = a.cue.clone().addScaledVector(D, -(R + 0.004 + Math.max(-0.2, a.pull))).addScaledVector(rt, a.ox * R).addScaledVector(UP, a.oy * R * fl); this.cueOn = true; this.cueTip.copy(tip); this.cueDir.copy(D);
      const along = (s: number) => a.cue.clone().addScaledVector(D, -s).addScaledVector(rt, a.ox * R).addScaledVector(UP, a.oy * R * fl), rest = a.rest || st.rest;
      const steep = THREE.MathUtils.smoothstep(a.elev, 0.6, 1.05), mix = THREE.MathUtils.lerp, aside = THREE.MathUtils.smoothstep(a.elev, 0.12, 0.42), away = -0.27 * aside * (1 - steep); /* salto: o corpo sai de lado para o taco passar rente ao ombro. taco em pé: corpo mais ereto, mão de trás no alto e a de apoio plantada ao lado da branca */ const sd = st.side, bridgeS = mix(rest ? 0.62 : clamp(st.s - 0.70, 0.19, 0.30), 0.22, steep), Br = along(bridgeS), inX = Math.abs(Br.x) < spec.length / 2 - 0.01 && Math.abs(Br.z) < spec.width / 2 - 0.01, base = inX ? top : top + spec.railTop;
      const eyeS = st.s - (rest ? 0.20 : 0.31), head = along(eyeS).addScaledVector(UP, rest ? 0.50 : 0.215); if (aside > 0) head.addScaledVector(rt, away * sd).setY(Math.min(head.y, mix(9, 1.52, aside))); if (steep > 0) head.lerp(a.cue.clone().addScaledVector(st.d, -Math.max(0.46, st.s - 0.42)).addScaledVector(rt, -0.10 * sd).setY(Math.min(1.60, top + 0.72)), steep); const hf = toL(head), lat = dL(rt), fw = dL(st.d), gripP = along(mix(CUE_GRIP + Math.max(-0.2, a.pull) + (rest ? 0.12 : 0.08) - 0.14 * aside, 0.60 + Math.max(-0.2, a.pull), steep)); // punho acompanha o recuo
      const hy = rest ? 0.93 : 0.90, hipL = toL(v(st.hips.x, 0, st.hips.z).addScaledVector(rt, (-0.085 + away * 0.8) * sd)); hip = v(hipL.x, hy, hipL.z);
      const chestT = hf.clone().addScaledVector(fw, -0.115).addScaledVector(UP, -0.10).addScaledVector(lat, -0.02 * sd), sp = chestT.clone().sub(hip), pit = Math.atan2(Math.hypot(sp.x, sp.z), sp.y), yw = Math.atan2(fw.x, fw.z), tw = -0.42 * sd;
      // tronco inclinado na direção da mira, ombro de trás aberto
      const lean = delta(UP, FW, sp.normalize(), v(Math.sin(yw + tw), 0, Math.cos(yw + tw)).addScaledVector(UP, -0.6)); const hq = RY(yw + tw * 1.25).multiply(RX(pit * 0.52)); this.set('hips', hq); this.set('spine', hq.clone().slerp(lean, 0.6)); this.set('chest', lean); for (const s of ['L', 'R'] as const) this.set('clav' + s, lean);
      // corrige o quadril para a cabeça cair no lugar certo
      this.P[this.i('hips')].copy(hip); const err = chestT.sub(this.at('neck')); hip.add(v(clamp(err.x, -0.3, 0.3), clamp(err.y, -0.22, 0.1), clamp(err.z, -0.3, 0.3)));
      this.P[this.i('hips')].copy(hip); headTo(a.elev * 0.3 + 0.10, yw); this.gaze.set(0, 0.10, 1);
      // mão de apoio: palma no pano (ou na madeira), taco no V do polegar com o indicador
      const wb = Br.clone().addScaledVector(st.d, -0.082 - 0.04 * steep).addScaledVector(rt, (-0.040 - 0.05 * steep) * sd); wb.y = base + 0.034; const bd = dL(st.d).addScaledVector(lat, 0.24 * sd).addScaledVector(UP, -0.10).normalize();
      if (rest) { const hb = along(1.0).addScaledVector(rt, -0.11 * sd); hb.y = top + spec.railTop + 0.055; const H = delta(A[off], BN[off], dL(st.d).addScaledVector(UP, -0.12).normalize(), UP.clone()); this.arm(off, toL(hb), H, lat.clone().multiplyScalar(-sd).addScaledVector(UP, -0.3)); this.fingers(off, H, fist, zero); }
      else { const H = delta(A[off], BN[off], bd, UP.clone().addScaledVector(lat, 0.10 * sd)); this.arm(off, toL(wb), H, lat.clone().multiplyScalar(-0.9 * sd).addScaledVector(UP, -0.5)); this.fingers(off, H, [[-0.30, -0.25, -0.1], [0.34, 0.42, 0.25], [0.18, 0.42, 0.3], [0.14, 0.44, 0.3], [0.14, 0.42, 0.3]], [0.30, 0.10, -0.06, -0.22, -0.40].map((q) => q * -1)); }
      // mão de trás: cotovelo alto, punho seguindo a empunhadura
      const cueL = dL(D), hUp = v(0, -1, 0).addScaledVector(fw, 0.10).lerp(fw.clone().addScaledVector(lat, -0.35 * sd), steep).normalize(), gw = toL(gripP).addScaledVector(UP, 0.075 * (1 - steep)).addScaledVector(lat, (0.012 + 0.03 * steep) * sd).addScaledVector(fw, -0.075 * steep), H = delta(A[main], BN[main], hUp, lat.clone().multiplyScalar(sd).addScaledVector(cueL, -0.25 * steep)); this.arm(main, gw, H, UP.clone().multiplyScalar(1.6 - 1.7 * THREE.MathUtils.smoothstep(a.elev, 0.06, 0.3) - 0.2 * steep).addScaledVector(fw, -0.9).addScaledVector(lat, (0.5 + 0.7 * aside) * sd)); this.fingers(main, H, [[0.4, 0.4, 0.4], [1.0, 1.2, 0.8], [0.95, 1.2, 0.8], [0.8, 1.0, 0.7], [0.6, 0.9, 0.6]], zero);
      const fy = -I.pos.y / h, ank = 0.085, f1 = toL(st.hips.clone().addScaledVector(rt, (0.02 + away * 0.8) * sd).addScaledVector(st.d, -0.16)), f2 = toL(st.hips.clone().addScaledVector(rt, (-0.30 + away * 0.8) * sd).addScaledVector(st.d, 0.10)); f1.y = f2.y = fy + ank + (I.pos.y ? I.pos.y / h : 0); this.leg(main, f1, yw - 0.75 * sd); this.leg(off, f2, yw - 0.25 * sd);
    } else if (I.state === 'sentado') {
      k = 14;
      hip = v(0, 0.50 / h + 0.10, -0.02); this.P[this.i('hips')].copy(hip); spine(0.06 + breathe, 0); headTo(I.pitch * 0.8, 0);
      for (const s of ['L', 'R'] as const) { const sx = s === 'L' ? 1 : -1; this.leg(s, v(sx * 0.13, 0.085, 0.42), sx * 0.12); const H = delta(A[s], BN[s], v(-sx * 0.25, -0.25, 1).normalize(), v(sx * 0.15, 1, 0.1)); this.arm(s, v(sx * 0.16, hip.y + 0.125, 0.24), H, v(sx, -0.2, -0.6)); this.fingers(s, H, relaxed, zero); }
    } else {
      // ---------- em pé, andando, agachado ----------
      const mv = clamp(I.speed / 1.4, 0, 1.5), cr = I.crouch; this.phase += dt * (2.2 + I.speed * 3.6) * (mv > 0.05 ? 1 : 0); const ph = this.phase, stride = 0.30 * Math.min(1.25, mv);
      hip = v(sway * (1 - Math.min(1, mv)) * 2 + Math.sin(ph) * 0.012 * mv, 0.945 - cr * 0.42 - 0.022 * mv + Math.cos(ph * 2) * 0.012 * mv, -cr * 0.10); this.P[this.i('hips')].copy(hip); spine(0.03 + breathe + cr * 0.55 + mv * 0.04, Math.sin(ph) * 0.10 * mv, sway); headTo(I.pitch, 0);
      for (const [s, o] of [['L', 0], ['R', Math.PI]] as const) { const sx = s === 'L' ? 1 : -1, c = Math.cos(ph + o), lift = Math.max(0, -Math.sin(ph + o)); this.leg(s, v(sx * (0.085 + 0.03 * cr), 0.085 + lift * 0.095 * Math.min(1, mv), 0.0 + c * stride + (mv < 0.05 ? sx * 0.035 + cr * sx * 0.12 : 0) - cr * 0.05), sx * 0.14, mv > 0.05 ? lift * 0.55 - Math.max(0, c) * 0.18 * mv : 0); }
      const sw = Math.sin(ph) * 0.55 * Math.min(1, mv); hang('L', -sw); hang('R', sw);
      const held = I.hasCue && !I.cased, chalk = g === 'giz' && held, gt = this.gt, cw = chalk ? ease(gt, 0, 0.45) * (1 - ease(gt, 2.95, 3.3)) : 0, mix = THREE.MathUtils.lerp;
      if (held) {
        // taco de pé, apoiado no chão, ou inclinado ao andar; no giz ele sobe cruzado, com a sola perto dos olhos
        const tilt = Math.min(1, mv), px = ms * mix(0.30 - 0.04 * tilt, 0.25, cw), hz = mix(0.17 + 0.05 * tilt, 0.27, cw), cy = mix(1.02 + 0.02 * tilt - cr * 0.3, 0.98, cw), D = v(-ms * mix(0.06, 0.42, cw), 1, mix(-0.10 + 0.55 * tilt, 0.42, cw)).normalize(), G = v(px, cy, hz); grip(main, G.clone().add(v(ms * 0.075, -0.01, -0.02)), v(-ms * 0.8, 0.1, 0.6).normalize(), v(ms * 0.75, 0, 0.7).normalize()); this.fingers(main, this.tq[this.i('hand' + main)], fist, zero);
        const butt = mix(cy / Math.max(0.5, D.y), 1.05, cw), tip = G.clone().addScaledVector(D, CUE - butt - 0.02 + (tilt > 0.1 ? -0.10 * (1 - cw) : 0)); this.cueOn = true; this.cueTip.copy(tip).multiplyScalar(h).applyQuaternion(this.group.quaternion).add(this.group.position); this.cueDir.copy(D).applyQuaternion(this.group.quaternion);
        if (chalk) {
          // o cubo sai do bolso preso entre polegar, indicador e médio, encaixa na sola e vai e volta em torno dela
          // enquanto a outra mão rola o taco para o lado contrário
          k = 48; const s = off, sx = -ms, r = gt - 0.95, on = ease(gt, 0.95, 1.15) * (1 - ease(gt, 2.5, 2.65)), near = ease(gt, 0.45, 0.95) * (1 - ease(gt, 2.65, 3.1)); this.rub = on > 0.5 ? r : -1; this.cueRoll = -Math.sin(r * 6.4) * 0.8 * on;
          const mir = (q: V) => v(q.x * sx, q.y, q.z), c0 = mir(PINCH.c), f0 = mir(PINCH.f), n0 = mir(PINCH.n), u0 = f0.clone().cross(n0); if (u0.z < 0) u0.negate();
          const F = v(-sx * 0.75, 0.12, 0.62), reach = c0.clone().addScaledVector(u0, -c0.dot(u0)).normalize(), H0 = delta(reach, u0, F.addScaledVector(D, -F.dot(D)).normalize(), D), N = n0.clone().applyQuaternion(H0), Q0 = new THREE.Quaternion().setFromRotationMatrix(_m.makeBasis(N, D, N.clone().cross(D)));
          const lean = v(1, 0, 0).applyAxisAngle(D, r * 5.2), turn = new THREE.Quaternion().setFromAxisAngle(lean.addScaledVector(D, -lean.dot(D)).normalize(), 0.13 * on).multiply(new THREE.Quaternion().setFromAxisAngle(D, Math.sin(r * 6.4) * 0.34 * on)), lift = 0.0015 * Math.max(0, Math.sin(r * 5.2)) * on + (1 - on) * 0.035;
          const wr = c0.addScaledVector(u0, -0.0125).negate(), HT = turn.clone().multiply(H0), PT = tip.clone().addScaledVector(D, lift).add(wr.clone().applyQuaternion(HT)), HP = delta(A[s], BN[s], v(-sx * 0.15, -0.95, 0.25).normalize(), v(sx, 0.05, 0.15)), PP = v(sx * 0.235, 0.93, 0.07), H = HP.slerp(HT, near), P = PP.lerp(PT, near).add(v(sx * 0.04, 0, 0.06).multiplyScalar(Math.sin(near * Math.PI)));
          this.arm(s, P, H, v(sx, -0.75, -0.2)); this.fingers(s, H, PINCH.curl, PINCH.spread);
          if (gt > 0.3 && gt < 3.15) this.cube = { s, at: wr.negate(), q: H0.invert().multiply(Q0) };
          headTo(0.30 * cw, ms * -0.10 * cw);
        }
      }
      const ox = -ms;
      if (g === 'aceno') { const w = Math.sin(this.gt * 9) * 0.35, H = delta(A[off], BN[off], v(ox * 0.25 + w * 0.6, 1, 0.1).normalize(), v(0, 0, -1)); this.arm(off, v(ox * (0.34 + w * 0.10), 1.62, 0.20), H, v(ox, -0.8, -0.3)); this.fingers(off, H, [[0, 0, 0], [0.05, 0.1, 0.05], [0.05, 0.1, 0.05], [0.05, 0.1, 0.05], [0.05, 0.1, 0.05]], [0.2, 0.1, 0, -0.1, -0.2]); }
      if (g === 'joinha') { const H = delta(A[off], BN[off], v(-ox * 0.35, 0.1, 1).normalize(), v(ox, 0.15, 0.2)); this.arm(off, v(ox * 0.20, 1.24, 0.38), H, v(ox * 0.6, -1, -0.4)); this.fingers(off, H, [[-0.5, -0.2, -0.1], ...fist.slice(1)], [-0.4, 0, 0, 0, 0]); }
      if (g === 'cabeca') headTo(I.pitch + 0.08, Math.sin(this.gt * 9) * 0.32);
      if (g === 'palmas') { const c = Math.abs(Math.sin(this.gt * 9)) * 0.09; for (const s of ['L', 'R'] as const) { const sx = s === 'L' ? 1 : -1, H = delta(A[s], BN[s], v(-sx * 0.15, 0.55, 0.9).normalize(), v(sx, 0, 0.05)); this.arm(s, v(sx * (0.045 + c), 1.20, 0.30), H, v(sx, -0.9, -0.2)); this.fingers(s, H, relaxed.map((q) => q.map((r) => r * 0.3)), zero); } this.cueOn = false; }
      if (g && !I.aim) this.express(g, I, main, off, ms, relaxed, fist, spine, headTo, (q) => { hip = q; this.P[this.i('hips')].copy(q); }, (n) => { k = n; });
      const gz = I.lookAt ? toL(I.lookAt).sub(v(0, 1.62, 0)).normalize().applyQuaternion(this.tq[this.i('head')].clone().invert()) : v(Math.sin(this.t * 0.37) * 0.08, 0, 1); if (gz.z > 0.5) this.gaze.lerp(gz.set(clamp(gz.x, -0.4, 0.4), clamp(gz.y, -0.3, 0.3), 1), 1 - Math.exp(-8 * dt));
    }
    if (!I.aim) this.object(I, off, -ms, toL, spine, headTo, relaxed, zero, hip);
    if (this.person) this.express2(dt, g, this.gt, I.drunk ?? 0);
    // suaviza e grava nos ossos
    const R = this.R, f = this.fresh ? 1 : 1 - Math.exp(-k * dt); this.hipsOff.lerp(hip, f); this.fresh = false;
    for (let i = 0; i < R.names.length; i++) this.dq[i].slerp(this.tq[i], f);
    const wq: Qt[] = R.restQ.map((q, i) => this.dq[i].clone().multiply(q));
    for (let i = 0; i < R.names.length; i++) { const p = R.parent[i], b = this.bones[i]; if (p < 0) { b.position.copy(this.hipsOff); b.quaternion.copy(wq[i]); } else { const iq = wq[p].clone().invert(); b.position.copy(R.rest[i]).sub(R.rest[p]); if (!this.person && /^(farm|hand)/.test(R.names[i])) b.position.multiplyScalar(L.arms); b.position.applyQuaternion(R.restQ[p].clone().invert()); b.quaternion.copy(iq.multiply(wq[i])); } }
    this.group.updateMatrixWorld(true); this.bones[this.i('head')].getWorldPosition(this.headPos);
    // o cubo segue a mão já suavizada, então nunca se solta dos dedos
    if (this.cube) { const c = this.cube, q = this.group.quaternion.clone().multiply(this.dq[this.i('hand' + c.s)]); this.chalkPos = this.boneWorld('hand' + c.s).add(c.at.applyQuaternion(q).multiplyScalar(this.look.height)); this.chalkQ.copy(q).multiply(c.q); }
    this.stow(I, h);
    if (I.bottle !== null && I.bottle !== undefined) this.carry(off, VESSELS[I.vessel ?? 0].grip); else this.bottlePos = null;
    this.podPos = null; if (I.pod && !this.bottlePos && !I.aim) this.carryPod(off);
    this.prop = null; const hd = this.held as { k: Prop; s: 'L' | 'R' } | null; if (hd) { const q = this.group.quaternion.clone().multiply(this.dq[this.i('hand' + hd.s)]), U = FW.clone().applyQuaternion(q), tip = hd.k === 'petisco'; this.prop = { k: hd.k, p: this.boneWorld('hand' + hd.s).addScaledVector(A[hd.s].clone().applyQuaternion(q), (tip ? 0.15 : PALM[0]) * h).addScaledVector(BN[hd.s].clone().applyQuaternion(q), -(tip ? 0.035 : PALM[1]) * h), q: new THREE.Quaternion().setFromUnitVectors(UP, U) }; }
  }
  /** Estojo: nas costas, em diagonal, ou trazido para a frente e aberto durante o gesto. */
  private stow(I: AvatarInput, h: number) {
    this.caseAt = null; if (!this.look.cueCase || I.state === 'sentado') return; const t = I.gesture === 'estojo' ? this.gt : -1, side = this.lefty ? 1 : -1, near = t < 0 ? 0 : ease(t, 0.1, 0.85) * (1 - ease(t, 2.75, 3.45));
    const q = this.group.quaternion.clone().multiply(this.dq[this.i('chest')]), b = this.look.build - 0.4, fat = Math.max(0, b) * 0.05 + (this.look.frame === 2 ? 0.02 : 0) + (this.look.top === 2 || this.look.top === 3 ? 0.012 : 0), back = v(0, 0.035, -0.172 - fat).applyQuaternion(q).multiplyScalar(h).add(this.boneWorld('chest')), Qb = q.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, Math.PI, side * 1.02)));
    if (near > 0) { const g = this.group, ang = Math.PI * (1 - near), front = v(-side * 0.16 + Math.sin(ang) * -side * 0.42, 1.03 - I.crouch * 0.4, 0.37 * Math.cos(ang)).multiplyScalar(h).applyQuaternion(g.quaternion).add(g.position), Qf = g.quaternion.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.4, Math.PI, 0))), k = ease(near, 0, 0.5); back.lerp(front, k); Qb.slerp(Qf, ease(near, 0.15, 0.85)); }
    this.caseAt = back; this.caseQ.copy(Qb); this.caseOpen = t < 0 ? 0 : ease(t, 0.95, 1.35) * (1 - ease(t, 2.3, 2.7));
  }
  caseAt: V | null = null; caseQ = new THREE.Quaternion(); caseOpen = 0;
  /** Gestos de corpo, e danças: tudo o que não depende de um ponto do salão. */
  private express(g: string, I: AvatarInput, main: 'L' | 'R', off: 'L' | 'R', ms: number, relaxed: number[][], fist: number[][], spine: (p: number, y: number, r?: number) => void, headTo: (p: number, y: number) => void, hips: (q: V) => void, speed: (n: number) => void) {
    const t = this.gt, ox = -ms, z5 = [0, 0, 0, 0, 0], flat = [[0, 0.1, 0.05], [0.06, 0.1, 0.05], [0.06, 0.1, 0.05], [0.08, 0.1, 0.05], [0.1, 0.12, 0.05]], cy = 0.945 - I.crouch * 0.42, S2_ = ['L', 'R'] as const, X = (s: 'L' | 'R') => (s === 'L' ? 1 : -1);
    const put = (s: 'L' | 'R', T: V, dir: V, back: V, pole: V, curl: number[][], spread = z5) => { const H = delta(A[s], BN[s], dir.normalize(), back); this.arm(s, T, H, pole); this.fingers(s, H, curl, spread); };
    const feet = (f: (s: 'L' | 'R', o: number) => [number, number, number, number]) => { for (const s of S2_) { const [x, y, zf, yaw] = f(s, s === 'L' ? 0 : Math.PI); this.leg(s, v(X(s) * 0.095 + x, 0.085 + Math.max(0, y), zf), X(s) * 0.14 + yaw, Math.max(0, y) * 4); } }, still = () => feet(() => [0, 0, 0, 0]);
    if (g === 'comemorar') { const j = Math.abs(Math.sin(t * 6.2)); hips(v(0, cy + 0.02 * j, 0)); spine(-0.10, 0); still(); for (const s of S2_) put(s, v(X(s) * 0.27, 1.80 + 0.09 * j, 0.10), v(X(s) * 0.12, 1, 0.05), v(X(s) * 0.4, 0, -1), v(X(s), -0.6, 0.1), fist); headTo(-0.28, 0); this.cueOn = false; }
    else if (g === 'reverencia') { const b = ease(t, 0, 0.7) * (1 - ease(t, 1.5, 2.3)); hips(v(0, cy - 0.03 * b, -0.10 * b)); spine(0.95 * b, 0); headTo(0.75 * b, 0); still(); const c = this.at('chest').clone(); put(off, c.clone().add(v(ox * 0.02, -0.12, 0.17 + 0.05 * b)), v(-ox, -0.05, 0.15), v(0, 0.2, 1), v(ox, -0.7, 0), flat); put(main, c.clone().add(v(ms * (0.25 + 0.30 * b), -0.15 + 0.1 * b, -0.12)), v(ms, -0.2, -0.2), v(0, 1, 0), v(ms * 0.3, -1, -0.5), flat); this.cueOn = false; }
    else if (g === 'testa') { headTo(0.34, Math.sin(Math.max(0, t - 0.6) * 5) * 0.12); const hd = this.at('head').clone().add(v(0, 0.085, 0.10).applyQuaternion(this.tq[this.i('head')])); put(off, hd.add(v(ox * 0.10, -0.03, 0.045)), v(-ox * 0.9, 0.42, -0.10), v(0.1 * ox, 0.25, 1), v(ox * 0.7, -1, 0.3), relaxed.map((q) => q.map((r) => r * 0.5))); }
    else if (g === 'bracos') { spine(-0.03, 0); headTo(I.pitch + 0.06, 0.05 * Math.sin(t * 2)); const c = this.at('chest').clone(); put(off, c.clone().add(v(-ox * 0.10, -0.05, 0.215)), v(-ox, 0.18, -0.25), v(0, 0.15, 1), v(ox, -0.75, 0.25), relaxed); put(main, c.clone().add(v(ox * 0.09, -0.115, 0.255)), v(ox, 0.06, -0.20), v(0, 0.2, 1), v(ms, -0.75, 0.25), relaxed); this.cueOn = false; }
    else if (g === 'silencio') { headTo(I.pitch + 0.04, 0); const m = this.at('head').clone().add(v(0, 0.012, 0.125).applyQuaternion(this.tq[this.i('head')])), d = v(-ox * 0.42, 0.90, -0.12).normalize(); put(off, m.addScaledVector(d, -0.165).add(v(0, 0.02, 0.012)), d, v(ox * 0.5, 0.1, 1), v(ox * 0.8, -1, 0), [[0.5, 0.6, 0.5], [0, 0.03, 0.02], ...fist.slice(2)]); }
    else if (g === 'chamar') { const c = 0.5 + 0.5 * Math.sin(t * 8.5); put(off, v(ox * 0.22, 1.20, 0.42), v(-ox * 0.08, 0.35, 1), v(ox * 0.1, -1, 0.3), v(ox * 0.6, -1, -0.4), [[0.1, 0.2, 0.1], [1.0 * c, 1.1 * c, 0.6 * c], [1.05 * c, 1.1 * c, 0.6 * c], [1.1 * c, 1.1 * c, 0.6 * c], [1.15 * c, 1.1 * c, 0.6 * c]]); headTo(I.pitch - 0.08 * c, 0); }
    else if (g === 'estojo') {
      const n = ease(t, 0.1, 0.85) * (1 - ease(t, 2.75, 3.45)), w = ease(t, 1.35, 1.6) * (1 - ease(t, 2.1, 2.35)), sh = this.at('uarm' + off).clone().add(v(ox * 0.10, -0.48, -0.02)), T = sh.lerp(v(ox * (0.18 + 0.16 * Math.sin(Math.PI * n)), 0.955 - I.crouch * 0.4, 0.30 * n - 0.12 * (1 - n)), ease(t, 0, 0.3) * (1 - ease(t, 3.3, 3.6)));
      headTo(0.42 * n + I.pitch * (1 - n), ox * 0.12 * n); put(off, T, v(-ox * 0.55, -0.1, 0.9), v(0, -1, 0.15), v(ox, -0.6, -0.5), relaxed); if (!I.hasCue || I.cased) put(main, v(ms * (0.24 - 0.12 * w), 1.10 + 0.04 * Math.sin(t * 9) * w, 0.20 + 0.17 * n), v(-ms * 0.4, -0.35, 1), v(0, 1, 0.2), v(ms, -0.7, -0.4), relaxed);
    }
    else if (g === 'escorregar') {
      // os dois pés sobem na frente, senta no chão com as mãos atrás, e levanta devagar
      const d = ease(t, 0.06, 0.44) * (1 - ease(t, 1.45, 2.3)), up = ease(t, 0, 0.18) * (1 - ease(t, 0.26, 0.48)), hy = cy + (0.15 - cy) * d; speed(30); this.cueOn = false; hips(v(0, hy, -0.12 * d)); spine(-0.42 * d - 0.35 * up, 0.10 * Math.sin(t * 7) * d); headTo(0.10 * d - 0.3 * up, 0.16 * Math.sin(t * 5) * d * ease(t, 0.6, 0.9)); feet(() => [0.05 * d, 0.42 * up + 0.015 * d, 0.66 * d + 0.12 * up, 0.2 * d]);
      for (const s of S2_) { const c = this.at('uarm' + s).clone(), air = v(X(s) * 0.55, hy + 0.62, 0.05 + 0.1 * Math.sin(t * 20)), floor = v(X(s) * 0.33, 0.075, -0.50), hang = c.clone().add(v(X(s) * 0.10, -0.50, 0.08)), a = ease(t, 0.02, 0.18) * (1 - ease(t, 0.30, 0.48)), b = d * (1 - a), T = hang.lerp(floor, b).lerp(air, a); put(s, T, v(X(s) * (0.2 + 0.7 * a), -0.9 + 0.75 * b + 1.2 * a, 0.2 - 0.9 * b * (1 - a)), v(X(s) * 0.3, 0.6 + 0.4 * b, 0.6 * (1 - b)), v(X(s), 0.2, -1), relaxed.map((q) => q.map((r) => r * (1 - 0.7 * d)))); }
    } else if (g === 'atirar') {
      // arma o braço atrás da orelha e solta por cima do ombro
      const a = ease(t, 0, 0.22), b = ease(t, 0.24, 0.42), c = ease(t, 0.52, 0.88), hang = this.at('uarm' + off).clone().add(v(ox * 0.10, -0.5, 0.08)), T = hang.clone().lerp(v(ox * 0.33, 1.63, -0.20), a).lerp(v(ox * 0.10, 1.40, 0.50), b).lerp(hang, c), d = v(ox * 0.05, -0.96, 0.18).lerp(v(ox * 0.1, 0.9, -0.45), a).lerp(v(0, -0.15, 1), b).lerp(v(ox * 0.05, -0.96, 0.18), c); speed(40); spine(0.03 - 0.10 * a * (1 - b) + 0.22 * b * (1 - c), ox * (0.38 * a * (1 - b) - 0.34 * b * (1 - c))); put(off, T, d, v(ox * 0.4, 0.5, -0.6 + 1.2 * b), v(ox, -0.4, -0.5), relaxed.map((q) => q.map((r) => r * (2.2 - 2 * b))));
    } else if (g === 'puxar') {
      const m = clamp(I.speed / 1, 0, 1); spine(0.16 + 0.05 * m, 0.05 * Math.sin(this.phase) * m); headTo(I.pitch * 0.7 + 0.08, 0); this.cueOn = false; const bag = I.bottle !== null && I.bottle !== undefined; for (const s of S2_) if (!bag || s === main) put(s, v(X(s) * 0.17, 0.955, 0.335), v(-X(s) * 0.25, -0.35, 1), v(X(s) * 0.15, 1, 0.35), v(X(s), -0.8, -0.5), fist.map((q, i) => (i ? q.map((r) => r * 0.75) : q)));
    }
    else if (DANCE.has(g) && I.speed < 0.5) {
      this.cueOn = false; const w = Math.PI * 2;
      if (g === 'samba') { const b = t * w * 1.75, u = Math.sin(b); speed(26); hips(v(u * 0.055, cy - 0.03 + 0.012 * Math.cos(b * 2), 0)); spine(0.07, u * 0.30, -u * 0.10); headTo(0, -u * 0.10); feet((s, o) => [0.015 * X(s), 0.055 * Math.max(0, Math.cos(b + o)), 0.10 * Math.sin(b + o), 0.10 * Math.sin(b + o)]); for (const s of S2_) { const q = Math.sin(b + (s === 'L' ? 0 : Math.PI)); put(s, v(X(s) * (0.40 + 0.04 * q), 1.17 + 0.07 * q, 0.24 + 0.05 * q), v(X(s) * 0.55, 0.20 + 0.3 * q, 0.7), v(X(s) * 0.3, 1, -0.2), v(X(s), -0.7, -0.5), relaxed.map((c) => c.map((r) => r * 0.6))); } }
      else if (g === 'forro') { const b = t * w * 0.95, u = Math.sin(b), c = Math.cos(b); speed(20); hips(v(u * 0.13, cy - 0.035 + 0.02 * Math.abs(c), 0)); spine(0.05, u * 0.20, -u * 0.07); headTo(0.03, 0.18 * u); feet((s, o) => [u * 0.13 * (0.75 + 0.25 * X(s) * u), 0.06 * Math.max(0, c * Math.cos(o)), 0.03 * u, 0]); put(off, v(ox * 0.10 + u * 0.10, 1.20, 0.36), v(-ox, 0.12, 0.35), v(0, 0.1, 1), v(ox, -0.7, 0), relaxed); put(main, v(ms * 0.46 + u * 0.10, 1.40 + 0.03 * c, 0.26), v(ms * 0.15, 0.9, 0.35), v(ms * 0.9, 0, -0.3), v(ms * 0.5, -1, -0.3), relaxed.map((q) => q.map((r) => r * 1.4))); }
      else if (g === 'passinho') { const b = t * w * 1.55; speed(30); hips(v(Math.sin(b) * 0.03, cy - 0.065 + 0.02 * Math.cos(b * 2), 0)); spine(0.12, Math.sin(b) * 0.22, 0); headTo(0.06, Math.sin(b * 0.5) * 0.2); feet((s, o) => { const q = Math.sin(b + o); return [-X(s) * 0.19 * Math.max(0, q), 0.07 * Math.max(0, Math.cos(b + o)), 0.16 * Math.max(0, q) - 0.05, X(s) * 0.25 * q]; }); for (const s of S2_) { const q = Math.sin(b + (s === 'L' ? Math.PI : 0)); put(s, v(X(s) * 0.21, 1.08 + 0.12 * q, 0.30), v(-X(s) * 0.35, 0.25 + 0.3 * q, 1), v(X(s), 0.3, 0), v(X(s), -0.8, -0.4), fist); } }
      else { const P: [number, number, number, number][] = [[1, -1, 0.35, 0], [-1, 1, -0.35, 0.3], [1, 1, 0, -0.3], [-1, -1, 0.2, 0.4], [1, 0, -0.45, 0], [0, 1, 0.45, 0]], n = P[Math.floor(t * 1.9) % P.length], e = Math.exp(-((t * 1.9) % 1) * 9) * Math.sin(t * 60) * 0.012; speed(34); hips(v(0, cy - 0.02 + (Math.floor(t * 1.9) % 2) * 0.03 + e, 0)); spine(0, n[2]); headTo(n[3] * 0.3, n[2] + n[3]); still(); for (const s of S2_) { const u = s === 'L' ? n[0] : n[1], q = v(X(s) * 0.36, 1.22 + u * 0.24 + e, 0.24).applyAxisAngle(UP, n[2]); put(s, q, v(0, u || 0.01, u ? 0.05 : 1).applyAxisAngle(UP, n[2]), v(X(s), 0, 0), v(X(s) * 1.2, u > 0 ? -0.6 : 0.4, -0.2), flat); } }
    }
  }
  /** Pegar o petisco ou mexer na churrasqueira e levar à boca. */
  private food(I: AvatarInput, s: 'L' | 'R', sx: number, toL: (p: V) => V, spine: (p: number, y: number, r?: number) => void, headTo: (p: number, y: number) => void, hip: V, busy: boolean) {
    const g = I.gesture, t = this.gt, R = I.reach?.[0], sk = !!I.skewer && g === 'comer', low = g === 'catar', reach = !R ? 0 : g === 'mexer' ? ease(t, 0, 0.45) : low ? ease(t, 0.05, 0.6) * (1 - ease(t, 0.95, 1.5)) : g === 'churras' ? ease(t, 0, 0.6) * (1 - ease(t, 1.05, 1.7)) : ease(t, 0, 0.5) * (1 - ease(t, 0.65, 1.15)); if (busy) this.cueOn = false;
    if (reach > 0) { this.P[this.i('hips')].copy(hip); spine(0.03 + I.crouch * 0.55 + reach * (low ? 0.55 : g === 'mexer' && R!.y > 1.05 ? 0.04 : 0.26), -sx * reach * 0.25); headTo(0.25 * reach + I.pitch * (1 - reach), 0); }
    const T = this.at('uarm' + s).clone().add(v(sx * 0.08, -0.5, 0.05)), H = delta(A[s], BN[s], v(sx * 0.05, -0.96, 0.18).normalize(), v(sx, 0.05, 0.15)); let curl = 0.5;
    if (R && reach > 0) { const rub = g === 'mexer' && R.y < 1.05 ? Math.sin(t * 13) * 0.045 : 0, p = toL(R).add(v(rub, 0, 0)), d = (low ? v(-sx * 0.1, -1, 0.45) : v(-sx * 0.12, -0.45, 1)).normalize(); T.lerp(p.addScaledVector(d, -0.15).add(v(0, 0.05, 0)), reach); H.slerp(delta(A[s], BN[s], d, v(sx * 0.2, 1, 0.3)), reach); }
    if (g === 'comer') { const chew = Math.sin(Math.max(0, t - 1.6) * 16) * 0.02 * (1 - ease(t, 2.3, 2.6)), m = sk ? ease(t, 0.1, 0.9) * (1 - ease(t, 2.1, 2.65)) - 0.35 * ease(t, 1.2, 1.45) * (1 - ease(t, 1.6, 1.9)) : ease(t, 0.85, 1.4) * (1 - ease(t, 1.75, 2.4)); headTo(-0.05 * m + chew + I.pitch * 0.4, 0); const mouth = this.at('head').clone().add(v(0, 0.012, 0.118).applyQuaternion(this.tq[this.i('head')]));
      if (sk) { const o = this.hold(s, mouth.add(v(sx * 0.21, -0.035, 0.05)), v(-sx, 0.14, -0.06).normalize(), v(sx * 0.2, -0.6, 1)); T.lerp(o.T, m); H.slerp(o.H, m); curl = 1.5; if (t < 2.35) this.held = { k: 'espeto', s }; } else { const d = v(-sx * 0.55, 0.42, -0.70).normalize(); T.lerp(mouth.addScaledVector(d, -0.165).add(v(0, -0.01, 0.02)), m); H.slerp(delta(A[s], BN[s], d, v(sx * 0.5, -0.3, 0.9)), m); if (t > 0.55 && t < 1.72) this.held = { k: 'petisco', s }; } }
    this.arm(s, T, H, v(sx * 0.8, -1, -0.35)); this.fingers(s, H, [[0.35, 0.4, 0.3], [0.55, 0.55, 0.3], [0.6, 0.6, 0.35], [0.7, 0.7, 0.45], [0.8, 0.8, 0.5]].map((q) => q.map((c) => c * (curl > 1 ? 1.35 : 1))), [0, 0, 0, 0, 0]);
  }
  /** Mão que segura a garrafa: `P` é o meio da pegada, `U` o eixo da garrafa e `back` para onde aponta o dorso. */
  private hold(s: 'L' | 'R', P: V, U: V, back: V) { const b = back.clone().addScaledVector(U, -back.dot(U)).normalize(), a = s === 'L' ? b.clone().cross(U) : U.clone().cross(b); return { T: P.clone().addScaledVector(a, -PALM[0]).addScaledVector(b, PALM[1]), H: delta(A[s], BN[s], a, b) }; }
  /** Pegar na geladeira, segurar, beber e apoiar na tabela, com a mão que não segura o taco. */
  private object(I: AvatarInput, s: 'L' | 'R', sx: number, toL: (p: V) => V, spine: (p: number, y: number, r?: number) => void, headTo: (p: number, y: number) => void, relaxed: number[][], zero: number[], hip: V) {
    const g = I.gesture, t = this.gt, has = I.bottle !== null && I.bottle !== undefined, R = I.reach, move = (g === 'pegar' || g === 'apoiar') && !!R?.length, sit = I.state === 'sentado'; if (g === 'comer' || g === 'churras' || g === 'mexer' || g === 'catar') this.food(I, has ? (s === 'L' ? 'R' : 'L') : s, has ? -sx : sx, toL, spine, headTo, hip, has); if (I.pod && !has) { if (!(g && HANDS.has(g))) this.vape(I, s, sx, toL, spine, headTo, zero, hip); return; } if (!has && !move) return; if (g && HANDS.has(g)) return;
    const h = this.look.height, K = VESSELS[I.vessel ?? 0], cup = K.h < 0.13, wrap = [[0.55, 0.5, 0.35], [0.72, 0.95, 0.6], [0.76, 0.98, 0.6], [0.8, 1.0, 0.62], [0.82, 1.0, 0.65]], hips = (p: number, y = 0) => { this.P[this.i('hips')].copy(hip); spine(p, y); };
    const w = g === 'beber' ? ease(t, 0, 0.75) * (1 - ease(t, 2.1, 2.8)) : 0, reach = move ? (g === 'pegar' ? ease(t, 0, 0.42) * (1 - ease(t, 1.3, 2.0)) : ease(t, 0, 0.5) * (1 - ease(t, 0.65, 1.15))) : 0;
    if (move && !sit) { hips(0.03 + reach * (g === 'apoiar' ? 0.34 : 0.2), -sx * reach * 0.3); headTo(0.2 * reach + I.pitch * (1 - reach), 0); }
    const up = v(sx * 0.10, 1, 0.16).normalize(), rest = sit ? v(sx * 0.19, hip.y + 0.27, 0.30) : v(sx * 0.215, 1.17 - I.crouch * 0.36, 0.33), H0 = this.hold(s, rest, up, v(sx, 0, -0.35)); let T = H0.T, H = H0.H;
    if (!has && !(move && reach > 0.02)) return;
    if (!has) { const hg = this.at('uarm' + s).clone().add(v(sx * 0.08, -0.5, 0.05)); T = hg; H = delta(A[s], BN[s], v(sx * 0.05, -0.96, 0.18).normalize(), v(sx, 0.05, 0.15)); }
    if (move) { const pts = R!.map((p) => toL(p)), a = pts[0], b = pts[pts.length - 1], q = g === 'pegar' ? ease(t, 0.5, 0.95) : 1, p = a.clone().lerp(b, q), o = this.hold(s, p.add(v(0, (K.grip / h) * q, 0)), UP, v(sx, 0, 0)); T.lerp(o.T, reach); H.slerp(o.H, reach); }
    if (w > 0) {
      // a cabeça vai para trás e a garrafa inclina mais conforme esvazia
      const tip = ease(t, 0.7, 1.35) * (1 - ease(t, 1.9, 2.25)); headTo(-0.42 * tip * w + I.pitch * 0.3, 0); const head = this.tq[this.i('head')], mouth = this.at('head').clone().add(v(0, 0.019, 0.112).applyQuaternion(head)), a = cup ? 1.25 - tip * (0.55 + 0.7 * (1 - (I.bottle ?? 1))) : 0.55 - tip * (0.62 + 0.75 * (1 - (I.bottle ?? 1))), U = v(-sx * 0.30, Math.sin(a), -Math.cos(a)).normalize(), P = mouth.addScaledVector(U, -(K.h - K.grip) / h).add(cup ? v(0, -0.012, K.r * 0.95) : v()), o = this.hold(s, P, U, v(sx, -0.45, 0.15)); T.lerp(o.T, w); H.slerp(o.H, w);
    }
    if (g === 'brindar' && R?.length) { const c = ease(t, 0, 0.6) * (1 - ease(t, 1.15, 1.8)), p = toL(R[0]), U = v(-sx * 0.12, 1, -0.16 + 0.42 * c).normalize(); U.applyAxisAngle(v(1, 0, 0), 0.10 * Math.sin(ease(t, 0.55, 0.85) * Math.PI)); const o = this.hold(s, p.addScaledVector(U, -(K.h * 0.66 - K.grip) / h), U, v(sx, 0, -0.35)); T.lerp(o.T, c); H.slerp(o.H, c); headTo(0.05 * c + I.pitch * (1 - c), 0); }
    if (g === 'servir' && R?.length) { const c = ease(t, 0, 0.6) * (1 - ease(t, 1.6, 2.1)), th = 1.95 * ease(t, 0.4, 0.8) * (1 - ease(t, 1.45, 1.75)), U = v(0, Math.cos(th), Math.sin(th)), p = toL(R[0]).add(v(0, 0.17, -0.03)), o = this.hold(s, p.addScaledVector(U, -(K.h - K.grip) / h), U, v(sx, 0, -0.35)); T.lerp(o.T, c); H.slerp(o.H, c); headTo(0.12 * c + I.pitch * (1 - c), 0); }
    this.arm(s, T, H, v(sx * 0.8, -1, -0.35)); const open = move && !has ? 0.35 : 1; this.fingers(s, H, wrap.map((q, i) => q.map((c, j) => relaxed[i][j] * (1 - open) + c * open)), zero);
  }
  /** Garrafa presa à palma, a partir da mão já suavizada. */
  private carry(s: 'L' | 'R', grip: number) { const q = this.group.quaternion.clone().multiply(this.dq[this.i('hand' + s)]), h = this.look.height, U = FW.clone().applyQuaternion(q), P = this.boneWorld('hand' + s).addScaledVector(A[s].clone().applyQuaternion(q), PALM[0] * h).addScaledVector(BN[s].clone().applyQuaternion(q), -PALM[1] * h); this.bottlePos = P.addScaledVector(U, -grip); this.bottleQ.setFromUnitVectors(UP, U); }
  /** Com o pod na mão: descansa ao lado do peito, vai à boca para tragar, desce no sopro, alcança a tabela. */
  private vape(I: AvatarInput, s: 'L' | 'R', sx: number, toL: (p: V) => V, spine: (p: number, y: number, r?: number) => void, headTo: (p: number, y: number) => void, zero: number[], hip: V) {
    const g = I.gesture, t = this.gt, sit = I.state === 'sentado', reach = g === 'apoiar' && I.reach?.length && !sit ? ease(t, 0, 0.5) * (1 - ease(t, 0.65, 1.15)) : 0, m = g === 'tragar' ? ease(t, 0, 0.36) : g === 'baforar' ? 1 - ease(t, 0.02, 0.42) : g === 'tossir' ? 1 - ease(t, 0, 0.25) : 0;
    if (reach) { this.P[this.i('hips')].copy(hip); spine(0.03 + reach * 0.34, -sx * reach * 0.3); headTo(0.2 * reach + I.pitch * (1 - reach), 0); }
    if (g === 'tossir') { const c = Math.exp(-((t % 0.27) * 9)) * (1 - ease(t, 1, 1.4)); this.P[this.i('hips')].copy(hip); if (!sit) spine(0.10 + 0.16 * c, 0); headTo(0.22 + 0.2 * c, 0); } else if (g === 'baforar') headTo(I.pitch - 0.10 * ease(t, 0.05, 0.3) * (1 - ease(t, 1.1, 1.6)), 0);
    const put = (P: V, U: V, back: V) => { const b = back.addScaledVector(U, -back.dot(U)).normalize(), a = s === 'L' ? b.clone().cross(U) : U.clone().cross(b); return { T: P.addScaledVector(U, -POD_UP).addScaledVector(a, -POD_PALM[0]).addScaledVector(b, POD_PALM[1]), H: delta(A[s], BN[s], a, b) }; };
    const { T, H } = put(sit ? v(sx * 0.19, hip.y + 0.29, 0.31) : v(sx * 0.17, 1.30 - I.crouch * 0.40, 0.40), v(-sx * 0.20, 1, -0.10).normalize(), v(sx, 0, 0.1));
    if (reach) { const o = put(toL(I.reach![0]).add(v(0, 0.045, 0)), v(-sx * 0.25, 0.25, 1).normalize(), v(sx * 0.5, 1, 0)); T.lerp(o.T, reach); H.slerp(o.H, reach); }
    if (m > 0) { const U = v(-sx * 0.42, 0.30, -0.86).normalize(), o = put(this.at('head').clone().add(v(0, 0.010, 0.122).applyQuaternion(this.tq[this.i('head')])).addScaledVector(U, -POD.top), U, v(sx, -0.55, 0.35)); T.lerp(o.T, m); H.slerp(o.H, m); }
    this.arm(s, T, H, v(sx * 0.8, -1, -0.35)); this.fingers(s, H, [[0.30, 0.55, 0.45], [0.80, 1.20, 0.75], [0.95, 1.30, 0.80], [1.05, 1.35, 0.85], [1.10, 1.35, 0.85]], zero);
  }
  /** Pod preso entre os dedos e a palma, a partir da mão já suavizada. A janelinha fica virada para fora da palma. */
  private carryPod(s: 'L' | 'R') { const q = this.group.quaternion.clone().multiply(this.dq[this.i('hand' + s)]), h = this.look.height, U = FW.clone().applyQuaternion(q), Z = BN[s].clone().applyQuaternion(q).negate(); Z.addScaledVector(U, -Z.dot(U)).normalize(); this.podPos = this.boneWorld('hand' + s).addScaledVector(A[s].clone().applyQuaternion(q), POD_PALM[0] * h).addScaledVector(Z, POD_PALM[1] * h).addScaledVector(U, POD_UP * h); this.podQ.setFromRotationMatrix(_m.makeBasis(U.clone().cross(Z), U, Z)); }
  /** Boca no mundo, para a fumaça sair dela. */
  mouth() { return v(0, 0.010, 0.125).multiplyScalar(this.look.height).applyQuaternion(this.group.quaternion.clone().multiply(this.dq[this.i('head')])).add(this.boneWorld('head')); }
  boneWorld(n: string) { return this.bones[this.i(n)].getWorldPosition(v()); }
}
const CUE = 1.47, CUE_GRIP = 1.0;
/** Do punho ao centro da pegada: ao longo dos dedos e para fora da palma. */
const PALM = [0.082, 0.046];
/** O mesmo para o pod, que é fino, e quanto ele sobra para cima da mão. */
const POD_PALM = [0.088, 0.026], POD_UP = 0.026;
export const avatarReady = () => !!rig;
export const specOf = (id: 'pool9' | 'snooker12') => TABLES[id];
