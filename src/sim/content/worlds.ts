export interface WorldDef {
  id: string; name: string; rule: string; ruleName: string; boss: string; hp: number;
  colors: {
    sky: number; fog: number; ground: number; high: number; rock: number; road: number; outer: number;
    sun: number; fill: number; bounce: number; accent: number; dust: number;
  };
  sunI: number; fillI: number;
}
export const WORLDS: Record<string, WorldDef> = {
  moon: {
    id: 'moon', name: 'Гадес-3', ruleName: 'Слабая гравитация', rule: 'Взрывы отбрасывают врагов назад по дороге', boss: 'colossus', hp: 1,
    colors: { sky: 0x05070d, fog: 0x141b2a, ground: 0x5d5a5b, high: 0x8a8380, rock: 0x3b3a41, road: 0x2b2e37, outer: 0x3a3a42, sun: 0xfff0d8, fill: 0x7fa6e8, bounce: 0x4a3c34, accent: 0xffa63d, dust: 0xb9bdc9 },
    sunI: 4.4, fillI: 1.05,
  },
  ice: {
    id: 'ice', name: 'Криос', ruleName: 'Метель', rule: 'Каждую третью волну метель: дальность башен ниже на 15%, но враги приходят со стужей', boss: 'weaver', hp: 1.12,
    colors: { sky: 0x071420, fog: 0x274a62, ground: 0x7fa3b8, high: 0xc4dce8, rock: 0x36566c, road: 0x283a4a, outer: 0x44677d, sun: 0xffe2c4, fill: 0x8fd0ff, bounce: 0x3a5a70, accent: 0xffb35c, dust: 0xe8f6ff },
    sunI: 2.7, fillI: 0.9,
  },
  lava: {
    id: 'lava', name: 'Горн', ruleName: 'Извержения', rule: 'Во время волны на дороге бьют гейзеры: жгут Рой и глушат башни вплотную', boss: 'carrier', hp: 1.25,
    colors: { sky: 0x140806, fog: 0x3b1710, ground: 0x493c3b, high: 0x6e5a54, rock: 0x241d1f, road: 0x231f22, outer: 0x2c2021, sun: 0xffc79a, fill: 0xff7a4a, bounce: 0x7a2410, accent: 0x5fd4ff, dust: 0xffa070 },
    sunI: 4.2, fillI: 1.0,
  },
};
export const WORLD_IDS = Object.keys(WORLDS);
