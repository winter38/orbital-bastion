/**
 * Plays through every screen with real input and takes screenshots. Needs the dev server.
 * node tools/walk.mjs [desktop|laptop|portrait|landscape ...] [en|ru]   → shots/walk/<size>-<screen>.png, Russian in shots/walk/ru/
 */
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const SIZES = {
  desktop: { viewport: { width: 1600, height: 900 } }, laptop: { viewport: { width: 1280, height: 720 } },
  portrait: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  landscape: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const args = process.argv.slice(2), lang = args.includes('ru') ? 'ru' : 'en', picked = args.filter((a) => a in SIZES), names = picked.length ? picked : Object.keys(SIZES), OUT = lang === 'ru' ? 'shots/walk/ru' : 'shots/walk'; mkdirSync(OUT, { recursive: true });
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
let bad = 0;

async function walk(name) {
  const ctx = await b.newContext({ ...SIZES[name], locale: 'en-GB' }), p = await ctx.newPage(), touch = !!SIZES[name].hasTouch, log = (s) => console.log(`${name}: ${s}`);
  p.setDefaultTimeout(12000); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) { bad++; log(`${m.type()} ${m.text().slice(0, 300)}`); } }); p.on('pageerror', (e) => { bad++; log(`PAGEERROR ${e.stack?.slice(0, 500)}`); });
  const shot = async (n, wait = 450) => { await p.waitForTimeout(wait); await p.screenshot({ path: `${OUT}/${name}-${n}.png` }); await spill(n); };
  /** Finds text cut by its box and controls that leave the screen or sit under others. */
  const spill = async (n) => {
    const r = await p.evaluate(() => {
      const out = [], vis = (e) => { const s = getComputedStyle(e), q = e.getBoundingClientRect(); return e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && s.pointerEvents !== 'none' && q.width > 0; };
      for (const e of document.querySelectorAll('#ui button, #ui .panel, #ui input')) {
        if (!vis(e) || e.closest('.off,.dimmed .side,.dimmed #bar,.dimmed #go')) continue; const q = e.getBoundingClientRect(), id = e.id || e.className || e.tagName, scroll = e.closest('.sheet, #bar, .veil, #sel');
        if (!scroll && (q.left < -1 || q.right > innerWidth + 1 || q.top < -1 || q.bottom > innerHeight + 1)) out.push(`off screen: ${id} ${[q.left, q.top, q.right, q.bottom].map(Math.round)}`);
        if (e.scrollWidth > e.clientWidth + 2 && e.id !== 'bar' && !e.matches('.tw') && e.clientWidth) out.push(`too wide inside: ${id} ${e.scrollWidth}>${e.clientWidth}`);
        if (e.tagName === 'BUTTON' && !scroll && !document.querySelector('.veil:not(.peek)')) { const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); if (h && !e.contains(h) && !h.contains(e) && !h.closest('#sel')) out.push(`covered: ${id} by ${h.id || h.className || h.tagName}`); if (q.height < 34) out.push(`small target: ${id} ${Math.round(q.height)}px`); }
      }
      return [...new Set(out)];
    });
    for (const x of r) { bad++; log(`[${n}] ${x}`); }
  };
  const hit = async (sel) => { const l = p.locator(sel).first(); if (touch) await l.tap(); else await l.click(); };
  const tapAt = async (x, y) => (touch ? p.touchscreen.tap(x, y) : p.mouse.click(x, y));
  const cell = (x, z, y = 0.2) => p.evaluate(([x, z, y]) => window.app.view.project(x, y, z), [x, z, y]);
  const spot = (type) => p.evaluate((type) => { const g = app.game, c = [...g.map.cells.values()].filter((c) => g.canPlace(type, c.x, c.z)); const road = (c) => [...g.map.cells.values()].filter((r) => r.kind === 'road' && Math.hypot(r.x - c.x, r.z - c.z) < 2.2).length; return c.sort((a, b) => road(b) - road(a))[0]; }, type);
  const place = async (type) => { const c = await spot(type); await hit(`.tw[data-id=${type}]`); if (touch) { await p.evaluate(([x, z]) => app.flyTo(x, z), [c.x, c.z]); await p.waitForTimeout(500); } const q = await cell(c.x, c.z); if (!touch) await p.mouse.move(q.x, q.y); await tapAt(q.x, q.y); if (touch) { await p.waitForTimeout(120); if (type === 'gun') await shot('placing', 200); await tapAt(q.x, q.y); } await p.waitForTimeout(150); await p.evaluate(() => app.cancel()); return c; };
  /** Skips simulated time without drawing it. */
  const skip = (until) => p.evaluate((until) => { const a = app, g = a.game; let n = 0; const stop = new Function('g', `return ${until}`); while (!stop(g) && n++ < 60000) { g.step(); g.st.hp = Math.max(g.st.hp, 1); g.events = []; } return n; }, until);
  if (lang === 'ru') await p.addInitScript(() => { if (!localStorage.getItem('projects.lang')) localStorage.setItem('projects.lang', 'ru'); });
  const t0 = Date.now(); await p.goto('http://localhost:5273/?qa=1'); await p.waitForFunction(() => window.app && !document.getElementById('load'), null, { timeout: 30000 }); log(`title after ${Date.now() - t0} ms`);
  await shot('01-title', 1200); await hit('[data-a=how]'); await shot('02-how'); await hit('[data-a=close]'); await hit('[data-a=settings]'); await shot('03-settings'); await hit('[data-a=close]');
  await hit('[data-a=new]'); await shot('04-commander', 500); await hit('[data-a=c][data-id=gunner]'); await hit('[data-a=go]'); await shot('04-start', 2600);
  if (touch) await hit('#cmd'); else await p.hover('#cmd'); await shot('04-tip', 400); if (touch) await hit('#cmd'); else await p.mouse.move(800, 400);
  if (!touch) { const c = await spot('gun'), q = await cell(c.x, c.z); await hit('.tw[data-id=gun]'); await p.mouse.move(q.x, q.y); await shot('05-placing', 400); await p.keyboard.press('Escape'); }
  await place('gun'); await place('mortar'); await shot('06-built', 500); if (await p.evaluate(() => app.game.st.towers.length) !== 2) { bad++; log('towers were not built'); }
  await hit('#start'); await shot('07-wave', 5000);
  { // The pause stops the fight, but not the building. Space right after a click must not press the button twice.
    const time = () => p.evaluate(() => app.game.st.stats.time), n = () => p.evaluate(() => app.game.st.towers.length), say = (ok, s) => { if (!ok) { bad++; log(s); } };
    await hit('#ctl [data-pause]'); const t = await time(), k = await n(); await p.evaluate(() => { app.game.st.credits += 200; }); await place('gun'); await shot('07-paused', 700); say(await time() === t, 'the pause does not stop the fight'); say(await n() === k + 1, 'no building in the pause');
    await p.keyboard.press('Space'); await p.waitForTimeout(500); say(await time() > t, 'Space does not end the pause'); await hit('#ctl [data-pause]'); await hit('#start'); await p.waitForTimeout(400); say(!(await p.evaluate(() => app.paused)), 'the big button does not end the pause'); if (touch) await p.evaluate(() => document.documentElement.classList.add('touch'));
  } await skip("g.st.phase !== 'wave'"); await shot('08-order', 2500);
  await hit('[data-a=peek]'); await shot('09-peek', 400); await hit('[data-a=peek]'); await p.waitForTimeout(300); await hit('.card'); await shot('10-sector', 1500); await hit('.opt:nth-child(2)'); await shot('11-sector2', 900); await hit('[data-a=go]'); await shot('12-grown', 2200);
  if (await p.locator('[data-a=skip]').count()) { await hit('[data-a=skip]'); await p.waitForTimeout(500); } // a shipwreck deals one more order
  await hit('#ctl [data-menu]'); await shot('13-menu'); await hit('[data-a=menu]'); await shot('14-title-resume', 1500); await hit('[data-a=resume]'); await p.waitForTimeout(600); if (await p.evaluate(() => app.game.st.wave) !== 2) { bad++; log('the saved run did not come back'); }
  // A later fight, prepared by the bot.
  await p.evaluate(async () => { const { playRun } = await import('/tools/bot.ts'); app.meta.hints = ['cam', 'up', 'abil', 'r-thermal', 'r-shatter', 'r-plasma', 'r-conduct', 'start', 'build']; const g = playRun(1077, 'good', { waves: 9, world: 'moon', commander: 'gunner', unlocked: ['laser', 'rail', 'hive', 'well'] }).g; if (g.st.phase === 'order') g.pickOrder(null); if (g.st.phase === 'sector') g.pickSector(0); g.st.orders.push('supply', 'heights', 'execute', 'battery'); app.begin(g); });
  const big = await p.evaluate(() => { const t = [...app.game.st.towers].sort((a, b) => b.damage - a.damage)[0]; app.flyTo(t.x, t.z); return { x: t.x, z: t.z }; }); await shot('15-late-build', 1500);
  { const q = await cell(big.x, big.z, 0.6); await tapAt(q.x, q.y); await shot('16-tower', 600); await p.evaluate(() => app.cancel()); }
  await hit('#start'); await p.waitForTimeout(1200); await skip('g.boss && g.boss.s > 7'); await shot('17-boss', 1500); await p.evaluate(() => { app.game.st.charges = 1; const e = app.game.boss ?? app.game.enemies[0]; if (e) app.flyTo(e.x, e.z); }); await p.waitForTimeout(700);
  await hit('#abil'); { const q = await p.evaluate(() => { const e = app.game.boss ?? app.game.enemies[0] ?? { x: 3, z: -5 }; return app.view.project(e.x, 0.2, e.z); }); if (!touch) await p.mouse.move(q.x, q.y); await p.waitForTimeout(100); await tapAt(q.x, q.y); } await shot('18-strike', 1080);
  await p.evaluate(() => { app.game.st.hp = 0; app.game.st.phase = 'lost'; app.game.events.push({ t: 'lost' }); }); await shot('19-lost', 4800);
  await p.evaluate(() => { app.meta.intel = 95; app.meta.wins.moon = 3; app.meta.unlocked = ['engineer']; app.saveMeta(); }); await hit('#res [data-a=menu]'); await p.waitForTimeout(500); await hit('[data-a=arsenal]'); await shot('20-arsenal'); await hit('[data-a=back]'); await hit('[data-a=new]'); await shot('21-setup'); await hit('[data-a=w][data-id=ice]'); await hit('[data-a=go]'); await shot('22-ice', 1800);
  await p.evaluate(async () => { const { playRun } = await import('/tools/bot.ts'); const g = playRun(5, 'good', { waves: 6, world: 'lava', commander: 'engineer', unlocked: [] }).g; g.st.hp = 18; g.st.wave = 20; g.st.phase = 'won'; app.begin(g); }); await shot('23-won', 5200);
  await p.evaluate(() => { app.frame = () => { throw new Error('walk: test error'); }; }); const before = bad; await shot('24-error', 200); bad = before; log(`done, ${Date.now() - t0} ms`); await ctx.close();
}
await Promise.all(names.map((n) => walk(n).catch((e) => { bad++; console.log(`${n}: STOPPED ${e.message.slice(0, 700)}`); })));
await b.close(); console.log(bad ? `${bad} problems` : 'no problems'); process.exitCode = bad ? 1 : 0;
