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
  await B.waitForTimeout(900); const where = (await st(B)).pos; await run(A, `__sk.shoot({dir:0.015,force:0.85})`); await until(B, (s) => s.sim, 'B vê a tacada'); const C = await open(browser, 'C', path); const c0 = await until(C.p, (s) => s.me >= 4, 'C é espectador'); expect(c0.room.members.length).toBe(3);
  const f = []; for (const p of [A, B, C.p]) f.push(G(await until(p, (s) => s.m.g.shotNo === 1 && !s.sim, 'fim da simulação', 90000))); expect(f[1]).toEqual(f[0]); expect(f[2]).toEqual(f[0]);
  const after = (await st(B)).pos; expect(Math.hypot(after[0] - where[0], after[2] - where[2])).toBeLessThan(0.05);
  for (const p of [A, B, C.p]) { const s = await st(p); for (const [n, x, z] of s.shown) { const b = s.m.g.balls.find((q: Sk) => q.n === n); if (b?.on) expect(Math.hypot(b.x - x, b.z - z)).toBeLessThan(1e-3); } }
  // reconexão: B cai e volta ao mesmo lugar com o mesmo estado
  await run(B, `__sk.net.drop()`); await expect.poll(async () => (await st(B)).net.state, { timeout: 30000 }).toBe('online'); await until(B, (s) => s.m.g.shotNo === 1, 'estado restaurado'); expect((await st(B)).me).toBe(1 - t); console.log('ping', (await st(B)).net, 'desempenho de C', (await st(C.p)).stats);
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
  await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await page.getByRole('button', { name: 'Personagem' }).click(); await page.getByLabel('Nome').fill('Davi'); await page.getByLabel('Nome').blur(); await page.getByRole('button', { name: 'Tom de pele 5' }).click(); const look = () => page.evaluate(() => JSON.parse(localStorage.getItem('sinucakrsk')!).look); expect((await look()).skin).toBe(4); await page.getByRole('button', { name: 'Sortear' }).click(); await page.getByRole('button', { name: 'Desfazer' }).click(); expect(await look()).toMatchObject({ skin: 4, name: 'Davi' }); await page.getByRole('button', { name: 'Guardar aqui' }).first().click(); await page.getByRole('button', { name: 'Pronto' }).click(); await page.reload(); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); expect((await look()).name).toBe('Davi');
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
  await run(page, `(()=>{const a=__sk.app,p=a.player,F=a.world.room.fridge;p.pos.set(F.stand.x,0,F.stand.z);p.yaw=F.yaw+Math.PI;p.pitch=-.1})()`); await expect(page.getByText('Pegar uma cerveja')).toBeVisible(); await page.keyboard.press('e'); await expect.poll(async () => (await beer())?.w).toBe('mao'); await idle();
  await page.keyboard.press('h'); await expect.poll(async () => (await beer()).f).toBeLessThan(0.9); await idle();
  await run(page, `(()=>{const a=__sk.app,p=a.player,S=a.world.spec;p.pos.set(-.6,0,S.width/2+S.railWidth+.35);p.yaw=Math.PI;p.pitch=-.4})()`);
  await page.mouse.click(480, 300, { button: 'right' }); await expect(page.getByText('Apoie a garrafa na tabela para jogar')).toBeVisible(); expect((await st(page)).body).toBe('livre');
  await expect(page.locator('#prompt')).toContainText('Apoiar a garrafa na tabela'); await page.keyboard.press('e'); await expect.poll(async () => (await beer()).w).toBe('mesa'); await idle();
  await page.keyboard.press('j'); await page.keyboard.press('g'); await expect.poll(async () => (await st(page)).m.chalkC[0]).toBe(1); await idle();
  await page.mouse.click(480, 300, { button: 'right' }); await until(page, (s) => s.body === 'mirando', 'mira com a garrafa apoiada');
});

test('criação do personagem: o corpo aparece e o espelho reflete', async ({ page }) => {
  await page.goto('/?diag=1'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load')); await page.getByRole('button', { name: 'Personagem', exact: true }).click(); await page.getByRole('button', { name: 'No espelho' }).click();
  await expect.poll(() => page.evaluate(() => { const a = (window as Sk).__sk.app; return { corpo: a.self.av.meshes.every((m: Sk) => m.visible), espelho: a.world.mirror.userData.r?.visible ?? null }; }), { message: 'corpo e espelho visíveis' }).toEqual({ corpo: true, espelho: true });
});

test('Parts Seals e Zumm: montam nas duas mesas, com lugares e geladeira alcançáveis', async ({ page }) => {
  const errs: string[] = []; page.on('pageerror', (e) => errs.push(String(e))); await page.goto('/?diag=1&gfx=diag'); await page.waitForFunction(() => (window as Sk).__sk && !document.getElementById('load'));
  const r = await page.evaluate(() => { const a = (window as Sk).__sk.app, out: Sk[] = []; for (const id of [3, 4]) for (const t of ['pool9', 'snooker12']) { a.world.load(id, t); const R = a.world.room, hit = (x: number, z: number) => R.boxes.some((b: Sk) => x > b.x0 - 0.2 && x < b.x1 + 0.2 && z > b.z0 - 0.2 && z < b.z1 + 0.2), F = R.fridge.stand; out.push({ nome: R.name, pano: R.table.cloth, livre: !hit(F.x, F.z), bancos: R.seats.length }); } return out; });
  expect(r.map((q) => q.nome)).toEqual(['Parts Seals', 'Parts Seals', 'Zumm', 'Zumm']); for (const q of r) { expect(q.livre).toBe(true); expect(q.bancos).toBeGreaterThan(4); } expect(errs).toEqual([]);
});
