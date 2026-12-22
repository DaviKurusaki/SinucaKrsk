import * as THREE from 'three';
import { tex, setAniso } from './tex.ts';
export type Quality = 'economico' | 'medio' | 'alto' | 'diagnostico';
export const QUALITY: Record<Quality, { name: string; px: number; minPx: number; shadow: number; aa: boolean; fps: number; detail: number; mirror: number }> = {
  economico: { name: 'Econômico', px: 0.8, minPx: 0.6, shadow: 1024, aa: false, fps: 30, detail: 0, mirror: 256 },
  medio: { name: 'Médio', px: 1, minPx: 0.75, shadow: 2048, aa: true, fps: 60, detail: 1, mirror: 512 },
  alto: { name: 'Alto', px: 1.5, minPx: 0.9, shadow: 2048, aa: true, fps: 144, detail: 1, mirror: 768 },
  diagnostico: { name: 'Diagnóstico', px: 0.3, minPx: 0.3, shadow: 0, aa: false, fps: 60, detail: 0, mirror: 0 },
};
/** Renderizador com resolução dinâmica: só muda após tendência clara, para não oscilar. */
export class Engine {
  r: THREE.WebGLRenderer; scene = new THREE.Scene(); cam = new THREE.PerspectiveCamera(68, 1, 0.02, 80); q: (typeof QUALITY)[Quality]; quality: Quality;
  frames: number[] = []; scale: number; private bad = 0; private good = 0; private last = 0; dynamic = true; physMs = 0;
  constructor(host: HTMLElement, quality: Quality) {
    this.quality = quality; this.q = QUALITY[quality]; this.scale = this.q.px;
    this.r = new THREE.WebGLRenderer({ antialias: this.q.aa, powerPreference: 'high-performance' });
    this.r.toneMapping = THREE.ACESFilmicToneMapping; this.r.shadowMap.enabled = this.q.shadow > 0; this.r.shadowMap.type = THREE.PCFShadowMap;
    setAniso(Math.min(this.q.detail ? 16 : 4, this.r.capabilities.getMaxAnisotropy())); void tex;
    host.prepend(this.r.domElement); this.cam.rotation.order = 'YXZ'; this.resize(); addEventListener('resize', () => this.resize());
  }
  resize() { this.r.setPixelRatio(Math.min(this.scale, this.scale * Math.max(1, devicePixelRatio))); this.r.setSize(innerWidth, innerHeight); this.cam.aspect = innerWidth / Math.max(1, innerHeight); this.cam.updateProjectionMatrix(); }
  private envs: THREE.WebGLRenderTarget[] = [];
  /** Captura a luz do salão montado e usa como iluminação indireta e reflexo. */
  bake(at: THREE.Vector3, hide: THREE.Object3D[]): THREE.Texture {
    const vis = hide.map((o) => o.visible); hide.forEach((o) => { o.visible = false; });
    const old = this.scene.environment; this.scene.environment = null;
    const rt = new THREE.WebGLCubeRenderTarget(this.q.detail ? 256 : 128, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), cc = new THREE.CubeCamera(0.05, 60, rt);
    cc.position.copy(at); this.scene.add(cc); cc.update(this.r, this.scene); this.scene.remove(cc);
    const p = new THREE.PMREMGenerator(this.r), o = p.fromCubemap(rt.texture), t = o.texture; this.envs.push(o); rt.dispose(); p.dispose(); this.scene.environment = old;
    hide.forEach((o, i) => { o.visible = vis[i]; });
    return t;
  }
  /** Uma captura para o salão (longe do pano) e outra, no centro da mesa, só para as bolas. */
  light(tableTop: number, table: THREE.Object3D, balls: THREE.Group, hide: THREE.Object3D[]) {
    this.scene.environment = null; this.envs.splice(0).forEach((e) => e.dispose());
    const a = this.bake(new THREE.Vector3(0.6, 1.55, 1.9), [table, balls, ...hide]);
    this.scene.environment = a; this.scene.environmentIntensity = 0.8;
    const b = this.bake(new THREE.Vector3(0, tableTop + 0.2, 0), [balls, ...hide]);
    balls.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial; if (m?.isMeshPhysicalMaterial) m.envMap = b; });
  }
  frame(ms: number) {
    this.frames.push(ms); if (this.frames.length > 240) this.frames.shift();
    if (!this.dynamic || this.quality === 'diagnostico' || document.hidden) return;
    const budget = 1000 / Math.min(60, this.q.fps);
    if (ms > budget * 1.25) { this.bad++; this.good = 0; } else if (ms < budget * 1.05) { this.good++; if (this.good % 30 === 0) this.bad = Math.max(0, this.bad - 10); }
    const now = performance.now();
    if (now - this.last < 2500) return;
    if (this.bad > 45 && this.scale > this.q.minPx) { this.scale = Math.max(this.q.minPx, this.scale - 0.1); this.bad = this.good = 0; this.last = now; this.resize(); }
    else if (this.good > 600 && this.scale < this.q.px) { this.scale = Math.min(this.q.px, this.scale + 0.1); this.bad = this.good = 0; this.last = now; this.resize(); }
  }
  stats() { const f = [...this.frames].sort((a, b) => a - b), p = (q: number) => f[Math.min(f.length - 1, Math.floor(f.length * q))] ?? 0, i = this.r.info; return { p50: p(0.5), p95: p(0.95), fps: 1000 / (f.reduce((a, b) => a + b, 0) / (f.length || 1) || 1), calls: i.render.calls, tris: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries, scale: this.scale }; }
  gpu() { const g = this.r.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return e ? String(g.getParameter(e.UNMASKED_RENDERER_WEBGL)) : 'não informado'; }
}
