/** Instruments and the mixing desk. Times are in beats, pitches are MIDI notes. */
import { Buf, SR, Svf, bi, chorus, clamp, comp, convolve, db, drive, echo, eq, hz, limit, lufs, rnd, room, spectrum, width, type Comp, type Eq } from './dsp.ts';

export interface Strip { name: string; stem: string; /** Loudness of this strip in LUFS, measured while it plays. */ lv: number; eq?: Eq[]; pre?: Eq[]; drive?: number; comp?: Comp; chorus?: number; width?: number; rev?: number; dly?: number; duck?: number }
export interface Bus { o: Strip; b: Buf; s: Song }

export class Song {
  bpm: number; bars: number; n: number; kicks: [number, number][] = []; buses: Bus[] = []; hall: Buf; dlyBeats = 0.75; dlyFb = 0.42; swing = 0;
  constructor(bpm: number, bars: number, hall = 3.2, bright = 0.5, tail = 0) { this.bpm = bpm; this.bars = bars; this.n = Math.round(bars * 4 * 60 / bpm * SR + tail * SR); this.hall = room(hall, 0.024, bright); }
  at(beat: number): number { return Math.round(beat * 60 / this.bpm * SR); }
  bus(o: Strip): Bus { const b = { o, b: new Buf(this.n), s: this }; this.buses.push(b); return b; }
  /** Sums one stem through the desk. */
  mix(stem: string, report?: (o: Strip, b: Buf) => void): Buf {
    const out = new Buf(this.n), rev = new Buf(this.n), dly = new Buf(this.n), pump = new Float32Array(this.n);
    for (const [k, v] of this.kicks) { const a = this.at(k), len = Math.round(SR * 0.26); for (let i = 0; i < len; i++) { const j = (a + i) % this.n, e = v * Math.min(1, i / 90) * (1 - i / len) ** 1.6; if (e > pump[j]!) pump[j] = e; } }
    for (const { o, b } of this.buses) {
      if (o.stem !== stem) continue; if (o.pre) eq(b, o.pre); if (o.drive) drive(b, o.drive, 0.12); if (o.chorus) chorus(b, 0.0022, 0.45, o.chorus); if (o.eq) eq(b, o.eq); if (o.comp) comp(b, o.comp); if (o.width !== undefined) width(b, o.width);
      b.gain(db(o.lv - lufs(b))); if (report) report(o, b);
      const g = 1, d = o.duck ?? 0; for (let i = 0; i < this.n; i++) { const k = g * (1 - d * pump[i]!), l = b.l[i]! * k, r = b.r[i]! * k; out.l[i]! += l; out.r[i]! += r; if (o.rev) { rev.l[i]! += l * o.rev; rev.r[i]! += r * o.rev; } if (o.dly) { dly.l[i]! += l * o.dly; dly.r[i]! += r * o.dly; } }
    }
    const e = echo(dly, this.dlyBeats * 60 / this.bpm, this.dlyFb); out.add(e); rev.add(e, 0.35); eq(rev, [{ t: 'hp', f: 170 }, { t: 'bell', f: 420, q: 0.8, g: -2.5 }]); return out.add(convolve(rev, this.hall));
  }
}
/** Energy per octave of a balanced mix. The master equaliser goes 60% of the way there. */
const CURVE = [-9, -6.5, -7.5, -8, -9, -11.5, -15, -19.5, -25];
/** Tone, glue, a touch of tape, loudness, ceiling. `soft` keeps the top darker, for quiet pieces. */
export function master(b: Buf, target: number, soft = 0): Buf {
  eq(b, [{ t: 'hp', f: 28 }]); const now = spectrum(b), F = [42, 85, 175, 350, 700, 1400, 2800, 5600, 10500];
  eq(b, now.map((v, i) => ({ t: 'bell', f: F[i]!, q: 0.9, g: clamp((CURVE[i]! - (i > 5 ? soft : 0) - v) * 0.6, -4, 5) }))); b.gain(db(-14 - lufs(b))); comp(b, { th: -12, ratio: 2, a: 0.025, r: 0.16 }); drive(b, 1.05);
  for (let i = 0; i < 2; i++) { b.gain(db(target - lufs(b))); limit(b, db(-1.5)); } return b;
}

// ------------------------------------------------------------------- voices

type Osc = 'saw' | 'sqr' | 'tri';
export interface Patch {
  osc?: Osc; n?: number; det?: number; wide?: number; sub?: number; air?: number; oct?: number;
  cut: number; env?: number; fa?: number; fd?: number; fs?: number; q?: number; track?: number; pole4?: boolean;
  a: number; d?: number; s?: number; r: number; vib?: number; vibHz?: number; scoop?: number; lfo?: number; lfoBeats?: number; g?: number; human?: number;
}
const blep = (t: number, dt: number): number => { if (t < dt) { const x = t / dt; return x + x - x * x - 1; } if (t > 1 - dt) { const x = (t - 1) / dt; return x * x + x + x + 1; } return 0; };

export function syn(bus: Bus, beat: number, beats: number, note: number, vel: number, p: Patch): void {
  const s = bus.s, N = s.n, hold = beats * 60 / s.bpm, len = Math.round((hold + p.r) * SR), start = s.at(beat) + Math.round((p.human ?? 0.004) * rnd() * SR), n = p.n ?? 1, f0 = hz(note), osc = p.osc ?? 'saw';
  const ph = new Float64Array(n * 2), ra = new Float64Array(n * 2), pl = new Float64Array(n * 2), pr = new Float64Array(n * 2), m = p.oct ? n * 2 : n, norm = 0.5 / Math.sqrt(m);
  for (let i = 0; i < m; i++) { const u = n > 1 ? (i % n) / (n - 1) * 2 - 1 : 0, w = u * (i % 2 ? -1 : 1) * (p.wide ?? 0); ph[i] = rnd(); ra[i] = 2 ** (((p.det ?? 0) * u + bi() * (p.det ?? 0) * 0.12) / 1200) * (i >= n ? 2 : 1) / SR; const g = i >= n ? p.oct! : 1; pl[i] = Math.cos((w + 1) * Math.PI / 4) * g; pr[i] = Math.sin((w + 1) * Math.PI / 4) * g; }
  const fl = new Svf(), fr = new Svf(), gl = new Svf(), gr = new Svf(), d = p.d ?? 0.2, sus = p.s ?? 1, fa = p.fa ?? 0.004, fd = p.fd ?? 0.25, fs = p.fs ?? 0, q = p.q ?? 0.8, vh = (p.vibHz ?? 5.2) * (1 + bi() * 0.08), vp = rnd() * 6, trk = 2 ** ((note - 60) / 12 * (p.track ?? 0.3)), amp = vel * norm * 1.7 * (p.g ?? 1); let sp = 0, e = 0, fr0 = f0;
  const rel = Math.exp(-5 / (p.r * SR)), dk = 1 - Math.exp(-3 / (d * SR)), hs = hold * SR, as = Math.max(1, p.a * SR);
  for (let i = 0; i < len; i++) {
    const t = i / SR;
    if (i % 16 === 0) {
      const fe = t < fa ? t / fa : fs + (1 - fs) * Math.exp(-3 * (t - fa) / fd), rl = t > hold ? Math.exp(-3 * (t - hold) / p.r) : 1, w = p.lfo ? p.lfo * Math.sin(2 * Math.PI * (beat + t * s.bpm / 60) / (p.lfoBeats ?? 4)) : 0, c = p.cut * trk * 2 ** ((p.env ?? 0) * fe * rl * (0.5 + 0.5 * vel) + w); fl.set(c, q); fr.set(c, q); if (p.pole4) { gl.set(c, 0.6); gr.set(c, 0.6); }
      fr0 = f0 * 2 ** (((p.vib ?? 0) * Math.min(1, t / 0.6) * Math.sin(vh * 2 * Math.PI * t + vp) - (p.scoop ?? 0) * Math.exp(-t / 0.035)) / 1200);
    }
    if (i < as) e = i / as; else if (i < hs) e += (sus - e) * dk; else e *= rel;
    let x = 0, y = 0;
    for (let k = 0; k < m; k++) { const dt = fr0 * ra[k]!; let u = ph[k]! + dt; if (u >= 1) u -= 1; ph[k] = u; let v: number; if (osc === 'saw') v = 2 * u - 1 - blep(u, dt); else { v = (u < 0.5 ? 1 : -1) + blep(u, dt) - blep((u + 0.5) % 1, dt); if (osc === 'tri') v = 1 - 4 * Math.abs(u - 0.5); } x += v * pl[k]!; y += v * pr[k]!; }
    if (p.air) { x += bi() * p.air; y += bi() * p.air; }
    fl.run(x); fr.run(y); x = fl.lp; y = fr.lp; if (p.pole4) { gl.run(x); gr.run(y); x = gl.lp; y = gr.lp; }
    if (p.sub) { sp += fr0 / 2 / SR; const u = Math.sin(2 * Math.PI * sp) * p.sub; x += u; y += u; }
    const j = (start + i) % N, g = e * amp; bus.b.l[j]! += x * g; bus.b.r[j]! += y * g;
  }
}

/** Voices through vowel formants: a small choir. */
export function choir(bus: Bus, beat: number, beats: number, note: number, vel: number, vowel: 'a' | 'o' | 'u' = 'a', a = 0.35, r = 0.9): void {
  const s = bus.s, V = { a: [[760, 1, 8], [1180, 0.6, 9], [2750, 0.32, 12], [3500, 0.2, 14]], o: [[480, 1, 8], [820, 0.5, 9], [2600, 0.16, 12], [3300, 0.1, 14]], u: [[330, 1, 7], [720, 0.28, 9], [2400, 0.07, 12], [3200, 0.05, 14]] }[vowel], up = note > 64 ? 1.14 : 1;
  const hold = beats * 60 / s.bpm, len = Math.round((hold + r) * SR), start = s.at(beat), n = 6, f0 = hz(note), ph = [], de = [], vr = [], vp = [], pan = [], late = []; for (let i = 0; i < n; i++) { ph.push(rnd()); de.push(2 ** (bi() * 13 / 1200)); vr.push(4.6 + rnd() * 1.3); vp.push(rnd() * 6.28); pan.push(i / (n - 1) * 1.5 - 0.75); late.push(rnd() * 0.05); }
  const F = V.map(([f, g, q]) => { const x = new Svf(), y = new Svf(); x.set(f! * up, q!); y.set(f! * up * 1.02, q!); return { x, y, g: g! }; }), body = [new Svf(), new Svf()]; body[0]!.set(f0 * 1.6, 0.7); body[1]!.set(f0 * 1.6, 0.7); const w = new Float64Array(n).fill(1);
  for (let i = 0; i < len; i++) {
    const t = i / SR; if (i % 32 === 0) for (let k = 0; k < n; k++) w[k] = f0 * de[k]! * 2 ** (Math.min(1, t / 0.7) * 16 * Math.sin(vr[k]! * 6.283 * t + vp[k]!) / 1200) / SR;
    let x = 0, y = 0; for (let k = 0; k < n; k++) { let u: number = ph[k]! + w[k]!; if (u >= 1) u -= 1; ph[k] = u; const v = (2 * u - 1 - blep(u, w[k]!)) * clamp((t - late[k]!) / 0.08, 0, 1), q = pan[k]!; x += v * (1 - q) * 0.5; y += v * (1 + q) * 0.5; }
    x += bi() * 0.05; y += bi() * 0.05; let ol = 0, or = 0; for (const f of F) { f.x.run(x); f.y.run(y); ol += f.x.bp * f.x.k * f.g; or += f.y.bp * f.y.k * f.g; } body[0]!.run(x); body[1]!.run(y); ol += body[0]!.lp * 0.35; or += body[1]!.lp * 0.35;
    const e = Math.min(1, t / a) * (t > hold ? Math.exp(-4 * (t - hold) / r) : 1), j = (start + i) % s.n, g = e * e * vel * 0.55; bus.b.l[j]! += ol * g; bus.b.r[j]! += or * g;
  }
}

/** Soft piano: stretched partials, three strings, a felt hammer. */
export function piano(bus: Bus, beat: number, note: number, vel: number, len = 4.5, soft = 1): void {
  const s = bus.s, f0 = hz(note), start = s.at(beat) + Math.round(rnd() * 0.008 * SR), n = Math.round(len * SR), B = 0.00035 * 2 ** ((note - 48) / 14), pan = clamp((note - 62) / 40, -0.6, 0.6), P = Math.min(18, Math.floor(9000 / f0));
  for (let k = 1; k <= P; k++) {
    const amp = vel * 0.34 / k ** (1.15 + soft * (1.1 - vel * 0.6)) * (0.35 + Math.abs(Math.sin(Math.PI * k / 7.3))), dec = (3.4 * 2 ** ((55 - note) / 20)) / (1 + 0.32 * (k - 1));
    for (const [c, side] of [[bi() * 0.7, -0.5], [bi() * 0.7, 0.5]] as const) { const f = f0 * k * Math.sqrt(1 + B * k * k) * 2 ** (c / 1200); if (f > 12000) continue; const w = 2 * Math.PI * f / SR, cr = Math.cos(w), ci = Math.sin(w), p0 = rnd() * 6.28; let x = Math.cos(p0), y = Math.sin(p0); const l = amp * (1 - pan * 0.6 - side * 0.5) * 0.5, r = amp * (1 + pan * 0.6 + side * 0.5) * 0.5, d1 = Math.exp(-1 / (dec * 0.22 * SR)), d2 = Math.exp(-1 / (dec * SR)); let e1 = 0.65, e2 = 0.35; for (let i = 0; i < n; i++) { const t = x * cr - y * ci; y = x * ci + y * cr; x = t; e1 *= d1; e2 *= d2; const g = (e1 + e2) * Math.min(1, i / 130) * Math.min(1, (n - i) / 4000), j = (start + i) % s.n; bus.b.l[j]! += y * g * l; bus.b.r[j]! += y * g * r; } }
  }
  const h = new Svf(); h.set(420 + vel * 500, 0.8); for (let i = 0; i < 2600; i++) { h.run(bi()); const v = h.bp * Math.exp(-i / 520) * vel * 0.16, j = (start + i) % s.n; bus.b.l[j]! += v; bus.b.r[j]! += v; }
}

/** Two operator FM: glass, bells, crystal. */
export function bell(bus: Bus, beat: number, note: number, vel: number, len = 3, ratio = 3.51, idx = 2.2, pan = bi() * 0.6): void {
  const s = bus.s, f = hz(note), start = s.at(beat), n = Math.round(len * SR), L = 1 - pan * 0.8, R = 1 + pan * 0.8; let a = 0, b = 0, c = 0, m = 0;
  for (let i = 0; i < n; i++) { const t = i / SR, e = Math.exp(-4.2 * t / len) * Math.min(1, i / 60) * Math.min(1, (n - i) / 2000), x = idx * vel * Math.exp(-7 * t / len); a += f / SR; b += f * 1.0025 / SR; m += f * ratio / SR; c += f * 2.004 / SR; const M = Math.sin(6.28318 * m) * x, h = Math.sin(6.28318 * c) * 0.22 * Math.exp(-8 * t / len), j = (start + i) % s.n, g = e * vel * 0.26; bus.b.l[j]! += (Math.sin(6.28318 * a + M) + h) * g * L; bus.b.r[j]! += (Math.sin(6.28318 * b + M) + h) * g * R; }
}

/** Plucked string for the guitars. `mute` is the palm on the bridge. */
export function string(bus: Bus, beat: number, beats: number, note: number, vel: number, pan: number, mute = false): void {
  const s = bus.s, f = hz(note) * 2 ** (bi() * 4 / 1200), D = SR / f - 0.5, len = Math.floor(D), fr = D - len, line = new Float32Array(len + 1), hold = beats * 60 / s.bpm, n = Math.round((hold + 0.07) * SR), start = s.at(beat) + Math.round(rnd() * 0.007 * SR), fb = mute ? 0.968 : 0.9975, damp = mute ? 0.42 : 0.24, L = Math.cos((pan + 1) * Math.PI / 4), R = Math.sin((pan + 1) * Math.PI / 4);
  const pick = new Svf(); pick.set(mute ? 2300 : 4200, 0.7); for (let i = 0; i <= len; i++) { pick.run(bi()); line[i] = pick.lp; } const c = line.slice(), pp = Math.max(1, Math.floor(len * 0.13)); for (let i = 0; i <= len; i++) line[i] = c[i]! - c[(i + pp) % (len + 1)]!; let p = 0, z = 0;
  for (let i = 0; i < n; i++) { const a = line[p]!, b = line[(p + 1) % (len + 1)]!, v = b + (a - b) * fr; z = v * (1 - damp) + z * damp; line[p] = z * fb; if (++p > len) p = 0; const t = i / SR, g = vel * (t > hold ? Math.exp(-(t - hold) / 0.012) : 1), j = (start + i) % s.n; bus.b.l[j]! += v * g * L; bus.b.r[j]! += v * g * R; }
}
/** Root, fifth and octave, played twice, left and right. */
export const power = (bus: Bus, beat: number, beats: number, root: number, vel: number, mute = false): void => { for (const p of [-0.95, 0.95]) for (const k of mute ? [0, 7] : [0, 7, 12]) string(bus, beat, beats, root + k, vel, p, mute); };

// -------------------------------------------------------------------- drums

function hit(bus: Bus, beat: number, sec: number, pan: number, fn: (t: number, i: number) => number, late = 0): void {
  const s = bus.s, start = s.at(beat) + Math.round(late * SR), n = Math.round(sec * SR), L = Math.min(1, 1 - pan), R = Math.min(1, 1 + pan); for (let i = 0; i < n; i++) { const v = fn(i / SR, i) * Math.min(1, (n - i) / 300), j = (start + i) % s.n; bus.b.l[j]! += v * L; bus.b.r[j]! += v * R; }
}
export function kick(bus: Bus, beat: number, vel = 1, o: { f?: number; len?: number; click?: number; pump?: boolean } = {}): void {
  if (o.pump !== false) bus.s.kicks.push([beat, vel]); const f = o.f ?? 47, len = o.len ?? 0.34, c = o.click ?? 0.5, h = new Svf(); h.set(3400, 0.9); let p = 0;
  hit(bus, beat, len + 0.1, 0, (t) => { p += (f + 95 * Math.exp(-t / 0.028) + 260 * Math.exp(-t / 0.005)) / SR; h.run(bi()); return (Math.tanh(Math.sin(6.28318 * p) * 1.7) * Math.exp(-3.2 * (t / len) ** 1.5) + h.bp * c * Math.exp(-t / 0.006)) * vel * 0.85; });
}
export function snare(bus: Bus, beat: number, vel = 1, o: { f?: number; len?: number; tone?: number; late?: number } = {}): void {
  const f = o.f ?? 188, len = o.len ?? 0.19, a = new Svf(), b = new Svf(); a.set(1900, 0.6); b.set(6200, 0.7); let p = 0, q = 0;
  hit(bus, beat, len * 3, 0, (t) => { const k = 1 + 0.55 * Math.exp(-t / 0.014); p += f * k / SR; q += f * 1.72 * k / SR; const w = bi(); a.run(w); b.run(w); return ((Math.sin(6.28318 * p) + 0.55 * Math.sin(6.28318 * q)) * Math.exp(-t / 0.075) * (o.tone ?? 0.5) + (a.bp * 0.85 + b.hp * 0.34) * (0.55 * Math.exp(-t / len) + 0.6 * Math.exp(-t / 0.022))) * vel * 0.8; }, o.late);
}
export function clap(bus: Bus, beat: number, vel = 1): void { const a = new Svf(); a.set(1350, 1.1); hit(bus, beat, 0.4, 0, (t) => { a.run(bi()); const e = t < 0.033 ? Math.exp(-(t % 0.011) / 0.0035) : Math.exp(-(t - 0.033) / 0.085); return a.bp * e * vel * 0.9; }); }
const METAL = [205.3, 304.4, 369.6, 522.7, 540, 800];
export function hat(bus: Bus, beat: number, vel = 1, open = false, pan = 0.22): void { const h = new Svf(), len = open ? 0.17 : 0.032 + vel * 0.014, ph = METAL.map(() => rnd()); h.set(5800, 0.8); hit(bus, beat, len * 4, pan, (t) => { let m = 0; for (let k = 0; k < 6; k++) { ph[k]! += METAL[k]! * 1.6 / SR; m += ph[k]! % 1 < 0.5 ? 1 : -1; } h.run(m * 0.13 + bi() * 0.55); return h.hp * Math.exp(-t / len) * vel * 0.42; }, bi() * 0.002 + 0.002); }
export function crash(bus: Bus, beat: number, vel = 1, len = 2.4, pan = -0.3): void { const h = new Svf(), g = new Svf(), ph = METAL.map(() => rnd()); h.set(4300, 0.7); g.set(9500, 1.5); for (const side of [-0.35, 0.35]) hit(bus, beat, len, clamp(pan + side, -0.9, 0.9), (t) => { let m = 0; for (let k = 0; k < 6; k++) { ph[k]! += METAL[k]! * 2.13 / SR; m += ph[k]! % 1 < 0.5 ? 1 : -1; } h.run(m * 0.1 + bi() * 0.7); g.run(h.hp); return (h.hp * 0.6 + g.bp * 0.5) * (0.5 * Math.exp(-t / 0.09) + 0.6 * Math.exp(-3.6 * t / len)) * vel * 0.3; }); }
/** Big war drum. Several players never hit at the same instant. */
export function taiko(bus: Bus, beat: number, vel = 1, f = 74, players = 3): void {
  for (let k = 0; k < players; k++) { const ff = f * (1 + bi() * 0.035), a = new Svf(), ph = [0, 0, 0, 0]; a.set(900 + vel * 1400, 0.8); hit(bus, beat, 1.5, bi() * 0.55, (t) => { const w = ff * (1 + 0.45 * Math.exp(-t / 0.03)) / SR; let v = 0; const M = [1, 1.59, 2.14, 2.92], G = [1, 0.42, 0.25, 0.14], D = [0.42, 0.2, 0.13, 0.08]; for (let m = 0; m < 4; m++) { ph[m]! += w * M[m]!; v += Math.sin(6.28318 * ph[m]!) * G[m]! * Math.exp(-t / D[m]!); } a.run(bi()); return (Math.tanh(v * 1.5) + a.bp * 0.9 * Math.exp(-t / 0.013) + a.lp * 0.3 * Math.exp(-t / 0.05)) * vel * 0.62 / Math.sqrt(players); }, rnd() * 0.014); }
}
/** Struck steel. */
export function anvil(bus: Bus, beat: number, vel = 1, f = 620, pan = 0.4): void { const R = [1, 1.483, 2.17, 2.76, 3.91, 5.2], ph = R.map(() => rnd()); hit(bus, beat, 0.9, pan, (t) => { let v = 0; for (let k = 0; k < 6; k++) { ph[k]! += f * R[k]! / SR; v += Math.sin(6.28318 * ph[k]!) * Math.exp(-t * (6 + k * 5)) / (1 + k * 0.3); } return (v * 0.22 + bi() * 0.5 * Math.exp(-t / 0.004)) * vel * 0.6; }); }
export function tickp(bus: Bus, beat: number, vel = 1, f = 2100, pan = 0): void { let p = 0; const h = new Svf(); h.set(f * 1.7, 3); hit(bus, beat, 0.07, pan, (t) => { p += f / SR; h.run(bi()); return (Math.sin(6.28318 * p) * 0.4 + h.bp * 0.9) * Math.exp(-t / 0.011) * vel * 0.4; }); }
/** Noise that climbs and stops on `beat + beats`. */
export function riser(bus: Bus, beat: number, beats: number, vel = 1, lo = 300, hi = 7000): void { const T = beats * 60 / bus.s.bpm; for (const pan of [-0.6, 0.6]) { const h = new Svf(); hit(bus, beat, T, pan, (t, i) => { const u = t / T; if (i % 16 === 0) h.set(lo * (hi / lo) ** u, 1.6); h.run(bi()); return h.bp * u ** 2.6 * vel * 0.5 * Math.min(1, (T - t) / 0.012); }); } }
export function drop(bus: Bus, beat: number, vel = 1, len = 2.2): void { let p = 0; hit(bus, beat, len, 0, (t) => { p += (28 + 70 * Math.exp(-t / 0.32)) / SR; return Math.sin(6.28318 * p) * Math.exp(-3 * t / len) * Math.min(1, t / 0.004) * vel * 0.8; }); }
export function wind(bus: Bus, vel: number, lo: number, hi: number, cycles: number): void { const N = bus.s.n; for (const [x, ph] of [[bus.b.l, 0], [bus.b.r, 1.3]] as const) { const noise = new Float32Array(N).map(bi); const h = new Svf(), g = new Svf(); for (let i = -SR; i < N; i++) { if (i % 32 === 0) { const u = i / N * 6.28318 * cycles, k = 0.5 + 0.3 * Math.sin(u + ph) + 0.2 * Math.sin(u * 3 + ph * 2); h.set(lo * (hi / lo) ** k, 2.2); g.set(lo * (hi / lo) ** (1 - k), 5); } const w = noise[(i + N) % N]!; h.run(w); g.run(w); if (i >= 0) x[i]! += (h.bp * 0.7 + g.bp * 0.25) * vel; } } }

// ------------------------------------------------------------------ writing

/** "x..o" steps: x loud, o soft, X accent. */
export const steps = (pat: string, bar: number, fn: (beat: number, vel: number) => void, per = 4): void => { [...pat.replace(/[| ]/g, '')].forEach((c, i) => { if (c !== '.') fn(bar * 4 + i / per, c === 'X' ? 1 : c === 'x' ? 0.8 : 0.42); }); };
const NAME: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const midi = (s: string): number => { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s)!; return NAME[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3]! + 1) * 12; };
/** "A4:1.5 D5:.5 -:1" as [beat, length, note]. */
export const tune = (s: string): [number, number, number][] => { let t = 0; const o: [number, number, number][] = []; for (const w of s.trim().split(/\s+/)) { const [n, d] = w.split(':'); if (n !== '-') o.push([t, +d!, midi(n!)]); t += +d!; } return o; };
