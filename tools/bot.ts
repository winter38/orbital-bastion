import { Game } from '../src/sim/game.ts';
import { TOWERS } from '../src/sim/content/towers.ts';
import { ORDERS } from '../src/sim/content/orders.ts';
import type { Tower } from '../src/sim/types.ts';
import { Rng } from '../src/sim/rng.ts';

export type Skill = 'weak' | 'average' | 'good';

/** How many road cells a tower on this cell covers, weighted by how many breaches use them. */
function coverage(g: Game, type: string, x: number, z: number, air: boolean): number {
  const s = g.computeStats({ type, x, z, level: 0, specs: [] });
  let n = 0;
  const seen = new Set<string>();
  for (const r of g.map.routes) for (const [cx, cz] of r.cells) {
    const d = Math.hypot(cx - x, cz - z);
    if (d <= s.range && d >= s.minRange) { const k = cx + ',' + cz; n += seen.has(k) ? 0.7 : 1; seen.add(k); }
  }
  // Flyers skip the road, so a careful player also covers their straight line.
  if (air && TOWERS[type]!.air) for (const r of g.map.routes) for (let k = 0; k < r.air.length; k += 1) {
    if (Math.hypot(r.air.x + r.air.dx * k - x, r.air.z + r.air.dz * k - z) <= s.range) n += 0.9;
  }
  return n;
}

const WANT: Record<string, number> = { gun: 1.1, mortar: 1.05, cryo: 0.9, tesla: 1.05, flamer: 0.95, laser: 1, rail: 0.8, hive: 0.9, well: 0.5, post: 0.5, drill: 0 };

function buildPhase(g: Game, skill: Skill, rng: Rng): void {
  const st = g.st;
  for (let guard = 0; guard < 60; guard++) {
    if (skill !== 'weak' && st.wave <= 12) {
      const ore = [...g.map.cells.values()].find((c) => c.ore && g.canPlace('drill', c.x, c.z));
      if (ore && st.towers.filter((t) => t.type === 'drill').length < 3 && st.towers.length > 2 && g.build('drill', ore.x, ore.z)) continue;
    }
    const fighters = st.towers.filter((t) => t.type !== 'drill');
    const ups = fighters.filter((t) => t.level < 3 && g.upgradeCost(t) <= st.credits);
    // A good player upgrades what works; a weak one mostly spams new towers.
    const wantUp = skill === 'weak' ? 0.25 : fighters.length < 3 ? 0 : skill === 'good' ? 0.72 : 0.5;
    if (ups.length && rng.chance(wantUp)) {
      const t: Tower = skill === 'weak' ? rng.pick(ups) : ups.sort((a, b) => b.damage / b.spent - a.damage / a.spent)[0]!;
      if (t.level < 2) g.upgrade(t.id); else g.specialise(t.id, rng.chance(0.5) ? 'a' : 'b');
      continue;
    }
    const kinds = st.blueprints.filter((b) => b !== 'drill' && g.buildCost(b) <= st.credits);
    if (!kinds.length) break;
    const have = (k: string): number => st.towers.filter((t) => t.type === k).length;
    let kind = rng.pick(kinds);
    if (skill !== 'weak') {
      kind = rng.weighted(kinds, (k) => (WANT[k] ?? 1) / (1 + have(k) * (k === 'post' || k === 'well' || k === 'cryo' ? 1.4 : 0.5)));
      // Save up instead of dropping one more cheap tower late in the run.
      if (skill === 'good' && fighters.length > 6 + st.wave && ups.length === 0 && fighters.some((t) => t.level < 3)) break;
    }
    const spots = [...g.map.cells.values()].filter((c) => g.canPlace(kind, c.x, c.z) && !c.ore);
    if (!spots.length) break;
    let spot = rng.pick(spots), best = -1;
    const tries = skill === 'weak' ? 7 : skill === 'average' ? 25 : 90;
    for (let i = 0; i < tries; i++) {
      const c = rng.pick(spots);
      let v = kind === 'post' ? g.neighbours(c).filter((t) => t.type !== 'drill' && t.type !== 'post').length * 3 : coverage(g, kind, c.x, c.z, skill === 'good' || (skill === 'average' && st.wave >= 5));
      if (skill === 'good') v += g.neighbours(c).length * 0.3 + (c.field ? 2 : 0);
      if (v > best) { best = v; spot = c; }
    }
    if (best <= 0 || !g.build(kind, spot.x, spot.z)) break;
  }
}

export interface Result { won: boolean; wave: number; hp: number; time: number; g: Game }

export function playRun(seed: number, skill: Skill, o: Partial<{ world: string; commander: string; threat: number; unlocked: string[]; dt: number; waves: number }> = {}): Result {
  const g = Game.create({ seed, world: o.world ?? 'moon', commander: o.commander ?? 'gunner', threat: o.threat ?? 0, unlocked: o.unlocked ?? [] });
  const rng = new Rng(seed ^ 0x5bd1e995);
  for (let guard = 0; guard < 400 && !g.over; guard++) {
    const st = g.st;
    if (st.phase === 'order') {
      const c = [...st.choices];
      let pick = rng.pick(c);
      if (skill !== 'weak') pick = c.find((id) => ORDERS[id]!.tower && st.blueprints.length < 6) ?? c.sort((a, b) => 'curl'.indexOf(ORDERS[b]!.rarity[0]!) - 'curl'.indexOf(ORDERS[a]!.rarity[0]!))[0]!;
      g.pickOrder(pick);
    } else if (st.phase === 'sector') {
      let i = rng.int(st.options.length);
      if (skill !== 'weak') i = st.options.map((s, k) => [s.length - (s.exits - 1) * (skill === 'good' ? 9 : 4), k] as const).sort((a, b) => b[0] - a[0])[0]![1];
      g.pickSector(i);
    } else if (st.phase === 'build') {
      if (o.waves && st.wave > o.waves) break;
      buildPhase(g, skill, rng);
      g.startWave();
      let steps = 0;
      while ((g.st.phase as string) === 'wave') {
        g.step(); g.events.length = 0;
        if (skill !== 'weak' && g.abilityReady() && steps % 15 === 0 && g.enemies.length > (skill === 'good' ? 5 : 9)) {
          const a = g.commander.ability;
          if (a.id === 'overdrive') { const t = [...st.towers].sort((p, q) => q.damage - p.damage)[0]; if (t) g.ability(t.x, t.z); }
          else {
            const e = [...g.enemies].sort((p, q) => g.near(q.x, q.z, a.radius).length - g.near(p.x, p.z, a.radius).length)[0]!;
            g.predict(e, 0.9, { x: 0, z: 0, heading: 0 });
            g.ability(e.x, e.z);
          }
        }
        if (++steps > 30 * 900) throw new Error(`wave ${st.wave} never ends, seed ${seed}: ${g.enemies.map((e) => e.kind + '@' + e.s.toFixed(1)).join(' ')}`);
      }
      // A good player buys during the wave too, which the build phase before the next wave stands for.
    }
  }
  return { won: g.st.phase === 'won', wave: g.st.wave, hp: g.st.hp, time: g.st.stats.time, g };
}
export { TOWERS };
