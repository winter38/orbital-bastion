/**
 * Interface sounds, calculated once from how small real objects ring: a tap on wood or plastic, a kalimba tongue, a slide of card.
 * Every sound has a few variants that differ slightly, so repeated presses do not sound copied.
 */
export type UiSound = 'hover' | 'press' | 'select' | 'open' | 'close' | 'deny' | 'tick' | 'coin' | 'card' | 'pick' | 'ready' | 'star';
/** Frequency, time to fade by 60 dB, loudness. */
type Mode = [hz: number, sec: number, amp: number];

const VARIANTS: Record<UiSound, number> = { hover: 4, press: 4, select: 4, open: 3, close: 3, deny: 2, tick: 4, coin: 3, card: 4, pick: 1, ready: 1, star: 1 };
const WOOD: Mode[] = [[205, 0.085, 1], [470, 0.06, 0.55], [905, 0.04, 0.32], [1640, 0.022, 0.16], [2550, 0.012, 0.07]];
const SMALL: Mode[] = [[430, 0.05, 0.8], [980, 0.034, 0.5], [1810, 0.02, 0.26], [2900, 0.011, 0.1]];
const FELT: Mode[] = [[118, 0.13, 1], [196, 0.09, 0.6], [330, 0.05, 0.25]];
const COIN: Mode[] = [[1870, 0.2, 0.5], [2965, 0.16, 0.4], [4310, 0.1, 0.2], [5240, 0.06, 0.1]];

class Clip {
  x: Float32Array; private sr: number; private rnd: () => number;
  constructor(sec: number, sr: number, rnd: () => number) { this.x = new Float32Array(Math.ceil(sec * sr)); this.sr = sr; this.rnd = rnd; }
  /** A soft hammer hits something. `soft` is how long the touch lasts, in seconds: longer is duller. */
  hit(modes: Mode[], at: number, gain: number, soft = 0.0012, pitch = 1): this {
    const s = Math.floor(at * this.sr), tune = pitch * (1 + (this.rnd() - 0.5) * 0.035);
    for (const [f, sec, amp] of modes) {
      const w = (2 * Math.PI * f * tune * (1 + (this.rnd() - 0.5) * 0.02)) / this.sr, k = 6.9 / (sec * this.sr), a = amp * gain * (0.85 + this.rnd() * 0.3), n = Math.min(this.x.length - s, Math.ceil(sec * 1.4 * this.sr)), rise = soft * this.sr;
      for (let i = 0; i < n; i++) this.x[s + i]! += Math.sin(w * i) * Math.exp(-k * i) * a * (1 - Math.exp(-i / rise));
    }
    return this.brush(at, 0.006, 1400, gain * 0.35, 0.0008);
  }
  /** One tongue of a kalimba: a warm tone and a short knock. */
  note(f: number, at: number, gain: number, sec = 0.5): this { return this.hit([[f, sec, 1], [f * 2.01, sec * 0.45, 0.16], [f * 5.42, 0.05, 0.1]], at, gain, 0.0022); }
  /** Air or card: noise without its sharp part, swelling and fading. */
  brush(at: number, sec: number, cut: number, gain: number, attack = sec * 0.35): this {
    const s = Math.floor(at * this.sr), n = Math.min(this.x.length - s, Math.ceil(sec * 2.6 * this.sr)), c = 1 - Math.exp((-2 * Math.PI * cut) / this.sr); let a = 0, b = 0;
    for (let i = 0; i < n; i++) { const t = i / this.sr; a += c * (this.rnd() * 2 - 1 - a); b += c * (a - b); this.x[s + i]! += b * gain * 3.2 * (1 - Math.exp(-t / attack)) * Math.exp((-t / sec) * 2.6); }
    return this;
  }
  /** Ends in silence, never in a click. */
  done(peak: number): Float32Array {
    const n = this.x.length, f = Math.min(n, Math.floor(this.sr * 0.012)); for (let i = 0; i < f; i++) this.x[n - 1 - i]! *= i / f;
    let top = 1e-6; for (const v of this.x) top = Math.max(top, Math.abs(v)); for (let i = 0; i < n; i++) this.x[i]! *= peak / top; return this.x;
  }
}
const MAKE: Record<UiSound, (c: (sec: number) => Clip) => Float32Array> = {
  hover: (c) => c(0.05).hit(SMALL, 0, 0.4, 0.0016, 1.25).done(0.055),
  press: (c) => c(0.2).hit(WOOD, 0, 1, 0.0011).hit(SMALL, 0.062, 0.24, 0.0012, 1.1).done(0.34),
  select: (c) => c(0.34).hit(SMALL, 0, 0.7).note(587.3, 0.008, 0.36, 0.3).done(0.25),
  open: (c) => c(0.6).hit(WOOD, 0, 0.8).brush(0.01, 0.15, 850, 0.26).note(440, 0.05, 0.3, 0.45).note(587.3, 0.115, 0.32, 0.45).done(0.3),
  close: (c) => c(0.42).hit(WOOD, 0, 0.95, 0.0016, 0.86).hit(FELT, 0.004, 0.4, 0.002).note(293.7, 0.03, 0.16, 0.3).done(0.31),
  deny: (c) => c(0.34).hit(FELT, 0, 1, 0.003).hit(FELT, 0.105, 0.85, 0.003, 0.88).done(0.42),
  tick: (c) => c(0.045).hit(SMALL, 0, 0.5, 0.0009, 1.6).done(0.09),
  coin: (c) => c(0.34).hit(COIN, 0, 0.55, 0.0009).hit(COIN, 0.066, 0.7, 0.0009, 1.19).hit(SMALL, 0, 0.3).done(0.17),
  card: (c) => c(0.32).brush(0, 0.075, 2600, 0.6, 0.03).hit(SMALL, 0.082, 0.5, 0.0014, 0.8).done(0.28),
  pick: (c) => c(1.1).hit(WOOD, 0, 0.6).note(293.7, 0, 0.4, 0.8).note(440, 0.075, 0.42, 0.8).note(587.3, 0.15, 0.5, 0.9).done(0.4),
  ready: (c) => c(0.9).note(440, 0, 0.45, 0.6).note(880, 0.11, 0.5, 0.75).done(0.33),
  star: (c) => c(0.95).hit(SMALL, 0, 0.4).note(587.3, 0, 0.4, 0.6).note(880, 0.07, 0.5, 0.8).hit(COIN, 0.07, 0.1).done(0.36),
};
export function uiSounds(sr: number): Record<UiSound, Float32Array[]> {
  let seed = 7; const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  return Object.fromEntries((Object.keys(MAKE) as UiSound[]).map((id) => [id, Array.from({ length: VARIANTS[id] }, () => MAKE[id]((sec) => new Clip(sec, sr, rnd)))])) as Record<UiSound, Float32Array[]>;
}
