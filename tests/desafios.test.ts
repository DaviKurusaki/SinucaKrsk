import { describe, expect, it } from 'vitest';
import { POOL9, minElevation, rng, simulate, strike } from '@krsk/physics';
import { factsOf } from '@krsk/rules';
import { CHALLENGES, MIDNIGHT } from '../apps/web/src/game/challenges.ts';
/** Procura uma tacada que resolva cada desafio, para nenhum ser impossível. */
describe('desafios têm solução', () => {
  it.each([...CHALLENGES, MIDNIGHT].map((c) => [c.id, c] as const))('%s', (_id, c) => {
    const r = rng(5); let ok = 0, n = 0; const end = Date.now() + 25000;
    while (ok < 3 && Date.now() < end) { n++; const dir = r() * 6.2832, oy = r() * 0.8 - 0.4, tl = simulate(POOL9, c.balls, strike(POOL9, { dir, power: 0.05 + r() * 0.75, elev: minElevation(POOL9, c.balls, dir, oy), ox: r() * 0.6 - 0.3, oy }), { keys: false }), f = factsOf(tl.events); if (c.ok({ potted: f.potted.map((p) => p.n), cue: tl.final[0], ev: tl.events, foul: false })) ok++; }
    console.log(c.id, `${ok} soluções em ${n} tacadas ao acaso`); expect(ok).toBeGreaterThan(0);
  });
});
