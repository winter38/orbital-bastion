/** Balance report. Runs are split between worker threads: `npm run bots -- 24` plays 24 runs per line. */
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { availableParallelism } from 'node:os';
import { playRun, type Skill } from './bot.ts';
import { WORLD_IDS } from '../src/sim/content/worlds.ts';
import { COMMANDER_IDS } from '../src/sim/content/commanders.ts';

type Options = NonNullable<Parameters<typeof playRun>[2]>;
interface Job { row: number; seed: number; skill: Skill; o: Options }
interface Done { row: number; won: boolean; wave: number; hp: number; time: number; towers: [string, number, number][]; error?: string }

if (!isMainThread) {
  parentPort!.on('message', (j: Job) => {
    let d: Done;
    try {
      const r = playRun(j.seed, j.skill, j.o);
      d = { row: j.row, won: r.won, wave: r.wave, hp: r.hp, time: r.time, towers: r.g.st.towers.map((t) => [t.type, t.damage, t.spent]) };
    } catch (e) { d = { row: j.row, won: false, wave: 0, hp: 0, time: 0, towers: [], error: String(e) }; }
    parentPort!.postMessage(d);
  });
} else {
  const runs = Number(process.argv[2] ?? 24);
  const ALL = ['laser', 'rail', 'hive', 'well'];
  const rows: { label: string; skill: Skill; o: Options }[] = [];
  for (const skill of ['weak', 'average', 'good'] as Skill[]) rows.push({ label: 'moon gunner', skill, o: {} });
  for (const commander of COMMANDER_IDS) for (const world of WORLD_IDS) rows.push({ label: `${world} ${commander} all`, skill: 'good', o: { world, commander, unlocked: ALL } });
  rows.push({ label: 'moon gunner threat 5', skill: 'good', o: { threat: 5, unlocked: ALL } });

  const jobs: Job[] = rows.flatMap((r, row) => Array.from({ length: runs }, (_, i) => ({ row, seed: 1000 + i * 77, skill: r.skill, o: r.o })));
  const done: Done[] = [];
  const n = Math.max(1, Math.min(8, availableParallelism() - 2));
  const start = performance.now();
  await Promise.all(Array.from({ length: n }, () => new Promise<void>((resolve) => {
    const w = new Worker(new URL(import.meta.url));
    const next = (): void => { const j = jobs.pop(); if (j) w.postMessage(j); else { void w.terminate(); resolve(); } };
    w.on('message', (d: Done) => { done.push(d); next(); });
    next();
  })));
  rows.forEach((r, row) => {
    const d = done.filter((x) => x.row === row);
    const avg = (f: (x: Done) => number, list = d): number => list.reduce((a, x) => a + f(x), 0) / Math.max(1, list.length);
    const lost: Record<number, number> = {};
    for (const x of d) if (!x.won) lost[x.wave] = (lost[x.wave] ?? 0) + 1;
    console.log(`${r.label.padEnd(22)} ${r.skill.padEnd(8)} win ${String(Math.round(avg((x) => +x.won) * 100)).padStart(3)}%  wave ${avg((x) => x.wave).toFixed(1)}  ${(avg((x) => x.time) / 60).toFixed(1)} min  hp ${avg((x) => x.hp, d.filter((x) => x.won)).toFixed(1)}  lost at ${JSON.stringify(lost)}`);
  });
  const dmg: Record<string, [number, number, number]> = {};
  for (const d of done) for (const [type, damage, spent] of d.towers) { const e = (dmg[type] ??= [0, 0, 0]); e[0] += damage; e[1] += spent; e[2]++; }
  console.log('damage per credit: ' + Object.entries(dmg).map(([k, v]) => `${k} ${(v[0] / v[1]).toFixed(1)} (${v[2]})`).join('  '));
  for (const d of done.filter((x) => x.error).slice(0, 4)) console.log('ERROR', d.error);
  console.log(`${done.length} runs, ${n} workers, ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
