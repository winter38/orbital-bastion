/** Balance report and spectrograms for the ear-less: `node tools/music/look.ts moon-fight` prints the loudness of every strip, 8 bars at a time, and writes shots/music-<id>.png. */
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { Buf, SR, lufs, spectrum } from './dsp.ts';
import { master } from './kit.ts';
import { TRACKS } from './songs.ts';

const t = TRACKS.find((x) => x.id === process.argv[2])!, s = t.song(), rows: string[] = [], per = s.at(32), parts = Math.max(1, Math.floor(s.n / per));
const mix = s.mix(t.stem, (o, b) => { const cut = (i: number): Buf => { const c = new Buf(Math.min(per, s.n)); c.l.set(b.l.subarray(i * per, i * per + c.n)); c.r.set(b.r.subarray(i * per, i * per + c.n)); return c; }; rows.push(`${o.name.padEnd(5)}${Array.from({ length: parts }, (_, i) => { const v = lufs(cut(i)); return (v < -70 ? '-' : v.toFixed(1)).padStart(7); }).join('')}   ${spectrum(b).map((x) => x.toFixed(0).padStart(4)).join('')}`); });
const total = lufs(mix), out = master(mix, t.lufs, t.soft); console.log(`${t.id}: before mastering ${total.toFixed(1)} LUFS, after ${spectrum(out).map((x) => x.toFixed(0)).join(' ')}\n${rows.join('\n')}`);

const N = 4096, W = 1200, H = 360, px = Buffer.alloc((W * 3 + 1) * H), win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
for (let x = 0; x < W; x++) {
  const at = Math.floor(x / W * out.n), v = new Float64Array(N); for (let i = 0; i < N; i++) v[i] = (out.l[(at + i) % out.n]! + out.r[(at + i) % out.n]!) * 0.5 * win[i]!;
  for (let y = 0; y < H; y++) { const f = 30 * (18000 / 30) ** (1 - y / H), w = 2 * Math.PI * f / SR, c = 2 * Math.cos(w); let a = 0, b = 0; for (let i = 0; i < N; i++) { const z = v[i]! + c * a - b; b = a; a = z; } const p = 10 * Math.log10(a * a + b * b - c * a * b + 1e-9) - 60 + 3 * Math.log2(f / 1000), k = Math.max(0, Math.min(1, (p + 62) / 62)), o = y * (W * 3 + 1) + 1 + x * 3; px[o] = 255 * Math.min(1, k * 1.7) * k; px[o + 1] = 255 * k * k * 0.85; px[o + 2] = 255 * (k < 0.5 ? k * 0.9 : 0.9 - k * 0.7); }
}
const crc = (b: Buffer): number => { let c = -1; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1; } return ~c >>> 0; }, chunk = (n: string, d: Buffer): Buffer => { const b = Buffer.concat([Buffer.from(n), d]), l = Buffer.alloc(4), e = Buffer.alloc(4); l.writeUInt32BE(d.length); e.writeUInt32BE(crc(b)); return Buffer.concat([l, b, e]); }, head = Buffer.alloc(13); head.writeUInt32BE(W); head.writeUInt32BE(H, 4); head[8] = 8; head[9] = 2;
writeFileSync(`shots/music-${t.id}.png`, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]));
