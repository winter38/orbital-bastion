import type { DamageType } from '../types.ts';

export interface TowerSpec { name: string; desc: string }
export interface TowerDef {
  id: string; name: string; role: string; desc: string; type: DamageType | null;
  cost: number; damage: number; rate: number; range: number;
  minRange?: number; splash?: number; chain?: number; count?: number; income?: number;
  air: boolean; ground: boolean; turret: boolean; color: number;
  specs: [TowerSpec, TowerSpec];
}

/** Level 1 numbers. LEVELS scales them. */
export const LEVELS = [
  { damage: 1, range: 1, cost: 1 },
  { damage: 1.75, range: 1.06, cost: 0.9 },
  { damage: 3, range: 1.12, cost: 1.6 },
  { damage: 4.6, range: 1.16, cost: 3 }, // specialised
] as const;

const list: TowerDef[] = [
  { id: 'gun', name: 'Автопушка', role: 'Одна цель, земля и воздух', type: 'kinetic', color: 0xffb04a,
    desc: 'Раскручивает стволы: чем дольше стреляет без паузы, тем выше темп.',
    cost: 60, damage: 5, rate: 3.6, range: 3.1, air: true, ground: true, turret: true,
    specs: [{ name: 'Вулкан', desc: 'Темп растёт вдвое дальше обычного' }, { name: 'Бронебой', desc: 'Попадания снимают с цели броню насовсем' }] },
  { id: 'mortar', name: 'Миномёт', role: 'Взрыв по земле', type: 'explosive', color: 0xff7a3c,
    desc: 'Навесной снаряд с упреждением. Тяжёлое попадание раскалывает замороженных.',
    cost: 90, damage: 21, rate: 0.55, range: 4.6, minRange: 1.4, splash: 1.05, air: false, ground: true, turret: true,
    specs: [{ name: 'Кассета', desc: 'Снаряд рассыпается на пять бомб' }, { name: 'Осадный', desc: 'Двойной урон и оглушение на 0,7 с' }] },
  { id: 'cryo', name: 'Криоизлучатель', role: 'Замедление по площади', type: 'cold', color: 0x7fe0ff,
    desc: 'Волна холода копит стужу. На 100% враг замерзает.',
    cost: 80, damage: 6, rate: 0.9, range: 2.2, air: true, ground: true, turret: false,
    specs: [{ name: 'Мерзлота', desc: 'Заморозка длится вдвое дольше и перекидывается на соседей' }, { name: 'Хрупкость', desc: 'Замедленные враги получают на 30% больше урона' }] },
  { id: 'tesla', name: 'Разрядник', role: 'Цепь по группе', type: 'energy', color: 0x8f9bff,
    desc: 'Молния скачет между врагами и вешает шок. Щиты получают двойной урон.',
    cost: 100, damage: 12, rate: 0.95, range: 2.8, chain: 3, air: true, ground: true, turret: false,
    specs: [{ name: 'Грозовой фронт', desc: 'Ещё 5 скачков без потери силы' }, { name: 'Перегрузка', desc: 'Каждый четвёртый разряд бьёт вчетверо сильнее и оглушает' }] },
  { id: 'flamer', name: 'Огнемёт', role: 'Поджог вблизи', type: 'fire', color: 0xff5a1f,
    desc: 'Струя огня по всем в конусе. Горение жжёт сквозь броню.',
    cost: 80, damage: 2.8, rate: 6, range: 2.05, air: false, ground: true, turret: true,
    specs: [{ name: 'Напалм', desc: 'Оставляет на дороге горящие лужи' }, { name: 'Синее пламя', desc: 'Дальность +45%, горение вдвое сильнее' }] },
  { id: 'laser', name: 'Лазер', role: 'Крупные цели', type: 'energy', color: 0xff3d6e,
    desc: 'Непрерывный луч. Урон по одной цели растёт до четырёх раз.',
    cost: 130, damage: 1.7, rate: 10, range: 3.3, air: true, ground: true, turret: true,
    specs: [{ name: 'Призма', desc: 'Луч делится ещё на две цели' }, { name: 'Выжигатель', desc: 'Урон растёт до восьми раз, половина нагрева остаётся при смене цели' }] },
  { id: 'rail', name: 'Рельсотрон', role: 'Пробивает линию', type: 'kinetic', color: 0x5fd4ff,
    desc: 'Выстрел навылет через всех на линии. Тяжёлое попадание.',
    cost: 160, damage: 62, rate: 0.28, range: 6, air: true, ground: true, turret: true,
    specs: [{ name: 'Навылет', desc: 'Каждый пробитый враг усиливает выстрел на 25%' }, { name: 'Охотник', desc: 'Тройной урон по целям, у которых больше 70% прочности' }] },
  { id: 'hive', name: 'Ангар', role: 'Дроны, большая дальность', type: 'kinetic', color: 0x9dff6a,
    desc: 'Три дрона сами летают к целям по всему сектору вокруг.',
    cost: 140, damage: 5, rate: 1.5, range: 5, count: 3, air: true, ground: true, turret: false,
    specs: [{ name: 'Эскадрилья', desc: 'Шесть дронов вместо трёх' }, { name: 'Камикадзе', desc: 'Дроны пикируют и взрываются, ангар собирает новых' }] },
  { id: 'well', name: 'Гравиколодец', role: 'Отбрасывает назад', type: null, color: 0xb06bff,
    desc: 'Раз в несколько секунд стягивает врагов в кучу и тащит назад по дороге.',
    cost: 120, damage: 0, rate: 0.17, range: 2.3, air: false, ground: true, turret: false,
    specs: [{ name: 'Сингулярность', desc: 'Рывок снимает 7% прочности (с боссов 1,5%)' }, { name: 'Горизонт', desc: 'Враги рядом всегда идут на 30% медленнее' }] },
  { id: 'post', name: 'Командный пост', role: 'Усиливает соседей', type: null, color: 0xffd95e,
    desc: 'Башни на соседних клетках наносят больше урона. Не стреляет.',
    cost: 90, damage: 0.2, rate: 0, range: 1.5, air: false, ground: false, turret: false,
    specs: [{ name: 'Наведение', desc: 'Соседи бьют на 25% дальше' }, { name: 'Снабжение', desc: 'Соседи стреляют на 25% чаще' }] },
  { id: 'drill', name: 'Буровая', role: 'Кредиты за волну', type: null, color: 0x5ee0a0,
    desc: 'Ставится только на руду. Приносит кредиты после каждой волны.',
    cost: 70, damage: 0, rate: 0, range: 0, income: 16, air: false, ground: false, turret: false,
    specs: [{ name: 'Глубокий пласт', desc: 'Доход выше на 60%' }, { name: 'Экспорт', desc: 'Каждая буровая даёт 1 разведданные за волну' }] },
];
export const TOWERS: Record<string, TowerDef> = Object.fromEntries(list.map((t) => [t.id, t]));
export const TOWER_IDS = list.map((t) => t.id);
