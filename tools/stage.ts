/** Dev page: a bot plays up to a wave, then the fight is shown. ?wave=8&world=ice&t=14&dist=14&yaw=.5&x=3&z=-4&all=1 */
import { View } from '../src/render/view.ts';
import { DT } from '../src/sim/game.ts';
import { playRun } from './bot.ts';
const q = new URLSearchParams(location.search), n = (k: string, d: number): number => Number(q.get(k) ?? d);
const g = playRun(n('seed', 1077), 'good', { waves: n('wave', 6) - 1, world: q.get('world') ?? 'moon', commander: q.get('cmd') ?? 'gunner', unlocked: q.get('all') ? ['laser', 'rail', 'hive', 'well'] : [] }).g;
const v = new View(document.getElementById('c') as HTMLCanvasElement, { text() {}, hurt() {} });
v.load(g); v.warm();
g.st.hp = g.st.maxHp;
if (q.get('title')) v.title = true;
g.startWave(); g.events = [];
let skip = n('t', 12) / DT; while (skip-- > 0 && g.st.phase === 'wave') { g.step(); g.events = []; }
// Look at the thickest group unless told otherwise.
const tw = q.get('focus') ? [...g.st.towers].filter((t) => t.type === q.get('focus') || q.get('focus') === 'top').sort((a, b) => b.damage - a.damage)[0] : undefined;
const busy = (e: { x: number; z: number }): number => g.st.towers.filter((t) => t.type !== 'drill' && Math.hypot(t.x - e.x, t.z - e.z) < 3.4).length + g.near(e.x, e.z, 2).length * 0.4;
const mid = tw ?? [...g.enemies].sort((a, b) => busy(b) - busy(a))[0] ?? [...g.enemies].sort((a, b) => g.near(b.x, b.z, 2).length - g.near(a.x, a.z, 2).length)[0];
Object.assign(v.cam, { x: n('x', mid?.x ?? 3), z: n('z', mid?.z ?? 0), dist: n('dist', 13), yaw: n('yaw', 0.6) }); Object.assign((v as unknown as { shown: object }).shown, v.cam);
let acc = 0, last = performance.now(), frames = 0, worst = 0, sum = 0;
const loop = (): void => {
  const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now; acc += dt;
  let sim = 0; while (acc >= DT) { g.step(); acc -= DT; sim += DT; for (const e of g.events) v.handle(e); g.events = []; }
  v.frame(dt, acc / DT, dt); frames++;
  if (frames > 30) { sum += dt; worst = Math.max(worst, dt); }
  if (frames === n('frames', 110)) { document.title = `ready ${g.enemies.length} foes ${g.st.towers.length} towers, ${v.stats.calls} calls ${Math.round(v.stats.tris / 1000)}k tris, avg ${((sum / (frames - 30)) * 1000).toFixed(1)} worst ${(worst * 1000).toFixed(0)} ms`; if (q.get('hold')) return; }
  requestAnimationFrame(loop);
};
loop();
