/** Frames of a real fight inside the game: node tools/fight.mjs <name> <world> <wave> <commander> <seconds into the wave> [dist] [w] [h] */
import { chromium } from 'playwright-core';
const [, , name, world, wave, cmd, at, dist = 0, w = 1600, h = 900] = process.argv;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } }); p.on('pageerror', (e) => console.log('PAGEERROR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log(m.text().slice(0, 300)); });
await p.goto('http://localhost:5273/?qa=1'); await p.waitForFunction(() => window.app && !document.getElementById('load'), null, { timeout: 20000 });
await p.evaluate(async ([world, wave, cmd, at, dist]) => {
  const { playRun } = await import('/tools/bot.ts'); app.meta.hints = ['cam', 'up', 'abil', 'r-thermal', 'r-shatter', 'r-plasma', 'r-conduct', 'start', 'build'];
  const g = playRun(1077, 'good', { waves: wave - 1, world, commander: cmd, unlocked: ['laser', 'rail', 'hive', 'well'] }).g; while (g.st.phase === 'order' || g.st.phase === 'sector') { if (g.st.phase === 'order') g.pickOrder(null); else g.pickSector(0); }
  g.st.hp = g.st.maxHp; app.begin(g); app.startWave(); const hot = () => [...g.runs.values()].filter((r) => r.active && !['drill', 'post'].includes(r.t.type) && g.enemies.some((e) => Math.hypot(e.x - r.t.x, e.z - r.t.z) < 3)).length; let best = 0; for (let i = 0; i < 9000 && g.st.phase === 'wave' && (i < at * 30 || hot() < 4); i++) { g.step(); g.events = []; best = Math.max(best, hot()); } document.title = 'hot ' + best;
  const busy = (e) => g.st.towers.filter((t) => t.type !== 'drill' && Math.hypot(t.x - e.x, t.z - e.z) < 3.2).length + g.near(e.x, e.z, 2).length * 0.4; const e = [...g.enemies].sort((a, b) => busy(b) - busy(a))[0]; const act = [...g.runs.values()].filter((r) => r.active && r.t.type !== 'drill').map((r) => ({ x: r.t.x, z: r.t.z, n: [...g.runs.values()].filter((o) => o.active && Math.hypot(o.t.x - r.t.x, o.t.z - r.t.z) < 3).length })).sort((a, b) => b.n - a.n)[0] ?? e; if (act) app.flyTo(act.x, act.z); if (dist) app.view.cam.dist = dist;
}, [world, +wave, cmd, +at, +dist]);
await p.waitForTimeout(1900); for (let i = 0; i < 4; i++) { await p.screenshot({ path: `shots/f-${name}-${i}.png` }); await p.waitForTimeout(350); }
await b.close();
