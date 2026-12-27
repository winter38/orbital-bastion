/** Joins screenshots into one picture: node tools/sheet.mjs out.png <columns> <cell width> a.png b.png ... */
import { chromium } from 'playwright-core';
import { readFileSync } from 'node:fs';
const [, , out, cols, w, ...files] = process.argv;
const b = await chromium.launch({ channel: 'chrome', headless: true }), p = await b.newPage({ viewport: { width: cols * w, height: 100 } });
await p.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},${w}px)">${files.map((f) => `<img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(f).toString('base64')}">`).join('')}`);
await p.screenshot({ path: out, fullPage: true }); await b.close();
