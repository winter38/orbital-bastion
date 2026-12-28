import test from 'node:test';
import assert from 'node:assert/strict';
import { Game } from '../src/sim/game.ts';
import { GameMap, MAX_TEST_BREACHES, SHAPES, SIZE } from './verify-helpers.ts';
import { Rng } from '../src/sim/rng.ts';
import { TOWERS, TOWER_IDS } from '../src/sim/content/towers.ts';
import { ENEMIES } from '../src/sim/content/enemies.ts';
import { ORDERS, ORDER_IDS } from '../src/sim/content/orders.ts';
import { BEHAVIORS } from '../src/sim/behaviors.ts';
import { playRun } from './bot.ts';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { LANGS } from '../src/i18n/index.ts';
import { COMMANDER_IDS, MAX_THREAT } from '../src/sim/content/commanders.ts';
import { TRAITS } from '../src/sim/map.ts';
import { commanderOpen, loadMeta, saveMeta } from '../src/save.ts';
import { WORLD_IDS } from '../src/sim/content/worlds.ts';
import { LOOP_PAD, TEMPO } from '../src/audio/music.ts';
import { SONGS, TRACKS } from './music/songs.ts';
import { PAD } from './music/pad.ts';
import type { Sector } from '../src/sim/types.ts';

const fresh = (o = {}): Game => Game.create({ seed: 7, world: 'moon', commander: 'gunner', threat: 0, unlocked: [], ...o });
/** A wave with nothing in it, so a test can place its own enemies. */
const arena = (o = {}): Game => { const g = fresh(o); g.st.credits = 99999; g.st.blueprints = [...TOWER_IDS]; g.startWave(); g.queue = [{ kind: 'scarab', at: 1e9, breach: 0, elite: false }]; return g; };
const spot = (g: Game): { x: number; z: number } => {
  const mid = g.map.routes[0]!.cells[6]!;
  return [...g.map.cells.values()].filter((c) => g.canPlace('gun', c.x, c.z)).sort((a, b) => Math.hypot(a.x - mid[0], a.z - mid[1]) - Math.hypot(b.x - mid[0], b.z - mid[1]))[0]!;
};

test('every road shape is a chain of touching cells from entrance to exit', () => {
  for (const [id, s] of Object.entries(SHAPES)) for (const e of s.exits) {
    for (let i = 1; i < e.path.length; i++) assert.equal(Math.abs(e.path[i]![0] - e.path[i - 1]![0]) + Math.abs(e.path[i]![1] - e.path[i - 1]![1]), 1, id);
    if (id !== 'base') assert.deepEqual(e.path[0], [3, 6], id);
    assert.deepEqual(e.path.at(-1), [[3, 0], [6, 3], [3, 6], [0, 3]][e.dir], id);
    assert.equal(new Set(e.path.map(String)).size, e.path.length, `${id} crosses itself`);
  }
});

test('grown maps stay connected and never overlap', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const rng = new Rng(seed);
    const base: Sector = { cx: 0, cz: 0, dir: 0, mirror: false, shape: 'base', trait: 'plain', seed, parent: -1, parentExit: 0 };
    const map = new GameMap([base]);
    for (let w = 1; w <= 25; w++) {
      const list = map.options(rng, w, MAX_TEST_BREACHES);
      if (!list.length) break;
      const { length: _a, exits: _b, bonus: _c, ...s } = rng.pick(list);
      assert.ok(!map.hasChunk(s.cx, s.cz), 'sector lands on a free place');
      map.add(s);
    }
    assert.equal(map.cells.size, map.sectors.length * SIZE * SIZE);
    assert.ok(map.routes.length >= 1 && map.routes.length <= MAX_TEST_BREACHES);
    for (const r of map.routes) {
      for (let i = 1; i < r.cells.length; i++) assert.equal(Math.abs(r.cells[i]![0] - r.cells[i - 1]![0]) + Math.abs(r.cells[i]![1] - r.cells[i - 1]![1]), 1);
      assert.deepEqual(r.cells.at(-1), [3, 1]);
      for (const [x, z] of r.cells) assert.equal(map.get(x, z)?.kind, 'road');
    }
  }
});

test('the growing map rarely runs out of room before the final wave', () => {
  let stuck = 0;
  for (let seed = 1; seed <= 80; seed++) {
    const rng = new Rng(seed * 31);
    const map = new GameMap([{ cx: 0, cz: 0, dir: 0, mirror: false, shape: 'base', trait: 'plain', seed, parent: -1, parentExit: 0 }]);
    for (let w = 1; w <= 20; w++) { const l = map.options(rng, w, 4); if (!l.length) { stuck++; break; } const { length: _a, exits: _b, bonus: _c, ...s } = rng.pick(l); map.add(s); }
  }
  assert.ok(stuck <= 12, `${stuck} of 80 maps got stuck`);
});

test('the same seed and commands give the same run', () => {
  const a = playRun(42, 'good', { waves: 7 }).g, b = playRun(42, 'good', { waves: 7 }).g;
  assert.deepEqual(a.save(), b.save());
});

test('a saved run continues exactly like the original', () => {
  const a = playRun(9, 'average', { waves: 5 }).g;
  const b = new Game(JSON.parse(JSON.stringify(a.save())));
  for (const g of [a, b]) { g.startWave(); let n = 0; while (g.st.phase === 'wave' && n++ < 20000) g.step(); }
  assert.deepEqual(a.save(), b.save());
});

test('money: buying, upgrading and selling never create credits', () => {
  const g = fresh(); g.st.credits = 1000;
  const p = spot(g);
  const t = g.build('gun', p.x, p.z);
  assert.ok(t);
  assert.equal(g.st.credits, 1000 - TOWERS.gun!.cost);
  assert.equal(g.build('gun', p.x, p.z), false, 'cell is taken');
  g.upgrade(t.id); g.upgrade(t.id);
  assert.equal(g.upgrade(t.id), false, 'level 3 needs a specialisation');
  assert.ok(g.specialise(t.id, 'a'));
  assert.equal(g.specialise(t.id, 'b'), false, 'the second branch needs an order');
  g.st.orders.push('dualspec');
  assert.ok(g.canSpec(t, 'b'));
  g.sell(t.id);
  assert.ok(g.st.credits < 1000);
  g.st.credits = 10;
  assert.equal(g.build('gun', p.x, p.z), false, 'not enough credits');
});

test('drills stand only on ore, fighting towers only on free ground', () => {
  const g = fresh(); g.st.credits = 1000;
  for (const c of g.map.cells.values()) {
    assert.equal(g.canPlace('drill', c.x, c.z), c.kind === 'build' && c.ore);
    assert.equal(g.canPlace('gun', c.x, c.z), c.kind === 'build');
  }
});

test('armor and shields change damage by type', () => {
  const g = arena();
  const e = g.spawn('shell', 0, false, 3); e.hp = e.maxHp = 1000; e.armor = 10;
  g.hit(e, 12, 'kinetic', null); assert.equal(Math.round(1000 - e.hp), 3, 'a quarter always gets through');
  e.hp = 1000; g.hit(e, 30, 'kinetic', null); assert.equal(Math.round(1000 - e.hp), 20);
  e.hp = 1000; g.hit(e, 30, 'energy', null); assert.equal(Math.round(1000 - e.hp), 30);
  e.hp = 1000; e.shield = 100; g.hit(e, 20, 'energy', null); assert.equal(e.shield, 60);
  e.shield = 100; g.hit(e, 20, 'kinetic', null); assert.equal(e.shield, 90);
});

test('all four reactions fire', () => {
  const kinds = (f: (g: Game, e: ReturnType<Game['spawn']>) => void): string[] => {
    const g = arena(); const e = g.spawn('shell', 0, false, 3); e.hp = e.maxHp = 1e5; g.events = [];
    f(g, e); return g.events.flatMap((v) => (v.t === 'react' ? [v.kind] : []));
  };
  assert.deepEqual(kinds((g, e) => { g.chill(e, 60, null); g.burn(e, 5, 3, null); }), ['thermal']);
  assert.deepEqual(kinds((g, e) => { g.burn(e, 5, 3, null); g.shock(e, 3, null); }), ['plasma']);
  assert.deepEqual(kinds((g, e) => { g.chill(e, 60, null); g.shock(e, 3, null); }), ['conduct']);
  assert.deepEqual(kinds((g, e) => { g.chill(e, 100, null); g.hit(e, 50, 'explosive', null, true); }), ['shatter']);
});

test('nothing can be held in place forever', () => {
  const g = arena(); g.st.world = 'moon';
  const e = g.spawn('brood', 0, false, 6); e.hp = e.maxHp = 1e9;
  const p = spot(g);
  for (const type of ['well', 'mortar', 'mortar', 'cryo']) { const c = [...g.map.cells.values()].filter((q) => g.canPlace(type, q.x, q.z)).sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0]!; g.build(type, c.x, c.z); }
  let n = 0; while (!e.dead && n++ < 30 * 240) g.step();
  assert.ok(e.dead, 'it reaches the base in the end');
});

test('every tower type has a behaviour or an aura and damages something', () => {
  for (const id of TOWER_IDS) {
    if (id === 'post' || id === 'drill') continue;
    assert.ok(BEHAVIORS[id], id);
    for (const specs of [[], ['a'], ['b']] as ('a' | 'b')[][]) {
      const g = arena(); const p = spot(g);
      const t = g.build(id, p.x, p.z); assert.ok(t);
      t.level = specs.length ? 3 : 0; t.specs = specs; g.dirty();
      for (let i = 0; i < 6; i++) { const e = g.spawn('scarab', 0, false, 1 + i * 0.4); e.hp = e.maxHp = 5000; }
      for (let i = 0; i < 30 * 25; i++) g.step();
      assert.ok(t.damage > 0, `${id} ${specs}`);
    }
  }
});

test('all bosses can be beaten and end the wave', () => {
  for (const kind of ['ram', 'colossus', 'weaver', 'carrier']) {
    const g = arena(); g.queue = [];
    const e = g.spawn(kind, 0, false, 0);
    let n = 0;
    while (g.st.phase === 'wave' && n++ < 30 * 200) { g.step(); if (n % 3 === 0) for (const o of g.enemies) if (o.hidden <= 0) g.hit(o, o.maxHp * 0.006 + 1, 'energy', null); }
    assert.ok(e.dead, kind); assert.notEqual(g.st.phase, 'wave', kind);
    assert.ok(ENEMIES[kind]!.boss);
  }
});

test('orders: every one can be picked, instant ones are not stored', () => {
  for (const id of ORDER_IDS) {
    const g = fresh(); g.st.phase = 'order'; g.st.choices = [id]; g.st.wave = 2; g.st.hp = 5;
    const credits = g.st.credits;
    assert.ok(g.pickOrder(id), id);
    if (id === 'grant') assert.equal(g.st.credits, credits + 150);
    if (id === 'repair') assert.equal(g.st.hp, 11);
    if (ORDERS[id]!.tower) assert.ok(g.st.blueprints.includes(ORDERS[id]!.tower!));
    else assert.equal(g.st.orders.includes(id), !ORDERS[id]!.once, id);
    assert.equal(g.st.phase, 'sector');
  }
});

test('wreck sectors give one extra order and then lead to the build phase', () => {
  const g = fresh(); g.st.wave = 2; g.st.phase = 'order'; g.st.choices = ['supply']; g.pickOrder('supply');
  g.st.options[0]!.trait = 'wreck'; g.pickSector(0);
  assert.equal(g.st.phase, 'order'); g.pickOrder(null); assert.equal(g.st.phase, 'build');
});

test('losing and winning stop the run', () => {
  const g = arena(); g.st.hp = 1; const e = g.spawn('scarab', 0, false, 0); e.s = 999; g.step();
  assert.equal(g.st.phase, 'lost'); assert.equal(g.startWave(), false);
  const h = arena(); h.st.wave = 20; h.queue = []; h.step();
  assert.equal(h.st.phase, 'won'); assert.ok(h.goEndless()); assert.equal(h.st.phase, 'order');
});

test('skill matters: good bots beat weak ones', () => {
  let good = 0, weak = 0;
  const score = (skill: 'good' | 'weak', seed: number): number => { const r = playRun(seed, skill, { waves: 12, threat: 3 }); return r.wave + r.hp / 4; };
  for (let i = 0; i < 6; i++) { good += score('good', 300 + i); weak += score('weak', 300 + i); }
  assert.ok(good > weak, `${good} vs ${weak}`);
});

test('music: the player knows the tempo and length of every song, and every planet has both stems', () => {
  for (const [id, [bpm, bars]] of Object.entries(TEMPO)) assert.deepEqual(SONGS[id], [bpm, bars], id);
  assert.equal(LOOP_PAD, PAD);
  for (const w of WORLD_IDS) for (const s of ['calm', 'fight']) assert.ok(TRACKS.some((t) => t.id === `${w}-${s}`), `${w}-${s}`);
  for (const t of TRACKS) { const f = `src/audio/music/${t.id}.mp3`; assert.ok(existsSync(f) && statSync(f).size > 1e5, f); }
});

test('every text exists in both languages, and every rule of the game has its words', () => {
  const { en, ru } = LANGS, cyr = /[А-Яа-яЁё]/, problems: string[] = [];
  const say = (f: unknown): string => String((f as (...a: unknown[]) => string)(...['2', '3', '4'].slice(0, (f as () => void).length)));
  const same = (a: unknown, b: unknown, path: string): void => {
    if (typeof a !== typeof b || Array.isArray(a) !== Array.isArray(b)) { problems.push(`${path}: different kinds`); return; }
    if (typeof a === 'object' && a && b) { const ka = Object.keys(a), kb = Object.keys(b); for (const k of new Set([...ka, ...kb])) if (!ka.includes(k) || !kb.includes(k)) problems.push(`${path}.${k}: missing in ${ka.includes(k) ? 'ru' : 'en'}`); else same((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`); return; }
    const x = typeof a === 'function' ? say(a) : String(a), y = typeof b === 'function' ? say(b) : String(b), plain = /^(code|self|point)$/.test(path.slice(1)) || /\.list\.\d+\.0$/.test(path);
    if (!x.trim() || !y.trim()) problems.push(`${path}: empty`); if (plain) return;
    if (cyr.test(x)) problems.push(`${path}: Russian in the English text`); if (!cyr.test(y)) problems.push(`${path}: not translated, "${y}"`);
    const tags = (s: string): number => s.split('<b>').length + s.split('</b>').length; if (tags(x) !== tags(y) && !path.includes('hint')) problems.push(`${path}: different bold marks`);
  };
  same(en, ru, ''); assert.deepEqual(problems, []);
  const has = (group: Record<string, unknown>, ids: string[]): void => assert.deepEqual(Object.keys(group).sort(), [...ids].sort());
  has(en.towers, TOWER_IDS); has(en.enemies, Object.keys(ENEMIES)); has(en.orders, ORDER_IDS.filter((o) => !ORDERS[o]!.tower)); has(en.worlds, WORLD_IDS); has(en.commanders, COMMANDER_IDS); has(en.traits, Object.keys(TRAITS));
  assert.equal(en.threats.length, MAX_THREAT + 1); assert.equal(ru.threats.length, MAX_THREAT + 1);
});

test('no words for the player are left in the code', () => {
  const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(`${d}/${f.name}`) : /\.(ts|css)$/.test(f.name) ? [`${d}/${f.name}`] : []));
  assert.deepEqual(walk('src').filter((f) => f !== 'src/i18n/ru.ts' && /[А-Яа-яЁё]/.test(readFileSync(f, 'utf8'))), []);
});

test('the engineer is free: whoever bought him gets the intel back once, and the physicist opens with the first victory', () => {
  const store = new Map<string, string>(); Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) } });
  store.set('beachhead.meta', JSON.stringify({ version: 1, intel: 10, unlocked: ['engineer', 'laser'], wins: {}, best: {}, runs: 3, hints: [], orders: [] }));
  const m = loadMeta(); assert.equal(m.intel, 35); assert.deepEqual(m.unlocked, ['laser']); saveMeta(m); assert.equal(loadMeta().intel, 35);
  assert.deepEqual(COMMANDER_IDS.filter((c) => commanderOpen(m, c)), ['gunner', 'engineer']); m.wins.moon = 1; assert.ok(commanderOpen(m, 'physicist'));
});
