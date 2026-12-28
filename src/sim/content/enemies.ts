export interface EnemyDef {
  /** Names and descriptions live in src/i18n. */
  id: string;
  hp: number; speed: number; armor?: number; shield?: number;
  bounty: number; budget: number; leak: number; from: number;
  /** Behaviour hook in game.ts. */
  job?: 'sprint' | 'shielder' | 'mender' | 'brood' | 'jammer' | 'ram' | 'colossus' | 'weaver' | 'carrier';
  fly?: boolean; boss?: boolean; size: number; gap?: number;
}
const list: EnemyDef[] = [
  { id: 'scarab', hp: 34, speed: 1.26, bounty: 5, budget: 1, leak: 1, from: 1, size: 0.34 },
  { id: 'mite', hp: 12, speed: 1.68, bounty: 2, budget: 0.42, leak: 1, from: 2, size: 0.2, gap: 0.28 },
  { id: 'hound', hp: 27, speed: 1.44, bounty: 6, budget: 1.25, leak: 1, from: 3, size: 0.34, job: 'sprint' },
  { id: 'shell', hp: 95, speed: 0.86, armor: 3, bounty: 12, budget: 3, leak: 2, from: 4, size: 0.45, gap: 1.3 },
  { id: 'wasp', hp: 27, speed: 0.8, bounty: 9, budget: 2.5, leak: 1, from: 5, size: 0.34, fly: true },
  { id: 'mender', hp: 62, speed: 1.14, bounty: 13, budget: 3.3, leak: 1, from: 6, size: 0.36, job: 'mender', gap: 2 },
  { id: 'bulwark', hp: 80, speed: 1.02, shield: 40, bounty: 14, budget: 4, leak: 2, from: 8, size: 0.42, job: 'shielder', gap: 2.4 },
  { id: 'jammer', hp: 85, speed: 1.14, bounty: 14, budget: 4, leak: 1, from: 11, size: 0.38, job: 'jammer', gap: 2.4 },
  { id: 'brood', hp: 190, speed: 0.74, armor: 1, bounty: 18, budget: 5, leak: 3, from: 9, size: 0.52, job: 'brood', gap: 2.6 },

  { id: 'ram', hp: 900, speed: 0.60, armor: 4, bounty: 120, budget: 0, leak: 8, from: 99, size: 0.8, job: 'ram', boss: true },
  { id: 'colossus', hp: 1700, speed: 0.48, armor: 5, bounty: 250, budget: 0, leak: 20, from: 99, size: 1, job: 'colossus', boss: true },
  { id: 'weaver', hp: 1300, speed: 0.55, armor: 3, bounty: 250, budget: 0, leak: 20, from: 99, size: 0.9, job: 'weaver', boss: true },
  { id: 'carrier', hp: 1050, speed: 0.48, armor: 2, bounty: 250, budget: 0, leak: 20, from: 99, size: 1, job: 'carrier', boss: true },
];
export const ENEMIES: Record<string, EnemyDef> = Object.fromEntries(list.map((e) => [e.id, e]));
export const ENEMY_IDS = list.map((e) => e.id);
