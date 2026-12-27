import * as THREE from 'three';
import { NOISE, uTime } from './materials.ts';

/** Ring buffer of instanced quads (or any small mesh) whose whole life is computed on the GPU. */
class Pool {
  mesh: THREE.Mesh;
  private attrs: THREE.InstancedBufferAttribute[] = [];
  private head = 0; private from = -1; private count = 0;
  private cap: number;

  constructor(scene: THREE.Scene, base: THREE.BufferGeometry, cap: number, names: string[], mat: THREE.ShaderMaterial, order: number) {
    this.cap = cap;
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.getAttribute('position'));
    if (base.getAttribute('normal')) g.setAttribute('normal', base.getAttribute('normal'));
    for (const n of names) {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
      this.attrs.push(a); g.setAttribute(n, a);
    }
    g.instanceCount = cap;
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = order;
    scene.add(this.mesh);
  }
  push(...rows: number[]): void {
    const i = this.head;
    for (let a = 0; a < this.attrs.length; a++) (this.attrs[a]!.array as Float32Array).set(rows.slice(a * 4, a * 4 + 4), i * 4);
    if (this.from < 0) this.from = i;
    this.count++; this.head = (i + 1) % this.cap;
  }
  flush(): void {
    if (this.from < 0) return;
    const n = Math.min(this.count, this.cap);
    for (const a of this.attrs) {
      a.clearUpdateRanges();
      const first = Math.min(n, this.cap - this.from);
      a.addUpdateRange(this.from * 4, first * 4);
      if (n > first) a.addUpdateRange(0, (n - first) * 4);
      a.needsUpdate = true;
    }
    this.from = -1; this.count = 0;
  }
  clear(): void { for (const a of this.attrs) { (a.array as Float32Array).fill(0); a.clearUpdateRanges(); a.needsUpdate = true; } }
}

const quad = new THREE.PlaneGeometry(1, 1);
const DEAD = 'gl_Position = vec4(2., 2., 2., 1.); return;';

const particleVert = /* glsl */ `
  uniform float uTime;
  attribute vec4 iPos, iVel, iLife, iCol; // iPos.w seed, iVel.w gravity, iLife: birth, life, size0, size1; iCol.a kind + drag/10
  varying vec2 vUv; varying vec4 vCol; varying float vAge; varying float vKind; varying float vSeed;
  void main(){
    float t = uTime - iLife.x;
    if (iLife.y <= 0. || t < 0. || t > iLife.y) { ${DEAD} }
    float k = t / iLife.y; vAge = k; vKind = floor(iCol.a); float drag = fract(iCol.a) * 10. + .001;
    vec3 p = iPos.xyz + iVel.xyz * (1. - exp(-drag * t)) / drag;
    p.y += .5 * iVel.w * t * t;
    if (iVel.w < 0.) p.y = max(p.y, .02);
    vec3 v = iVel.xyz * exp(-drag * t); v.y += iVel.w * t;
    float size = mix(iLife.z, iLife.w, 1. - pow(1. - k, 2.));
    vec4 mv = viewMatrix * vec4(p, 1.);
    vUv = position.xy + .5; vSeed = iPos.w;
    if (vKind == 1.) { // spark: stretched along its flight
      vec3 vv = (viewMatrix * vec4(v, 0.)).xyz; float sp = length(vv.xy) + 1e-4; vec2 d = vv.xy / sp;
      mv.xy += d * position.y * (size + sp * .045) + vec2(-d.y, d.x) * position.x * size;
    } else {
      float a = iPos.w * 6.28 + t * (iPos.w - .5) * 2.; float c = cos(a), s = sin(a);
      mv.xy += mat2(c, s, -s, c) * position.xy * size;
    }
    vCol = vec4(iCol.rgb, 1.);
    gl_Position = projectionMatrix * mv;
  }`;
const glowFrag = /* glsl */ `
  varying vec2 vUv; varying vec4 vCol; varying float vAge; varying float vKind; varying float vSeed; uniform float uTime;
  ${NOISE}
  void main(){
    vec2 p = vUv * 2. - 1.; float d = length(p); float a;
    if (vKind == 1.) a = pow(max(0., 1. - abs(p.x)), 2.) * smoothstep(1., .2, abs(p.y));
    else if (vKind == 2.) { // flame tongue
      float n = fbm(vec3(p * 1.7 + vSeed * 40., vAge * 2.5));
      a = smoothstep(.95, .1, d + (n - .45) * 1.2) * 1.1;
    } else a = pow(max(0., 1. - d), 2.2);
    a *= vKind == 2. ? smoothstep(1., .35, vAge) * smoothstep(0., .08, vAge) : 1. - vAge * vAge;
    vec3 c = vCol.rgb;
    if (vKind == 2.) c = mix(c * 1.5 + vec3(.5, .3, .1), c * vec3(.9, .35, .15), smoothstep(.0, .6, vAge));
    gl_FragColor = vec4(c * a, a);
  }`;
const smokeFrag = /* glsl */ `
  varying vec2 vUv; varying vec4 vCol; varying float vAge; varying float vSeed; uniform float uTime; uniform vec3 uSun;
  ${NOISE}
  void main(){
    vec2 p = vUv * 2. - 1.; float d = length(p);
    float n = fbm(vec3(p * 1.5 + vSeed * 50., vAge * .9 + vSeed * 9.));
    float a = smoothstep(1., .25, d + (n - .45) * 1.1) * pow(1. - vAge, 1.3) * smoothstep(0., .07, vAge) * .6;
    if (a < .004) discard;
    float lit = .55 + .55 * (n * .6 + (p.y - p.x) * .25 + .2);
    gl_FragColor = vec4(vCol.rgb * lit * uSun, a);
  }`;

const beamVert = /* glsl */ `
  uniform float uTime; attribute vec4 iA, iB, iCol, iMeta; // iA.w birth, iB.w life, iCol.a style, iMeta: width, grow, fade
  varying vec2 vUv; varying vec3 vCol; varying float vAge; varying float vStyle; varying float vLen;
  void main(){
    float t = uTime - iA.w; if (iB.w <= 0. || t < -.001 || t > iB.w) { ${DEAD} }
    vAge = t / iB.w; vStyle = iCol.a; vCol = iCol.rgb;
    vec3 a = iA.xyz, b = iB.xyz;
    if (vStyle == 1.) { // tracer: a short piece that flies from a to b
      vec3 d = b - a; float L = length(d); float head = min(1., vAge * 1.25), tail = max(0., head - max(.18, .8 / max(L, .1)));
      b = a + d * head; a = a + d * tail;
    }
    vec3 va = (viewMatrix * vec4(a, 1.)).xyz, vb = (viewMatrix * vec4(b, 1.)).xyz;
    vec3 dir = vb - va; vLen = length(dir); dir /= max(vLen, 1e-4);
    vec3 mid = mix(va, vb, position.y + .5);
    vec3 side = normalize(cross(dir, -normalize(mid)));
    float w = iMeta.x * mix(1., iMeta.y, vAge);
    vUv = vec2(position.x * 2., position.y + .5);
    gl_Position = projectionMatrix * vec4(mid + side * position.x * w + dir * position.y * w * .5, 1.);
  }`;
const beamFrag = /* glsl */ `
  uniform float uTime; varying vec2 vUv; varying vec3 vCol; varying float vAge; varying float vStyle; varying float vLen;
  ${NOISE}
  void main(){
    float x = min(1., abs(vUv.x));
    float core = smoothstep(.28, .06, x), halo = pow(max(0., 1. - x), 2.6);
    float ends = smoothstep(0., .02, vUv.y) * smoothstep(1., .98, vUv.y);
    float k = 1.;
    if (vStyle == 2.) k = .8 + .5 * vnoise(vec3(vUv.y * vLen * 5. - uTime * 26., uTime * 9., 1.)); // laser
    if (vStyle == 3.) { float n = vnoise(vec3(vUv.y * vLen * 3., vAge * 3., 7.)); core *= step(vAge, .5); halo *= smoothstep(vAge * 1.1 - .2, vAge * 1.1 + .3, n + .15); } // rail trail
    float fade = vStyle == 2. ? 1. : vStyle == 1. ? smoothstep(0., .5, vUv.y) : pow(max(0., 1. - vAge), 1.4);
    float a = (core * 1.6 + halo * .6) * fade * ends * k;
    gl_FragColor = vec4((mix(vCol, vec3(1.), core * .55) * core * 2.4 + vCol * halo) * fade * ends * k, a);
  }`;

const ringVert = /* glsl */ `
  uniform float uTime; attribute vec4 iPos, iLife, iCol; // iPos.w seed, iLife: birth, life, r0, r1
  varying vec2 vUv; varying vec3 vCol; varying float vAge; varying float vStyle; varying float vR; varying float vSeed; varying float vT;
  void main(){
    float t = uTime - iLife.x; if (iLife.y <= 0. || t < 0. || t > iLife.y) { ${DEAD} }
    vAge = t / iLife.y; vStyle = iCol.a; vCol = iCol.rgb; vSeed = iPos.w; vT = t;
    float e = vStyle == 0. || vStyle == 1. ? 1. - pow(1. - vAge, 3.) : vStyle == 4. ? 1. : 1.;
    vR = mix(iLife.z, iLife.w, e); vUv = position.xy * 2.;
    vec4 mv = viewMatrix * vec4(iPos.xyz + vec3(position.x, 0., -position.y) * vR * 2., 1.);
    // Pulled toward the camera, so low ground bumps do not cut the ring into pieces.
    mv.xyz *= 1. - (vStyle == 5. ? .06 : .55) / length(mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const ringFrag = /* glsl */ `
  uniform float uTime; varying vec2 vUv; varying vec3 vCol; varying float vAge; varying float vStyle; varying float vR; varying float vSeed; varying float vT;
  ${NOISE}
  void main(){
    float d = length(vUv); if (d > 1.) discard; float ang = atan(vUv.y, vUv.x); float a = 0.;
    if (vStyle == 0.) a = smoothstep(.72, .94, d) * smoothstep(1., .95, d) * pow(1. - vAge, 1.5) * 1.6; // shock wave
    else if (vStyle == 1.) { // frost nova
      float n = fbm(vec3(vUv * 6., vSeed * 9.)); float spikes = pow(abs(sin(ang * 9. + n * 5.)), 6.);
      a = (smoothstep(.6, .97, d) * smoothstep(1., .96, d) * 1.5 + spikes * smoothstep(.2, 1., d) * n * .8 + (1. - d) * .12) * pow(1. - vAge, 1.2);
    } else if (vStyle == 2.) { // warning: the inner disc fills until impact
      float edge = smoothstep(.93, .96, d) * smoothstep(1., .985, d); float dash = step(.35, fract(ang * 3.8197 + uTime * .5));
      a = edge * dash * 2. + smoothstep(vAge + .01, vAge - .03, d) * .28 + smoothstep(.03, .0, abs(d - vAge)) * .8;
      a += (smoothstep(.02, .0, abs(vUv.x)) + smoothstep(.02, .0, abs(vUv.y))) * step(.72, d) * .8;
    } else if (vStyle == 3.) { // gravity swirl
      float sw = sin(ang * 3. + log(d + .02) * 9. + vT * 16.); a = smoothstep(.2, 1., sw) * smoothstep(1., .5, d) * smoothstep(0., .2, d) * smoothstep(1., .5, vAge) * smoothstep(0., .15, vAge) * 1.2;
    } else if (vStyle == 4.) { // selection and range
      float w = .035 / max(vR, .1); a = smoothstep(1. - w * 2., 1. - w, d) * smoothstep(1., 1. - w * .5, d) * 1.4 + pow(d, 5.) * .1;
    } else if (vStyle == 5.) a = pow(1. - d, 2.) * (1. - vAge); // light pool
    gl_FragColor = vec4(vCol * a, a);
  }`;
const scorchFrag = /* glsl */ `
  varying vec2 vUv; varying vec3 vCol; varying float vAge; varying float vSeed; uniform float uTime;
  ${NOISE}
  void main(){
    float d = length(vUv); if (d > 1.) discard;
    float n = fbm(vec3(vUv * 3. + vSeed * 30., vSeed)); float a = smoothstep(1., .2, d + (n - .45) * 1.3) * .75 * smoothstep(1., .6, vAge);
    float hot = smoothstep(.55, .75, fbm(vec3(vUv * 7. + vSeed * 12., 2.))) * smoothstep(.25, .0, vAge) * smoothstep(.9, .2, d);
    gl_FragColor = vec4(mix(vec3(.012), vec3(3., .6, .08), hot * vCol.r), a);
  }`;

const ballVert = /* glsl */ `
  uniform float uTime; attribute vec4 iPos, iLife, iCol; // iPos.w seed, iLife: birth, life, radius, rise
  varying vec3 vP; varying vec3 vN; varying float vAge; varying vec3 vCol; varying float vSeed; varying vec3 vV;
  ${NOISE}
  void main(){
    float t = uTime - iLife.x; if (iLife.y <= 0. || t < 0. || t > iLife.y) { ${DEAD} }
    vAge = t / iLife.y; vSeed = iPos.w * 40.; vCol = iCol.rgb;
    float grow = 1. - pow(1. - min(1., vAge * 1.5), 4.);
    float n = fbm(normal * 1.6 + vSeed + vec3(0., -vAge * 1.2, 0.));
    vec3 p = normal * iLife.z * grow * (.55 + n * .95);
    vP = normal; vN = normalize(normalMatrix * normal);
    p.y += iLife.w * vAge; vec4 mv = viewMatrix * vec4(iPos.xyz + p, 1.); vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const ballFrag = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying float vAge; varying vec3 vCol; varying float vSeed; varying vec3 vV;
  ${NOISE}
  void main(){
    float n = fbm(vP * 2.6 + vSeed + vec3(0., -vAge * 2.6, 0.));
    if (n < vAge * 1.15 - .12) discard; // burns away in holes
    float heat = clamp((n - .25) * 1.9 + .75 - vAge * 1.9, 0., 1.);
    float rim = pow(abs(dot(normalize(vN), normalize(vV))), 1.2);
    vec3 c = mix(vec3(.035, .03, .032), vCol * .9, smoothstep(.05, .4, heat));
    c = mix(c, vCol * 3. + .25, smoothstep(.35, .7, heat)); c = mix(c, vec3(5., 4.4, 3.6), smoothstep(.72, 1., heat) * rim);
    gl_FragColor = vec4(c, 1.);
  }`;

interface Chunk { x: number; y: number; z: number; vx: number; vy: number; vz: number; rx: number; ry: number; wr: number; life: number; size: number; type: 0 | 1 }

export class Fx {
  private glow: Pool; private smoke: Pool; private beams: Pool; private rings: Pool; private scorch: Pool; private balls: Pool;
  private lights: { l: THREE.PointLight; t: number; life: number; power: number }[] = [];
  private chunks: Chunk[] = []; private chunkMesh: [THREE.InstancedMesh, THREE.InstancedMesh];
  private smokeMat: THREE.ShaderMaterial;
  /** 0 to 1: how many particles effects spawn. */
  density = 1;
  dust = new THREE.Color(0xb9bdc9);
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3();

  constructor(scene: THREE.Scene, casing: THREE.BufferGeometry, shard: THREE.BufferGeometry, mat: THREE.Material) {
    const add = (vertexShader: string, fragmentShader: string, extra = {}): THREE.ShaderMaterial => new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms: { uTime }, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, ...extra });
    const P = ['iPos', 'iVel', 'iLife', 'iCol'], R = ['iPos', 'iLife', 'iCol'];
    this.scorch = new Pool(scene, quad, 160, R, add(ringVert, scorchFrag, { blending: THREE.NormalBlending, polygonOffset: true, polygonOffsetFactor: -2 }), 1);
    this.rings = new Pool(scene, quad, 160, R, add(ringVert, ringFrag, { side: THREE.DoubleSide }), 4);
    this.balls = new Pool(scene, new THREE.IcosahedronGeometry(1, 5), 48, R, add(ballVert, ballFrag, { transparent: false, depthWrite: true, blending: THREE.NoBlending }), 2);
    this.smokeMat = add(particleVert, smokeFrag, { blending: THREE.NormalBlending, uniforms: { uTime, uSun: { value: new THREE.Color(1, 1, 1) } } });
    this.smoke = new Pool(scene, quad, 1400, P, this.smokeMat, 5);
    this.glow = new Pool(scene, quad, 5000, P, add(particleVert, glowFrag), 6);
    this.beams = new Pool(scene, quad, 900, ['iA', 'iB', 'iCol', 'iMeta'], add(beamVert, beamFrag, { side: THREE.DoubleSide }), 7);
    for (let i = 0; i < 6; i++) { const l = new THREE.PointLight(0xffffff, 0, 7, 1.7); scene.add(l); this.lights.push({ l, t: 1, life: 1, power: 0 }); }
    this.chunkMesh = [casing, shard].map((g) => {
      const geo = g.clone(); geo.setAttribute('iFx', new THREE.InstancedBufferAttribute(new Float32Array(160 * 4), 4));
      const mesh = new THREE.InstancedMesh(geo, mat, 160); mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = true; scene.add(mesh); return mesh;
    }) as [THREE.InstancedMesh, THREE.InstancedMesh];
  }
  setSun(c: THREE.Color): void { (this.smokeMat.uniforms.uSun!.value as THREE.Color).copy(c); }

  private n(k: number): number { return Math.max(1, Math.round(k * this.density)); }
  /** kind: 0 soft glow, 1 spark, 2 flame. */
  glowAt(x: number, y: number, z: number, vx: number, vy: number, vz: number, g: number, life: number, s0: number, s1: number, r: number, gr: number, b: number, kind: 0 | 1 | 2 = 0, drag = 1): void {
    this.glow.push(x, y, z, Math.random(), vx, vy, vz, g, uTime.value, life, s0, s1, r, gr, b, kind + Math.min(0.99, drag / 10));
  }
  smokeAt(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, s0: number, s1: number, r: number, g: number, b: number, drag = 2): void {
    this.smoke.push(x, y, z, Math.random(), vx, vy, vz, 0.12, uTime.value, life, s0, s1, r, g, b, Math.min(0.99, drag / 10));
  }
  /** style: 0 flash line, 1 tracer, 2 laser, 3 rail trail. */
  beam(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }, w: number, life: number, c: THREE.Color, power = 1, style: 0 | 1 | 2 | 3 = 0, grow = 1): void {
    this.beams.push(a.x, a.y, a.z, uTime.value, b.x, b.y, b.z, life, c.r * power, c.g * power, c.b * power, style, w, grow, 0, 0);
  }
  /** style: 0 shock, 1 frost, 2 warning, 3 swirl, 5 light pool. */
  ring(x: number, y: number, z: number, r0: number, r1: number, life: number, c: THREE.Color, power = 1, style: 0 | 1 | 2 | 3 | 5 = 0): void {
    this.rings.push(x, y, z, Math.random(), uTime.value, life, r0, r1, c.r * power, c.g * power, c.b * power, style);
  }
  burnMark(x: number, y: number, z: number, r: number, hot = 1, life = 14): void { this.scorch.push(x, y, z, Math.random(), uTime.value, life, r, r, hot, 0, 0, 5); }
  fireball(x: number, y: number, z: number, r: number, life: number, c: THREE.Color, rise = 0.4): void { this.balls.push(x, y, z, Math.random(), uTime.value, life, r, rise, c.r, c.g, c.b, 0); }
  light(x: number, y: number, z: number, c: THREE.Color, power: number, life: number): void {
    let best = this.lights[0]!;
    for (const l of this.lights) if ((1 - l.t / l.life) * l.power < (1 - best.t / best.life) * best.power) best = l;
    best.l.position.set(x, y, z); best.l.color.copy(c); best.t = 0; best.life = life; best.power = power; best.l.intensity = power;
  }
  sparks(x: number, y: number, z: number, n: number, speed: number, c: THREE.Color, up = 0.6, size = 0.035, life = 0.55, power = 3): void {
    for (let i = this.n(n); i--;) {
      const a = Math.random() * 6.283, v = speed * (0.35 + Math.random() * 0.8);
      this.glowAt(x, y, z, Math.cos(a) * v, (Math.random() * 1.1 + up) * v * 0.8, Math.sin(a) * v, -9, life * (0.5 + Math.random()), size, size * 0.3, c.r * power, c.g * power, c.b * power, 1, 1);
    }
  }
  puff(x: number, y: number, z: number, n: number, r: number, c: THREE.Color, life = 1.3, spread = 1): void {
    for (let i = this.n(n); i--;) {
      const a = Math.random() * 6.283, v = spread * (0.4 + Math.random());
      this.smokeAt(x + Math.cos(a) * r * 0.2, y, z + Math.sin(a) * r * 0.2, Math.cos(a) * v, 0.3 + Math.random() * 0.8 * spread, Math.sin(a) * v, life * (0.6 + Math.random() * 0.8), r * 0.5, r * (1.2 + Math.random() * 0.8), c.r, c.g, c.b, 2.4);
    }
  }
  /** type 0: shell casing, type 1: torn hull. */
  chunk(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, type: 0 | 1, life = 1.6): void {
    if (this.chunks.length > 220) this.chunks.shift();
    this.chunks.push({ x, y, z, vx, vy, vz, rx: Math.random() * 6, ry: Math.random() * 6, wr: (Math.random() - 0.5) * 24, life, size, type });
  }
  lightning(points: { x: number; y: number; z: number }[], w: number, c: THREE.Color, power: number, life = 0.2): void {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]!, b = points[i]!;
      const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), n = Math.max(3, Math.min(9, Math.ceil(L * 3.2)));
      for (let strand = 0; strand < 2; strand++) {
        let p = a; const amp = Math.min(0.24, 0.1 + L * 0.05) * (strand ? 1.7 : 1);
        for (let k = 1; k <= n; k++) {
          const t = k / n, j = k === n ? 0 : amp;
          const q = { x: a.x + (b.x - a.x) * t + (Math.random() - 0.5) * 2 * j, y: a.y + (b.y - a.y) * t + (Math.random() - 0.5) * 2 * j, z: a.z + (b.z - a.z) * t + (Math.random() - 0.5) * 2 * j };
          this.beam(p, q, strand ? w * 0.4 : w, life * (strand ? 0.7 : 1), c, power * (strand ? 0.5 : 1), 0, 0.4);
          if (!strand && Math.random() < 0.18) this.beam(q, { x: q.x + (Math.random() - 0.5) * 0.7, y: q.y + (Math.random() - 0.3) * 0.5, z: q.z + (Math.random() - 0.5) * 0.7 }, w * 0.4, life * 0.6, c, power * 0.6);
          p = q;
        }
      }
    }
  }

  update(dt: number): void {
    for (const l of this.lights) { if (l.t >= l.life) { l.l.intensity = 0; continue; } l.t += dt; const k = Math.max(0, 1 - l.t / l.life); l.l.intensity = l.power * k * k; }
    const count = [0, 0];
    for (const c of this.chunks) {
      c.life -= dt; c.vy -= 11 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; c.rx += c.wr * dt; c.ry += c.wr * 0.6 * dt;
      if (c.y < 0.05 && c.vy < 0) { c.y = 0.05; c.vy *= -0.38; c.vx *= 0.6; c.vz *= 0.6; c.wr *= 0.5; }
      const i = count[c.type]!; if (i >= 160 || c.life <= 0) continue;
      const s = c.size * Math.min(1, c.life * 3);
      this.m.compose(this.v.set(c.x, c.y, c.z), this.q.setFromEuler(this.e.set(c.rx, c.ry, 0)), this.s.set(s, s, s));
      this.chunkMesh[c.type]!.setMatrixAt(i, this.m); count[c.type] = i + 1;
    }
    this.chunks = this.chunks.filter((c) => c.life > 0);
    this.chunkMesh.forEach((m, i) => { m.count = count[i]!; m.instanceMatrix.needsUpdate = true; });
    for (const p of [this.glow, this.smoke, this.beams, this.rings, this.scorch, this.balls]) p.flush();
  }
  clear(): void { for (const p of [this.glow, this.smoke, this.beams, this.rings, this.scorch, this.balls]) p.clear(); this.chunks = []; }
}
