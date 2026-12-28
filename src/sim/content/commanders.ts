/** Names and descriptions live in src/i18n. `afterWin`: locked until the player has won once. */
export interface CommanderDef { id: string; kit: string[]; credits: number; afterWin?: boolean; ability: { id: 'strike' | 'overdrive' | 'stasis'; radius: number; charge: number } }
export const COMMANDERS: Record<string, CommanderDef> = {
  gunner: { id: 'gunner', kit: ['gun', 'mortar'], credits: 200, ability: { id: 'strike', radius: 2, charge: 32 } },
  engineer: { id: 'engineer', kit: ['gun', 'cryo'], credits: 240, ability: { id: 'overdrive', radius: 3, charge: 30 } },
  physicist: { id: 'physicist', kit: ['tesla', 'flamer'], credits: 260, afterWin: true, ability: { id: 'stasis', radius: 2.6, charge: 30 } },
};
export const COMMANDER_IDS = Object.keys(COMMANDERS);
export const MAX_THREAT = 5;

/** Blueprints bought with intel between runs. */
export const UNLOCKS: { id: string; target: string; cost: number }[] = [
  { id: 'b-laser', target: 'laser', cost: 30 }, { id: 'b-rail', target: 'rail', cost: 50 },
  { id: 'b-hive', target: 'hive', cost: 60 }, { id: 'b-well', target: 'well', cost: 60 },
];
