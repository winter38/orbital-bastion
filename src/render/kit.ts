import * as THREE from 'three';

/** Surface of one piece: colour, roughness, metalness and glow. One material draws them all. */
export interface Surf { c: number; r: number; m: number; e?: number }
export const S = {
  armor: { c: 0x8f978c, r: 0.52, m: 0.35 }, plate: { c: 0x6d756f, r: 0.5, m: 0.45 },
  dark: { c: 0x262b33, r: 0.55, m: 0.6 }, black: { c: 0x101318, r: 0.7, m: 0.4 },
  steel: { c: 0xb4bcc4, r: 0.28, m: 0.95 }, gun: { c: 0x4b535d, r: 0.34, m: 0.9 },
  brass: { c: 0xc58f45, r: 0.32, m: 0.95 }, hazard: { c: 0xf2a02c, r: 0.55, m: 0.15 },
  white: { c: 0xd9dfe2, r: 0.5, m: 0.2 }, concrete: { c: 0x767b80, r: 0.9, m: 0.05 },
  hull: { c: 0x2a262f, r: 0.36, m: 0.7 }, hull2: { c: 0x54404a, r: 0.42, m: 0.55 }, bone: { c: 0xa08c80, r: 0.5, m: 0.35 },
} satisfies Record<string, Surf>;
export const glow = (c: number, e = 3): Surf => ({ c, r: 0.4, m: 0, e });

export interface Put { at?: [number, number, number]; rot?: [number, number, number]; s?: number | [number, number, number] }
type V3 = [number, number, number];

const srgb = new THREE.Color();
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), eu = new THREE.Euler();
const vp = new THREE.Vector3(), vs = new THREE.Vector3();

/** Collects chamfered pieces and bakes them into one geometry. */
export class Kit {
  private pos: number[] = []; private nor: number[] = []; private col: number[] = []; private surf: number[] = [];
  private stack: THREE.Matrix4[] = [new THREE.Matrix4()];

  /** Runs `f` with everything inside moved, turned and scaled. */
  group(p: Put, f: () => void): this {
    this.stack.push(this.stack.at(-1)!.clone().multiply(matrix(p)));
    f(); this.stack.pop();
    return this;
  }
  /** Repeats `f` around the vertical axis. */
  ring(n: number, f: (i: number) => void, start = 0): this {
    for (let i = 0; i < n; i++) this.group({ rot: [0, start + (i / n) * Math.PI * 2, 0] }, () => f(i));
    return this;
  }
  mirror(f: (side: 1 | -1) => void): this { f(1); f(-1); return this; }

  private tri(a: V3, b: V3, c: V3, s: Surf, p: THREE.Matrix4, n?: [V3, V3, V3]): void {
    const w = this.stack.at(-1)!;
    m4.multiplyMatrices(w, p);
    srgb.setHex(s.c);
    const A = new THREE.Vector3(...a).applyMatrix4(m4), B = new THREE.Vector3(...b).applyMatrix4(m4), C = new THREE.Vector3(...c).applyMatrix4(m4);
    const flat = new THREE.Vector3().subVectors(B, A).cross(new THREE.Vector3().subVectors(C, A)).normalize();
    const nm = n ? new THREE.Matrix3().getNormalMatrix(m4) : null;
    [A, B, C].forEach((v, i) => {
      this.pos.push(v.x, v.y, v.z);
      const nn = n ? new THREE.Vector3(...n[i]!).applyMatrix3(nm!).normalize() : flat;
      this.nor.push(nn.x, nn.y, nn.z);
      this.col.push(srgb.r, srgb.g, srgb.b);
      this.surf.push(s.r, s.m, s.e ?? 0);
    });
  }
  /** Convex piece from faces given as point loops. Winding is fixed here. */
  private convex(faces: V3[][], s: Surf, p: Put): this {
    const mat = matrix(p);
    const mid = [0, 0, 0]; let n = 0;
    for (const f of faces) for (const v of f) { mid[0]! += v[0]; mid[1]! += v[1]; mid[2]! += v[2]; n++; }
    const c: V3 = [mid[0]! / n, mid[1]! / n, mid[2]! / n];
    for (const f of faces) for (let i = 1; i < f.length - 1; i++) {
      const [a, b, d] = [f[0]!, f[i]!, f[i + 1]!];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-14) continue;
      if (nx * (a[0] - c[0]) + ny * (a[1] - c[1]) + nz * (a[2] - c[2]) >= 0) this.tri(a, b, d, s, mat); else this.tri(a, d, b, s, mat);
    }
    return this;
  }

  /** Box with chamfered edges. `top` scales the upper face, `lean` moves it: [x, z]. Origin at the centre. */
  box(w: number, h: number, d: number, s: Surf, p: Put & { ch?: number; top?: [number, number]; lean?: [number, number] } = {}): this {
    const X = w / 2, Y = h / 2, Z = d / 2;
    const c = Math.min(p.ch ?? 0.025, X * 0.9, Y * 0.9, Z * 0.9);
    const [tx, tz] = p.top ?? [1, 1], [lx, lz] = p.lean ?? [0, 0];
    const fix = (v: V3): V3 => { const t = (v[1] + Y) / h; return [v[0] * (1 + (tx - 1) * t) + lx * t, v[1], v[2] * (1 + (tz - 1) * t) + lz * t]; };
    const x = (a: number, b: number, e: number): V3 => fix([a * X, b * (Y - c), e * (Z - c)]);
    const y = (a: number, b: number, e: number): V3 => fix([a * (X - c), b * Y, e * (Z - c)]);
    const z = (a: number, b: number, e: number): V3 => fix([a * (X - c), b * (Y - c), e * Z]);
    const faces: V3[][] = [];
    for (const k of [1, -1]) {
      faces.push([x(k, 1, 1), x(k, 1, -1), x(k, -1, -1), x(k, -1, 1)], [y(1, k, 1), y(1, k, -1), y(-1, k, -1), y(-1, k, 1)], [z(1, 1, k), z(1, -1, k), z(-1, -1, k), z(-1, 1, k)]);
      for (const j of [1, -1]) {
        faces.push([x(k, j, 1), x(k, j, -1), y(k, j, -1), y(k, j, 1)], [x(k, 1, j), x(k, -1, j), z(k, -1, j), z(k, 1, j)], [y(1, k, j), y(-1, k, j), z(-1, k, j), z(1, k, j)]);
        for (const i of [1, -1]) faces.push([x(k, j, i), y(k, j, i), z(k, j, i)]);
      }
    }
    return this.convex(faces, s, p);
  }

  /** Turned shape: `profile` is a list of [radius, y]. Smooth around, sharp between rings. */
  lathe(profile: [number, number][], seg: number, s: Surf, p: Put & { flat?: boolean } = {}): this {
    const mat = matrix(p);
    for (let i = 0; i < profile.length - 1; i++) {
      const [r0, y0] = profile[i]!, [r1, y1] = profile[i + 1]!;
      const dr = r1 - r0, dy = y1 - y0;
      const L = Math.hypot(dr, dy); if (L < 1e-6) continue;
      for (let k = 0; k < seg; k++) {
        const a0 = ((k - 0.5) / seg) * Math.PI * 2, a1 = ((k + 0.5) / seg) * Math.PI * 2;
        const P = (r: number, y: number, a: number): V3 => [Math.sin(a) * r, y, Math.cos(a) * r];
        const N = (a: number): V3 => { const b = p.flat ? (k / seg) * Math.PI * 2 : a; return [(Math.sin(b) * dy) / L, -dr / L, (Math.cos(b) * dy) / L]; };
        if (r0 > 1e-5) this.tri(P(r0, y0, a0), P(r0, y0, a1), P(r1, y1, a1), s, mat, [N(a0), N(a1), N(a1)]);
        if (r1 > 1e-5) this.tri(P(r0, y0, a0), P(r1, y1, a1), P(r1, y1, a0), s, mat, [N(a0), N(a1), N(a0)]);
      }
    }
    return this;
  }
  /** Closed cylinder or cone with chamfered rims, standing on its base. */
  cyl(r0: number, r1: number, h: number, seg: number, s: Surf, p: Put & { ch?: number; flat?: boolean } = {}): this {
    const c = Math.min(p.ch ?? 0.02, h * 0.45, r0 * 0.9 || 1, r1 * 0.9 || 1);
    return this.lathe([[0, 0], [Math.max(0, r0 - c), 0], [r0, c], [r1, h - c], [Math.max(0, r1 - c), h], [0, h]], seg, s, p);
  }
  /** Cylinder along +z, for barrels. */
  tube(r0: number, r1: number, len: number, seg: number, s: Surf, p: Put & { ch?: number } = {}): this {
    return this.group({ at: p.at, rot: p.rot }, () => this.cyl(r0, r1, len, seg, s, { rot: [Math.PI / 2, 0, 0], ch: p.ch }));
  }
  ball(r: number, s: Surf, p: Put & { seg?: number; squash?: number } = {}): this {
    const n = p.seg ?? 10, half = Math.max(4, Math.round(n * 0.6)), prof: [number, number][] = [];
    for (let i = 0; i <= half; i++) { const a = -Math.PI / 2 + (i / half) * Math.PI; prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r * (p.squash ?? 1)]); }
    return this.lathe(prof, n, s, p);
  }
  torus(R: number, r: number, seg: number, s: Surf, p: Put & { side?: number } = {}): this {
    const n = p.side ?? 6, prof: [number, number][] = [];
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; prof.push([R + Math.cos(a) * r, Math.sin(a) * r]); }
    return this.lathe(prof, seg, s, p);
  }

  build(shade = true): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    if (shade) for (let i = 0; i < this.pos.length / 3; i++) {
      // Grounds the model: the lowest part is darker, faces that look down even more.
      if (this.surf[i * 3 + 2]! > 0) continue;
      const y = this.pos[i * 3 + 1]!, ny = this.nor[i * 3 + 1]!;
      const k = (0.62 + 0.38 * THREE.MathUtils.smoothstep(y, -0.05, 0.4)) * (ny < -0.3 ? 0.6 : 1);
      for (let j = 0; j < 3; j++) this.col[i * 3 + j]! *= k;
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.surf, 3));
    return g;
  }
}
function matrix(p: Put): THREE.Matrix4 {
  const s = p.s ?? 1;
  return new THREE.Matrix4().compose(vp.set(...(p.at ?? [0, 0, 0])), q.setFromEuler(eu.set(...(p.rot ?? [0, 0, 0]), 'YXZ')), typeof s === 'number' ? vs.set(s, s, s) : vs.set(...s));
}
