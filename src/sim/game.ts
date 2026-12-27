import type {
  Cell, DamageType, Enemy, Eruption, GameEvent, GroundFire, ReactionId, RunState, Sector, Shell, Spec, Strike,
  TargetMode, Tower, TowerRun, TowerStats, WaveGroup, WavePlan,
} from './types.ts';
import { Rng } from './rng.ts';
import { GameMap, SHAPES } from './map.ts';
import { LEVELS, TOWERS, TOWER_IDS } from './content/towers.ts';
import { ENEMIES, ENEMY_IDS } from './content/enemies.ts';
import { ORDERS, ORDER_IDS, RARITY_WEIGHT } from './content/orders.ts';
import { WORLDS } from './content/worlds.ts';
import { COMMANDERS } from './content/commanders.ts';
import { BEHAVIORS } from './behaviors.ts';

export const DT = 1 / 30;
export const FINAL_WAVE = 20;
export const MAX_BREACHES = 4;
export const REACT_CHILL = 40;

export interface NewRun { seed: number; world: string; commander: string; threat: number; unlocked: string[] }
interface Pending { kind: string; at: number; breach: number; elite: boolean }

const round5 = (n: number): number => Math.max(5, Math.round(n / 5) * 5);

export class Game {
  st: RunState;
  rng: Rng;
  map: GameMap;
  events: GameEvent[] = [];
  enemies: Enemy[] = [];
  runs = new Map<number, TowerRun>();
  shells: Shell[] = [];
  fires: GroundFire[] = [];
  strikes: Strike[] = [];
  eruptions: Eruption[] = [];
  queue: Pending[] = [];
  time = 0;
  waveTime = 0;
  spawned = 0;
  total = 0;
  boss: Enemy | null = null;
  buttonUsed = false;
  leakedThisWave = 0;
  private nextEnemy = 1;
  private stats = new Map<number, TowerStats>();
  private tmp = { x: 0, z: 0, heading: 0 };

  constructor(state: RunState) {
    this.st = state;
    this.rng = new Rng(0);
    this.rng.state = state.rng;
    this.map = new GameMap(state.sectors);
    for (const t of state.towers) this.runs.set(t.id, makeRun(t));
  }

  static create(o: NewRun): Game {
    const rng = new Rng(o.seed);
    const c = COMMANDERS[o.commander]!;
    const hp = o.threat >= 5 ? 10 : 20;
    const pool = ORDER_IDS.filter((id) => {
      const def = ORDERS[id]!;
      if (def.tower && c.kit.includes(def.tower)) return false;
      return !def.locked || o.unlocked.includes(def.tower!);
    });
    const base: Sector = { cx: 0, cz: 0, dir: 0, mirror: false, shape: 'base', trait: 'plain', seed: rng.int(2 ** 31), parent: -1, parentExit: 0 };
    const state: RunState = {
      version: 1, seed: o.seed, rng: rng.state, world: o.world, commander: o.commander, threat: o.threat,
      wave: 1, phase: 'build', endless: false,
      credits: Math.round(c.credits * (o.threat >= 2 ? 0.75 : 1)), hp, maxHp: hp,
      sectors: [base], towers: [], nextId: 1,
      blueprints: [...c.kit, 'drill'], orders: [], pool, choices: [], extraOrders: 0, rerolls: 0, options: [],
      plan: { n: 1, groups: [], boss: null, blizzard: false },
      charge: 0, charges: 1, firstBuilt: false,
      stats: { kills: 0, reactions: 0, leaks: 0, earned: 0, built: 0, time: 0, perfect: 0, intel: 0 }, paid: 0,
    };
    const g = new Game(state);
    // The first sector is always a detour, so the opening has a good pocket to build in.
    g.map.add({ cx: 0, cz: -1, dir: 0, mirror: g.rng.chance(0.5), shape: 'detour', trait: 'plain', seed: g.rng.int(2 ** 31), parent: 0, parentExit: 0 });
    state.plan = g.makePlan(1);
    g.sync();
    return g;
  }

  /** Copy for the save. Call it outside a wave. */
  save(): RunState { this.sync(); return structuredClone(this.st); }
  private sync(): void { this.st.rng = this.rng.state; }

  has(id: string): boolean { return this.st.orders.includes(id); }
  get commander() { return COMMANDERS[this.st.commander]!; }
  get world() { return WORLDS[this.st.world]!; }
  hpScale(wave: number): number {
    return this.world.hp * (1 + 0.1 * (wave - 1)) * Math.pow(1.118, wave - 1) * (this.st.threat >= 3 ? 1.2 : 1);
  }

  // ------------------------------------------------------------------ commands

  towerAt(x: number, z: number): Tower | undefined { return this.st.towers.find((t) => t.x === x && t.z === z); }

  buildCost(type: string): number {
    const cost = TOWERS[type]!.cost;
    return this.has('fieldkit') && !this.st.firstBuilt ? round5(cost / 2) : cost;
  }

  canPlace(type: string, x: number, z: number): boolean {
    const c = this.map.get(x, z);
    if (!c || c.kind !== 'build' || this.towerAt(x, z)) return false;
    return type !== 'drill' || c.ore;
  }

  build(type: string, x: number, z: number): Tower | false {
    if (this.over || !this.st.blueprints.includes(type) || !this.canPlace(type, x, z)) return false;
    const cost = this.buildCost(type);
    if (this.st.credits < cost) return false;
    this.st.credits -= cost;
    this.st.firstBuilt = true;
    this.st.stats.built++;
    const t: Tower = { id: this.st.nextId++, type, x, z, level: 0, specs: [], mode: 'first', spent: cost, damage: 0, kills: 0 };
    this.st.towers.push(t);
    this.runs.set(t.id, makeRun(t));
    this.dirty();
    this.events.push({ t: 'build', tower: t });
    return t;
  }

  upgradeCost(t: Tower): number {
    const next = LEVELS[Math.min(3, t.level + 1)]!;
    return round5(TOWERS[t.type]!.cost * next.cost * (this.st.commander === 'engineer' ? 0.75 : 1));
  }

  upgrade(id: number): boolean {
    const t = this.find(id);
    if (!t || this.over || t.level >= 2) return false;
    const cost = this.upgradeCost(t);
    if (this.st.credits < cost) return false;
    this.st.credits -= cost; t.spent += cost; t.level++;
    this.dirty();
    this.events.push({ t: 'upgrade', tower: t });
    return true;
  }

  canSpec(t: Tower, s: Spec): boolean {
    if (t.level < 2 || t.specs.includes(s)) return false;
    return t.specs.length === 0 || this.has('dualspec');
  }

  specialise(id: number, s: Spec): boolean {
    const t = this.find(id);
    if (!t || this.over || !this.canSpec(t, s)) return false;
    const cost = this.upgradeCost(t);
    if (this.st.credits < cost) return false;
    this.st.credits -= cost; t.spent += cost; t.level = 3; t.specs.push(s);
    this.dirty();
    this.events.push({ t: 'spec', tower: t });
    return true;
  }

  sellValue(t: Tower): number { return Math.floor(t.spent * (this.has('salvage') ? 1 : 0.7)); }

  sell(id: number): boolean {
    const t = this.find(id);
    if (!t || this.over) return false;
    this.st.credits += this.sellValue(t);
    this.st.towers.splice(this.st.towers.indexOf(t), 1);
    this.runs.delete(id);
    this.dirty();
    this.events.push({ t: 'sell', tower: t });
    return true;
  }

  setMode(id: number, mode: TargetMode): void { const t = this.find(id); if (t) t.mode = mode; }

  pickOrder(id: string | null): boolean {
    if (this.st.phase !== 'order') return false;
    if (id === null) this.st.credits += this.skipValue();
    else {
      if (!this.st.choices.includes(id)) return false;
      const o = ORDERS[id]!;
      if (o.tower) this.st.blueprints.push(o.tower);
      else if (id === 'grant') this.st.credits += 150;
      else if (id === 'repair') this.st.hp = Math.min(this.st.maxHp, this.st.hp + 6);
      else this.st.orders.push(id);
      if (!o.once) this.st.pool = this.st.pool.filter((p) => p !== id);
    }
    this.st.rerolls = 0;
    this.dirty();
    if (this.st.extraOrders > 0) { this.st.extraOrders--; this.rollOrders(); }
    else if (this.st.sectors.length - 2 < this.st.wave - 1) this.toSector();
    else this.toBuild();
    return true;
  }
  skipValue(): number { return 30 + this.st.wave * 4; }
  rerollCost(): number { return 15 + 20 * this.st.rerolls; }
  reroll(): boolean {
    const cost = this.rerollCost();
    if (this.st.phase !== 'order' || this.st.credits < cost) return false;
    this.st.credits -= cost; this.st.rerolls++;
    this.rollOrders();
    return true;
  }

  pickSector(i: number): boolean {
    const o = this.st.options[i];
    if (this.st.phase !== 'sector' || !o) return false;
    const { length: _l, exits: _e, bonus, ...sector } = o;
    this.map.add(sector);
    this.st.credits += bonus; this.st.stats.earned += bonus;
    this.st.options = [];
    this.events.push({ t: 'sector', index: this.map.sectors.length - 1 });
    if (sector.trait === 'wreck') this.rollOrders(); else this.toBuild();
    return true;
  }

  startWave(): boolean {
    if (this.st.phase !== 'build') return false;
    this.st.phase = 'wave';
    this.waveTime = 0; this.spawned = 0; this.leakedThisWave = 0; this.buttonUsed = false; this.boss = null;
    this.queue = [];
    for (const gr of this.st.plan.groups) {
      for (let i = 0; i < gr.count; i++) this.queue.push({ kind: gr.kind, at: gr.delay + i * gr.gap, breach: gr.breach, elite: i < gr.elite });
    }
    this.queue.sort((a, b) => a.at - b.at);
    this.total = this.queue.length;
    this.eruptIn = 6;
    // Nothing live may carry over between waves: a loaded save has to play out the same way.
    for (const t of this.st.towers) this.runs.set(t.id, Object.assign(this.runs.get(t.id)!, makeRun(t), { age: this.runs.get(t.id)!.age }));
    this.dirty();
    this.events.push({ t: 'wavestart' });
    return true;
  }

  abilityReady(): boolean { return this.st.phase === 'wave' && this.st.charges > 0; }

  ability(x: number, z: number): boolean {
    if (!this.abilityReady()) return false;
    const a = this.commander.ability;
    this.st.charges--;
    this.events.push({ t: 'ability', id: a.id, x, z, r: a.radius });
    if (a.id === 'strike') {
      this.strikes.push({ x, z, t: 0.9 });
      this.events.push({ t: 'warn', x, z, r: a.radius, time: 0.9, kind: 'strike' });
    } else if (a.id === 'overdrive') {
      for (const r of this.runs.values()) if (Math.hypot(r.t.x - x, r.t.z - z) <= a.radius) { r.boost = 8; r.jam = 0; }
    } else {
      for (const e of this.enemies) if (!e.dead && Math.hypot(e.x - x, e.z - z) <= a.radius) {
        e.stun = Math.max(e.stun, e.boss ? 1.5 : 4);
        this.shock(e, 5, null);
      }
    }
    return true;
  }

  goEndless(): boolean {
    if (this.st.phase !== 'won') return false;
    this.st.endless = true; this.st.wave++; this.st.plan = this.makePlan(this.st.wave);
    this.st.firstBuilt = false;
    this.rollOrders();
    return true;
  }

  get over(): boolean { return this.st.phase === 'won' || this.st.phase === 'lost'; }
  private find(id: number): Tower | undefined { return this.st.towers.find((t) => t.id === id); }

  // ------------------------------------------------------------- between waves

  private rollOrders(): void {
    const st = this.st;
    const able = st.pool.filter((id) => { const n = ORDERS[id]!.needs; return !n || n.some((t) => st.blueprints.includes(t)); });
    const out: string[] = [];
    const prints = able.filter((id) => ORDERS[id]!.tower);
    // Early drafts always hold a blueprint, so no run stays on two towers for long.
    if (prints.length && st.blueprints.length < 6) out.push(this.rng.weighted(prints, (id) => RARITY_WEIGHT[ORDERS[id]!.rarity]));
    while (out.length < 3 && out.length < able.length) {
      const rest = able.filter((id) => !out.includes(id));
      out.push(this.rng.weighted(rest, (id) => RARITY_WEIGHT[ORDERS[id]!.rarity] * (ORDERS[id]!.rarity === 'common' ? 1 : 1 + st.wave * 0.05)));
    }
    st.choices = this.rng.shuffle(out);
    st.phase = 'order';
    this.sync();
  }

  private toSector(): void {
    this.st.choices = [];
    this.st.options = this.map.options(this.rng, this.st.wave, MAX_BREACHES);
    if (this.st.options.length) this.st.phase = 'sector'; else this.toBuild();
    this.sync();
  }
  private toBuild(): void {
    this.st.choices = []; this.st.options = [];
    // Breaches may have changed, so groups are dealt out again.
    this.st.plan.groups.forEach((g, i) => { g.breach = i % this.map.routes.length; });
    this.st.phase = 'build';
    this.sync();
  }

  makePlan(n: number): WavePlan {
    const rng = this.rng;
    const isBoss = n % 10 === 0;
    let budget = 7 + 2.9 * (n - 1) + 0.2 * (n - 1) ** 2;
    if (isBoss) budget *= this.st.threat >= 4 ? 0.95 : 0.6;
    const open = ENEMY_IDS.filter((id) => ENEMIES[id]!.from <= n);
    const fresh = open.filter((id) => ENEMIES[id]!.from === n);
    const kinds: string[] = [...fresh];
    const want = Math.min(open.length, n < 3 ? 1 : n < 8 ? 2 + rng.int(2) : 3 + rng.int(2));
    while (kinds.length < want) {
      const k = rng.weighted(open.filter((id) => !kinds.includes(id)), (id) => (id === 'scarab' ? 3 : 1 + ENEMIES[id]!.from * 0.12));
      kinds.push(k);
    }
    const breaches = this.map.routes.length;
    const shares = kinds.map(() => rng.range(0.6, 1.4));
    const sum = shares.reduce((a, b) => a + b, 0);
    const order = rng.shuffle(kinds.map((_, i) => i));
    const groups: WaveGroup[] = [];
    let delay = 0;
    order.forEach((i, slot) => {
      const def = ENEMIES[kinds[i]!]!;
      const count = Math.max(1, Math.min(60, Math.round((budget * shares[i]!) / sum / def.budget)));
      const gap = Math.max(0.16, (def.gap ?? 0.85) * Math.max(0.45, 1 - n * 0.022));
      const parts = count > 5 && breaches > 1 ? 2 : 1;
      for (let p = 0; p < parts; p++) {
        const c = Math.floor(count / parts) + (p < count % parts ? 1 : 0);
        const elite = this.st.threat >= 1 && n >= 4 ? Math.floor(c * 0.1 + rng.next() * 0.6) : 0;
        groups.push({ kind: def.id, count: c, gap, delay, breach: (slot + p) % breaches, elite });
      }
      delay += Math.min(9, 3 + count * gap * 0.55);
    });
    let boss: string | null = null;
    if (isBoss) {
      boss = n === 10 ? 'ram' : n === FINAL_WAVE ? this.world.boss : rng.pick(['ram', 'colossus', 'weaver', 'carrier']);
      groups.push({ kind: boss, count: 1, gap: 1, delay: 5, breach: 0, elite: 0 });
    }
    return { n, groups, boss, blizzard: this.st.world === 'ice' && n % 3 === 0 };
  }

  private endWave(): void {
    const st = this.st;
    if (this.leakedThisWave === 0) {
      st.stats.perfect++;
      if (this.has('medal')) st.hp = Math.min(st.maxHp, st.hp + 1);
    }
    let pay = 30 + st.wave * 5;
    for (const t of st.towers) if (t.type === 'drill') {
      const n = Math.round(this.statsOf(t).income);
      pay += n;
      if (t.specs.includes('b')) st.stats.intel++;
      this.events.push({ t: 'credits', amount: n, x: t.x, y: 1, z: t.z });
    }
    this.earn(pay);
    this.shells = []; this.fires = []; this.strikes = []; this.eruptions = [];
    for (const r of this.runs.values()) { r.active = false; r.drones = []; r.jam = 0; r.boost = 0; r.heat = 0; }
    this.events.push({ t: 'waveend' });
    if (st.wave === FINAL_WAVE && !st.endless) { st.phase = 'won'; this.events.push({ t: 'won' }); this.sync(); return; }
    st.wave++;
    st.firstBuilt = false;
    st.plan = this.makePlan(st.wave);
    this.dirty();
    this.rollOrders();
  }

  earn(n: number): void { this.st.credits += n; this.st.stats.earned += n; }

  // ------------------------------------------------------------- tower numbers

  dirty(): void { this.stats.clear(); this.events.push({ t: 'dirty' }); }

  neighbours(t: { x: number; z: number }): Tower[] {
    return this.st.towers.filter((o) => (o.x !== t.x || o.z !== t.z) && Math.abs(o.x - t.x) <= 1 && Math.abs(o.z - t.z) <= 1);
  }

  statsOf(t: Tower): TowerStats {
    const hit = this.stats.get(t.id);
    if (hit) return hit;
    const s = this.computeStats(t);
    this.stats.set(t.id, s);
    return s;
  }

  computeStats(t: Pick<Tower, 'type' | 'x' | 'z' | 'level' | 'specs'>): TowerStats {
    const def = TOWERS[t.type]!;
    const lv = LEVELS[t.level]!;
    const cell: Cell | undefined = this.map.get(t.x, t.z);
    const near = this.neighbours(t);
    const has = (s: Spec): boolean => t.specs.includes(s);
    let damage = def.damage * lv.damage, rate = def.rate, range = def.range * lv.range, splash = def.splash ?? 0;
    const h = cell?.h ?? 0;
    range *= 1 + 0.12 * h;
    if (this.has('heights')) damage *= 1 + 0.18 * h;
    if (cell?.field) rate *= 1.25;
    if (this.has('loner') && near.length === 0) damage *= 1.4;
    if (this.has('phalanx')) rate *= 1 + 0.07 * new Set(near.filter((o) => o.type !== t.type).map((o) => o.type)).size;
    if (t.type === 'post') return { damage: def.damage * [1, 1.5, 2, 2.4][t.level]!, rate: 0, range: def.range, minRange: 0, splash: 0, chain: 0, count: 0, income: 0 };
    let aura = 0;
    for (const o of near) if (o.type === 'post') {
      aura = Math.max(aura, TOWERS.post!.damage * [1, 1.5, 2, 2.4][o.level]!);
      if (o.specs.includes('a')) range *= 1.25;
      if (o.specs.includes('b')) rate *= 1.25;
    }
    damage *= 1 + aura;
    if (t.type === 'flamer' && has('b')) range *= 1.45;
    if (t.type === 'mortar' && has('b')) damage *= 2;
    if (t.type === 'mortar' && has('a')) damage *= 0.5;
    if (this.has('bigshell')) splash *= 1.3;
    if (this.st.commander === 'gunner') splash *= 1.2;
    if (this.st.plan.blizzard) range *= 0.85;
    return {
      damage, rate, range, minRange: def.minRange ?? 0, splash,
      chain: (def.chain ?? 0) + t.level + (has('a') && t.type === 'tesla' ? 5 : 0),
      count: (def.count ?? 0) * (has('a') && t.type === 'hive' ? 2 : 1),
      income: (def.income ?? 0) * [1, 1.6, 2.4, 3.2][t.level]! * (has('a') ? 1.6 : 1),
    };
  }

  // ------------------------------------------------------------------- damage

  hit(e: Enemy, amount: number, type: DamageType, src: TowerRun | null, heavy = false): void {
    if (e.dead || e.hidden > 0) return;
    if (src) e.hitBy |= 1 << TOWER_IDS.indexOf(src.t.type);
    if (e.brittle && e.chill > 5) amount *= 1.3;
    if (this.has('crossfire') && bits(e.hitBy) >= 3) amount *= 1.25;
    const route = this.map.routes[e.route]!;
    if (!e.fly && this.has('lastline') && route.length - e.s <= 10) amount *= 1.4;
    if (!e.fly && this.has('forward') && e.s <= 12) amount *= 1.4;
    if (heavy && e.freeze > 0) {
      amount *= 2.5; e.freeze = 0; e.chill = 15;
      this.react('shatter', e, 0.9);
    }
    const before = e.hp + e.shield;
    const shielded = e.shield > 0;
    if (shielded) {
      const m = type === 'energy' ? 2 : type === 'kinetic' || type === 'explosive' ? 0.5 : 1;
      const d = amount * m;
      if (d <= e.shield) { e.shield -= d; amount = 0; } else { amount = (d - e.shield) / m; e.shield = 0; }
    }
    if (amount > 0 && (type === 'kinetic' || type === 'explosive')) amount = Math.max(amount * 0.25, amount - e.armor);
    e.hp -= amount;
    if (this.has('execute') && !e.boss && e.hp < e.maxHp * 0.1) e.hp = 0;
    const dealt = Math.max(0, before - Math.max(0, e.hp) - e.shield);
    if (src) src.t.damage += dealt;
    e.lastHit = this.time;
    this.events.push({ t: 'hit', enemy: e, amount: dealt, type, shielded, heavy });
    if (e.hp <= 0) this.kill(e, type, src);
  }

  private kill(e: Enemy, type: DamageType, src: TowerRun | null): void {
    e.dead = true; e.hp = 0;
    const st = this.st;
    st.stats.kills++;
    if (src) src.t.kills++;
    this.earn(e.bounty);
    if (this.has('supply') && st.stats.kills % 10 === 0) {
      this.earn(12); this.events.push({ t: 'credits', amount: 12, x: e.x, y: e.y + 0.6, z: e.z });
    }
    this.events.push({ t: 'death', enemy: e, type });
    if (e.kind === 'brood') for (let i = 0; i < 6; i++) this.spawn('mite', e.route, false, e.s - 0.5 + i * 0.18);
    if (this.has('wildfire') && e.burnT > 0) for (const o of this.near(e.x, e.z, 1.3)) this.burn(o, e.burn, 3, e.burnSrc);
    if (this.has('icebreak') && e.freeze > 0) this.explode(e.x, e.z, 1.2, e.maxHp * 0.2, 'cold', src, 'frost', e.y);
  }

  explode(x: number, z: number, r: number, damage: number, type: DamageType, src: TowerRun | null, kind: Extract<GameEvent, { t: 'boom' }>['kind'], y = 0.2, heavy = false, air = false): Enemy[] {
    this.events.push({ t: 'boom', x, y, z, r, kind });
    const list = this.near(x, z, r).filter((e) => air || !e.fly || kind === 'plasma' || kind === 'strike');
    for (const e of list) {
      const d = Math.hypot(e.x - x, e.z - z) / r;
      this.hit(e, damage * (1 - 0.4 * Math.min(1, d)), type, src, heavy);
      if (type === 'explosive' && this.st.world === 'moon' && !e.dead && !e.boss && e.pullCd <= 0) this.push(e, 0.4, 0.5);
    }
    return list;
  }

  /** Moves an enemy back along the road. */
  push(e: Enemy, cells: number, cooldown: number): void { e.pull += cells * e.grip; e.pullCd = cooldown; e.grip *= 0.82; }
  stun(e: Enemy, time: number): void { e.stun = Math.max(e.stun, time * e.grip); e.grip *= 0.9; }

  near(x: number, z: number, r: number): Enemy[] {
    const out: Enemy[] = [];
    for (const e of this.enemies) if (!e.dead && e.hidden <= 0 && (e.x - x) ** 2 + (e.z - z) ** 2 <= r * r) out.push(e);
    return out;
  }

  // ------------------------------------------------------ statuses and reactions

  private power(src: TowerRun | null, e: Enemy): number {
    const lv = src ? LEVELS[src.t.level]!.damage : 2;
    let p = 13 * lv + e.maxHp * (e.boss ? 0.008 : 0.05);
    if (this.st.commander === 'physicist') p *= 1.4;
    if (this.has('chainreact')) p *= 1.4;
    return p;
  }
  private react(kind: ReactionId, e: Enemy, r: number): void {
    this.st.stats.reactions++;
    e.reactCd = this.has('chainreact') ? 0.6 : 1.8;
    this.events.push({ t: 'react', kind, x: e.x, y: e.y + 0.4, z: e.z, r });
  }

  chill(e: Enemy, amount: number, src: TowerRun | null, spread = false): void {
    if (e.dead || e.freeze > 0) return;
    e.chill = Math.min(100, e.chill + amount * (e.boss ? 0.4 : 1));
    if (src?.t.specs.includes('b')) e.brittle = true;
    if (e.burnT > 0 && e.chill >= REACT_CHILL && e.reactCd <= 0) { this.thermal(e, src); return; }
    if (e.chill >= 100 && e.freezeCd <= 0) {
      const long = src?.t.specs.includes('a') ?? false;
      e.freeze = (e.boss ? 0.5 : 1.4) * (long ? 2 : 1);
      e.freezeCd = e.freeze + 2.5;
      this.events.push({ t: 'freeze', enemy: e });
      if (long && !spread) for (const o of this.near(e.x, e.z, 1.1)) if (o !== e) this.chill(o, 45, src, true);
    }
  }
  burn(e: Enemy, dps: number, time: number, src: TowerRun | null): void {
    if (e.dead) return;
    e.burn = Math.max(e.burnT > 0 ? e.burn : 0, dps); e.burnT = Math.max(e.burnT, time); e.burnSrc = src;
    if (e.reactCd > 0) return;
    if (e.chill >= REACT_CHILL) this.thermal(e, src);
    else if (e.shock > 0) this.plasma(e, src);
  }
  shock(e: Enemy, time: number, src: TowerRun | null): void {
    if (e.dead) return;
    e.shock = Math.max(e.shock, time);
    if (e.reactCd > 0) return;
    if (e.burnT > 0) this.plasma(e, src);
    else if (e.chill >= REACT_CHILL) this.conduct(e, src);
  }
  private thermal(e: Enemy, src: TowerRun | null): void {
    this.react('thermal', e, 0.8);
    e.chill = 0; e.burnT = 0; e.freeze = 0; e.armor *= 0.5;
    this.hit(e, this.power(src, e) * 1.7, 'fire', src);
  }
  private plasma(e: Enemy, src: TowerRun | null): void {
    const p = this.power(src, e);
    this.react('plasma', e, 1.25);
    e.shock = 0;
    this.explode(e.x, e.z, 1.25, p * 1.1, 'energy', src, 'plasma', e.y + 0.2);
  }
  private conduct(e: Enemy, src: TowerRun | null): void {
    const p = this.power(src, e);
    this.react('conduct', e, 2);
    e.shock = 0; e.chill *= 0.6;
    const targets = this.near(e.x, e.z, 2.2).filter((o) => o !== e).slice(0, 3);
    for (const o of [e, ...targets]) { this.hit(o, p * 0.8, 'energy', src); if (o !== e && !o.dead) o.chill = Math.min(99, o.chill + 30); }
    if (src) for (const o of targets) this.events.push({ t: 'chain', tower: src, points: [{ x: e.x, y: e.y + 0.3, z: e.z }, { x: o.x, y: o.y + 0.3, z: o.z }], big: false });
  }

  // -------------------------------------------------------------------- step

  step(dt = DT): void {
    this.time += dt;
    for (const r of this.runs.values()) r.age += dt;
    if (this.st.phase !== 'wave') return;
    this.waveTime += dt;
    this.st.stats.time += dt;
    const a = this.commander.ability;
    const cap = this.has('battery') ? 2 : 1;
    if (this.st.charges < cap) {
      this.st.charge += dt * (this.has('resonance') ? 1.4 : 1);
      if (this.st.charge >= a.charge) { this.st.charge = 0; this.st.charges++; }
    }
    while (this.queue.length && this.queue[0]!.at <= this.waveTime) {
      const q = this.queue.shift()!;
      const e = this.spawn(q.kind, q.breach % this.map.routes.length, q.elite, 0);
      this.spawned++;
      if (this.st.plan.blizzard) e.chill = 45;
      if (e.boss) { this.boss = e; this.events.push({ t: 'boss' }); }
    }
    if (this.st.world === 'lava') this.erupt(dt);
    for (const e of this.enemies) e.drag = 1;
    for (const r of this.runs.values()) {
      r.jam = Math.max(0, r.jam - dt);
      r.boost = Math.max(0, r.boost - dt);
      if (r.jam > 0) { r.active = false; r.heat = Math.max(0, r.heat - dt); continue; }
      const s = this.statsOf(r.t);
      let speed = r.boost > 0 ? 2 : 1;
      if (this.has('warmup') && this.waveTime < 12) speed *= 1.5;
      r.cd -= dt * speed;
      BEHAVIORS[r.t.type]?.(this, r, s, dt * speed);
    }
    this.stepShells(dt);
    // Spawns during the loop (mites from a brood) join on the next step.
    const count = this.enemies.length;
    for (let i = 0; i < count; i++) { const e = this.enemies[i]!; if (!e.dead) this.stepEnemy(e, dt); if ((this.st.phase as string) === 'lost') return; }
    this.enemies = this.enemies.filter((e) => !e.dead);
    if (this.boss?.dead) this.boss = null;
    if (!this.queue.length && !this.enemies.length) this.endWave();
  }

  spawn(kind: string, route: number, elite: boolean, s: number): Enemy {
    const def = ENEMIES[kind]!;
    const w = this.st.wave;
    const hp = def.hp * this.hpScale(w) * (elite ? 2.2 : 1);
    const shield = (def.shield ?? 0) * this.hpScale(w);
    const e: Enemy = {
      id: this.nextEnemy++, kind, elite, boss: !!def.boss, fly: !!def.fly || def.job === 'carrier',
      hp, maxHp: hp, shield, maxShield: shield, armor: (def.armor ?? 0) * (1 + 0.14 * (w - 1)),
      speed: def.speed * this.rng.range(0.96, 1.04), route, s: Math.max(0, s), off: def.boss ? 0 : this.rng.range(-0.24, 0.24),
      x: 0, y: 0, z: 0, px: 0, py: 0, pz: 0, heading: 0,
      chill: 0, freeze: 0, freezeCd: 0, burn: 0, burnT: 0, shock: 0, stun: 0, reactCd: 0, hitBy: 0,
      timer: this.rng.range(1.5, 3), phase: 0, hidden: 0, rush: 0, dead: false, age: 0,
      bounty: Math.round(def.bounty * (elite ? 2 : 1)), leak: def.leak, lastHit: -9, pull: 0, pullCd: 0, grip: 1,
      drag: 1, brittle: false, burnSrc: null,
    };
    this.place(e);
    e.px = e.x; e.py = e.y; e.pz = e.z;
    this.enemies.push(e);
    this.events.push({ t: 'spawn', enemy: e });
    return e;
  }

  flies(e: Enemy): boolean { return !!ENEMIES[e.kind]!.fly; }

  private place(e: Enemy): void {
    const r = this.map.routes[e.route]!;
    if (this.flies(e)) {
      e.x = r.air.x + r.air.dx * e.s - r.air.dz * e.off * 3;
      e.z = r.air.z + r.air.dz * e.s + r.air.dx * e.off * 3;
      e.y = 1.7; e.heading = Math.atan2(r.air.dx, r.air.dz);
      return;
    }
    r.at(e.s, e.off, this.tmp);
    e.x = this.tmp.x; e.z = this.tmp.z; e.heading = this.tmp.heading;
    e.y = e.kind === 'carrier' ? 1.5 : 0;
  }

  /** Where a walking enemy will be after `t` seconds. Used by shells to lead the target. */
  predict(e: Enemy, t: number, out: { x: number; z: number; heading: number }): void {
    if (this.flies(e)) { out.x = e.x; out.z = e.z; return; }
    this.map.routes[e.route]!.at(e.s + this.speedOf(e) * t, e.off, out);
  }

  speedOf(e: Enemy): number {
    if (e.freeze > 0 || e.stun > 0) return 0;
    let v = e.speed * e.drag * (1 - (e.boss ? 0.25 : 0.5) * (e.chill / 100));
    if (e.rush > 0) v *= e.boss ? 2.4 : 2.1;
    if (!e.fly) {
      const c = this.map.routes[e.route]!.cells[Math.floor(e.s)];
      if (c && this.map.get(c[0], c[1])?.tar) v *= 0.75;
    }
    return v;
  }

  private stepEnemy(e: Enemy, dt: number): void {
    e.px = e.x; e.py = e.y; e.pz = e.z;
    e.age += dt;
    e.reactCd -= dt; e.freezeCd -= dt; e.pullCd -= dt;
    if (e.freeze > 0) { e.freeze -= dt; if (e.freeze <= 0) { e.chill = 30; this.events.push({ t: 'thaw', enemy: e }); } }
    else e.chill = Math.max(this.st.plan.blizzard ? 25 : 0, e.chill - 9 * dt);
    e.stun = Math.max(0, e.stun - dt);
    e.shock = Math.max(0, e.shock - dt);
    e.rush = Math.max(0, e.rush - dt);
    if (e.burnT > 0) {
      e.burnT -= dt;
      const d = e.burn * dt;
      // Burning skips the hit event: it would fire thirty times a second.
      if (e.shield > 0) e.shield = Math.max(0, e.shield - d); else e.hp -= d;
      if (e.burnSrc) e.burnSrc.t.damage += d;
      if (e.hp <= 0) { this.kill(e, 'fire', e.burnSrc); return; }
    }
    if (e.stun <= 0 && e.freeze <= 0) this.job(e, dt);
    if (e.pull > 0) {
      const d = Math.min(e.pull, 7 * dt);
      e.pull -= d; e.s = Math.max(0, e.s - d);
    } else e.s += this.speedOf(e) * dt;
    this.place(e);
    if (e.hidden > 0) e.hidden -= dt;
    const r = this.map.routes[e.route]!;
    if (e.s >= (this.flies(e) ? r.air.length : r.length)) this.leak(e);
  }

  private leak(e: Enemy): void {
    e.dead = true;
    const st = this.st;
    st.hp = Math.max(0, st.hp - e.leak);
    st.stats.leaks++; this.leakedThisWave++;
    this.events.push({ t: 'leak', enemy: e, amount: e.leak });
    if (this.has('redbutton') && !this.buttonUsed) {
      this.buttonUsed = true;
      this.events.push({ t: 'boom', x: 3, y: 0.5, z: 3, r: 6, kind: 'core' });
      for (const o of this.near(3, 3, 7.5)) if (o.boss) this.hit(o, o.maxHp * 0.1, 'energy', null); else { o.shield = 0; this.hit(o, o.maxHp * 9, 'energy', null); }
    }
    if (st.hp <= 0) { st.phase = 'lost'; this.events.push({ t: 'lost' }); }
  }

  private job(e: Enemy, dt: number): void {
    const job = ENEMIES[e.kind]!.job;
    if (!job) return;
    e.timer -= dt;
    const part = e.hp / e.maxHp;
    switch (job) {
      case 'sprint':
        if (e.timer <= 0) { e.timer = 3.6; e.rush = 1.1; }
        break;
      case 'mender':
        if (e.timer <= 0) {
          e.timer = 2;
          let any = false;
          for (const o of this.near(e.x, e.z, 1.9)) if (o !== e && !o.boss && o.hp < o.maxHp) { o.hp = Math.min(o.maxHp, o.hp + o.maxHp * 0.09); any = true; }
          if (any) this.events.push({ t: 'heal', enemy: e });
        }
        break;
      case 'shielder':
        if (e.timer <= 0) {
          e.timer = 5;
          const amount = 26 * this.hpScale(this.st.wave);
          for (const o of this.near(e.x, e.z, 1.8)) if (!o.boss) { o.maxShield = Math.max(o.maxShield, amount); o.shield = Math.max(o.shield, amount); }
          this.events.push({ t: 'shield', enemy: e });
        }
        break;
      case 'jammer':
        if (e.timer <= 0) { e.timer = 5; this.jam(e, 2.6, 2.5, 1); }
        break;
      case 'ram':
        if (e.phase === 0 && part < 0.5) { e.phase = 1; e.rush = 4; e.chill = 0; this.events.push({ t: 'charge', enemy: e }); }
        break;
      case 'colossus':
        if ((e.phase === 0 && part < 0.66) || (e.phase === 1 && part < 0.33)) {
          e.phase++;
          e.maxShield = e.maxHp * 0.14; e.shield = e.maxShield; e.speed *= 1.12;
          this.jam(e, 4, 3, 99);
          this.events.push({ t: 'bossphase', enemy: e });
        }
        break;
      case 'weaver':
        if (e.timer <= 0) {
          e.timer = 9; e.hidden = 2.4; e.rush = 2.4;
          this.events.push({ t: 'burrow', enemy: e });
          for (let i = 0; i < 4; i++) this.spawn('mite', e.route, false, e.s - i * 0.25);
        }
        if (e.phase === 0 && part < 0.5) {
          e.phase = 1;
          this.spawn('bulwark', e.route, false, e.s + 0.5); this.spawn('mender', e.route, false, e.s - 0.6);
          this.events.push({ t: 'bossphase', enemy: e });
        }
        break;
      case 'carrier':
        if (e.timer <= 0) { e.timer = 6.5; for (let i = 0; i < 2; i++) this.launchWasp(e, i); }
        if (e.phase === 0 && part < 0.5) {
          e.phase = 1;
          for (let i = 0; i < 3; i++) this.spawn('shell', e.route, false, e.s - 0.6 + i * 0.6);
          this.events.push({ t: 'bossphase', enemy: e });
        }
        break;
    }
  }

  /** Wasps from the carrier join the straight flight line at the carrier's distance from the base. */
  private launchWasp(e: Enemy, i: number): void {
    const air = this.map.routes[e.route]!.air;
    const left = Math.hypot(e.x - 3, e.z - 3) - 1.5;
    this.spawn('wasp', e.route, false, Math.max(0, air.length - left - i * 0.4));
  }

  private jam(e: Enemy, r: number, time: number, max: number): void {
    const list = [...this.runs.values()].filter((t) => TOWERS[t.t.type]!.type && Math.hypot(t.t.x - e.x, t.t.z - e.z) <= r)
      .sort((p, q) => Math.hypot(p.t.x - e.x, p.t.z - e.z) - Math.hypot(q.t.x - e.x, q.t.z - e.z)).slice(0, max);
    for (const t of list) { t.jam = Math.max(t.jam, time); this.events.push({ t: 'jam', tower: t, from: { x: e.x, y: e.y + 0.5, z: e.z } }); }
  }

  private eruptIn = 6;
  private erupt(dt: number): void {
    this.eruptIn -= dt;
    if (this.eruptIn <= 0) {
      this.eruptIn = 7;
      for (let i = 0; i < 2 + Math.floor(this.st.wave / 7); i++) {
        const [x, z] = this.rng.pick(this.rng.pick(this.map.routes).cells);
        this.eruptions.push({ x, z, t: 1.6 });
        this.events.push({ t: 'warn', x, z, r: 0.85, time: 1.6, kind: 'erupt' });
      }
    }
    for (const u of this.eruptions) {
      u.t -= dt;
      if (u.t > 0) continue;
      this.events.push({ t: 'boom', x: u.x, y: 0.1, z: u.z, r: 0.85, kind: 'erupt' });
      for (const e of this.near(u.x, u.z, 0.9)) if (!e.fly) { this.hit(e, e.maxHp * (e.boss ? 0.015 : 0.1), 'fire', null); this.burn(e, e.maxHp * (e.boss ? 0.002 : 0.03), 3, null); }
      for (const r of this.runs.values()) if (Math.hypot(r.t.x - u.x, r.t.z - u.z) < 1.1 && r.t.type !== 'drill') { r.jam = Math.max(r.jam, 2); this.events.push({ t: 'jam', tower: r, from: null }); }
    }
    this.eruptions = this.eruptions.filter((u) => u.t > 0);
  }

  private stepShells(dt: number): void {
    const list = this.shells;
    this.shells = [];
    for (const s of list) {
      s.t += dt;
      if (s.t < s.dur) { this.shells.push(s); continue; }
      const siege = s.kind === 'shell' && s.src.t.type === 'mortar' && s.src.t.specs.includes('b');
      const got = this.explode(s.x1, s.z1, s.splash, s.damage, 'explosive', s.src, s.kind === 'dive' ? 'dive' : 'shell', 0.15, s.heavy, s.kind === 'dive');
      if (siege) for (const e of got) this.stun(e, e.boss ? 0.15 : 0.7);
      if (s.kind === 'shell' && s.src.t.specs.includes('a')) for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2 + this.rng.range(0, 1);
        const d = this.rng.range(0.5, 1.1);
        this.shells.push({ id: this.nextEnemy++, kind: 'bomblet', x0: s.x1, y0: 0.2, z0: s.z1, x1: s.x1 + Math.cos(a) * d, z1: s.z1 + Math.sin(a) * d, t: 0, dur: 0.35 + i * 0.05, arc: 0.9, damage: s.damage * 0.9, splash: s.splash * 0.75, src: s.src, heavy: false });
      }
    }
    for (const f of this.fires) { f.t -= dt; for (const e of this.near(f.x, f.z, f.r)) if (!e.fly) this.burn(e, f.dps, 0.8, f.src); }
    this.fires = this.fires.filter((f) => f.t > 0);
    for (const s of this.strikes) {
      s.t -= dt;
      if (s.t > 0) continue;
      const r = this.commander.ability.radius * (this.has('bigshell') ? 1.15 : 1);
      for (const e of this.explode(s.x, s.z, r, 75 * this.hpScale(this.st.wave), 'explosive', null, 'strike', 0.2, true, true)) e.stun = Math.max(e.stun, e.boss ? 0.3 : 1);
    }
    this.strikes = this.strikes.filter((s) => s.t > 0);
  }

  newId(): number { return this.nextEnemy++; }
}

function makeRun(t: Tower): TowerRun {
  return { t, cd: 0, aim: Math.PI, aimPitch: 0, jam: 0, heat: 0, shots: 0, target: 0, boost: 0, active: false, age: 0, drones: [] };
}
function bits(n: number): number { let c = 0; while (n) { c += n & 1; n >>= 1; } return c; }

export { SHAPES };
