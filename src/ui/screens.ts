import type { App } from '../app.ts';
import type { RunState, SectorOption } from '../sim/types.ts';
import { SHAPES, SIZE, toWorld, TRAITS } from '../sim/map.ts';
import { TOWERS } from '../sim/content/towers.ts';
import { ENEMIES } from '../sim/content/enemies.ts';
import { ORDERS, RARITY_NAME } from '../sim/content/orders.ts';
import { WORLDS, WORLD_IDS } from '../sim/content/worlds.ts';
import { COMMANDERS, COMMANDER_IDS, THREATS, UNLOCKS } from '../sim/content/commanders.ts';
import type { Quality } from '../render/view.ts';
import { eraseProgress, loadRun, storageBroken } from '../save.ts';
import { consent, setConsent } from '../stats.ts';
import { el, hex, plural, replay } from './dom.ts';
import { icon, ORDER_ICON } from './icons.ts';

export interface Result { won: boolean; quit: boolean; state: RunState; cleared: number; intel: number; news: string[]; tip: string; record: boolean }

/** Every screen that is not the HUD. One main screen at a time; settings may lie on top. */
export class Screens {
  private app: App; private ui: HTMLElement; private main: HTMLElement | null = null; private top: HTMLElement | null = null;
  /** Name of the open screen. */
  open: '' | 'title' | 'setup' | 'arsenal' | 'order' | 'sector' | 'pause' | 'result' | 'error' = '';
  active = 0; private setup = { commander: 'gunner', world: 'moon', threat: 0 };

  constructor(app: App, ui: HTMLElement) {
    this.app = app; this.ui = ui;
    ui.addEventListener('pointerover', (e) => { const b = (e.target as Element).closest?.('.btn, .card, .pick, .opt, .spec, #ctl button'); if (b && e.pointerType === 'mouse' && !b.contains(e.relatedTarget as Node | null)) app.audio.ui('hover'); });
  }
  private show(name: Screens['open'], html: string): HTMLElement {
    this.main?.remove(); this.closeTop(); this.open = name; this.main = el(html, this.ui); document.getElementById('hud')?.classList.toggle('dimmed', name !== 'title'); this.app.audio.setDuck(name === 'pause'); return this.main;
  }
  close(): void { this.main?.remove(); this.main = null; this.closeTop(); this.open = ''; document.getElementById('hud')?.classList.remove('dimmed'); this.app.audio.setDuck(false); }
  closeTop(): boolean { if (!this.top) return false; this.top.remove(); this.top = null; return true; }
  private on(root: HTMLElement, map: Record<string, (b: HTMLElement) => void>): void {
    root.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('[data-a]'); if (!b || (b as HTMLButtonElement).disabled) return; const f = map[b.dataset.a!]; if (f) f(b); });
  }

  // ------------------------------------------------------------------ title

  title(): void {
    const a = this.app, run = loadRun(); let i = 0; const s = (): string => `style="--i:${i++}"`;
    const n = this.show('title', `<div id="title"><h1>ORBITAL<br>BASTION</h1><p>Высадись на планету, протяни дорогу навстречу Рою и собери оборону, которая продержится 20 волн.</p><nav>
      ${run ? `<button class="btn main" data-a="resume" ${s()}>${icon('play')}Продолжить<span class="r">волна ${run.wave}, ${WORLDS[run.world]!.name}</span></button>` : ''}
      <button class="btn ${run ? '' : 'main'}" data-a="new" ${s()}>${icon('strike')}Новая экспедиция</button>
      <button class="btn" data-a="arsenal" ${s()}>${icon('intel')}Арсенал<span class="r" style="color:var(--cyan)">${a.meta.intel}</span></button>
      <button class="btn" data-a="how" ${s()}>${icon('eye')}Как играть</button>
      <button class="btn" data-a="settings" ${s()}>${icon('gear')}Настройки</button></nav>${storageBroken ? '<p style="color:#ff8d7e">Браузер не даёт сохранять прогресс</p>' : ''}</div>`);
    this.on(n, {
      resume: () => { a.audio.ui('pick'); a.resume(); }, new: () => { a.audio.ui('open'); if (a.meta.runs === 0 && !run) a.newRun({ commander: 'gunner', world: 'moon', threat: 0 }); else this.setupRun(); },
      arsenal: () => { a.audio.ui('open'); this.arsenal(); }, how: () => this.how(), settings: () => this.settings(),
    });
  }

  setupRun(): void {
    const a = this.app, m = a.meta, S = this.setup, old = loadRun();
    const hasC = (id: string): boolean => id === 'gunner' || m.unlocked.includes(id), hasW = (id: string): boolean => { const i = WORLD_IDS.indexOf(id); return i === 0 || (m.wins[WORLD_IDS[i - 1]!] ?? 0) > 0; };
    if (!hasC(S.commander)) S.commander = 'gunner'; if (!hasW(S.world)) S.world = 'moon'; const maxT = Math.min(5, m.wins[S.world] ?? 0); S.threat = Math.min(S.threat, maxT);
    const scroll = this.open === 'setup' ? this.main!.querySelector('.sheet')!.scrollTop : 0, again = this.open === 'setup';
    const n = this.show('setup', `<div class="veil"><div class="sheet panel" ${again ? 'style="animation:none"' : ''}><header><h2>Новая экспедиция</h2><button class="btn" data-a="back">${icon('back')}Назад</button></header>
      <h4>Командир</h4><div class="grid">${COMMANDER_IDS.map((id) => { const c = COMMANDERS[id]!, ok = hasC(id); return `<button class="pick w ${S.commander === id ? 'on' : ''} ${ok ? '' : 'locked'}" data-a="c" data-id="${id}" ${ok ? '' : 'disabled'} aria-pressed="${S.commander === id}"><h3>${c.name}</h3><span class="role">${c.role}</span><p>${ok ? `${c.passive}. ${icon(c.ability.id)} ${c.ability.name}` : `${icon('lock')} Открывается в Арсенале`}</p><span class="kit">${c.kit.map((t) => `<img src="${a.portraits[t]}" alt="${TOWERS[t]!.name}">`).join('')}</span></button>`; }).join('')}</div>
      <h4>Планета</h4><div class="grid">${WORLD_IDS.map((id, i) => { const w = WORLDS[id]!, ok = hasW(id), b = m.best[id]; return `<button class="pick ${S.world === id ? 'on' : ''} ${ok ? '' : 'locked'}" data-a="w" data-id="${id}" ${ok ? '' : 'disabled'} aria-pressed="${S.world === id}" style="background:linear-gradient(160deg, ${hex(w.colors.fog)}, ${hex(w.colors.sky)})"><h3>${w.name}</h3><p>${ok ? `${w.ruleName}. ${w.rule}` : `${icon('lock')} Победи на планете ${WORLDS[WORLD_IDS[i - 1]!]!.name}`}</p>${b ? `<span class="best">Рекорд: ${b} ${plural(b, 'волна', 'волны', 'волн')}</span>` : ''}</button>`; }).join('')}</div>
      <h4>Угроза</h4><div style="display:flex;gap:16px;align-items:center;flex-wrap:wrap"><div class="threat">${THREATS.map((_, i) => `<button data-a="t" data-id="${i}" class="${i === S.threat ? 'on' : ''}" ${i > maxT ? 'disabled' : ''} aria-label="Угроза ${i}">${i}</button>`).join('')}</div><span>${S.threat ? THREATS.slice(1, S.threat + 1).map((t) => t.desc.replace(/^И /, '').replace(/^./, (c) => c.toUpperCase())).join('. ') : THREATS[0]!.desc}.${maxT < 5 ? ` <span style="color:var(--dim)">Победа откроет следующую.</span>` : ''}</span></div>
      <div class="end"><span style="color:#ffb3a8">${old ? `Текущая экспедиция (волна ${old.wave}) закончится, разведданные за неё начислятся` : ''}</span><button class="btn main" data-a="go" style="min-width:210px;min-height:60px;font-size:1.2em">${icon('strike')}Высадка</button></div></div></div>`);
    n.querySelector('.sheet')!.scrollTop = scroll; if (again) n.style.animation = 'none';
    this.on(n, { back: () => { a.audio.ui('close'); this.title(); }, c: (b) => { S.commander = b.dataset.id!; a.audio.ui('select'); this.setupRun(); }, w: (b) => { S.world = b.dataset.id!; a.audio.ui('select'); this.setupRun(); }, t: (b) => { S.threat = +b.dataset.id!; a.audio.ui('select'); this.setupRun(); }, go: () => { a.audio.ui('pick'); a.newRun({ ...S }); } });
  }

  arsenal(): void {
    const a = this.app, m = a.meta, again = this.open === 'arsenal';
    const n = this.show('arsenal', `<div class="veil" ${again ? 'style="animation:none"' : ''}><div class="sheet panel" ${again ? 'style="animation:none"' : ''}><header><h2>Арсенал</h2><span class="money">${icon('intel')}${m.intel}</span><button class="btn" data-a="back">${icon('back')}Назад</button></header><p style="color:var(--dim);margin:8px 0 16px">Разведданные приходят после каждой экспедиции, даже проигранной. Чертежи отсюда попадают в приказы.</p>
      <div class="grid">${UNLOCKS.map((u) => {
        const have = m.unlocked.includes(u.target), t = TOWERS[u.target], c = COMMANDERS[u.target], can = m.intel >= u.cost;
        return `<button class="pick w ${have ? 'on' : ''}" data-a="buy" data-id="${u.id}" ${have ? 'disabled' : ''}><h3>${t ? t.name : `${c!.name}, ${c!.role.toLowerCase()}`}</h3><p>${t ? t.desc : `${c!.passive}. ${c!.ability.name}: ${c!.ability.desc.toLowerCase()}`}</p><span class="kit" style="justify-content:space-between;align-items:center;width:100%"><span>${(t ? [u.target] : c!.kit).map((x) => `<img src="${a.portraits[x]}" alt="">`).join('')}</span><span class="money" style="${have ? 'color:var(--green)' : can ? '' : 'color:#ff8d7e'}">${have ? 'Открыто' : `${icon('intel')}${u.cost}`}</span></span></button>`;
      }).join('')}</div></div></div>`);
    this.on(n, { back: () => { a.audio.ui('close'); this.title(); }, buy: (b) => { const u = UNLOCKS.find((x) => x.id === b.dataset.id)!; if (m.intel < u.cost) { a.audio.ui('deny'); replay(b, 'shake'); return; } m.intel -= u.cost; m.unlocked.push(u.target); a.saveMeta(); a.audio.ui('rare'); this.arsenal(); } });
  }

  // ------------------------------------------------------------ between waves

  order(): void {
    const a = this.app, g = a.game!, st = g.st, can = st.credits >= g.rerollCost();
    const n = this.show('order', `<div class="veil"><h2>Выбери приказ</h2><p class="sub">Он действует до конца экспедиции</p><div class="cards">${st.choices.map((id, i) => {
      const o = ORDERS[id]!, t = o.tower ? TOWERS[o.tower]! : null;
      return `<button class="card ${o.rarity}" style="--i:${i}" data-a="pick" data-id="${id}"><span class="rar">${RARITY_NAME[o.rarity]}</span><span class="pic">${t ? `<img src="${a.portraits[t.id]}" alt="">` : icon(ORDER_ICON[id] ?? 'star')}</span><h3>${t ? t.name : o.name}</h3><p>${t ? t.desc : o.desc}</p>${t ? `<span class="foot">Чертёж, ${t.cost} ${icon('credits')}</span>` : ''}</button>`;
    }).join('')}</div><div class="tools keep"><button class="btn" data-a="re" aria-disabled="${!can}">${icon('reroll')}Другие приказы: ${g.rerollCost()}</button><button class="btn" data-a="skip">${icon('credits')}Пропустить: +${g.skipValue()}</button><button class="btn" data-a="peek">${icon('eye')}<span>Карта</span></button></div></div>`);
    const best = st.choices.some((id) => ORDERS[id]!.rarity === 'legendary'); st.choices.forEach((_, i) => setTimeout(() => a.audio.ui('card'), i * 90)); if (best) setTimeout(() => a.audio.ui('rare'), 330);
    let busy = false;
    this.on(n, {
      pick: (b) => { if (busy) return; busy = true; a.audio.ui('pick'); for (const c of n.querySelectorAll('.card')) c.classList.add(c === b ? 'took' : 'gone'); setTimeout(() => { if (this.main !== n) return; g.pickOrder(b.dataset.id!); a.changed(); }, 380); },
      re: (b) => { if (busy) return; if (g.reroll()) { a.audio.ui('coin'); a.changed(); } else { a.audio.ui('deny'); replay(b, 'shake'); } },
      skip: () => { if (busy) return; busy = true; a.audio.ui('coin'); g.pickOrder(null); a.changed(); },
      peek: (b) => { const p = n.classList.toggle('peek'); a.audio.ui(p ? 'close' : 'open'); b.querySelector('span')!.textContent = p ? 'К приказам' : 'Карта'; },
    });
  }

  private mini(o: SectorOption): string {
    const at = (p: readonly [number, number]): [number, number] => { const [x, z] = toWorld(o, p); return [x - o.cx * SIZE + 0.5, z - o.cz * SIZE + 0.5]; };
    const paths = SHAPES[o.shape].exits.map((e) => { const p = e.path.map(at), edge = (x: number, z: number): [number, number] => [x < 1 ? 0 : x > 6 ? 7 : x, z < 1 ? 0 : z > 6 ? 7 : z]; return [edge(...p[0]!), ...p, edge(...p.at(-1)!)].map((q) => q.join()).join(' '); });
    const ends = SHAPES[o.shape].exits.map((e) => at(e.path.at(-1)!)), start = at(SHAPES[o.shape].exits[0]!.path[0]!);
    return `<svg class="map" viewBox="-.3 -.3 7.6 7.6" aria-hidden="true"><rect width="7" height="7" fill="#1b2a38" stroke="#3b5468" stroke-width=".12"/>${paths.map((p) => `<polyline points="${p}" fill="none" stroke="#ffb03a" stroke-width=".85" stroke-linejoin="round"/>`).join('')}<circle cx="${start[0]}" cy="${start[1]}" r=".55" fill="#5fd4ff"/>${ends.map(([x, y]) => `<path d="M${x - 0.7} ${y - 0.7}l1.4 1.4m0 -1.4l-1.4 1.4" stroke="#ff4b38" stroke-width=".42"/>`).join('')}</svg>`;
  }
  sector(): void {
    const a = this.app, g = a.game!, st = g.st; this.active = 0;
    const n = this.show('sector', `<div id="sector"><div class="panel say">Куда продлить дорогу?</div><div class="opts">${st.options.map((o, i) => `<button class="opt panel" data-a="see" data-i="${i}">${this.mini(o)}<h3>${TRAITS[o.trait].name}</h3><span class="d">${TRAITS[o.trait].desc}</span><span class="m"><span>${icon('road')} <b>+${o.length}</b> ${plural(o.length, 'клетка', 'клетки', 'клеток')}</span>${o.exits > 1 ? `<span class="w">${icon('breach')} ещё ${o.exits - 1} ${plural(o.exits - 1, 'прорыв', 'прорыва', 'прорывов')}</span><span class="g">+${o.bonus} ${icon('credits')}</span>` : ''}</span></button>`).join('')}</div><button class="btn main" data-a="go" style="min-width:240px;min-height:56px">${icon('road')}Занять сектор</button></div>`);
    this.on(n, { see: (b) => { this.look(+b.dataset.i!); a.audio.ui('select'); }, go: () => this.takeSector() });
    this.look(0, false);
  }
  look(i: number, fly = true): void {
    const a = this.app, o = a.game!.st.options[i]; if (!o || this.open !== 'sector') return; this.active = i; this.main!.querySelectorAll('.opt').forEach((b, j) => { b.classList.toggle('on', i === j); b.setAttribute('aria-pressed', String(i === j)); });
    a.view.showSectors(a.game!.st.options, i); if (fly || !this.seen(o)) { const k = innerWidth < 640 ? 6 : 3, y = a.view.cam.yaw; a.flyTo(o.cx * SIZE + 3 + Math.sin(y) * k, o.cz * SIZE + 3 + Math.cos(y) * k, 21); }
  }
  private seen(o: SectorOption): boolean { const p = this.app.view.project(o.cx * SIZE + 3, 0.3, o.cz * SIZE + 3); return !p.behind && p.x > 80 && p.x < innerWidth - 80 && p.y > 80 && p.y < innerHeight - 220; }
  takeSector(): void { const a = this.app; if (this.open !== 'sector' || !a.game!.pickSector(this.active)) return; a.view.showSectors(null, -1); a.changed(); }

  // ----------------------------------------------------------------- run menus

  pause(): void {
    const a = this.app, st = a.game!.st; const n = this.show('pause', `<div class="veil"><div class="sheet small panel"><h2 style="text-align:center">Пауза</h2><p style="text-align:center;color:var(--dim);margin:6px 0 20px">${WORLDS[st.world]!.name}, волна ${st.wave}, угроза ${st.threat}</p><div style="display:grid;gap:10px"><button class="btn main" data-a="go" style="min-height:58px">${icon('play')}Продолжить</button><button class="btn" data-a="how">${icon('eye')}Как играть</button><button class="btn" data-a="settings">${icon('gear')}Настройки</button><button class="btn" data-a="menu">${icon('back')}В меню${st.phase === 'wave' ? ', волна начнётся заново' : ''}</button><button class="btn danger" data-a="end">${icon('cross')}Закончить экспедицию</button></div></div></div>`);
    this.on(n, { go: () => a.closePause(), how: () => this.how(), settings: () => this.settings(), menu: () => { a.audio.ui('close'); a.toTitle(); }, end: (b) => { if (b.dataset.sure) a.finish(false, true); else { b.dataset.sure = '1'; b.innerHTML = 'Точно закончить? Нажми ещё раз'; a.audio.ui('tick'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.innerHTML = `${icon('cross')}Закончить экспедицию`; } }, 3500); } } });
  }
  private sheet(html: string, small = true): HTMLElement { this.closeTop(); this.app.audio.ui('open'); this.top = el(`<div class="veil" style="z-index:5"><div class="sheet ${small ? 'small' : ''} panel">${html}</div></div>`, this.ui); return this.top; }

  settings(): void {
    const a = this.app, s = a.settings, seg = (k: string, list: [string | number | boolean, string][], v: unknown): string => `<div class="seg" role="group">${list.map(([x, t]) => `<button data-a="set" data-k="${k}" data-v="${x}" class="${x === v ? 'on' : ''}" aria-pressed="${x === v}">${t}</button>`).join('')}</div>`;
    const range = (k: string, name: string, v: number): string => `<label for="s-${k}">${name}</label><input id="s-${k}" type="range" min="0" max="1" step=".05" value="${v}" data-k="${k}">`;
    const n = this.sheet(`<header><h2>Настройки</h2><button class="btn" data-a="close">Готово</button></header><div class="set" style="margin-top:18px">${range('sfx', 'Звуки', s.sfx)}${range('music', 'Музыка', s.music)}${range('shake', 'Тряска камеры', s.shake)}
      <span>Красная вспышка при уроне</span>${seg('flashes', [[true, 'Полная'], [false, 'Слабая']], s.flashes)}<span>Размер текста</span>${seg('text', [[0.9, 'Мелкий'], [1, 'Обычный'], [1.15, 'Крупный']], s.text)}<span>Графика</span>${seg('quality', [['low', 'Низкая'], ['medium', 'Средняя'], ['high', 'Высокая']], s.quality)}
      ${document.fullscreenEnabled ? `<span>Полный экран</span>${seg('full', [[true, 'Да'], [false, 'Нет']], !!document.fullscreenElement)}` : ''}${consent() === 'off' ? '' : `<span>Статистика <a href="/privacy.html" target="_blank" style="color:var(--cyan)">что это</a></span>${seg('stats', [[true, 'Да'], [false, 'Нет']], consent() === 'yes')}`}</div>${a.mode === 'title' ? `<div class="end"><span style="color:var(--dim)">Настройки останутся</span><button class="btn danger" data-a="erase">Стереть прогресс</button></div>` : ''}`);
    n.addEventListener('input', (e) => { const i = e.target as HTMLInputElement; if (i.dataset.k) { (s as unknown as Record<string, number>)[i.dataset.k] = +i.value; a.applySettings(); if (i.dataset.k === 'sfx') a.audio.ui('tick'); if (i.dataset.k === 'shake') a.view.addTrauma(0.6); } });
    this.on(n, {
      close: () => { a.audio.ui('close'); this.closeTop(); },
      set: (b) => { const k = b.dataset.k!, raw = b.dataset.v!, v = raw === 'true' ? true : raw === 'false' ? false : Number.isNaN(+raw) ? raw : +raw; a.audio.ui('select'); for (const c of b.parentElement!.children) c.classList.toggle('on', c === b); if (k === 'stats') { setConsent(v === true); return; } if (k === 'full') { if (v) void document.documentElement.requestFullscreen().catch(() => {}); else void document.exitFullscreen().catch(() => {}); return; } (s as unknown as Record<string, unknown>)[k] = v; if (k === 'quality') a.view.setQuality(v as Quality); a.applySettings(); },
      erase: (b) => { if (!b.dataset.sure) { b.dataset.sure = '1'; b.textContent = 'Стереть навсегда? Нажми ещё раз'; a.audio.ui('tick'); return; } eraseProgress(); a.reloadMeta(); a.audio.ui('close'); this.title(); },
    });
  }
  how(): void {
    const it = (i: string, t: string, d: string): string => `<div>${icon(i)}<span><b>${t}.</b> ${d}</span></div>`;
    const n = this.sheet(`<header><h2>Как играть</h2><button class="btn" data-a="close">Понятно</button></header><div class="how" style="margin-top:18px">
      ${it('shield', 'Цель', 'Не пусти Рой к базе и продержись 20 волн. Дошедший враг снимает прочность')}${it('road', 'Дорога растёт', 'После волны ты сам решаешь, куда её продлить. Длиннее дорога, дольше Рой под огнём')}
      ${it('peak', 'Высоты', 'С плато башня стреляет дальше: +12% за уровень')}${it('up', 'Специализация', 'После третьего уровня у башни есть выбор из двух путей')}
      ${it('fire', 'Термоудар', 'Стужа и огонь: сильный удар по цели')}${it('ice', 'Раскол', 'Заморозь врага и попади миномётом или рельсотроном')}
      ${it('bolt', 'Плазма', 'Горение и молния: взрыв по площади')}${it('chain', 'Сверхпроводник', 'Стужа и молния: разряд по всем соседям')}
      ${it('air', 'Осы', 'Летят напрямик и не видны миномёту с огнемётом')}${it('credits', 'Кредиты', 'За врагов, волны и буровые на руде. Разветвление дороги платит сразу')}</div>
      ${document.documentElement.classList.contains('touch') ? '' : '<p style="margin-top:18px;color:var(--dim)">Пробел: начать волну и пауза. 1–9: башни. F: способность командира. U: улучшить. X: продать. Tab: скорость. H: к базе. Правая кнопка мыши крутит карту и отменяет выбор.</p>'}`, false);
    this.on(n, { close: () => { this.app.audio.ui('close'); this.closeTop(); } });
  }

  result(r: Result): void {
    const a = this.app, st = r.state, hp = st.hp / st.maxHp, score = hp * 0.6 + (st.stats.perfect / 20) * 0.4, rank = score > 0.88 ? 'S' : score > 0.7 ? 'A' : score > 0.45 ? 'B' : 'C';
    const by = new Map<string, number>(); for (const t of st.towers) by.set(t.type, (by.get(t.type) ?? 0) + t.damage); const top = [...by].filter(([, d]) => d > 0).sort((x, y) => y[1] - x[1]).slice(0, 3), sum = [...by.values()].reduce((x, y) => x + y, 0) || 1;
    const min = Math.floor(st.stats.time / 60), nums: [string, string][] = [[String(r.cleared), plural(r.cleared, 'волна отбита', 'волны отбито', 'волн отбито')], [String(st.stats.kills), 'врагов убито'], [String(st.stats.reactions), plural(st.stats.reactions, 'реакция', 'реакции', 'реакций')], [`${min}:${String(Math.floor(st.stats.time % 60)).padStart(2, '0')}`, 'время боя']];
    const n = this.show('result', `<div class="veil"><div id="res" class="sheet small panel"><h2 style="color:${r.won ? 'var(--amber)' : r.quit ? '' : 'var(--red)'}">${r.won ? 'База удержана' : r.quit ? 'Экспедиция свёрнута' : 'База потеряна'}</h2>${r.won ? `<div class="rank" aria-label="Оценка ${rank}">${rank}</div>` : `<p style="margin-top:10px">${r.tip}</p>`}
      <div class="nums">${nums.map(([v, t], i) => `<div style="--i:${i}"><b>${v}</b>${t}</div>`).join('')}</div>${top.length ? `<div class="tools">${top.map(([id, d]) => `<span style="display:flex;align-items:center"><img src="${a.portraits[id]}" alt="${TOWERS[id]!.name}" width="60" height="60"><b class="num">${Math.round((d / sum) * 100)}%</b></span>`).join('')}<span style="align-self:center;color:var(--dim)">доля урона</span></div>` : ''}
      <div class="money" style="margin:14px 0 6px;font-size:1.8em">${icon('intel')}<span data-n>+0</span></div>${[...(r.record ? ['Новый рекорд на этой планете'] : []), ...r.news].map((x) => `<p style="color:var(--green)">${x}</p>`).join('')}
      <div style="display:grid;gap:10px;margin-top:18px">${r.won ? `<button class="btn main" data-a="endless">${icon('wave')}Держаться дальше</button>` : `<button class="btn main" data-a="again">${icon('reroll')}Ещё раз</button>`}<button class="btn" data-a="menu">${icon('back')}В меню</button></div></div></div>`);
    const out = n.querySelector('[data-n]')!; let shown = 0; const up = window.setInterval(() => { if (!n.isConnected || shown >= r.intel) { clearInterval(up); if (n.isConnected) a.audio.ui('star'); return; } shown = Math.min(r.intel, shown + Math.max(1, Math.ceil(r.intel / 26))); out.textContent = `+${shown}`; a.audio.ui('tick'); }, 42);
    this.on(n, { again: () => { a.audio.ui('open'); this.setup = { commander: st.commander, world: st.world, threat: st.threat }; this.setupRun(); }, menu: () => { a.audio.ui('close'); a.toTitle(); }, endless: () => { a.audio.ui('pick'); a.endless(); } });
  }
  lossTip(leaks: Map<string, number>): string {
    const top = [...leaks].sort((x, y) => y[1] - x[1])[0]?.[0]; if (!top) return 'Рой прошёл.'; const d = ENEMIES[top]!;
    if (d.fly && !d.boss) return 'Больше всего урона нанесли осы. По воздуху бьют автопушка, разрядник, криоизлучатель, лазер и рельсотрон: ставь их ближе к базе.';
    if (d.boss) return `${d.name} дошёл до базы. По боссам хороши лазер, осадный миномёт и Плазма.`;
    if (d.armor) return `Больше всего урона нанёс ${d.name.toLowerCase()}. Броня гасит слабые попадания, а огонь её не замечает.`;
    if (d.id === 'mite' || d.id === 'brood') return 'База не выдержала толпы клещей. Их снимают миномёт, огнемёт и разрядник.';
    return `Больше всего урона нанёс враг «${d.name}». Поставь криоизлучатель у поворота, где дорога дольше остаётся под огнём.`;
  }

  error(e: unknown): void {
    const text = e instanceof Error ? `${e.message}\n${e.stack ?? ''}` : String(e); const g = this.app.game?.st;
    const n = this.show('error', `<div class="veil" style="z-index:8"><div class="sheet small panel"><h2>Сбой</h2><p style="margin:12px 0 20px">Игра споткнулась на ошибке. Экспедиция сохранена на начале последней волны.</p><div style="display:grid;gap:10px"><button class="btn main" data-a="again">Загрузить сохранение</button><button class="btn" data-a="copy">Скопировать сведения об ошибке</button></div></div></div>`);
    this.on(n, { again: () => location.reload(), copy: (b) => { void navigator.clipboard.writeText(`${text}\nseed ${g?.seed} wave ${g?.wave} world ${g?.world} phase ${g?.phase}`).then(() => { b.textContent = 'Скопировано'; }); } });
  }
}
