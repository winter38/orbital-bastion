import type * as THREE from 'three';
import { Kit, S, glow } from './kit.ts';

/** Swarm machines: a body, and legs or wings that repeat around it. They face +z. */
export interface Limb { at: [number, number, number]; yaw: number; phase: number; side: number }
export interface EnemyModel {
  body: THREE.BufferGeometry; limb: THREE.BufferGeometry | null; limbs: Limb[]; limbKind: 'leg' | 'wing' | 'rotor';
  spin: { geo: THREE.BufferGeometry; at: [number, number, number]; speed: number; tilt?: number } | null;
  /** Steps per cell walked, so feet match the ground. */
  stride: number; bob: number; height: number; eye: number; segment?: THREE.BufferGeometry;
}
const PI = Math.PI;
const RED = 0xff2a1c;
const make = (f: (k: Kit) => void): THREE.BufferGeometry => { const k = new Kit(); f(k); return k.build(); };

/** Bent leg: out and up to the knee, then down to a spike. Hip at the origin, points along +x. */
const leg = (out: number, up: number, hip: number, w: number, tip = 0): THREE.BufferGeometry => make((k) => {
  const seg = (x0: number, y0: number, x1: number, y1: number, a: number, b: number, s: typeof S.hull): void => {
    const L = Math.hypot(x1 - x0, y1 - y0);
    k.box(a, L, a * 0.8, s, { at: [(x0 + x1) / 2, (y0 + y1) / 2, 0], rot: [0, 0, -Math.atan2(x1 - x0, y1 - y0)], top: [b / a, b / a], ch: a * 0.18 });
  };
  seg(0, 0, out * 0.5, up, w, w * 0.85, S.hull2);
  seg(out * 0.5, up, out, -hip, w * 0.95, w * 0.3, S.hull);
  k.ball(w * 0.62, S.bone, { at: [out * 0.5, up, 0], seg: 6 });
  if (tip) k.box(w * 0.3, 0.05, w * 0.9, glow(RED, 2), { at: [out * 0.72, up * 0.35, 0], ch: 0.004 });
});
const legs = (n: number, w: number, y: number, z0: number, z1: number, splay = 0.5): Limb[] => {
  const out: Limb[] = [];
  for (let i = 0; i < n; i++) for (const side of [1, -1]) {
    const t = n === 1 ? 0.5 : i / (n - 1);
    // Tripod gait: neighbours step in turn.
    out.push({ at: [side * w, y, z0 + (z1 - z0) * t], yaw: (side > 0 ? 0 : PI) + side * (t - 0.5) * splay * 2, phase: ((i + (side > 0 ? 0 : 1)) % 2) * PI, side });
  }
  return out;
};

const MAKERS: Record<string, () => EnemyModel> = {
  scarab: () => ({
    body: make((k) => {
      k.box(0.3, 0.14, 0.4, S.hull, { at: [0, 0.2, 0], top: [0.7, 0.75], ch: 0.04 });
      k.mirror((s) => k.box(0.15, 0.09, 0.34, S.hull2, { at: [s * 0.075, 0.29, -0.03], rot: [0.05, 0, -s * 0.3], top: [0.7, 0.8], ch: 0.03 }));
      k.box(0.2, 0.09, 0.14, S.hull2, { at: [0, 0.2, 0.23], top: [0.7, 0.6], ch: 0.02 });
      k.box(0.15, 0.025, 0.02, glow(RED, 6), { at: [0, 0.215, 0.298], ch: 0.005 });
      k.mirror((s) => k.box(0.03, 0.03, 0.14, S.bone, { at: [s * 0.07, 0.15, 0.32], rot: [0.2, -s * 0.35, 0], top: [0.5, 1], ch: 0.008 }));
      k.box(0.03, 0.012, 0.2, glow(RED, 3), { at: [0, 0.345, -0.03], ch: 0.004 });
    }),
    limb: leg(0.22, 0.1, 0.18, 0.05), limbs: legs(3, 0.13, 0.18, -0.15, 0.15), limbKind: 'leg', spin: null, stride: 2.2, bob: 0.015, height: 0.45, eye: 0.21,
  }),
  mite: () => ({
    body: make((k) => {
      k.box(0.13, 0.08, 0.24, S.hull2, { at: [0, 0.12, 0], top: [0.5, 0.7], ch: 0.02 });
      k.box(0.07, 0.03, 0.03, glow(0xff7a1c, 6), { at: [0, 0.12, 0.12], ch: 0.006 });
      k.box(0.04, 0.05, 0.12, S.bone, { at: [0, 0.17, -0.09], rot: [0.7, 0, 0], top: [0.3, 0.3], ch: 0.008 });
    }),
    limb: leg(0.13, 0.05, 0.11, 0.028), limbs: legs(2, 0.05, 0.11, -0.07, 0.07), limbKind: 'leg', spin: null, stride: 3.6, bob: 0.02, height: 0.28, eye: 0.12,
  }),
  hound: () => ({
    body: make((k) => {
      k.box(0.17, 0.15, 0.5, S.hull, { at: [0, 0.31, -0.02], top: [0.6, 0.85], ch: 0.035 });
      k.box(0.13, 0.12, 0.22, S.hull2, { at: [0, 0.35, 0.31], rot: [0.15, 0, 0], top: [0.6, 0.6], ch: 0.025 });
      k.mirror((s) => { k.box(0.02, 0.03, 0.09, glow(RED, 6), { at: [s * 0.055, 0.365, 0.37], rot: [0, s * 0.2, 0], ch: 0.004 }); k.box(0.07, 0.15, 0.14, S.hull2, { at: [s * 0.1, 0.33, 0.14], top: [0.6, 0.7], ch: 0.02 }); k.box(0.07, 0.14, 0.13, S.hull2, { at: [s * 0.1, 0.32, -0.2], top: [0.6, 0.7], ch: 0.02 }); });
      for (let i = 0; i < 4; i++) k.box(0.025, 0.12 - i * 0.015, 0.05, S.bone, { at: [0, 0.42, 0.1 - i * 0.1], rot: [-0.6, 0, 0], top: [0.4, 0.3], ch: 0.006 });
      k.mirror((s) => k.tube(0.025, 0.035, 0.08, 8, glow(0xff6a1c, 3), { at: [s * 0.045, 0.31, -0.33] }));
    }),
    limb: leg(0.12, 0.05, 0.29, 0.045), limbs: legs(2, 0.09, 0.29, -0.19, 0.17, 0.25), limbKind: 'leg', spin: null, stride: 1.7, bob: 0.04, height: 0.55, eye: 0.36,
  }),
  shell: () => ({
    body: make((k) => {
      k.box(0.5, 0.2, 0.6, S.hull, { at: [0, 0.27, 0], ch: 0.05 });
      for (let i = 0; i < 4; i++) k.box(0.56 - Math.abs(i - 1.3) * 0.06, 0.13, 0.2, i % 2 ? S.hull2 : S.bone, { at: [0, 0.41 - Math.abs(i - 1.4) * 0.025, 0.24 - i * 0.165], rot: [0.26, 0, 0], top: [0.72, 0.8], ch: 0.035 });
      k.box(0.3, 0.15, 0.12, S.hull2, { at: [0, 0.27, 0.34], top: [0.8, 0.6], ch: 0.03 });
      k.mirror((s) => k.box(0.06, 0.03, 0.02, glow(RED, 6), { at: [s * 0.08, 0.28, 0.4], ch: 0.005 }));
      k.mirror((s) => k.box(0.06, 0.13, 0.5, S.hull2, { at: [s * 0.27, 0.27, 0], ch: 0.02 }));
    }),
    limb: leg(0.24, 0.07, 0.24, 0.1), limbs: legs(3, 0.22, 0.24, -0.22, 0.22), limbKind: 'leg', spin: null, stride: 1.6, bob: 0.012, height: 0.65, eye: 0.28,
  }),
  wasp: () => ({
    body: make((k) => {
      k.box(0.14, 0.12, 0.3, S.hull, { top: [0.6, 0.8], ch: 0.03 });
      k.box(0.11, 0.1, 0.12, S.hull2, { at: [0, 0, 0.2], top: [0.7, 0.6], ch: 0.025 });
      k.mirror((s) => k.ball(0.032, glow(RED, 6), { at: [s * 0.04, 0.02, 0.255], seg: 6 }));
      for (let i = 0; i < 3; i++) k.box(0.11 - i * 0.025, 0.09 - i * 0.02, 0.09, i % 2 ? S.hull : S.hull2, { at: [0, -0.02 - i * 0.03, -0.18 - i * 0.075], rot: [-0.3, 0, 0], ch: 0.02 });
      k.tube(0.02, 0.003, 0.12, 6, glow(0xff7a1c, 4), { at: [0, -0.1, -0.38], rot: [0.4, PI, 0] });
      k.mirror((s) => k.box(0.12, 0.03, 0.06, S.bone, { at: [s * 0.1, 0.03, 0.02], ch: 0.01 }));
    }),
    limb: make((k) => { k.box(0.32, 0.008, 0.1, { c: 0x8a4a38, r: 0.35, m: 0.2, e: 0.12 }, { at: [0.18, 0, 0], ch: 0.003 }); k.box(0.34, 0.014, 0.016, S.bone, { at: [0.18, 0, 0.05], ch: 0.004 }); }),
    limbs: [1, -1].flatMap((side) => [0.06, -0.05].map((z, i) => ({ at: [side * 0.12, 0.05, z] as [number, number, number], yaw: (side > 0 ? 0 : PI) + side * (i ? 0.35 : -0.2), phase: i * 1.4, side }))),
    limbKind: 'wing', spin: null, stride: 1, bob: 0.06, height: 0.35, eye: 0.02,
  }),
  mender: () => ({
    body: make((k) => {
      k.box(0.3, 0.16, 0.36, S.hull, { at: [0, 0.24, 0], top: [0.8, 0.8], ch: 0.035 });
      k.cyl(0.11, 0.09, 0.1, 10, S.hull2, { at: [0, 0.31, -0.02] });
      k.box(0.16, 0.03, 0.02, glow(0x4dff9a, 2.8), { at: [0, 0.25, 0.185], ch: 0.005 });
      k.mirror((s) => k.cyl(0.05, 0.05, 0.18, 8, glow(0x4dff9a, 1.0), { at: [s * 0.13, 0.28, -0.12], ch: 0.02 }));
      k.box(0.03, 0.2, 0.03, S.bone, { at: [0, 0.5, -0.02] });
    }),
    limb: leg(0.2, 0.09, 0.22, 0.045), limbs: legs(2, 0.14, 0.22, -0.13, 0.13, 0.7), limbKind: 'leg',
    spin: { geo: make((k) => { k.torus(0.15, 0.014, 20, glow(0x4dff9a, 2.2)); k.ring(3, () => k.box(0.02, 0.02, 0.14, S.bone, { at: [0, 0, 0.07] })); }), at: [0, 0.6, -0.02], speed: 3 }, stride: 2.2, bob: 0.015, height: 0.7, eye: 0.25,
  }),
  bulwark: () => ({
    body: make((k) => {
      k.box(0.38, 0.2, 0.42, S.hull, { at: [0, 0.27, 0], top: [0.8, 0.8], ch: 0.045 });
      k.mirror((s) => { k.box(0.07, 0.36, 0.3, S.bone, { at: [s * 0.24, 0.36, 0], rot: [0, 0, -s * 0.15], top: [0.6, 0.6], ch: 0.02 }); k.box(0.012, 0.22, 0.03, glow(0x59b8ff, 2.2), { at: [s * 0.285, 0.36, 0], rot: [0, 0, -s * 0.15], ch: 0.004 }); });
      k.lathe([[0.04, 0.36], [0.13, 0.42], [0.16, 0.5], [0.13, 0.5], [0, 0.42]], 14, S.hull2);
      k.ball(0.075, glow(0x59b8ff, 2.5), { at: [0, 0.52, 0], seg: 10 });
      k.box(0.14, 0.03, 0.02, glow(0x59b8ff, 2.8), { at: [0, 0.27, 0.215], ch: 0.005 });
    }),
    limb: leg(0.22, 0.07, 0.24, 0.07), limbs: legs(2, 0.18, 0.24, -0.15, 0.15, 0.7), limbKind: 'leg', spin: null, stride: 1.9, bob: 0.012, height: 0.72, eye: 0.27,
  }),
  jammer: () => ({
    body: make((k) => {
      k.box(0.26, 0.18, 0.32, S.hull, { at: [0, 0.32, 0], top: [0.7, 0.7], ch: 0.04 });
      k.cyl(0.03, 0.015, 0.36, 8, S.bone, { at: [0, 0.4, -0.04] });
      for (let i = 0; i < 3; i++) k.torus(0.1 - i * 0.022, 0.012, 16, glow(0xffd23c, 2.2), { at: [0, 0.52 + i * 0.07, -0.04] });
      k.box(0.12, 0.03, 0.02, glow(0xffd23c, 2.8), { at: [0, 0.32, 0.165], ch: 0.005 });
    }),
    limb: leg(0.16, 0.12, 0.3, 0.04), limbs: legs(2, 0.1, 0.3, -0.11, 0.11, 0.8), limbKind: 'leg', spin: null, stride: 2, bob: 0.02, height: 0.8, eye: 0.32,
  }),
  brood: () => ({
    body: make((k) => {
      k.box(0.36, 0.2, 0.36, S.hull, { at: [0, 0.32, 0.18], top: [0.7, 0.7], ch: 0.045 });
      k.ball(0.29, S.hull2, { at: [0, 0.38, -0.22], seg: 12, squash: 0.8 });
      for (const [x, y, z, r] of [[0.16, 0.5, -0.16, 0.09], [-0.15, 0.52, -0.25, 0.1], [0.02, 0.58, -0.3, 0.09], [0.2, 0.42, -0.36, 0.08], [-0.2, 0.38, -0.06, 0.075], [-0.12, 0.45, -0.43, 0.08]] as const) k.ball(r, glow(0xff6a2a, 1.0), { at: [x, y, z], seg: 8 });
      k.mirror((s) => { k.box(0.05, 0.03, 0.02, glow(RED, 6), { at: [s * 0.07, 0.35, 0.36], ch: 0.005 }); k.box(0.045, 0.05, 0.2, S.bone, { at: [s * 0.12, 0.25, 0.42], rot: [0.2, -s * 0.4, 0], ch: 0.012 }); });
    }),
    limb: leg(0.3, 0.14, 0.28, 0.075), limbs: legs(3, 0.18, 0.28, -0.12, 0.26, 0.7), limbKind: 'leg', spin: null, stride: 1.4, bob: 0.015, height: 0.8, eye: 0.35,
  }),

  ram: () => ({
    body: make((k) => {
      k.box(0.72, 0.4, 1.0, S.hull, { at: [0, 0.52, -0.05], top: [0.75, 0.8], ch: 0.08 });
      k.box(0.95, 0.55, 0.16, S.bone, { at: [0, 0.44, 0.58], rot: [-0.35, 0, 0], top: [0.75, 0.8], ch: 0.05 });
      for (let i = -2; i <= 2; i++) k.box(0.08, 0.1, 0.3, S.steel, { at: [i * 0.18, 0.28, 0.76], rot: [0.1, 0, 0], top: [0.4, 0.6], ch: 0.02 });
      for (let i = 0; i < 4; i++) k.box(0.62 - i * 0.06, 0.12, 0.2, S.hull2, { at: [0, 0.76 - i * 0.03, 0.26 - i * 0.22], rot: [0.3, 0, 0], ch: 0.03 });
      k.mirror((s) => { k.box(0.14, 0.05, 0.03, glow(RED, 7), { at: [s * 0.16, 0.7, 0.54], ch: 0.01 }); k.tube(0.09, 0.12, 0.2, 12, S.gun, { at: [s * 0.2, 0.56, -0.7] }); k.tube(0.08, 0.08, 0.03, 12, glow(0xff6a1c, 5), { at: [s * 0.2, 0.56, -0.72] }); });
    }),
    limb: leg(0.42, 0.16, 0.46, 0.17, 1), limbs: legs(3, 0.32, 0.46, -0.36, 0.3, 0.5), limbKind: 'leg', spin: null, stride: 0.9, bob: 0.025, height: 1.05, eye: 0.7,
  }),
  colossus: () => ({
    body: make((k) => {
      k.box(0.66, 0.42, 0.7, S.hull, { at: [0, 1.0, 0], top: [0.8, 0.8], ch: 0.08 });
      k.box(0.4, 0.3, 0.36, S.hull2, { at: [0, 1.12, 0.36], top: [0.7, 0.7], ch: 0.06 });
      k.box(0.3, 0.05, 0.03, glow(RED, 8), { at: [0, 1.13, 0.535], ch: 0.01 });
      k.mirror((s) => {
        k.box(0.2, 0.34, 0.5, S.bone, { at: [s * 0.42, 1.1, 0], rot: [0, 0, -s * 0.12], top: [0.6, 0.75], ch: 0.05 });
        k.tube(0.05, 0.05, 0.5, 10, S.gun, { at: [s * 0.42, 0.98, 0.2] }); k.tube(0.03, 0.03, 0.03, 8, glow(RED, 5), { at: [s * 0.42, 0.98, 0.69] });
        k.box(0.06, 0.4, 0.1, S.hull2, { at: [s * 0.2, 1.4, -0.2], rot: [-0.4, 0, s * 0.2], top: [0.4, 0.4], ch: 0.02 });
      });
      k.cyl(0.18, 0.14, 0.16, 10, S.hull2, { at: [0, 1.2, -0.08] });
      k.ball(0.15, glow(RED, 3.5), { at: [0, 1.38, -0.08], seg: 12 });
      k.cyl(0.2, 0.26, 0.16, 10, S.dark, { at: [0, 0.7, 0] });
    }),
    limb: leg(0.62, 0.36, 0.78, 0.17, 1), limbs: legs(2, 0.24, 0.8, -0.2, 0.2, 0.9), limbKind: 'leg',
    spin: { geo: make((k) => { k.torus(0.26, 0.018, 28, glow(RED, 4)); k.ring(4, () => k.box(0.04, 0.05, 0.05, S.bone, { at: [0, 0, 0.26] })); }), at: [0, 1.38, -0.08], speed: 1.6 }, stride: 0.75, bob: 0.03, height: 1.7, eye: 1.12,
  }),
  weaver: () => ({
    body: make((k) => {
      k.box(0.5, 0.44, 0.5, S.hull, { at: [0, 0.4, -0.05], top: [0.75, 0.9], ch: 0.09 });
      k.mirror((s) => { k.box(0.1, 0.26, 0.4, S.bone, { at: [s * 0.27, 0.42, 0], top: [0.7, 0.7], ch: 0.03 }); k.box(0.03, 0.06, 0.12, glow(0xff5a1c, 6), { at: [s * 0.2, 0.55, 0.2], ch: 0.01 }); });
      k.box(0.2, 0.1, 0.4, S.hull2, { at: [0, 0.65, -0.04], top: [0.5, 0.8], ch: 0.03 });
    }),
    segment: make((k) => {
      k.box(0.44, 0.38, 0.36, S.hull2, { at: [0, 0.35, 0], top: [0.75, 0.85], ch: 0.08 });
      k.box(0.48, 0.12, 0.2, S.bone, { at: [0, 0.48, 0.02], top: [0.6, 0.8], ch: 0.04 });
      k.box(0.05, 0.03, 0.18, glow(0xff5a1c, 4), { at: [0, 0.56, 0.02], ch: 0.008 });
      k.mirror((s) => k.box(0.16, 0.05, 0.08, S.hull, { at: [s * 0.21, 0.19, 0], rot: [0, 0, s * 0.5], top: [0.8, 0.8], ch: 0.015 }));
    }),
    limb: leg(0.24, 0.1, 0.24, 0.08), limbs: legs(2, 0.22, 0.26, -0.16, 0.12), limbKind: 'leg',
    spin: { geo: make((k) => { k.group({ rot: [0, 0, 0] }, () => { for (let i = 0; i < 6; i++) k.torus(0.22 - i * 0.036, 0.032, 14, i % 2 ? S.steel : S.gun, { at: [0, i * 0.07, 0], side: 5 }); k.cyl(0.05, 0.005, 0.16, 8, glow(0xff5a1c, 4), { at: [0, 0.36, 0] }); }); }), at: [0, 0.4, 0.2], speed: 9, tilt: PI / 2 }, stride: 1.6, bob: 0.02, height: 0.95, eye: 0.55,
  }),
  carrier: () => ({
    body: make((k) => {
      k.box(0.6, 0.26, 1.3, S.hull, { at: [0, 0.1, 0], top: [0.6, 0.85], ch: 0.08 });
      k.box(0.3, 0.2, 0.4, S.hull2, { at: [0, 0.3, -0.3], top: [0.6, 0.6], ch: 0.05 });
      k.box(0.18, 0.04, 0.03, glow(RED, 7), { at: [0, 0.33, -0.12], rot: [-0.4, 0, 0], ch: 0.01 });
      k.mirror((s) => {
        k.box(0.7, 0.1, 0.62, S.hull2, { at: [s * 0.55, 0.08, -0.12], rot: [0, s * 0.35, s * 0.1], ch: 0.035 });
        k.box(0.3, 0.05, 0.3, S.bone, { at: [s * 0.62, 0.15, -0.14], rot: [0, s * 0.35, s * 0.1], ch: 0.02 });
        for (let i = 0; i < 3; i++) k.box(0.13, 0.05, 0.1, glow(0xff6a1c, 2.4), { at: [s * (0.42 + i * 0.17), 0.0, 0.16 - i * 0.06], rot: [0, s * 0.35, s * 0.1], ch: 0.01 });
      });
      k.box(0.3, 0.12, 0.3, S.bone, { at: [0, 0.06, 0.72], top: [0.4, 0.5], ch: 0.04 });
    }),
    limb: make((k) => { k.torus(0.2, 0.035, 18, S.gun, { side: 6 }); k.cyl(0.17, 0.17, 0.01, 16, glow(0xff5a1c, 1.6)); for (let i = 0; i < 3; i++) k.box(0.34, 0.014, 0.05, S.bone, { rot: [0.3, (i / 3) * PI, 0], ch: 0.004 }); }),
    limbs: [[0.9, 0.25], [-0.9, 0.25], [0.78, -0.48], [-0.78, -0.48]].map(([x, z], i) => ({ at: [x!, 0.05, z!], yaw: 0, phase: i, side: Math.sign(x!) })), limbKind: 'rotor', spin: null, stride: 1, bob: 0.07, height: 0.8, eye: 0.33,
  }),
};
const cache = new Map<string, EnemyModel>();
export function enemyModel(kind: string): EnemyModel {
  let m = cache.get(kind);
  if (!m) cache.set(kind, (m = MAKERS[kind]!()));
  return m;
}
