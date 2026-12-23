import { tableGeo, type Hole, type TableGeo, type TableSpec } from './table.ts';

/**
 * Núcleo de bilhar. Passo fixo de 1/240 s com detecção contínua de impacto dentro do passo.
 * Após a tacada só usa + - * / sqrt, portanto o resultado é idêntico em qualquer motor JS (IEEE 754).
 */
export const DT = 1 / 240;
export const G = 9.81;
const MAX_T = 45;
const MAX_IT = 600;
export const SNAP_DT = 1 / 25;

export interface BallPos { n: number; x: number; z: number; on: boolean }
export interface Body {
  n: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; wx: number; wy: number; wz: number;
  st: 'on' | 'air' | 'fall' | 'pocketed' | 'off'; hole: number; moving: boolean;
}
export type SimEvent =
  | { t: number; k: 'strike'; a: number; x: number; z: number; v: number; miss: boolean }
  | { t: number; k: 'ball'; a: number; b: number; x: number; z: number; v: number }
  | { t: number; k: 'cushion'; a: number; x: number; z: number; v: number; jaw: boolean }
  | { t: number; k: 'drop'; a: number; hole: number; x: number; z: number; v: number }
  | { t: number; k: 'pocket'; a: number; hole: number; x: number; z: number; v: number }
  /** Quique depois de um voo: no pano ou na madeira da tabela. */
  | { t: number; k: 'land'; a: number; x: number; z: number; v: number; wood: boolean }
  /** Saiu da mesa: altura e velocidade na beirada, para quem exibe continuar a queda até o chão. */
  | { t: number; k: 'off'; a: number; x: number; z: number; v: number; y: number; vx: number; vy: number; vz: number }
  /** Acertou uma garrafa na madeira da tabela: `vx`, `vz` são a velocidade com que ela sai voando. */
  | { t: number; k: 'glass'; a: number; i: number; x: number; z: number; v: number; vx: number; vz: number };

/** Quadro de uma bola: t, x, y, z, wx, wy, wz. */
export type Key = [number, number, number, number, number, number, number];
/** Poça de cerveja no pano: centro, raio e quantas tacadas faltam para secar. */
export interface Wet { x: number; z: number; r: number; d: number }
/** Garrafa ou copo de pé na madeira. `r` até o ombro, `rt` no gargalo; `m` é a massa que a bola sente. `n` e `f` só servem para desenhar. */
export interface Stand { i: number; n: number; f: number; x: number; z: number; h: number; r: number; rt: number; m: number }
/** `brake`: bolas cujo contato ativa o Freio de Mão. `wet`: partes molhadas do pano. */
export interface Mods { brake?: number[]; rubber?: boolean; wet?: Wet[]; glass?: Stand[] }
/** `vy`: subida da branca no salto. Ausente em replays antigos. */
export interface Strike { vx: number; vy?: number; vz: number; wx: number; wy: number; wz: number; miss: boolean }
export interface Timeline {
  dur: number; events: SimEvent[]; tracks: Map<number, Key[]>; final: BallPos[];
  diag: { steps: number; maxIter: number; stuck: number; ms: number; e0: number; energy: number[] };
}
export interface CueInput { dir: number; power: number; elev: number; ox: number; oy: number }
export interface CueLimits { vmax: number; safe: number }

export const MAX_CUE_SPEED = 6.1;
/** Até aqui a tacada é comum; acima, só de propósito (salto e massé, com o taco em pé). */
export const MAX_ELEV = 0.7;
export const STEEP_ELEV = 1.4;
/** Atrito de rolamento no pano encharcado. */
export const WET_ROLL = 0.085;
export const MAX_OFFSET = 0.7;
export const BASE_SAFE = 0.5;
const CUE_MASS = 0.54;

/** Impulso do taco: contato fora do centro, torque J×r, desvio lateral da sola e escorregão além da zona segura. */
export function strike(spec: TableSpec, c: CueInput, lim: CueLimits = { vmax: MAX_CUE_SPEED, safe: BASE_SAFE }): Strike {
  const m = spec.ballMass, R = spec.ballRadius;
  let { ox: a, oy: b } = c;
  const off = Math.hypot(a, b), miss = off > lim.safe;
  let V = Math.max(0.02, c.power) * lim.vmax;
  const ce = Math.cos(c.elev), se = Math.sin(c.elev);
  // Contato relativo ao centro em unidades de R: a (direita), b (acima, perpendicular ao taco), d (para trás).
  const d = Math.sqrt(Math.max(0, 1 - a * a - b * b));
  let J = (2 * m * V) / (1 + m / CUE_MASS + 2.5 * (a * a + b * b));
  let squirt = -a * 0.045;
  if (miss) { J *= 0.35; squirt = -Math.sign(a || 0.3) * (0.12 + (off - lim.safe) * 0.6); a *= 0.3; b *= 0.3; V *= 0.35; }
  const dir = c.dir + squirt;
  const fx = Math.cos(dir), fz = Math.sin(dir);
  // Base: f para a frente, u para cima, r = direita de quem mira (f×u).
  const rx = -fz, rz = fx;
  const jx = fx * ce * J, jy = -se * J, jz = fz * ce * J;
  const upx = fx * se, upy = ce, upz = fz * se;
  const px = R * (rx * a + upx * b - fx * ce * d), py = R * (upy * b + se * d), pz = R * (rz * a + upz * b - fz * ce * d);
  const I = 0.4 * m * R * R;
  // O taco inclinado aperta a branca contra a ardósia e ela rebate para cima. Pancada fraca o pano absorve;
  // com o taco quase em pé (massé) a sola segura a bola e ela não salta.
  const up = (0.5 * se * J) / m - 0.7, vy = up > 0.15 ? up * Math.min(1, Math.max(0, 1 - (c.elev - 0.85) / 0.3)) : 0;
  return { vx: jx / m, vy, vz: jz / m, wx: (py * jz - pz * jy) / I, wy: (pz * jx - px * jz) / I, wz: (px * jy - py * jx) / I, miss };
}

export function energy(spec: TableSpec, bs: Body[]) {
  const m = spec.ballMass, I = 0.4 * m * spec.ballRadius ** 2;
  let e = 0;
  for (const b of bs) if (b.st === 'on' || b.st === 'fall' || b.st === 'air') e += 0.5 * m * (b.vx * b.vx + b.vz * b.vz) + 0.5 * I * (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz);
  return e;
}

export interface SimOptions { mods?: Mods; frictionless?: boolean; eBall?: number; keys?: boolean; snapDt?: number; stopWhen?: (e: SimEvent) => boolean; onStep?: (t: number, bs: Body[]) => void; trackEnergy?: boolean }

export function simulate(spec: TableSpec, balls: BallPos[], s: Strike | null, opt: SimOptions = {}, init?: (bs: Body[]) => void): Timeline {
  const t0 = performance.now();
  const geo: TableGeo = tableGeo(spec);
  const R = spec.ballRadius, D2 = 4 * R * R, L = spec.length / 2, W = spec.width / 2;
  const mods = opt.mods ?? {}, keysOn = opt.keys !== false, eB = opt.eBall ?? spec.ball.e;
  const bs: Body[] = balls.filter((b) => b.on).map((b) => ({ n: b.n, x: b.x, y: R, z: b.z, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, st: 'on', hole: -1, moving: false }));
  const N = bs.length;
  const events: SimEvent[] = [], tracks = new Map<number, Key[]>();
  let t = 0, halted = false, cueHit = false, rubberUsed = false;
  const key = (b: Body) => {
    if (!keysOn) return;
    let k = tracks.get(b.n);
    if (!k) tracks.set(b.n, (k = []));
    const last = k[k.length - 1];
    const v: Key = [t, b.x, b.y, b.z, b.wx, b.wy, b.wz];
    if (last && t - last[0] < 1e-6) k[k.length - 1] = v; else k.push(v);
  };
  const emit = (e: SimEvent) => { events.push(e); if (opt.stopWhen?.(e)) halted = true; };
  const wake = (b: Body) => { if (!b.moving) { b.moving = true; key(b); } };

  if (s) {
    const c = bs.find((b) => b.n === 0);
    if (c) {
      wake(c);
      c.vx = s.vx; c.vz = s.vz; c.wx = s.wx; c.wy = s.wy; c.wz = s.wz;
      if (s.vy) { c.vy = s.vy; c.st = 'air'; }
      emit({ t: 0, k: 'strike', a: 0, x: c.x, z: c.z, v: Math.hypot(s.vx, s.vz), miss: s.miss });
      key(c);
    }
  }
  if (init) { init(bs); for (const b of bs) if (b.vx || b.vz || b.wx || b.wy || b.wz) wake(b); }

  const diag = { steps: 0, maxIter: 0, stuck: 0, ms: 0, e0: energy(spec, bs), energy: [] as number[] };

  /** Atrito com o pano: deslizamento -> rolamento -> repouso, sem inverter ao parar. */
  const cloth = (b: Body, dt: number) => {
    const { slide, spin } = spec.mu;
    const roll = b.n === 0 && mods.brake && cueHit ? spec.mu.roll * 2 : spec.mu.roll, soaked = mods.wet?.some((q) => { const dx = b.x - q.x, dz = b.z - q.z; return dx * dx + dz * dz < q.r * q.r; });
    let left = dt;
    const ux = b.vx + R * b.wz, uz = b.vz - R * b.wx, u = Math.sqrt(ux * ux + uz * uz);
    if (u > 1e-9) {
      const need = u / (3.5 * slide * G), ts = need < left ? need : left;
      const ax = (-slide * G * ux) / u, az = (-slide * G * uz) / u, k = 2.5 / R;
      b.vx += ax * ts; b.vz += az * ts;
      b.wx -= k * az * ts; b.wz += k * ax * ts;
      left -= ts;
    }
    if (left > 0) {
      const v = Math.sqrt(b.vx * b.vx + b.vz * b.vz), dv = (soaked ? WET_ROLL : roll) * G * left;
      if (v <= dv) { b.vx = 0; b.vz = 0; } else { const f = 1 - dv / v; b.vx *= f; b.vz *= f; }
      b.wx = b.vz / R; b.wz = -b.vx / R;
    }
    const ds = spin * dt;
    b.wy = b.wy > ds ? b.wy - ds : b.wy < -ds ? b.wy + ds : 0;
    if (b.vx === 0 && b.vz === 0 && b.wy === 0 && b.wx === 0 && b.wz === 0) { b.moving = false; key(b); }
  };

  const holeAt = (b: Body): Hole | undefined => {
    for (const h of geo.holes) { const dx = b.x - h.x, dz = b.z - h.z; if (dx * dx + dz * dz < h.r * h.r) return h; }
  };

  /** Colisão entre bolas de mesma massa com restituição e atrito tangencial (transferência de efeito e desvio). */
  const hitBalls = (a: Body, b: Body) => {
    let nx = b.x - a.x, nz = b.z - a.z;
    const d = Math.sqrt(nx * nx + nz * nz) || 1; nx /= d; nz /= d;
    const vn = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (vn <= 0) return;
    wake(a); wake(b);
    const jn = 0.5 * (1 + eB) * vn; // por unidade de massa
    if (!opt.frictionless) {
      // Velocidade relativa no ponto de contato: tangente horizontal (tx,tz) e vertical.
      const tx = -nz, tz = nx, sx = a.wx + b.wx, sy = a.wy + b.wy, sz = a.wz + b.wz;
      // (w × R n): componentes
      const cx = R * sy * nz, cy = R * (sz * nx - sx * nz), cz = -R * sy * nx;
      const ut = (a.vx - b.vx + cx) * tx + (a.vz - b.vz + cz) * tz, uy = cy, u = Math.sqrt(ut * ut + uy * uy);
      if (u > 1e-9) {
        const mu = 0.01 + 0.108 / (1 + 1.088 * u + 0.592 * u * u);
        const jt = Math.min(mu * jn, u / 7), jh = (-jt * ut) / u, jy = (-jt * uy) / u;
        a.vx += jh * tx; a.vz += jh * tz; b.vx -= jh * tx; b.vz -= jh * tz;
        // Torque r×J, igual nas duas bolas. r = R n, J = jh t + jy ŷ
        const k = 2.5 / R, Jx = jh * tx, Jz = jh * tz;
        const qx = -nz * jy, qy = nz * Jx - nx * Jz, qz = nx * jy;
        a.wx += k * qx; a.wy += k * qy; a.wz += k * qz; b.wx += k * qx; b.wy += k * qy; b.wz += k * qz;
      }
    }
    a.vx -= jn * nx; a.vz -= jn * nz; b.vx += jn * nx; b.vz += jn * nz;
    if (mods.brake?.includes(a.n === 0 ? b.n : b.n === 0 ? a.n : -1)) cueHit = true;
    emit({ t, k: 'ball', a: a.n, b: b.n, x: a.x + nx * R, z: a.z + nz * R, v: vn });
    key(a); key(b);
  };

  /**
   * Contato simultâneo de três ou mais bolas encostadas (abertura, bolas grudadas). Impulsos par a par levariam toda a
   * energia para as pontas do triângulo; aqui a compressão é integrada com contato de Hertz amortecido e o
   * deslocamento durante o choque (cerca de 1 ms) é mantido. Devolve falso quando o choque é de apenas duas bolas.
   */
  const cluster = (a: Body, b: Body): boolean => {
    const g = [a, b], reach = 4 * R * R * 1.012;
    for (let i = 0; i < g.length; i++) for (const c of bs) { if (c.st !== 'on' || g.includes(c)) continue; const dx = c.x - g[i].x, dz = c.z - g[i].z; if (dx * dx + dz * dz < reach) g.push(c); }
    if (g.length < 3) return false;
    g.sort((p, q) => p.n - q.n);
    const n = g.length, X = g.map((p) => p.x), Z = g.map((p) => p.z), VX = g.map((p) => p.vx), VZ = g.map((p) => p.vz), h = 2e-6, k = 5.3e8 / spec.ballMass, damp = opt.eBall === 1 ? 0 : 4e-6; // calibrado para restituição ≈ 0,95
    // `r`: distância de repouso. Sobreposição residual anterior não pode virar energia.
    const pairs: { i: number; j: number; v: number; r: number }[] = [];
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const dx = X[i] - X[j], dz = Z[i] - Z[j], d2 = dx * dx + dz * dz; if (d2 < 4 * R * R * 1.05) pairs.push({ i, j, v: 0, r: Math.min(2 * R, Math.sqrt(d2)) }); }
    const hits: { i: number; j: number; v: number }[] = [];
    for (let s = 0, on = true; s < 3000 && on; s++) {
      let any = false;
      for (const p of pairs) {
        const dx = X[p.j] - X[p.i], dz = Z[p.j] - Z[p.i], d2 = dx * dx + dz * dz;
        if (d2 >= p.r * p.r) continue;
        any = true;
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, o = p.r - d, vn = (VX[p.i] - VX[p.j]) * nx + (VZ[p.i] - VZ[p.j]) * nz;
        if (!p.v) { p.v = Math.max(vn, 1e-6); hits.push(p); }
        const f = Math.max(0, k * o * Math.sqrt(o) * (1 + damp * vn / (o + 1e-7))) * h;
        VX[p.i] -= f * nx; VZ[p.i] -= f * nz; VX[p.j] += f * nx; VZ[p.j] += f * nz;
      }
      on = any || !hits.length; // sai assim que ninguém mais está comprimido
      if (!hits.length && s > 60) return false;
      for (let i = 0; i < n; i++) { X[i] += VX[i] * h; Z[i] += VZ[i] * h; }
    }
    if (!hits.length) return false;
    g.forEach((p, i) => { if (p.vx !== VX[i] || p.vz !== VZ[i]) { wake(p); p.vx = VX[i]; p.vz = VZ[i]; p.x = X[i]; p.z = Z[i]; } });
    if (hits.some((p) => g[p.i].n === 0 && mods.brake?.includes(g[p.j].n))) cueHit = true;
    for (const p of hits) if (p.v > 0.004 || g[p.i].n === 0) emit({ t, k: 'ball', a: g[p.i].n, b: g[p.j].n, x: (g[p.i].x + g[p.j].x) / 2, z: (g[p.i].z + g[p.j].z) / 2, v: p.v });
    for (const p of g) if (p.moving) key(p);
    return true;
  };

  /** Borracha: contato acima do equador da bola, rebote alterado por efeito e rolamento. (nx,nz) aponta para o campo. */
  const hitCushion = (b: Body, nx: number, nz: number, jaw: boolean) => {
    const vn = -(b.vx * nx + b.vz * nz);
    if (vn <= 0) return;
    const c = spec.cushion;
    let e = Math.max(c.min, c.e - c.drop * vn);
    if (b.n === 0 && mods.rubber && !rubberUsed && !jaw) { e = Math.min(0.97, e + 0.12); rubberUsed = true; }
    const jn = (1 + e) * vn;
    if (!opt.frictionless) {
      const sn = 0.25, cs = 0.9682458365518543; // altura do nariz ≈ 0,625 D
      const rx = -nx * cs * R, ry = sn * R, rz = -nz * cs * R, tx = -nz, tz = nx;
      const sx = b.wy * rz - b.wz * ry, sy = b.wz * rx - b.wx * rz, sz = b.wx * ry - b.wy * rx;
      const ut = (b.vx + sx) * tx + (b.vz + sz) * tz, uy = sy, u = Math.sqrt(ut * ut + uy * uy);
      if (u > 1e-9) {
        const jt = Math.min(c.mu * jn, (2 / 7) * u), jh = (-jt * ut) / u, jy = (-jt * uy) / u, k = 2.5 / (R * R);
        const Jx = jh * tx, Jz = jh * tz;
        b.vx += Jx; b.vz += Jz;
        b.wx += k * (ry * Jz - rz * jy); b.wy += k * (rz * Jx - rx * Jz); b.wz += k * (rx * jy - ry * Jx);
      }
    }
    b.vx += jn * nx; b.vz += jn * nz;
    emit({ t, k: 'cushion', a: b.n, x: b.x - nx * R, z: b.z - nz * R, v: vn, jaw });
    key(b);
  };

  const near = (b: Body) => Math.abs(b.x) > L - R - 0.12 || Math.abs(b.z) > W - R - 0.12;

  const stepTable = () => {
    let left = DT, it = 0;
    while (left > 0) {
      if (++it > MAX_IT) { diag.stuck++; break; }
      let best = left, kind = 0, A: Body | null = null, B: Body | null = null, bnx = 0, bnz = 0, jaw = false;
      for (let i = 0; i < N; i++) {
        const a = bs[i];
        if (a.st !== 'on') continue;
        for (let j = i + 1; j < N; j++) {
          const b = bs[j];
          if (b.st !== 'on' || (!a.moving && !b.moving)) continue;
          const dx = b.x - a.x, dz = b.z - a.z, vx = b.vx - a.vx, vz = b.vz - a.vz, q = dx * vx + dz * vz;
          if (q >= 0) continue;
          const c = dx * dx + dz * dz - D2;
          let th: number;
          if (c <= 1e-12) th = 0;
          else { const v2 = vx * vx + vz * vz, disc = q * q - v2 * c; if (disc < 0) continue; th = c / (-q + Math.sqrt(disc)); }
          if (th < best) { best = th; kind = 1; A = a; B = b; }
        }
        if (!a.moving || !near(a)) continue;
        for (const g of geo.segs) {
          const vn = a.vx * g.nx + a.vz * g.nz;
          if (vn >= 0) continue;
          const dist = (a.x - g.ax) * g.nx + (a.z - g.az) * g.nz - R;
          if (dist < -R) continue;
          const th = dist <= 0 ? 0 : dist / -vn;
          if (th >= best) continue;
          const px = a.x + a.vx * th - g.ax, pz = a.z + a.vz * th - g.az, ex = g.bx - g.ax, ez = g.bz - g.az, u = (px * ex + pz * ez) / (ex * ex + ez * ez);
          if (u < 0 || u > 1) continue;
          best = th; kind = 2; A = a; bnx = g.nx; bnz = g.nz; jaw = g.kind === 'jaw';
        }
        for (const p of geo.tips) {
          const dx = a.x - p.x, dz = a.z - p.z, q = dx * a.vx + dz * a.vz;
          if (q >= 0) continue;
          const rr = R + p.r, c = dx * dx + dz * dz - rr * rr;
          let th: number;
          if (c <= 0) th = 0;
          else { const v2 = a.vx * a.vx + a.vz * a.vz, disc = q * q - v2 * c; if (disc < 0) continue; th = c / (-q + Math.sqrt(disc)); }
          if (th >= best) continue;
          const cx = dx + a.vx * th, cz = dz + a.vz * th, d = Math.sqrt(cx * cx + cz * cz) || 1;
          best = th; kind = 2; A = a; bnx = cx / d; bnz = cz / d; jaw = true;
        }
      }
      for (let i = 0; i < N; i++) { const b = bs[i]; if (b.st === 'on' && b.moving) { b.x += b.vx * best; b.z += b.vz * best; } }
      t += best; left -= best;
      if (kind === 1) { if (opt.frictionless || !cluster(A!, B!)) hitBalls(A!, B!); } else if (kind === 2) hitCushion(A!, bnx, bnz, jaw); else break;
    }
    if (it > diag.maxIter) diag.maxIter = it;
  };

  const fall = (b: Body) => {
    const h = geo.holes[b.hole];
    b.vy -= G * DT; b.y += b.vy * DT; b.x += b.vx * DT; b.z += b.vz * DT;
    let dx = b.x - h.x, dz = b.z - h.z;
    const d = Math.sqrt(dx * dx + dz * dz) || 1e-9;
    dx /= d; dz /= d;
    const face = dx * h.ox + dz * h.oz, out = face > 0, vr = b.vx * dx + b.vz * dz, lim = out ? h.r + 0.012 - R : h.r;
    if (d > lim && vr > 0) {
      if (face < -0.6 && b.y > R * 0.72) { b.st = 'on'; b.y = R; b.vy = 0; b.hole = -1; key(b); return; } // voltou da boca para o pano
      if (vr > 0.15) emit({ t, k: 'cushion', a: b.n, x: b.x, z: b.z, v: vr, jaw: true });
      b.vx -= 1.3 * vr * dx; b.vz -= 1.3 * vr * dz; b.vx *= 0.8; b.vz *= 0.8;
      key(b);
    }
    if (b.y < -0.09) {
      b.st = 'pocketed'; b.moving = false;
      const v = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
      b.vx = b.vy = b.vz = b.wx = b.wy = b.wz = 0;
      key(b);
      emit({ t, k: 'pocket', a: b.n, hole: b.hole, x: h.x, z: h.z, v });
    }
  };

  // ---- bola no ar: salto, quique, passagem por cima das outras e da tabela ----
  const AIR = 10, OX = L + spec.railWidth, OZ = W + spec.railWidth, top = spec.railTop;
  /** Quique em superfície horizontal: restituição e atrito com o giro. */
  const bounce = (b: Body, e: number, mu: number) => {
    const vn = -b.vy, ux = b.vx + R * b.wz, uz = b.vz - R * b.wx, u = Math.sqrt(ux * ux + uz * uz);
    if (u > 1e-9) { const j = Math.min(mu * (1 + e) * vn, (2 / 7) * u), k = 2.5 / R, jx = (-j * ux) / u, jz = (-j * uz) / u; b.vx += jx; b.vz += jz; b.wx -= k * jz; b.wz += k * jx; }
    b.vy = e * vn;
  };
  const stands = [...(mods.glass ?? [])];
  /** Bola no ar contra garrafa: ela desvia e perde força, a garrafa sai da mesa. */
  const clink = (b: Body) => {
    for (let i = 0; i < stands.length; i++) {
      const q = stands[i], dy = b.y - top - q.h, r = R * R - (dy > 0 ? dy * dy : 0); if (r <= 0) continue;
      const nx = q.x - b.x, nz = q.z - b.z, d = Math.sqrt(nx * nx + nz * nz) || 1e-9; if (d >= Math.sqrt(r) + (b.y - top > q.h * 0.62 ? q.rt : q.r)) continue;
      const ux = nx / d, uz = nz / d, vn = b.vx * ux + b.vz * uz; if (vn <= 0) continue;
      const M = spec.ballMass, j = (1.4 * vn) / (M + q.m); b.vx -= j * q.m * ux; b.vz -= j * q.m * uz; stands.splice(i, 1);
      emit({ t, k: 'glass', a: b.n, i: q.i, x: q.x, z: q.z, v: vn, vx: j * M * ux, vz: j * M * uz }); key(b); return;
    }
  };
  const fly = (b: Body) => {
    const h = DT / AIR;
    for (let i = 0; i < AIR && b.st === 'air'; i++) {
      b.vy -= G * h; b.x += b.vx * h; b.y += b.vy * h; b.z += b.vz * h;
      // outras bolas: choque em três dimensões; a de baixo está apoiada na mesa e não afunda
      for (const o of bs) {
        if (o === b || (o.st !== 'on' && o.st !== 'air')) continue;
        let nx = o.x - b.x, ny = o.y - b.y, nz = o.z - b.z; const d2 = nx * nx + ny * ny + nz * nz;
        if (d2 >= D2) continue;
        const d = Math.sqrt(d2) || 1; nx /= d; ny /= d; nz /= d;
        const vn = (b.vx - o.vx) * nx + (b.vy - o.vy) * ny + (b.vz - o.vz) * nz;
        if (vn <= 0) continue;
        wake(o); const j = 0.5 * (1 + eB) * vn;
        b.vx -= j * nx; b.vy -= j * ny; b.vz -= j * nz; o.vx += j * nx; o.vz += j * nz;
        if (o.st === 'air') o.vy += j * ny; else if (j * ny > 0.4) { o.st = 'air'; o.vy = j * ny; }
        if (mods.brake?.includes(b.n === 0 ? o.n : o.n === 0 ? b.n : -1)) cueHit = true;
        emit({ t, k: 'ball', a: b.n, b: o.n, x: b.x + nx * R, z: b.z + nz * R, v: vn }); key(b); key(o);
      }
      if (stands.length) clink(b);
      const ax = Math.abs(b.x), az = Math.abs(b.z), sx = b.x < 0 ? -1 : 1, sz = b.z < 0 ? -1 : 1, hole = holeAt(b);
      if (hole) { if (b.y <= R) { b.st = 'fall'; b.hole = hole.id; key(b); emit({ t, k: 'drop', a: b.n, hole: hole.id, x: b.x, z: b.z, v: Math.sqrt(b.vx * b.vx + b.vz * b.vz) }); } continue; }
      if (ax > OX || az > OZ) { if (b.y < top + R) { b.st = 'off'; b.moving = false; key(b); emit({ t, k: 'off', a: b.n, x: b.x, z: b.z, v: Math.sqrt(b.vx * b.vx + b.vz * b.vz), y: b.y, vx: b.vx, vy: b.vy, vz: b.vz }); } continue; }
      if (ax > L || az > W) {
        // em cima da madeira: quica e escorrega para o lado mais próximo, nunca fica parada ali
        if (b.y >= top + R || b.vy > 0) continue;
        const long = az - W > ax - L, over = long ? az - W : ax - L, out = over > 0.03 ? 1 : -1, hit = -b.vy;
        b.y = top + R; if (hit > 0.3) { bounce(b, 0.45, 0.25); emit({ t, k: 'land', a: b.n, x: b.x, z: b.z, v: hit, wood: true }); key(b); } else b.vy = 0;
        if (long) b.vz += out * sz * 1.5 * h; else b.vx += out * sx * 1.5 * h;
        continue;
      }
      // borracha: de frente se a bola está baixa, na quina de cima se está passando
      const gx = L - ax, gz = W - az, wx = gx < gz, gap = wx ? gx : gz, nx = wx ? -sx : 0, nz = wx ? 0 : -sz, vo = -(b.vx * nx + b.vz * nz);
      if (gap < R && vo > 0) {
        if (b.y <= top) { b.x += nx * (R - gap); b.z += nz * (R - gap); hitCushion(b, nx, nz, false); }
        else {
          const dy = b.y - top, d = Math.sqrt(gap * gap + dy * dy);
          if (d < R) { const qx = (nx * gap) / d, qz = (nz * gap) / d, qy = dy / d, vn = -(b.vx * qx + b.vy * qy + b.vz * qz); if (vn > 0) { const j = 1.6 * vn; b.vx += j * qx; b.vy += j * qy; b.vz += j * qz; emit({ t, k: 'cushion', a: b.n, x: b.x - nx * R, z: b.z - nz * R, v: vn, jaw: false }); key(b); } }
        }
      }
      if (b.y <= R && b.vy < 0) {
        const hit = -b.vy; b.y = R; bounce(b, 0.5, 0.2);
        if (hit > 0.12) emit({ t, k: 'land', a: b.n, x: b.x, z: b.z, v: hit, wood: false });
        if (b.vy < 0.22) { b.vy = 0; b.st = 'on'; }
        key(b);
      }
    }
  };

  const snapDt = opt.snapDt ?? SNAP_DT;
  let nextSnap = snapDt;
  while (!halted && t < MAX_T) {
    let any = false;
    for (let i = 0; i < N; i++) {
      const b = bs[i];
      if (!b.moving) continue;
      any = true;
      if (b.st === 'on') {
        if (!opt.frictionless) cloth(b, DT);
        const h = near(b) ? holeAt(b) : undefined;
        if (h) { b.st = 'fall'; b.hole = h.id; b.vy = 0; b.moving = true; key(b); emit({ t, k: 'drop', a: b.n, hole: h.id, x: b.x, z: b.z, v: Math.sqrt(b.vx * b.vx + b.vz * b.vz) }); }
        else if (Math.abs(b.x) > L + 0.2 || Math.abs(b.z) > W + 0.2) { b.st = 'off'; b.moving = false; key(b); emit({ t, k: 'off', a: b.n, x: b.x, z: b.z, v: 0, y: b.y, vx: b.vx, vy: 0, vz: b.vz }); }
      } else if (b.st === 'air') { fly(b); if (keysOn && diag.steps % 3 === 0) key(b); }
      if (b.st === 'fall') fall(b);
    }
    if (!any) break;
    const target = (diag.steps + 1) * DT;
    stepTable();
    t = target;
    diag.steps++;
    if (opt.trackEnergy) diag.energy.push(energy(spec, bs));
    opt.onStep?.(t, bs);
    if (t >= nextSnap - 1e-9) { nextSnap += snapDt; if (keysOn) for (const b of bs) if (b.moving) key(b); }
  }
  diag.ms = performance.now() - t0;
  const fin = new Map(bs.map((b) => [b.n, b]));
  return {
    dur: t, events, tracks, diag,
    final: balls.map((b) => { const f = fin.get(b.n); return f ? { n: b.n, x: f.x, z: f.z, on: f.st === 'on' } : { ...b }; }),
  };
}

/** Menor elevação para o taco passar por cima da madeira e das bolas atrás da branca. */
export function minElevation(spec: TableSpec, balls: BallPos[], dir: number, oy = 0): number {
  const cue = balls.find((b) => b.n === 0 && b.on);
  if (!cue) return 0;
  const R = spec.ballRadius, bx = -Math.cos(dir), bz = -Math.sin(dir), h0 = R * (1 + oy);
  const L = spec.length / 2, W = spec.width / 2, half = 0.009;
  const ex = bx > 1e-6 ? (L - cue.x) / bx : bx < -1e-6 ? (-L - cue.x) / bx : 1e9;
  const ez = bz > 1e-6 ? (W - cue.z) / bz : bz < -1e-6 ? (-W - cue.z) / bz : 1e9;
  const rail = Math.max(0.03, Math.min(ex, ez));
  let el = Math.atan2(spec.railTop + half + 0.004 - h0, rail);
  for (const b of balls) {
    if (!b.on || b.n === 0) continue;
    const dx = b.x - cue.x, dz = b.z - cue.z, along = dx * bx + dz * bz, across = Math.abs(dx * bz - dz * bx);
    if (along <= 0 || along > 1.3 || across > R + half) continue;
    el = Math.max(el, Math.atan2(2 * R + half + 0.003 - h0, Math.max(0.02, along - Math.sqrt(Math.max(0, R * R - across * across)) * 0.4)));
  }
  return Math.max(0.015, el);
}
export const canReach = (spec: TableSpec, balls: BallPos[], dir: number, oy = 0) => minElevation(spec, balls, dir, oy) <= MAX_ELEV;

/** Posição e quaternion não são enviados: quem exibe integra a rotação a partir de w. */
export function sampleTrack(k: Key[], t: number): { x: number; y: number; z: number; wx: number; wy: number; wz: number; done: boolean } {
  if (t <= k[0][0]) return { x: k[0][1], y: k[0][2], z: k[0][3], wx: 0, wy: 0, wz: 0, done: false };
  let lo = 0, hi = k.length - 1;
  if (t >= k[hi][0]) { const e = k[hi]; return { x: e[1], y: e[2], z: e[3], wx: e[4], wy: e[5], wz: e[6], done: true }; }
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (k[m][0] <= t) lo = m; else hi = m; }
  const a = k[lo], b = k[hi], f = (t - a[0]) / (b[0] - a[0]);
  return { x: a[1] + (b[1] - a[1]) * f, y: a[2] + (b[2] - a[2]) * f, z: a[3] + (b[3] - a[3]) * f, wx: a[4], wy: a[5], wz: a[6], done: false };
}

/** Uma posição é livre se está dentro da área útil e não encosta em outra bola. */
export function isFree(spec: TableSpec, balls: BallPos[], x: number, z: number, ignore = 0) {
  const R = spec.ballRadius;
  if (!Number.isFinite(x) || !Number.isFinite(z) || Math.abs(x) > spec.length / 2 - R || Math.abs(z) > spec.width / 2 - R) return false;
  return balls.every((b) => !b.on || b.n === ignore || (b.x - x) ** 2 + (b.z - z) ** 2 >= 4 * R * R + 1e-9);
}

/** Procura o ponto livre mais próximo na linha longa, primeiro em direção à tabela de baixo. */
export function spotBall(spec: TableSpec, balls: BallPos[], x0: number, z0: number, n: number): { x: number; z: number } {
  const lim = spec.length / 2 - spec.ballRadius;
  for (let i = 0; i < 4000; i++) { const x = x0 + i * 0.001; if (x > lim) break; if (isFree(spec, balls, x, z0, n)) return { x, z: z0 }; }
  for (let i = 0; i < 4000; i++) { const x = x0 - i * 0.001; if (x < -lim) break; if (isFree(spec, balls, x, z0, n)) return { x, z: z0 }; }
  return { x: x0, z: z0 };
}

/** Gerador com semente (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let r = Math.imul(a ^ (a >>> 15), 1 | a); r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r; return ((r ^ (r >>> 14)) >>> 0) / 4294967296; };
}
