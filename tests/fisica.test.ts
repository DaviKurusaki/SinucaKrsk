import { describe, expect, it } from 'vitest';
import { POOL9, SNOOKER12, TABLES, rng, sampleTrack, simulate, strike, tableGeo, type BallPos, type Timeline } from '@krsk/physics';

const R = POOL9.ballRadius;
const cueAt = (x: number, z: number): BallPos => ({ n: 0, x, z, on: true });
export function rack(seed = 1): BallPos[] {
  const r = rng(seed), out: BallPos[] = [cueAt(-0.75, 0.03)];
  let n = 1;
  for (let i = 0; i < 5; i++) for (let j = 0; j <= i; j++) out.push({ n: n++, x: 0.635 + i * (R * Math.sqrt(3) + 5e-5) + r() * 2e-5, z: (j - i / 2) * (2 * R + 5e-5) + r() * 2e-5, on: true });
  return out;
}
const contained = (tl: Timeline, spec = POOL9) => {
  const r = spec.ballRadius;
  for (const b of tl.final) if (b.on) {
    expect(Math.abs(b.x)).toBeLessThan(spec.length / 2 + 0.03);
    expect(Math.abs(b.z)).toBeLessThan(spec.width / 2 + 0.03);
    for (const c of tl.final) if (c.on && c.n > b.n) expect(Math.hypot(b.x - c.x, b.z - c.z)).toBeGreaterThan(2 * r - 1e-6);
  }
};

describe('colisões', () => {
  it('frontal, massas iguais, sem atrito, e=1: transfere toda a velocidade', () => {
    const tl = simulate(POOL9, [cueAt(-0.2, 0), { n: 1, x: 0.2, z: 0, on: true }], null, { frictionless: true, eBall: 1, trackEnergy: true, stopWhen: (e) => e.k === 'cushion' }, (bs) => { bs[0].vx = 2; });
    const hit = tl.events.find((e) => e.k === 'ball')!;
    expect(hit.v).toBeCloseTo(2, 12);
    expect(tl.final[0].x).toBeCloseTo(0.2 - 2 * R, 9);
    for (const e of tl.diag.energy.slice(0, -1)) expect(Math.abs(e - tl.diag.e0) / tl.diag.e0).toBeLessThan(1e-12);
  });
  it('energia nunca aumenta durante uma abertura forte', () => {
    const tl = simulate(POOL9, rack(), strike(POOL9, { dir: 0, power: 1, elev: 0.03, ox: 0, oy: 0 }), { trackEnergy: true });
    let prev = tl.diag.e0;
    for (const e of tl.diag.energy) { expect(e).toBeLessThanOrEqual(prev * (1 + 1e-9)); prev = e; }
  });
  it('corte de meia bola separa perto de 90° para bola deslizando', () => {
    const tl = simulate(POOL9, [cueAt(-0.1, 0), { n: 1, x: 0, z: R, on: true }], null, { frictionless: true, eBall: 1, stopWhen: (e) => e.k === 'cushion' }, (bs) => { bs[0].vx = 1; });
    const ev = tl.events[0] as { t: number }, d = (n: number, k: 1 | 3) => { const tr = tl.tracks.get(n)!; return tr[tr.length - 1][k] - tr.find((q) => q[0] >= ev.t - 1e-9)![k]; };
    expect(d(0, 1) * d(1, 1) + d(0, 3) * d(1, 3)).toBeCloseTo(0, 6);
  });
});

describe('efeito', () => {
  const run = (oy: number, ox = 0) => simulate(POOL9, [cueAt(-0.3, 0), { n: 1, x: 0, z: 0, on: true }], strike(POOL9, { dir: 0, power: 0.4, elev: 0.02, ox, oy }), { stopWhen: (() => { let n = 0; return (e) => e.k === 'ball' && ++n === 2; })() });
  it('parada, seguida e puxada são distintas', () => {
    const x = Object.fromEntries([['puxada', -0.45], ['parada', -0.12], ['seguida', 0.4]].map(([k, oy]) => [k, run(oy as number).final[0].x])) as Record<string, number>;
    console.log('Branca após contato em x≈-0,057 m:', x);
    expect(x.puxada).toBeLessThan(-0.35);
    expect(Math.abs(x.parada + 2 * R)).toBeLessThan(0.12);
    expect(x.seguida).toBeGreaterThan(0.2);
  });
  it('efeito lateral muda o rebote na tabela, simétrico', () => {
    const z = (ox: number) => { const tl = simulate(POOL9, [cueAt(0, 0)], strike(POOL9, { dir: 0, power: 0.3, elev: 0.02, ox, oy: 0 }), { stopWhen: (e) => e.k === 'cushion' && e.x < 0 }); return tl.final[0].z; };
    expect(Math.abs(z(0))).toBeLessThan(1e-3);
    expect(Math.abs(z(0.4))).toBeGreaterThan(0.08);
    expect(z(0.4)).toBeCloseTo(-z(-0.4), 6);
  });
  it('fora da zona segura a sola escorrega', () => {
    expect(strike(POOL9, { dir: 0, power: 1, elev: 0, ox: 0.6, oy: 0 }).miss).toBe(true);
    expect(strike(POOL9, { dir: 0, power: 1, elev: 0, ox: 0.6, oy: 0 }, { vmax: 6, safe: 0.65 }).miss).toBe(false);
  });
  it('repouso é estável e sem inversão', () => {
    const vs: number[] = [];
    simulate(POOL9, [cueAt(-1, 0)], strike(POOL9, { dir: 0, power: 0.06, elev: 0, ox: 0, oy: 0 }), { onStep: (_t, b) => vs.push(b[0].vx) });
    expect(vs.every((v) => v >= 0)).toBe(true);
    expect(vs.at(-1)).toBe(0);
  });
});

describe('robustez', () => {
  it('abertura forte: sem atravessar em 30, 60 e 144 FPS e mesmo resultado', () => {
    const go = () => simulate(POOL9, rack(), strike(POOL9, { dir: -0.02, power: 1, elev: 0.03, ox: 0, oy: 0.1 }));
    const ref = go();
    console.log(`Abertura: ${ref.diag.steps} passos em ${ref.diag.ms.toFixed(1)} ms, ${ref.events.length} eventos, iterações máx. ${ref.diag.maxIter}, caídas ${ref.final.filter((b) => !b.on).length}`);
    contained(ref);
    expect(ref.diag.stuck).toBe(0);
    for (const fps of [30, 60, 144]) {
      const tl = go();
      expect(tl.final).toEqual(ref.final);
      for (let t = 0; t < tl.dur; t += 1 / fps) {
        const p = [...tl.tracks.entries()].map(([, k]) => sampleTrack(k, t)).filter((q) => q.y > R * 0.99);
        for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) expect(Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z)).toBeGreaterThan(2 * R * 0.93);
      }
    }
  });
  it('a abertura espalha o triângulo', () => {
    let rails = 0, near = 0; const N = 20;
    for (let s = 0; s < N; s++) { const tl = simulate(POOL9, rack(s), strike(POOL9, { dir: Math.atan2(-0.03, 1.33), power: 0.95, elev: 0.03, ox: 0, oy: 0.05 })); rails += new Set(tl.events.flatMap((e) => (e.k === 'cushion' && e.a ? [e.a] : []))).size / N; near += tl.final.filter((b) => b.on && b.n && Math.hypot(b.x - 0.75, b.z) < 0.2).length / N; }
    console.log(`Abertura: ${rails.toFixed(1)} bolas chegam às tabelas, ${near.toFixed(1)} ficam no lugar`); expect(rails).toBeGreaterThan(8); expect(near).toBeLessThan(4);
  });
  it('bolas quase encostadas, inclusive na tabela: sem sobreposição, sem fuga, sem ganho de energia relevante', () => {
    const r = rng(3), D = 2 * R; let gain = 0;
    for (let s = 0; s < 200; s++) {
      const bs: BallPos[] = [cueAt(-0.6, r() * 0.8 - 0.4)], cx = r() * 1.1, cz = s % 2 ? 0.6 : 0.3 * r();
      for (let n = 1; n < 9; n++) for (let k = 0; k < 200; k++) { const a = r() * 6.28, b = n === 1 ? { x: cx, z: cz } : bs[1 + Math.floor(r() * (n - 1))], g = n === 1 ? 0 : D + r() * 4e-4, x = b.x + Math.cos(a) * g, z = b.z + Math.sin(a) * g; if (Math.abs(z) < 0.606 && Math.abs(x) < 1.24 && bs.every((q) => Math.hypot(q.x - x, q.z - z) >= D)) { bs.push({ n, x, z, on: true }); break; } }
      const tl = simulate(POOL9, bs, strike(POOL9, { dir: Math.atan2(cz - bs[0].z, cx + 0.6) + (r() - 0.5) * 0.1, power: 0.2 + r() * 0.8, elev: 0.03, ox: 0, oy: 0 }), { trackEnergy: true });
      let p = tl.diag.e0; for (const e of tl.diag.energy) { gain = Math.max(gain, e / Math.max(p, 1e-4) - 1); p = e; }
      expect(tl.events.length).toBeLessThan(300); expect(tl.diag.stuck).toBe(0); expect(tl.events.some((e) => e.k === 'off')).toBe(false);
      for (const a of tl.final) for (const b of tl.final) if (a.on && b.on && a.n < b.n) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(D - 2e-5);
    }
    expect(gain).toBeLessThan(0.002);
  });
  it.each(['pool9', 'snooker12'] as const)('200 tacadas com o taco levantado em %s: pode sair da mesa, nunca trava nem some', (id) => {
    const spec = TABLES[id], r = rng(5); let off = 0;
    for (let i = 0; i < 200; i++) {
      const bs: BallPos[] = []; for (let n = 0; n < 6; n++) for (let k = 0; k < 50; k++) { const x = (r() - 0.5) * (spec.length - 0.1), z = (r() - 0.5) * (spec.width - 0.1); if (bs.every((b) => Math.hypot(b.x - x, b.z - z) > 0.06)) { bs.push({ n, x, z, on: true }); break; } }
      const tl = simulate(spec, bs, strike(spec, { dir: r() * 6.283, power: r(), elev: 0.2 + r() * 1.2, ox: r() * 0.8 - 0.4, oy: r() * 0.6 - 0.3 })); expect(tl.diag.stuck).toBe(0); expect(tl.dur).toBeLessThan(44); contained(tl, spec);
      for (const b of tl.final) { const out = tl.events.filter((e) => (e.k === 'off' || e.k === 'pocket') && e.a === b.n).length; expect(out).toBe(b.on ? 0 : 1); off += tl.events.some((e) => e.k === 'off' && e.a === b.n) ? 1 : 0; }
    }
    console.log(id, 'fora da mesa:', off); expect(off).toBeGreaterThan(0); expect(off).toBeLessThan(60);
  });
  it.each(['pool9', 'snooker12'] as const)('400 tacadas aleatórias em %s: nada escapa, nada trava', (id) => {
    const spec = TABLES[id], r = rng(77);
    let stuck = 0, off = 0, pots = 0, bounced = 0;
    for (let i = 0; i < 400; i++) {
      const bs: BallPos[] = [];
      for (let n = 0; n < 6; n++) for (let k = 0; k < 50; k++) { const x = (r() - 0.5) * (spec.length - 0.1), z = (r() - 0.5) * (spec.width - 0.1); if (bs.every((b) => Math.hypot(b.x - x, b.z - z) > 0.06)) { bs.push({ n, x, z, on: true }); break; } }
      const tl = simulate(spec, bs, strike(spec, { dir: r() * 6.283, power: 0.2 + r(), elev: r() * 0.12, ox: r() * 0.8 - 0.4, oy: r() * 0.6 - 0.3 }));
      stuck += tl.diag.stuck; off += tl.events.filter((e) => e.k === 'off').length;
      const drops = tl.events.filter((e) => e.k === 'drop').length, p = tl.events.filter((e) => e.k === 'pocket').length;
      pots += p; bounced += drops - p;
      const o = tl.events.find((e) => e.k === 'off'); if (o) console.log(tl.events.filter((e) => e.k !== 'strike' && e.a === (o as { a: number }).a).slice(-4));
      expect(tl.dur).toBeLessThan(44);
      contained(tl, spec);
    }
    console.log(id, { stuck, off, pots, bounced });
    expect(stuck).toBe(0); expect(off).toBe(0);
  });
});

describe('caçapa de canto', () => {
  const h = tableGeo(POOL9).holes[3];
  const shoot = (z: number, dir: number, v = 1.2, x = 0.8) => simulate(POOL9, [{ n: 1, x, z, on: true }], null, {}, (bs) => { bs[0].vx = Math.cos(dir) * v; bs[0].vz = Math.sin(dir) * v; bs[0].wx = bs[0].vz / R; bs[0].wz = -bs[0].vx / R; });
  it('entrada limpa', () => {
    const tl = shoot(h.mz - (h.mx - 0.8), Math.PI / 4);
    expect(tl.final[0].on).toBe(false);
    expect(tl.events.some((e) => e.k === 'cushion' && e.v > 0.3 && e.x < h.x - 0.05)).toBe(false);
  });
  it('rejeição nos dois bicos', () => {
    let rej = 0, first = 0;
    for (let i = 0; i < 80; i++) {
      const tl = shoot(h.mz - (h.mx - 0.8) + 0.03 + i * 0.0008, Math.PI / 4, 2.6);
      const jaws = tl.events.filter((e) => e.k === 'cushion' && e.jaw && e.x > 1).length;
      if (tl.final[0].on && jaws >= 2) { rej++; first ||= i; }
    }
    console.log('Rejeições com dois toques no bico:', rej, 'primeira em', first);
    expect(rej).toBeGreaterThan(0);
  });
  it('bola parada na boca permanece, sem ímã', () => {
    const d = h.r + 0.0006;
    const tl = simulate(POOL9, [{ n: 1, x: h.x - d * Math.SQRT1_2, z: h.z - d * Math.SQRT1_2, on: true }], null, {}, (bs) => { bs[0].wy = 5; });
    expect(tl.final[0].on).toBe(true);
    const slow = shoot(h.mz - (h.mx - 0.8), Math.PI / 4, 0.32);
    expect(slow.final[0].on).toBe(true);
  });
});

it('snooker: bola rola até a caçapa do meio', () => {
  const tl = simulate(SNOOKER12, [{ n: 1, x: 0, z: 0.3, on: true }], null, {}, (bs) => { bs[0].vz = 1; });
  expect(tl.final[0].on).toBe(false);
});

describe('salto, massé e pano molhado', () => {
  const alone = (i: Partial<Parameters<typeof strike>[1]>, x = -0.6, z = 0, extra: BallPos[] = [], mods = {}) => simulate(POOL9, [cueAt(x, z), ...extra], strike(POOL9, { dir: 0, power: 0.5, elev: 0.03, ox: 0, oy: 0, ...i }), { mods });
  const top = (tl: Timeline) => Math.max(...tl.tracks.get(0)!.map((k) => k[2])) - R;
  it('taco baixo não tira a bola do pano; levantado passa por cima de outra', () => {
    expect(top(alone({}))).toBeLessThan(0.004);
    const over = (elev: number) => { const tl = alone({ power: 0.7, elev }, -0.6, 0, [{ n: 1, x: -0.1, z: 0, on: true }]), hit = tl.events.find((e) => e.k === 'ball')?.t ?? 99; return tl.tracks.get(0)!.some((k) => k[1] > -0.05 && k[0] < hit); };
    expect(top(alone({ power: 0.7, elev: 0.62 }))).toBeGreaterThan(2 * R); expect(over(0.03)).toBe(false); expect(over(0.62)).toBe(true);
  });
  it('massé: com efeito de lado a branca sai reta e faz a curva para o lado do efeito', () => {
    const dev = (ox: number, elev: number) => { const tl = alone({ elev, ox, power: 0.4 }, 0), c = tl.events.find((e) => e.k === 'cushion')?.t ?? 99, k = tl.tracks.get(0)!.filter((q) => q[0] < c); return k[k.length - 1][3]; };
    expect(Math.abs(dev(0, 1.2))).toBeLessThan(0.01); expect(Math.abs(dev(0.5, 1.2))).toBeGreaterThan(0.05); expect(Math.sign(dev(0.5, 1.2))).toBe(-Math.sign(dev(-0.5, 1.2))); expect(Math.abs(dev(0.5, 1.2))).toBeGreaterThan(Math.abs(dev(0.5, 0.03)));
  });
  it('bola saltada acerta a garrafa na madeira: ela voa para fora, a bola desvia; por baixo não encosta', () => {
    const glass = [{ i: 7, n: 0, f: 1, x: 1.3725, z: 0.01, h: 0.228, r: 0.0305, rt: 0.0135, m: 0.5 }], go = (power: number, elev: number, g = glass) => alone({ power, elev }, 0, 0, [], { glass: g }), hits = (tl: Timeline) => tl.events.filter((e) => e.k === 'glass');
    const found = [0.7, 0.75, 0.8, 0.85, 0.9, 0.95, 1].map((p) => [p, hits(go(p, 0.62))] as const).filter(([, h]) => h.length); expect(found.length).toBeGreaterThan(1); console.log('força que acerta a garrafa:', found.map(([p]) => p).join(' '));
    const [p, [h]] = found[0], tl = go(p, 0.62); expect(h).toMatchObject({ a: 0, i: 7 }); expect((h as { vx: number }).vx).toBeGreaterThan(0.3); expect(hits(tl)).toHaveLength(1); expect(tl.final).not.toEqual(go(p, 0.62, []).final); expect(go(p, 0.62).final).toEqual(tl.final);
    expect(hits(go(1, 0.03))).toHaveLength(0);
  });
  it('a poça freia, e só quem passa por ela', () => {
    const wet = [{ x: 0, z: 0, r: 0.15, d: 8 }], end = (z: number, w = wet) => alone({ power: 0.25 }, -0.6, z, [], { wet: w }), dist = (tl: Timeline) => tl.tracks.get(0)!.reduce((s, k, i, l) => s + (i ? Math.hypot(k[1] - l[i - 1][1], k[3] - l[i - 1][3]) : 0), 0);
    expect(dist(end(0))).toBeLessThan(dist(end(0, [])) - 0.2); expect(end(0.45).final).toEqual(end(0.45, []).final);
  });
});
