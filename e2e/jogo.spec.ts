import { expect, test, type Browser, type Page } from '@playwright/test';

const Q = '?diag=1&gfx=diag&ws=' + encodeURIComponent('ws://localhost:8797/ws');
/* eslint-disable @typescript-eslint/no-explicit-any */
type Sk = any;
const st = (p: Page): Promise<Sk> => p.evaluate(() => (window as Sk).__sk.state());
const run = (p: Page, f: string) => p.evaluate(f);
async function open(b: Browser, name: string, path = '/', q = Q) {
  const c = await b.newContext(), p = await c.newPage(); const errs: string[] = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript((n) => { if (!localStorage.getItem('sinucakrsk')) localStorage.setItem('sinucakrsk', JSON.stringify({ v: 2, look: null, set: {}, prog: { tutorial: true }, nome: n })); }, name);
  await p.goto(path + q); await p.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await run(p, `__sk.app.applySettings()`); return { p, c, errs };
}
/** O Chromium sem janela distorce o movimento com o ponteiro capturado: usa o modo de arraste, que passa pelo mesmo código. */
const noLock = (p: Page) => p.addInitScript(() => { Element.prototype.requestPointerLock = () => Promise.reject(new Error('sem captura')); });
const until = async (p: Page, f: (s: Sk) => boolean, what: string, ms = 60000) => { await expect.poll(async () => { const s = await st(p); return !!s.m && f(s); }, { timeout: ms, message: what }).toBe(true); return st(p); };
const G = (s: Sk) => ({ balls: s.m.g.balls, turn: s.m.g.turn, scores: s.m.g.scores, phase: s.m.g.phase, shot: s.m.g.shotNo });
async function host(b: Browser, mode: string, n: number) {
  const A = await open(b, 'A'); await A.p.getByRole('button', { name: 'Criar sala e chamar um amigo' }).click(); await A.p.locator('select').first().selectOption({ label: mode }); await A.p.getByRole('button', { name: 'Criar sala', exact: true }).click(); await expect(A.p.getByRole('heading', { name: /^Sala [A-Z0-9]{6}$/ })).toBeVisible();
  const path = new URL(A.p.url()).pathname; expect(path).toMatch(/^\/sala\/[A-Z0-9]{6}$/); const all = [A]; for (let i = 1; i < n; i++) { const o = await open(b, 'J' + i, path); await expect(o.p.getByRole('heading', { name: /^Sala/ })).toBeVisible(); all.push(o); } return { all, path };
}
const ready = async (ps: { p: Page }[]) => { for (const o of ps) await o.p.getByRole('button', { name: 'Estou pronto' }).click(); for (const o of ps) await until(o.p, (s) => s.room.phase === 'jogo' && s.screen === '', 'partida começou'); };

test('bot: mirar e bater com o mouse, sem servidor', async ({ page }) => {
  await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  await page.getByRole('button', { name: 'Treino, desafios e laboratório' }).click(); await page.getByRole('button', { name: 'Treino livre com a mesa montada' }).click(); await until(page, (s) => s.mode === 'jogo', 'treino aberto');
  await page.mouse.move(480, 300); await page.mouse.click(480, 300); await page.mouse.click(480, 300, { button: 'right' }); await until(page, (s) => s.body === 'mirando', 'entrou na mira');
  await page.mouse.down(); for (let i = 1; i <= 12; i++) { await page.mouse.move(480, 300 + i * 18); await page.waitForTimeout(12); } expect((await st(page)).body).toBe('preparando'); for (let i = 1; i <= 7; i++) await page.mouse.move(480, 516 - i * 45); await page.mouse.up();
  const s = await until(page, (q) => q.m.g.shotNo === 1 && !q.sim, 'tacada pelo gesto'); expect(s.m.g.balls.some((b: Sk, i: number) => i > 0 && Math.abs(b.z) > 0.2)).toBe(true);
  await page.evaluate(() => (window as Sk).__sk.app.undo()); expect((await st(page)).m.g.shotNo).toBe(0);
});

test('perder o foco cancela a preparação sem bater', async ({ page }) => {
  await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await run(page, `__sk.app.startSolo('treino')`); await page.mouse.click(480, 300); await page.mouse.click(480, 300, { button: 'right' }); await until(page, (s) => s.body === 'mirando', 'mira');
  await page.mouse.down(); await page.mouse.move(480, 420); await page.mouse.move(480, 500); await run(page, `window.dispatchEvent(new Event('blur'))`); await page.mouse.move(480, 100); await page.mouse.up(); await page.waitForTimeout(600); const s = await st(page); expect(s.m.g.shotNo).toBe(0); expect(s.sim).toBe(false);
});

test('dois jogadores e um espectador que entra durante o golpe', async ({ browser }) => {
  const { all, path } = await host(browser, 'Bola 8', 2); await ready(all); const t = (await st(all[0].p)).m.g.turn, A = all[t].p, B = all[1 - t].p;
  // A mira e B caminha até a caçapa do canto
  await run(A, `__sk.app.player.toggleAim()`); await run(B, `(()=>{const p=__sk.app.player;p.pos.set(1.75,0,1.25);p.yaw=-2.2;p.keys.add('frente');setTimeout(()=>p.keys.clear(),500)})()`); await expect.poll(async () => (await st(B)).actors.find((a: Sk) => a.k === t)?.aim, { message: 'B vê A mirando' }).toBe(true);
  await expect.poll(() => run(B, `__sk.app.player.keys.size===0&&__sk.app.player.vel.length()<0.01`), { message: 'B terminou de andar' }).toBe(true); const where = (await st(B)).pos; await run(A, `__sk.shoot({dir:0.015,force:0.85})`); await until(B, (s) => s.sim, 'B vê a tacada'); const C = await open(browser, 'C', path); const c0 = await until(C.p, (s) => s.me >= 4, 'C é espectador'); expect(c0.room.members.length).toBe(3);
  const f = []; for (const p of [A, B, C.p]) f.push(G(await until(p, (s) => s.m.g.shotNo === 1 && !s.sim, 'fim da simulação', 90000))); expect(f[1]).toEqual(f[0]); expect(f[2]).toEqual(f[0]);
  const after = (await st(B)).pos; expect(Math.hypot(after[0] - where[0], after[2] - where[2])).toBeLessThan(0.05);
  for (const p of [A, B, C.p]) { const s = await st(p); for (const [n, x, z] of s.shown) { const b = s.m.g.balls.find((q: Sk) => q.n === n); if (b?.on) expect(Math.hypot(b.x - x, b.z - z)).toBeLessThan(1e-3); } }
  // reconexão: B cai e volta ao mesmo lugar com o mesmo estado
  await run(B, `__sk.net.drop()`); await expect.poll(async () => (await st(B)).net.state, { timeout: 30000 }).toBe('online'); await until(B, (s) => s.m.g.shotNo === 1, 'estado restaurado'); expect((await st(B)).me).toBe(1 - t); console.log('ping', (await st(B)).net, 'desempenho de C', (await st(C.p)).stats);
  await run(A, `(()=>{const a=__sk.app;a.player.stopAct();a.self.beer={k:0,f:1};const s=a.world.copa.spot(0,.8);a.world.copa.put(0,1,s.x,s.z);a.lousa.open();a.session.draw({c:1,p:[10,10,500,500]});a.walk()})()`); await run(B, `__sk.app.player.stopAct();__sk.app.self.beer=null`); await expect.poll(() => run(B, `[__sk.app.world.copa.items.size,__sk.app.world.moveis.quadro.strokes.length]`), { message: 'garrafa e quadro chegam a B' }).toEqual([1, 1]);
  for (const o of [...all, C]) { expect(o.errs).toEqual([]); await o.c.close(); }
});

test('duplas com quatro clientes, saída do anfitrião e convite recarregado', async ({ browser }) => {
  const { all, path } = await host(browser, 'Duplas 2×2', 4); await all[0].p.getByRole('button', { name: 'Sair da sala' }).click(); await expect.poll(async () => (await st(all[1].p)).room.members.find((m: Sk) => m.host)?.seat).toBe(1);
  await all[0].p.goto(path + Q); await expect(all[0].p.getByRole('heading', { name: /^Sala/ })).toBeVisible(); expect((await st(all[0].p)).me).toBe(0); await ready(all); const seq: number[] = [];
  for (let k = 1; k <= 4; k++) { const s = await until(all[0].p, (q) => !q.sim && q.m.g.shotNo === k - 1, 'pronto'); const turn = s.m.g.turn; seq.push(turn); await until(all[turn].p, (q) => !q.sim && q.m.rev === s.m.rev, 'sincronizado'); await run(all[turn].p, `__sk.shoot({dir:1.57,force:0.04})`); }
  await until(all[3].p, (q) => q.m.g.shotNo === 4, 'quatro tacadas'); expect(new Set(seq).size).toBe(4); expect(seq[0] % 2).not.toBe(seq[1] % 2); for (const o of all) { expect(o.errs).toEqual([]); await o.c.close(); }
});

test('Arcade: poder pela tecla, energia sincronizada e recarga', async ({ browser }) => {
  const { all } = await host(browser, 'Arcade', 2); await ready(all); const t = (await st(all[0].p)).m.g.turn, A = all[t].p, B = all[1 - t].p; await run(A, `document.activeElement?.blur()`); await A.keyboard.press('q'); await expect.poll(async () => run(A, `__sk.app.hs.sel`)).toBe('aguia'); await run(A, `__sk.app.confirmPower()`); await until(A, (s) => s.m.g.arcade.energy[t] === 0, 'gastou'); await until(B, (s) => s.m.g.arcade.active === 'aguia', 'rival vê'); await run(A, `__sk.shoot({dir:1.57,force:0.05})`); const s = await until(B, (q) => q.m.g.shotNo === 1, 'fim'); expect(s.m.g.arcade.energy[t]).toBe(1); expect(s.m.g.arcade.active).toBeNull(); for (const o of all) await o.c.close();
});

test('replay e "Eu faria melhor" não mexem na sala', async ({ browser }) => {
  const { all } = await host(browser, 'Bola 8', 2); await ready(all); const A = all[0].p, before = G(await st(A)); const rec = `({table:'pool9',mode:'bola8',before:[{n:0,x:0.2,z:0.05,on:true},{n:3,x:0.85,z:0.38,on:true}],final:[{n:0,x:0,z:0,on:true},{n:3,x:0,z:0,on:false}],strike:{vx:1.8,vz:0.75,wx:0,wy:0,wz:0,miss:false},mods:{},dir:0.4,elev:0.03,seat:0,by:'A',score:20,label:'teste'})`;
  await run(A, `__sk.app.watch(${rec},'cacapa')`); await A.waitForTimeout(1500); expect((await st(A)).mode).toBe('replay'); await run(A, `__sk.app.better(${rec})`); const s = await until(A, (q) => q.m.g.mode === 'lab', 'cópia de treino'); expect(s.m.g.balls[1]).toMatchObject({ n: 3, x: 0.85, z: 0.38 }); await run(A, `__sk.shoot({dir:0.3,force:0.4})`); await until(A, (q) => q.m.g.shotNo === 1, 'tentativa'); expect(G(await st(all[1].p))).toEqual(before); await run(A, `__sk.app.unpark()`); const b = await until(A, (q) => q.m.g.mode === 'bola8', 'voltou'); expect(G(b)).toEqual(before); for (const o of all) await o.c.close();
});

test('sem servidor configurado: online explica, bot segue disponível, rota direta abre', async ({ page }) => {
  await page.goto('/sala/ABCDEF?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await expect(page.getByRole('heading', { name: 'O jogo online não respondeu' })).toBeVisible(); await page.getByRole('button', { name: 'Jogar contra o bot' }).click(); await page.getByRole('button', { name: 'Começar' }).click(); await until(page, (s) => s.mode === 'jogo', 'partida local'); expect((await page.request.get('/modelos/personagem.glb')).headers()['content-type']).toBe('model/gltf-binary');
});

test('personagem: mudar, sortear, desfazer, guardar e manter ao recarregar', async ({ page }) => {
  await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await page.getByRole('button', { name: 'Personagem' }).click(); await page.getByLabel('Nome').fill('Davi'); await page.getByLabel('Nome').blur(); await page.getByRole('button', { name: 'Montar do zero' }).click(); await page.getByRole('button', { name: 'Tom de pele 5' }).click(); const look = () => page.evaluate(() => JSON.parse(localStorage.getItem('sinucakrsk')!).look); expect((await look()).skin).toBe(4); await page.getByRole('button', { name: 'Sortear' }).click(); await page.getByRole('button', { name: 'Desfazer' }).click(); expect(await look()).toMatchObject({ skin: 4, name: 'Davi' }); await page.getByRole('button', { name: 'Guardar aqui' }).first().click(); await page.getByRole('button', { name: 'Pronto' }).click(); await page.reload(); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); expect((await look()).name).toBe('Davi');
});

test('dez reinícios não acumulam geometria nem texturas', async ({ page }) => {
  await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); const mem: Sk[] = []; for (let i = 0; i < 10; i++) { await run(page, `__sk.app.sc.cfg.room=${i % 3}; __sk.app.startLocal(true)`); await page.waitForTimeout(1200); const s = await st(page); mem.push({ i, geo: s.stats.geo, tex: s.stats.tex, heapMB: Math.round((s.heap ?? 0) / 1048576) }); await run(page, `__sk.app.leave()`); await page.waitForTimeout(150); } console.table(mem); expect(mem[9].geo).toBeLessThanOrEqual(mem[0].geo * 1.15 + 5); expect(mem[9].tex).toBeLessThanOrEqual(mem[0].tex * 1.15 + 5);
});

test('o caminho do bot nunca atravessa a mesa', async ({ page }) => {
  await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  const r = await page.evaluate(() => {
    const w = (window as Sk).__sk.app.world, S = w.spec, L = S.length / 2 + S.railWidth, W = S.width / 2 + S.railWidth, P = (x: number, z: number) => w.room.clock.clone().set(x, 0, z); let bad = 0, n = 0;
    const at = (i: number) => { const a = i * 0.7391, k = 1 + (i % 7) * 0.05; const x = Math.cos(a) * 9, z = Math.sin(a) * 9, f = Math.min((L + 0.14) / Math.abs(x), (W + 0.14) / Math.abs(z)); return P(x * f * k, z * f * k); };
    for (let i = 0; i < 300; i++) { let q = at(i); for (const k of w.route(q, at(i * 3 + 5))) { for (let j = 0; j <= 80; j++) { const a = q.clone().lerp(k, j / 80); if (Math.abs(a.x) < L && Math.abs(a.z) < W) { bad++; break; } } q = k; n++; } } return { bad, n };
  });
  expect(r.n).toBeGreaterThan(299); expect(r.bad).toBe(0);
});

test('cerveja: pegar, beber e apoiar na tabela antes de mirar; giz branco na sola', async ({ page }) => {
  await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await run(page, `__sk.app.startSolo('treino')`); await page.mouse.click(480, 300); await until(page, (s) => s.mode === 'jogo', 'treino aberto');
  const beer = () => page.evaluate(() => (window as Sk).__sk.app.self.beer), idle = () => expect.poll(() => page.evaluate(() => !(window as Sk).__sk.app.player.act), { message: 'terminou a animação' }).toBe(true);
  await run(page, `(()=>{const a=__sk.app,p=a.player,F=a.world.room.fridge;p.pos.set(F.stand.x,0,F.stand.z);p.yaw=F.yaw+Math.PI;p.pitch=-.1})()`); await expect(page.getByText('Pegar uma cerveja')).toBeVisible(); await page.keyboard.press('e'); await expect.poll(async () => (await beer())?.k).toBe(0); await idle();
  await page.keyboard.press('h'); await expect.poll(async () => (await beer()).f).toBeLessThan(0.9); await idle();
  await run(page, `(()=>{const a=__sk.app,p=a.player,S=a.world.spec;p.pos.set(-.6,0,S.width/2+S.railWidth+.35);p.yaw=Math.PI;p.pitch=-.4})()`);
  await page.mouse.click(480, 300, { button: 'right' }); await expect(page.getByText('Apoie a bebida na tabela para jogar')).toBeVisible(); expect((await st(page)).body).toBe('livre');
  await expect(page.locator('#prompt')).toContainText('Apoiar a garrafa na tabela'); await page.keyboard.press('e'); await expect.poll(() => page.evaluate(() => { const a = (window as Sk).__sk.app; return [a.self.beer, a.world.copa.items.size]; })).toEqual([null, 1]); await idle();
  await page.keyboard.press('j'); await page.keyboard.press('g'); await expect.poll(async () => (await st(page)).m.chalkC[0]).toBe(1); await idle();
  await page.mouse.click(480, 300, { button: 'right' }); await until(page, (s) => s.body === 'mirando', 'mira com a garrafa apoiada');
});

test('criação do personagem: o corpo aparece e o espelho reflete', async ({ page }) => {
  await page.goto('/?diag=1'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await page.getByRole('button', { name: 'Personagem', exact: true }).click(); await page.getByRole('button', { name: 'No espelho' }).click();
  await expect.poll(() => page.evaluate(() => { const a = (window as Sk).__sk.app; return { corpo: a.self.av.meshes.every((m: Sk) => m.visible), espelho: a.world.mirror.userData.r?.visible ?? null }; }), { message: 'corpo e espelho visíveis' }).toEqual({ corpo: true, espelho: true });
});

test('Parts Seals e Zumm: montam nas duas mesas, com lugares e geladeira alcançáveis', async ({ page }) => {
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(String(e))); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  const r = await page.evaluate(() => { const a = (window as Sk).__sk.app, out: Sk[] = []; for (const id of [3, 4]) for (const t of ['pool9', 'snooker12']) { a.world.load(id, t); const R = a.world.room, hit = (x: number, z: number) => R.boxes.some((b: Sk) => x > b.x0 - 0.2 && x < b.x1 + 0.2 && z > b.z0 - 0.2 && z < b.z1 + 0.2), F = R.fridge.stand; out.push({ nome: R.name, pano: R.table.cloth, livre: !hit(F.x, F.z) && (!R.snack || !hit(R.snack.stand.x, R.snack.stand.z)), petisco: !!R.snack, bancos: R.seats.length }); } return out; });
  expect(r.map((q) => q.nome)).toEqual(['Parts Seals', 'Parts Seals', 'Zumm', 'Zumm']); for (const q of r) { expect(q.livre).toBe(true); expect(q.petisco).toBe(true); expect(q.bancos).toBeGreaterThanOrEqual(q.nome === 'Zumm' ? 5 : 2); } expect(errs).toEqual([]);
});

test('Parts Seals: acender, assar, virar e comer; petisco', async ({ page }) => {
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(String(e))); await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app; k.freeze(true); a.world.load(3, a.world.tableId); a.startSolo('treino'); k.step(0.3, false); const R = a.world.room, p = a.player, seen: Sk[] = [];
    const use = (t: Sk, s: Sk) => { p.pos.set(s.x, 0, s.z); p.vel.set(0, 0, 0); p.yaw = Math.atan2(t.x - s.x, t.z - s.z); p.pitch = Math.atan2(t.y - 1.6, Math.hypot(t.x - s.x, t.z - s.z)); k.step(0.5, false); const n = a.near(); seen.push(n?.t ?? null); n?.f(); };
    a.self.alc = 4; use(R.grill.pos, R.grill.stand); k.step(3, false); use(R.grill.pos, R.grill.stand); k.step(20, false); use(R.grill.pos, R.grill.stand); k.step(24, false); const antes = a.self.alc; use(R.grill.pos, R.grill.stand); k.step(6, false); const espeto = antes - a.self.alc;
    const meio = a.self.alc; use(R.snack.pos, R.snack.stand); k.step(4, false); const petisco = meio - a.self.alc; return { seen, espeto, petisco, carne: R.grill.meat.filter(Boolean).length, livre: !p.act, lisas: a.world.room.smooth };
  });
  expect(r.seen).toEqual(['Acender a churrasqueira', 'Pôr espetinhos na brasa', 'Virar os espetinhos', 'Pegar um espetinho', 'Comer um petisco']); expect(r.espeto).toBeGreaterThan(0.9); expect(r.petisco).toBeGreaterThan(0.45); expect(r).toMatchObject({ carne: 3, livre: true, lisas: true }); expect(errs).toEqual([]);
});

test('cerveja demais balança a mira, e o ajuste desliga', async ({ page }) => {
  await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app; k.freeze(true); a.startSolo('treino'); k.step(0.3, false); a.player.toggleAim(); k.step(2, false);
    const swing = (alc: number) => { let lo = 9, hi = -9; a.self.alc = alc; k.step(0.1, false); for (let i = 0; i < 80; i++) { a.self.alc = alc; k.step(0.1, false); lo = Math.min(lo, a.player.aim.dir); hi = Math.max(hi, a.player.aim.dir); } return hi - lo; };
    return { body: a.player.state, uma: swing(1), cinco: swing(5) };
  });
  expect(r.body).toBe('mirando'); expect(r.uma).toBeLessThan(1e-6); expect(r.cinco).toBeGreaterThan(0.006); expect(r.cinco).toBeLessThan(0.05);
  await run(page, `__sk.app.sc.settings()`); await page.getByLabel('Cerveja demais faz a mira balançar').uncheck(); expect(await page.evaluate(() => { const k = (window as Sk).__sk; k.app.self.alc = 5; k.step(0.2, false); return k.app.player.drunk; })).toBe(0);
  await page.getByRole('tab', { name: 'Imagem' }).click(); await page.locator('select').filter({ hasText: 'Todas lisas' }).selectOption({ label: 'Todas lisas, à brasileira' }); expect(await page.evaluate(() => JSON.parse(localStorage.getItem('sinucakrsk')!).set)).toMatchObject({ balls: 'lisas', tipsy: false }); expect((await st(page)).m.g.balls.length).toBe(16);
});

test('bot com cerveja: busca na geladeira sem atravessar nada e brinda, nos cinco salões', async ({ page }) => {
  await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, out: Sk[] = []; k.freeze(true);
    for (let id = 0; id < 5; id++) {
      a.sc.cfg.room = id; for (let i = 0; i < 40; i++) { a.startLocal(true); if (a.session.myTurn) break; } a.sc.close(); k.step(0.2, false); const b = a.world.actors.get(1), bx = a.world.room.boxes; a.player.pos.set(-0.3, 0, 2.4); b.beer = { k: 0, f: 0 }; let dentro = 0, pegou = false;
      for (let t = 0; t < 400 && !pegou; t++) { k.step(0.05, false); const q = b.inp.pos; if (bx.some((c: Sk) => q.x > c.x0 + 0.03 && q.x < c.x1 - 0.03 && q.z > c.z0 + 0.03 && q.z < c.z1 - 0.03)) dentro++; pegou = b.beer?.f === 1; }
      k.step(6, false); b.beer = { k: 0, f: 0.8 }; a.bot.next = 99; a.self.beer = { k: 0, f: 1 }; const q = b.inp.pos, y = b.inp.yaw + 1.2; a.player.pos.set(q.x + Math.sin(y), 0, q.z + Math.cos(y)); a.player.yaw = y + Math.PI; a.player.pitch = -0.05; k.step(0.2, false); const n = a.near(); n?.f(); k.step(0.8, false); const d = a.self.av.bottlePos.distanceTo(b.av.bottlePos); out.push({ id, dentro, pegou, brinde: !!n?.t.startsWith('Brindar'), perto: d < 0.2, bot: b.inp.gesture });
    } return out;
  });
  expect(r).toEqual([0, 1, 2, 3, 4].map((id) => ({ id, dentro: 0, pegou: true, brinde: true, perto: true, bot: 'brindar' })));
});

/** Abre o treino com o relógio parado: cada teste anda o tempo que quiser. */
const solo = async (page: Page, room = 3) => { const errs: string[] = []; page.on('pageerror', (e) => errs.push(String(e))); await noLock(page); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await page.evaluate((r) => { const k = (window as Sk).__sk, a = k.app; k.freeze(true); a.world.load(r, a.world.tableId); a.startSolo('treino'); a.sc.close(); k.step(0.3, false); }, room); return errs; };

test('garrafas sem limite na tabela; o taco derruba, molha o pano e o pano seca', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, C = a.world.copa, p = a.player; for (let i = 0; i < 60; i++) { const s = C.spot(-1.3, 0.2); C.put(i % 5, 1, s.x, s.z); } const l = [...C.items.values()] as Sk[], postas = l.length, perto = l.some((q, i) => l.some((o, j) => j > i && Math.hypot(q.x - o.x, q.z - o.z) < 0.07));
    p.pos.set(-2, 0, 0.3); p.toggleAim(); p.aim.dir = 0; k.step(1.2, false); const parado = C.items.size, sorte = Math.random; Math.random = () => 0.3; for (let i = 0; i < 24; i++) { p.aim.dir += 0.02; k.step(0.05, false); } Math.random = sorte; k.step(4, false); const caiu = parado - C.items.size, wet = a.session.m.wet.length, sujou = C.mess.length;
    const w = a.session.m.wet[0]; if (w) a.session.wipe(w.x, w.z); return { postas, perto, parado, caiu, wet, sujou, seco: a.session.m.wet.length };
  });
  expect(r).toMatchObject({ postas: 60, perto: false, parado: 60 }); expect(r.caiu).toBeGreaterThan(0); expect(r.wet).toBeGreaterThan(0); expect(r.sujou).toBeGreaterThan(0); expect(r.seco).toBe(r.wet - 1); expect(errs).toEqual([]);
});

test('branca saltada derruba a garrafa da tabela, e o replay mostra a garrafa de novo', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, C = a.world.copa, p = a.player, out: Sk = { acertou: false };
    for (const force of [0.7, 0.75, 0.8, 0.85, 0.9]) { C.clear(); p.leave(); a.session.setBalls([{ n: 0, x: 0, z: 0, on: true }, { n: 3, x: -0.9, z: 0.4, on: true }]); k.step(1, false); C.put(0, 1, 1.3725, 0); p.pos.set(-1.7, 0, 0); k.shoot({ dir: 0, force, elev: 0.62 }); k.step(8, false); if (C.items.size) continue; Object.assign(out, { acertou: true, ev: a.evLog.filter((e: Sk) => e.k === 'glass').length, cacos: C.mess.length, rec: a.session.match.last }); break; }
    if (!out.rec) return out; const g = out.rec.mods.glass?.length; a.watch(out.rec, 'atirador'); const antes = C.items.size; a.stopWatch(); const { rec, ...o } = out; void rec; return { ...o, g, antes, depois: C.items.size };
  });
  expect(r).toMatchObject({ acertou: true, ev: 1, g: 1, antes: 1, depois: 0 }); expect(r.cacos).toBeGreaterThan(0); expect(errs).toEqual([]);
});

test('carrinho: café corta a tontura; copo solto quebra e dá para limpar', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, p = a.player, B = a.world.moveis.bar, C = a.world.copa, out: Sk = {}; const ir = () => { p.pos.copy(B.stand); p.yaw = B.yaw + Math.PI; p.pitch = -0.6; k.step(0.4, false); }; const usar = (t: string) => { const o = a.options().find((q: Sk) => q.t === t); o?.f(); k.step(1.6, false); return !!o; };
    ir(); a.self.alc = 4; out.cafe = usar('Tomar um café'); for (let i = 0; i < 2; i++) { a.beer.drink(); k.step(3.4, false); } out.alc = a.self.alc; ir(); out.volta = usar('Deixar a xícara no carrinho'); ir(); out.copo = usar('Encher um copo de cerveja'); out.mao = a.self.beer?.k; p.pos.set(-2.4, 0, 2.2); k.step(0.3, false); a.key('soltar'); out.vazia = a.self.beer; k.step(2, false); out.cacos = C.mess.length;
    const m = C.mess[0].p; p.pos.set(m.x + 0.5, 0, m.z); p.yaw = -Math.PI / 2; p.pitch = -1.2; k.step(0.4, false); out.limpa = usar('Limpar a sujeira'); k.step(1, false); out.resta = C.mess.length; return out;
  });
  expect(r).toEqual({ cafe: true, alc: 0, volta: true, copo: true, mao: 1, vazia: null, cacos: 2, limpa: true, resta: 0 }); expect(errs).toEqual([]);
});

test('taco em pé pela tecla; branca fora da mesa rola no chão e volta pela mão', async ({ page }) => {
  const errs = await solo(page); await page.evaluate(() => { const k = (window as Sk).__sk; k.app.player.toggleAim(); k.step(1, false); });
  const elev = () => page.evaluate(() => { const k = (window as Sk).__sk; k.step(0.1, false); return k.app.player.aim.elev; }); await page.keyboard.press('c'); expect(await elev()).toBeCloseTo(0.62, 2); await page.keyboard.press('c'); expect(await elev()).toBeCloseTo(1.22, 2); await page.keyboard.press('c'); expect(await elev()).toBeLessThan(0.1);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, p = a.player, C = a.world.copa, bs = [{ n: 0, x: -0.9, z: 0, on: true }, { n: 3, x: 0.9, z: 0.4, on: true }]; p.leave(); a.session.setBalls(bs); k.step(0.2, false); k.shoot({ dir: 0, force: 1, elev: 0.6 }); k.step(12, false); p.leave(); const b = C.balls.get(0), chao = b?.p.y, barrou = a.canAim();
    p.pos.set(b.p.x - 0.55, 0, b.p.z); p.yaw = Math.PI / 2; p.pitch = -1.2; k.step(0.4, false); const n = a.near(); n?.f(); k.step(2, false); return { chao, barrou, t: n?.t, resta: C.balls.size, livre: a.canAim() };
  });
  expect(r.chao).toBeLessThan(0.05); expect(r.barrou).toContain('A branca está no chão'); expect(r).toMatchObject({ t: 'Pegar a branca do chão', resta: 0, livre: null }); expect(errs).toEqual([]);
});

test('quadro e máquina de pelúcias existem e funcionam nos cinco salões', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, p = a.player, out: Sk[] = [];
    for (let id = 0; id < 5; id++) {
      a.world.load(id, a.world.tableId); a.startSolo('treino'); a.sc.close(); k.step(0.2, false); const M = a.world.moveis, livre = (s: Sk) => !a.world.room.boxes.some((b: Sk) => s.x > b.x0 && s.x < b.x1 && s.z > b.z0 && s.z < b.z1), ir = (m: Sk) => { p.pos.set(m.stand.x, 0, m.stand.z); p.yaw = m.yaw + Math.PI; p.pitch = -0.3; k.step(0.4, false); return Math.hypot(p.pos.x - m.stand.x, p.pos.z - m.stand.z) < 0.25; };
      const q = ir(M.quadro), tq = a.near()?.t, g = ir(M.garra), tg = a.near()?.t, c = ir(M.bar), tc = a.options().length; ir(M.garra); a.near().f(); a.garra.luck = () => 0; const u = M.garra.pets[1], n = M.garra.pets.length; M.garra.x = u.x; M.garra.z = u.z; a.garra.press(); k.step(9, false); const ganhou = n - M.garra.pets.length; a.walk(); k.step(0.2, false);
      out.push({ id, chega: q && g && c && [M.quadro, M.garra, M.bar].every((m) => livre(m.stand)), tq, tg, tc, ganhou, solto: !p.freeCam });
    } return out;
  });
  expect(r).toEqual([0, 1, 2, 3, 4].map((id) => ({ id, chega: true, tq: 'Escrever no quadro', tg: 'Jogar na máquina de pelúcias', tc: 3, ganhou: 1, solto: true })));
  await page.evaluate(() => { const k = (window as Sk).__sk, a = k.app; a.world.load(3, a.world.tableId); a.startSolo('treino'); a.sc.close(); k.step(0.2, false); a.lousa.open(); k.step(1.5, false); });
  const v = page.viewportSize()!; await page.mouse.move(v.width * 0.4, v.height * 0.4); await page.mouse.down(); await page.mouse.move(v.width * 0.6, v.height * 0.5, { steps: 6 }); await page.mouse.up(); expect(await page.evaluate(() => (window as Sk).__sk.app.world.moveis.quadro.strokes.length)).toBe(1);
  expect(await page.evaluate(() => { const a = (window as Sk).__sk.app; a.world.load(0, a.world.tableId); a.lousa.sync(); const o = a.world.moveis.quadro.strokes.length; a.world.load(3, a.world.tableId); a.lousa.sync(); return [o, a.world.moveis.quadro.strokes.length]; })).toEqual([0, 1]); expect(errs).toEqual([]);
});

test('cadeira solta: puxar, sentar no lugar novo e largar, nos cinco salões', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, w = a.world, P = a.player, out: Sk[] = [];
    for (let id = 0; id < 5; id++) {
      w.load(id, w.tableId); a.startSolo('treino'); a.sc.close(); k.step(0.2, false); const c = w.cad.list[0], op = (t: string) => a.options().find((o: Sk) => o.t === t), e = w.cad.exit(c.x, c.z, c.yaw), x = c.x, z = c.z; P.pos.copy(e); P.yaw = Math.atan2(x - e.x, z - e.z); P.pitch = -0.6; k.step(0.3, false); op('Puxar a cadeira')?.f();
      for (const y of [2.5, 1, 2]) { P.yaw += y; P.keys.add('frente'); k.step(1, false); P.keys.delete('frente'); } const S = w.spec, livre = !(Math.abs(c.x) < S.length / 2 + S.railWidth && Math.abs(c.z) < S.width / 2 + S.railWidth) && !w.room.boxes.some((b: Sk) => b !== c.box && c.x > b.x0 && c.x < b.x1 && c.z > b.z0 && c.z < b.z1), andou = Math.hypot(c.x - x, c.z - z) > 0.1;
      op('Sentar aqui')?.f(); k.step(0.4, false); const sentou = P.state === 'sentado' && Math.hypot(P.pos.x - c.x, P.pos.z - c.z) < 0.3; P.stand(); k.step(0.2, false); out.push({ id, livre, andou, sentou, solta: w.cad.mine === -1, pe: P.state });
    } return out;
  });
  expect(r).toEqual([0, 1, 2, 3, 4].map((id) => ({ id, livre: true, andou: true, sentou: true, solta: true, pe: 'livre' }))); expect(errs).toEqual([]);
});

test('poça: correndo escorrega e solta a garrafa; devagar passa', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, w = a.world, P = a.player; w.load(3, w.tableId); a.startSolo('treino'); a.sc.close(); const vai = (fino: boolean) => { w.copa.clear(); P.stopAct(); P.pos.set(-2.6, 0, 1.9); P.yaw = Math.PI / 2; a.self.beer = { k: 0, f: 1 }; w.copa.stain(-1.6, w.room.floor(-1.6, 1.9), 1.9, 0, 1); k.step(0.6, false); P.keys.add('frente'); if (fino) P.keys.add('fino'); let caiu = false; for (let i = 0; i < 90; i++) { k.step(0.03, false); caiu ||= P.act?.g === 'escorregar'; } P.keys.clear(); k.step(3, false); return { caiu, mao: !!a.self.beer, livre: !P.act }; };
    return [vai(false), vai(true)];
  });
  expect(r).toEqual([{ caiu: true, mao: false, livre: true }, { caiu: false, mao: true, livre: true }]); expect(errs).toEqual([]);
});

test('tralha: cai na mesa sem mexer nas bolas, sai quando alguém mira, acerta o bot e derruba garrafa', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, w = a.world, P = a.player, T = w.tralha; w.load(3, w.tableId); a.startSolo('treino'); a.sc.close(); k.step(0.2, false); const olha = (x: number, y: number, z: number) => { for (let i = 0; i < 2; i++) { const e = w.eng.cam.position; P.yaw = Math.atan2(x - e.x, z - e.z); P.pitch = Math.atan2(y - e.y, Math.hypot(x - e.x, z - e.z)); k.step(0.03, false); } };
    const bolas = JSON.stringify(a.session.m.g.balls), tipos = new Set<number>(); P.pos.set(-0.2, 0, 1.75); let n = 0; for (const [x, z] of [[-0.9, 0.1], [-0.35, 0.25], [0.25, 0.3], [0.45, -0.3]]) { olha(x, w.H, z); a.luck = () => 0.2 + 0.23 * n++; a.throwJunk(); tipos.add(a.junk); k.step(1.3, false); } k.step(2.5, false);
    const naMesa = T.toys.filter((q: Sk) => q.on && q.still).length, iguais = JSON.stringify(a.session.m.g.balls) === bolas; P.pos.set(-2.2, 0, 0); P.toggleAim(); k.step(2.2, false); const limpa = P.state === 'mirando' && T.toys.every((q: Sk) => !q.on); P.leave();
    a.sc.cfg.level = 'medio'; a.startLocal(true); a.sc.close(); k.step(0.2, false); w.copa.clear(); T.clear(); w.copa.put(0, 1, 0, 0.72); P.pos.set(0, 0, 2.1); k.step(0.1, false); olha(0, 0.95, 0.72); a.luck = () => 0.99; a.throwJunk(); k.step(1.6, false); const garrafas = w.copa.items.size, B = w.actors.get(1), hits: number[] = [], h = T.onHit; T.onHit = (s: number, by: number, q: number) => { hits.push(s); h(s, by, q); };
    for (let j = 0; j < 4 && !hits.length; j++) { const q = B.inp.pos; P.pos.set(q.x * 0.55, 0, q.z + (q.z > 0 ? 1.1 : -1.1)); a.throwJunk(); for (let i = 0; i < 50; i++) { if (P.act?.g === 'atirar') { const e = w.eng.cam.position; P.yaw = Math.atan2(q.x - e.x, q.z - e.z); P.pitch = -0.2; } k.step(0.03, false); } }
    return { tipos: tipos.size, naMesa, iguais, limpa, garrafas, acertou: hits[0], nome: B.name };
  });
  expect(r).toMatchObject({ iguais: true, limpa: true, garrafas: 0, acertou: 1, nome: 'Davi' }); expect(r.tipos).toBeGreaterThan(1); expect(r.naMesa).toBeGreaterThan(1); expect(errs).toEqual([]);
});

test('tralha vai aonde a mira aponta, sem subir: pano, tabela, chão e parede', async ({ page }) => {
  const errs = await solo(page);
  const r = await page.evaluate(() => {
    const k = (window as Sk).__sk, a = k.app, w = a.world, P = a.player, T = w.tralha, out: Sk[] = []; w.load(3, w.tableId); a.startSolo('treino'); a.sc.close(); k.step(0.2, false); const S = w.spec, B = w.room.bounds;
    for (const [nome, x, y, z] of [['pano perto', -0.4, w.H, 0.35], ['pano longe', 0.5, w.H, -0.4], ['tabela', 0.3, w.H + S.railTop, -S.width / 2 - S.railWidth / 2], ['chao', -2.4, w.room.floor(-2.4, 1.2), 1.2], ['parede', 1.2, 1.9, B.z0 - 0.2]] as [string, number, number, number][]) for (const s of [0.1, 0.45, 0.62]) {
      T.clear(); P.pos.set(-0.2, 0, 1.8); a.luck = () => s; P.stopAct(); a.junkAt = 0; a.throwJunk(); let q: Sk, perto = 9, sobe = 0; for (let i = 0; i < 160; i++) { if (!T.toys.length) { const e = w.eng.cam.position; P.yaw = Math.atan2(x - e.x, z - e.z); P.pitch = Math.atan2(y - e.y, Math.hypot(x - e.x, z - e.z)); } k.step(0.0084, false); q = T.toys[0]; if (!q) continue; if (perto > 0.12) sobe = Math.max(sobe, q.p.y); perto = Math.min(perto, Math.hypot(q.p.x - x, q.p.y - y, q.p.z - z)); }
      k.step(1.5, false); out.push({ nome, perto: +perto.toFixed(3), sobe: +(sobe - Math.max(y, 1.45)).toFixed(2), fim: +Math.hypot(q.p.x - x, q.p.z - z).toFixed(2) });
    } return out;
  });
  console.table(r); for (const q of r) { expect(q.perto, q.nome).toBeLessThan(0.16); expect(q.sobe, q.nome).toBeLessThan(0.15); if (/pano/.test(q.nome)) expect(q.fim, q.nome).toBeLessThan(0.45); } expect(errs).toEqual([]);
});

test('online: brinde, dança e churrasqueira chegam ao outro, e a quem entra depois', async ({ browser }) => {
  const { all, path } = await host(browser, 'Bola 8', 2); await ready(all); const [A, B] = all.map((o) => o.p);
  for (const p of [A, B]) await run(p, `__sk.app.world.load(3,__sk.app.world.tableId)`);
  await run(A, `(()=>{const a=__sk.app;a.world.room.grill.apply(0);a.world.room.grill.apply(1);a.party.ver=a.party.mine=1})()`); const lit = (p: Page) => p.evaluate(() => { const g = (window as Sk).__sk.app.world.room.grill; return !!g && g.lit && g.meat.every(Boolean); }); await expect.poll(() => lit(B), { message: 'B vê a brasa' }).toBe(true);
  const C = await open(browser, 'C', path); await until(C.p, (s) => s.me >= 4, 'C é espectador'); await run(C.p, `__sk.app.world.load(3,__sk.app.world.tableId)`); await expect.poll(() => lit(C.p), { message: 'C, que chegou depois, também' }).toBe(true);
  await run(A, `__sk.app.gesture('samba')`); await expect.poll(() => run(B, `__sk.app.world.actors.get(0).inp.gesture`)).toBe('samba'); await run(A, `__sk.app.player.gesture=undefined`);
  const beer = `{k:0,f:1}`; await run(A, `(()=>{const a=__sk.app;a.self.beer=${beer};a.player.pos.set(-.55,0,2.6);a.player.yaw=Math.PI/2;a.player.pitch=-.05})()`); await run(B, `(()=>{const a=__sk.app;a.self.beer=${beer};a.player.pos.set(.55,0,2.6);a.player.yaw=-Math.PI/2;a.player.pitch=-.05})()`);
  await expect.poll(() => run(A, `__sk.app.near()?.t??''`), { message: 'oferece o brinde' }).toMatch(/^Brindar com/); await run(A, `__sk.app.near().f()`); await expect.poll(() => run(B, `__sk.app.self.alc`), { message: 'B acompanhou e bebeu', timeout: 30000 }).toBeGreaterThan(0.1);
  for (const o of [...all, C]) { expect(o.errs).toEqual([]); await o.c.close(); }
});
