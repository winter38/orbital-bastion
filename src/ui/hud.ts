import type { App } from '../app.ts';
import type { GameEvent, Spec, TargetMode, Tower } from '../sim/types.ts';
import { FINAL_WAVE } from '../sim/game.ts';
import { TOWERS } from '../sim/content/towers.ts';
import { ENEMIES } from '../sim/content/enemies.ts';
import { ORDERS } from '../sim/content/orders.ts';
import { COMMANDERS } from '../sim/content/commanders.ts';
import { COMMANDER_PORTRAIT } from '../render/commander-models.ts';
import { T } from '../i18n/index.ts';
import { el, isTouch, num, replay, text } from './dom.ts';
import { icon, ORDER_ICON } from './icons.ts';

const MODES: TargetMode[] = ['first', 'last', 'strong', 'near'];
type Tip = 'bar' | 'order' | 'foe' | 'cmd';
interface Fly { n: HTMLElement; x: number; y: number; z: number; t: number }

/** What a commander does, for the tip in a run and the pause menu. */
export function commanderText(id: string): string {
  const c = T.commanders[id]!, a = COMMANDERS[id]!.ability; return `<h3>${c.name}</h3><div class="role">${c.role}</div><p class="does">${icon('up')}<span>${c.passive}</span></p><p class="does">${icon(a.id)}<span><b>${c.ability.name}.</b> ${c.ability.desc}</span></p>`;
}

export class Hud {
  root: HTMLElement; private app: App;
  private hp: HTMLElement; private cr: HTMLElement; private wave: HTMLElement; private bar: HTMLElement; private next: HTMLElement; private orders: HTMLElement;
  private start: HTMLElement; private abil: HTMLElement; private sel: HTMLElement; private tip: HTMLElement; private bossBar: HTMLElement; private tags: HTMLElement; private flies: HTMLElement; private arrow: HTMLElement; private cmd: HTMLElement;
  private shownCredits = 0; private lastCredits = 0; private lastHp = -1; private selKey = ''; private barKey = ''; private nextKey = ''; private orderKey = ''; private wasReady = false; private frame = 0;
  private fly: Fly[] = []; private flyAt = new Map<string, number>(); private tipFor: Tip | null = null; private bossId = -1;
  private hintNow: { id: string; n: HTMLElement; until: number } | null = null; private hintQueue: { id: string; html: string; time: number }[] = [];

  constructor(app: App, ui: HTMLElement) {
    this.app = app;
    this.tags = el('<div style="inset:0"></div>', ui); this.flies = el('<div style="inset:0"></div>', ui);
    this.root = el('<div id="hud" class="off"></div>', ui);
    const own = el('<div id="own"></div>', this.root);
    this.cmd = el('<button id="cmd"><img alt="" draggable="false"></button>', own);
    this.hp = el(`<div id="hp" class="stat panel" role="status">${icon('shield')}<span class="num"></span><span class="cells"></span></div>`, own);
    this.cr = el(`<div id="cr" class="stat panel">${icon('credits')}<span class="num"></span></div>`, own);
    this.wave = el('<div id="wave" class="panel"><div class="t"></div><div class="meter"><i></i></div></div>', this.root);
    this.bossBar = el('<div id="boss" class="panel hide"><img alt=""><b></b><div class="meter"><i class="ghost"></i><i class="hp"></i><i class="sh"></i></div></div>', this.root);
    const ctl = el(`<div id="ctl"><div class="panel"><button data-pause>${icon('pause')}${icon('play')}</button>${[1, 2, 3].map((n) => `<button data-speed="${n}">${n}×</button>`).join('')}</div><div class="panel"><button data-menu>${icon('menu')}</button></div></div>`, this.root);
    ctl.addEventListener('click', (e) => { const b = (e.target as Element).closest('button'); if (!b) return; b.blur(); // or the next Space would press it again
      const n = +(b.dataset.speed ?? 0); const one = [...ctl.querySelectorAll<HTMLElement>('[data-speed]')].filter((x) => x.offsetWidth).length === 1;
      if (n) app.setSpeed(one && !app.paused ? (n % 3) + 1 : n); // a narrow screen shows only the current speed, and a tap goes to the next one
      else if ('pause' in b.dataset) app.togglePause(); else app.openMenu(); });
    this.next = el('<div id="next" class="panel side"></div>', this.root);
    this.orders = el('<div id="orders" class="side"></div>', this.root);
    this.bar = el('<div id="bar" class="panel"></div>', this.root);
    const go = el('<div id="go"></div>', this.root);
    this.abil = el(`<button id="abil" class="hide"></button>`, go); this.start = el(`<button id="start" class="btn main">${icon('play')}<span></span><kbd></kbd></button>`, go);
    this.start.onclick = () => { this.start.blur(); if (app.paused) app.togglePause(); else app.startWave(); }; this.abil.onclick = () => app.toggleAim();
    this.tip = el('<div id="tip" class="panel hide"></div>', this.root); this.sel = el('<div id="sel" class="panel hide"></div>', this.root);
    this.arrow = el(`<div class="arrow hide">${icon('play')}</div>`, ui);
    this.bindBar(); this.bindSel(); this.labels();
    this.cmd.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') this.cmdTip(); }); this.cmd.addEventListener('pointerout', (e) => { if (e.pointerType === 'mouse') this.hideTip('cmd'); });
    this.cmd.addEventListener('click', (e) => { app.audio.ui('select'); if (this.tipFor === 'cmd' && (e as PointerEvent).pointerType !== 'mouse') this.hideTip('cmd'); else this.cmdTip(); });
    this.orders.addEventListener('pointerover', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) this.orderTip(b.dataset.id!); });
    this.orders.addEventListener('pointerout', () => this.hideTip('order'));
    this.orders.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); if (b) this.orderTip(b.dataset.id!); });
    this.tags.addEventListener('click', (e) => { const b = (e.target as Element).closest<HTMLElement>('button'); const r = b && app.game?.map.routes[+b.dataset.r!]; if (r) { app.flyTo(r.entry[0], r.entry[1]); app.audio.ui('select'); } });
  }

  /** Words that are written once and not every frame. */
  private labels(): void {
    const h = T.hud, aria = (e: Element, s: string): void => e.setAttribute('aria-label', s); aria(this.hp, h.hp); aria(this.cr, h.credits); aria(this.root.querySelector('[data-menu]')!, h.menu); aria(this.root.querySelector('[data-pause]')!, h.pause);
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-speed]')) aria(b, h.speed(+b.dataset.speed!)); this.start.querySelector('kbd')!.textContent = h.space;
    const id = this.app.game?.st.commander; if (id) { aria(this.cmd, h.commander(T.commanders[id]!.name)); aria(this.abil, T.commanders[id]!.ability.name); }
  }
  /** The language has changed: everything is written again. */
  relabel(): void { this.labels(); this.selKey = this.barKey = this.nextKey = this.tagKey = ''; this.orderKey = '-'; this.bossId = -1; this.hideTip(); this.clearHints(); }
  load(): void {
    const g = this.app.game!; this.shownCredits = this.lastCredits = g.st.credits; this.lastHp = -1; this.selKey = this.barKey = this.nextKey = ''; this.orderKey = '-'; this.bossId = -1; this.wasReady = true;
    this.hp.querySelector('.cells')!.innerHTML = '<i></i>'.repeat(Math.min(20, g.st.maxHp));
    this.abil.innerHTML = `${icon(g.commander.ability.id)}<kbd>F</kbd><span class="n hide"></span>`; this.cmd.querySelector('img')!.src = this.app.portraits[COMMANDER_PORTRAIT + g.st.commander]!; this.labels();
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
      this.bar.innerHTML = g.st.blueprints.map((id, i) => `<button class="tw" data-id="${id}" aria-label="${T.towers[id]!.name}"><img src="${this.app.portraits[id]}" alt="" draggable="false"><span class="cost"></span>${i < 10 ? `<kbd>${(i + 1) % 10}</kbd>` : ''}</button>`).join('');
    }
    for (const b of this.bar.children as HTMLCollectionOf<HTMLElement>) {
      const id = b.dataset.id!, cost = g.buildCost(id); text(b.querySelector('.cost')!, String(cost));
      b.classList.toggle('poor', g.st.credits < cost); b.classList.toggle('on', this.app.placing === id);
    }
  }
  towerTip(id: string): void {
    const g = this.app.game!, d = TOWERS[id]!, w = T.towers[id]!, h = T.hud, s = [];
    if (d.damage && d.type) s.push(`<span title="${h.damage}">${icon('damage')}<b>${num(d.damage)}</b></span>`, `<span title="${h.rate}">${icon('rate')}<b>${num(d.rate)}${h.perSec}</b></span>`);
    if (d.range > 1.6) s.push(`<span title="${h.range}">${icon('range')}<b>${num(d.range)}</b></span>`);
    if (d.air) s.push(`<span>${icon('air')}<b>${h.hitsAir}</b></span>`); if (d.income) s.push(`<span>${icon('credits')}<b>${h.income(d.income)}</b></span>`);
    this.tip.innerHTML = `<h3>${w.name}</h3><div class="role">${w.role}</div><p>${w.desc}</p><div class="row">${s.join('')}</div>`;
    this.showTip('bar'); if (g.st.credits < g.buildCost(id)) this.tip.insertAdjacentHTML('beforeend', `<div class="row"><span style="color:#ff8d7e">${h.short(g.buildCost(id) - Math.floor(g.st.credits))}</span></div>`);
  }
  private orderTip(id: string): void { const o = T.orders[id]; if (!o) return; this.tip.innerHTML = `<h3>${o.name}</h3><p>${o.desc}</p>`; this.showTip('order'); }
  private cmdTip(): void { this.tip.innerHTML = commanderText(this.app.game!.st.commander); this.showTip('cmd'); }
  private showTip(kind: Tip): void { this.tipFor = kind; this.tip.classList.remove('hide'); this.tip.classList.toggle('left', kind === 'cmd'); }
  foeTip(kind: string, elite: boolean, hp: number, max: number, state: string[]): void {
    const d = T.enemies[kind]!; this.tip.innerHTML = `<h3>${elite ? T.hud.elite(d.name) : d.name}</h3><p>${d.desc}</p><div class="row"><span>${icon('heart')}<b>${Math.ceil(hp)} / ${Math.ceil(max)}</b></span>${state.map((s) => `<span>${s}</span>`).join('')}</div>`;
    this.showTip('foe');
  }
  hideTip(kind?: Tip): void { if (this.tipFor && (!kind || kind === this.tipFor)) { this.tipFor = null; this.tip.classList.add('hide'); } }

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
    const g = this.app.game!, h = T.hud, s = g.statsOf(t), n = t.level < 2 ? g.computeStats({ ...t, level: t.level + 1 }) : null, out: string[] = [];
    const row = (name: string, a: number, b: number | undefined, f = num): void => { if (a > 0) out.push(`<tr><td>${name}</td><td>${f(a)}${b !== undefined && f(b) !== f(a) ? `<u>${f(b)}</u>` : ''}</td></tr>`); };
    if (t.type === 'post') row(h.boost, s.damage, n?.damage, (x) => `${Math.round(x * 100)}%`);
    else if (t.type === 'drill') row(h.perWave, s.income, n?.income);
    else {
      row(h.damage, s.damage, n?.damage); if (t.type === 'well') out.push(`<tr><td>${h.pull}</td><td>${h.every(num(1 / s.rate))}</td></tr>`); else row(h.shots, s.rate, n?.rate);
      row(h.range, s.range, n?.range); row(h.splash, s.splash, n?.splash); if (t.type === 'tesla') row(h.chain, s.chain, n?.chain); row(h.drones, s.count, n?.count);
      out.push(`<tr><td>${h.dealt}</td><td data-dmg></td></tr>`);
    }
    return `<table>${out.join('')}</table>`;
  }
  private drawSel(): void {
    const a = this.app, g = a.game!, t = a.selected === null ? undefined : g.st.towers.find((x) => x.id === a.selected);
    if (!t) { if (this.selKey) { this.selKey = ''; this.sel.classList.add('hide'); } return; }
    const d = TOWERS[t.type]!, w = T.towers[t.type]!, h = T.hud, s = g.statsOf(t), cost = g.upgradeCost(t), open = (['a', 'b'] as Spec[]).filter((x) => g.canSpec(t, x));
    const key = [t.id, t.level, t.specs.join(''), t.mode, num(s.damage), num(s.rate), num(s.range), cost, open.join('')].join('|');
    if (key !== this.selKey) {
      const fresh = !this.selKey.startsWith(t.id + '|'); this.selKey = key;
      const spec = (x: Spec): string => { const p = w.specs[x === 'a' ? 0 : 1], have = t.specs.includes(x); if (!have && !open.includes(x) && t.level >= 2) return ''; if (t.level < 2) return ''; return `<button class="spec ${have ? 'have' : ''}" data-spec="${x}" ${have ? '' : `data-cost="${cost}"`}><b>${p.name}<span>${have ? h.taken : cost}</span></b><small>${p.desc}</small></button>`; };
      const shoots = d.type !== null && t.type !== 'cryo' && t.type !== 'tesla';
      this.sel.innerHTML = `<div class="top"><img src="${a.portraits[t.type]}" alt=""><div><h3>${w.name}</h3><div class="role">${w.role}</div><div class="pips" aria-label="${h.level(t.level + 1)}">${[0, 1, 2, 3].map((i) => `<i class="${i <= t.level ? 'on' : ''}"></i>`).join('')}</div></div></div>
        ${this.rows(t)}${shoots ? `<h4>${h.target}</h4><div class="seg">${MODES.map((m) => `<button data-mode="${m}" class="${m === t.mode ? 'on' : ''}">${h[m]}</button>`).join('')}</div>` : ''}
        ${t.level < 2 ? `<button class="btn main wide" data-do="up" data-cost="${cost}">${icon('up')}${h.upgrade(cost)}</button>` : `<h4>${open.length ? h.pickSpec : h.spec}</h4>${spec('a')}${spec('b')}`}
        <button class="btn danger wide" data-do="sell" style="margin:0">${icon('sell')}${h.sell(g.sellValue(t))}</button>`;
      this.sel.classList.remove('hide'); if (fresh) { this.sel.style.animation = 'none'; void this.sel.offsetWidth; this.sel.style.animation = ''; } else replay(this.sel.querySelector('.pips')!, 'bump');
    }
    for (const b of this.sel.querySelectorAll<HTMLElement>('[data-cost]')) b.setAttribute('aria-disabled', String(g.st.credits < +b.dataset.cost!));
    const dm = this.sel.querySelector('[data-dmg]'); if (dm) text(dm, Math.round(t.damage).toLocaleString(T.code));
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
    const wave = st.phase === 'wave', t = this.wave.querySelector('.t')!, html = a.paused ? T.hud.paused : st.endless ? T.hud.wave(st.wave) : T.hud.waveOf(st.wave, FINAL_WAVE); text(t, html);
    const left = g.queue.length + g.enemies.length, m = this.wave.querySelector<HTMLElement>('.meter i')!; m.style.transform = `scaleX(${wave && g.total ? Math.max(0, 1 - left / Math.max(left, g.total)) : 0})`;
    for (const b of this.root.querySelectorAll<HTMLElement>('[data-speed]')) b.classList.toggle('on', +b.dataset.speed! === a.settings.speed);
    this.root.classList.toggle('paused', a.paused); const pb = this.root.querySelector<HTMLButtonElement>('[data-pause]')!; pb.disabled = !wave; pb.setAttribute('aria-pressed', String(a.paused));
    text(this.start.querySelector('span')!, a.paused ? T.hud.resume : T.hud.start); this.start.classList.toggle('hide', st.phase !== 'build' && !a.paused); this.abil.classList.toggle('hide', !wave); this.next.classList.toggle('hide', st.phase !== 'build' || a.selected !== null && innerWidth < 640);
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
    this.next.innerHTML = `<h4>${T.hud.next}</h4>${[...by].map(([k, v]) => { const d = ENEMIES[k]!, w = T.enemies[k]!; return `<div class="foe ${d.from === st.wave ? 'new' : ''} ${d.boss ? 'big' : ''}"><img src="${this.app.portraits[k]}" alt=""><span><u data-new="${T.hud.fresh}">${w.name}</u><em>${w.desc}</em></span><b>${d.boss ? T.hud.boss : `×${v.n}`}</b></div>`; }).join('')}${st.plan.blizzard ? `<div class="fly">${icon('ice')} ${T.hud.blizzard}</div>` : ''}`;
    this.next.style.animation = 'none'; void this.next.offsetWidth; this.next.style.animation = '';
  }
  private drawOrders(): void {
    const o = this.app.game!.st.orders, key = o.join(); if (key === this.orderKey) return; this.orderKey = key;
    this.orders.innerHTML = o.map((id) => `<button class="${ORDERS[id]!.rarity}" style="--c:${{ common: '#a8b8c4', uncommon: '#59e08c', rare: '#b06bff', legendary: '#ffb52e' }[ORDERS[id]!.rarity]}" data-id="${id}" aria-label="${T.orders[id]?.name ?? ''}">${icon(ORDER_ICON[id] ?? 'star')}</button>`).join('');
  }
  private drawBoss(): void {
    const b = this.app.game!.boss; this.bossBar.classList.toggle('hide', !b); if (!b) { this.bossId = -1; return; }
    if (b.id !== this.bossId) { this.bossId = b.id; this.bossBar.querySelector('img')!.src = this.app.portraits[b.kind]!; text(this.bossBar.querySelector('b')!, T.enemies[b.kind]!.name); }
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
        return `<button class="tag" data-r="${i}" aria-label="${T.hud.breach(i + 1)}"><span class="ptr">${icon('play')}</span><img src="${a.portraits[top.kind]}" alt=""><b>${gr.reduce((n, x) => n + x.count, 0)}</b></button>`;
      }).join('');
    }
    if (!on) return; const s = this.safe(), box = this.next.classList.contains('hide') ? null : this.next.getBoundingClientRect();
    for (const n of this.tags.children as HTMLCollectionOf<HTMLElement>) {
      const r = g.map.routes[+n.dataset.r!]!, p = a.view.project(r.entry[0], 1.5, r.entry[1]); let { x, y } = p; if (p.behind) { x = innerWidth - x; y = innerHeight + 200; }
      let cx = Math.max(s.l, Math.min(s.r, x)), cy = Math.max(s.t, Math.min(s.b, y));
      if (box && cx < box.right + 52 && cy > box.top - 30 && cy < box.bottom + 30) { if (box.right + 52 < innerWidth - 60) cx = box.right + 52; else cy = box.bottom + 30; } // never under the next wave panel
      const off = Math.hypot(cx - x, cy - y) > 6;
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
    const r = T.reactions[kind]; if (r) this.hint('r-' + kind, `<b>${r.name}.</b> ${r.desc}`, 6);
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
    if (e.t === 'wavestart') this.banner(T.banner.wave(st.wave), st.plan.blizzard ? T.banner.blizzard : st.plan.boss ? T.banner.boss : '');
    if (e.t === 'boss' && this.app.game!.boss) { const d = T.enemies[this.app.game!.boss.kind]!; this.banner(d.name, d.desc, 'boss'); }
    if (e.t === 'waveend' && st.phase !== 'won') this.banner(T.banner.held, this.app.game!.leakedThisWave === 0 ? T.banner.clean : '', 'good');
    if (e.t === 'build') { this.done('build'); if (st.towers.length < 3) this.hint('start', touch ? T.hint.startTouch : T.hint.start); }
    if (e.t === 'wavestart') { this.done('build'); this.done('start'); this.hint('cam', touch ? T.hint.camTouch : T.hint.cam, 7); }
    if (e.t === 'upgrade') this.done('up');
    if (e.t === 'ability') this.done('abil');
  }
}
