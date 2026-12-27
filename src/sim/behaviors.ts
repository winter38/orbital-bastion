import type { Enemy, TowerRun, TowerStats } from './types.ts';
import type { Game } from './game.ts';
import { TOWERS } from './content/towers.ts';

type Behavior = (g: Game, r: TowerRun, s: TowerStats, dt: number) => void;
const tmp = { x: 0, z: 0, heading: 0 };

function left(g: Game, e: Enemy): number {
  const r = g.map.routes[e.route]!;
  return (g.flies(e) ? r.air.length : r.length) - e.s;
}

/** All enemies this tower can hit right now, best target first. */
export function targets(g: Game, r: TowerRun, s: TowerStats, max = 1): Enemy[] {
  const def = TOWERS[r.t.type]!;
  const list: Enemy[] = [];
  for (const e of g.enemies) {
    if (e.dead || e.hidden > 0 || (e.fly ? !def.air : !def.ground)) continue;
    const d = Math.hypot(e.x - r.t.x, e.z - r.t.z);
    if (d <= s.range && d >= s.minRange) list.push(e);
  }
  if (list.length < 2) return list;
  const m = r.t.mode;
  const score = (e: Enemy): number =>
    m === 'first' ? left(g, e) : m === 'last' ? -left(g, e) : m === 'strong' ? -(e.hp + e.shield) : Math.hypot(e.x - r.t.x, e.z - r.t.z);
  if (max === 1) {
    let best = list[0]!, bs = score(best);
    for (const e of list) { const v = score(e); if (v < bs) { bs = v; best = e; } }
    return [best];
  }
  return list.sort((a, b) => score(a) - score(b)).slice(0, max);
}

/** Turns the turret. Returns true when it points at the target. */
function aim(r: TowerRun, e: { x: number; y: number; z: number }, dt: number, speed: number, tolerance: number): boolean {
  const dx = e.x - r.t.x, dz = e.z - r.t.z;
  const want = Math.atan2(dx, dz);
  let d = want - r.aim;
  d = Math.atan2(Math.sin(d), Math.cos(d));
  const step = speed * dt;
  r.aim += Math.abs(d) <= step ? d : Math.sign(d) * step;
  r.aimPitch += (Math.atan2(e.y + 0.25 - 0.8, Math.hypot(dx, dz)) - r.aimPitch) * Math.min(1, 10 * dt);
  return Math.abs(d) - step <= tolerance;
}

/** Runs the shot, and once more on every fourth one with the double salvo order. */
function fire(g: Game, r: TowerRun, shot: () => void): void {
  r.shots++;
  shot();
  if (g.has('doubletap') && r.shots % 4 === 0) shot();
}

export const BEHAVIORS: Record<string, Behavior> = {
  gun(g, r, s, dt) {
    const e = targets(g, r, s)[0];
    const top = r.t.specs.includes('a') ? 2.2 : 1;
    r.active = !!e;
    if (!e) { if (!g.has('momentum')) r.heat = Math.max(0, r.heat - dt * 0.7); return; }
    r.heat = Math.min(top, r.heat + dt * 0.38);
    if (!aim(r, e, dt, 9, 0.2) || r.cd > 0) return;
    r.cd = 1 / (s.rate * (0.7 + 0.8 * r.heat));
    r.target = e.id;
    fire(g, r, () => {
      g.events.push({ t: 'shot', tower: r, x: e.x, y: e.y + 0.25, z: e.z, enemy: e.id });
      if (r.t.specs.includes('b')) e.armor = Math.max(0, e.armor - 0.6);
      g.hit(e, s.damage, 'kinetic', r);
    });
  },

  mortar(g, r, s, dt) {
    const e = targets(g, r, s)[0];
    r.active = !!e;
    if (!e) return;
    const dur = 0.95;
    g.predict(e, dur, tmp);
    if (!aim(r, { x: tmp.x, y: 0, z: tmp.z }, dt, 4, 0.15) || r.cd > 0) return;
    r.cd = 1 / s.rate;
    fire(g, r, () => {
      const spread = r.shots % 4 === 0 && g.has('doubletap') ? 0.25 : 0;
      const shell = {
        id: g.newId(), kind: 'shell' as const, x0: r.t.x, y0: 1, z0: r.t.z, x1: tmp.x + g.rng.range(-spread, spread), z1: tmp.z + g.rng.range(-spread, spread),
        t: 0, dur, arc: 2.6, damage: s.damage, splash: s.splash, src: r, heavy: true,
      };
      g.shells.push(shell);
      g.events.push({ t: 'launch', tower: r, shell });
    });
  },

  cryo(g, r, s) {
    const e = targets(g, r, s)[0];
    r.active = !!e;
    if (!e || r.cd > 0) return;
    r.cd = 1 / s.rate;
    fire(g, r, () => {
      g.events.push({ t: 'nova', tower: r, r: s.range });
      for (const o of g.near(r.t.x, r.t.z, s.range)) { g.hit(o, s.damage, 'cold', r); g.chill(o, 21 + r.t.level * 5, r); }
    });
  },

  tesla(g, r, s) {
    const e = targets(g, r, s)[0];
    r.active = !!e;
    if (!e || r.cd > 0) return;
    r.cd = 1 / s.rate;
    fire(g, r, () => {
      const big = r.t.specs.includes('b') && r.shots % 4 === 0;
      const keep = r.t.specs.includes('a');
      const done = new Set<number>();
      const points = [{ x: r.t.x, y: 1.25, z: r.t.z }];
      let cur: Enemy | undefined = e;
      let power = s.damage * (big ? 4 : 1);
      for (let i = 0; i <= s.chain && cur; i++) {
        const now: Enemy = cur;
        done.add(now.id);
        points.push({ x: now.x, y: now.y + 0.3, z: now.z });
        const cold = now.chill > 5;
        g.hit(now, power, 'energy', r);
        g.shock(now, 4, r);
        if (big) g.stun(now, now.boss ? 0.2 : 0.8);
        if (!keep && !(cold && g.has('arclight'))) power *= 0.78;
        cur = undefined;
        let best = 1.9;
        for (const o of g.enemies) {
          if (o.dead || o.hidden > 0 || done.has(o.id)) continue;
          const d = Math.hypot(o.x - now.x, o.z - now.z);
          if (d < best) { best = d; cur = o; }
        }
      }
      g.events.push({ t: 'chain', tower: r, points, big });
    });
  },

  flamer(g, r, s, dt) {
    const e = targets(g, r, s)[0];
    r.active = false;
    if (!e) return;
    if (!aim(r, e, dt, 6, 0.35)) return;
    r.active = true;
    if (r.cd > 0) return;
    r.cd = 1 / s.rate;
    r.shots++;
    const hot = r.t.specs.includes('b') ? 2 : 1;
    for (const o of g.near(r.t.x, r.t.z, s.range + 0.2)) {
      if (o.fly) continue;
      const d = Math.atan2(o.x - r.t.x, o.z - r.t.z) - r.aim;
      if (Math.abs(Math.atan2(Math.sin(d), Math.cos(d))) > 0.48) continue;
      g.hit(o, s.damage, 'fire', r);
      g.burn(o, s.damage * 1.5 * hot, 3, r);
    }
    if (r.t.specs.includes('a') && r.shots % 7 === 0) {
      g.fires.push({ x: e.x, z: e.z, r: 0.6, t: 3.5, dps: s.damage * 2, src: r });
      if (g.fires.length > 60) g.fires.shift();
    }
  },

  laser(g, r, s, dt) {
    const many = r.t.specs.includes('a') ? 3 : 1;
    const hot = r.t.specs.includes('b');
    let e = g.enemies.find((o) => o.id === r.target && !o.dead && o.hidden <= 0 && Math.hypot(o.x - r.t.x, o.z - r.t.z) <= s.range);
    if (!e) {
      e = targets(g, r, s)[0];
      r.heat = hot ? r.heat * 0.5 : 0;
      r.target = e?.id ?? 0;
    }
    r.active = false;
    if (!e || !aim(r, e, dt, 7, 0.12)) return;
    r.active = true;
    r.heat = Math.min(1, r.heat + dt / 4);
    if (r.cd > 0) return;
    r.cd = 1 / s.rate;
    const power = s.damage * (1 + (hot ? 7 : 3) * r.heat);
    g.hit(e, power, 'energy', r);
    if (many > 1) for (const o of targets(g, r, s, 3)) if (o !== e) g.hit(o, power * 0.6, 'energy', r);
  },

  rail(g, r, s, dt) {
    const e = targets(g, r, s)[0];
    r.active = !!e;
    if (!e || !aim(r, e, dt, 2.6, 0.04) || r.cd > 0) return;
    r.cd = 1 / s.rate;
    fire(g, r, () => {
      const len = s.range * 1.25;
      const dx = Math.sin(r.aim), dz = Math.cos(r.aim);
      const line: { e: Enemy; d: number }[] = [];
      for (const o of g.enemies) {
        if (o.dead || o.hidden > 0) continue;
        const ox = o.x - r.t.x, oz = o.z - r.t.z;
        const along = ox * dx + oz * dz;
        if (along < 0 || along > len || Math.abs(ox * dz - oz * dx) > (o.boss ? 0.8 : 0.42)) continue;
        line.push({ e: o, d: along });
      }
      line.sort((a, b) => a.d - b.d);
      let power = s.damage;
      for (const { e: o } of line) {
        const big = r.t.specs.includes('b') && o.hp > o.maxHp * 0.7 ? 3 : 1;
        g.hit(o, power * big, 'kinetic', r, true);
        if (r.t.specs.includes('a')) power *= 1.25;
      }
      g.events.push({ t: 'rail', tower: r, x: r.t.x + dx * len, z: r.t.z + dz * len, hits: line.length });
    });
  },

  hive(g, r, s, dt) {
    const dive = r.t.specs.includes('b');
    while (r.drones.length < s.count) {
      r.drones.push({ x: r.t.x, y: 1, z: r.t.z, vx: 0, vy: 0, vz: 0, cd: r.drones.length * 0.2, target: 0, phase: r.drones.length * 2.1, dive: 0 });
    }
    r.active = true;
    const list = targets(g, r, s, s.count);
    r.drones.forEach((d, i) => {
      d.cd -= dt; d.phase += dt;
      if (d.dive > 0) { // a spent drone is rebuilt in the hangar
        d.dive -= dt; d.x = r.t.x; d.y = 0.9; d.z = r.t.z; d.vx = d.vy = d.vz = 0;
        if (d.dive > 0) return;
      }
      let e = g.enemies.find((o) => o.id === d.target && !o.dead && o.hidden <= 0 && Math.hypot(o.x - r.t.x, o.z - r.t.z) <= s.range + 0.6);
      if (!e && list.length) e = list[i % list.length];
      d.target = e?.id ?? 0;
      const cx = e ? e.x : r.t.x, cz = e ? e.z : r.t.z, cy = (e ? e.y : 0.4) + 1.15;
      const a = d.phase * 1.7 + i * 2.1;
      const rad = e ? 0.75 : 0.65;
      const k = 16, damp = 5.5;
      d.vx += ((cx + Math.cos(a) * rad - d.x) * k - d.vx * damp) * dt;
      d.vz += ((cz + Math.sin(a) * rad - d.z) * k - d.vz * damp) * dt;
      d.vy += ((cy + Math.sin(a * 1.3) * 0.12 - d.y) * k - d.vy * damp) * dt;
      d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
      if (!e || d.cd > 0 || Math.hypot(e.x - d.x, e.z - d.z) > 1.5) return;
      d.cd = 1 / s.rate;
      if (dive && d.phase > 4) {
        d.phase = 0; d.dive = 2.6;
        g.shells.push({ id: g.newId(), kind: 'dive', x0: d.x, y0: d.y, z0: d.z, x1: e.x, z1: e.z, t: 0, dur: 0.22, arc: 0, damage: s.damage * 7, splash: 0.95 * (g.has('bigshell') ? 1.3 : 1), src: r, heavy: true });
        return;
      }
      g.events.push({ t: 'drone', x: d.x, y: d.y, z: d.z, tx: e.x, ty: e.y + 0.25, tz: e.z });
      g.hit(e, s.damage, 'kinetic', r);
    });
  },

  well(g, r, s) {
    const inside = g.near(r.t.x, r.t.z, s.range).filter((e) => !e.fly);
    r.active = inside.length > 0;
    if (r.t.specs.includes('b')) for (const e of inside) e.drag = Math.min(e.drag, e.boss ? 0.85 : 0.7);
    const fresh = inside.filter((e) => e.pullCd <= 0);
    if (r.cd > 0 || fresh.length < 1) return;
    r.cd = 1 / s.rate;
    fire(g, r, () => {
      g.events.push({ t: 'pull', tower: r, r: s.range });
      const back = Math.min(...fresh.map((e) => e.s));
      for (const e of fresh) {
        const d = 2 + r.t.level * 0.4 + Math.min(1.5, e.s - back) * 0.6;
        g.push(e, e.boss ? 0.4 : d, 4);
        r.t.damage += 1;
        if (r.t.specs.includes('a')) g.hit(e, e.maxHp * (e.boss ? 0.015 : 0.07), 'energy', r);
      }
    });
  },
};
