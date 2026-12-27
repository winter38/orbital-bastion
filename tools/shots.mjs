/** Several stage shots at once: node tools/shots.mjs name=query name=query ... */
import { chromium } from 'playwright-core';
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
await Promise.all(process.argv.slice(2).map(async (a) => {
  const i = a.indexOf('='), name = a.slice(0, i), q = a.slice(i + 1), size = /size=(\d+)x(\d+)/.exec(q);
  const p = await b.newPage({ viewport: { width: size ? +size[1] : 1600, height: size ? +size[2] : 900 } });
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('404')) console.log(name, m.text().slice(0, 900)); });
  p.on('pageerror', (e) => console.log(name, 'PAGEERROR', e.message));
  await p.goto('http://localhost:5273/stage.html?hold=1&' + q);
  await p.waitForFunction(() => document.title.startsWith('ready'), null, { timeout: 40000 }).catch(() => console.log(name, 'not ready'));
  await p.screenshot({ path: `shots/${name}.png` }); console.log(name, await p.title());
}));
await b.close();
