export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';
export interface OrderDef { id: string; name: string; desc: string; rarity: Rarity; tower?: string; needs?: string[]; locked?: boolean; once?: boolean }

/** `needs`: offered only when one of these towers is available in the run. */
const list: OrderDef[] = [
  { id: 'bp-gun', tower: 'gun', name: 'Чертёж: автопушка', desc: '', rarity: 'common' },
  { id: 'bp-mortar', tower: 'mortar', name: 'Чертёж: миномёт', desc: '', rarity: 'common' },
  { id: 'bp-cryo', tower: 'cryo', name: 'Чертёж: криоизлучатель', desc: '', rarity: 'common' },
  { id: 'bp-tesla', tower: 'tesla', name: 'Чертёж: разрядник', desc: '', rarity: 'uncommon' },
  { id: 'bp-flamer', tower: 'flamer', name: 'Чертёж: огнемёт', desc: '', rarity: 'common' },
  { id: 'bp-post', tower: 'post', name: 'Чертёж: командный пост', desc: '', rarity: 'uncommon' },
  { id: 'bp-laser', tower: 'laser', name: 'Чертёж: лазер', desc: '', rarity: 'uncommon', locked: true },
  { id: 'bp-rail', tower: 'rail', name: 'Чертёж: рельсотрон', desc: '', rarity: 'rare', locked: true },
  { id: 'bp-hive', tower: 'hive', name: 'Чертёж: ангар', desc: '', rarity: 'rare', locked: true },
  { id: 'bp-well', tower: 'well', name: 'Чертёж: гравиколодец', desc: '', rarity: 'rare', locked: true },

  { id: 'supply', name: 'Снабжение', desc: 'Каждый десятый убитый враг приносит ещё 12 кредитов', rarity: 'common' },
  { id: 'fieldkit', name: 'Полевая сборка', desc: 'Первая башня перед каждой волной стоит вдвое дешевле', rarity: 'common' },
  { id: 'medal', name: 'Чистое небо', desc: 'Волна без потерь чинит базу на 1', rarity: 'common' },
  { id: 'salvage', name: 'Реквизиция', desc: 'Проданная башня возвращает всю цену', rarity: 'common' },
  { id: 'warmup', name: 'Боевая готовность', desc: 'Первые 12 секунд волны башни стреляют в полтора раза чаще', rarity: 'common' },
  { id: 'lastline', name: 'Последний рубеж', desc: 'Враги в 10 клетках от базы получают на 40% больше урона', rarity: 'common' },
  { id: 'forward', name: 'Передний край', desc: 'Враги на первых 12 клетках дороги получают на 40% больше урона', rarity: 'common' },
  { id: 'grant', name: 'Экстренный заём', desc: 'Сразу 150 кредитов', rarity: 'common', once: true },
  { id: 'repair', name: 'Ремонт базы', desc: 'Сразу чинит базу на 6', rarity: 'common', once: true },

  { id: 'crossfire', name: 'Перекрёстный огонь', desc: 'Враг, по которому попали три разных вида башен, получает на 25% больше урона', rarity: 'uncommon' },
  { id: 'loner', name: 'Отдельный пост', desc: 'Башня без соседей наносит на 40% больше урона', rarity: 'uncommon' },
  { id: 'phalanx', name: 'Плотный строй', desc: 'Каждый сосед другого вида ускоряет стрельбу на 7%', rarity: 'uncommon' },
  { id: 'heights', name: 'Высотники', desc: 'Каждый уровень высоты даёт ещё и 18% урона', rarity: 'uncommon' },
  { id: 'wildfire', name: 'Верховой пожар', desc: 'Горящий враг при гибели поджигает соседей', rarity: 'uncommon', needs: ['flamer'] },
  { id: 'icebreak', name: 'Ледяная шрапнель', desc: 'Замёрзший враг при гибели взрывается на 20% своей прочности', rarity: 'uncommon', needs: ['cryo'] },
  { id: 'arclight', name: 'Дуговой разряд', desc: 'Молния не теряет силу на врагах со стужей', rarity: 'uncommon', needs: ['tesla'] },
  { id: 'momentum', name: 'Горячие стволы', desc: 'Автопушки не сбрасывают раскрутку между целями', rarity: 'uncommon', needs: ['gun'] },
  { id: 'bigshell', name: 'Тяжёлый снаряд', desc: 'Взрывы башен накрывают на 30% больше', rarity: 'uncommon', needs: ['mortar', 'hive'] },

  { id: 'execute', name: 'Добивание', desc: 'Обычный враг с прочностью ниже 10% погибает сразу', rarity: 'rare' },
  { id: 'chainreact', name: 'Цепная реакция', desc: 'Реакции срабатывают втрое чаще и на 40% сильнее', rarity: 'rare' },
  { id: 'doubletap', name: 'Двойной залп', desc: 'Каждый четвёртый выстрел башни повторяется', rarity: 'rare' },
  { id: 'resonance', name: 'Прямая связь', desc: 'Способность командира заряжается на 40% быстрее', rarity: 'rare' },

  { id: 'redbutton', name: 'Красная кнопка', desc: 'Прорыв к базе подрывает всех врагов в 6 клетках. Раз за волну', rarity: 'legendary' },
  { id: 'dualspec', name: 'Двойной допуск', desc: 'Башня может взять обе специализации', rarity: 'legendary' },
  { id: 'battery', name: 'Орбитальный резерв', desc: 'Способность командира хранит два заряда', rarity: 'legendary' },
];
export const ORDERS: Record<string, OrderDef> = Object.fromEntries(list.map((o) => [o.id, o]));
export const ORDER_IDS = list.map((o) => o.id);
export const RARITY_WEIGHT: Record<Rarity, number> = { common: 10, uncommon: 6, rare: 2.6, legendary: 0.7 };
export const RARITY_NAME: Record<Rarity, string> = { common: 'Обычный', uncommon: 'Необычный', rare: 'Редкий', legendary: 'Легендарный' };
