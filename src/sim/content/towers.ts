import type { DamageType } from '../types.ts';

/** Names and descriptions live in src/i18n. */
export interface TowerDef {
  id: string; type: DamageType | null;
  cost: number; damage: number; rate: number; range: number;
  minRange?: number; splash?: number; chain?: number; count?: number; income?: number;
  air: boolean; ground: boolean; turret: boolean; color: number;
}

/** Level 1 numbers. LEVELS scales them. */
export const LEVELS = [
  { damage: 1, range: 1, cost: 1 },
  { damage: 1.75, range: 1.06, cost: 0.9 },
  { damage: 3, range: 1.12, cost: 1.6 },
  { damage: 4.6, range: 1.16, cost: 3 }, // specialised
] as const;

const list: TowerDef[] = [
  { id: 'gun', type: 'kinetic', color: 0xffb04a,
    cost: 60, damage: 5, rate: 3.6, range: 3.1, air: true, ground: true, turret: true },
  { id: 'mortar', type: 'explosive', color: 0xff7a3c,
    cost: 90, damage: 21, rate: 0.55, range: 4.6, minRange: 1.4, splash: 1.05, air: false, ground: true, turret: true },
  { id: 'cryo', type: 'cold', color: 0x7fe0ff,
    cost: 80, damage: 6, rate: 0.9, range: 2.2, air: true, ground: true, turret: false },
  { id: 'tesla', type: 'energy', color: 0x8f9bff,
    cost: 100, damage: 12, rate: 0.95, range: 2.8, chain: 3, air: true, ground: true, turret: false },
  { id: 'flamer', type: 'fire', color: 0xff5a1f,
    cost: 80, damage: 2.8, rate: 6, range: 2.05, air: false, ground: true, turret: true },
  { id: 'laser', type: 'energy', color: 0xff3d6e,
    cost: 130, damage: 1.7, rate: 10, range: 3.3, air: true, ground: true, turret: true },
  { id: 'rail', type: 'kinetic', color: 0x5fd4ff,
    cost: 160, damage: 62, rate: 0.28, range: 6, air: true, ground: true, turret: true },
  { id: 'hive', type: 'kinetic', color: 0x9dff6a,
    cost: 140, damage: 5, rate: 1.5, range: 5, count: 3, air: true, ground: true, turret: false },
  { id: 'well', type: null, color: 0xb06bff,
    cost: 120, damage: 0, rate: 0.17, range: 2.3, air: false, ground: true, turret: false },
  { id: 'post', type: null, color: 0xffd95e,
    cost: 90, damage: 0.2, rate: 0, range: 1.5, air: false, ground: false, turret: false },
  { id: 'drill', type: null, color: 0x5ee0a0,
    cost: 70, damage: 0, rate: 0, range: 0, income: 16, air: false, ground: false, turret: false },
];
export const TOWERS: Record<string, TowerDef> = Object.fromEntries(list.map((t) => [t.id, t]));
export const TOWER_IDS = list.map((t) => t.id);
