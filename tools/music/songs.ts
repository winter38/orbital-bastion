/** The score. Everything is in D, so the game's own cues (D and A) always fit. One melody, THEME, returns in every piece. */
import { reseed, rnd } from './dsp.ts';
import { Song, anvil, bell, choir, clap, crash, drop, hat, kick, piano, power, riser, snare, steps, syn, taiko, tickp, tune, wind, type Bus, type Patch } from './kit.ts';

/** Tempo and length in bars. src/audio/music.ts has the same table for the player. */
export const SONGS: Record<string, [bpm: number, bars: number]> = { menu: [72, 24], moon: [104, 32], ice: [84, 24], lava: [118, 32], boss: [144, 40] };

// ------------------------------------------------------------------ patches

const PAD: Patch = { n: 7, det: 14, wide: 1, cut: 1500, env: 1, fa: 1.6, fd: 4, fs: 0.5, q: 0.7, a: 0.9, r: 1.6, lfo: 0.35, lfoBeats: 16 };
const STR: Patch = { n: 6, det: 11, wide: 0.9, cut: 3400, env: 0.9, fa: 0.4, fd: 2, fs: 0.7, q: 0.7, a: 0.22, r: 0.5, vib: 11, human: 0.02, air: 0.03 };
const SPIC: Patch = { n: 5, det: 10, wide: 0.8, cut: 2300, env: 2, fa: 0.006, fd: 0.09, q: 0.9, a: 0.008, d: 0.13, s: 0.12, r: 0.09, human: 0.009, air: 0.08 };
const BRASS: Patch = { n: 5, det: 8, wide: 0.6, cut: 720, env: 2.5, fa: 0.09, fd: 0.7, fs: 0.62, q: 0.8, track: 0.5, a: 0.05, d: 0.4, s: 0.8, r: 0.22, vib: 7, scoop: 45, human: 0.012, pole4: true };
const LOW: Patch = { n: 3, det: 9, wide: 0.25, cut: 240, env: 3.4, fa: 0.003, fd: 0.13, fs: 0.12, q: 2.2, track: 0.4, a: 0.003, d: 0.2, s: 0.55, r: 0.05, sub: 0.5, pole4: true, human: 0 };
const REESE: Patch = { n: 4, det: 19, wide: 0.5, cut: 700, env: 1.1, fa: 0.05, fd: 1.4, fs: 0.6, q: 1.4, a: 0.012, r: 0.12, sub: 0.55, lfo: 0.8, lfoBeats: 2, pole4: true, human: 0 };
const PLUCK: Patch = { n: 3, det: 9, wide: 0.7, cut: 1000, env: 3, fa: 0.002, fd: 0.16, q: 2, a: 0.002, d: 0.24, s: 0, r: 0.12, human: 0.003 };
const LEAD: Patch = { osc: 'sqr', n: 2, det: 7, wide: 0.35, cut: 1500, env: 0.8, fa: 0.03, fd: 0.6, fs: 0.5, q: 1, a: 0.03, d: 0.4, s: 0.8, r: 0.3, vib: 18, scoop: 60 };
const SUB: Patch = { osc: 'tri', cut: 190, a: 0.03, r: 0.25, sub: 0.5, human: 0 };

// ------------------------------------------------------------------ harmony

interface Chord { root: number; pad: number[] }
const CH: Record<string, Chord> = {
  Dm: { root: 38, pad: [50, 57, 62, 65] }, Bb: { root: 34, pad: [53, 58, 62, 65] }, F: { root: 41, pad: [53, 57, 60, 65] }, C: { root: 36, pad: [52, 55, 60, 64] }, Gm: { root: 43, pad: [55, 58, 62, 67] },
  A: { root: 33, pad: [52, 57, 61, 64] }, Asus: { root: 33, pad: [52, 57, 62, 64] }, Eb: { root: 39, pad: [51, 58, 63, 67] }, Cm: { root: 36, pad: [51, 55, 60, 63] }, Am: { root: 33, pad: [52, 57, 60, 64] },
  Dm9: { root: 38, pad: [57, 60, 64, 65] }, GD: { root: 38, pad: [55, 59, 62, 67] }, Bbmaj: { root: 34, pad: [53, 57, 62, 65] }, Dm5: { root: 38, pad: [50, 57, 62, 69] }, D: { root: 38, pad: [50, 57, 62, 66] }, G: { root: 43, pad: [55, 59, 62, 67] }, Ab: { root: 32, pad: [51, 56, 60, 63] },
};
const prog = (s: string): Chord[] => s.trim().split(/\s+/).map((x) => CH[x]!);
const HERO = 'Dm Bb F C Gm Dm Bb A';
const THEME = tune('A4:1.5 D5:.5 F5:2  F5:1.5 E5:.5 D5:2  A4:1.5 C5:.5 F5:2  E5:3 D5:.5 E5:.5  F5:1.5 G5:.5 Bb5:2  A5:1.5 F5:.5 D5:2  F5:1.5 E5:.5 D5:1 E5:1  C#5:2 E5:1 A4:1');

const play = (b: Bus, bar: number, notes: [number, number, number][], p: Patch, vel: number, tr = 0, legato = 1): void => { for (const [t, d, n] of notes) syn(b, bar * 4 + t, d * legato, n + tr, vel * (t % 4 === 0 ? 1 : 0.9), p); };
/** Sixteenths over a chord. `idx` picks tones, 4 and up are an octave higher, dots rest. */
const arp = (c: Chord, idx: string, fn: (beat: number, note: number, i: number) => void, per = 4): void => { [...idx.replace(/ /g, '')].forEach((d, i) => { if (d !== '.') { const k = +d; fn(i / per, c.pad[k % 4]! + (k >= 4 ? 12 : 0), i); } }); };
const swell = (b: Bus, bar: number, vel: number, beats = 4): void => { riser(b, bar * 4 - beats, beats, vel); };

// --------------------------------------------------------------------- menu

export function menu(): Song {
  reseed(11); const s = new Song(...SONGS.menu!, 4.2, 0.45), P = prog(HERO), st = 'calm'; s.dlyBeats = 0.75;
  const pad = s.bus({ name: 'pad', stem: st, lv: -25, rev: 0.5, eq: [{ t: 'hp', f: 130 }], chorus: 0.4 }), pno = s.bus({ name: 'pno', stem: st, lv: -19, rev: 0.38, dly: 0.12, eq: [{ t: 'hp', f: 90 }, { t: 'high', f: 4200, g: -2.5 }] }), sub = s.bus({ name: 'sub', stem: st, lv: -26 }), str = s.bus({ name: 'str', stem: st, lv: -20, rev: 0.5, eq: [{ t: 'hp', f: 140 }, { t: 'bell', f: 1100, q: 0.8, g: -2 }, { t: 'high', f: 3800, g: -4 }] }), cho = s.bus({ name: 'cho', stem: st, lv: -22, rev: 0.75, eq: [{ t: 'hp', f: 160 }] });
  const brs = s.bus({ name: 'brs', stem: st, lv: -23, rev: 0.6, eq: [{ t: 'hp', f: 90 }, { t: 'high', f: 2200, g: -4 }] }), dr = s.bus({ name: 'dr', stem: st, lv: -25.5, rev: 0.6, eq: [{ t: 'high', f: 1600, g: -7 }] }), air = s.bus({ name: 'air', stem: st, lv: -38, rev: 0.4 }), fx = s.bus({ name: 'fx', stem: st, lv: -34, rev: 0.6, eq: [{ t: 'high', f: 5000, g: -5 }] }), cel = s.bus({ name: 'cel', stem: st, lv: -25, rev: 0.55, eq: [{ t: 'high', f: 4000, g: -4 }] });
  wind(air, 1, 300, 1500, 3);
  for (let r = 0; r < 3; r++) P.forEach((c, i) => { const bar = r * 8 + i;
    for (const n of c.pad) syn(pad, bar * 4, 4, n, r === 0 ? 0.6 : 0.75, PAD); syn(sub, bar * 4, 3.9, c.root, 0.55 + r * 0.12, { ...SUB, a: 0.12 });
    arp(c, r === 0 ? '0.2.4.2.' : r === 1 ? '02424642' : '02465642', (t, n, k) => piano(pno, bar * 4 + t * 2, n, (k === 0 ? 0.5 : 0.32) + r * 0.04 + rnd() * 0.06), 4);
    if (r === 0) return; for (const [k, n] of c.pad.entries()) if (k > 0) choir(cho, bar * 4, 4, n + (r === 2 && k === 3 ? 12 : 0), r === 1 ? 0.32 : 0.55, r === 1 ? 'u' : 'a', 0.5, 1.2);
    for (const n of [c.root + 12, c.pad[1]!]) syn(str, bar * 4, 4, n, r === 1 ? 0.45 : 0.8, STR);
    if (r === 2) { for (const n of [c.root, c.root + 12]) syn(brs, bar * 4, 3.6, n, 0.7, { ...BRASS, a: 0.16, cut: 560 }); steps(dr, bar, (b, v) => taiko(dr, b, v, 66)); }
  });
  for (const [t, d, n] of THEME) { piano(pno, 32 + t, n, 0.66, 5); if (d >= 1) piano(pno, 32 + t, n - 12, 0.36, 5); if (t < 28) syn(str, 64 + t, d, n, 0.95, { ...STR, a: 0.12 }); syn(brs, 64 + t, d * 0.95, n - 12, 0.8, { ...BRASS, a: 0.1, cut: 600 }); }
  for (const [t, , n] of THEME.filter((_, i) => i < 6)) bell(cel, t, n, 0.3, 4, 3.0, 1.1); // the melody is only hinted at first
  function steps(_b: Bus, bar: number, fn: (b: number, v: number) => void): void { for (const [o, v] of (bar % 2 ? [[0, 0.8], [1.5, 0.4], [2, 0.6], [3, 0.5], [3.5, 0.6]] : [[0, 1], [2.5, 0.45], [3, 0.6]]) as [number, number][]) fn(bar * 4 + o, v); }
  for (const b of [8, 16]) { swell(fx, b, b === 16 ? 0.9 : 0.45); drop(dr, b * 4, b === 16 ? 0.9 : 0.5, 3); crash(fx, b * 4, b === 16 ? 1 : 0.5, 4); } drop(dr, 0, 0.6, 3); crash(fx, 80, 0.7, 3.5); return s;
}

// --------------------------------------------------------------------- moon

/** Hades-3. Cold machine pulse, 104 bpm. */
export function moon(): Song {
  reseed(23); const s = new Song(...SONGS.moon!, 2.9, 0.5), F = prog(`Dm Dm Bb Bb Gm Gm Am A  ${HERO}  ${HERO}  Bb C Dm Dm Bb C A A`); s.dlyBeats = 0.75;
  // calm: what plays while the player builds
  const pad = s.bus({ name: 'pad', stem: 'calm', lv: -24.5, rev: 0.45, eq: [{ t: 'hp', f: 150 }], chorus: 0.4 }), arpB = s.bus({ name: 'arpB', stem: 'calm', lv: -20, rev: 0.22, dly: 0.42, eq: [{ t: 'hp', f: 220 }] }), sub = s.bus({ name: 'sub', stem: 'calm', lv: -24 }), bel = s.bus({ name: 'bel', stem: 'calm', lv: -20, rev: 0.5, dly: 0.25 }), tk = s.bus({ name: 'tk', stem: 'calm', lv: -29, rev: 0.25, dly: 0.2 }), air = s.bus({ name: 'air', stem: 'calm', lv: -40 }), low = s.bus({ name: 'low', stem: 'calm', lv: -26, rev: 0.4 }), pno = s.bus({ name: 'pno', stem: 'calm', lv: -23, rev: 0.4, dly: 0.2 });
  wind(air, 1, 250, 1100, 4);
  F.forEach((c, bar) => { const q = Math.floor(bar / 8);
    for (const n of c.pad) syn(pad, bar * 4, 4, n, 0.7, { ...PAD, cut: q === 3 ? 2300 : 1400 });
    arp(c, ['0.2.1.3.4.2.3.1.', '0.24.1.3.42.3.1.', '02413524024135.2', '0...2...4...3...'][q]!, (t, n, k) => syn(arpB, bar * 4 + t, 0.2, n + 12, 0.5 + (k % 4 === 0 ? 0.22 : 0) + rnd() * 0.1, { ...PLUCK, cut: 900 + 450 * Math.sin(bar * 0.39) }));
    for (const t of [0, 1.5, 2.5]) syn(sub, bar * 4 + t, t ? 0.45 : 1.2, c.root, t ? 0.45 : 0.75, SUB);
    if (q !== 3) steps('o..o..o...o.o..o', bar, (b, v) => tickp(tk, b, v, b % 1 ? 2400 : 1500, Math.sin(b * 2.3) * 0.6)); if (bar % 4 === 0) { taiko(low, bar * 4, 0.55, 58, 2); taiko(low, bar * 4 + 3.5, 0.3, 58, 2); }
    if (q === 0 || q === 3) { piano(pno, bar * 4 + 2, c.pad[3]! + 12, 0.42, 4); piano(pno, bar * 4 + 3.5, c.pad[2]! + 12, 0.32, 4); }
  });
  for (const [t, , n] of THEME.filter((_, i) => i % 5 !== 1)) bell(bel, 32 + t, n + 12, 0.42, 3.4, 3.51, 1.3);
  // fight: joins on top of the calm part
  const kk = s.bus({ name: 'kk', stem: 'fight', lv: -16, eq: [{ t: 'bell', f: 300, q: 1, g: -3 }] }), sn = s.bus({ name: 'sn', stem: 'fight', lv: -17.5, rev: 0.16, comp: { th: -16, ratio: 3, a: 0.012, r: 0.12 } }), hh = s.bus({ name: 'hh', stem: 'fight', lv: -25, rev: 0.05 }), bs = s.bus({ name: 'bs', stem: 'fight', lv: -17.5, drive: 2, duck: 0.6, eq: [{ t: 'hp', f: 38 }, { t: 'bell', f: 900, q: 0.8, g: 2 }] }), sp = s.bus({ name: 'sp', stem: 'fight', lv: -20.5, rev: 0.28, duck: 0.15, eq: [{ t: 'hp', f: 190 }, { t: 'bell', f: 2600, q: 0.8, g: 2.5 }] }), br = s.bus({ name: 'br', stem: 'fight', lv: -16.5, drive: 1.6, rev: 0.34, duck: 0.1, eq: [{ t: 'hp', f: 110 }, { t: 'bell', f: 1700, q: 0.8, g: 2 }] }), tm = s.bus({ name: 'tm', stem: 'fight', lv: -21, rev: 0.32 }), fx = s.bus({ name: 'fx', stem: 'fight', lv: -27, rev: 0.3 }), ch = s.bus({ name: 'ch', stem: 'fight', lv: -22, rev: 0.6, duck: 0.15, eq: [{ t: 'hp', f: 200 }] });
  F.forEach((c, bar) => { const q = Math.floor(bar / 8), fill = bar % 8 === 7;
    steps(q === 3 && bar < 28 ? 'X.......X.......' : fill ? 'X..x..x.x..x....' : bar % 2 ? 'X..x..x.x.......' : 'X.....x.x..x....', bar, (b, v) => kick(kk, b, v));
    if (!(q === 3 && bar < 28)) steps('....X.......X..o', bar, (b, v) => { snare(sn, b, v); if (v > 0.9) clap(sn, b, 0.5); }); if (fill) steps('..........oxxXXX', bar, (b, v) => snare(sn, b, v * 0.8, { f: 210 }));
    steps(q === 0 ? 'x.o.x.o.x.o.x.oo' : 'xoxoxoxoxoxoxoxo', bar, (b, v) => hat(hh, b, v * 0.75)); steps('..x...x...x...x.', bar, (b, v) => { if (q) hat(hh, b, v * 0.55, true, -0.25); });
    [...'0.00.00.0.00.07.'].forEach((d, i) => { if (d !== '.') syn(bs, bar * 4 + i / 4, 0.2, c.root + (d === '7' ? 12 : 0), i % 4 === 0 ? 1 : 0.78, { ...LOW, cut: 230 + 90 * Math.sin(bar * 0.8) + q * 25 }); });
    arp(c, q === 2 ? '0424142404241424' : '0020010020020100', (t, n, k) => syn(sp, bar * 4 + t, 0.16, n + (q === 2 ? 12 : 0), (k % 4 === 0 ? 1 : k % 2 ? 0.55 : 0.72) * (q === 3 && bar < 28 ? 0.6 : 1), SPIC));
    if (q === 1) for (const [t, d] of [[0, 1.4], [1.5, 0.4], [3, 0.9]] as const) for (const n of [c.root + 12, c.pad[1]!]) syn(br, bar * 4 + t, d, n, 0.62, BRASS);
    if (q >= 2) for (const n of [c.root, c.root + 12]) syn(br, bar * 4, 3.7, n, 0.5, BRASS); if (q === 3) for (const n of c.pad.slice(1)) choir(ch, bar * 4, 4, n, 0.5, 'a', 0.25, 0.8);
    steps(q === 3 ? 'X..x..x.X..x.xxx' : bar % 4 === 3 ? '..........x.x.xx' : '', bar, (b, v) => taiko(tm, b, v * 0.85, 78));
  });
  play(br, 16, THEME, BRASS, 0.95, -12, 0.94); play(br, 16, THEME, { ...BRASS, cut: 1000 }, 0.5, 0, 0.94);
  for (const b of [0, 8, 16, 24, 28]) crash(fx, b * 4, b === 16 ? 1 : 0.75, 2.6); swell(fx, 16, 0.8); swell(fx, 24, 0.5); swell(fx, 32, 0.9, 8); drop(tm, 64, 0.6); return s;
}

// ---------------------------------------------------------------------- ice

/** Kryos. Glass, choir and slow heavy drums, 84 bpm in triplets. */
export function ice(): Song {
  reseed(37); const s = new Song(...SONGS.ice!, 4.6, 0.75), F = prog(`Dm9 Dm9 GD GD Bbmaj Bbmaj C Asus  Dm Am Bb F Gm Dm Eb A  ${HERO}`); s.dlyBeats = 2 / 3; s.dlyFb = 0.5;
  const pad = s.bus({ name: 'pad', stem: 'calm', lv: -24.5, rev: 0.6, eq: [{ t: 'hp', f: 180 }, { t: 'high', f: 4000, g: 3 }], chorus: 0.5 }), gl = s.bus({ name: 'gl', stem: 'calm', lv: -19.5, rev: 0.45, dly: 0.35, eq: [{ t: 'hp', f: 250 }] }), ch = s.bus({ name: 'ch', stem: 'calm', lv: -24, rev: 0.8, eq: [{ t: 'hp', f: 200 }] }), sub = s.bus({ name: 'sub', stem: 'calm', lv: -25 }), air = s.bus({ name: 'air', stem: 'calm', lv: -35, rev: 0.3 }), pno = s.bus({ name: 'pno', stem: 'calm', lv: -22, rev: 0.5, dly: 0.15 }), tk = s.bus({ name: 'tk', stem: 'calm', lv: -31, rev: 0.5, dly: 0.3 });
  wind(air, 1, 500, 3200, 4);
  F.forEach((c, bar) => { const q = Math.floor(bar / 8);
    for (const n of c.pad) syn(pad, bar * 4, 4, n, 0.7, { ...PAD, cut: 2000 }); syn(sub, bar * 4, 3.6, c.root, 0.7, SUB);
    arp(c, ['0..2..4..3..', '0.24.35.42.1', '024642024642'][q]!, (t, n) => bell(gl, bar * 4 + t, n + 24, 0.3 + rnd() * 0.12, 2.2, 2.756, 1.2, Math.sin(bar + t * 3) * 0.7), 3);
    if (q !== 0) for (const n of c.pad.slice(1)) choir(ch, bar * 4, 4, n, 0.42, q === 1 ? 'u' : 'o', 0.7, 1.4); for (const t of [0, 2]) piano(pno, bar * 4 + t, c.pad[t ? 2 : 0]! + (q ? 0 : 12), 0.4, 5);
    for (let i = 0; i < 4; i++) if (rnd() < 0.5) tickp(tk, bar * 4 + Math.floor(rnd() * 12) / 3, 0.6, 3600 + rnd() * 1800, rnd() * 1.6 - 0.8);
  });
  for (const [t, , n] of THEME) bell(gl, 64 + t, n + 12, 0.5, 4, 3.51, 1.6, 0);
  const kk = s.bus({ name: 'kk', stem: 'fight', lv: -16 }), sn = s.bus({ name: 'sn', stem: 'fight', lv: -17, rev: 0.42, comp: { th: -15, ratio: 3, a: 0.012, r: 0.2 } }), hh = s.bus({ name: 'hh', stem: 'fight', lv: -25, rev: 0.12, dly: 0.12 }), bs = s.bus({ name: 'bs', stem: 'fight', lv: -19, drive: 1.9, duck: 0.6, eq: [{ t: 'hp', f: 34 }] }), sp = s.bus({ name: 'sp', stem: 'fight', lv: -20, rev: 0.4, duck: 0.15, eq: [{ t: 'hp', f: 200 }, { t: 'bell', f: 2800, q: 0.8, g: 3 }] }), st = s.bus({ name: 'st', stem: 'fight', lv: -21, rev: 0.45, duck: 0.15, eq: [{ t: 'hp', f: 180 }] }), br = s.bus({ name: 'br', stem: 'fight', lv: -18.5, drive: 1.5, rev: 0.4, eq: [{ t: 'hp', f: 80 }, { t: 'bell', f: 1700, q: 0.8, g: 2 }] }), tm = s.bus({ name: 'tm', stem: 'fight', lv: -20.5, rev: 0.45 }), fx = s.bus({ name: 'fx', stem: 'fight', lv: -27, rev: 0.4 }), vox = s.bus({ name: 'vox', stem: 'fight', lv: -17.5, rev: 0.6, eq: [{ t: 'hp', f: 200 }] });
  F.forEach((c, bar) => { const q = Math.floor(bar / 8), fill = bar % 4 === 3;
    steps(q === 0 ? 'X....x...o..' : bar % 2 ? 'X..o.x..x..x' : 'X....x..x...', bar, (b, v) => kick(kk, b, v, { len: 0.5, f: 43 }), 3); steps('......X.....', bar, (b, v) => { snare(sn, b, v, { len: 0.32, f: 168 }); clap(sn, b, 0.6); }, 3); if (fill) steps('.........xXX', bar, (b, v) => snare(sn, b, v * 0.7, { f: 200 }), 3);
    steps(q ? 'xooxooxooxoo' : 'x.ox.ox.ox.o', bar, (b, v) => hat(hh, b, v * 0.8), 3); syn(bs, bar * 4, q ? 2.6 : 3.6, c.root, 0.9, REESE); if (q) { syn(bs, bar * 4 + 8 / 3, 0.5, c.root + 12, 0.7, REESE); syn(bs, bar * 4 + 10 / 3, 0.6, c.root + 7, 0.7, REESE); }
    arp(c, q === 0 ? '001001002002' : '012321012423', (t, n, k) => syn(sp, bar * 4 + t, 0.2, n + (q === 2 ? 12 : 0), k % 3 === 0 ? 0.95 : 0.6, SPIC), 3);
    if (q) for (const n of [c.root + 12, c.pad[2]!, c.pad[3]!]) syn(st, bar * 4, 4, n, 0.7, STR); if (q !== 1) for (const n of [c.root, c.root + 12]) syn(br, bar * 4, q ? 3.6 : 1.6, n, q ? 0.7 : 0.8, BRASS);
    steps(q === 2 ? 'X..x..x..xxx' : q === 1 ? 'x.....x..x.x' : 'x...........', bar, (b, v) => taiko(tm, b, v * 0.9, 64), 3);
  });
  for (const [t, d, n] of THEME) { choir(vox, 64 + t, d, n, 0.85, 'a', 0.09, 0.5); choir(vox, 64 + t, d, n - 12, 0.6, 'a', 0.09, 0.5); syn(br, 64 + t, d * 0.94, n - 12, 0.85, BRASS); }
  play(st, 8, tune('A4:3 F4:1 E4:3 C5:1 D5:3 F5:1 C5:4 Bb4:3 D5:1 A4:4 G4:3 Bb4:1 A4:2 C#5:2'), { ...STR, a: 0.15 }, 0.9);
  for (const b of [0, 8, 16]) { crash(fx, b * 4, 0.9, 3.4); drop(tm, b * 4, 0.6, 2.6); } swell(fx, 8, 0.6); swell(fx, 16, 0.9); swell(fx, 24, 0.7); return s;
}

// --------------------------------------------------------------------- lava

/** The Forge. Phrygian riffs on guitars, war drums and steel, 118 bpm. */
export function lava(): Song {
  reseed(53); const s = new Song(...SONGS.lava!, 2.4, 0.45), F = prog('Dm Dm Eb Dm Dm Dm Cm Eb  Dm Eb Cm Dm Gm Eb Dm Eb  Dm Bb F C Gm Dm Eb A  Dm Dm Eb Eb Cm Cm Eb A'); s.dlyBeats = 0.75;
  const dn = s.bus({ name: 'dn', stem: 'calm', lv: -22, drive: 1.6, rev: 0.3, eq: [{ t: 'hp', f: 36 }] }), pad = s.bus({ name: 'pad', stem: 'calm', lv: -26, rev: 0.5, eq: [{ t: 'hp', f: 140 }, { t: 'lp', f: 5000 }] }), an = s.bus({ name: 'an', stem: 'calm', lv: -28, rev: 0.5, dly: 0.35 }), tm = s.bus({ name: 'tm', stem: 'calm', lv: -23, rev: 0.4 }), ld = s.bus({ name: 'ld', stem: 'calm', lv: -19.5, rev: 0.42, dly: 0.3, eq: [{ t: 'hp', f: 250 }] }), pl = s.bus({ name: 'pl', stem: 'calm', lv: -21.5, rev: 0.25, dly: 0.35, eq: [{ t: 'hp', f: 180 }] }), air = s.bus({ name: 'air', stem: 'calm', lv: -37 }), sh = s.bus({ name: 'sh', stem: 'calm', lv: -32, rev: 0.2 });
  wind(air, 1, 120, 600, 5);
  F.forEach((c, bar) => { const q = Math.floor(bar / 8);
    syn(dn, bar * 4, 4, c.root, 0.8, { ...REESE, cut: 260, lfo: 1, lfoBeats: 8, a: 0.2, r: 0.4 }); for (const n of c.pad) syn(pad, bar * 4, 4, n, 0.7, { ...PAD, cut: 1000 });
    steps(bar % 2 ? 'x.....o...x.o...' : 'X.....o.........', bar, (b, v) => taiko(tm, b, v * 0.7, 62, 2)); steps(bar % 4 === 2 ? '....x.......o...' : '............o...', bar, (b, v) => anvil(an, b, v * 0.8, b % 2 ? 540 : 700, Math.sin(b) * 0.6));
    steps('x.oox.oox.oox.oo', bar, (b, v) => hat(sh, b, v * 0.6, false, 0.4)); arp(c, q % 2 ? '0..1..2.4..2..1.' : '0.....1.....2...', (t, n) => syn(pl, bar * 4 + t, 0.2, n, 0.75, { ...PLUCK, cut: 850 }));
  });
  play(ld, 8, tune('D4:1.5 Eb4:.5 D4:2 G4:1.5 F4:.5 Eb4:2 Eb4:1 D4:1 C4:2 D4:4 Bb4:1.5 A4:.5 G4:2 Bb4:1 G4:1 Eb4:2 F4:1 Eb4:1 D4:2 Eb4:3 -:1'), LEAD, 0.7, 12, 0.96); play(ld, 24, tune('A4:1 Bb4:.5 A4:.5 F4:2 D4:4 G4:1 Ab4:.5 G4:.5 Eb4:2 Bb4:3 G4:1 C5:1.5 Bb4:.5 Ab4:1 G4:1 G4:4 Bb4:2 G4:2 A4:4'), LEAD, 0.65, 12, 0.96);
  const kk = s.bus({ name: 'kk', stem: 'fight', lv: -16 }), sn = s.bus({ name: 'sn', stem: 'fight', lv: -17.5, rev: 0.16, comp: { th: -16, ratio: 3, a: 0.012, r: 0.12 } }), gt = s.bus({ name: 'gt', stem: 'fight', lv: -19, pre: [{ t: 'hp', f: 110 }, { t: 'bell', f: 800, q: 0.7, g: 5 }], drive: 16, eq: [{ t: 'hp', f: 85 }, { t: 'lp', f: 4600, q: 0.8 }, { t: 'lp', f: 5600 }, { t: 'bell', f: 420, q: 1, g: -4 }, { t: 'bell', f: 2300, q: 1, g: 3 }], rev: 0.07, duck: 0.15 }), bs = s.bus({ name: 'bs', stem: 'fight', lv: -19, drive: 2.4, duck: 0.55, eq: [{ t: 'hp', f: 38 }, { t: 'lp', f: 3000 }] }), wd = s.bus({ name: 'wd', stem: 'fight', lv: -20, rev: 0.32 }), st = s.bus({ name: 'st', stem: 'fight', lv: -26, rev: 0.35 }), br = s.bus({ name: 'br', stem: 'fight', lv: -16.5, drive: 1.8, rev: 0.32, eq: [{ t: 'hp', f: 95 }, { t: 'bell', f: 1800, q: 0.8, g: 2 }] }), hh = s.bus({ name: 'hh', stem: 'fight', lv: -26.5, rev: 0.05 }), fx = s.bus({ name: 'fx', stem: 'fight', lv: -27, rev: 0.3 }), sp = s.bus({ name: 'sp', stem: 'fight', lv: -21.5, rev: 0.28, eq: [{ t: 'hp', f: 220 }] });
  const RIFF = ['X.xx..x.x.xx....', 'X.xx..x.X...x.x.'];
  F.forEach((c, bar) => { const q = Math.floor(bar / 8), brk = q === 3 && bar < 28, r = c.root < 36 ? c.root + 12 : c.root, g = r > 43 ? r - 12 : r;
    if (!brk) steps(RIFF[bar % 2]!, bar, (b, v) => { power(gt, b, v === 1 ? 0.45 : 0.22, g, v, v !== 1); syn(bs, b, v === 1 ? 0.4 : 0.2, c.root > 38 ? c.root - 12 : c.root, v, { ...LOW, cut: 260, q: 1.2 }); }); else { power(gt, bar * 4, 3.8, g, 0.9); syn(bs, bar * 4, 3.8, c.root > 38 ? c.root - 12 : c.root, 0.9, REESE); }
    steps(brk ? 'X.......x.......' : bar % 2 ? 'X..x..x.X...x.x.' : 'X..x..x.x..x....', bar, (b, v) => kick(kk, b, v)); steps(brk ? '' : '....X.......X...', bar, (b, v) => snare(sn, b, v, { f: 180, len: 0.21 })); if (bar % 8 === 7) steps('........xxxxXXXX', bar, (b, v) => snare(sn, b, v * 0.75));
    steps(brk ? 'X.xxX.xxX.xxXxXx' : 'x.....x...x.x...', bar, (b, v) => taiko(wd, b, v * (brk ? 0.95 : 0.7), b % 1 ? 88 : 70)); steps(q % 2 ? '....x..x....x...' : '....x.......x...', bar, (b, v) => anvil(st, b, v, 590, -0.4)); steps('x.x.x.x.x.x.x.x.', bar, (b, v) => hat(hh, b, v, q === 2, 0.3));
    if (q === 1 || q === 3) for (const [t, d] of (bar % 2 ? [[0, 0.4], [0.75, 0.4], [1.5, 1.8]] : [[0, 2.6], [3, 0.8]]) as [number, number][]) for (const n of [c.root, c.root + 12, c.root + 19]) syn(br, bar * 4 + t, d, n, 0.72, BRASS);
    if (q === 2) { for (const n of [c.root, c.root + 12]) syn(br, bar * 4, 3.6, n, 0.55, BRASS); arp(c, '0420042004200424', (t, n, k) => syn(sp, bar * 4 + t, 0.15, n + 12, k % 4 ? 0.6 : 1, SPIC)); }
  });
  const T = THEME.map(([t, d, n]) => [t, d, t >= 24 && t < 28 ? n + (n % 12 === 4 ? -1 : n % 12 === 2 ? 1 : 0) : n] as [number, number, number]); play(br, 16, T, BRASS, 1, -12, 0.94); play(br, 16, T, { ...BRASS, cut: 1000 }, 0.55, 0, 0.94);
  for (const b of [0, 8, 16, 24, 28]) crash(fx, b * 4, 0.85, 2.4); swell(fx, 16, 0.8); swell(fx, 24, 0.6); swell(fx, 32, 0.9, 8); drop(wd, 96, 0.7); return s;
}

// --------------------------------------------------------------------- boss

/** Any boss. 144 bpm, everybody plays. */
export function boss(): Song {
  reseed(71); const s = new Song(...SONGS.boss!, 2.6, 0.5), F = prog(`Dm Dm Dm Eb Dm Dm Bb A  Dm Dm Bb Bb Gm Gm Eb A  ${HERO}  Gm Gm Dm Dm Eb Eb A A  Dm Eb F Gm Dm Eb A A`), z = 'full'; s.dlyBeats = 0.75;
  const kk = s.bus({ name: 'kk', stem: z, lv: -16.5 }), sn = s.bus({ name: 'sn', stem: z, lv: -17, rev: 0.16, comp: { th: -16, ratio: 3, a: 0.01, r: 0.1 } }), hh = s.bus({ name: 'hh', stem: z, lv: -25.5, rev: 0.05 }), gt = s.bus({ name: 'gt', stem: z, lv: -19.5, pre: [{ t: 'hp', f: 110 }, { t: 'bell', f: 800, q: 0.7, g: 5 }], drive: 16, eq: [{ t: 'hp', f: 85 }, { t: 'lp', f: 4600, q: 0.8 }, { t: 'lp', f: 5600 }, { t: 'bell', f: 420, q: 1, g: -4 }, { t: 'bell', f: 2300, q: 1, g: 3 }], rev: 0.06, duck: 0.15 }), bs = s.bus({ name: 'bs', stem: z, lv: -19.5, drive: 2.2, duck: 0.55, eq: [{ t: 'hp', f: 38 }] }), sp = s.bus({ name: 'sp', stem: z, lv: -20.5, rev: 0.26, duck: 0.12, eq: [{ t: 'hp', f: 220 }, { t: 'bell', f: 2800, q: 0.8, g: 2.5 }] }), br = s.bus({ name: 'br', stem: z, lv: -15.5, drive: 1.7, rev: 0.3, eq: [{ t: 'hp', f: 90 }, { t: 'bell', f: 1700, q: 0.8, g: 2.5 }] }), ch = s.bus({ name: 'ch', stem: z, lv: -19, rev: 0.5, eq: [{ t: 'hp', f: 200 }] }), wd = s.bus({ name: 'wd', stem: z, lv: -21, rev: 0.32 }), fx = s.bus({ name: 'fx', stem: z, lv: -26.5, rev: 0.3 }), bm = s.bus({ name: 'bm', stem: z, lv: -17, drive: 2.6, rev: 0.4, eq: [{ t: 'hp', f: 40 }] }), pd = s.bus({ name: 'pd', stem: z, lv: -27, rev: 0.5, duck: 0.2, eq: [{ t: 'hp', f: 200 }] });
  const braam = (bar: number, r: number): void => { for (const n of [r - 12, r, r + 7, r + 12]) syn(bm, bar * 4, 3.2, n, 0.9, { n: 6, det: 16, wide: 0.9, cut: 190, env: 3.4, fa: 0.16, fd: 1.1, fs: 0.2, q: 1, a: 0.03, r: 0.9, scoop: 90, pole4: true }); drop(wd, bar * 4, 0.9, 2.4); };
  F.forEach((c, bar) => { const q = Math.floor(bar / 8), half = q === 3, lo = c.root > 38 ? c.root - 12 : c.root, g = c.root < 36 ? c.root + 12 : c.root > 43 ? c.root - 12 : c.root;
    if (half) { power(gt, bar * 4, 3.8, g, 0.9); syn(bs, bar * 4, 3.9, lo, 0.9, REESE); } else steps(q === 2 ? 'X.xxX.xxX.xxX.xx' : bar % 4 === 3 ? 'X.xxX.xxX.X.X.X.' : 'X.xxx.xxX.xxx.xx', bar, (b, v) => { power(gt, b, v === 1 ? 0.4 : 0.2, g, v, v !== 1); syn(bs, b, 0.2, lo, v, { ...LOW, cut: 270, q: 1.2 }); });
    steps(half ? 'X.........x.....' : q === 0 ? 'X..xx...X..xx...' : 'X.xxX.xxX.xxX.xx', bar, (b, v) => kick(kk, b, v * (b % 1 ? 0.85 : 1), { len: 0.24, click: 0.8 })); steps(half ? '........X.......' : '....X.......X...', bar, (b, v) => snare(sn, b, v, { len: half ? 0.3 : 0.17 })); if (bar % 8 === 7) steps('....x.x.xxxxXXXX', bar, (b, v) => snare(sn, b, v * 0.7, { f: 205 }));
    steps(half ? 'x...x...x...x...' : 'x.x.x.x.x.x.x.x.', bar, (b, v) => hat(hh, b, v, q >= 2, 0.3)); steps(half ? 'X..x..x.X..x..xx' : bar % 2 ? 'x..x..x...x.x...' : '', bar, (b, v) => taiko(wd, b, v * 0.8, 74));
    arp(c, half ? '0.2.4.2.0.2.4.2.' : q === 4 ? '0246424602464246' : '0010020030020010', (t, n, k) => syn(sp, bar * 4 + t, 0.13, n + (q >= 2 ? 12 : 0), k % 4 ? 0.6 : 1, SPIC)); for (const n of c.pad) syn(pd, bar * 4, 4, n, 0.7, { ...PAD, cut: 1200, a: 0.1 });
    if (q === 1) for (const t of [0, 0.75, 1.5]) for (const n of c.pad.slice(1)) choir(ch, bar * 4 + t, t === 1.5 ? 1.6 : 0.35, n, 0.8, 'a', 0.03, 0.18);
    if (q === 2 || q === 4) { for (const n of [c.root, c.root + 12]) syn(br, bar * 4, 3.6, n, 0.6, BRASS); for (const n of c.pad.slice(2)) choir(ch, bar * 4, 4, n, 0.55, 'a', 0.12, 0.4); }
    if (half) for (const n of [...c.pad.slice(1), c.pad[1]! + 12]) choir(ch, bar * 4, 4, n, 0.8, 'o', 0.2, 0.7);
  });
  for (const [b, r] of [[0, 38], [4, 38], [24, 43], [28, 39]] as const) braam(b, r);
  play(br, 16, THEME, BRASS, 1, -12, 0.94); play(br, 16, THEME, { ...BRASS, cut: 1100 }, 0.7, 0, 0.94);
  play(br, 32, tune('D5:3 F5:1 Eb5:3 G5:1 F5:3 A5:1 G5:2 Bb5:2 A5:3 F5:1 G5:2 Eb5:2 E5:4 C#5:4'), BRASS, 1, -12, 0.95); play(br, 32, tune('D5:3 F5:1 Eb5:3 G5:1 F5:3 A5:1 G5:2 Bb5:2 A5:3 F5:1 G5:2 Eb5:2 E5:4 C#5:4'), { ...BRASS, cut: 1100 }, 0.6, 0, 0.95);
  for (const b of [0, 4, 8, 16, 20, 24, 32, 36]) crash(fx, b * 4, b % 8 ? 0.6 : 0.95, 2.4); for (const [b, l] of [[16, 8], [24, 4], [32, 8], [40, 8]] as const) swell(fx, b, 0.8, l); return s;
}

// ----------------------------------------------------------------- stingers

const ending = (s: Song): { br: Bus; ch: Bus; dr: Bus; st: Bus; fx: Bus } => ({ br: s.bus({ name: 'br', stem: 'hit', lv: -15, drive: 1.5, rev: 0.4, eq: [{ t: 'hp', f: 80 }] }), ch: s.bus({ name: 'ch', stem: 'hit', lv: -20, rev: 0.6, eq: [{ t: 'hp', f: 180 }] }), dr: s.bus({ name: 'dr', stem: 'hit', lv: -20, rev: 0.45 }), st: s.bus({ name: 'st', stem: 'hit', lv: -18.5, rev: 0.45, eq: [{ t: 'hp', f: 150 }] }), fx: s.bus({ name: 'fx', stem: 'hit', lv: -26, rev: 0.4 }) });
/** Victory: the theme turns to D major. */
export function win(): Song {
  reseed(83); const s = new Song(96, 4, 3.4, 0.5, 3.5), { br, ch, dr, st, fx } = ending(s), C = [[CH.D!, 0, 2], [CH.G!, 2, 2], [CH.Bb!, 4, 2], [CH.C!, 6, 2], [CH.D!, 8, 6]] as const;
  for (const [t, d, n] of tune('A4:.75 D5:.25 F#5:1 G5:.75 A5:.25 B5:1 Bb5:1 F5:1 G5:1 C5:.5 E5:.5 D5:.5 F#5:.5 A5:5')) { syn(br, t, d * 0.95, n - 12, 1, BRASS); syn(br, t, d * 0.95, n, 0.6, { ...BRASS, cut: 1100 }); syn(st, t, d, n + 12, 0.7, { ...STR, a: 0.05 }); }
  for (const [c, t, d] of C) { for (const n of c.pad) { syn(st, t, d, n, 0.8, STR); choir(ch, t, d, n + 12, 0.6, 'a', 0.1, 1.2); } for (const n of [c.root, c.root + 12]) syn(br, t, d * 0.95, n, 0.7, BRASS); taiko(dr, t, 1, 70, 4); crash(fx, t, t === 8 ? 1 : 0.5, 3.4); } for (let i = 0; i < 8; i++) taiko(dr, 7 + i / 8, 0.35 + i * 0.08, 84, 2); drop(dr, 8, 0.9, 3); return s;
}
/** Defeat: the same melody falls and does not resolve. */
export function lose(): Song {
  reseed(97); const s = new Song(66, 2, 4.4, 0.35, 3.5), { br, ch, dr, st, fx } = ending(s);
  for (const [t, d, n] of tune('F5:1.5 E5:.5 D5:1.5 C5:.5 Bb4:2 A4:2')) { syn(st, t, d, n, 0.9, { ...STR, a: 0.15 }); syn(st, t, d, n - 12, 0.8, { ...STR, a: 0.15 }); piano(st, t, n - 12, 0.6, 5); }
  for (const [c, t, d] of [[CH.Dm!, 0, 2], [CH.Gm!, 2, 2], [CH.Eb!, 4, 2], [CH.Dm5!, 6, 2]] as const) { for (const n of c.pad) choir(ch, t, d, n, 0.5, t === 6 ? 'u' : 'o', 0.25, 1.6); for (const n of [c.root - 12, c.root]) syn(br, t, d * 0.95, n, 0.75, { ...BRASS, cut: 330 }); } taiko(dr, 0, 1, 56, 4); taiko(dr, 4, 0.6, 56); taiko(dr, 6, 0.8, 50, 4); drop(dr, 0, 1, 3.5); crash(fx, 0, 0.6, 4); return s;
}

/** File name, song, stem, loudness in LUFS. */
export const TRACKS: { id: string; song: () => Song; stem: string; lufs: number; soft?: number; once?: boolean }[] = [
  { id: 'menu', song: menu, stem: 'calm', lufs: -18, soft: 1.5 },
  ...([['moon', moon], ['ice', ice], ['lava', lava]] as const).flatMap(([id, song]) => [{ id: `${id}-calm`, song, stem: 'calm', lufs: -20, soft: 2.5 }, { id: `${id}-fight`, song, stem: 'fight', lufs: -16.5 }]),
  { id: 'boss', song: boss, stem: 'full', lufs: -14.5 }, { id: 'win', song: win, stem: 'hit', lufs: -15, once: true }, { id: 'lose', song: lose, stem: 'hit', lufs: -16, soft: 3, once: true },
];
