import type { GameEvent } from '../sim/types.ts';
import { Music } from './music.ts';

/** Sound effects are synthesised here. Music comes from files, see music.ts. */
type Where = { pan: number; gain: number };
const CENTER: Where = { pan: 0, gain: 1 };

export class Audio {
  private ctx: AudioContext | null = null;
  private sfx!: GainNode; private music!: GainNode; private shade!: BiquadFilterNode; private wet!: GainNode; private noise!: AudioBuffer; private crush!: WaveShaperNode; private dipper!: GainNode;
  private last = new Map<string, number>(); private voices = 0;
  private vol = { sfx: 0.8, music: 0.5 };
  /** 0 menu, 1 building, 2 wave, 3 boss. */
  mood = 0; world = 'moon'; private duck = 1; readonly score = new Music();

  /** Browsers allow sound only after a tap or key press. */
  unlock(): void {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden) void this.ctx.resume(); return; }
    let ctx: AudioContext;
    try { ctx = new AudioContext(); } catch { return; }
    this.ctx = ctx;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.003; comp.release.value = 0.18; const lim = ctx.createDynamicsCompressor(); lim.threshold.value = -2.5; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08; lim.connect(ctx.destination); comp.connect(lim);
    this.sfx = ctx.createGain(); this.sfx.connect(comp); this.music = ctx.createGain(); this.shade = ctx.createBiquadFilter(); this.shade.type = 'lowpass'; this.shade.frequency.value = 20000; this.dipper = ctx.createGain(); this.music.connect(this.shade); this.shade.connect(this.dipper); this.dipper.connect(lim); // past the effects' compressor, so shots do not pump the music
    this.score.attach(ctx, this.music);
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const ir = ctx.createBuffer(2, ctx.sampleRate * 2.2, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const x = ir.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = (Math.random() * 2 - 1) * (1 - i / x.length) ** 3.2; }
    const rev = ctx.createConvolver(); rev.buffer = ir; this.wet = ctx.createGain(); this.wet.gain.value = 0.32; this.wet.connect(rev); rev.connect(comp);
    this.crush = ctx.createWaveShaper(); const curve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3.2); } this.crush.curve = curve; this.crush.connect(this.sfx);
    this.setVolume(this.vol.sfx, this.vol.music);
    window.setInterval(() => this.score.update(this.mood, this.world), 50);
    document.addEventListener('visibilitychange', () => { if (document.hidden) void ctx.suspend(); else void ctx.resume(); });
  }
  setVolume(sfx: number, music: number): void {
    this.vol = { sfx, music }; if (!this.ctx) return;
    this.sfx.gain.setTargetAtTime(sfx * sfx * 1.1, this.ctx.currentTime, 0.03); this.music.gain.setTargetAtTime(music ** 1.5 * 1.3 * this.duck, this.ctx.currentTime, 0.2);
  }
  /** Pause: the music goes quiet and dull, as if behind a wall. */
  setDuck(on: boolean): void { const k = on ? 0.6 : 1; if (k !== this.duck) { this.duck = k; this.setVolume(this.vol.sfx, this.vol.music); if (this.ctx) this.shade.frequency.setTargetAtTime(on ? 700 : 20000, this.ctx.currentTime, on ? 0.08 : 0.2); } }
  /** Big explosions push the music down for a moment. */
  private dip(to: number, back: number): void { const t = this.ctx!.currentTime, g = this.dipper.gain; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.012); g.setTargetAtTime(1, t + 0.12, back); }

  private ok(id: string, gap: number): boolean {
    if (!this.ctx || this.ctx.state !== 'running' || this.vol.sfx <= 0 || this.voices > 30) return false;
    const now = this.ctx.currentTime; if (now - (this.last.get(id) ?? -9) < gap) return false;
    this.last.set(id, now); return true;
  }
  private out(w: Where, gain: number, dirty = false, wet = 0.5): AudioNode {
    const c = this.ctx!, g = c.createGain(); g.gain.value = gain * w.gain; const p = c.createStereoPanner(); p.pan.value = Math.max(-0.8, Math.min(0.8, w.pan));
    g.connect(p); p.connect(dirty ? this.crush : this.sfx); if (wet > 0) { const s = c.createGain(); s.gain.value = wet; p.connect(s); s.connect(this.wet); } return g;
  }
  private tone(o: AudioNode, type: OscillatorType, f0: number, f1: number, t: number, gain: number, at = 0, attack = 0.002): void {
    const c = this.ctx!, now = c.currentTime + at, osc = c.createOscillator(), g = c.createGain(); osc.type = type; const j = 1 + (Math.random() - 0.5) * 0.06;
    osc.frequency.setValueAtTime(f0 * j, now); osc.frequency.exponentialRampToValueAtTime(Math.max(12, f1 * j), now + t);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(gain, now + attack); g.gain.exponentialRampToValueAtTime(0.0001, now + t);
    osc.connect(g); g.connect(o); this.voices++; osc.onended = () => { this.voices--; g.disconnect(); }; osc.start(now); osc.stop(now + t + 0.02);
  }
  private hiss(o: AudioNode, type: BiquadFilterType, f0: number, f1: number, q: number, t: number, gain: number, at = 0, attack = 0.002): void {
    const c = this.ctx!, now = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.playbackRate.value = 0.85 + Math.random() * 0.3;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, now); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), now + t);
    g.gain.setValueAtTime(0.0001, now); g.gain.exponentialRampToValueAtTime(gain, now + attack); g.gain.exponentialRampToValueAtTime(0.0001, now + t);
    s.connect(f); f.connect(g); g.connect(o); this.voices++; s.onended = () => { this.voices--; g.disconnect(); }; s.start(now, Math.random() * 1.2, t + 0.05);
  }

  /** Sounds of the interface. */
  ui(id: 'hover' | 'press' | 'deny' | 'open' | 'close' | 'coin' | 'card' | 'pick' | 'select' | 'place' | 'tick' | 'rare' | 'alarm' | 'ready' | 'star'): void {
    if (!this.ok('ui' + id, id === 'hover' ? 0.03 : 0.02)) return; const o = this.out(CENTER, 1.5, false, 0.15);
    if (id === 'hover') this.tone(o, 'sine', 1900, 2100, 0.035, 0.07);
    if (id === 'press') { this.tone(o, 'square', 620, 420, 0.05, 0.09); this.hiss(o, 'highpass', 3000, 5000, 1, 0.03, 0.14); }
    if (id === 'deny') { this.tone(o, 'sawtooth', 170, 150, 0.1, 0.2); this.tone(o, 'sawtooth', 150, 120, 0.13, 0.2, 0.1); }
    if (id === 'open') { this.hiss(o, 'bandpass', 500, 2600, 2, 0.18, 0.3, 0, 0.05); this.tone(o, 'triangle', 300, 620, 0.16, 0.16); }
    if (id === 'close') { this.hiss(o, 'bandpass', 2200, 500, 2, 0.13, 0.22); this.tone(o, 'triangle', 560, 280, 0.12, 0.13); }
    if (id === 'coin') { this.tone(o, 'triangle', 1250, 1260, 0.09, 0.14); this.tone(o, 'triangle', 1880, 1890, 0.16, 0.12, 0.05); }
    if (id === 'card') { this.hiss(o, 'bandpass', 900, 3600, 1.2, 0.12, 0.35); this.tone(o, 'sine', 240, 160, 0.1, 0.3); }
    if (id === 'pick') { [392, 523, 784].forEach((f, i) => this.tone(o, 'triangle', f, f, 0.3, 0.22, i * 0.06)); this.hiss(o, 'highpass', 4000, 8000, 1, 0.3, 0.1); }
    if (id === 'select') { this.tone(o, 'triangle', 700, 940, 0.07, 0.18); }
    if (id === 'place') { this.tone(o, 'sine', 130, 48, 0.24, 0.9); this.hiss(o, 'lowpass', 1800, 260, 1, 0.2, 0.55); this.tone(o, 'square', 90, 60, 0.05, 0.2, 0.05); }
    if (id === 'tick') this.tone(o, 'square', 1500, 1400, 0.022, 0.07);
    if (id === 'rare') { [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone(o, 'sine', f, f * 1.003, 0.8, 0.18, i * 0.07)); }
    if (id === 'alarm') { for (let i = 0; i < 3; i++) { this.tone(o, 'sawtooth', 420, 300, 0.24, 0.24, i * 0.3, 0.02); this.tone(o, 'sawtooth', 424, 303, 0.24, 0.2, i * 0.3, 0.02); } }
    if (id === 'ready') { this.tone(o, 'triangle', 520, 520, 0.14, 0.2); this.tone(o, 'triangle', 1040, 1040, 0.3, 0.2, 0.1); }
    if (id === 'star') { this.tone(o, 'triangle', 880, 1760, 0.2, 0.3); this.hiss(o, 'highpass', 5000, 9000, 1, 0.25, 0.14); }
  }

  handle(e: GameEvent, w: (x: number, z: number) => Where): void {
    if (!this.ctx) return;
    switch (e.t) {
      case 'shot': { if (!this.ok('shot', 0.045)) return; const o = this.out(w(e.tower.t.x, e.tower.t.z), 0.3, true, 0.2); this.hiss(o, 'lowpass', 5200, 500, 1, 0.075, 0.75); this.tone(o, 'square', 210, 60, 0.06, 0.4); this.hiss(o, 'highpass', 3500, 6000, 2, 0.02, 0.4); break; }
      case 'launch': { if (!this.ok('launch', 0.07)) return; const o = this.out(w(e.tower.t.x, e.tower.t.z), 0.6, true, 0.5); this.tone(o, 'sine', 170, 42, 0.26, 1); this.hiss(o, 'lowpass', 1700, 200, 1, 0.26, 0.8); this.hiss(o, 'bandpass', 700, 1700, 4, 0.6, 0.1, 0.05, 0.1); break; }
      case 'nova': { if (!this.ok('nova', 0.12)) return; const o = this.out(w(e.tower.t.x, e.tower.t.z), 0.4, false, 0.8); this.hiss(o, 'bandpass', 5200, 900, 1.4, 0.5, 0.5, 0, 0.02); this.tone(o, 'sine', 1500, 420, 0.4, 0.2); this.tone(o, 'triangle', 2300, 2900, 0.3, 0.07, 0.04); break; }
      case 'chain': { if (!this.ok('chain', 0.08)) return; const o = this.out(w(e.points[0]!.x, e.points[0]!.z), e.big ? 0.75 : 0.42, true, 0.6); for (let i = 0; i < 4; i++) this.hiss(o, 'highpass', 1400 + Math.random() * 2600, 700, 3, 0.05 + Math.random() * 0.05, 0.7, i * 0.03 * Math.random() * 2); this.tone(o, 'sawtooth', 110, 60, 0.2, 0.4); if (e.big) this.tone(o, 'sine', 90, 30, 0.5, 1); break; }
      case 'rail': { if (!this.ok('rail', 0.1)) return; const o = this.out(w(e.tower.t.x, e.tower.t.z), 0.85, true, 1); this.tone(o, 'sawtooth', 2400, 70, 0.22, 0.5); this.tone(o, 'sine', 150, 28, 0.55, 1); this.hiss(o, 'lowpass', 9000, 300, 1, 0.4, 0.8); this.tone(o, 'sine', 3200, 1500, 0.7, 0.07, 0.03); break; }
      case 'pull': { if (!this.ok('pull', 0.15)) return; const o = this.out(w(e.tower.t.x, e.tower.t.z), 0.7, false, 1); this.tone(o, 'sine', 40, 160, 0.5, 0.9, 0, 0.3); this.tone(o, 'sawtooth', 62, 240, 0.45, 0.15, 0, 0.3); this.hiss(o, 'bandpass', 200, 2400, 3, 0.5, 0.35, 0, 0.35); break; }
      case 'drone': { if (!this.ok('drone', 0.06)) return; const o = this.out(w(e.x, e.z), 0.18, false, 0.2); this.tone(o, 'square', 1500, 420, 0.06, 0.4); this.hiss(o, 'highpass', 4000, 3000, 1, 0.03, 0.4); break; }
      case 'boom': {
        if (!this.ok('boom' + e.kind, e.kind === 'strike' ? 0.05 : 0.06)) return; const o = this.out(w(e.x, e.z), e.kind === 'strike' || e.kind === 'core' ? 1.5 : 0.35 + e.r * 0.3, true, 0.9);
        if (e.kind === 'frost') { this.hiss(o, 'highpass', 6000, 2000, 2, 0.3, 0.7); this.tone(o, 'triangle', 2600, 900, 0.2, 0.3); return; }
        if (e.kind === 'plasma') { this.tone(o, 'sawtooth', 700, 60, 0.3, 0.6); this.hiss(o, 'bandpass', 3000, 300, 1, 0.35, 0.8); this.tone(o, 'sine', 120, 34, 0.4, 0.9); return; }
        const L = e.kind === 'strike' || e.kind === 'core' ? 1.6 : 0.5; if (L > 1) this.dip(0.35, 0.4); this.tone(o, 'sine', 120, 26, L, 1.1); this.hiss(o, 'lowpass', 2600, 90, 1, L, 1); this.hiss(o, 'highpass', 2600, 1200, 1, 0.09, 0.5); break;
      }
      case 'react': { if (!this.ok('r' + e.kind, 0.07)) return; const o = this.out(w(e.x, e.z), 0.5, false, 0.7); if (e.kind === 'thermal') { this.hiss(o, 'highpass', 1800, 6500, 1, 0.45, 0.6); this.tone(o, 'sine', 260, 70, 0.2, 0.8); } if (e.kind === 'shatter') { for (let i = 0; i < 5; i++) this.tone(o, 'triangle', 1800 + Math.random() * 2600, 900, 0.12 + Math.random() * 0.14, 0.3, i * 0.02); this.hiss(o, 'highpass', 5000, 3000, 1, 0.16, 0.8); this.tone(o, 'sine', 200, 50, 0.2, 0.8); } if (e.kind === 'conduct') { this.tone(o, 'square', 1800, 200, 0.2, 0.25); this.hiss(o, 'bandpass', 4000, 1500, 5, 0.25, 0.7); } break; }
      case 'death': { if (!this.ok('death', 0.04)) return; const b = e.enemy.boss, k = Math.min(1, e.enemy.maxHp / 400), o = this.out(w(e.enemy.x, e.enemy.z), b ? 1.4 : 0.26 + k * 0.4, true, 0.5); this.tone(o, 'sawtooth', 420 - k * 200, 45, b ? 1.4 : 0.16 + k * 0.2, 0.6); this.hiss(o, 'bandpass', 1900, 250, 1, b ? 1.6 : 0.18 + k * 0.2, 0.9); this.tone(o, 'square', 1200 + Math.random() * 600, 200, 0.07, 0.16); break; }
      case 'leak': { if (!this.ok('leak', 0.15)) return; const o = this.out(CENTER, 1, true, 0.8); this.tone(o, 'sine', 95, 26, 0.9, 1.1); this.hiss(o, 'lowpass', 1500, 80, 1, 0.7, 0.9); this.tone(o, 'sawtooth', 460, 330, 0.22, 0.3, 0.06); this.tone(o, 'sawtooth', 460, 330, 0.22, 0.3, 0.34); break; }
      case 'jam': { if (!this.ok('jam', 0.1)) return; const o = this.out(w(e.tower.t.x, e.tower.t.z), 0.5, true, 0.4); this.tone(o, 'square', 900, 90, 0.35, 0.3); this.hiss(o, 'bandpass', 2600, 500, 6, 0.35, 0.8); break; }
      case 'freeze': { if (!this.ok('freeze', 0.06)) return; const o = this.out(w(e.enemy.x, e.enemy.z), 0.26, false, 0.6); this.tone(o, 'triangle', 1700, 3100, 0.16, 0.4); this.hiss(o, 'highpass', 6000, 8000, 1, 0.14, 0.4); break; }
      case 'shield': case 'heal': { if (!this.ok(e.t, 0.2)) return; const o = this.out(w(e.enemy.x, e.enemy.z), 0.28, false, 0.7); const f = e.t === 'heal' ? 520 : 320; this.tone(o, 'triangle', f, f * 1.5, 0.35, 0.5, 0, 0.05); break; }
      case 'burrow': case 'charge': case 'bossphase': { if (!this.ok('boss', 0.3)) return; const o = this.out(w(e.enemy.x, e.enemy.z), 1.1, true, 1); this.tone(o, 'sawtooth', 70, 150, 0.9, 0.7, 0, 0.1); this.tone(o, 'sawtooth', 73, 141, 0.9, 0.7, 0, 0.1); this.hiss(o, 'lowpass', 500, 1400, 2, 0.9, 0.6, 0, 0.1); break; }
      case 'build': this.ui('place'); break;
      case 'upgrade': case 'spec': { if (!this.ok('up', 0.05)) return; const o = this.out(w(e.tower.x, e.tower.z), 0.6, false, 0.5), n = e.t === 'spec' ? [262, 392, 523, 784] : [330, 494, 659]; n.forEach((f, i) => { this.tone(o, 'square', f, f, 0.16, 0.1, i * 0.055); this.tone(o, 'triangle', f * 2, f * 2, 0.26, 0.2, i * 0.055); }); this.hiss(o, 'bandpass', 700, 3600, 2, 0.28, 0.3); break; }
      case 'sell': { if (!this.ok('sell', 0.05)) return; const o = this.out(CENTER, 0.6, false, 0.3); this.hiss(o, 'lowpass', 2400, 200, 1, 0.3, 0.6); this.ui('coin'); break; }
      case 'sector': { if (!this.ok('sector', 0.2)) return; const o = this.out(CENTER, 0.9, false, 1); this.hiss(o, 'lowpass', 120, 900, 1, 1.4, 0.7, 0, 0.4); this.tone(o, 'sine', 44, 70, 1.4, 0.9, 0, 0.3); [220, 330, 440].forEach((f, i) => this.tone(o, 'triangle', f, f, 0.7, 0.14, 0.5 + i * 0.12, 0.05)); break; }
      case 'ability': { const o = this.out(w(e.x, e.z), 0.9, false, 1); if (e.id === 'strike') { this.tone(o, 'sine', 2600, 500, 0.85, 0.2, 0, 0.1); this.hiss(o, 'bandpass', 4000, 700, 2, 0.85, 0.35, 0, 0.5); } else if (e.id === 'stasis') { this.tone(o, 'sine', 900, 110, 0.9, 0.7); this.tone(o, 'triangle', 1360, 170, 0.9, 0.3); } else { this.tone(o, 'sawtooth', 90, 520, 0.6, 0.35, 0, 0.1); this.tone(o, 'triangle', 440, 880, 0.5, 0.4, 0.1); } break; }
      case 'wavestart': { const o = this.out(CENTER, 0.8, false, 1); this.tone(o, 'sawtooth', 110, 110, 0.7, 0.32, 0, 0.06); this.tone(o, 'sawtooth', 165, 165, 0.7, 0.24, 0, 0.06); this.tone(o, 'sawtooth', 147, 147, 0.9, 0.32, 0.45, 0.06); this.tone(o, 'sine', 60, 36, 1, 0.9); break; }
      case 'waveend': { const o = this.out(CENTER, 0.6, false, 0.9); [294, 440, 587].forEach((f, i) => this.tone(o, 'triangle', f, f, 0.7, 0.3, i * 0.1)); break; }
      case 'won': this.score.sting('win'); break;
      case 'lost': { this.score.sting('lose'); const o = this.out(CENTER, 1, true, 1); this.tone(o, 'sawtooth', 220, 40, 2.4, 0.6); this.tone(o, 'sine', 80, 20, 2.6, 1); this.hiss(o, 'lowpass', 2000, 60, 1, 2.4, 0.8); break; }
      case 'boss': this.ui('alarm'); break;
      default: break;
    }
  }
}
