import type { App } from './app.ts';
import type { GameEvent, RunState } from './sim/types.ts';
import { T } from './i18n/index.ts';

/**
 * Tells the shared statistics of winter38.github.io (stats.js in that repository) what happens in a run.
 * That file decides whether the player has to be asked first. Anywhere else than on that site this module does nothing.
 */
type Params = Record<string, string | number>;
type Queue = { push(c: unknown[]): unknown; ready?: boolean; answer?: 'yes' | 'no' | null };
const HOST = 'winter38.github.io', IDLE = 30;
const box = window as unknown as { siteStats?: Queue };
const tell = (...c: unknown[]): void => { if (location.hostname === HOST) { const q: Queue = (box.siteStats ??= [] as unknown[][]); q.push(c); } };

/** The player's answer, for the settings screen. `off`: there are no statistics here. */
export const consent = (): 'yes' | 'no' | 'off' => (!box.siteStats?.ready ? 'off' : box.siteStats.answer === 'yes' ? 'yes' : 'no');
export const setConsent = (on: boolean): void => tell('consent', on);

export const statsLang = (): void => tell('lang', T.code);

/** The state of a base in a few numbers: what a loss is explained with. */
export function summary(st: RunState): Params {
  const n = new Map<string, number>(); let up = 0, spec = 0; for (const t of st.towers) { n.set(t.type, (n.get(t.type) ?? 0) + 1); up += Math.min(2, t.level); spec += t.specs.length; }
  const best = [...st.towers].sort((a, b) => b.damage - a.damage)[0];
  // Google cuts a text parameter at 100 characters. All twelve kinds of towers fit.
  return { hp: st.hp, credits: st.credits, towers: st.towers.length, upgrades: up, specs: spec, orders: st.orders.length, build: [...n].sort((a, b) => b[1] - a[1]).map(([t, c]) => `${t}${c}`).join(' ').slice(0, 100) || 'none', best: best?.damage ? best.type : 'none' };
}

export class Stats {
  private app: App; private quiet = 0; private idle = false; private asked: boolean | null = null; private left = false;
  private hp = 0; private once = new Set<string>();

  constructor(app: App) {
    this.app = app; if (location.hostname !== HOST) return;
    const s = document.createElement('script'); s.src = '/stats.js'; Object.assign(s.dataset, { game: 'orbital-bastion', lang: T.code, place: 'top', ask: 'wait' }); document.head.append(s);
    this.event('game_loaded', { ms: Math.round(performance.now()) });
    for (const t of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(t, () => { this.quiet = 0; this.idle = false; }, { capture: true, passive: true });
    setInterval(() => this.second(), 1000);
    // Leaving in the middle of a run. A phone may never say more than "hidden", so that counts too, once until the player is back.
    document.addEventListener('visibilitychange', () => { const g = app.game; if (!document.hidden) { this.left = false; return; } if (this.left || app.mode !== 'run' || !g || g.over) return; this.left = true; this.event('run_left', { screen: this.screen(), ...summary(g.st) }); });
  }

  event(name: string, more: Params = {}): void {
    const g = this.app.mode === 'run' ? this.app.game : null;
    tell('event', name, { ...(g ? { wave: g.st.wave, world: g.st.world, commander: g.st.commander, threat: g.st.threat } : {}), ...more });
  }
  /** A run is on screen: new, or loaded from a save. Steps already taken in it are not reported again. */
  begin(st: RunState): void { this.once.clear(); this.hp = st.hp; if (st.towers.length || st.wave > 1) this.once.add('first_tower'); if (st.towers.some((t) => t.level > 0)) { this.once.add('tower_panel'); this.once.add('first_upgrade'); } }
  /** Reports a step the first time it happens in a run. */
  first(name: string, more: Params = {}): void { if (!this.once.has(name)) { this.once.add(name); this.event(name, more); } }
  /** The game said no. Once per reason and wave: repeated clicks would only add noise. */
  refused(what: 'credits' | 'cell' | 'ore' | 'no_tower' | 'charge', tower = 'none'): void {
    const k = `refused ${what} ${this.app.game?.st.wave}`; if (!this.once.has(k)) { this.once.add(k); this.event('refused', { what, tower }); }
  }
  /** What the player does with towers and how each wave went. */
  handle(e: GameEvent, st: RunState): void {
    switch (e.t) {
      case 'build': this.first('first_tower'); this.event('tower_build', { tower: e.tower.type }); break;
      case 'upgrade': this.first('first_upgrade', { tower: e.tower.type }); this.event('tower_upgrade', { tower: e.tower.type, level: e.tower.level + 1 }); break;
      case 'spec': this.event('tower_spec', { tower: e.tower.type, spec: `${e.tower.type}_${e.tower.specs.at(-1)!}` }); break;
      case 'sell': this.event('tower_sell', { tower: e.tower.type, level: e.tower.level + 1 }); break;
      case 'ability': this.event('ability_use'); break;
      // Named steps, so a funnel in the reports needs no filters.
      case 'wavestart': this.hp = st.hp; if ([1, 2, 3, 5, 10, 15, 20].includes(st.wave)) this.event(`wave_${st.wave}`); break;
    }
  }
  waveEnd(st: RunState, wave: number): void { this.event('wave_end', { ...summary(st), wave, lost: Math.max(0, this.hp - st.hp) }); }

  private screen(): string { const a = this.app; return a.inMenu ? 'menu' : a.paused ? 'pause' : a.screens.open || a.game?.st.phase || 'title'; }

  private second(): void {
    // The question may only be on the bare title screen.
    const ask = this.app.screens.open === 'title' && !document.querySelector('.veil'); if (ask !== this.asked) { this.asked = ask; tell('ask', ask); }
    if (document.hidden || this.app.paused || this.app.inMenu) { this.quiet = 0; return; }
    if (++this.quiet >= IDLE && !this.idle) { this.idle = true; this.event('idle', { screen: this.screen() }); }
  }
}
