import { describe, expect, it } from 'vitest';
import { MODULES, Match, type Mode } from '@krsk/rules';
import { DEFAULT_LOOK, LOOK_OPTS, PODS, encodeClient, parseClient, parseLook } from '@krsk/protocol';
import { Gesto } from '../apps/web/src/core/gesto.ts';
import { FALAS, daBola } from '../apps/web/src/game/falas.ts';
import { measure, nextQuality, pickQuality } from '../apps/web/src/game/teste.ts';

const order = (m: Mode, seed: number) => MODULES[m].rack(seed).filter((b) => b.n).sort((a, b) => (Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.z - b.z)).map((b) => b.n);
const match = (mode: Mode) => new Match({ mode, bestOf: 1, callAll: false, shotClock: 0, assist: false }, 4, ['A', 'B']);

describe('montagem à mão', () => {
  it('aceita a montagem automática de cada modalidade e põe cada bola no lugar pedido', () => {
    for (const mode of ['bola8', 'bola9', 'bola10', 'parimpar', 'duplas', 'arcade', 'treino', 'relogio'] as const) { const m = match(mode), o = order(mode, 77), seat = m.g.turn; expect(m.rack(seat, o), mode).toBeNull(); const got = m.g.balls.filter((b) => b.n).sort((a, b) => (Math.abs(a.x - b.x) > 0.01 ? a.x - b.x : a.z - b.z)).map((b) => b.n); expect(got, mode).toEqual(o); expect(m.g.balls[0].n).toBe(0); }
  });
  it('recusa montagem fora da regra, bola repetida, vez do outro e depois da saída', () => {
    const m = match('bola8'), t = m.g.turn, o = order('bola8', 5), swap = (a: number, b: number) => { const q = [...o]; [q[a], q[b]] = [q[b], q[a]]; return q; };
    expect(m.rack(t, swap(4, 0))).toMatch(/A 8/); const sameGroup = [...o]; const i = sameGroup.findIndex((n, k) => k !== 14 && k !== 10 && k !== 4 && (n < 8) === (o[10] < 8)); [sameGroup[14], sameGroup[i]] = [sameGroup[i], sameGroup[14]]; expect(m.rack(t, sameGroup)).toMatch(/cantos/);
    expect(m.rack(t, [...o.slice(0, 14), o[0]])).toMatch(/Faltam/); expect(m.rack(1 - t, o)).toMatch(/vez/); expect(m.rack(t, o)).toBeNull(); m.shoot(t, { dir: 0, force: 0.9, elev: 0, ox: 0, oy: 0, call: null }); m.settle(); expect(m.rack(m.g.turn, o)).not.toBeNull(); expect(match('snooker6').rack(match('snooker6').g.turn, [1, 2, 3, 4, 5, 6])).not.toBeNull();
    const n = match('bola9'), q = order('bola9', 3); [q[0], q[1]] = [q[1], q[0]]; expect(n.rack(n.g.turn, q)).toMatch(/A 1/);
  });
  it('a montagem escolhida muda a saída', () => { const run = (seed: number) => { const m = match('bola8'); m.rack(m.g.turn, order('bola8', seed)); m.shoot(m.g.turn, { dir: 0, force: 1, elev: 0, ox: 0, oy: 0, call: null }); m.settle(); return m.g.balls.map((b) => [b.n, b.on]).toString() + m.g.balls.map((b) => b.x.toFixed(2)).toString(); }; expect(run(1)).not.toBe(run(2)); });
});

describe('gesto do celular', () => {
  const swing = (g: Gesto, peak: number, back = true, noise = 0) => { let t = 1000, hit: number | null = null, max = 0; const f = (a: number, n: number) => { for (let i = 0; i < n && hit === null; i++) { const r = g.accel(a + noise * Math.sin(t * 3.1), (t += 16)); max = Math.max(max, r.pull); hit = r.hit; } }; f(0, 20); if (back) { f(-3, 12); f(3, 12); } f(peak / 0.16, 10); f(-peak / 0.08, 10); return { hit, max }; };
  it('mais braço dá mais força, e sempre dentro do limite', () => { const f = [0.7, 1.3, 2, 2.8, 5].map((p) => swing(new Gesto(), p).hit!); for (const x of f) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThanOrEqual(1); } for (let i = 1; i < f.length; i++) expect(f[i]).toBeGreaterThanOrEqual(f[i - 1]); expect(f[4]).toBe(1); expect(f[0]).toBeLessThan(0.3); });
  it('recuo aparece antes da batida', () => { expect(swing(new Gesto(), 2).max).toBeGreaterThan(0.1); });
  it('mão parada, tremida ou só recuando não bate', () => { const g = new Gesto(); let t = 0; for (let i = 0; i < 600; i++) expect(g.accel(0.8 * Math.sin(i * 0.9), (t += 16)).hit).toBeNull(); const b = new Gesto(); t = 0; for (let i = 0; i < 12; i++) expect(b.accel(-5, (t += 16)).hit).toBeNull(); for (let i = 0; i < 12; i++) expect(b.accel(5, (t += 16)).hit).toBeNull(); expect(b.accel(NaN, t + 16).hit).toBeNull(); });
  it('dedo: puxar e empurrar bate; puxar e soltar não', () => { const g = new Gesto(); let t = 0, y = 0, hit: number | null = null; for (let i = 0; i < 20; i++) hit ??= g.touch((y -= 0.006), (t += 16)).hit; expect(hit).toBeNull(); expect(g.pull).toBeGreaterThan(0.1); for (let i = 0; i < 12; i++) hit ??= g.touch((y += 0.02), (t += 16)).hit; expect(hit).toBeGreaterThan(0.2); });
});

describe('teste de desempenho', () => {
  it('mede e escolhe', () => {
    const ok = measure(Array(600).fill(16.7)), bad = measure(Array(300).fill(33)); expect(ok.ok).toBe(true); expect(Math.round(ok.fps)).toBe(60); expect(bad.ok).toBe(false); expect(measure([...Array(90).fill(16.7), ...Array(10).fill(60)]).ok).toBe(false);
    expect(nextQuality([])).toBe('medio'); expect(nextQuality([{ q: 'medio', ...ok }])).toBe('alto'); expect(nextQuality([{ q: 'medio', ...bad }])).toBe('economico'); expect(nextQuality([{ q: 'medio', ...ok }, { q: 'alto', ...bad }])).toBeNull();
    expect(pickQuality([{ q: 'medio', ...ok }, { q: 'alto', ...bad }])).toBe('medio'); expect(pickQuality([{ q: 'medio', ...ok }, { q: 'alto', ...ok }])).toBe('alto'); expect(pickQuality([{ q: 'medio', ...bad }, { q: 'economico', ...bad }])).toBe('economico');
  });
});

describe('personagem novo', () => {
  it('completa quem foi salvo antes e limpa o nome do taco', () => { const old: Record<string, unknown> = { ...DEFAULT_LOOK, tattoo: 2, hat: 6 }; for (const k of ['tatSide', 'frame', 'cueCase', 'engrave', 'cueText']) delete old[k]; expect(parseLook(old)).toMatchObject({ tattoo: 2, hat: 6, frame: 0, cueCase: 0, cueText: '' }); expect(parseLook({ ...DEFAULT_LOOK, cueText: '<b>Zé</b>' })!.cueText).toBe('bZéb'); expect(parseLook({ ...DEFAULT_LOOK, cueText: 'x'.repeat(17) })).toBeNull(); for (const k of ['hat', 'tattoo', 'frame', 'cueCase'] as const) expect(parseLook({ ...DEFAULT_LOOK, [k]: LOOK_OPTS[k] })).toBeNull(); });
  it('pose com estojo e pedido de montagem são validados', () => { const p = { s: 'livre', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, sp: 0 }; expect(parseClient(encodeClient('pose', { p: { ...p, e: true, g: 'estojo' } }))).toMatchObject({ p: { e: true, g: 'estojo' } }); expect(parseClient(encodeClient('rack', { rev: 1, order: [1, 2, 3] }))).toMatchObject({ order: [1, 2, 3] }); for (const o of [[1, 2], [0, 1, 2], [1, 2, 16], Array(16).fill(1)]) expect(parseClient(encodeClient('rack', { rev: 1, order: o }))).toBeNull(); });
});

describe('pod', () => {
  const pose = { s: 'livre', x: 0, y: 0, z: 0, yaw: 0, pitch: 0, crouch: 0, sp: 0 };
  it('viaja na pose: na mão, na tabela ou no bolso', () => {
    expect(parseClient(encodeClient('pose', { p: { ...pose, v: {}, g: 'tragar' } }))).toMatchObject({ p: { v: {}, g: 'tragar' } }); expect(parseClient(encodeClient('pose', { p: { ...pose, v: { x: 0.4, z: 0.74, a: 1.5 } } }))).toMatchObject({ p: { v: { x: 0.4, z: 0.74, a: 1.5 } } });
    expect((parseClient(encodeClient('pose', { p: pose })) as { p: object }).p).not.toHaveProperty('v'); expect(parseClient(encodeClient('pose', { p: { ...pose, v: { x: 9, z: 0 } } }))).toBeNull();
  });
  it('o sopro é validado e a cor entra em personagem antigo', () => {
    expect(parseClient(encodeClient('fx', { e: { k: 'fumaca', n: 7, f: 0.9, x: 0.1, y: 0.79, z: 0.2 } }))).toMatchObject({ e: { k: 'fumaca', n: 7 } }); expect(parseClient(encodeClient('fx', { e: { k: 'fumaca', n: 1, f: 2 } }))).toBeNull();
    const old: Record<string, unknown> = { ...DEFAULT_LOOK }; delete old.pod; expect(parseLook(old)).toMatchObject({ pod: 0 }); expect(parseLook({ ...DEFAULT_LOOK, pod: LOOK_OPTS.pod })).toBeNull(); expect(PODS.length).toBe(LOOK_OPTS.pod);
  });
});

describe('falas e pessoas', () => {
  it('cada amigo fala na hora combinada', () => { expect(FALAS.medio.acertou!.map((f) => f[0])).toEqual(['Vai tomano!', 'Mirado, paizão!']); expect(FALAS.medio.errou![0][0]).toBe('Não cago uma!'); expect(FALAS.facil.mataramMinha![0][0]).toBe('Gremioooo!'); expect(FALAS.dificil.bola![0][0]).toBe('Por mim!'); });
  it('sabe de quem é a bola', () => { expect(daBola(3, 'lisas')).toBe(true); expect(daBola(12, 'lisas')).toBe(false); expect(daBola(12, 'listradas')).toBe(true); expect(daBola(8, 'listradas')).toBe(false); expect(daBola(4, 'pares')).toBe(true); expect(daBola(5, 'pares')).toBe(false); expect(daBola(5, 'impares')).toBe(true); expect(daBola(9, null)).toBe(true); });
  it('pessoa realista viaja no personagem e tem limite', () => { expect(parseLook({ ...DEFAULT_LOOK, pessoa: 22 })).toMatchObject({ pessoa: 22 }); expect(parseLook({ ...DEFAULT_LOOK, pessoa: 23 })).toBeNull(); const old: Record<string, unknown> = { ...DEFAULT_LOOK }; delete old.pessoa; expect(parseLook(old)).toMatchObject({ pessoa: 1 }); });
});
