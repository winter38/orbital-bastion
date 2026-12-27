/** Signal processing for the music renderer. Every effect is circular: a tail that leaves the end of the loop returns at its start. */
export const SR = 44100;
export type Mono = Float32Array;
export class Buf {
  l: Mono; r: Mono; n: number;
  constructor(n: number) { this.n = n; this.l = new Float32Array(n); this.r = new Float32Array(n); }
  add(o: Buf, g = 1): this { for (let i = 0; i < this.n; i++) { this.l[i]! += o.l[i]! * g; this.r[i]! += o.r[i]! * g; } return this; }
  gain(g: number): this { for (let i = 0; i < this.n; i++) { this.l[i]! *= g; this.r[i]! *= g; } return this; }
  peak(): number { let p = 0; for (let i = 0; i < this.n; i++) p = Math.max(p, Math.abs(this.l[i]!), Math.abs(this.r[i]!)); return p; }
  copy(): Buf { const b = new Buf(this.n); b.l.set(this.l); b.r.set(this.r); return b; }
}
export const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12);
export const db = (d: number): number => 10 ** (d / 20);
export const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);

let seed = 1;
export const reseed = (s: number): void => { seed = s >>> 0 || 1; };
export const rnd = (): number => { seed = (seed + 0x6d2b79f5) >>> 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
export const bi = (): number => rnd() * 2 - 1;

/** State variable filter that stays stable while its cutoff moves. */
export class Svf {
  a = 0; b = 0; g = 0; k = 1; d = 1; lp = 0; bp = 0; hp = 0;
  set(f: number, q = 0.707): void { this.g = Math.tan(Math.PI * clamp(f, 10, 20000) / SR); this.k = 1 / q; this.d = 1 / (1 + this.g * (this.g + this.k)); }
  run(x: number): void { const hp = (x - (this.g + this.k) * this.a - this.b) * this.d, v = this.g * hp, bp = v + this.a, w = this.g * bp, lp = w + this.b; this.a = bp + v; this.b = lp + w; this.hp = hp; this.bp = bp; this.lp = lp; }
}

export type Eq = { t: 'hp' | 'lp' | 'bell' | 'low' | 'high'; f: number; q?: number; g?: number };
const coef = (e: Eq): number[] => {
  const A = 10 ** ((e.g ?? 0) / 40), w = 2 * Math.PI * e.f / SR, c = Math.cos(w), al = Math.sin(w) / (2 * (e.q ?? 0.707)), s = 2 * Math.sqrt(A) * al; let b: number[], a: number[];
  if (e.t === 'hp') { b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
  else if (e.t === 'lp') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
  else if (e.t === 'bell') { b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; }
  else if (e.t === 'low') { b = [A * (A + 1 - (A - 1) * c + s), 2 * A * (A - 1 - (A + 1) * c), A * (A + 1 - (A - 1) * c - s)]; a = [A + 1 + (A - 1) * c + s, -2 * (A - 1 + (A + 1) * c), A + 1 + (A - 1) * c - s]; }
  else { b = [A * (A + 1 + (A - 1) * c + s), -2 * A * (A - 1 + (A + 1) * c), A * (A + 1 + (A - 1) * c - s)]; a = [A + 1 - (A - 1) * c + s, 2 * (A - 1 - (A + 1) * c), A + 1 - (A - 1) * c - s]; }
  return [b[0]! / a[0]!, b[1]! / a[0]!, b[2]! / a[0]!, a[1]! / a[0]!, a[2]! / a[0]!];
};
export function biquad(x: Mono, [b0, b1, b2, a1, a2]: number[]): void {
  let z1 = 0, z2 = 0; const n = x.length, warm = Math.min(n, SR);
  for (let i = -warm; i < n; i++) { const v = x[i < 0 ? i + n : i]!, y = b0! * v + z1; z1 = b1! * v - a1! * y + z2; z2 = b2! * v - a2! * y; if (i >= 0) x[i] = y; }
}
export const eq = (b: Buf, list: Eq[]): Buf => { for (const e of list) { const c = coef(e); biquad(b.l, c); biquad(b.r, c); } return b; };

// ---------------------------------------------------------------- distortion

const TAPS = 24, OS = 4, FIR = new Float64Array(TAPS * OS).map((_, i) => { const m = TAPS * OS, x = (i - (m - 1) / 2) / OS, w = 0.42 - 0.5 * Math.cos(2 * Math.PI * i / (m - 1)) + 0.08 * Math.cos(4 * Math.PI * i / (m - 1)), c = 0.92; return (x === 0 ? c : Math.sin(Math.PI * x * c) / (Math.PI * x)) * w; });
/** Four times oversampled waveshaper: no aliasing whistle on loud guitars and basses. */
export function shape(x: Mono, fn: (v: number) => number): void {
  const n = x.length, up = new Float32Array((n + TAPS * 2) * OS), src = new Float32Array(n + TAPS * 4); for (let i = 0; i < src.length; i++) src[i] = x[(i - TAPS * 2 + n * 2) % n]!; // wrapped copy, so the inner loop needs no modulo
  for (let i = 0; i < up.length; i++) { const base = (i >> 2) + TAPS, ph = i & 3; let s = 0; for (let t = 0; t < TAPS; t++) s += FIR[t * OS + ph]! * src[base - t]!; up[i] = fn(s); }
  for (let i = 0; i < n; i++) { let s = 0; const c = (i + TAPS * 2 - 1) * OS + OS - 1; for (let t = 0; t < TAPS * OS; t++) s += FIR[t]! * up[c - t]!; x[i] = s / OS; }
}
export const drive = (b: Buf, g: number, bias = 0): Buf => { const o = Math.tanh(bias), k = 1 / Math.tanh(Math.min(g, 3)), f = (v: number): number => (Math.tanh(v * g + bias) - o) * k; shape(b.l, f); shape(b.r, f); return b; };

// ------------------------------------------------------------------ dynamics

export interface Comp { th: number; ratio: number; a: number; r: number; make?: number }
export function comp(b: Buf, o: Comp): Buf {
  const a = Math.exp(-1 / (SR * o.a)), r = Math.exp(-1 / (SR * o.r)), mk = db(o.make ?? 0), n = b.n; let e = 0;
  for (let i = -Math.min(n, SR * 2); i < n; i++) { const j = i < 0 ? i + n : i, v = Math.max(Math.abs(b.l[j]!), Math.abs(b.r[j]!), 1e-6), over = Math.max(0, 20 * Math.log10(v) - o.th) * (1 - 1 / o.ratio); e = over > e ? over + (e - over) * a : over + (e - over) * r; if (i >= 0) { const g = db(-e) * mk; b.l[j]! *= g; b.r[j]! *= g; } }
  return b;
}
/** Look-ahead limiter. */
export function limit(b: Buf, ceil: number): Buf {
  const n = b.n, W = Math.round(SR * 0.004), need = new Float32Array(n), rel = Math.exp(-1 / (SR * 0.09));
  for (let i = 0; i < n; i++) need[i] = Math.min(1, ceil / Math.max(1e-9, Math.abs(b.l[i]!), Math.abs(b.r[i]!)));
  const min = new Float32Array(n), q: number[] = []; let h = 0;
  for (let i = -W; i < n + W; i++) { const v = need[((i % n) + n) % n]!; while (q.length > h && need[((q[q.length - 1]! % n) + n) % n]! >= v) q.pop(); q.push(i); while (q[h]! < i - W) h++; if (i - W >= 0 && i - W < n) min[i - W] = need[((q[h]! % n) + n) % n]!; if (h > 5000) { q.splice(0, h); h = 0; } }
  const env = new Float32Array(n); let g = 1; for (let i = -Math.min(n, SR); i < n; i++) { const m = min[(i + n) % n]!; g = m < g ? m : m + (g - m) * rel; if (i >= 0) env[i] = g; }
  let s = 0; for (let i = -W; i < 0; i++) s += env[i + n]!;
  for (let i = 0; i < n; i++) { s += env[i]! - env[(i - W + n) % n]!; const k = Math.min(s / W, need[i]!); b.l[i]! *= k; b.r[i]! *= k; } return b;
}

// -------------------------------------------------------------------- reverb

function fft(re: Float64Array, im: Float64Array, inv: boolean): void {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]!; re[i] = re[j]!; re[j] = t; t = im[i]!; im[i] = im[j]!; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1, ang = (inv ? 2 : -2) * Math.PI / len, cs = new Float64Array(half), sn = new Float64Array(half); for (let k = 0; k < half; k++) { cs[k] = Math.cos(ang * k); sn[k] = Math.sin(ang * k); }
    for (let i = 0; i < n; i += len) for (let k = 0; k < half; k++) { const a = i + k, b = a + half, xr = re[b]! * cs[k]! - im[b]! * sn[k]!, xi = re[b]! * sn[k]! + im[b]! * cs[k]!; re[b] = re[a]! - xr; im[b] = im[a]! - xi; re[a]! += xr; im[a]! += xi; }
  }
  if (inv) for (let i = 0; i < n; i++) { re[i]! /= n; im[i]! /= n; }
}
/** Circular convolution with a stereo room. Left and right go through one complex transform. */
export function convolve(b: Buf, ir: Buf): Buf {
  let N = 1; while (N < ir.n * 2) N <<= 1; const hop = N - ir.n, out = new Buf(b.n);
  const spec = (x: Mono): [Float64Array, Float64Array] => { const r = new Float64Array(N), i = new Float64Array(N); r.set(x); fft(r, i, false); return [r, i]; }, L = spec(ir.l), R = spec(ir.r);
  for (let at = 0; at < b.n; at += hop) {
    const m = Math.min(hop, b.n - at);
    for (const [x, H, y] of [[b.l, L, out.l], [b.r, R, out.r]] as const) {
      const r = new Float64Array(N), i = new Float64Array(N); r.set(x.subarray(at, at + m)); fft(r, i, false);
      for (let k = 0; k < N; k++) { const a = r[k]!, c = i[k]!; r[k] = a * H[0][k]! - c * H[1][k]!; i[k] = a * H[1][k]! + c * H[0][k]!; } fft(r, i, true);
      for (let k = 0; k < m + ir.n; k++) y[(at + k) % b.n]! += r[k]!;
    }
  }
  return out;
}
/** A synthetic hall: noise in three bands, the lows ring longest, the highs die first. */
export function room(sec: number, pre = 0.02, bright = 0.5): Buf {
  const n = Math.round(SR * sec), b = new Buf(n), p = Math.round(pre * SR), bands: [number, number, number, number][] = [[160, 700, 1.1, 1], [700, 3200, 0.9, 0.9], [3200, 11000, 0.5, bright]];
  for (const x of [b.l, b.r]) {
    for (const [lo, hi, dec, g] of bands) { const y = new Float32Array(n); for (let i = p; i < n; i++) { const t = (i - p) / SR; y[i] = bi() * Math.exp(-6.9 * t / (sec * 0.85 * dec)) * Math.min(1, t / 0.018 + 0.12) * (1 - i / n); } biquad(y, coef({ t: 'hp', f: lo })); biquad(y, coef({ t: 'lp', f: hi })); for (let i = 0; i < n; i++) x[i]! += y[i]! * g; }
    for (let k = 0; k < 9; k++) x[p + Math.floor((0.004 + rnd() * 0.05) * SR)]! += bi() * 2.2;
    let e = 0; for (const v of x) e += v * v; e = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) x[i]! *= e;
  }
  return b;
}
/** Ping-pong echo, darker with every repeat. */
export function echo(b: Buf, sec: number, fb: number, lp = 3200): Buf {
  const n = b.n, d = Math.round(sec * SR), o = new Buf(n), dl = new Float32Array(d), dr = new Float32Array(d), k = 1 - Math.exp(-2 * Math.PI * lp / SR); let p = 0, a = 0, c = 0, ha = 0, hc = 0;
  for (let i = -Math.min(n, SR * 8); i < n; i++) { const j = i < 0 ? i + n : i, l = dl[p]!, r = dr[p]!; a += (r - a) * k; c += (l - c) * k; ha += (a - ha) * 0.025; hc += (c - hc) * 0.025; dl[p] = (b.l[j]! + b.r[j]!) * 0.5 + (a - ha) * fb; dr[p] = (c - hc) * fb * 1.02; if (++p === d) p = 0; if (i >= 0) { o.l[i] = l; o.r[i] = r; } }
  return o;
}
export function chorus(b: Buf, depth = 0.0025, rate = 0.5, mix = 0.5): Buf {
  const n = b.n, s = b.copy(), cyc = Math.max(1, Math.round(rate * n / SR)) / n * 2 * Math.PI;
  for (const [x, y, ph] of [[s.l, b.l, 0], [s.r, b.r, 1.7]] as const) for (let i = 0; i < n; i++) { const d = (0.011 + depth * Math.sin(i * cyc + ph)) * SR, f = Math.floor(d), t = d - f; y[i] = x[i]! * (1 - mix * 0.4) + ((x[(i - f + n) % n]! * (1 - t) + x[(i - f - 1 + n) % n]! * t)) * mix; }
  return b;
}
export function width(b: Buf, w: number): Buf { for (let i = 0; i < b.n; i++) { const m = (b.l[i]! + b.r[i]!) / 2, s = (b.l[i]! - b.r[i]!) / 2 * w; b.l[i] = m + s; b.r[i] = m - s; } return b; }

// -------------------------------------------------------------------- meters

/** Integrated loudness by ITU-R BS.1770 with both gates. */
export function lufs(b: Buf): number {
  const k = b.copy(); eq(k, [{ t: 'high', f: 1681, q: 0.7072, g: 4 }, { t: 'hp', f: 38, q: 0.5 }]);
  const w = Math.round(SR * 0.4), h = Math.round(SR * 0.1), p: number[] = []; for (let i = 0; i + w <= b.n; i += h) { let s = 0; for (let j = i; j < i + w; j++) s += k.l[j]! ** 2 + k.r[j]! ** 2; p.push(s / w); }
  const L = (x: number): number => -0.691 + 10 * Math.log10(x + 1e-12), mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length), g1 = p.filter((x) => L(x) > -70), rel = L(mean(g1)) - 10; return L(mean(g1.filter((x) => L(x) > rel)));
}
export const BANDS = [[20, 60], [60, 120], [120, 250], [250, 500], [500, 1000], [1000, 2000], [2000, 4000], [4000, 8000], [8000, 16000]] as const;
/** Share of energy per octave-wide band, in dB of the whole. */
export function spectrum(b: Buf): number[] {
  const N = 8192, e = new Float64Array(N / 2); for (let at = 0; at + N <= b.n; at += N * 3) { const r = new Float64Array(N), i = new Float64Array(N); for (let k = 0; k < N; k++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * k / N); r[k] = b.l[at + k]! * w; i[k] = b.r[at + k]! * w; } fft(r, i, false); for (let k = 1; k < N / 2; k++) e[k]! += r[k]! ** 2 + i[k]! ** 2 + r[N - k]! ** 2 + i[N - k]! ** 2; }
  const sum = (lo: number, hi: number): number => { let s = 0; for (let k = 1; k < N / 2; k++) { const f = k * SR / N; if (f >= lo && f < hi) s += e[k]!; } return s; }, all = sum(20, 20000); return BANDS.map(([a, c]) => Math.round(10 * Math.log10(sum(a, c) / all + 1e-9) * 10) / 10);
}
export function correlation(b: Buf): number { let a = 0, c = 0, d = 0; for (let i = 0; i < b.n; i++) { a += b.l[i]! * b.r[i]!; c += b.l[i]! ** 2; d += b.r[i]! ** 2; } return a / Math.sqrt(c * d + 1e-12); }
