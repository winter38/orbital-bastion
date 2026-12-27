import type { RunState } from './sim/types.ts';
import { WORLDS } from './sim/content/worlds.ts';
import { COMMANDERS } from './sim/content/commanders.ts';
import { TOWERS } from './sim/content/towers.ts';
import { ORDERS } from './sim/content/orders.ts';
import type { Quality } from './render/view.ts';

/** Progress between runs. */
export interface Meta { version: 1; intel: number; unlocked: string[]; wins: Record<string, number>; best: Record<string, number>; runs: number; hints: string[]; orders: string[] }
export interface Settings { sfx: number; music: number; shake: number; flashes: boolean; quality: Quality; text: number; speed: number }

/** The game's first working name. Changing it would lose everyone's progress. */
const KEY = 'beachhead.';
export let storageBroken = false;
const phone = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const freshMeta = (): Meta => ({ version: 1, intel: 0, unlocked: [], wins: {}, best: {}, runs: 0, hints: [], orders: [] });
const freshSettings = (): Settings => ({ sfx: 0.8, music: 0.5, shake: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1, flashes: true, quality: phone ? 'medium' : 'high', text: 1, speed: 1 });

function read(key: string): unknown { try { const s = localStorage.getItem(KEY + key); return s ? JSON.parse(s) : null; } catch { return null; } }
/** Keeps the previous value as a backup, so a write cut short never loses progress. */
function write(key: string, value: unknown): void {
  try { const old = localStorage.getItem(KEY + key); if (old) localStorage.setItem(KEY + key + '.bak', old); localStorage.setItem(KEY + key, JSON.stringify(value)); storageBroken = false; } catch { storageBroken = true; }
}
const obj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

function goodRun(v: unknown): v is RunState {
  if (!obj(v) || v.version !== 1) return false;
  const s = v as unknown as RunState;
  return !!WORLDS[s.world] && !!COMMANDERS[s.commander] && [s.seed, s.rng, s.wave, s.credits, s.hp, s.maxHp, s.nextId].every(Number.isFinite) && s.hp > 0 && s.credits >= 0
    && Array.isArray(s.sectors) && s.sectors.length > 0 && Array.isArray(s.towers) && s.towers.every((t) => !!TOWERS[t.type] && t.level >= 0 && t.level <= 3)
    && Array.isArray(s.orders) && s.orders.every((o) => !!ORDERS[o]) && ['order', 'sector', 'build'].includes(s.phase) && obj(s.plan) && obj(s.stats);
}
export function loadRun(): RunState | null { for (const k of ['run', 'run.bak']) { const v = read(k); if (goodRun(v)) return v; } return null; }
export function saveRun(s: RunState): void { if (goodRun(s)) write('run', s); }
export function clearRun(): void { try { localStorage.removeItem(KEY + 'run'); localStorage.removeItem(KEY + 'run.bak'); } catch { /* nothing to clear */ } }
export function loadMeta(): Meta {
  for (const k of ['meta', 'meta.bak']) { const v = read(k); if (obj(v) && v.version === 1 && Number.isFinite(v.intel) && Array.isArray(v.unlocked)) return { ...freshMeta(), ...(v as unknown as Meta) }; }
  return freshMeta();
}
export function saveMeta(m: Meta): void { write('meta', m); }
export function loadSettings(): Settings { const v = read('settings'); return { ...freshSettings(), ...(obj(v) ? (v as unknown as Settings) : {}) }; }
export function saveSettings(s: Settings): void { write('settings', s); }
export function eraseProgress(): void { clearRun(); write('meta', freshMeta()); }
