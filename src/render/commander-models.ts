import type * as THREE from 'three';
import { Kit, S, glow, type Put, type Surf } from './kit.ts';

/** Busts for the portraits. They face +z, about 1.6 units wide. */
const suit: Surf = { c: 0x2f3742, r: 0.75, m: 0.15 }, PI = Math.PI;

/** A smooth turned shape through a few [radius, height] points. */
function shell(k: Kit, pts: [number, number][], s: Surf, p: Put = {}): void {
  const out: [number, number][] = [], at = (i: number): [number, number] => pts[Math.max(0, Math.min(pts.length - 1, i))]!;
  for (let i = 0; i < pts.length - 1; i++) for (let j = 0; j < 6; j++) { const t = j / 6, q = (n: 0 | 1): number => { const [a, b, d, e] = [at(i - 1)[n], at(i)[n], at(i + 1)[n], at(i + 2)[n]]; return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t); }; out.push([Math.max(0, q(0)), q(1)]); }
  k.lathe([...out, pts.at(-1)!], 40, s, p);
}
function chest(k: Kit, plate: Surf, wide: number): void {
  k.box(1.1 * wide, 0.5, 0.56, suit, { at: [0, 0.2, -0.02], top: [0.72, 0.8], ch: 0.1 });
  k.box(0.74 * wide, 0.36, 0.16, plate, { at: [0, 0.2, 0.26], rot: [-0.2, 0, 0], top: [0.86, 0.8], ch: 0.05 });
  k.cyl(0.29, 0.25, 0.16, 18, S.dark, { at: [0, 0.42, 0] }); k.torus(0.28, 0.045, 24, S.gun, { at: [0, 0.5, 0] });
}
const MAKERS: Record<string, (k: Kit) => void> = {
  /** Artillery: a heavy closed helmet, a slit of amber light, shoulder plates like tank armor. */
  gunner(k) {
    const olive: Surf = { c: 0x5c5d3c, r: 0.6, m: 0.25 }, light = glow(0xff8a14, 1.5); chest(k, olive, 1.12);
    k.mirror((s) => {
      k.box(0.46, 0.3, 0.58, olive, { at: [s * 0.55, 0.34, 0], rot: [0, 0, -s * 0.28], top: [0.8, 0.84], ch: 0.07 });
      k.box(0.44, 0.06, 0.6, S.hazard, { at: [s * 0.6, 0.22, 0], rot: [0, 0, -s * 0.28], ch: 0.015 });
      k.cyl(0.15, 0.13, 0.12, 14, S.gun, { at: [s * 0.36, 0.9, 0], rot: [0, 0, -s * PI / 2] }); k.cyl(0.07, 0.06, 0.05, 10, S.hazard, { at: [s * 0.47, 0.9, 0], rot: [0, 0, -s * PI / 2] });
      k.box(0.13, 0.2, 0.2, S.dark, { at: [s * 0.23, 0.68, 0.24], rot: [0, s * 0.5, 0], ch: 0.03 });
    });
    shell(k, [[0.3, 0.52], [0.385, 0.66], [0.4, 0.92], [0.36, 1.12], [0.22, 1.27], [0, 1.32]], olive);
    k.box(0.66, 0.24, 0.3, S.black, { at: [0, 0.89, 0.27], ch: 0.05 }); k.box(0.5, 0.055, 0.03, light, { at: [0, 0.9, 0.425], ch: 0.012 });
    k.box(0.76, 0.12, 0.36, olive, { at: [0, 1.07, 0.27], rot: [0.16, 0, 0], top: [0.86, 0.7], ch: 0.035 }); k.box(0.36, 0.24, 0.2, S.gun, { at: [0, 0.67, 0.34], rot: [0.12, 0, 0], top: [1.12, 1], ch: 0.05 });
    for (const x of [-0.1, 0, 0.1]) k.box(0.045, 0.14, 0.03, S.black, { at: [x, 0.67, 0.445], ch: 0.008 });
    k.box(0.1, 0.12, 0.5, S.hazard, { at: [0, 1.28, -0.02], rot: [0.06, 0, 0], ch: 0.03 }); k.cyl(0.02, 0.012, 0.4, 6, S.steel, { at: [0.38, 0.98, -0.1], rot: [0, 0, -0.1] }); k.ball(0.035, light, { at: [0.42, 1.39, -0.1], seg: 10 });
  },
  /** Engineer: a hard hat with a lamp, two round goggles, a breathing mask and a wrench on the back. */
  engineer(k) {
    const yellow: Surf = { c: 0xc47a12, r: 0.45, m: 0.1 }, lens = glow(0x18c98a, 1), white: Surf = { c: 0x949a9e, r: 0.5, m: 0.15 }, skin: Surf = { c: 0x3a4048, r: 0.8, m: 0.1 }; chest(k, white, 1);
    k.mirror((s) => {
      k.ball(0.24, white, { at: [s * 0.5, 0.31, 0], seg: 24, squash: 0.85 }); k.torus(0.235, 0.03, 28, yellow, { at: [s * 0.5, 0.26, 0] });
      k.box(0.09, 0.44, 0.05, yellow, { at: [s * 0.24, 0.24, 0.35], rot: [-0.2, 0, 0], ch: 0.015 });
      k.tube(0.135, 0.15, 0.13, 20, S.gun, { at: [s * 0.155, 0.89, 0.26], rot: [0, s * 0.16, 0] }); k.tube(0.108, 0.108, 0.02, 20, lens, { at: [s * 0.177, 0.89, 0.385], rot: [0, s * 0.16, 0], ch: 0.006 });
      k.tube(0.085, 0.095, 0.13, 14, white, { at: [s * 0.17, 0.64, 0.24], rot: [0.3, s * 0.65, 0] }); k.box(0.05, 0.36, 0.12, S.dark, { at: [s * 0.345, 0.84, 0.02], ch: 0.02 });
    });
    shell(k, [[0.22, 0.5], [0.29, 0.62], [0.34, 0.82], [0.34, 1.02], [0.2, 1.2], [0, 1.24]], skin); k.box(0.22, 0.2, 0.18, S.dark, { at: [0, 0.65, 0.29], ch: 0.05 });
    k.cyl(0.42, 0.4, 0.05, 32, yellow, { at: [0, 1.0, 0] }); shell(k, [[0.385, 1.04], [0.37, 1.18], [0.28, 1.34], [0.13, 1.41], [0, 1.42]], yellow); k.box(0.56, 0.05, 0.26, yellow, { at: [0, 1.04, 0.38], rot: [0.14, 0, 0], ch: 0.02, top: [0.94, 1] });
    k.box(0.09, 0.06, 0.62, white, { at: [0, 1.4, -0.02], ch: 0.025 }); k.tube(0.1, 0.12, 0.12, 16, S.gun, { at: [0, 1.2, 0.3] }); k.tube(0.09, 0.09, 0.02, 16, glow(0xffe2a0, 1), { at: [0, 1.2, 0.415], ch: 0.005 });
    k.group({ at: [-0.5, 0.62, -0.36], rot: [0, 0, 0.2] }, () => { k.box(0.11, 1.0, 0.07, S.steel, { ch: 0.02 }); k.box(0.3, 0.16, 0.09, S.steel, { at: [0, 0.54, 0], ch: 0.03 }); k.mirror((s) => k.box(0.1, 0.22, 0.09, S.steel, { at: [s * 0.115, 0.68, 0], rot: [0, 0, -s * 0.12], ch: 0.025 })); });
  },
  /** Physicist: a smooth pale helmet that is all visor, and two coils over the shoulders. */
  physicist(k) {
    const pale: Surf = { c: 0x8d97a8, r: 0.3, m: 0.3 }, arc = glow(0x7a3cff, 1.7), glass: Surf = { c: 0x3a1c78, r: 0.1, m: 0.85 }; chest(k, pale, 0.94);
    k.mirror((s) => {
      k.box(0.34, 0.2, 0.44, pale, { at: [s * 0.46, 0.36, 0], rot: [0, 0, -s * 0.3], top: [0.75, 0.8], ch: 0.07 });
      k.group({ at: [s * 0.52, 0.36, -0.14], rot: [-0.1, 0, -s * 0.13] }, () => { k.cyl(0.085, 0.05, 0.62, 12, S.dark); for (let i = 0; i < 4; i++) k.torus(0.125 - i * 0.014, 0.022, 20, i % 2 ? arc : S.brass, { at: [0, 0.12 + i * 0.12, 0] }); k.ball(0.095, arc, { at: [0, 0.7, 0], seg: 16 }); });
      k.cyl(0.13, 0.1, 0.06, 18, S.gun, { at: [s * 0.335, 0.92, -0.02], rot: [0, 0, -s * PI / 2] }); k.torus(0.075, 0.016, 18, arc, { at: [s * 0.392, 0.92, -0.02], rot: [0, 0, PI / 2] });
    });
    k.box(0.72, 0.3, 0.1, pale, { at: [0, 0.6, -0.27], rot: [-0.18, 0, 0], top: [1.14, 1], ch: 0.04 }); k.cyl(0.085, 0.085, 0.03, 18, arc, { at: [0, 0.22, 0.34], rot: [PI / 2 - 0.2, 0, 0] });
    shell(k, [[0.22, 0.5], [0.32, 0.64], [0.37, 0.84], [0.37, 0.98], [0.32, 1.17], [0.19, 1.31], [0, 1.36]], pale);
    k.group({ at: [0, 0.94, 0.13] }, () => { k.ball(0.315, S.gun, { seg: 36, squash: 0.74 }); k.ball(0.3, glass, { at: [0, 0, 0.035], seg: 36, squash: 0.72 }); });
    for (const [y, w] of [[0.99, 0.2], [0.95, 0.13], [0.91, 0.17]] as const) k.box(w, 0.016, 0.02, arc, { at: [-0.02, y, 0.462], ch: 0.005 });
  },
};
export const COMMANDER_PORTRAIT = 'c-';
export function commanderModel(id: string): THREE.BufferGeometry { const k = new Kit(); MAKERS[id]!(k); return k.build(); }
