/** O pod: corpo de metal com cantos redondos, janelinha do líquido, bocal preto e uma luz que acende quando alguém puxa. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { PODS } from '@krsk/protocol';

/** Altura até a ponta do bocal e espessura deitado, em metros. Origem no meio do corpo, bocal para +y. */
export const POD = { h: 0.104, top: 0.061, thick: 0.0135 };
export function makePod(color: number) {
  const g = new THREE.Group(), C = PODS[color] ?? PODS[0], mk = (geo: THREE.BufferGeometry, m: THREE.Material, y: number, z = 0) => { const q = new THREE.Mesh(geo, m); q.position.set(0, y, z); q.castShadow = true; g.add(q); return q; };
  const body = new THREE.MeshStandardMaterial({ color: C.color, roughness: 0.32, metalness: 0.55, envMapIntensity: 1.3 }), dark = new THREE.MeshStandardMaterial({ color: '#121316', roughness: 0.4 }), glass = new THREE.MeshStandardMaterial({ color: C.juice, roughness: 0.1, emissive: C.juice, emissiveIntensity: 0.12 }), led = new THREE.MeshStandardMaterial({ color: '#0d0e10', emissive: C.led, emissiveIntensity: 0.1, roughness: 0.3 });
  mk(new RoundedBoxGeometry(0.024, 0.072, POD.thick, 4, 0.0055), body, -0.007); mk(new RoundedBoxGeometry(0.0205, 0.014, 0.0115, 3, 0.003), dark, 0.034);
  const tip = new RoundedBoxGeometry(0.016, 0.022, 0.0085, 3, 0.0034), p = tip.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 - 0.28 * THREE.MathUtils.clamp((p.getY(i) + 0.011) / 0.022, 0, 1); p.setX(i, p.getX(i) * k); } mk(tip, dark, 0.050);
  mk(new RoundedBoxGeometry(0.0135, 0.0165, 0.0012, 2, 0.0005), glass, 0.0125, POD.thick / 2); const lamp = mk(new THREE.CylinderGeometry(0.0032, 0.0032, 0.001, 16).rotateX(Math.PI / 2), led, -0.012, POD.thick / 2 + 0.0002); lamp.castShadow = false;
  let on = -1; g.userData.led = (k: number) => { const q = Math.round(k * 20); if (q === on) return; on = q; led.emissiveIntensity = 0.1 + 5 * k; }; return g;
}
