/** Geometria da mesa. É a fonte única para contatos físicos e para a malha visual. Unidades SI. */

export interface TableSpec {
  id: 'pool9' | 'snooker12';
  name: string;
  /** Área útil entre os narizes das tabelas. x é o eixo longo, z o curto. */
  length: number;
  width: number;
  ballRadius: number;
  ballMass: number;
  cornerMouth: number;
  sideMouth: number;
  /** Quanto o bico desvia da direção da tabela (graus já em cos/sen). */
  cornerFacing: number;
  sideFacing: number;
  cornerTip: number;
  sideTip: number;
  facingLength: number;
  cornerHole: { offset: number; radius: number };
  sideHole: { offset: number; radius: number };
  /** Altura do pano ao chão e largura da madeira além do nariz. */
  height: number;
  railWidth: number;
  /** Altura do topo da madeira acima do pano. */
  railTop: number;
  mu: { slide: number; roll: number; spin: number };
  cushion: { e: number; drop: number; min: number; mu: number };
  ball: { e: number };
  headX: number;
  footX: number;
}

export const POOL9: TableSpec = {
  id: 'pool9', name: 'Pool 9 pés', length: 2.54, width: 1.27, ballRadius: 0.028575, ballMass: 0.17,
  cornerMouth: 0.119, sideMouth: 0.131, cornerFacing: 38, sideFacing: 74, cornerTip: 0.008, sideTip: 0.006, facingLength: 0.075,
  cornerHole: { offset: 0.029, radius: 0.062 }, sideHole: { offset: 0.07, radius: 0.062 },
  height: 0.79, railWidth: 0.145, railTop: 0.04,
  mu: { slide: 0.2, roll: 0.01, spin: 11 }, cushion: { e: 0.86, drop: 0.028, min: 0.6, mu: 0.16 }, ball: { e: 0.95 },
  headX: -0.635, footX: 0.635,
};

export const SNOOKER12: TableSpec = {
  id: 'snooker12', name: 'Snooker 12 pés', length: 3.569, width: 1.778, ballRadius: 0.02625, ballMass: 0.142,
  cornerMouth: 0.09, sideMouth: 0.1, cornerFacing: 44, sideFacing: 80, cornerTip: 0.03, sideTip: 0.03, facingLength: 0.075,
  cornerHole: { offset: 0.017, radius: 0.051 }, sideHole: { offset: 0.056, radius: 0.051 },
  height: 0.85, railWidth: 0.15, railTop: 0.036,
  mu: { slide: 0.2, roll: 0.0085, spin: 11 }, cushion: { e: 0.86, drop: 0.028, min: 0.6, mu: 0.14 }, ball: { e: 0.95 },
  headX: -(3.569 / 2 - 0.737), footX: 3.569 / 2 - 0.324,
};

export const TABLES = { pool9: POOL9, snooker12: SNOOKER12 };
export type TableId = keyof typeof TABLES;

export interface Seg { ax: number; az: number; bx: number; bz: number; nx: number; nz: number; kind: 'rail' | 'jaw' }
export interface Tip { x: number; z: number; r: number }
export interface Hole { id: number; x: number; z: number; r: number; ox: number; oz: number; /** Ponto de mira no meio da boca. */ mx: number; mz: number; mouth: number; side: boolean }
export interface Cushion { nose: [number, number][]; back: [number, number][] }
export interface TableGeo { spec: TableSpec; segs: Seg[]; tips: Tip[]; holes: Hole[]; cushions: Cushion[] }

export const POCKET_NAMES = ['canto superior esquerdo', 'meio superior', 'canto superior direito', 'canto inferior direito', 'meio inferior', 'canto inferior esquerdo'];

const rad = (d: number) => (d * Math.PI) / 180;
const cache = new Map<string, TableGeo>();

export function tableGeo(spec: TableSpec): TableGeo {
  const hit = cache.get(spec.id);
  if (hit) return hit;
  const L = spec.length / 2, W = spec.width / 2, c = spec.cornerMouth / Math.SQRT2, s = spec.sideMouth / 2;
  const segs: Seg[] = [], tips: Tip[] = [], cushions: Cushion[] = [];

  // Cada tabela vai de A a B com a normal apontando para dentro; em cada ponta há um bico arredondado e a face da boca.
  const rail = (ax: number, az: number, bx: number, bz: number, aSide: boolean, bSide: boolean) => {
    const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len, nx = -dz, nz = dx;
    const end = (px: number, pz: number, ex: number, ez: number, side: boolean) => {
      // ex,ez: sentido para fora da ponta. A face gira desse sentido para longe do campo.
      const f = rad(side ? spec.sideFacing : spec.cornerFacing), r = side ? spec.sideTip : spec.cornerTip;
      const fx = ex * Math.cos(f) - nx * Math.sin(f), fz = ez * Math.cos(f) - nz * Math.sin(f);
      const cut = r * Math.tan(f / 2); // distância do vértice até as tangências
      const t1x = px - ex * cut, t1z = pz - ez * cut, t2x = px + fx * cut, t2z = pz + fz * cut;
      const cx = t1x - nx * r, cz = t1z - nz * r;
      const jx = px + fx * spec.facingLength, jz = pz + fz * spec.facingLength;
      let jnx = -fz, jnz = fx;
      if (jnx * ex + jnz * ez < 0) { jnx = -jnx; jnz = -jnz; }
      const a0 = Math.atan2(t1z - cz, t1x - cx);
      let a1 = Math.atan2(t2z - cz, t2x - cx);
      while (a1 - a0 > Math.PI) a1 -= 2 * Math.PI;
      while (a1 - a0 < -Math.PI) a1 += 2 * Math.PI;
      const arc: [number, number][] = [];
      for (let i = 0; i <= 6; i++) { const a = a0 + ((a1 - a0) * i) / 6; arc.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
      arc.push([jx, jz]);
      tips.push({ x: cx, z: cz, r });
      segs.push({ ax: t2x, az: t2z, bx: jx, bz: jz, nx: jnx, nz: jnz, kind: 'jaw' });
      return { t: [t1x, t1z] as [number, number], arc };
    };
    const A = end(ax, az, -dx, -dz, aSide), B = end(bx, bz, dx, dz, bSide);
    segs.push({ ax: A.t[0], az: A.t[1], bx: B.t[0], bz: B.t[1], nx, nz, kind: 'rail' });
    cushions.push({ nose: [...A.arc.slice().reverse(), ...B.arc], back: [] });
  };
  rail(L - c, W, s, W, false, true);
  rail(-s, W, -L + c, W, true, false);
  rail(-L, W - c, -L, -W + c, false, false);
  rail(-L + c, -W, -s, -W, false, true);
  rail(s, -W, L - c, -W, true, false);
  rail(L, -W + c, L, W - c, false, false);

  const holes: Hole[] = [];
  const q = Math.SQRT1_2, co = spec.cornerHole.offset, so = spec.sideHole.offset;
  const corner = (id: number, sx: number, sz: number) => holes.push({ id, x: sx * (L + co), z: sz * (W + co), r: spec.cornerHole.radius, ox: sx * q, oz: sz * q, mx: sx * (L - c / 2 + 0.012), mz: sz * (W - c / 2 + 0.012), mouth: spec.cornerMouth, side: false });
  const side = (id: number, sz: number) => holes.push({ id, x: 0, z: sz * (W + so), r: spec.sideHole.radius, ox: 0, oz: sz, mx: 0, mz: sz * W, mouth: spec.sideMouth, side: true });
  corner(0, -1, -1); side(1, -1); corner(2, 1, -1); corner(3, 1, 1); side(4, 1); corner(5, -1, 1);
  const geo = { spec, segs, tips, holes, cushions };
  cache.set(spec.id, geo);
  return geo;
}
