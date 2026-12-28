export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export interface OrderDef { id: string; rarity: Rarity; tower?: string; needs?: string[]; locked?: boolean; once?: boolean }

/** Names and descriptions live in src/i18n. `needs`: offered only when one of these towers is available in the run. */
const list: OrderDef[] = [
  { id: 'bp-gun', tower: 'gun', rarity: 'common' },
  { id: 'bp-mortar', tower: 'mortar', rarity: 'common' },
  { id: 'bp-cryo', tower: 'cryo', rarity: 'common' },
  { id: 'bp-tesla', tower: 'tesla', rarity: 'uncommon' },
  { id: 'bp-flamer', tower: 'flamer', rarity: 'common' },
  { id: 'bp-post', tower: 'post', rarity: 'uncommon' },
  { id: 'bp-laser', tower: 'laser', rarity: 'uncommon', locked: true },
  { id: 'bp-rail', tower: 'rail', rarity: 'rare', locked: true },
  { id: 'bp-hive', tower: 'hive', rarity: 'rare', locked: true },
  { id: 'bp-well', tower: 'well', rarity: 'rare', locked: true },

  { id: 'supply', rarity: 'common' },
  { id: 'fieldkit', rarity: 'common' },
  { id: 'medal', rarity: 'common' },
  { id: 'salvage', rarity: 'common' },
  { id: 'warmup', rarity: 'common' },
  { id: 'lastline', rarity: 'common' },
  { id: 'forward', rarity: 'common' },
  { id: 'grant', rarity: 'common', once: true },
  { id: 'repair', rarity: 'common', once: true },

  { id: 'crossfire', rarity: 'uncommon' },
  { id: 'loner', rarity: 'uncommon' },
  { id: 'phalanx', rarity: 'uncommon' },
  { id: 'heights', rarity: 'uncommon' },
  { id: 'wildfire', rarity: 'uncommon', needs: ['flamer'] },
  { id: 'icebreak', rarity: 'uncommon', needs: ['cryo'] },
  { id: 'arclight', rarity: 'uncommon', needs: ['tesla'] },
  { id: 'momentum', rarity: 'uncommon', needs: ['gun'] },
  { id: 'bigshell', rarity: 'uncommon', needs: ['mortar', 'hive'] },

  { id: 'execute', rarity: 'rare' },
  { id: 'chainreact', rarity: 'rare' },
  { id: 'doubletap', rarity: 'rare' },
  { id: 'resonance', rarity: 'rare' },

  { id: 'redbutton', rarity: 'legendary' },
  { id: 'dualspec', rarity: 'legendary' },
  { id: 'battery', rarity: 'legendary' },
];
export const ORDERS: Record<string, OrderDef> = Object.fromEntries(list.map((o) => [o.id, o]));
export const ORDER_IDS = list.map((o) => o.id);
export const RARITY_WEIGHT: Record<Rarity, number> = { common: 10, uncommon: 6, rare: 2.6, legendary: 0.7 };
