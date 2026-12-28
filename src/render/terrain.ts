import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Cell, SectorOption } from '../sim/types.ts';
import { GameMap, SIZE, type Route } from '../sim/map.ts';
import type { WorldDef } from '../sim/content/worlds.ts';
import { Rng } from '../sim/rng.ts';
import { Kit, S, glow } from './kit.ts';
import { NOISE, hologramMaterial, machineMaterial, uTime } from './materials.ts';
import { groundMap } from './ground-maps.ts';
import { Fleet, makeSky } from './sky.ts';

const RES = 6;
const OUT = -0.4;
export const cellHeight = (c: Cell | undefined): number => (!c ? OUT : c.kind === 'road' ? 0 : c.kind === 'core' ? 0.06 : 0.13 + c.h * 0.34);

const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, (t - 0.36) / 0.28)); return k * k * (3 - 2 * k); };
/** Smooth random hills, the same on every visit. */
const vn = (x: number, z: number): number => { const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g); return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v; };
const hash = (x: number, z: number): number => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

/** World units covered by one copy of the baked ground picture. */
const TILE = 8;
type Ground = 'sector' | 'outer' | 'rock';

/** Shader shared by sectors, the outer land and rocks. Colours come from the world, fine detail from the baked picture. */
function groundMaterial(w: WorldDef, map: THREE.Texture, use: Ground): THREE.MeshStandardMaterial {
  const c = w.colors, outer = use === 'outer', rock = use === 'rock';
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const u = {
    uTime, uMap: { value: map }, uCells: { value: null as THREE.DataTexture | null }, uOrigin: { value: new THREE.Vector2() }, uGrid: { value: 0 }, uReveal: { value: 1 },
    cGround: { value: new THREE.Color(rock ? c.rock : outer ? c.outer : c.ground) }, cHigh: { value: new THREE.Color(rock ? c.rock : outer ? c.outer : c.high) },
    cRock: { value: new THREE.Color(c.rock) }, cRoad: { value: new THREE.Color(c.road) }, cAccent: { value: new THREE.Color(c.accent) },
    uKind: { value: w.id === 'ice' ? 1 : w.id === 'lava' ? 2 : 0 },
  };
  if (rock) u.cHigh.value.multiplyScalar(1.5);
  m.userData.u = u;
  m.defines = { ...m.defines, BUMP: outer ? 1.1 : rock ? '1.' : 0.85, FAR: outer ? 0.6 : '1.', ...(outer ? { OUTER: '' } : rock ? { ROCK: '' } : { SECTOR: '' }) };
  m.customProgramCacheKey = () => 'ground-' + use;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aKind; varying vec4 vKind; varying vec3 vW; varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        mat4 toWorld = modelMatrix * instanceMatrix;
      #else
        mat4 toWorld = modelMatrix;
      #endif
      vKind = aKind; vW = (toWorld * vec4(position, 1.)).xyz; vWN = mat3(toWorld) * normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime, uGrid, uReveal, uKind; uniform vec3 cGround, cHigh, cRock, cRoad, cAccent; uniform sampler2D uMap; uniform highp sampler2D uCells; uniform vec2 uOrigin;
      varying vec4 vKind; varying vec3 vW; varying vec3 vWN; float gRough; vec3 gEmit; vec3 gBump;
      ${NOISE}
      vec4 cellAt(vec2 c){ return texelFetch(uCells, ivec2(clamp(c, 0., 8.)), 0); }
      /** Road, tar and height shares at a point, blended between cells the same way as the ground's height. */
      vec4 share(vec2 p){ vec2 q = p - uOrigin, i = floor(q), f = clamp((q - i - .36) / .28, 0., 1.); f = f * f * (3. - 2. * f);
        return mix(mix(cellAt(i), cellAt(i + vec2(1., 0.)), f.x), mix(cellAt(i + vec2(0., 1.)), cellAt(i + 1.), f.x), f.y); }
      const mat2 R1 = mat2(.8, .6, -.6, .8), R2 = mat2(.94, -.34, .34, .94);
      vec4 tap(vec2 p, vec2 dx, vec2 dy, float k){ return textureGrad(uMap, p * k, dx * k, dy * k); }`)
      .replace('#include <color_fragment>', `
      vec3 P = vW, W = normalize(vWN), dX = dFdx(P), dY = dFdy(P); float slope = 1. - clamp(W.y, 0., 1.), px = max(length(dX), length(dY)) * .75, road = 0., tar = 0.;
      #ifdef SECTOR
        vec4 sh = share(P.xz); road = sh.x; tar = sh.y;
      #endif
      float onRoad = smoothstep(.45, .62, road), K = 1. / ${TILE.toFixed(1)};
      // Fine and middle detail from above, and from the side where the ground is steep.
      vec4 t1 = tap(P.xz, dX.xz, dY.xz, K), t2 = tap(R1 * P.xz, R1 * dX.xz, R1 * dY.xz, K * .37);
      vec2 s1 = t1.xy * 2. - 1., s2 = (t2.xy * 2. - 1.) * R1; float h = t1.b * .6 + t2.b * .4, open = (t1.a - .5) * 1.1 + (t2.a - .5) * .7;
      gBump = vec3(s1.x + s2.x * .55, 0., s1.y + s2.y * .55);
      float side = smoothstep(.14, .42, slope);
      if (side > 0.) { bool ax = abs(W.x) > abs(W.z); vec2 sq = vec2(.55, 1.5); vec2 q = (ax ? P.zy : P.xy) * sq, qx = (ax ? dX.zy : dX.xy) * sq, qy = (ax ? dY.zy : dY.xy) * sq;
        vec4 t3 = tap(q + 3.7, qx, qy, K * 1.3); vec2 s3 = t3.xy * 2. - 1.; gBump = mix(gBump, (ax ? vec3(0., s3.y, s3.x) : vec3(s3.x, s3.y, 0.)) * 1.5, side); h = mix(h, t3.b, side); open = mix(open, (t3.a - .5) * 1.8, side); }
      float big = fbm(P * .31), mid = vnoise(P * 1.1 + 4.);
      gEmit = vec3(0.); gRough = .95; float shade = clamp(1. + open * 1.25, .25, 1.9);
      vec3 col = mix(cGround, cHigh, clamp(vKind.y * .7 + (big - .5) * 1.1 + (mid - .5) * .25, 0., 1.));
      vec4 m1 = vec4(.5); 
      #ifdef OUTER
        m1 = tap(R2 * P.xz, R2 * dX.xz, R2 * dY.xz, K * .125); vec2 sm = (m1.xy * 2. - 1.) * R2; float flat_ = 1. - smoothstep(.03, .14, slope) * smoothstep(-.2, 1.5, P.y); gBump += vec3(sm.x, 0., sm.y) * .8 * (1. - side) * flat_; shade *= clamp(1. + (m1.a - .5) * 1.5 * flat_, .4, 1.6);
        side = max(side, (1. - flat_) * .75 * smoothstep(.05, .2, slope));
        col *= (.55 + .5 * m1.b) * (uKind > .5 ? uKind > 1.5 ? .34 : .62 : 1.);
      #endif
      col *= (.62 + .7 * h) * shade;
      vec3 stone = mix(cRock, cRock * 1.7 + .02, h) * shade * (.75 + .5 * vnoise(vec3(P.x * .8, P.y * 9. + big * 5., P.z * .8)));
      #ifndef ROCK
        col = mix(col, stone, max(side * .85, smoothstep(.6, .75, fbm(P * .8 + 4.) + (h - .5) * .25) * .45));
      #endif
      if (uKind > .5 && uKind < 1.5) {
        // Snow lies in the hollows and on top, the wind keeps the rest down to blue ice.
        float snow = fbm(P * vec3(.42, 1., .42) + 9.) + (h - .5) * .55 - side * .2;
        #ifdef OUTER
          snow = smoothstep(.44, .60, snow - .02);
        #else
          snow = smoothstep(.30, .48, snow);
        #endif
        float gloss = (1. - snow) * (1. - side * .6);
        #ifdef ROCK
          snow = smoothstep(.5, .72, W.y + (h - .5) * .5 + (mid - .5) * .3); gloss = 0.;
        #endif
        vec3 ice = mix(vec3(.018, .075, .12), vec3(.07, .23, .32), h) * (.7 + .6 * shade); ice += vec3(.25, .42, .5) * smoothstep(.36, .5, t1.a) * smoothstep(.62, .5, t1.a) * .12;
        #ifndef ROCK
          col = mix(col, ice, gloss * .85);
        #endif
        col = mix(col, mix(vec3(.21, .33, .43), vec3(.40, .52, .62), h) * (.5 + .5 * shade) * FAR, snow * .9); gRough = mix(gRough, .24, gloss); gBump *= 1. - snow * .45;
      }
      if (uKind > 1.5) {
        #ifdef OUTER
          // Rivers of lava between plates of crust. The crust drifts slowly.
          float deep = smoothstep(.46, .30, m1.b + (h - .5) * .14 + (mid - .5) * .12) * (1. - side); vec2 fl = P.xz + vec2(uTime * .06, uTime * .035); vec4 cr = tap(R1 * fl, R1 * dX.xz, R1 * dY.xz, K * .8);
          float crust = smoothstep(.34, .52, cr.b + (vnoise(vec3(fl * 1.7, 2.)) - .5) * .5) * smoothstep(1.05, .7, deep + (mid - .5) * .4); float heat = deep * (1.12 - crust) * (.75 + .5 * t1.b) * (.85 + .15 * sin(uTime * .8 + P.x * .4 + P.z * .3)); col = mix(col, vec3(.012), deep * .9); gBump = mix(gBump, vec3(cr.x * 2. - 1., 0., cr.y * 2. - 1.), deep);
          gEmit += (vec3(1.7, .16, .012) * heat * heat + vec3(2.4, .9, .14) * smoothstep(.55, 1.15, heat)) * .62 + vec3(.5, .05, .008) * smoothstep(.72, .4, m1.b) * .16;
        #endif
        #ifdef SECTOR
          float cr = smoothstep(.30, .16, t2.b + (mid - .5) * .1) * (1. - onRoad) * (1. - side); gEmit += vec3(1.3, .16, .02) * cr * (.35 + .2 * sin(uTime * .9 + P.x * 1.7 + P.z));
        #endif
      }
      #ifdef SECTOR
        // Road: pressed plates with bevelled seams, worn and dusty, with running lights along the edge.
        vec2 cell = P.xz + .5, f = fract(cell * 2.) - .5, af = abs(f); float sw = max(.018, px * 1.4), seam = smoothstep(.5 - sw * 2.2, .5 - sw * .6, max(af.x, af.y)) * min(1., .03 / sw), id = h31(vec3(floor(cell * 2.), 1.));
        vec3 rd = cRoad * (.62 + .5 * id) * (.8 + .5 * h) * mix(1., shade, .4); rd *= 1. - seam * .7; float dust = smoothstep(.42, .68, fbm(P * 1.6) + (h - .5) * .5 + (.95 - road) * .5); rd = mix(rd, cGround * .62 * shade, dust * .6);
        float stain = smoothstep(.2, .55, tar * (.5 + vnoise(P * 3. + uTime * .08))); rd = mix(rd, vec3(.012, .011, .014), stain);
        vec2 bev = smoothstep(.40, .5, af) * sign(f) * (1. - dust) * smoothstep(.06, .015, px); gBump = mix(gBump, vec3(s1.x * .3 + bev.x * .5, 0., s1.y * .3 + bev.y * .5) * (1. - stain * .8), onRoad);
        col = mix(col, rd, onRoad); gRough = mix(gRough, mix(mix(.55, .85, dust), .14, stain), onRoad);
        vec2 e = vec2(.02, 0.); vec2 gr = vec2(share(P.xz + e.xy).x - share(P.xz - e.xy).x, share(P.xz + e.yx).x - share(P.xz - e.yx).x) / .04; float off = abs(road - .55) / max(length(gr), .7), lw = max(.027, px * .8);
        float edge = smoothstep(lw + px * .8, max(lw - px * .8, 0.), off) * (.027 / lw), run = smoothstep(.75, 1., sin(vKind.z * 1.7 + uTime * 3.2));
        gEmit += cAccent * edge * (.45 + run * 2.4) * step(.01, vKind.z) + cAccent * smoothstep(.34, .0, off) * onRoad * (.012 + run * .035) * step(.01, vKind.z);
        // Building grid. The lines never get thinner than a pixel, they fade instead.
        vec2 g = abs(fract(cell) - .5); float gw = max(.016, px * .75), line = smoothstep(.5 - gw - px, .5 - gw + px * .2, max(g.x, g.y)) * (.016 / gw) * (1. - onRoad) * step(road, .4);
        gEmit += vec3(.25, .8, 1.) * line * uGrid * .8;
        // A new sector is scanned in.
        if (uReveal < 1.) { float r = uReveal * 1.25; float k = vnoise(P * 2.2) * .25 + (vKind.y * .2 + .2); if (k > r) discard; gEmit += vec3(.3, 1.6, 2.6) * smoothstep(r - .14, r, k); }
      #endif
      #ifdef OUTER
        // Survey marks at the corners of land that can still be scouted.
        vec2 sc = abs(fract((P.xz + .5) / 7.) - .5) * 7.; float mw = max(.022, px * .8), near = max(sc.x, sc.y), arm = min(sc.x, sc.y); float mark = smoothstep(3.5 - mw - px, 3.5 - mw, near) * smoothstep(2.95 - px, 2.95 + px, arm) * (.022 / mw);
        gEmit += cAccent * mark * .13 * (.4 + .9 * vnoise(P * 3.)) * smoothstep(60., 12., length(P.xz)); // faint and worn, like old paint on the ground
      #endif
      diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `
      { vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz); wn = normalize(wn + gBump * BUMP); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEmit;');
  };
  return m;
}

/** A boulder: a ball cut by a few flat planes, then weathered. Smooth shading, the baked picture adds the grain. */
function rockGeometry(seed: number): THREE.BufferGeometry {
  let g: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 3); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4);
  const rng = new Rng(seed * 991), cuts = Array.from({ length: 13 }, () => { const n = new THREE.Vector3(rng.range(-1, 1), rng.range(-0.4, 1), rng.range(-1, 1)).normalize(); return { n, d: rng.range(0.62, 0.9) }; });
  const p = g.getAttribute('position'), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const dir = v.clone(); let r = 1.02;
    for (const c of cuts) { const k = dir.dot(c.n); if (k > 0.05) r = Math.min(r, c.d / k); }
    r += Math.sin(dir.x * 7.1 + seed) * Math.cos(dir.z * 6.3 + seed * 2) * 0.028 + Math.sin(dir.y * 13 + seed * 3 + dir.x * 11) * 0.014;
    v.copy(dir).multiplyScalar(r); v.y = Math.max(v.y * 0.85, -0.3); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export const EXIT_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2] as const;

/** The land: sectors, props, the base and breach gates. */
export class Terrain {
  root = new THREE.Group();
  private chunks: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; reveal: number; props: THREE.Group }[] = [];
  private gates: { group: THREE.Group; core: THREE.Mesh; id: string }[] = [];
  private world: WorldDef; private map: THREE.Texture;
  private rocks: THREE.BufferGeometry[]; private rockMat: THREE.MeshStandardMaterial;
  private machine: THREE.Material;
  private holo = new THREE.Group();
  private gateGeo: THREE.BufferGeometry; private gateMat: THREE.ShaderMaterial;
  private outer: THREE.Mesh; private boulders: THREE.InstancedMesh[] = []; private fleet: Fleet;
  /** Smoking cones around the battlefield. */
  vents: THREE.Vector3[] = [];
  base = new THREE.Group(); private ringA: THREE.Mesh; reactor: THREE.Mesh;
  private grid = 0; gridWant = 0;

  constructor(scene: THREE.Scene, world: WorldDef, renderer: THREE.WebGLRenderer, detail: number) {
    this.world = world; this.map = groundMap(renderer, world.id, detail);
    this.machine = plain(machineMaterial());
    this.rocks = [rockGeometry(1), rockGeometry(4), rockGeometry(9)];
    this.rockMat = groundMaterial(world, this.map, 'rock');
    for (const g of this.rocks) g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
    this.outer = this.makeOuter();
    this.fleet = new Fleet(this.machine); this.root.add(this.outer, this.holo, this.base, makeSky(world), this.fleet.root);

    const [body, ring, core] = baseModel();
    const b = mesh(body, this.machine); this.ringA = mesh(ring, this.machine); this.ringA.position.y = 1.62;
    this.reactor = mesh(core, this.machine, false);
    this.base.add(b, this.ringA, this.reactor); this.base.position.set(3, 0.04, 3);

    this.gateGeo = gateModel();
    this.gateMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float uTime; varying vec2 vUv; ${NOISE}
        void main(){ vec2 p = vUv * 2. - 1.; float d = length(p * vec2(1., .9)); float a = atan(p.y, p.x);
        float n = fbm(vec3(a * 1.2, d * 3. + uTime * 1.6, uTime * .3)); float k = smoothstep(1., .75, d) * (.35 + n * 1.5) * smoothstep(-.1, .7, d + n * .4);
        gl_FragColor = vec4(vec3(2.6, .22, .1) * k + vec3(2., 1.2, .5) * smoothstep(.62, .85, n) * k, k); }`,
    });
    scene.add(this.root);
  }

  /** Height of the ground at any point. */
  height(map: GameMap, x: number, z: number): number {
    const ix = Math.floor(x), iz = Math.floor(z), tx = smooth(x - ix), tz = smooth(z - iz);
    const a = cellHeight(map.get(ix, iz)), b = cellHeight(map.get(ix + 1, iz)), c = cellHeight(map.get(ix, iz + 1)), d = cellHeight(map.get(ix + 1, iz + 1));
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz;
  }

  rebuild(map: GameMap): void {
    while (this.chunks.length) this.drop(this.chunks.pop()!);
    map.sectors.forEach((_, i) => this.addSector(map, i, false));
    this.refreshGates(map);
  }
  private drop(c: { mesh: THREE.Mesh; mat: THREE.Material; props: THREE.Group }): void {
    this.root.remove(c.mesh, c.props); c.mesh.geometry.dispose(); c.mat.userData.u.uCells.value?.dispose(); c.mat.dispose();
    c.props.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
  }

  addSector(map: GameMap, index: number, animate: boolean): void {
    const s = map.sectors[index]!;
    const mat = groundMaterial(this.world, this.map, 'sector'); this.cells(map, s.cx, s.cz, mat);
    const m = new THREE.Mesh(this.geometry(map, s.cx, s.cz), mat);
    m.receiveShadow = m.castShadow = true;
    const props = this.props(map, index);
    this.root.add(m, props);
    const c = { mesh: m, mat, reveal: animate ? 0 : 1, props };
    this.chunks[index] = c;
    const at = new THREE.Matrix4(), zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (const b of this.boulders) for (let i = 0; i < b.count; i++) {
      b.getMatrixAt(i, at); const x = at.elements[12]! - s.cx * SIZE - 3, z = at.elements[14]! - s.cz * SIZE - 3;
      if (Math.abs(x) < 4.6 && Math.abs(z) < 4.6) { b.setMatrixAt(i, zero); b.instanceMatrix.needsUpdate = true; }
    }
    mat.userData.u.uReveal.value = c.reveal;
    if (animate) {
      props.scale.y = 0.001;
      // Neighbours slope to the new land instead of the drop that was there.
      map.sectors.forEach((o, i) => { if (i !== index && Math.abs(o.cx - s.cx) + Math.abs(o.cz - s.cz) <= 2 && this.chunks[i]) { this.chunks[i]!.mesh.geometry.dispose(); this.chunks[i]!.mesh.geometry = this.geometry(map, o.cx, o.cz); this.cells(map, o.cx, o.cz, this.chunks[i]!.mat); } });
      this.refreshGates(map);
    }
  }

  /** What every cell of a sector and its neighbours is, so the shader draws road edges exactly instead of along the triangles. */
  private cells(map: GameMap, cx: number, cz: number, mat: THREE.Material): void {
    const n = SIZE + 2, d = new Float32Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const c = map.get(cx * SIZE - 1 + i, cz * SIZE - 1 + j); if (c) d.set([c.kind === 'road' ? 1 : c.kind === 'core' ? 0.62 : 0, c.kind === 'road' && c.tar ? 1 : 0, c.h / 2, 1], (j * n + i) * 4); }
    const u = mat.userData.u; u.uCells.value?.dispose(); const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; u.uCells.value = t; u.uOrigin.value.set(cx * SIZE - 1, cz * SIZE - 1);
  }
  private geometry(map: GameMap, cx: number, cz: number): THREE.BufferGeometry {
    const n = SIZE * RES, W = n + 1;
    const pos = new Float32Array(W * W * 3), kind = new Float32Array(W * W * 4), nor = new Float32Array(W * W * 3), idx: number[] = [];
    const dist = new Map<string, { d: number; dx: number; dz: number }>();
    for (const r of map.routes) r.cells.forEach(([x, z], i) => { const nx = r.cells[i + 1] ?? [3, 2]; dist.set(x + ',' + z, { d: r.length - i, dx: nx[0] - x, dz: nx[1] - z }); });
    const H = (x: number, z: number): number => {
      const h = this.height(map, x, z);
      const c = map.get(Math.round(x), Math.round(z));
      const rough = c?.kind === 'road' || c?.kind === 'core' ? 0.012 : 0.05;
      return h + (hash(Math.round(x * 6), Math.round(z * 6)) - 0.5) * rough;
    };
    for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) {
      const x = cx * SIZE - 0.5 + i / RES, z = cz * SIZE - 0.5 + j / RES, k = j * W + i;
      pos.set([x, H(x, z), z], k * 3);
      const e = 0.09, nx = this.height(map, x - e, z) - this.height(map, x + e, z), nz = this.height(map, x, z - e) - this.height(map, x, z + e), L = Math.hypot(nx, 2 * e, nz);
      nor.set([nx / L, (2 * e) / L, nz / L], k * 3);
      // Smooth road mask from the four nearest cells.
      const ix = Math.floor(x), iz = Math.floor(z), tx = smooth(x - ix), tz = smooth(z - iz);
      let road = 0, tar = 0, high = 0;
      for (const [ax, az, w] of [[0, 0, (1 - tx) * (1 - tz)], [1, 0, tx * (1 - tz)], [0, 1, (1 - tx) * tz], [1, 1, tx * tz]] as const) {
        const c = map.get(ix + ax, iz + az); if (!c) continue;
        if (c.kind === 'road') { road += w; if (c.tar) tar += w; } else if (c.kind === 'core') road += w * 0.62;
        high += (w * c.h) / 2;
      }
      // Nearest road cell, so the running lights stay smooth on both sides of the edge.
      let run = 0, bd = 1.3;
      for (let ax = -1; ax <= 1; ax++) for (let az = -1; az <= 1; az++) {
        const rx = Math.round(x) + ax, rz = Math.round(z) + az, near = dist.get(rx + ',' + rz), dd = Math.max(Math.abs(x - rx), Math.abs(z - rz));
        if (near && dd < bd) { bd = dd; run = near.d - (x - rx) * near.dx - (z - rz) * near.dz; }
      }
      kind.set([road, high, run, tar], k * 4);
    }
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * W + i; idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1); }
    // Walls go down past the outer land, which can lie lower than the edge.
    const P = [...pos], N = [...nor], K = [...kind];
    for (const [at, nx, nz] of [[(i: number) => n - i, 0, -1], [(i: number) => i * W, -1, 0], [(i: number) => n * W + i, 0, 1], [(i: number) => (n - i) * W + n, 1, 0]] as const) for (let i = 0; i <= n; i++) {
      const a = at(i), b = P.length / 3; P.push(pos[a * 3]!, pos[a * 3 + 1]!, pos[a * 3 + 2]!, pos[a * 3]! + nx * 0.25, -2.6, pos[a * 3 + 2]! + nz * 0.25); N.push(nx, 0.15, nz, nx, 0.15, nz); K.push(0, kind[a * 4 + 1]!, 0, 0, 0, 0, 0, 0); if (i < n) idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aKind', new THREE.Float32BufferAttribute(K, 4)); g.setIndex(idx);
    return g;
  }

  private props(map: GameMap, index: number): THREE.Group {
    const g = new THREE.Group(); const s = map.sectors[index]!; const rng = new Rng(s.seed ^ 0x9e3779b9);
    const lists: THREE.Matrix4[][] = [[], [], []];
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const put = (list: THREE.Matrix4[], x: number, y: number, z: number, size: number, squash = 1): void => {
      list.push(m.compose(v.set(x, y, z), q.setFromAxisAngle(up, rng.range(0, 6.28)), sc.set(size * rng.range(0.8, 1.2), size * squash, size * rng.range(0.8, 1.2))).clone());
    };
    for (const c of map.cells.values()) {
      if (c.sector !== index) continue;
      const y = cellHeight(c);
      if (c.kind === 'rock') {
        if (s.trait === 'wreck' && rng.chance(0.6)) { const w = mesh(wreckModel(rng.int(4)), this.machine); w.position.set(c.x, y - 0.03, c.z); w.rotation.y = rng.range(0, 6.28); g.add(w); continue; }
        put(lists[rng.int(3)]!, c.x + rng.range(-0.1, 0.1), y, c.z + rng.range(-0.1, 0.1), rng.range(0.3, 0.46), rng.range(0.8, 1.7));
        for (let i = 0; i < 3; i++) put(lists[rng.int(3)]!, c.x + rng.range(-0.45, 0.45), y, c.z + rng.range(-0.45, 0.45), rng.range(0.06, 0.15));
      } else if (c.kind === 'build') {
        if (c.ore) { const o = mesh(oreModel(), this.machine); o.position.set(c.x, y, c.z); o.rotation.y = rng.range(0, 6); o.name = `ore${c.x},${c.z}`; g.add(o); }
        else if (c.field) { const o = mesh(fieldModel(), this.machine, false); o.position.set(c.x, y, c.z); g.add(o); }
        else if (rng.chance(0.35)) put(lists[rng.int(3)]!, c.x + (rng.chance(0.5) ? 0.42 : -0.42), y - 0.01, c.z + rng.range(-0.42, 0.42), rng.range(0.025, 0.07));
      }
    }
    lists.forEach((l, i) => {
      if (!l.length) return;
      const im = new THREE.InstancedMesh(this.rocks[i]!, this.rockMat, l.length);
      l.forEach((mm, k) => im.setMatrixAt(k, mm)); im.castShadow = im.receiveShadow = true; g.add(im);
    });
    return g;
  }

  /** Ore crystals make room for a drill. */
  hideOre(x: number, z: number, hidden: boolean): void { const o = this.root.getObjectByName(`ore${x},${z}`); if (o) o.visible = !hidden; }

  private refreshGates(map: GameMap): void {
    const keep = new Set(map.routes.map((r) => r.id));
    for (const g of this.gates) if (!keep.has(g.id)) this.root.remove(g.group);
    this.gates = this.gates.filter((g) => keep.has(g.id));
    for (const r of map.routes) if (!this.gates.some((g) => g.id === r.id)) {
      const group = new THREE.Group(); const body = mesh(this.gateGeo, this.machine);
      const core = new THREE.Mesh(new THREE.PlaneGeometry(1.05, 1.15), this.gateMat); core.position.y = 0.55; core.renderOrder = 3;
      group.add(body, core); this.placeGate(group, r); this.root.add(group);
      this.gates.push({ group, core, id: r.id });
    }
  }
  private placeGate(g: THREE.Group, r: Route): void {
    const c = r.cells[0]!; g.position.set(r.entry[0] * 0.3 + c[0] * 0.7, -0.02, r.entry[1] * 0.3 + c[1] * 0.7); g.rotation.y = EXIT_YAW[r.dir]!;
  }

  /** Holograms of the sectors on offer. */
  showOptions(options: SectorOption[] | null, active: number): void {
    for (const o of [...this.holo.children]) { this.holo.remove(o); (o as THREE.Mesh).geometry?.dispose(); }
    if (!options) return;
    options.forEach((o, i) => {
      if (i !== active) return;
      const probe = new GameMap([{ ...o, parent: -1 }]);
      const mat = hologramMaterial(this.world.colors.accent, 0.95), dim = hologramMaterial(0x4cc3ff, 0.4);
      const road = new Kit(), rest = new Kit(), s: { c: number; r: number; m: number } = { c: 0xffffff, r: 1, m: 0 };
      for (const c of probe.cells.values()) {
        if (c.kind === 'road') road.box(0.96, 0.06, 0.96, s, { at: [c.x, 0.1, c.z], ch: 0.02 });
        else { const h = cellHeight(c) + (c.kind === 'rock' ? 0.35 : 0.02); rest.box(c.kind === 'rock' ? 0.5 : 0.88, h, c.kind === 'rock' ? 0.5 : 0.88, s, { at: [c.x, h / 2, c.z], ch: 0.02 }); }
        if (c.ore || c.field) road.cyl(0.16, 0.02, 0.5, 5, s, { at: [c.x, 0.2, c.z] });
      }
      const x = o.cx * SIZE + 3, z = o.cz * SIZE + 3;
      for (const [w, d, ox, oz] of [[7, 0.06, 0, 3.5], [7, 0.06, 0, -3.5], [0.06, 7, 3.5, 0], [0.06, 7, -3.5, 0]] as const) road.box(w, 0.5, d, s, { at: [x + ox, 0.2, z + oz], ch: 0.01 });
      this.holo.add(new THREE.Mesh(road.build(false), mat), new THREE.Mesh(rest.build(false), dim));
    });
  }

  private makeOuter(): THREE.Mesh {
    // The grid is dense near the base and coarse at the horizon.
    const n = 240, g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2), id = this.world.id;
    const p = g.getAttribute('position'), k = new Float32Array(p.count * 4), far = (t: number): number => 215 * (0.1 * t + 0.9 * t * Math.abs(t) ** 1.5);
    const rng = new Rng(77), bowls = Array.from({ length: id === 'moon' ? 46 : 14 }, () => { const a = rng.range(0, 6.283), r = 1.6 + rng.next() ** 2.2 * 8, d = 9 + r + rng.next() ** 0.75 * 72; return { x: 3 + Math.cos(a) * d, z: 3 + Math.sin(a) * d, r }; });
    for (let i = 0; i < p.count; i++) {
      const x = far(p.getX(i)) + 3, z = far(p.getZ(i)) + 3, d = Math.hypot(x - 3, z - 3);
      let y = OUT - 0.3 + (vn(x * 0.16, z * 0.16) - 0.5) * 0.36 + (vn(x * 0.6, z * 0.6) - 0.5) * 0.14;
      for (const b of bowls) { const q = Math.hypot(x - b.x, z - b.z) / b.r; if (q < 1.6) y += b.r * (q < 1 ? -0.17 + 0.23 * q ** 3 : 0.06 * Math.exp(-(q - 1) * 6)); }
      y = Math.min(y, -0.32);
      // Foothills, then mountains with sharp crests. A few passes stay open.
      if (d > 62) {
        const rise = THREE.MathUtils.smoothstep(d, 62, 150), pass = 0.25 + 0.95 * THREE.MathUtils.smoothstep(vn(x * 0.013 + 5, z * 0.013), 0.3, 0.62); let h = 0, a = 1, f = 0.021, w = 1;
        for (let o = 0; o < 5; o++) { const q = (1 - Math.abs(vn(x * f + o * 17, z * f) * 2 - 1)) ** 2 * w; h += q * a; w = Math.min(1, q * 1.6); a *= 0.5; f *= 2.1; }
        y += h * rise * pass * 13.5;
      }
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals(); g.setAttribute('aKind', new THREE.BufferAttribute(k, 4));
    const m = new THREE.Mesh(g, groundMaterial(this.world, this.map, 'outer')); m.receiveShadow = true; m.frustumCulled = false;
    // Boulders and sites on the land nobody has scouted yet. Sectors hide the ones they cover.
    const at = (x: number, z: number): number => { let y = OUT - 0.3 + (vn(x * 0.16, z * 0.16) - 0.5) * 0.36; for (const b of bowls) { const q = Math.hypot(x - b.x, z - b.z) / b.r; if (q < 1.6) y += b.r * (q < 1 ? -0.17 + 0.23 * q ** 3 : 0.06 * Math.exp(-(q - 1) * 6)); } return Math.min(y, -0.32); };
    const up = new THREE.Vector3(0, 1, 0), put = (x: number, y: number, z: number, yaw: number, sx: number, sy: number, lean = 0): THREE.Matrix4 => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(up, yaw).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(lean, 0, lean * 0.7))), new THREE.Vector3(sx, sy, sx));
    const rocks: THREE.Matrix4[][] = [[], [], []], sites = new Map<THREE.BufferGeometry, THREE.Matrix4[]>(), site = (geo: THREE.BufferGeometry, mm: THREE.Matrix4): void => { const l = sites.get(geo); if (l) l.push(mm); else sites.set(geo, [mm]); };
    for (let i = 0; i < 330; i++) { const a = rng.range(0, 6.283), d = 6 + rng.next() ** 0.7 * 74, s = rng.next() ** 3.5 * 1.1 + 0.08, x = 3 + Math.cos(a) * d, z = 3 + Math.sin(a) * d; rocks[i % 3]!.push(put(x, at(x, z) - s * 0.1, z, a * 7, s, s * rng.range(0.6, 1.3))); }
    for (let cx = -8; cx <= 8; cx++) for (let cz = -8; cz <= 8; cz++) {
      if ((cx === 0 && Math.abs(cz) < 2) || (cz === 0 && Math.abs(cx) < 2) || !rng.chance(0.42)) continue;
      const x = cx * SIZE + 3 + rng.range(-1, 1), z = cz * SIZE + 3 + rng.range(-1, 1), y = at(x, z), yaw = rng.range(0, 6.28), kind = rng.next();
      const crag = (n: number, size: number): void => { for (let i = 0; i < n; i++) { const a = rng.range(0, 6.28), d = i ? rng.range(0.6, 2.1) : 0, s = size * (i ? rng.range(0.25, 0.7) : 1), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; rocks[rng.int(3)]!.push(put(px, at(px, pz) - s * 0.15, pz, a * 5, s, s * rng.range(0.9, 1.7), rng.range(-0.3, 0.3))); } };
      if (kind < 0.3) crag(5, rng.range(0.8, 1.5));
      else if (kind < 0.44) { for (let i = 0; i < 5; i++) { const a = rng.range(0, 6.28), d = i ? rng.range(0.7, 2.3) : 0, s = i ? rng.range(0.7, 1.4) : rng.range(2.2, 3.2), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; site(wreckModel(i ? rng.int(4) : [0, 1, 2][rng.int(3)]!), put(px, at(px, pz) - 0.05 * s, pz, a * 3, s, s, rng.range(-0.15, 0.15))); } }
      else if (kind < 0.58) site(postModel(), put(x, y - 0.04, z, yaw, 1, 1));
      else if (id === 'ice') for (let i = 0; i < 6; i++) { const a = rng.range(0, 6.28), d = i ? rng.range(0.3, 1.5) : 0, s = i ? rng.range(0.5, 1.1) : rng.range(1.3, 2.1), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; site(spikeModel(), put(px, at(px, pz) - 0.1, pz, a, s, s * rng.range(1, 1.5), d * 0.18)); }
      else if (id === 'lava') { site(ventModel(), put(x, y - 0.1, z, yaw, rng.range(0.9, 1.5), rng.range(0.8, 1.3))); this.vents.push(new THREE.Vector3(x, y + 0.9, z)); crag(3, 0.5); }
      else crag(7, rng.range(0.5, 0.9));
    }
    const group = (geo: THREE.BufferGeometry, mat: THREE.Material, list: THREE.Matrix4[]): void => { const im = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((mm, i) => im.setMatrixAt(i, mm)); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; m.add(im); this.boulders.push(im); };
    rocks.forEach((l, i) => group(this.rocks[i]!, this.rockMat, l)); for (const [geo, l] of sites) { mesh(geo, this.machine); group(geo, this.machine, l); }
    return m;
  }

  update(dt: number, hp: number, title: boolean): void {
    this.fleet.update(title);
    this.grid += (this.gridWant - this.grid) * Math.min(1, dt * 8);
    for (const c of this.chunks) {
      if (!c) continue;
      const u = c.mat.userData.u; u.uGrid.value = this.grid;
      if (c.reveal < 1) { c.reveal = Math.min(1, c.reveal + dt / 1.5); u.uReveal.value = c.reveal; const k = Math.max(0, Math.min(1, (c.reveal - 0.45) / 0.45)); c.props.scale.y = Math.max(0.001, 1 - (1 - k) ** 3); }
    }
    this.ringA.rotation.y += dt * (0.3 + hp * 0.5);
    this.ringA.position.y = 1.62 + Math.sin(uTime.value * 1.4) * 0.05;
  }
}

function plain(m: THREE.MeshStandardMaterial): THREE.Material { return m; }
function mesh(g: THREE.BufferGeometry, m: THREE.Material, shadow = true): THREE.Mesh {
  if (!g.getAttribute('iFx')) g.setAttribute('iFx', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
  const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o;
}

const memo = new Map<string, THREE.BufferGeometry>();
const once = (id: string, f: (k: Kit) => void): THREE.BufferGeometry => { let g = memo.get(id); if (!g) { const k = new Kit(); f(k); memo.set(id, (g = k.build())); } return g; };

const oreModel = (): THREE.BufferGeometry => once('ore', (k) => {
  for (const [x, z, h, r, a] of [[0, 0, 0.5, 0.1, 0.1], [0.17, 0.06, 0.34, 0.075, -0.4], [-0.15, 0.1, 0.38, 0.08, 0.45], [0.05, -0.18, 0.28, 0.07, 0.2], [-0.1, -0.14, 0.2, 0.06, -0.2]] as const) {
    k.lathe([[r * 0.7, 0], [r, h * 0.55], [0, h]], 6, { c: 0x0d6e4a, r: 0.08, m: 0.3, e: 0.25 }, { at: [x, -0.02, z], rot: [a, x * 9, a * 0.6], flat: true });
    k.group({ at: [x, -0.02, z], rot: [a, x * 9, a * 0.6] }, () => k.lathe([[r * 0.52, h * 0.79], [0, h * 1.02]], 6, glow(0x46ffae, 1.5), { flat: true }));
  }
});
const fieldModel = (): THREE.BufferGeometry => once('field', (k) => {
  const g = glow(0x59b8ff, 2.6);
  k.cyl(0.4, 0.38, 0.03, 8, S.dark, { rot: [0, Math.PI / 8, 0], flat: true }); k.torus(0.31, 0.014, 24, g, { at: [0, 0.035, 0] });
  k.ring(4, () => { k.box(0.05, 0.02, 0.16, g, { at: [0, 0.03, 0.2], ch: 0.004 }); k.box(0.09, 0.1, 0.06, S.gun, { at: [0, 0.05, 0.4], ch: 0.015 }); }, Math.PI / 4);
});
const wreckModel = (i: number): THREE.BufferGeometry => once('wreck' + i, (k) => {
  if (i === 0) for (let n = 0; n < 4; n++) k.torus(0.42 - n * 0.03, 0.03, 12, n % 2 ? S.gun : S.plate, { at: [0, 0.1, -0.35 + n * 0.22], rot: [Math.PI / 2 + 0.12, 0, 0.2] });
  if (i === 1) { k.box(0.8, 0.3, 0.55, S.armor, { at: [0, 0.16, 0], rot: [0.25, 0.3, 0.3], top: [0.8, 0.7], ch: 0.05 }); k.box(0.3, 0.32, 0.05, S.hazard, { at: [0.2, 0.3, 0.2], rot: [0.4, 0.5, 0.2] }); k.tube(0.05, 0.05, 0.5, 8, S.gun, { at: [-0.3, 0.12, 0], rot: [-0.5, 0.6, 0] }); }
  if (i === 2) { k.lathe([[0.16, 0], [0.3, 0.16], [0.34, 0.42], [0.3, 0.46], [0.26, 0.4], [0.12, 0.12]], 14, S.gun, { at: [0, 0.24, 0], rot: [1.25, 0, 0.2] }); k.ball(0.09, glow(0xff7a2a, 1.4), { at: [0, 0.28, 0.12], seg: 8 }); }
  if (i === 3) { k.box(0.12, 0.95, 0.4, S.white, { at: [0, 0.4, 0], rot: [0.35, 0, 0.5], top: [0.6, 0.5], ch: 0.03 }); k.box(0.5, 0.12, 0.3, S.plate, { at: [0.1, 0.06, 0.1], rot: [0, 0.4, 0.15], ch: 0.03 }); }
});
/** An abandoned survey post: a hut, a mast with a lamp, tanks. */
const postModel = (): THREE.BufferGeometry => once('post-site', (k) => {
  k.box(1.5, 0.12, 1.2, S.dark, { ch: 0.03 }); k.box(1, 0.62, 0.7, S.armor, { at: [-0.15, 0.42, 0], top: [0.86, 0.8], ch: 0.06 }); k.box(0.4, 0.2, 0.03, glow(0xffb45a, 1.6), { at: [-0.2, 0.46, 0.34], rot: [-0.12, 0, 0], ch: 0.01 }); k.box(0.5, 0.08, 0.3, S.gun, { at: [-0.2, 0.76, 0], ch: 0.02 });
  k.mirror((s) => { k.cyl(0.17, 0.17, 0.5, 10, S.white, { at: [0.6, 0.06, s * 0.24], ch: 0.04 }); k.torus(0.172, 0.014, 12, S.hazard, { at: [0.6, 0.4, s * 0.24] }); });
  k.cyl(0.035, 0.015, 2.3, 6, S.steel, { at: [-0.55, 0.7, -0.2] }); for (const y of [1.3, 1.8, 2.3]) k.box(0.5 - y * 0.12, 0.02, 0.02, S.steel, { at: [-0.55, y, -0.2], ch: 0.004 }); k.ball(0.045, glow(0xff4a36, 6), { at: [-0.55, 3.02, -0.2], seg: 6 });
  k.lathe([[0.02, 0], [0.24, 0.07], [0.32, 0.17], [0.3, 0.17], [0.2, 0.09], [0, 0.04]], 14, S.white, { at: [0.12, 0.82, -0.1], rot: [0.9, 0.5, 0] });
});
const spikeModel = (): THREE.BufferGeometry => once('spike', (k) => { k.lathe([[0.2, 0], [0.24, 0.5], [0.17, 1.1], [0, 1.7]], 6, { c: 0x7cc4e4, r: 0.12, m: 0.1, e: 0.05 }, { flat: true }); k.lathe([[0.1, 0], [0.13, 0.35], [0, 0.9]], 5, { c: 0xa8e0f4, r: 0.12, m: 0.1, e: 0.06 }, { at: [0.2, 0, 0.1], rot: [0.2, 0, -0.35], flat: true }); });
const ventModel = (): THREE.BufferGeometry => once('vent', (k) => { k.lathe([[1.1, 0], [0.7, 0.4], [0.4, 0.95], [0.32, 1], [0.24, 0.9], [0, 0.72]], 11, { c: 0x2a1f1e, r: 0.95, m: 0 }, { flat: true }); k.cyl(0.25, 0.25, 0.03, 11, glow(0xff5a14, 3.4), { at: [0, 0.8, 0] }); });
const gateModel = (): THREE.BufferGeometry => once('gate', (k) => {
  k.mirror((s) => {
    k.box(0.3, 0.7, 0.36, S.hull, { at: [s * 0.62, 0.25, 0], rot: [0, 0, s * 0.18], top: [0.7, 0.8], ch: 0.05 });
    k.box(0.2, 0.62, 0.28, S.hull2, { at: [s * 0.58, 0.85, 0], rot: [0, 0, s * 0.6], top: [0.6, 0.7], ch: 0.04 });
    k.box(0.12, 0.5, 0.2, S.bone, { at: [s * 0.3, 1.14, 0], rot: [0, 0, s * 1.15], top: [0.3, 0.4], ch: 0.03 });
    k.box(0.03, 0.5, 0.05, glow(0xff2a1c, 5), { at: [s * 0.49, 0.35, 0.16], rot: [0, 0, s * 0.18], ch: 0.008 });
    k.box(0.12, 0.3, 0.12, S.bone, { at: [s * 0.8, 0.5, -0.1], rot: [0.2, 0, -s * 0.5], top: [0.2, 0.2], ch: 0.02 });
    for (let i = 0; i < 3; i++) k.box(0.18, 0.14, 0.18, S.hull, { at: [s * (0.75 + i * 0.12), 0.02, 0.25 - i * 0.2], rot: [0.2 * i, i, 0.3], ch: 0.03 });
  });
});
function baseModel(): [THREE.BufferGeometry, THREE.BufferGeometry, THREE.BufferGeometry] {
  const cyan = 0x4cc8ff;
  return [once('base', (k) => {
    k.cyl(1.42, 1.32, 0.14, 8, S.dark, { rot: [0, Math.PI / 8, 0], flat: true, ch: 0.05 });
    k.cyl(1.2, 1.0, 0.2, 8, S.armor, { at: [0, 0.12, 0], rot: [0, Math.PI / 8, 0], flat: true, ch: 0.05 });
    k.ring(8, () => { k.box(0.4, 0.03, 0.03, glow(cyan, 2.6), { at: [0, 0.135, 1.27], ch: 0.006 }); }, 0);
    k.ring(4, () => { // corner bastions
      k.box(0.5, 0.4, 0.5, S.armor, { at: [0, 0.3, 1.2], top: [0.75, 0.75], ch: 0.06 }); k.box(0.32, 0.16, 0.32, S.dark, { at: [0, 0.56, 1.2], ch: 0.04 });
      k.box(0.24, 0.04, 0.02, glow(0xffa63d, 4), { at: [0, 0.57, 1.365], ch: 0.005 }); k.cyl(0.018, 0.01, 0.5, 6, S.steel, { at: [0.12, 0.62, 1.12] }); k.ball(0.022, glow(0xff5a3c, 6), { at: [0.12, 1.13, 1.12], seg: 6 });
      k.box(0.08, 0.3, 0.05, S.hazard, { at: [0.2, 0.28, 1.43], rot: [-0.12, 0, 0], ch: 0.01 }); k.box(0.08, 0.3, 0.05, S.hazard, { at: [-0.2, 0.28, 1.43], rot: [-0.12, 0, 0], ch: 0.01 });
    }, Math.PI / 4);
    k.cyl(0.72, 0.58, 0.42, 12, S.plate, { at: [0, 0.3, 0], ch: 0.06, flat: true }); k.torus(0.64, 0.03, 28, glow(cyan, 2.4), { at: [0, 0.52, 0] });
    k.ring(6, () => { k.box(0.12, 1.0, 0.16, S.white, { at: [0, 1.1, 0.42], rot: [-0.12, 0, 0], top: [0.6, 0.5], ch: 0.03 }); k.box(0.03, 0.6, 0.02, glow(cyan, 2.5), { at: [0, 1.08, 0.5], rot: [-0.12, 0, 0], ch: 0.005 }); });
    k.cyl(0.3, 0.24, 0.24, 14, S.gun, { at: [0, 0.68, 0] }); k.cyl(0.26, 0.32, 0.14, 14, S.gun, { at: [0, 1.62, 0] }); k.cyl(0.12, 0.05, 0.3, 10, S.steel, { at: [0, 1.74, 0] });
    k.ball(0.05, glow(cyan, 7), { at: [0, 2.08, 0], seg: 8 });
  }), once('basering', (k) => { k.torus(0.62, 0.028, 40, S.steel); k.ring(6, () => { k.box(0.1, 0.07, 0.07, S.armor, { at: [0, 0, 0.62], ch: 0.015 }); k.box(0.05, 0.02, 0.075, glow(cyan, 5), { at: [0, 0, 0.625], ch: 0.004 }); }); }),
  once('basecore', (k) => { k.lathe([[0.1, 0.9], [0.2, 1.05], [0.22, 1.3], [0.18, 1.5], [0.1, 1.64]], 14, glow(cyan, 1.7)); })];
}
