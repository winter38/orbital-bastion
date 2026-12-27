/** Renders the score to MP3: `npm run music` for everything, `npm run music -- moon` for names that contain "moon". Each stem has its own worker thread. */
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Mp3Encoder } from '@breezystack/lamejs';
import { BANDS, Buf, SR, correlation, lufs, spectrum } from './dsp.ts';
import { master } from './kit.ts';
import { PAD } from './pad.ts';
import { TRACKS } from './songs.ts';

/** Seconds repeated after the end, for the same reason as PAD. */
const POST = 0.25, KBPS = 160, OUT = 'src/audio/music', WAV = process.env.WAV;

function mp3(b: Buf, once: boolean): Uint8Array {
  const pre = once ? 0 : Math.round(PAD * SR), post = once ? 0 : Math.round(POST * SR), n = pre + b.n + post, enc = new Mp3Encoder(2, SR, KBPS), parts: Uint8Array[] = [];
  const pick = (x: Float32Array): Int16Array => { const o = new Int16Array(n); for (let i = 0; i < n; i++) o[i] = Math.round(Math.max(-1, Math.min(1, x[(i - pre + b.n) % b.n]!)) * 32767); return o; }, l = pick(b.l), r = pick(b.r);
  for (let i = 0; i < n; i += 1152) parts.push(new Uint8Array(enc.encodeBuffer(l.subarray(i, i + 1152), r.subarray(i, i + 1152)))); parts.push(new Uint8Array(enc.flush())); return Buffer.concat(parts);
}
function wav(b: Buf): Buffer { const o = Buffer.alloc(44 + b.n * 4); o.write('RIFF', 0); o.writeUInt32LE(36 + b.n * 4, 4); o.write('WAVEfmt ', 8); o.writeUInt32LE(16, 16); o.writeUInt16LE(1, 20); o.writeUInt16LE(2, 22); o.writeUInt32LE(SR, 24); o.writeUInt32LE(SR * 4, 28); o.writeUInt16LE(4, 32); o.writeUInt16LE(16, 34); o.write('data', 36); o.writeUInt32LE(b.n * 4, 40); for (let i = 0; i < b.n; i++) { o.writeInt16LE(Math.round(b.l[i]! * 32767), 44 + i * 4); o.writeInt16LE(Math.round(b.r[i]! * 32767), 46 + i * 4); } return o; }

if (isMainThread) {
  const want = process.argv.slice(2), list = TRACKS.filter((t) => !want.length || want.some((w) => t.id.includes(w))).map((t) => t.id); mkdirSync(OUT, { recursive: true }); const t0 = performance.now();
  console.log(`${'track'.padEnd(12)}  sec   LUFS  peak  corr  seam  ${BANDS.map(([a]) => String(a).padStart(6)).join('')}   KB`); let bad = 0; const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(queue.length, Math.max(1, availableParallelism() - 4)) }, async () => { for (let id = queue.shift(); id; id = queue.shift()) await new Promise<void>((ok) => { const w = new Worker(new URL(import.meta.url), { workerData: id }); w.on('message', (m: string) => console.log(m)); w.on('error', (e) => { bad++; console.error(id, e); ok(); }); w.on('exit', () => ok()); }); }));
  console.log(`${list.length} tracks in ${((performance.now() - t0) / 1000).toFixed(0)} s`); process.exitCode = bad ? 1 : 0;
} else {
  const t = TRACKS.find((x) => x.id === workerData)!, b = master(t.song().mix(t.stem), t.lufs, t.soft);
  if (t.once) for (let i = 0; i < SR; i++) { const k = i / SR; b.l[b.n - 1 - i]! *= k; b.r[b.n - 1 - i]! *= k; }
  const file = mp3(b, !!t.once); writeFileSync(`${OUT}/${t.id}.mp3`, file); if (WAV) { mkdirSync(WAV, { recursive: true }); writeFileSync(`${WAV}/${t.id}.wav`, wav(b)); }
  // the jump across the loop point next to the usual jump between two samples
  let step = 0; for (let i = 1; i < b.n; i += 7) step += Math.abs(b.l[i]! - b.l[i - 1]!); const seam = Math.abs(b.l[0]! - b.l[b.n - 1]!) / (step / (b.n / 7));
  parentPort!.postMessage(`${t.id.padEnd(12)} ${(b.n / SR).toFixed(1).padStart(5)} ${lufs(b).toFixed(1).padStart(6)} ${(20 * Math.log10(b.peak())).toFixed(1).padStart(5)} ${correlation(b).toFixed(2).padStart(5)} ${seam.toFixed(1).padStart(5)}  ${spectrum(b).map((x) => x.toFixed(1).padStart(6)).join('')} ${String(Math.round(file.length / 1024)).padStart(5)}`);
}
