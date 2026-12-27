/** Plays the rendered tracks (`npm run music`). A planet has two stems of equal length that run together: `calm` always sounds, `fight` fades in on the beat when a wave starts. */
const FILES: Record<string, URL> = {
  menu: new URL('./music/menu.mp3', import.meta.url), boss: new URL('./music/boss.mp3', import.meta.url), win: new URL('./music/win.mp3', import.meta.url), lose: new URL('./music/lose.mp3', import.meta.url),
  'moon-calm': new URL('./music/moon-calm.mp3', import.meta.url), 'moon-fight': new URL('./music/moon-fight.mp3', import.meta.url),
  'ice-calm': new URL('./music/ice-calm.mp3', import.meta.url), 'ice-fight': new URL('./music/ice-fight.mp3', import.meta.url),
  'lava-calm': new URL('./music/lava-calm.mp3', import.meta.url), 'lava-fight': new URL('./music/lava-fight.mp3', import.meta.url),
};
/** Tempo and length in bars, as in tools/music/songs.ts. A test compares them. */
export const TEMPO: Record<string, [bpm: number, bars: number]> = { menu: [72, 24], moon: [104, 32], ice: [84, 24], lava: [118, 32], boss: [144, 40] };
/** Repeated sound before the loop point, as in tools/music/render.ts. */
export const LOOP_PAD = 0.1;
interface Deck { theme: string; t0: number; out: GainNode; fight: GainNode | null; src: AudioBufferSourceNode[]; hot: boolean }

export class Music {
  private ctx: AudioContext | null = null; private out!: AudioNode; private raw = new Map<string, Promise<ArrayBuffer>>(); private buf = new Map<string, AudioBuffer>(); private busy = new Set<string>(); private failed = new Map<string, number>();
  private deck: Deck | null = null; private hush = 0; private hit: string | null = null; private world = 'moon';

  /** Downloads a track ahead of time. Works before the first tap. */
  fetch(id: string): Promise<ArrayBuffer> {
    let p = this.raw.get(id); if (!p) { p = fetch(FILES[id]!).then((r) => { if (!r.ok) throw new Error(`${id}: ${r.status}`); return r.arrayBuffer(); }); p.catch(() => this.raw.delete(id)); this.raw.set(id, p); } return p;
  }
  attach(ctx: AudioContext, out: AudioNode): void { this.ctx = ctx; this.out = out; }

  private load(id: string): AudioBuffer | null {
    const b = this.buf.get(id); if (b) return b; if (this.busy.has(id) || (this.failed.get(id) ?? 0) > performance.now()) return null; this.busy.add(id);
    this.fetch(id).then((a) => this.ctx!.decodeAudioData(a.slice(0))).then((x) => { this.buf.set(id, x); }).catch(() => { this.failed.set(id, performance.now() + 8000); }).finally(() => this.busy.delete(id)); return null;
  }
  private stop(d: Deck, fade: number): void { const t = this.ctx!.currentTime; d.out.gain.cancelScheduledValues(t); d.out.gain.setTargetAtTime(0, t, fade / 3); for (const s of d.src) s.stop(t + fade * 1.6); d.src[0]!.onended = () => d.out.disconnect(); }

  /** Called about 20 times a second. `mood`: 0 menu, 1 building, 2 wave, 3 boss. */
  update(mood: number, world: string): void {
    const c = this.ctx; if (!c || c.state !== 'running') return; this.world = world; const theme = mood === 0 ? 'menu' : mood === 3 ? 'boss' : world, ids = theme === 'menu' || theme === 'boss' ? [theme] : [`${theme}-calm`, `${theme}-fight`];
    // a decoded minute takes about 20 MB, so only the current scene stays in memory
    const keep = mood === 0 ? ['menu'] : [`${world}-calm`, `${world}-fight`, 'boss', 'win', 'lose']; for (const id of this.buf.keys()) if (!keep.includes(id)) this.buf.delete(id);
    const now = c.currentTime; if (this.hit) this.sting(this.hit); if (now < this.hush) return;
    const bufs = ids.map((id) => this.load(id)); if (mood > 0 && bufs.every(Boolean)) for (const id of keep) if (!this.buf.has(id) && this.busy.size === 0) this.load(id);
    let d = this.deck;
    if (d?.theme !== theme) {
      if (!bufs.every(Boolean)) return; // the previous track goes on until the next one is ready
      const boss = theme === 'boss', gap = !d ? 0.05 : boss ? 0.9 : 0.5, [bpm, bars] = TEMPO[theme]!, len = Math.round(bars * 4 * 60 / bpm * 44100) / 44100, t0 = now + gap; if (d) this.stop(d, boss ? 0.5 : 2);
      const out = c.createGain(); out.connect(this.out); out.gain.setValueAtTime(0, t0); out.gain.linearRampToValueAtTime(1, t0 + (boss ? 0.01 : d ? 1.6 : 0.6)); let fight: GainNode | null = null;
      const src = bufs.map((b, i) => { const s = c.createBufferSource(); s.buffer = b!; s.loop = true; s.loopStart = LOOP_PAD; s.loopEnd = LOOP_PAD + len; if (i) { fight = c.createGain(); fight.gain.value = 0; s.connect(fight); fight.connect(out); } else s.connect(out); s.start(t0, LOOP_PAD); return s; }); d = this.deck = { theme, t0, out, fight, src, hot: false };
    }
    const hot = mood === 2; if (d.fight && d.hot !== hot) { d.hot = hot; const beat = 60 / TEMPO[theme]![0], at = Math.max(now + 0.02, d.t0 + Math.ceil((now - d.t0) / beat) * beat - 0.02); d.fight.gain.cancelScheduledValues(now); d.fight.gain.setTargetAtTime(hot ? 1 : 0, at, hot ? 0.012 : 0.7); }
  }
  /** Victory or defeat: everything else falls silent, then the planet's calm music returns. */
  sting(id: string): void {
    const c = this.ctx; if (!c) return; if (this.deck) { this.stop(this.deck, 0.4); this.deck = null; this.hush = c.currentTime + 2; } const b = this.load(id); if (!b) { this.hit = c.currentTime < this.hush ? id : null; return; }
    this.hit = null; const s = c.createBufferSource(); s.buffer = b; s.connect(this.out); s.start(c.currentTime + 0.25); this.hush = c.currentTime + b.duration - 1.2;
  }
  /** For checks: what sounds now. */
  state(): { theme: string; hot: boolean; decoded: string[]; world: string } { return { theme: this.deck?.theme ?? '', hot: this.deck?.hot ?? false, decoded: [...this.buf.keys()], world: this.world }; }
}
