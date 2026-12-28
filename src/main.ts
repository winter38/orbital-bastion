import './ui/style.css';
import { App } from './app.ts';
import { makePortraits } from './render/view.ts';

/** The loading bar in index.html. */
declare global { interface Window { boot: { set(part: number, step: 'code' | 'make' | 'shaders'): void; fail(why: 'net' | 'start', e?: unknown): void } } }
const ui = document.getElementById('ui')!, load = document.getElementById('load')!, boot = window.boot;
if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
/** Lets the browser draw the bar before the next heavy step. */
const drawn = (): Promise<void> => new Promise((r) => { const t = setTimeout(r, 120); requestAnimationFrame(() => setTimeout(() => { clearTimeout(t); r(); }, 0)); });

async function start(): Promise<void> {
  boot.set(0.5, 'make'); await drawn(); const portraits = makePortraits();
  boot.set(0.58, 'make'); await drawn(); const app = new App(document.getElementById('view') as HTMLCanvasElement, ui, portraits);
  boot.set(0.68, 'shaders'); await drawn(); await app.start((done, all) => boot.set(0.68 + 0.32 * (done / Math.max(1, all)), 'shaders'));
  addEventListener('error', (e) => { if (e.error) app.crash(e.error); }); addEventListener('unhandledrejection', (e) => app.crash(e.reason));
  // Test hook: ?qa=1 opens the app object for tools/walk.mjs.
  if (new URLSearchParams(location.search).has('qa')) Object.assign(window, { app });
  setTimeout(() => { load.classList.add('done'); setTimeout(() => load.remove(), 700); }, 120);
}
start().catch((e: unknown) => boot.fail('start', e));
