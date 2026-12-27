export interface CommanderDef {
  id: string; name: string; role: string; passive: string; kit: string[]; credits: number;
  ability: { id: 'strike' | 'overdrive' | 'stasis'; name: string; desc: string; radius: number; charge: number };
}
export const COMMANDERS: Record<string, CommanderDef> = {
  gunner: {
    id: 'gunner', name: 'Гром', role: 'Артиллерист', passive: 'Взрывы накрывают на 20% больше', kit: ['gun', 'mortar'], credits: 200,
    ability: { id: 'strike', name: 'Орбитальный удар', desc: 'Тяжёлый удар с орбиты по выбранному месту', radius: 2, charge: 32 },
  },
  engineer: {
    id: 'engineer', name: 'Болт', role: 'Инженер', passive: 'Улучшения башен стоят на 25% дешевле', kit: ['gun', 'cryo'], credits: 240,
    ability: { id: 'overdrive', name: 'Форсаж', desc: 'Башни в круге стреляют вдвое чаще 8 секунд', radius: 3, charge: 30 },
  },
  physicist: {
    id: 'physicist', name: 'Вольт', role: 'Физик', passive: 'Реакции наносят на 40% больше урона', kit: ['tesla', 'flamer'], credits: 260,
    ability: { id: 'stasis', name: 'Стазис', desc: 'Враги в круге замирают на 4 секунды и получают шок', radius: 2.6, charge: 30 },
  },
};
export const COMMANDER_IDS = Object.keys(COMMANDERS);

export const THREATS = [
  { name: 'Угроза 0', desc: 'Обычные условия' },
  { name: 'Угроза 1', desc: 'В волнах появляются элитные враги' },
  { name: 'Угроза 2', desc: 'И стартовых кредитов меньше на четверть' },
  { name: 'Угроза 3', desc: 'И Рой крепче на 20%' },
  { name: 'Угроза 4', desc: 'И с боссами приходит охрана' },
  { name: 'Угроза 5', desc: 'И прочность базы вдвое ниже' },
];

/** Things bought with intel between runs. */
export const UNLOCKS: { id: string; kind: 'commander' | 'blueprint'; target: string; cost: number }[] = [
  { id: 'c-engineer', kind: 'commander', target: 'engineer', cost: 25 },
  { id: 'b-laser', kind: 'blueprint', target: 'laser', cost: 30 },
  { id: 'c-physicist', kind: 'commander', target: 'physicist', cost: 45 },
  { id: 'b-rail', kind: 'blueprint', target: 'rail', cost: 50 },
  { id: 'b-hive', kind: 'blueprint', target: 'hive', cost: 60 },
  { id: 'b-well', kind: 'blueprint', target: 'well', cost: 60 },
];
