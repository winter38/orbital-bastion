import type { App } from '../app.ts';
import type { GameEvent, Spec, TargetMode, Tower } from '../sim/types.ts';
import { FINAL_WAVE } from '../sim/game.ts';
import { TOWERS } from '../sim/content/towers.ts';
import { ENEMIES } from '../sim/content/enemies.ts';
import { ORDERS } from '../sim/content/orders.ts';
import { el, isTouch, num, replay, text } from './dom.ts';
import { icon, ORDER_ICON } from './icons.ts';

const MODES: [TargetMode, string][] = [['first', 'Первый'], ['last', 'Последний'], ['strong', 'Крепкий'], ['near', 'Ближний']];
interface Fly { n: HTMLElement; x: number; y: number; z: number; t: number }

export class Hud {
  root: HTMLElement; private app: App;
  private hp: HTMLElement; private cr: HTMLElement; private wave: HTMLElement; private bar: HTMLElement; private next: HTMLElement; private orders: HTMLElement;
  private start: HTMLElement; private abil: HTMLElement; private sel: HTMLElement; private tip: HTMLElement; private bossBar: HTMLElement; private tags: HTMLElement; private flies: HTMLElement; private arrow: HTMLElement;
  private shownCredits = 0; private lastCredits = 0; private lastHp = -1; private selKey = ''; private barKey = ''; private nextKey = ''; private orderKey = ''; private wasReady = false; private frame = 0;
  private fly: Fly[] = []; private flyAt = new Map<string, number>(); private tipFor: 'bar' | 'order' | 'foe' | null = null; private bossId = -1;
  private hintNow: { id: string; n: HTMLElement; until: number } | null = null; private hintQueue: { id: string; html: string; time: number }[] = [];

  constructor(app: App, ui: HTMLElement) {
    this.app = app;
    this.tags = el('<div style="inset:0"></div>', ui); this.flies = el('<div style="inset:0"></div>', ui);
    this.root = el('<div id="hud" class="off"></div>', ui);
    const own = el('<div id="own"></div>', this.root);
    this.hp = el(`<div id="hp" class="stat panel" role="status" aria-label="Прочность базы">${icon('shield')}<span class="num"></span><span class="cells"></span></div>`, own);
    this.cr = el(`<div id="cr" class="stat panel" aria-label="Кредиты">${icon('credits')}<span class="num"></span></div>`, own);
    this.wave = el('<div id="wave" class="panel"><div class="t"></div><div class="meter"><i></i></div></div>', this.root);
    this.bossBar = el('<div id="boss" class="panel hide"><img alt=""><b></b><div class="meter"><i class="ghost"></i><i class="hp"></i><i class="sh"></i></div></div>', this.root);
    const ctl = el(`<div id="ctl" class="panel">${[1, 2, 3].map((n) => `<button data-speed="${n}" aria-label="Скорость ${n}">${n}×</button>`).join('')}<button data-pause aria-label="Меню">${icon('pause')}</button></div>`, this.root);
    ctl.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; if (b.dataset.speed) app.setSpeed(+b.dataset.speed); else app.openPause(); });
    this.next = el('<div id="next" class="panel side"></div>', this.root);
    this.orders = el('<div id="orders" class="side"></div>', this.root);
    this.bar = el('<div id="bar" class="panel"></div>', this.root);
    const go = el('<div id="go"></div>', this.root);
    this.abil = el(`<button id="abil" class="hide"></button>`, go); this.start = el(`<button id="start" class="btn main">${icon('play')}<span>Начать волну</span><kbd>Пробел</kbd></button>`, go);
    this.start.onclick = () => app.startWave(); this.abil.onclick = () => app.toggleAim();
    this.tip = el('<div id="tip" class="panel hide"></div>', this.root); this.sel = el('<div id="sel" class="panel hide"></div>', this.root);
    this.arrow = el(`<div class="arrow hide">${icon('play')}</div>`, ui);
    this.bindBar(); this.bindSel();
    this.orders.addEventListener('pointerover', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) this.orderTip(b.dataset.id!); });
    this.orders.addEventListener('pointerout', () => this.hideTip('order'));
    this.orders.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) this.orderTip(b.dataset.id!); });
    this.tags.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); const r = b && app.game?.map.routes[+b.dataset.r!]; if (r) { app.flyTo(r.entry[0], r.entry[1]); app.audio.ui('select'); } });
  }

  load(): void {
    const g = this.app.game!; this.shownCredits = this.lastCredits = g.st.credits; this.lastHp = -1; this.selKey = this.barKey = this.nextKey = ''; this.orderKey = '-'; this.bossId = -1; this.wasReady = true;
    this.hp.querySelector('.cells')!.innerHTML = '<i></i>'.repeat(Math.min(20, g.st.maxHp));
    this.abil.innerHTML = `${icon(g.commander.ability.id)}<kbd>F</kbd><span class="n hide"></span>`; this.abil.setAttribute('aria-label', g.commander.ability.name);
    this.clearHints(); this.flies.replaceChildren(); this.fly = []; this.root.classList.remove('off');
    for (const n of this.root.querySelectorAll<HTMLElement>('#own,#wave,#ctl')) { n.style.animation = 'none'; void n.offsetWidth; n.style.animation = ''; }
  }
  hide(): void { this.root.classList.add('off'); this.tags.replaceChildren(); this.flies.replaceChildren(); this.fly = []; this.arrow.classList.add('hide'); this.tagKey = ''; this.clearHints(); }

  // ------------------------------------------------------------------- tower bar

  private bindBar(): void {
    const app = this.app; let drag: { id: string; x: number; y: number; on: boolean; was: boolean } | null = null;
    this.bar.addEventListener('pointerover', (e) => { const b = (e.target as Element).closest<HTMLElement>('.tw'); if (b && e.pointerType === 'mouse') { this.towerTip(b.dataset.id!); app.audio.ui('hover'); } });
    this.bar.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse') this.hideTip('bar'); });
    this.bar.addEventListener('pointerdown', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('.tw'); if (!b || e.button !== 0) return;
      drag = { id: b.dataset.id!, x: e.clientX, y: e.clientY, on: false, was: app.placing === b.dataset.id }; b.setPointerCapture(e.pointerId);
    });
    this.bar.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (!drag.on && drag.y - e.clientY > 14) { drag.on = app.pickTower(drag.id); if (!drag.on) { drag = null; return; } }
      if (drag.on) app.hoverAt(e.clientX, e.clientY - (e.pointerType === 'mouse' ? 0 : 56));
    });
    const up = (e: PointerEvent): void => {
      if (!drag) return; const d = drag; drag = null;
      if (d.on) { const over = document.elementFromPoint(e.clientX, e.clientY); if (e.type === 'pointerup' && !over?.closest('#bar')) app.placeHere(true); else app.cancel(); return; }
      if (e.type === 'pointerup') { if (d.was) app.cancel(); else app.pickTower(d.id); }
    };
    this.bar.addEventListener('pointerup', up); this.bar.addEventListener('pointercancel', up);
    this.bar.addEventListener('click', (e) => { if (e.detail === 0) { const b = (e.target as Element).closest<HTMLElement>('.tw'); if (b) app.pickTower(b.dataset.id!); } });
  }
  private drawBar(): void {
    const g = this.app.game!, key = g.st.blueprints.join();
    if (key !== this.barKey) {
      this.barKey = key;
      this.bar.innerHTML = g.st.blueprints.map((id, i) => `<button class="tw" data-id="${id}" aria-label="${TOWERS[id]!.name}"><img src="${this.app.portraits[id]}" alt="" draggable="false"><span class="cost"></span>${i < 10 ? `<kbd>${(i + 1) % 10}</kbd>` : ''}</button>`).join('');
    }
    for (const b of this.bar.children as HTMLCollectionOf<HTMLElement>) {
      const id = b.dataset.id!, cost = g.buildCost(id); text(b.querySelector('.cost')!, String(cost));
      b.classList.toggle('poor', g.st.credits < cost); b.classList.toggle('on', this.app.placing === id);
    }
  }
  towerTip(id: string): void {
    const g = this.app.game!, d = TOWERS[id]!, s = [];
    if (d.damage && d.type) s.push(`<span title="Урон">${icon('damage')}<b>${num(d.damage)}</b></span>`, `<span title="Темп">${icon('rate')}<b>${num(d.rate)}/с</b></span>`);
    if (d.range > 1.6) s.push(`<span title="Дальность">${icon('range')}<b>${num(d.range)}</b></span>`);
    if (d.air) s.push(`<span>${icon('air')}<b>бьёт по воздуху</b></span>`); if (d.income) s.push(`<span>${icon('credits')}<b>+${d.income} за волну</b></span>`);
    this.tip.innerHTML = `<h3>${d.name}</h3><div class="role">${d.role}</div><p>${d.desc}</p><div class="row">${s.join('')}</div>`;
    this.tipFor = 'bar'; this.tip.classList.remove('hide'); if (g.st.credits < g.buildCost(id)) this.tip.insertAdjacentHTML('beforeend', `<div class="row"><span style="color:#ff8d7e">Не хватает ${g.buildCost(id) - Math.floor(g.st.credits)} кредитов</span></div>`);
  }
  private orderTip(id: string): void { const o = ORDERS[id]!; this.tip.innerHTML = `<h3>${o.name}</h3><p>${o.desc}</p>`; this.tipFor = 'order'; this.tip.classList.remove('hide'); }
  foeTip(kind: string, elite: boolean, hp: number, max: number, state: string[]): void {
    const d = ENEMIES[kind]!; this.tip.innerHTML = `<h3>${d.name}${elite ? ', элитный' : ''}</h3><p>${d.desc}</p><div class="row"><span>${icon('heart')}<b>${Math.ceil(hp)} / ${Math.ceil(max)}</b></span>${state.map((s) => `<span>${s}</span>`).join('')}</div>`;
    this.tipFor = 'foe'; this.tip.classList.remove('hide');
  }
  hideTip(kind?: 'bar' | 'order' | 'foe'): void { if (this.tipFor && (!kind || kind === this.tipFor)) { this.tipFor = null; this.tip.classList.add('hide'); } }

  // ------------------------------------------------------------------ tower panel

  private bindSel(): void {
    this.sel.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('button'), a = this.app, id = a.selected; if (!b || id === null) return;
      if (b.dataset.do === 'up') a.upgrade(); else if (b.dataset.do === 'sell') a.sell(); else if (b.dataset.do === 'close') a.cancel();
      else if (b.dataset.spec) a.specialise(b.dataset.spec as Spec); else if (b.dataset.mode) { a.game!.setMode(id, b.dataset.mode as TargetMode); a.audio.ui('press'); this.selKey = ''; a.saveSoon(); }
    });
  }
  denySel(): void { const b = this.sel.querySelector('.btn.main, .spec:not(.have)'); if (b) replay(b, 'shake'); }
  denyBar(id: string): void { const b = this.bar.querySelector(`[data-id=${id}]`); if (b) replay(b, 'shake'); replay(this.cr, 'shake'); }
  private rows(t: Tower): string {
    const g = this.app.game!, s = g.statsOf(t), n = t.level < 2 ? g.computeStats({ ...t, level: t.level + 1 }) : null, out: string[] = [];
    const row = (name: string, a: number, b: number | undefined, f = num): void => { if (a > 0) out.push(`<tr><td>${name}</td><td>${f(a)}${b !== undefined && f(b) !== f(a) ? `<u>${f(b)}</u>` : ''}</td></tr>`); };
    if (t.type === 'post') row('Усиление соседей', s.damage, n?.damage, (x) => `${Math.round(x * 100)}%`);
    else if (t.type === 'drill') row('Кредиты за волну', s.income, n?.income);
    else {
      row('Урон', s.damage, n?.damage); if (t.type === 'well') out.push(`<tr><td>Рывок</td><td>раз в ${num(1 / s.rate)} с</td></tr>`); else row('Выстрелов в секунду', s.rate, n?.rate);
      row('Дальность', s.range, n?.range); row('Радиус взрыва', s.splash, n?.splash); if (t.type === 'tesla') row('Целей в цепи', s.chain, n?.chain); row('Дронов', s.count, n?.count);
      out.push('<tr><td>Нанесено урона</td><td data-dmg></td></tr>');
    }
    return `<table>${out.join('')}</table>`;
  }
  private drawSel(): void {
    const a = this.app, g = a.game!, t = a.selected === null ? undefined : g.st.towers.find((x) => x.id === a.selected);
    if (!t) { if (this.selKey) { this.selKey = ''; this.sel.classList.add('hide'); } return; }
    const d = TOWERS[t.type]!, s = g.statsOf(t), cost = g.upgradeCost(t), open = (['a', 'b'] as Spec[]).filter((x) => g.canSpec(t, x));
    const key = [t.id, t.level, t.specs.join(''), t.mode, num(s.damage), num(s.rate), num(s.range), cost, open.join('')].join('|');
    if (key !== this.selKey) {
      const fresh = !this.selKey.startsWith(t.id + '|'); this.selKey = key;
      const spec = (x: Spec): string => { const p = d.specs[x === 'a' ? 0 : 1], have = t.specs.includes(x); if (!have && !open.includes(x) && t.level >= 2) return ''; if (t.level < 2) return ''; return `<button class="spec ${have ? 'have' : ''}" data-spec="${x}" ${have ? '' : `data-cost="${cost}"`}><b>${p.name}<span>${have ? 'взята' : cost}</span></b><small>${p.desc}</small></button>`; };
      const shoots = d.type !== null && t.type !== 'cryo' && t.type !== 'tesla';
      this.sel.innerHTML = `<div class="top"><img src="${a.portraits[t.type]}" alt=""><div><h3>${d.name}</h3><div class="role">${d.role}</div><div class="pips" aria-label="Уровень ${t.level + 1} из 4">${[0, 1, 2, 3].map((i) => `<i class="${i <= t.level ? 'on' : ''}"></i>`).join('')}</div></div></div>
        ${this.rows(t)}${shoots ? `<h4>Цель</h4><div class="seg">${MODES.map(([m, n]) => `<button data-mode="${m}" class="${m === t.mode ? 'on' : ''}">${n}</button>`).join('')}</div>` : ''}
        ${t.level < 2 ? `<button class="btn main wide" data-do="up" data-cost="${cost}">${icon('up')}Улучшить: ${cost}</button>` : `<h4>${open.length ? 'Выбери специализацию' : 'Специализация'}</h4>${spec('a')}${spec('b')}`}
        <button class="btn danger wide" data-do="sell" style="margin:0">${icon('sell')}Продать: +${g.sellValue(t)}</button>`;
      this.sel.classList.remove('hide'); if (fresh) { this.sel.style.animation = 'none'; void this.sel.offsetWidth; this.sel.style.animation = ''; } else replay(this.sel.querySelector('.pips')!, 'bump');
    }
    for (const b of this.sel.querySelectorAll<HTMLElement>('[data-cost]')) b.setAttribute('aria-disabled', String(g.st.credits < +b.dataset.cost!));
    const dm = this.sel.querySelector('[data-dmg]'); if (dm) text(dm, Math.round(t.damage).toLocaleString('ru'));
  }

  // --------------------------------------------------------------------- frame

  update(dt: number): void {
    const a = this.app, g = a.game; if (!g || a.mode !== 'run') return; const st = g.st; this.frame++;
    if (st.credits > this.lastCredits + 0.5 && this.frame > 5) replay(this.cr, 'bump'); this.lastCredits = st.credits;
    this.shownCredits += (st.credits - this.shownCredits) * Math.min(1, dt * 12); if (Math.abs(this.shownCredits - st.credits) < 1) this.shownCredits = st.credits;
    text(this.cr.querySelector('.num')!, String(Math.floor(this.shownCredits)));
    if (st.hp !== this.lastHp) {
      if (this.lastHp >= 0) replay(this.hp, st.hp < this.lastHp ? 'shake' : 'bump'); this.lastHp = st.hp; text(this.hp.querySelector('.num')!, String(Math.max(0, st.hp)));
      const cells = this.hp.querySelectorAll('.cells i'); cells.forEach((c, i) => c.classList.toggle('on', i < Math.ceil((st.hp / st.maxHp) * cells.length)));
      setTimeout(() => this.hp.classList.toggle('low', st.hp <= st.maxHp * 0.3), 320);
    }
    const wave = st.phase === 'wave', t = this.wave.querySelector('.t')!, html = `Волна ${st.wave}${st.endless ? '' : ` из ${FINAL_WAVE}`}`; text(t, html);
    const left = g.queue.length + g.enemies.length, m = this.wave.querySelector<HTMLElement>('.meter i')!; m.style.transform = `scaleX(${wave && g.total ? Math.max(0, 1 - left / Math.max(left, g.total)) : 0})`;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-speed]')) b.classList.toggle('on', +b.dataset.speed! === a.settings.speed);
    this.start.classList.toggle('hide', st.phase !== 'build'); this.abil.classList.toggle('hide', !wave); this.next.classList.toggle('hide', st.phase !== 'build' || a.selected !== null && innerWidth < 640);
    if (wave) {
      const ready = st.charges > 0; this.abil.style.setProperty('--p', String(ready ? 1 : st.charge / g.commander.ability.charge)); this.abil.classList.toggle('ready', ready); this.abil.classList.toggle('on', a.aiming);
      const n = this.abil.querySelector('.n')!; n.classList.toggle('hide', st.charges < 2); text(n, String(st.charges));
      if (ready && !this.wasReady) a.audio.ui('ready'); this.wasReady = ready;
    }
    this.drawBar(); this.drawSel(); this.drawNext(); this.drawOrders(); this.drawBoss(); this.drawTags(); this.drawArrow(); this.drawFlies(dt); this.drawHint(dt);
  }

  private drawNext(): void {
    const g = this.app.game!, st = g.st; if (st.phase !== 'build') return;
    const key = st.wave + JSON.stringify(st.plan.groups.map((x) => [x.kind, x.count])); if (key === this.nextKey) return; this.nextKey = key;
    const by = new Map<string, { n: number; e: number }>(); for (const x of st.plan.groups) { const o = by.get(x.kind) ?? { n: 0, e: 0 }; o.n += x.count; o.e += x.elite; by.set(x.kind, o); }
    this.next.innerHTML = `<h4>Следующая волна</h4>${[...by].map(([k, v]) => { const d = ENEMIES[k]!; return `<div class="foe ${d.from === st.wave ? 'new' : ''} ${d.boss ? 'big' : ''}"><img src="${this.app.portraits[k]}" alt=""><span><u>${d.name}</u><em>${d.desc}</em></span><b>${d.boss ? 'босс' : `×${v.n}`}</b></div>`; }).join('')}${st.plan.blizzard ? `<div class="fly">${icon('ice')} Метель: дальность ниже на 15%</div>` : ''}`;
    this.next.style.animation = 'none'; void this.next.offsetWidth; this.next.style.animation = '';
  }
  private drawOrders(): void {
    const o = this.app.game!.st.orders, key = o.join(); if (key === this.orderKey) return; this.orderKey = key;
    this.orders.innerHTML = o.map((id) => `<button class="${ORDERS[id]!.rarity}" style="--c:${{ common: '#a8b8c4', uncommon: '#59e08c', rare: '#b06bff', legendary: '#ffb52e' }[ORDERS[id]!.rarity]}" data-id="${id}" aria-label="${ORDERS[id]!.name}">${icon(ORDER_ICON[id] ?? 'star')}</button>`).join('');
  }
  private drawBoss(): void {
    const b = this.app.game!.boss; this.bossBar.classList.toggle('hide', !b); if (!b) { this.bossId = -1; return; }
    if (b.id !== this.bossId) { this.bossId = b.id; this.bossBar.querySelector('img')!.src = this.app.portraits[b.kind]!; text(this.bossBar.querySelector('b')!, ENEMIES[b.kind]!.name); }
    const f = `scaleX(${Math.max(0, b.hp / b.maxHp)})`; for (const q of ['.hp', '.ghost']) this.bossBar.querySelector<HTMLElement>(q)!.style.transform = f;
    this.bossBar.querySelector<HTMLElement>('.sh')!.style.transform = `scaleX(${b.maxShield ? Math.max(0, b.shield / b.maxShield) : 0})`;
  }

  // ---------------------------------------------------------------- world labels

  private tagKey = '';
  private safe(): { l: number; r: number; t: number; b: number } { const small = innerWidth < 640; return { l: small ? 60 : 270, r: innerWidth - (small ? 60 : 200), t: (small ? 130 : 96) + (this.hintNow && !small ? 60 : 0), b: innerHeight - (small ? 210 : 140) }; }
  private drawTags(): void {
    const a = this.app, g = a.game!, st = g.st, on = st.phase === 'build' && !a.screens.open; const key = on ? `${st.wave}:${g.map.routes.length}:${g.map.sectors.length}` : '';
    if (key !== this.tagKey) {
      this.tagKey = key;
      this.tags.innerHTML = !on ? '' : g.map.routes.map((_, i) => {
        const gr = st.plan.groups.filter((x) => x.breach % g.map.routes.length === i); if (!gr.length) return ''; const top = [...gr].sort((x, y) => ENEMIES[y.kind]!.budget * y.count + (ENEMIES[y.kind]!.boss ? 999 : 0) - ENEMIES[x.kind]!.budget * x.count - (ENEMIES[x.kind]!.boss ? 999 : 0))[0]!;
        return `<button class="tag" data-r="${i}" aria-label="Прорыв ${i + 1}"><span class="ptr">${icon('play')}</span><img src="${a.portraits[top.kind]}" alt=""><b>${gr.reduce((n, x) => n + x.count, 0)}</b></button>`;
      }).join('');
    }
    if (!on) return; const s = this.safe();
    for (const n of this.tags.children as HTMLCollectionOf<HTMLElement>) {
      const r = g.map.routes[+n.dataset.r!]!, p = a.view.project(r.entry[0], 1.5, r.entry[1]); let { x, y } = p; if (p.behind) { x = innerWidth - x; y = innerHeight + 200; }
      const cx = Math.max(s.l, Math.min(s.r, x)), cy = Math.max(s.t, Math.min(s.b, y)), off = Math.hypot(cx - x, cy - y) > 6;
      n.style.transform = `translate(${cx}px, ${cy}px) translate(-50%, -50%)`; n.classList.toggle('edge', off); if (off) n.style.setProperty('--a', `${Math.atan2(y - cy, x - cx)}rad`);
    }
  }
  /** Points at the enemy closest to the base when it is off screen. */
  private drawArrow(): void {
    const a = this.app, g = a.game!; let best = 9, e = null; if (g.st.phase === 'wave' && !a.screens.open) for (const x of g.enemies) { const r = g.map.routes[x.route]; if (!r) continue; const left = (x.fly && x.kind !== 'carrier' ? r.air.length : r.length) - x.s; if (left < best) { best = left; e = x; } }
    if (!e) { this.arrow.classList.add('hide'); return; }
    const p = a.view.project(e.x, e.y, e.z), s = this.safe(), x = p.behind ? innerWidth - p.x : p.x, y = p.behind ? innerHeight + 200 : p.y, cx = Math.max(s.l, Math.min(s.r, x)), cy = Math.max(s.t, Math.min(s.b, y)), out = x < 0 || x > innerWidth || y < 0 || y > innerHeight;
    this.arrow.classList.toggle('hide', !out); if (out) this.arrow.style.transform = `translate(${cx}px, ${cy}px) rotate(${Math.atan2(y - cy, x - cx)}rad)`;
  }
  /** Small words over the world: reactions and money. */
  say(kind: string, x: number, y: number, z: number, label: string): void {
    const now = performance.now(); if (this.app.mode !== 'run' || this.app.screens.open || this.fly.length > 14 || now - (this.flyAt.get(kind) ?? 0) < 130) return; this.flyAt.set(kind, now);
    this.fly.push({ n: el(`<div class="fly-t ${kind}"><span>${label}</span></div>`, this.flies), x: x + (Math.random() - 0.5) * 0.4, y, z, t: 0 });
    if (['thermal', 'shatter', 'plasma', 'conduct'].includes(kind)) this.hint('r-' + kind, { thermal: '<b>Термоудар.</b> Огонь по врагу со стужей бьёт сильнее', shatter: '<b>Раскол.</b> Тяжёлое попадание разбивает замороженного врага', plasma: '<b>Плазма.</b> Молния по горящему врагу взрывается по площади', conduct: '<b>Сверхпроводник.</b> Молния по врагу со стужей сразу бьёт по соседям' }[kind]!, 6);
  }
  private drawFlies(dt: number): void {
    for (const f of this.fly) { f.t += dt; const p = this.app.view.project(f.x, f.y, f.z); f.n.style.transform = `translate(${p.x}px, ${p.y}px)`; if (f.t > 0.95) f.n.remove(); } if (this.fly.length) this.fly = this.fly.filter((f) => f.t <= 0.95);
  }

  // -------------------------------------------------------------- banner and hints

  banner(title: string, sub = '', cls = ''): void { document.getElementById('banner')?.remove(); const n = el(`<div id="banner" class="${cls}"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div>`, this.root.parentElement!); n.onanimationend = () => n.remove(); }
  /** Shows a tip once per player. It leaves when done() is called or its time is up. */
  hint(id: string, html: string, time = 0): void {
    const m = this.app.meta; if (m.hints.includes(id) || this.hintNow?.id === id || this.hintQueue.some((h) => h.id === id)) return; this.hintQueue.push({ id, html, time });
  }
  done(id: string): void {
    const m = this.app.meta; if (!m.hints.includes(id)) { m.hints.push(id); this.app.saveMeta(); } this.hintQueue = this.hintQueue.filter((h) => h.id !== id);
    if (this.hintNow?.id === id) { this.hintNow.n.remove(); this.hintNow = null; }
  }
  private clearHints(): void { this.hintNow?.n.remove(); this.hintNow = null; this.hintQueue = []; }
  private drawHint(dt: number): void {
    const h = this.hintNow, block = !!this.app.screens.open || !!this.app.game!.boss;
    if (h) { h.n.classList.toggle('hide', block); if (h.until > 0 && !block) { h.until -= dt; if (h.until <= 0) this.done(h.id); } return; }
    const q = this.hintQueue[0]; if (!q || block || document.getElementById('banner')) return; this.hintQueue.shift(); this.hintNow = { id: q.id, n: el(`<div id="hint" class="panel">${q.html}</div>`, this.root.parentElement!), until: q.time };
  }

  handle(e: GameEvent): void {
    const st = this.app.game!.st, touch = isTouch();
    if (e.t === 'wavestart') this.banner(`Волна ${st.wave}`, st.plan.blizzard ? 'Метель' : st.plan.boss ? 'С Роем идёт босс' : '');
    if (e.t === 'boss' && this.app.game!.boss) { const d = ENEMIES[this.app.game!.boss.kind]!; this.banner(d.name, d.desc, 'boss'); }
    if (e.t === 'waveend' && st.phase !== 'won') this.banner('Волна отбита', this.app.game!.leakedThisWave === 0 ? 'Без потерь' : '', 'good');
    if (e.t === 'build') { this.done('build'); if (st.towers.length < 3) this.hint('start', touch ? 'Поставь ещё башню или нажми <b>«Начать волну»</b>' : 'Поставь ещё башню или начни волну: <b>пробел</b>'); }
    if (e.t === 'wavestart') { this.done('build'); this.done('start'); this.hint('cam', touch ? 'Карту двигают <b>одним пальцем</b>, приближают и крутят <b>двумя</b>' : 'Карту двигают <b>мышью или WASD</b>, крутят <b>Q и E</b>, приближают <b>колесом</b>', 7); }
    if (e.t === 'upgrade') this.done('up');
    if (e.t === 'ability') this.done('abil');
  }
}
