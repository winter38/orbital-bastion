/** Screenshots of any page: node tools/shot.mjs <path> <out.png> [w] [h]. Needs the dev server. */
import { chromium } from 'playwright-core';
const [, , path, out, w = 1600, h = 900] = process.argv;
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: +w, height: +h } });
p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) console.log(m.type(), m.text().slice(0, 600)); });
p.on('pageerror', (e) => console.log('PAGEERROR', e.message));
await p.goto('http://localhost:5273/' + path);
await p.waitForFunction(() => document.title.startsWith('ready'), null, { timeout: 30000 }).catch(() => console.log('not ready'));
await p.waitForTimeout(200);
await p.screenshot({ path: out }); console.log(await p.title());
await b.close();
