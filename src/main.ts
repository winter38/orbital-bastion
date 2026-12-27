import './ui/style.css';
import { App } from './app.ts';

const ui = document.getElementById('ui')!, load = document.getElementById('load')!;
if (matchMedia('(pointer: coarse)').matches) document.documentElement.classList.add('touch');
async function start(): Promise<void> {
  // One painted frame first, so the player sees a name and not a blank page.
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
  const app = new App(document.getElementById('view') as HTMLCanvasElement, ui);
  await app.start();
  addEventListener('error', (e) => { if (e.error) app.crash(e.error); }); addEventListener('unhandledrejection', (e) => app.crash(e.reason));
  // Test hook: ?qa=1 opens the app object for tools/walk.mjs.
  if (new URLSearchParams(location.search).has('qa')) Object.assign(window, { app });
  setTimeout(() => { load.classList.add('done'); setTimeout(() => load.remove(), 700); }, 120);
}
start().catch((e: unknown) => { console.error(e); load.innerHTML = '<div style="text-align:center;font-size:.8em;letter-spacing:0;padding:20px">Игра не запустилась.<br>Нужен браузер с WebGL 2 и включённое ускорение графики.</div>'; });
