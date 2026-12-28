import type { App } from './app.ts';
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

export class Stats {
  private app: App; private quiet = 0; private idle = false; private asked: boolean | null = null; private left = false;

  constructor(app: App) {
    this.app = app; if (location.hostname !== HOST) return;
    const s = document.createElement('script'); s.src = '/stats.js'; Object.assign(s.dataset, { game: 'orbital-bastion', lang: T.code, place: 'top', ask: 'wait' }); document.head.append(s);
    this.event('game_loaded', { ms: Math.round(performance.now()) });
    for (const t of ['pointerdown', 'pointermove', 'keydown', 'wheel']) addEventListener(t, () => { this.quiet = 0; this.idle = false; }, { capture: true, passive: true });
    setInterval(() => this.second(), 1000);
    // Leaving in the middle of a run. A phone may never say more than "hidden", so that counts too, once until the player is back.
    document.addEventListener('visibilitychange', () => { const g = app.game; if (!document.hidden) { this.left = false; return; } if (this.left || app.mode !== 'run' || !g || g.over) return; this.left = true; this.event('run_left', { screen: this.screen() }); });
  }

  event(name: string, more: Params = {}): void {
    const g = this.app.mode === 'run' ? this.app.game : null;
    tell('event', name, { ...(g ? { wave: g.st.wave, world: g.st.world, commander: g.st.commander, threat: g.st.threat } : {}), ...more });
  }
  private screen(): string { const a = this.app; return a.paused ? 'pause' : a.screens.open || a.game?.st.phase || 'title'; }

  private second(): void {
    // The question may only be on the bare title screen.
    const ask = this.app.screens.open === 'title' && !document.querySelector('.veil'); if (ask !== this.asked) { this.asked = ask; tell('ask', ask); }
    if (document.hidden || this.app.paused) { this.quiet = 0; return; }
    if (++this.quiet >= IDLE && !this.idle) { this.idle = true; this.event('idle', { screen: this.screen() }); }
  }
}
