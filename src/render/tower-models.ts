import type * as THREE from 'three';
import { Kit, S, glow, type Surf } from './kit.ts';
import { TOWERS } from '../sim/content/towers.ts';

/**
 * A tower is a chain of parts: base (still) > yaw (turns) > pitch (tilts, recoils) > spin (own axis).
 * `free` spins around the vertical axis on its own. Every tower faces +z and fits one cell.
 */
export type PartKind = 'base' | 'yaw' | 'pitch' | 'spin' | 'free';
export interface Part { kind: PartKind; geo: THREE.BufferGeometry; pivot: [number, number, number] }
export interface TowerModel { parts: Part[]; muzzles: [number, number, number][]; pitch0: number; recoil: number; top: number }

const PI = Math.PI;

/** Shared footing: a heavy octagon with clamps, a light strip and extra plating on higher levels. */
function footing(k: Kit, tier: number, accent: number, h = 0.2): void {
  const g = glow(accent, 2.2);
  k.cyl(0.46, 0.43, 0.09, 8, S.dark, { rot: [0, PI / 8, 0], flat: true });
  k.cyl(0.4, 0.33, h, 8, S.plate, { at: [0, 0.07, 0], rot: [0, PI / 8, 0], flat: true, ch: 0.03 });
  k.ring(4, () => {
    k.box(0.17, 0.11, 0.2, S.armor, { at: [0, 0.07, 0.4], top: [0.8, 0.7], ch: 0.02 });
    k.cyl(0.026, 0.026, 0.03, 6, S.steel, { at: [0.045, 0.115, 0.43] });
    k.cyl(0.026, 0.026, 0.03, 6, S.steel, { at: [-0.045, 0.115, 0.43] });
  });
  k.ring(4, () => k.box(0.13, 0.022, 0.03, g, { at: [0, 0.155, 0.362], ch: 0.005 }), PI / 4);
  if (tier >= 1) k.ring(4, () => k.box(0.2, 0.17, 0.05, S.armor, { at: [0, 0.18, 0.375], rot: [-0.32, 0, 0], ch: 0.018 }), PI / 4);
  if (tier >= 2) k.ring(4, () => { k.box(0.06, 0.22, 0.08, S.hazard, { at: [0, 0.2, 0.37], rot: [-0.3, 0, 0], ch: 0.015 }); });
  if (tier >= 3) k.torus(0.41, 0.018, 24, g, { at: [0, 0.1, 0] });
}
const turntable = (k: Kit, r = 0.27): void => { k.cyl(r, r * 0.94, 0.07, 16, S.gun, {}); k.torus(r * 0.98, 0.014, 20, S.steel, { at: [0, 0.035, 0] }); };

type Maker = (tier: number, c: number) => Omit<TowerModel, 'top'>;
const make = (f: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(); f(k); return k.build(); };

const MAKERS: Record<string, Maker> = {
  gun(tier, c) {
    const barrels = [3, 4, 6, 6][tier]!, len = [0.42, 0.5, 0.56, 0.68][tier]!, R = [0.05, 0.06, 0.075, 0.09][tier]!;
    return {
      pitch0: 0, recoil: 0.05, muzzles: [[0, 0, 0.2 + len]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => footing(k, tier, c)) },
        { kind: 'yaw', pivot: [0, 0.27, 0], geo: make((k) => {
          turntable(k);
          k.mirror((s) => {
            k.box(0.09, 0.36, 0.34, S.armor, { at: [s * 0.2, 0.23, -0.02], top: [0.85, 0.62], ch: 0.025 });
            k.box(0.02, 0.16, 0.2, S.dark, { at: [s * 0.25, 0.22, -0.02] });
            k.box(0.012, 0.03, 0.14, glow(c, 2.5), { at: [s * 0.262, 0.27, -0.02], ch: 0.004 });
          });
          k.box(0.3, 0.16, 0.16, S.plate, { at: [0, 0.14, -0.2], top: [0.8, 0.6], ch: 0.03 });
          if (tier >= 1) k.mirror((s) => k.cyl(0.1, 0.1, 0.12, 14, S.gun, { at: [s * 0.25, 0.3, -0.18], rot: [0, 0, s * PI / 2], ch: 0.02 }));
          if (tier >= 3) k.mirror((s) => k.box(0.05, 0.3, 0.05, S.hazard, { at: [s * 0.25, 0.46, -0.14], rot: [-0.3, 0, 0] }));
        }) },
        { kind: 'pitch', pivot: [0, 0.3, 0.02], geo: make((k) => {
          k.box(0.28, 0.2, 0.36, S.dark, { at: [0, 0, 0], top: [0.8, 0.85], ch: 0.03 });
          k.box(0.2, 0.05, 0.26, S.armor, { at: [0, 0.12, -0.01], top: [0.7, 0.8], ch: 0.02 });
          k.tube(0.1, 0.085, 0.1, 14, S.gun, { at: [0, 0, 0.17] });
          k.box(0.05, 0.05, 0.12, S.black, { at: [0.08, 0.14, 0.08] });
          k.ball(0.022, glow(0xff5a3c, 5), { at: [0.08, 0.14, 0.145], seg: 6 });
        }) },
        { kind: 'spin', pivot: [0, 0, 0.24], geo: make((k) => {
          for (let i = 0; i < barrels; i++) { const a = (i / barrels) * PI * 2; k.tube(0.021, 0.019, len, 8, S.steel, { at: [Math.cos(a) * R, Math.sin(a) * R, 0] }); }
          k.tube(R + 0.026, R + 0.026, 0.035, 14, S.gun, { at: [0, 0, len * 0.42] });
          k.tube(R + 0.03, R + 0.024, 0.05, 14, S.dark, { at: [0, 0, len * 0.86] });
          k.tube(0.02, 0.02, len * 0.8, 6, S.dark);
        }) },
      ],
    };
  },

  mortar(tier, c) {
    const tubes = [1, 1, 2, 3][tier]!, r = [0.12, 0.14, 0.11, 0.105][tier]!, len = [0.5, 0.58, 0.62, 0.68][tier]!;
    const xs = tubes === 1 ? [0] : tubes === 2 ? [-0.125, 0.125] : [-0.21, 0, 0.21];
    return {
      pitch0: -1.02, recoil: 0.16, muzzles: xs.map((x) => [x, 0, len]),
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => footing(k, tier, c, 0.16)) },
        { kind: 'yaw', pivot: [0, 0.22, 0], geo: make((k) => {
          turntable(k, 0.33);
          const w = tubes === 3 ? 0.38 : tubes === 2 ? 0.3 : 0.2;
          k.mirror((s) => {
            k.box(0.08, 0.34, 0.3, S.armor, { at: [s * w, 0.2, -0.05], top: [0.9, 0.45], lean: [0, -0.03], ch: 0.025 });
            k.cyl(0.06, 0.06, 0.04, 12, S.steel, { at: [s * (w + 0.03), 0.28, -0.08], rot: [0, 0, -s * PI / 2] });
            k.tube(0.022, 0.022, 0.26, 8, S.steel, { at: [s * (w - 0.03), 0.08, 0.18], rot: [-1.9, 0, 0] });
          });
          k.box(w * 1.7, 0.08, 0.14, S.hazard, { at: [0, 0.1, -0.24], ch: 0.02 });
          if (tier >= 2) for (let i = 0; i < 4; i++) k.group({ at: [-0.15 + i * 0.1, 0.17, -0.27] }, () => { k.cyl(0.035, 0.035, 0.09, 8, S.brass); k.cyl(0.034, 0.005, 0.06, 8, S.dark, { at: [0, 0.09, 0] }); });
        }) },
        { kind: 'pitch', pivot: [0, 0.28, -0.08], geo: make((k) => {
          for (const x of xs) k.group({ at: [x, 0, 0], rot: [PI / 2, 0, 0] }, () => {
            k.lathe([[0, -0.14], [r * 0.7, -0.14], [r * 1.1, -0.06], [r * 1.1, 0.06], [r, 0.09], [r * 0.92, len - 0.12], [r * 1.18, len - 0.1], [r * 1.18, len], [r * 0.78, len], [r * 0.72, len - 0.2], [0, len - 0.2]], 16, S.gun);
            k.torus(r * 1.05, 0.02, 16, S.armor, { at: [0, len * 0.38, 0] });
            k.torus(r * 1.02, 0.014, 16, glow(c, 2.4), { at: [0, len * 0.55, 0] });
          });
        }) },
      ],
    };
  },

  cryo(tier, c) {
    const n = [3, 4, 5, 6][tier]!, H = [0.62, 0.7, 0.78, 0.9][tier]!;
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, H, 0]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => {
          footing(k, tier, c);
          k.lathe([[0.2, 0.25], [0.2, 0.32], [0.13, 0.38], [0.1, H - 0.1], [0.15, H - 0.06], [0.15, H - 0.02], [0, H - 0.02]], 14, S.white);
          k.torus(0.13, 0.022, 16, S.steel, { at: [0, 0.44, 0] });
          k.ring(n, () => {
            k.cyl(0.075, 0.075, 0.26, 12, S.white, { at: [0, 0.24, 0.27], ch: 0.035 });
            k.cyl(0.078, 0.078, 0.03, 12, glow(c, 2), { at: [0, 0.35, 0.27] });
            k.tube(0.016, 0.016, 0.2, 6, S.steel, { at: [0, 0.48, 0.27], rot: [0.5, PI, 0] });
          });
          k.ball([0.12, 0.13, 0.145, 0.17][tier]!, glow(c, 1.5), { at: [0, H + 0.07, 0], seg: 12 });
        }) },
        { kind: 'free', pivot: [0, H + 0.07, 0], geo: make((k) => {
          k.ring(3 + tier, () => {
            k.box(0.05, 0.2 + tier * 0.03, 0.05, S.white, { at: [0, 0, 0.22 + tier * 0.02], top: [0.5, 0.6], rot: [0.35, 0, 0], ch: 0.012 });
            k.box(0.018, 0.13, 0.012, glow(c, 3), { at: [0, 0, 0.25 + tier * 0.02], rot: [0.35, 0, 0], ch: 0.004 });
          });
          k.torus(0.2 + tier * 0.02, 0.016, 24, S.steel, { at: [0, -0.06, 0] });
        }) },
      ],
    };
  },

  tesla(tier, c) {
    const rings = [3, 4, 5, 6][tier]!, H = 0.5 + rings * 0.1;
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, H + 0.12, 0]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => {
          footing(k, tier, c);
          k.cyl(0.09, 0.055, H - 0.2, 10, S.dark, { at: [0, 0.25, 0] });
          for (let i = 0; i < rings; i++) {
            const r = 0.2 - i * 0.018;
            k.torus(r, 0.034, 20, S.brass, { at: [0, 0.35 + i * 0.1, 0], side: 8 });
            k.cyl(r * 0.8, r * 0.8, 0.02, 14, S.black, { at: [0, 0.39 + i * 0.1, 0] });
          }
          k.ring(3, () => {
            k.box(0.07, 0.42 + tier * 0.05, 0.09, S.armor, { at: [0, 0.42, 0.33], top: [0.6, 0.6], lean: [0, -0.05], ch: 0.02 });
            k.cyl(0.025, 0.012, 0.16, 8, S.steel, { at: [0, 0.6 + tier * 0.03, 0.28] });
            k.ball(0.03, glow(c, 4), { at: [0, 0.78 + tier * 0.03, 0.28], seg: 8 });
          }, PI / 6);
          k.ball(0.11 + tier * 0.012, S.steel, { at: [0, H + 0.1, 0], seg: 16 });
          k.torus(0.125 + tier * 0.012, 0.012, 20, glow(c, 4), { at: [0, H + 0.1, 0] });
        }) },
        ...(tier >= 2 ? [{ kind: 'free' as const, pivot: [0, H + 0.1, 0] as [number, number, number], geo: make((k) => {
          k.torus(0.24, 0.014, 28, S.steel, { rot: [0.35, 0, 0] });
          if (tier >= 3) k.torus(0.29, 0.012, 28, glow(c, 3), { rot: [-0.4, 0, 0.3] });
        }) }] : []),
      ],
    };
  },

  flamer(tier, c) {
    const nozzles = tier >= 2 ? 2 : 1, len = 0.36 + tier * 0.05;
    const xs = nozzles === 2 ? [-0.085, 0.085] : [0];
    return {
      pitch0: 0.06, recoil: 0.01, muzzles: xs.map((x) => [x, 0, 0.16 + len]),
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => footing(k, tier, c)) },
        { kind: 'yaw', pivot: [0, 0.27, 0], geo: make((k) => {
          turntable(k);
          k.box(0.34, 0.24, 0.26, S.armor, { at: [0, 0.17, 0.02], top: [0.8, 0.7], ch: 0.035 });
          k.mirror((s) => {
            k.cyl(0.095, 0.095, 0.4 + tier * 0.04, 14, { ...S.hazard, c: 0xb8452a }, { at: [s * 0.12, 0.08, -0.21], ch: 0.05 });
            k.torus(0.097, 0.012, 14, S.steel, { at: [s * 0.12, 0.2, -0.21] });
            k.torus(0.097, 0.012, 14, S.steel, { at: [s * 0.12, 0.36, -0.21] });
            k.tube(0.018, 0.018, 0.24, 6, S.brass, { at: [s * 0.14, 0.38, -0.14] });
          });
          if (tier >= 1) k.mirror((s) => k.box(0.04, 0.22, 0.26, S.plate, { at: [s * 0.22, 0.18, 0.04], rot: [0, 0, s * 0.12], ch: 0.015 }));
        }) },
        { kind: 'pitch', pivot: [0, 0.24, 0.08], geo: make((k) => {
          k.box(0.24, 0.14, 0.2, S.dark, { ch: 0.03 });
          for (const x of xs) k.group({ at: [x, 0, 0.08] }, () => {
            k.tube(0.05, 0.045, len, 12, S.gun);
            for (let i = 0; i < 4; i++) k.tube(0.066, 0.066, 0.022, 12, S.dark, { at: [0, 0, 0.06 + i * len * 0.19] });
            k.group({ at: [0, 0, len], rot: [PI / 2, 0, 0] }, () => k.lathe([[0.05, -0.03], [0.085, 0.07], [0.07, 0.07], [0.03, 0]], 14, S.steel));
            k.ball(0.028, glow(tier === 3 ? 0x5aa8ff : c, 5), { at: [0, -0.07, len], seg: 8 });
          });
        }) },
      ],
    };
  },

  laser(tier, c) {
    const len = 0.5 + tier * 0.07;
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, 0, len + 0.06]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => { footing(k, tier, c, 0.24); k.cyl(0.2, 0.14, 0.16, 12, S.dark, { at: [0, 0.28, 0] }); }) },
        { kind: 'yaw', pivot: [0, 0.4, 0], geo: make((k) => {
          turntable(k, 0.2);
          k.mirror((s) => {
            k.box(0.06, 0.34, 0.16, S.white, { at: [s * 0.18, 0.18, 0], top: [0.8, 0.7], ch: 0.02 });
            k.cyl(0.06, 0.06, 0.03, 12, S.steel, { at: [s * 0.21, 0.29, 0], rot: [0, 0, -s * PI / 2] });
          });
          k.box(0.34, 0.06, 0.2, S.plate, { at: [0, 0.08, 0], ch: 0.02 });
        }) },
        { kind: 'pitch', pivot: [0, 0.29, 0], geo: make((k) => {
          k.box(0.23, 0.2, 0.4, S.white, { at: [0, 0, -0.06], top: [0.65, 0.9], ch: 0.035 });
          for (let i = 0; i < 5 + tier; i++) k.box(0.26, 0.15, 0.014, S.gun, { at: [0, 0.01, -0.22 + i * 0.045], ch: 0.004 });
          k.tube(0.085, 0.065, len * 0.6, 8, S.dark, { at: [0, 0, 0.12] });
          k.ring(1, () => { for (let i = 0; i < 3; i++) { const a = (i / 3) * PI * 2 + PI / 2; k.box(0.022, 0.022, len * 0.8, S.steel, { at: [Math.cos(a) * 0.085, Math.sin(a) * 0.085, 0.12 + len * 0.4] }); } });
          k.tube(0.08, 0.09, 0.05, 16, S.gun, { at: [0, 0, len - 0.02] });
          k.ball(0.062, glow(c, 4.5), { at: [0, 0, len + 0.02], seg: 12, squash: 1 });
          k.mirror((s) => k.box(0.01, 0.03, 0.26, glow(c, 3), { at: [s * 0.112, -0.03, -0.06], ch: 0.003 }));
          if (tier >= 2) k.mirror((s) => k.box(0.05, 0.05, len * 0.6, S.white, { at: [s * 0.12, 0.1, 0.2], ch: 0.015 }));
          if (tier >= 3) k.torus(0.13, 0.014, 20, glow(c, 3), { at: [0, 0, len * 0.72], rot: [PI / 2, 0, 0] });
        }) },
      ],
    };
  },

  rail(tier, c) {
    const len = 0.95 + tier * 0.12;
    return {
      pitch0: 0, recoil: 0.2, muzzles: [[0, 0, len]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => { footing(k, tier, c, 0.24); k.cyl(0.24, 0.17, 0.2, 8, S.plate, { at: [0, 0.27, 0], rot: [0, PI / 8, 0], flat: true }); }) },
        { kind: 'yaw', pivot: [0, 0.46, 0], geo: make((k) => {
          turntable(k, 0.22);
          k.mirror((s) => k.box(0.07, 0.32, 0.26, S.armor, { at: [s * 0.18, 0.17, -0.04], top: [0.8, 0.6], ch: 0.025 }));
          k.box(0.3, 0.2, 0.2, S.dark, { at: [0, 0.14, -0.26], ch: 0.03 });
          k.mirror((s) => k.cyl(0.05, 0.05, 0.16, 10, glow(c, 1.6), { at: [s * 0.08, 0.2, -0.3] }));
        }) },
        { kind: 'pitch', pivot: [0, 0.3, 0], geo: make((k) => {
          k.box(0.24, 0.24, 0.42, S.armor, { at: [0, 0, -0.14], top: [0.75, 0.9], ch: 0.035 });
          k.mirror((s) => {
            k.box(0.045, 0.13, len, S.gun, { at: [s * 0.07, 0, len / 2 + 0.02], ch: 0.014 });
            k.box(0.03, 0.05, len * 0.8, S.armor, { at: [s * 0.105, 0.02, len * 0.42], ch: 0.01 });
          });
          for (let i = 0; i < 5 + tier; i++) {
            const z = 0.14 + (i / (5 + tier)) * (len - 0.2);
            k.box(0.21, 0.17, 0.035, S.dark, { at: [0, 0, z], ch: 0.012 });
            k.box(0.215, 0.02, 0.018, glow(c, 3), { at: [0, 0.06, z + 0.03], ch: 0.004 });
          }
          k.box(0.055, 0.02, len * 0.9, glow(c, 2.6), { at: [0, 0, len * 0.48], ch: 0.004 });
          k.box(0.06, 0.06, 0.2, S.black, { at: [0, 0.17, -0.08], ch: 0.015 });
          k.ball(0.025, glow(0xff5a3c, 5), { at: [0, 0.17, 0.03], seg: 6 });
        }) },
      ],
    };
  },

  hive(tier, c) {
    const bays = tier >= 3 ? 6 : 3 + (tier >= 1 ? 1 : 0), H = 0.62 + tier * 0.06;
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, H + 0.1, 0]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => {
          footing(k, tier, c);
          k.cyl(0.32, 0.27, H - 0.25, 6, S.armor, { at: [0, 0.25, 0], flat: true, ch: 0.04 });
          k.ring(bays, () => {
            k.box(0.2, 0.2, 0.06, S.black, { at: [0, 0.42, 0.285], ch: 0.01 });
            k.box(0.24, 0.03, 0.1, S.plate, { at: [0, 0.55, 0.29], ch: 0.01 });
            k.box(0.2, 0.02, 0.14, S.gun, { at: [0, 0.31, 0.33], ch: 0.006 });
            k.box(0.14, 0.012, 0.02, glow(c, 4), { at: [0, 0.525, 0.32], ch: 0.003 });
          });
          k.cyl(0.36, 0.36, 0.04, 12, S.dark, { at: [0, H, 0] });
          k.torus(0.3, 0.012, 28, glow(c, 3), { at: [0, H + 0.043, 0] });
          k.box(0.28, 0.008, 0.05, S.hazard, { at: [0, H + 0.044, 0], ch: 0.002 });
          k.box(0.05, 0.008, 0.28, S.hazard, { at: [0, H + 0.045, 0], ch: 0.002 });
          k.cyl(0.012, 0.006, 0.36, 6, S.steel, { at: [0.28, H, -0.16] });
          k.ball(0.02, glow(0xff5a3c, 5), { at: [0.28, H + 0.37, -0.16], seg: 6 });
        }) },
      ],
    };
  },

  well(tier, c) {
    const n = 3 + (tier >= 2 ? 1 : 0);
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, 0.78, 0]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => {
          footing(k, tier, c);
          k.cyl(0.18, 0.24, 0.1, 14, S.dark, { at: [0, 0.27, 0] });
          k.torus(0.2, 0.02, 20, glow(c, 3), { at: [0, 0.375, 0] });
          k.ring(n, () => {
            k.box(0.1, 0.4, 0.09, S.armor, { at: [0, 0.4, 0.36], rot: [0.28, 0, 0], ch: 0.025 });
            k.box(0.08, 0.36, 0.08, S.plate, { at: [0, 0.74, 0.37], rot: [-0.35, 0, 0], top: [0.6, 0.6], ch: 0.02 });
            k.box(0.02, 0.3, 0.012, glow(c, 3), { at: [0, 0.72, 0.325], rot: [-0.35, 0, 0], ch: 0.004 });
          });
          k.ball(0.13 + tier * 0.012, { c: 0x050308, r: 0.05, m: 0.9 }, { at: [0, 0.74, 0], seg: 16 });
        }) },
        { kind: 'free', pivot: [0, 0.74, 0], geo: make((k) => {
          k.torus(0.215 + tier * 0.01, 0.014, 32, glow(c, 4), { rot: [0.5, 0, 0] });
          k.torus(0.25 + tier * 0.01, 0.01, 32, S.steel, { rot: [-0.5, 0, 0.4] });
          if (tier >= 2) k.torus(0.18, 0.008, 28, glow(c, 4), { rot: [1.2, 0, 0.2] });
        }) },
      ],
    };
  },

  post(tier, c) {
    const H = 0.72 + tier * 0.08;
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, H, 0]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => {
          footing(k, tier, c);
          k.box(0.52, 0.28, 0.46, S.armor, { at: [0, 0.38, 0], top: [0.78, 0.75], ch: 0.045 });
          k.box(0.36, 0.06, 0.03, glow(c, 3), { at: [0, 0.42, 0.212], rot: [-0.2, 0, 0], ch: 0.008 });
          k.box(0.16, 0.16, 0.05, S.dark, { at: [0.12, 0.34, -0.225], ch: 0.01 });
          k.cyl(0.06, 0.045, H - 0.5, 10, S.gun, { at: [-0.04, 0.5, -0.02] });
          k.cyl(0.012, 0.006, 0.5 + tier * 0.08, 6, S.steel, { at: [0.17, 0.5, -0.12] });
          k.ball(0.02, glow(0xff5a3c, 5), { at: [0.17, 1.01 + tier * 0.08, -0.12], seg: 6 });
          if (tier >= 1) k.mirror((s) => k.box(0.1, 0.14, 0.2, S.dark, { at: [s * 0.28, 0.36, 0], top: [0.7, 0.8], ch: 0.02 }));
          if (tier >= 2) k.box(0.12, 0.2, 0.012, glow(c, 1.8), { at: [-0.2, 0.62, 0.1], rot: [-0.2, 0.4, 0], ch: 0.004 });
        }) },
        { kind: 'free', pivot: [-0.04, H, -0.02], geo: make((k) => {
          k.box(0.05, 0.1, 0.05, S.gun);
          k.group({ at: [0, 0.08, 0.02], rot: [1.15, 0, 0] }, () => {
            const R = 0.2 + tier * 0.03;
            k.lathe([[0, -0.03], [R * 0.5, 0], [R, 0.09], [R, 0.105], [R * 0.5, 0.02], [0, -0.01]], 18, S.white);
            k.cyl(0.01, 0.01, 0.16, 6, S.steel); k.ball(0.025, glow(c, 4), { at: [0, 0.17, 0], seg: 8 });
          });
        }) },
      ],
    };
  },

  drill(tier, c) {
    const H = 0.92 + tier * 0.08;
    return {
      pitch0: 0, recoil: 0, muzzles: [[0, H, 0]],
      parts: [
        { kind: 'base', pivot: [0, 0, 0], geo: make((k) => {
          footing(k, Math.min(tier, 2), c, 0.08);
          k.ring(4, () => {
            k.box(0.05, H, 0.05, S.hazard, { at: [0, H / 2, 0.24], rot: [-0.17, 0, 0], ch: 0.012 });
            k.box(0.3, 0.028, 0.028, S.steel, { at: [0, H * 0.42, 0.235], ch: 0.006 });
          }, PI / 4);
          k.box(0.22, 0.12, 0.22, S.dark, { at: [0, H, 0], ch: 0.03 });
          k.box(0.12, 0.03, 0.12, glow(c, 3), { at: [0, H + 0.07, 0], ch: 0.01 });
          k.cyl(0.11, 0.11, 0.24, 12, S.plate, { at: [0.29, 0.08, -0.22], ch: 0.04 });
          k.cyl(0.112, 0.112, 0.03, 12, glow(c, 2), { at: [0.29, 0.2, -0.22] });
          if (tier >= 1) k.cyl(0.09, 0.09, 0.2, 12, S.plate, { at: [-0.3, 0.08, -0.22], ch: 0.03 });
        }) },
        { kind: 'free', pivot: [0, 0.08, 0], geo: make((k) => {
          k.cyl(0.035, 0.035, H - 0.12, 8, S.steel);
          for (let i = 0; i < 9; i++) k.box(0.26 - i * 0.012, 0.022, 0.08, S.gun, { at: [0, 0.04 + i * 0.05, 0], rot: [0, i * 0.65, 0.12], ch: 0.006 });
        }) },
      ],
    };
  },
};

const cache = new Map<string, TowerModel>();
export function towerModel(type: string, level: number): TowerModel {
  const key = `${type}${level}`;
  let m = cache.get(key);
  if (!m) {
    const t = MAKERS[type]!(level, TOWERS[type]!.color);
    let top = 0;
    for (const p of t.parts) { p.geo.computeBoundingBox(); if (p.kind === 'base' || p.kind === 'free') top = Math.max(top, p.geo.boundingBox!.max.y + (p.kind === 'free' ? p.pivot[1] : 0)); }
    m = { ...t, top: Math.max(top, 0.8) };
    cache.set(key, m);
  }
  return m;
}

export function droneModel(): THREE.BufferGeometry {
  return make((k) => {
    k.box(0.1, 0.05, 0.16, S.armor, { top: [0.6, 0.7], ch: 0.015 });
    k.box(0.05, 0.02, 0.05, glow(0x9dff6a, 5), { at: [0, 0, 0.08], ch: 0.005 });
    k.mirror((s) => { k.box(0.14, 0.012, 0.03, S.gun, { at: [s * 0.1, 0.015, 0], ch: 0.004 }); k.torus(0.055, 0.01, 12, S.dark, { at: [s * 0.17, 0.02, 0] }); k.cyl(0.045, 0.045, 0.004, 10, glow(0x9dff6a, 0.8), { at: [s * 0.17, 0.02, 0] }); });
    k.tube(0.01, 0.01, 0.1, 6, S.steel, { at: [0, -0.03, 0.03] });
  });
}
export type { Surf };
