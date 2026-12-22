import * as THREE from 'three';
import { setAniso } from './tex.ts';
import { GFX } from './build.ts';
import { clearAmbient, measureAmbient } from './fastlight.ts';
export type Quality = 'economico' | 'medio' | 'alto' | 'diagnostico';
export const QUALITY: Record<Quality, { name: string; px: number; minPx: number; shadow: number; aa: boolean; fps: number; detail: number; mirror: number; aniso: number }> = {
  economico: { name: 'Econômico', px: 0.85, minPx: 0.5, shadow: 1024, aa: false, fps: 60, detail: 0, mirror: 256, aniso: 4 },
  medio: { name: 'Médio', px: 1, minPx: 0.6, shadow: 1536, aa: true, fps: 60, detail: 1, mirror: 384, aniso: 8 },
  alto: { name: 'Alto', px: 1.5, minPx: 0.8, shadow: 2048, aa: true, fps: 60, detail: 1, mirror: 768, aniso: 16 },
  diagnostico: { name: 'Diagnóstico', px: 0.3, minPx: 0.3, shadow: 0, aa: false, fps: 60, detail: 0, mirror: 0, aniso: 1 },
};
/** Placa em uso, lida antes de criar o renderizador, para escolher o perfil inicial. */
export function detectGpu(): { name: string; kind: 'dedicada' | 'integrada' | 'software' } {
  let name = ''; try { const g = document.createElement('canvas').getContext('webgl2', { powerPreference: 'high-performance' }), e = g?.getExtension('WEBGL_debug_renderer_info'); name = g ? String(g.getParameter(e ? e.UNMASKED_RENDERER_WEBGL : g.RENDERER)) : ''; g?.getExtension('WEBGL_lose_context')?.loseContext(); } catch { /* segue sem saber */ }
  return { name, kind: /swiftshader|llvmpipe|basic render|software/i.test(name) ? 'software' : /intel(?!.*arc)|radeon(\(tm\))? (vega \d+ )?graphics|mali|adreno|powervr/i.test(name) ? 'integrada' : 'dedicada' };
}
/** Renderizador com resolução dinâmica: só muda após tendência clara, para não oscilar. */
export class Engine {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(68, 1, 0.02, 80); q: (typeof QUALITY)[Quality]; quality: Quality;
  frames: number[] = []; scale: number; private acc = 0; private n = 0; private calm = 0; private hold = 8; private worst = 0; dynamic = true;
  /** Chamado quando nem a menor resolução segura a meta. */
  onSlow: () => void = () => {}; lite = false; private tickN = 0;
  constructor(host: HTMLElement, quality: Quality) {
    this.quality = quality; this.q = QUALITY[quality]; this.scale = this.q.px; GFX.detail = GFX.normals = this.q.detail > 0; GFX.sheen = quality === 'alto';
    this.r = new THREE.WebGLRenderer({ antialias: this.q.aa, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.shadowMap.enabled = this.q.shadow > 0; this.r.shadowMap.type = THREE.PCFShadowMap; this.r.shadowMap.autoUpdate = false; this.r.localClippingEnabled = true;
    setAniso(Math.min(this.q.aniso, this.r.capabilities.getMaxAnisotropy()));
    host.prepend(this.r.domElement); this.cam.rotation.order = 'YXZ'; this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() { this.r.setPixelRatio(Math.min(this.scale, this.scale * Math.max(1, devicePixelRatio))); this.r.setSize(innerWidth, innerHeight); this.cam.aspect = innerWidth / Math.max(1, innerHeight); this.cam.updateProjectionMatrix(); }
  private envs: THREE.WebGLRenderTarget[] = [];
  /** Captura a luz do salão montado e usa como iluminação indireta e reflexo. */
  bake(at: THREE.Vector3, hide: THREE.Object3D[], measure = false): THREE.Texture {
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const old = this.scene.environment; this.scene.environment = null;
    const rt = new THREE.WebGLCubeRenderTarget(this.q.detail ? 256 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.05, 60, rt);
    this.r.shadowMap.needsUpdate = true; cc.position.copy(at); this.scene.add(cc); cc.update(this.r, this.scene); this.scene.remove(cc); if (measure) measureAmbient(this.r, rt, 0.8);
    const p = new THREE.PMREMGenerator(this.r), o = p.fromCubemap(rt.texture), t = o.texture; this.envs.push(o); rt.dispose(); p.dispose(); this.scene.environment = old;
    hide.forEach((o, i) => { o.visible = vis[i]; });
    return t;
  }
  /** Uma captura para o salão (longe do pano) e outra, no centro da mesa, só para as bolas. */
  light(tableTop: number, table: THREE.Object3D, balls: THREE.Group, hide: THREE.Object3D[]) {
    clearAmbient(); this.scene.environment = null; this.envs.splice(0).forEach((e) => e.dispose());
    const a = this.bake(new THREE.Vector3(0.6, 1.55, 1.9), [table, balls, ...hide], true);
    this.scene.environment = a; this.scene.environmentIntensity = 0.8;
    const b = this.bake(new THREE.Vector3(0, tableTop + 0.2, 0), [balls, ...hide]);
    balls.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial; if (m?.isMeshStandardMaterial) m.envMap = b; });
  }
  frame(ms: number) {
    this.frames.push(ms); if (this.frames.length > 240) this.frames.shift();
    if (!this.dynamic || this.quality === 'diagnostico' || document.hidden) return;
    if (ms > 250) return; // troca de aba ou carregamento, não é ritmo de jogo
    this.acc += ms; if (++this.n < 40) return;
    const avg = this.acc / this.n, budget = 1000 / this.q.fps, t = this.acc / 1000; this.acc = this.n = 0;
    if (avg > budget * 1.12) {
      if (this.calm < 0) this.hold = Math.min(60, this.hold * 2); this.calm = 0; // acabou de subir e não coube: espera mais na próxima
      if (this.scale > this.q.minPx) { this.scale = Math.max(this.q.minPx, Math.round(this.scale * Math.min(0.94, Math.max(0.75, Math.sqrt(budget / avg))) * 40) / 40); this.resize(); }
      else if ((this.worst += t) > 4 && !this.lite) { this.lite = true; this.onSlow(); }
    } else { this.worst = 0; this.calm = Math.max(0, this.calm) + t; if (this.calm > this.hold && this.scale < this.q.px) { this.scale = Math.min(this.q.px, this.scale + 0.075); this.calm = -1; this.resize(); } }
  }
  /** Sombra a cada quadro só quando algo se move perto da mesa. */
  shadows(moving: boolean) { this.tickN++; if (moving && !this.lite ? true : this.tickN % (this.lite ? 4 : 2) === 0) this.r.shadowMap.needsUpdate = true; }
  stats() { const f = [...this.frames].sort((a, b) => a - b), p = (q: number) => f[Math.min(f.length - 1, Math.floor(f.length * q))] ?? 0, i = this.r.info; return { p50: p(0.5), p95: p(0.95), fps: 1000 / (f.reduce((a, b) => a + b, 0) / (f.length || 1) || 1), calls: i.render.calls, tris: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries, scale: this.scale }; }
  gpu() { const g = this.r.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'não informado'; }
}
