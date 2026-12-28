import { DT, FINAL_WAVE, Game } from './sim/game.ts';
import type { RunState, Spec, TargetMode } from './sim/types.ts';
import { COMMANDER_IDS, MAX_THREAT } from './sim/content/commanders.ts';
import { TOWERS } from './sim/content/towers.ts';
import { WORLD_IDS } from './sim/content/worlds.ts';
import { View } from './render/view.ts';
import { Audio } from './audio/audio.ts';
import { Hud } from './ui/hud.ts';
import { Screens } from './ui/screens.ts';
import { isTouch } from './ui/dom.ts';
import { Stats, statsLang, summary } from './stats.ts';
import { setLang, T, type Lang } from './i18n/index.ts';
import { clearRun, commanderOpen, loadMeta, loadRun, loadSettings, saveMeta, saveRun, saveSettings, type Meta, type Settings } from './save.ts';

const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

/** Intel for a run so far. Paid once: `paid` in the run keeps count. */
export function intelFor(st: RunState, cleared: number): number {
  return Math.round(cleared * (1 + 0.2 * st.threat)) + (cleared >= 10 ? 5 : 0) + (cleared >= FINAL_WAVE ? 25 + 10 * st.threat : 0) + st.stats.intel;
}

export class App {
  view: View; audio = new Audio(); meta: Meta = loadMeta(); settings: Settings = loadSettings(); portraits: Record<string, string>;
  game: Game | null = null; mode: 'title' | 'run' = 'title';
  /** The fight stands still, but the player still looks around, builds and upgrades. */
  paused = false;
  /** The menu of a run is open. Nothing moves behind it. */
  inMenu = false;
  placing: string | null = null; aiming = false; selected: number | null = null;
  hud: Hud; screens: Screens; stats!: Stats;
  private ghost: { x: number; z: number } | null = null; private mouse = { x: -1, y: -1, over: false };
  private acc = 0; private last = 0; private phaseKey = ''; private openIn = -1; private endIn = -1; private saveIn = -1; private leaks = new Map<string, number>(); private broken = false; private keys = new Set<string>(); private foeCheck = 0;

  constructor(canvas: HTMLCanvasElement, ui: HTMLElement, portraits: Record<string, string>) {
    this.portraits = portraits; setLang(this.settings.lang);
    this.hud = new Hud(this, ui); this.screens = new Screens(this, ui);
    this.view = new View(canvas, { text: (k, x, y, z, l) => this.hud.say(k, x, y, z, l), hurt: () => {} });
    this.view.setQuality(this.settings.quality); this.applySettings(false);
    this.input(canvas); this.toTitle();
  }
  /** `step` hears how many shaders are ready. */
  async start(step?: (done: number, all: number) => void): Promise<void> { await this.view.warm(step); this.stats = new Stats(this); this.audio.score.fetch('menu').catch(() => {}); requestAnimationFrame((t) => { this.last = t; this.tick(t); }); }

  // -------------------------------------------------------------------- modes

  toTitle(): void {
    this.flushSave(); this.mode = 'title'; this.paused = this.inMenu = false; this.cancel(); this.hud.hide(); this.phaseKey = ''; this.openIn = this.endIn = -1;
    this.game = this.demo(); this.view.load(this.game); this.view.title = true; this.audio.mood = 0; this.screens.title();
  }
  /** The fight behind the title: a small strong base that never falls. */
  private demo(): Game {
    const world = [...WORLD_IDS].reverse().find((w) => this.meta.best[w]) ?? 'moon', g = Game.create({ seed: 1077, world, commander: 'gunner', threat: 0, unlocked: [] });
    g.st.blueprints = Object.keys(TOWERS); g.st.credits = 1e6;
    const near = [...g.map.cells.values()].filter((c) => c.kind === 'build' && c.z > -6 && [...g.map.cells.values()].some((r) => r.kind === 'road' && Math.abs(r.x - c.x) + Math.abs(r.z - c.z) === 1)).sort((a, b) => Math.hypot(a.x - 3, a.z - 1) - Math.hypot(b.x - 3, b.z - 1));
    ['gun', 'tesla', 'mortar', 'flamer', 'rail', 'cryo', 'laser', 'gun', 'mortar'].forEach((t, i) => { const c = near[i * 2 % near.length]; const b = c && g.build(t, c.x, c.z); if (b) { g.upgrade(b.id); g.upgrade(b.id); } });
    g.st.wave = 7; this.demoWave(g); g.events = []; return g;
  }
  private demoWave(g: Game): void { g.st.choices = []; g.st.wave = 7; g.st.plan = g.makePlan(7); g.st.phase = 'build'; g.st.hp = g.st.maxHp; g.startWave(); }

  newRun(o: { commander: string; world: string; threat: number }): void {
    const old = loadRun(); if (old) { this.stats.event('run_end', { result: 'replaced', ...summary(old), wave: old.wave, world: old.world, commander: old.commander, threat: old.threat }); this.meta.intel += Math.max(0, intelFor(old, old.wave - 1) - (old.paid ?? 0)); clearRun(); }
    this.meta.runs++; this.saveMeta();
    this.begin(Game.create({ ...o, seed: Math.floor(Math.random() * 2 ** 31), unlocked: this.meta.unlocked }));
    this.stats.event('run_start', { run: this.meta.runs });
  }
  resume(): void { const s = loadRun(); if (s) { this.begin(new Game(s)); this.stats.event('run_resume'); } else this.screens.title(); }
  private begin(g: Game): void {
    this.game = g; this.mode = 'run'; this.paused = this.inMenu = false; this.view.title = false; this.leaks.clear(); this.screens.close(); this.view.load(g); this.hud.load(); this.phaseKey = ''; this.acc = 0; this.endIn = -1; g.events = []; this.stats.begin(g.st);
    if (g.st.wave === 1 && !g.st.towers.length) { const w = T.worlds[g.st.world]!; this.hud.banner(w.name, w.rule); this.hud.hint('build', isTouch() ? T.hint.buildTouch : T.hint.build); }
    this.changed();
  }
  endless(): void { const g = this.game!; if (g.goEndless()) { this.screens.close(); this.hud.root.classList.remove('off'); this.changed(); } }

  /** Ends the run, pays intel once and shows the result. */
  finish(won: boolean, quit = false): void {
    const g = this.game!, st = g.st, m = this.meta, cleared = won ? st.wave : st.wave - 1, news: string[] = [];
    const by = [...this.leaks].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'none';
    this.stats.event('run_end', { result: quit ? 'quit' : won ? 'won' : 'lost', by, minutes: Math.round(st.stats.time / 60), ...summary(st) }); if (won) this.stats.event('run_won');
    const intel = Math.max(0, intelFor(st, cleared) - (st.paid ?? 0)); st.paid = (st.paid ?? 0) + intel; clearRun(); this.saveIn = -1; m.intel += intel;
    const closed = COMMANDER_IDS.filter((c) => !commanderOpen(m, c)), record = cleared > (m.best[st.world] ?? 0); if (record) m.best[st.world] = cleared;
    if (won) {
      const had = m.wins[st.world] ?? 0; if (st.threat + 1 > had) { m.wins[st.world] = st.threat + 1; if (st.threat < MAX_THREAT) news.push(T.result.threat(st.threat + 1)); }
      const next = WORLD_IDS[WORLD_IDS.indexOf(st.world) + 1]; if (had === 0 && next) news.push(T.result.planet(T.worlds[next]!.name)); for (const c of closed) if (commanderOpen(m, c)) news.unshift(T.result.commander(T.commanders[c]!.name));
    }
    this.saveMeta(); this.cancel(); this.paused = this.inMenu = false; this.hud.root.classList.add('off'); this.audio.mood = 0;
    this.screens.result({ won, quit, state: st, cleared, intel, news, record, tip: quit ? T.result.quitTip : this.screens.lossTip(this.leaks) });
  }

  // --------------------------------------------------------------------- save

  saveMeta(): void { saveMeta(this.meta); }
  reloadMeta(): void { this.meta = loadMeta(); }
  saveSoon(): void { this.saveIn = 0.4; }
  private flushSave(): void { this.saveIn = -1; const g = this.game; if (this.broken || this.mode !== 'run' || !g || g.over || g.st.phase === 'wave') return; saveRun(g.save()); }
  applySettings(store = true): void { const s = this.settings; this.audio.setVolume(s.sfx, s.music); this.view.shake = s.shake; this.view.flashes = s.flashes; document.documentElement.style.setProperty('--u', String(s.text)); if (store) saveSettings(s); }
  setLang(l: Lang): void { this.settings.lang = l; setLang(l); saveSettings(this.settings); statsLang(); this.hud.relabel(); }
  setSpeed(n: number): void { if (this.paused) this.setPaused(false); this.settings.speed = n; saveSettings(this.settings); this.audio.ui('select'); }

  // ----------------------------------------------------------------- commands

  /** Stops and continues the fight. Between waves nothing moves, so there is nothing to stop. */
  togglePause(): void { if (this.mode !== 'run' || this.screens.open || this.game!.st.phase !== 'wave') return; this.setPaused(!this.paused); this.audio.ui(this.paused ? 'open' : 'close'); }
  private setPaused(on: boolean): void { this.paused = on; this.audio.setDuck(on); }
  openMenu(): void { if (this.mode !== 'run' || this.screens.open === 'result' || this.screens.open === 'error' || this.endIn >= 0) return; this.flushSave(); this.cancel(); this.inMenu = true; this.audio.ui('open'); this.screens.menu(); }
  closeMenu(): void { this.paused = this.inMenu = false; this.audio.ui('close'); this.screens.close(); this.phaseKey = ''; this.changed(0.05); }
  startWave(): void { const g = this.game!; if (this.screens.open || g.st.phase !== 'build') return; if (!g.st.towers.some((t) => t.type !== 'drill' && t.type !== 'post')) { this.audio.ui('deny'); this.stats.refused('no_tower'); this.hud.banner(T.banner.needTower, T.banner.needTowerSub); return; } this.flushSave(); this.cancel(); g.startWave(); }
  pickTower(id: string): boolean {
    const g = this.game!; if (this.screens.open || !g.st.blueprints.includes(id)) return false;
    if (g.st.credits < g.buildCost(id)) { this.audio.ui('deny'); this.stats.refused('credits', id); this.hud.denyBar(id); this.hud.towerTip(id); return false; }
    this.cancel(); this.placing = id; this.audio.ui('select'); this.hud.towerTip(id); if (!isTouch() && this.mouse.over) this.hoverAt(this.mouse.x, this.mouse.y); return true;
  }
  hoverAt(px: number, py: number): void { const p = this.view.pick(px, py); this.ghost = p && this.game!.map.get(p.cx, p.cz) ? { x: p.cx, z: p.cz } : null; }
  /** Builds on the highlighted cell. */
  placeHere(drop = false): void {
    const g = this.game!, id = this.placing, c = this.ghost; if (!id) return;
    if (c && g.build(id, c.x, c.z)) { this.saveSoon(); if (drop || isTouch() || g.st.credits < g.buildCost(id)) this.cancel(); else this.ghost = null; return; }
    this.audio.ui('deny'); this.stats.refused(id === 'drill' && c ? 'ore' : 'cell', id); if (id === 'drill' && c) this.hud.banner(T.banner.needOre, T.banner.needOreSub); if (drop) this.cancel();
  }
  cancel(): void { this.placing = null; this.aiming = false; this.selected = null; this.ghost = null; this.hud?.hideTip(); if (this.view?.terrain) { this.view.setGhost(null); this.view.setRange(null); } }
  select(id: number | null): void { this.cancel(); this.selected = id; if (id !== null) { this.audio.ui('select'); this.stats.first('tower_panel'); } }
  private act(ok: boolean): void { if (ok) this.saveSoon(); else { this.audio.ui('deny'); this.hud.denySel(); this.stats.refused('credits', this.game!.st.towers.find((t) => t.id === this.selected)?.type); } }
  upgrade(): void { if (this.selected !== null) this.act(this.game!.upgrade(this.selected)); }
  specialise(s: Spec): void { if (this.selected !== null) this.act(this.game!.specialise(this.selected, s)); }
  sell(): void { if (this.selected !== null && this.game!.sell(this.selected)) { this.cancel(); this.saveSoon(); } }
  toggleAim(): void { const g = this.game!; if (this.aiming) { this.cancel(); return; } if (!g.abilityReady() || this.screens.open) { this.audio.ui('deny'); if (!this.screens.open) this.stats.refused('charge'); return; } this.cancel(); this.aiming = true; this.audio.ui('select'); if (isTouch()) this.hud.hint('aim', T.hint.aim, 3); }
  /** Moves the camera because the player asked for it. */
  flyTo(x: number, z: number, dist?: number): void { Object.assign(this.view.cam, { x, z }); if (dist) this.view.cam.dist = Math.max(this.view.cam.dist, dist); }

  /** Called after any command that may change the phase. */
  changed(wait?: number): void {
    const g = this.game!, st = g.st, key = `${st.phase}:${st.wave}:${st.choices.join()}:${st.sectors.length}`; if (key === this.phaseKey || this.mode !== 'run') return;
    const from = this.phaseKey.split(':')[0]; this.phaseKey = key;
    this.audio.world = st.world; if (st.phase === 'wave') { this.audio.mood = 2; return; }
    this.audio.mood = 1;
    if (st.phase === 'build') { this.screens.close(); this.flushSave(); if (st.towers.some((t) => t.level < 2 && st.credits >= g.upgradeCost(t)) && st.wave > 1) this.hud.hint('up', T.hint.up, 9); return; }
    if (st.phase === 'order' || st.phase === 'sector') { this.flushSave(); if (this.screens.open) this.screens.close(); this.cancel(); this.openIn = wait ?? (from === 'wave' ? 1.7 : from === 'order' && st.phase === 'order' ? 0.02 : 0.3); return; }
    if (st.phase === 'won') this.endIn = 2.4; if (st.phase === 'lost') this.endIn = 2.8;
  }

  // --------------------------------------------------------------------- loop

  private tick(now: number): void {
    requestAnimationFrame((t) => this.tick(t)); if (this.broken) return;
    try { this.frame(Math.min(0.1, Math.max(0, now - this.last) / 1000)); } catch (e) { this.crash(e); }
    this.last = now;
  }
  crash(e: unknown): void { if (this.broken) return; this.broken = true; console.error(e); this.screens.error(e); }

  private frame(dt: number): void {
    const g = this.game!, run = this.mode === 'run', live = !this.paused && !this.inMenu, speed = run && g.st.phase === 'wave' ? this.settings.speed : 1;
    let sim = 0;
    if (live) { sim = dt * speed; this.acc += sim; let n = 0; while (this.acc >= DT && n++ < 10) { g.step(); this.acc -= DT; this.drain(g); } if (this.acc > DT) this.acc = 0; }
    this.drain(g);
    if (!run) { if (g.st.phase !== 'wave') this.demoWave(g); g.events = []; }
    else {
      this.changed();
      if (g.boss && g.st.phase === 'wave') this.audio.mood = 3; else if (g.st.phase === 'wave') this.audio.mood = 2;
      if (live && this.openIn >= 0) { this.openIn -= dt; if (this.openIn < 0) { if (g.st.phase === 'order') this.screens.order(); else if (g.st.phase === 'sector') this.screens.sector(); } }
      if (this.endIn >= 0) { this.endIn -= dt; if (this.endIn < 0) this.finish(g.st.phase === 'won'); }
      if (this.saveIn >= 0) { this.saveIn -= dt; if (this.saveIn < 0) this.flushSave(); }
      if (g.abilityReady() && g.enemies.length > 4) this.hud.hint('abil', (isTouch() ? T.hint.abilityTouch : T.hint.ability)(T.commanders[g.st.commander]!.ability.name));
      this.pointerView(); this.moveKeys(dt);
    }
    this.view.frame(dt, clamp(this.acc / DT, 0, 1), sim);
    this.hud.update(dt);
  }
  private drain(g: Game): void {
    if (!g.events.length) return; const ev = g.events; g.events = [];
    for (const e of ev) {
      if (this.mode === 'title' && (e.t === 'leak' || e.t === 'lost')) continue;
      this.view.handle(e); if (this.mode !== 'run') continue;
      if (e.t === 'leak') this.leaks.set(e.enemy.kind, (this.leaks.get(e.enemy.kind) ?? 0) + e.amount);
      this.stats.handle(e, g.st); if (e.t === 'waveend') this.stats.waveEnd(g.st, g.st.phase === 'won' ? g.st.wave : g.st.wave - 1); // the next wave is already counted
      this.audio.handle(e, this.where); this.hud.handle(e);
    }
  }
  private where = (x: number, z: number): { pan: number; gain: number } => { const c = this.view.cam, p = this.view.project(x, 0.5, z), d = Math.hypot(x - c.x, z - c.z); return { pan: clamp((p.x / innerWidth) * 2 - 1, -1, 1) * 0.6, gain: clamp(24 / (c.dist + 6), 0.5, 1.2) / (1 + (d / 13) ** 2) }; };

  /** Ghost, range ring and tooltips follow the pointer. */
  private pointerView(): void {
    const g = this.game!, v = this.view;
    if (this.placing) {
      const c = this.ghost; v.grid(true);
      if (c) { const ok = g.canPlace(this.placing, c.x, c.z); v.setGhost({ type: this.placing, ...c, ok }); const s = g.computeStats({ type: this.placing, ...c, level: 0, specs: [] }); v.setRange(s.range ? { ...c, r: s.range, min: s.minRange, color: ok ? 0x4cd8ff : 0xff3a22 } : null); }
      else { v.setGhost(null); v.grid(true); v.setRange(null); } return;
    }
    if (this.aiming) { if (!g.abilityReady()) { this.cancel(); return; } const p = this.mouse.over && !isTouch() ? v.pick(this.mouse.x, this.mouse.y) : null; v.setRange(p ? { x: p.x, z: p.z, r: g.commander.ability.radius, color: 0xffb03a } : null); return; }
    const t = g.st.towers.find((x) => x.id === this.selected); if (t) { const s = g.statsOf(t); v.setRange(s.range ? { x: t.x, z: t.z, r: s.range, min: s.minRange } : null); } else if (this.selected !== null) this.cancel();
    if (this.mouse.over && !isTouch() && !this.screens.open && ++this.foeCheck % 6 === 0) this.foeTip(this.mouse.x, this.mouse.y);
  }
  private foeTip(x: number, y: number): boolean {
    const e = this.game!.st.phase === 'wave' ? this.view.foeAt(x, y) : null; if (!e) { this.hud.hideTip('foe'); return false; }
    const s: string[] = []; if (e.freeze > 0) s.push(T.hud.frozen); else if (e.chill > 5) s.push(T.hud.chill(Math.round(e.chill))); if (e.burnT > 0) s.push(T.hud.burning); if (e.shock > 0) s.push(T.hud.shocked); if (e.shield > 0) s.push(T.hud.shield(Math.ceil(e.shield))); if (e.armor >= 1) s.push(T.hud.armor(Math.round(e.armor)));
    this.hud.foeTip(e.kind, e.elite, e.hp, e.maxHp, s); return true;
  }

  // -------------------------------------------------------------------- input

  private pan(dx: number, dy: number): void {
    const c = this.view.cam, k = (2 * c.dist * Math.tan((this.view.camera.fov * Math.PI) / 360)) / innerHeight, x = -dx * k, z = (-dy * k) / 0.84, s = Math.sin(c.yaw), q = Math.cos(c.yaw);
    c.x += x * q + z * s; c.z += -x * s + z * q; this.bound();
  }
  private bound(): void {
    const c = this.view.cam, m = this.game!.map.sectors; let a = 0, b = 6, d = 0, e = 6; for (const s of m) { a = Math.min(a, s.cx * 7); b = Math.max(b, s.cx * 7 + 6); d = Math.min(d, s.cz * 7); e = Math.max(e, s.cz * 7 + 6); }
    const pad = this.screens.open === 'sector' ? 8 : 3; c.x = clamp(c.x, a - pad, b + pad); c.z = clamp(c.z, d - pad, e + pad); c.dist = clamp(c.dist, 7, 36);
  }
  private moveKeys(dt: number): void {
    const k = this.keys; if (!k.size || (this.screens.open && this.screens.open !== 'sector')) return; const has = (...c: string[]): number => (c.some((x) => k.has(x)) ? 1 : 0), s = innerHeight * 0.9 * dt;
    const x = has('KeyA', 'ArrowLeft') - has('KeyD', 'ArrowRight'), y = has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown'); if (x || y) this.pan((x * s) / Math.hypot(x, y), (y * s) / Math.hypot(x, y)); this.view.cam.yaw += (has('KeyQ') - has('KeyE')) * dt * 2;
  }
  private tap(x: number, y: number): void {
    const g = this.game!; if (this.mode !== 'run' || (this.screens.open && this.screens.open !== 'sector')) return; const p = this.view.pick(x, y);
    if (this.screens.open === 'sector') { const i = p ? g.st.options.findIndex((o) => Math.floor(p.cx / 7) === o.cx && Math.floor(p.cz / 7) === o.cz) : -1; if (i >= 0) { this.screens.look(i, false); this.audio.ui('select'); } return; }
    if (this.aiming) { if (p) { this.aiming = false; g.ability(p.x, p.z); this.cancel(); } return; }
    let best: number | null = null, bd = 900 / this.view.cam.dist * (innerHeight / 900) * 0.62 + 6;
    for (const t of g.st.towers) { const c = this.view.project(t.x, 0.55 + (g.map.get(t.x, t.z)?.h ?? 0) * 0.4, t.z), d = Math.hypot(c.x - x, c.y - y); if (!c.behind && d < bd) { bd = d; best = t.id; } }
    if (this.placing) {
      if (p && best !== null && g.towerAt(p.cx, p.cz)) { this.select(best); return; } const was = this.ghost; this.hoverAt(x, y);
      if (isTouch() && !(was && this.ghost && was.x === this.ghost.x && was.z === this.ghost.z)) { this.audio.ui('tick'); return; } this.placeHere(); return;
    }
    if (best !== null) this.select(best === this.selected ? null : best); else { if (this.selected !== null) this.audio.ui('close'); this.cancel(); if (isTouch()) this.foeTip(x, y); }
  }
  private input(cv: HTMLCanvasElement): void {
    const at = new Map<number, { x: number; y: number; sx: number; sy: number; b: number; far: boolean }>(); let gap = 0, ang = 0;
    const kind = (e: PointerEvent): void => { document.documentElement.classList.toggle('touch', e.pointerType === 'touch'); this.audio.unlock(); };
    addEventListener('pointerdown', kind, true);
    cv.addEventListener('pointerdown', (e) => { try { cv.setPointerCapture(e.pointerId); } catch { /* the pointer is already gone */ } at.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, b: e.button, far: false }); if (at.size === 2) { const [p, q] = [...at.values()] as unknown as [{ x: number; y: number }, { x: number; y: number }]; gap = Math.hypot(p.x - q.x, p.y - q.y); ang = Math.atan2(p.y - q.y, p.x - q.x); for (const a of at.values()) a.far = true; } });
    cv.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') { this.mouse = { x: e.clientX, y: e.clientY, over: true }; if (this.placing && !at.size) this.hoverAt(e.clientX, e.clientY); }
      const a = at.get(e.pointerId); if (!a) return; const dx = e.clientX - a.x, dy = e.clientY - a.y; if (!a.far && Math.hypot(e.clientX - a.sx, e.clientY - a.sy) > (e.pointerType === 'mouse' ? 5 : 11)) a.far = true; if (!a.far) return; a.x = e.clientX; a.y = e.clientY; if (this.mode !== 'run' || (this.screens.open && this.screens.open !== 'sector' && !document.querySelector('.veil.peek'))) return;
      if (at.size === 2) { const [p, q] = [...at.values()] as unknown as [{ x: number; y: number }, { x: number; y: number }], g2 = Math.hypot(p.x - q.x, p.y - q.y), a2 = Math.atan2(p.y - q.y, p.x - q.x); this.view.cam.dist *= gap / Math.max(20, g2); this.view.cam.yaw += Math.atan2(Math.sin(a2 - ang), Math.cos(a2 - ang)); gap = g2; ang = a2; this.pan(dx / 2, dy / 2); }
      else if (a.b === 0) this.pan(dx, dy); else { this.view.cam.yaw -= dx * 0.006; this.view.cam.dist *= 1 + dy * 0.002; this.bound(); }
    });
    const up = (e: PointerEvent): void => { const a = at.get(e.pointerId); at.delete(e.pointerId); if (!a || a.far || e.type !== 'pointerup') return; if (a.b === 0) this.tap(e.clientX, e.clientY); else if (a.b === 2 && (this.placing || this.aiming || this.selected !== null)) { this.cancel(); this.audio.ui('close'); } };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { this.mouse.over = false; if (this.placing && !isTouch()) this.ghost = null; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('wheel', (e) => { if (this.mode !== 'run' || (e.target as Element).closest?.('.sheet, #sel, #bar')) return; this.view.cam.dist *= Math.exp(clamp(e.deltaY, -120, 120) * 0.0014); this.bound(); }, { passive: true });
    addEventListener('keydown', (e) => this.key(e)); addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); at.clear(); }); addEventListener('resize', () => this.view.resize());
    const away = (): void => { this.flushSave(); if (this.mode === 'run' && this.game!.st.phase === 'wave' && !this.screens.open) this.setPaused(true); }; document.addEventListener('visibilitychange', () => { if (document.hidden) away(); }); addEventListener('pagehide', () => this.flushSave());
  }
  private key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return; this.audio.unlock(); document.documentElement.classList.remove('touch'); const c = e.code, s = this.screens, o = s.open;
    if (c === 'Escape') { if (e.repeat) return; if (s.closeTop()) { this.audio.ui('close'); return; } if (o === 'menu') this.closeMenu(); else if (o === 'setup' || o === 'arsenal') s.title(); else if (this.placing || this.aiming || this.selected !== null) { this.cancel(); this.audio.ui('close'); } else this.openMenu(); return; }
    if (this.mode !== 'run' || (e.target as Element).matches?.('input')) return; const digit = /^Digit(\d)$/.exec(c), n = digit ? (+digit[1]! + 9) % 10 : -1;
    if (o === 'order') { const b = n >= 0 ? document.querySelectorAll<HTMLElement>('.card')[n] : c === 'KeyR' ? document.querySelector<HTMLElement>('[data-a=re]') : null; if (!e.repeat) b?.click(); return; }
    if (!this.keys.has(c)) this.keys.add(c);
    if (o === 'sector') { if (n >= 0) { s.look(n); this.audio.ui('select'); } if (!e.repeat && (c === 'Enter' || c === 'Space')) { e.preventDefault(); s.takeSector(); } return; }
    if (o || e.repeat) return;
    if (n >= 0) { const id = this.game!.st.blueprints[n]; if (id) { if (this.placing === id) this.cancel(); else this.pickTower(id); } }
    else if (c === 'Space') { e.preventDefault(); if (this.game!.st.phase === 'build') this.startWave(); else this.togglePause(); }
    else if (c === 'KeyF') this.toggleAim(); else if (c === 'KeyU') this.upgrade(); else if (c === 'KeyX') this.sell(); else if (c === 'KeyH') this.flyTo(3, 1); else if (c === 'Tab') { e.preventDefault(); this.setSpeed((this.settings.speed % 3) + 1); }
    else if (c === 'KeyT' && this.selected !== null) { const t = this.game!.st.towers.find((x) => x.id === this.selected), l: TargetMode[] = ['first', 'last', 'strong', 'near']; if (t) { this.game!.setMode(t.id, l[(l.indexOf(t.mode) + 1) % 4]!); this.audio.ui('press'); this.saveSoon(); } }
  }
}
