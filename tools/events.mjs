// Plays a short run as if on the public site and prints the statistics events it reports.
// The address is answered by the local dev server and a fake stats.js, so nothing leaves this computer.  node tools/events.mjs
import { chromium } from 'playwright-core';
const HOST = 'https://winter38.github.io', WANT = ['game_loaded', 'run_start', 'menu_open', 'refused', 'first_tower', 'tower_build', 'tower_panel', 'first_upgrade', 'tower_upgrade', 'tower_spec', 'tower_sell', 'wave_1', 'ability_use', 'wave_end', 'order_reroll', 'order_pick', 'order_skip', 'sector_pick', 'blueprint_buy', 'run_end'];
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const c = await b.newContext({ viewport: { width: 1280, height: 720 }, ignoreHTTPSErrors: true, serviceWorkers: 'block' }), p = await c.newPage(), bad = []; p.on('pageerror', (e) => bad.push(e.message));
await c.route('**/*', async (r) => {
  const u = r.request().url(); if (!u.startsWith(HOST)) { if (/^https?:/.test(u)) bad.push(`outside request: ${u}`); return r.abort(); }
  if (u === `${HOST}/stats.js`) return r.fulfill({ contentType: 'text/javascript', body: 'window.E = [...(window.siteStats ?? [])]; window.siteStats = { ready: true, answer: "yes", push: (c) => E.push(c) };' });
  try { return await r.fulfill({ response: await r.fetch({ url: u.replace(HOST, 'http://localhost:5273') }) }); } catch { return r.abort(); }
});
await p.goto(`${HOST}/?qa=1`); await p.waitForFunction(() => window.app && !document.getElementById('load'), null, { timeout: 60000 });
const hit = async (s) => { await p.locator(s).first().click({ timeout: 8000 }); await p.waitForTimeout(150); }, run = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
const toOrder = async () => { await run(() => { const g = app.game; let n = 0; while (g.st.phase === 'wave' && n++ < 60000) { g.step(); g.st.hp = Math.max(g.st.hp, 3); } }); await p.waitForSelector('[data-a=skip]', { timeout: 8000 }); await wait(500); };
await hit('[data-a=how]'); await hit('[data-a=close]'); await hit('[data-a=new]'); await hit('[data-a=go]'); await wait(1200);
await run(() => { app.startWave(); app.pickTower('gun'); const g = app.game, c = [...g.map.cells.values()].find((c) => g.canPlace('gun', c.x, c.z)); app.ghost = { x: 3, z: 3 }; app.placeHere(); app.pickTower('gun'); app.ghost = { x: c.x, z: c.z }; app.placeHere(); });
await wait(200); await run(() => { const g = app.game; app.select(g.st.towers[0].id); g.st.credits = 0; app.upgrade(); app.upgrade(); g.st.credits = 5000; }); for (const f of [() => app.upgrade(), () => app.upgrade(), () => app.specialise('a')]) { await run(f); await wait(120); }
await run(() => { const g = app.game, id = g.st.towers[0].id, c = [...g.map.cells.values()].find((c) => g.canPlace('mortar', c.x, c.z)); app.cancel(); app.pickTower('mortar'); app.ghost = { x: c.x, z: c.z }; app.placeHere(); app.select(id); app.sell(); }); await wait(200);
await run(() => { app.cancel(); app.startWave(); app.game.st.charges = 1; app.game.ability(3, 3); }); await wait(200); await toOrder(); await hit('[data-a=re]'); await wait(700); await hit('.card'); await wait(900);
if (await p.locator('[data-a=skip]').count()) await hit('[data-a=skip]');
for (let i = 0; i < 3 && (await run(() => app.game.st.phase)) !== 'build'; i++) { await wait(900); if (await run(() => app.screens.open === 'sector')) { await run(() => app.screens.takeSector()); await wait(900); } if (await p.locator('[data-a=skip]').count()) await hit('[data-a=skip]'); }
await run(() => app.startWave()); await toOrder(); await hit('[data-a=skip]'); await wait(900); await run(() => { app.finish(false); }); await wait(300); await run(() => { app.meta.intel = 500; app.toTitle(); }); await wait(300); await hit('[data-a=arsenal]'); await hit('[data-a=buy]');
const ev = (await run(() => E)).filter((x) => x[0] === 'event'); for (const [, n, v] of ev) console.log(n.padEnd(14), JSON.stringify(v));
const names = new Set(ev.map((x) => x[1])); for (const n of ['first_tower', 'first_upgrade', 'tower_panel']) if (ev.filter((x) => x[1] === n).length !== 1) bad.push(`${n}: not exactly once`); if (ev.filter((x) => x[1] === 'tower_upgrade').map((x) => x[2].level).join() !== '2,3') bad.push('wrong upgrade levels'); for (const n of WANT) if (!names.has(n)) bad.push(`missing event: ${n}`);
for (const [, n, v] of ev) { if (Object.keys(v).length > 24) bad.push(`${n}: too many parameters`); for (const [k, x] of Object.entries(v)) if (x === undefined || x === null || String(x).length > 100) bad.push(`${n}.${k}: ${x}`); }
await b.close(); console.log(bad.length ? bad.join('\n') : 'no problems'); process.exit(bad.length ? 1 : 0);
