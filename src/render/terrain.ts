import * as THREE from 'three';
import type { Cell, SectorOption } from '../sim/types.ts';
import { GameMap, SIZE, type Route } from '../sim/map.ts';
import type { WorldDef } from '../sim/content/worlds.ts';
import { Rng } from '../sim/rng.ts';
import { Kit, S, glow } from './kit.ts';
import { NOISE, hologramMaterial, machineMaterial, uTime } from './materials.ts';

const RES = 6;
const OUT = -0.4;
export const cellHeight = (c: Cell | undefined): number => (!c ? OUT : c.kind === 'road' ? 0 : c.kind === 'core' ? 0.06 : 0.13 + c.h * 0.34);

const smooth = (t: number): number => { const k = Math.max(0, Math.min(1, (t - 0.36) / 0.28)); return k * k * (3 - 2 * k); };
const hash = (x: number, z: number): number => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Shader shared by sectors and the outer land. Colours come from the world. */
function groundMaterial(w: WorldDef, outer: boolean): THREE.MeshStandardMaterial {
  const c = w.colors;
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
  const u = {
    uTime, uGrid: { value: 0 }, uReveal: { value: 1 },
    cGround: { value: new THREE.Color(outer ? c.outer : c.ground) }, cHigh: { value: new THREE.Color(outer ? c.outer : c.high) },
    cRock: { value: new THREE.Color(c.rock) }, cRoad: { value: new THREE.Color(c.road) }, cAccent: { value: new THREE.Color(c.accent) },
    uKind: { value: w.id === 'ice' ? 1 : w.id === 'lava' ? 2 : 0 }, uOuter: { value: outer ? 1 : 0 }, uCrater: { value: w.id === 'moon' ? 1 : w.id === 'ice' ? 0.3 : 0 },
  };
  m.userData.u = u;
  m.customProgramCacheKey = () => 'ground';
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aKind; varying vec4 vKind; varying vec3 vW; varying vec3 vWN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vKind = aKind; vW = (modelMatrix * vec4(position, 1.)).xyz; vWN = normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uTime, uGrid, uReveal, uKind, uOuter; uniform vec3 cGround, cHigh, cRock, cRoad, cAccent;
      varying vec4 vKind; varying vec3 vW; varying vec3 vWN; uniform float uCrater; float gRoad; float gRough; vec3 gEmit; float gH;
      ${NOISE}
      float crater(vec2 p, float s){ vec2 id = floor(p * s), f = fract(p * s) - .5; float r = h31(vec3(id, s)); if (r < .74) return 0.; vec2 o = (vec2(h31(vec3(id, 2.)), h31(vec3(id, 5.))) - .5) * .24; float d = length(f - o) / (.06 + .18 * r); return (smoothstep(1.5, 1., d) * smoothstep(.6, 1., d) * .34 - smoothstep(1., .2, d) * .62) / s; }
      float relief(vec3 p){ float pits = smoothstep(.38, .68, vnoise(vec3(p.xz * .16, 3.))) * .9 + .1; return fbm(p * 1.7) * .55 + vnoise(p * 9.) * .13 + vnoise(p * 27.) * .06 + (crater(p.xz, .42) * .5 + crater(p.xz + 7.3, .9) * .7 + crater(p.xz + 3.1, 2.3) * .7) * pits * (1. - gRoad) * uCrater; }`)
      .replace('#include <color_fragment>', `
      vec3 P = vW; float slope = 1. - clamp(normalize(vWN).y, 0., 1.);
      gRoad = smoothstep(.42, .58, vKind.x);
      gH = relief(P); float big = fbm(P * .35);
      vec3 col = mix(cGround, cHigh, clamp(vKind.y * .75 + (big - .5) * .9, 0., 1.));
      col *= .45 + gH * 1.25 + (vnoise(P * 60.) - .5) * .16;
      col = mix(col, cRock * 1.25, smoothstep(.52, .7, fbm(P * .9 + 4.)) * .5);
      float rocky = smoothstep(.035, .16, slope + (gH - .35) * .08);
      vec3 rk = cRock * (.45 + 1.1 * vnoise(vec3(P.x * 3.5, P.y * 22. + vnoise(P * 4.) * 3., P.z * 3.5)));
      col = mix(col, rk, rocky);
      gEmit = vec3(0.); gRough = .93;
      if (uKind > .5 && uKind < 1.5) { float ice = smoothstep(.5, .62, fbm(P * .8 + 9.)) * (1. - gRoad); col = mix(col, vec3(.36, .62, .78), ice * .55); gRough = mix(gRough, .22, ice); }
      if (uKind > 1.5) { float cr = abs(vnoise(P * 1.3 + vnoise(P * 3.) * .6) - .5); float v = smoothstep(.02 + .012 * uOuter, .0, cr) * (1. - gRoad) * smoothstep(.5, .64, big + uOuter * .07) * mix(.3, 1., uOuter); gEmit += vec3(2.6, .5, .06) * v * (.6 + .4 * sin(uTime * .9 + P.x * 1.7 + P.z)); col *= 1. - smoothstep(.09, .0, cr) * .55 * (1. - gRoad); }
      // Road: pressed plates, worn in the middle, with running lights along the edge.
      vec2 cell = P.xz + .5; vec2 f = abs(fract(cell * 2.) - .5);
      float seam = smoothstep(.47, .495, max(f.x, f.y));
      vec3 rd = cRoad * (.65 + .6 * vnoise(P * 7.) + .35 * vnoise(vec3(floor(cell * 2.), 1.)));
      rd = mix(rd, rd * .35, seam * .8); rd = mix(rd, cGround * .7, smoothstep(.45, .75, fbm(P * 2.3)) * .55);
      float tar = vKind.w * gRoad; rd = mix(rd, vec3(.012, .011, .014), smoothstep(.2, .55, tar * (.5 + vnoise(P * 3. + uTime * .08))));
      col = mix(col, rd, gRoad); gRough = mix(gRough, mix(.72, .16, tar), gRoad);
      float gw = fwidth(vKind.x) / max(length(fwidth(P.xz)), 1e-5); float ed = abs(vKind.x - .55) / max(gw, .6); float aa = length(fwidth(P.xz)); float edge = smoothstep(.034 + aa, .02, ed);
      float run = smoothstep(.75, 1., sin(vKind.z * 1.7 + uTime * 3.2));
      gEmit += cAccent * edge * (.4 + run * 2.4) * step(.01, vKind.z) * (1. - uOuter);
      // Building grid.
      vec2 g = abs(fract(cell) - .5); float line = smoothstep(.455, .485, max(g.x, g.y)) * (1. - gRoad) * (1. - uOuter) * step(vKind.x, .4);
      gEmit += vec3(.25, .8, 1.) * line * uGrid * .75;
      if (uOuter > .5) { vec2 sc = abs(fract((P.xz + .5) / 7.) - .5); float ol = smoothstep(.492, .497, max(sc.x, sc.y)); vec2 da = abs(fract((P.xz + .5) * 1.4) - .5); gEmit += cAccent * ol * step(.22, max(da.x * step(sc.y, .49) , da.y * step(sc.x, .49))) * .13 * smoothstep(80., 10., length(P.xz)); }
      // A new sector is scanned in.
      if (uReveal < 1.) { float r = uReveal * 1.25; float k = vnoise(P * 2.2) * .25 + (vKind.y * .2 + .2); if (k > r) discard; gEmit += vec3(.3, 1.6, 2.6) * smoothstep(r - .14, r, k); }
      diffuseColor.rgb = col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <normal_fragment_maps>', `
      { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float h = gH * mix(.26, .04, gRoad); float hx = dFdx(h), hy = dFdy(h);
        vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float det = dot(dx, r1); vec3 gr = sign(det) * (hx * r1 + hy * r2); normal = normalize(abs(det) * normal - gr * .8); }`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gEmit;');
  };
  return m;
}

function rockGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 2);
  const p = g.getAttribute('position'); const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 3.1 + seed) * Math.cos(v.z * 2.7 + seed * 2) * 0.22 + Math.sin(v.y * 5 + seed * 3 + v.x * 4) * 0.1;
    v.multiplyScalar(1 + n); v.y = Math.max(v.y * 0.8, -0.3); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  g.computeVertexNormals();
  return g;
}

export const EXIT_YAW = [0, -Math.PI / 2, Math.PI, Math.PI / 2] as const;

/** The land: sectors, props, the base and breach gates. */
export class Terrain {
  root = new THREE.Group();
  private chunks: { mesh: THREE.Mesh; mat: THREE.MeshStandardMaterial; reveal: number; props: THREE.Group }[] = [];
  private gates: { group: THREE.Group; core: THREE.Mesh; id: string }[] = [];
  private world: WorldDef;
  private rocks: THREE.BufferGeometry[]; private rockMat: THREE.MeshStandardMaterial;
  private machine: THREE.Material;
  private holo = new THREE.Group();
  private gateGeo: THREE.BufferGeometry; private gateMat: THREE.ShaderMaterial;
  private outer: THREE.Mesh; private boulders: THREE.InstancedMesh[] = [];
  base = new THREE.Group(); private ringA: THREE.Mesh; reactor: THREE.Mesh;
  private grid = 0; gridWant = 0;

  constructor(scene: THREE.Scene, world: WorldDef) {
    this.world = world;
    this.machine = plain(machineMaterial());
    this.rocks = [rockGeometry(1), rockGeometry(4), rockGeometry(9)];
    this.rockMat = groundMaterial(world, false); this.rockMat.userData.u.cGround.value = new THREE.Color(world.colors.rock); this.rockMat.userData.u.cHigh.value = new THREE.Color(world.colors.rock).multiplyScalar(1.5); this.rockMat.userData.u.uCrater.value = 0;
    for (const g of this.rocks) g.setAttribute('aKind', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
    this.outer = this.makeOuter();
    this.root.add(this.outer, this.holo, this.base, makeSky(world));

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
    this.root.remove(c.mesh, c.props); c.mesh.geometry.dispose(); c.mat.dispose();
    c.props.traverse((o) => { if (o instanceof THREE.InstancedMesh) o.dispose(); });
  }

  addSector(map: GameMap, index: number, animate: boolean): void {
    const s = map.sectors[index]!;
    const mat = groundMaterial(this.world, false);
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
      map.sectors.forEach((o, i) => { if (i !== index && Math.abs(o.cx - s.cx) + Math.abs(o.cz - s.cz) <= 2 && this.chunks[i]) { this.chunks[i]!.mesh.geometry.dispose(); this.chunks[i]!.mesh.geometry = this.geometry(map, o.cx, o.cz); } });
      this.refreshGates(map);
    }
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
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aKind', new THREE.BufferAttribute(kind, 4)); g.setIndex(idx);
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
      const im = new THREE.InstancedMesh(this.rocks[i]!, instancedRock(this.rockMat), l.length);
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
    const size = 420, n = 210, g = new THREE.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position'), k = new Float32Array(p.count * 4);
    const rng = new Rng(77); const peaks = Array.from({ length: 70 }, () => { const a = rng.range(0, 6.283), d = rng.range(95, 190); return { x: Math.cos(a) * d, z: Math.sin(a) * d, r: rng.range(12, 34), h: rng.range(6, 22) }; });
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let y = OUT - 0.25 + (Math.sin(x * 0.31) * Math.cos(z * 0.27) + Math.sin(x * 0.13 + z * 0.19)) * 0.16 + (hash(i, 3) - 0.5) * 0.12;
      for (const q of peaks) { const d = Math.hypot(x - q.x, z - q.z) / q.r; if (d < 1) y += q.h * (1 - d) ** 1.6 * (0.8 + hash(i, 7) * 0.4); }
      p.setY(i, y);
    }
    g.computeVertexNormals(); g.setAttribute('aKind', new THREE.BufferAttribute(k, 4));
    const m = new THREE.Mesh(g, groundMaterial(this.world, true)); m.receiveShadow = true;
    // Boulders on the land nobody has scouted yet. Sectors hide the ones they cover.
    const mm = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.boulders = this.rocks.map((rg) => {
      const im = new THREE.InstancedMesh(rg, instancedRock(this.rockMat), 150);
      for (let i = 0; i < 150; i++) { const a = rng.range(0, 6.283), d = 5 + rng.next() ** 0.7 * 75, s = rng.next() ** 3 * 1.3 + 0.1; im.setMatrixAt(i, mm.compose(new THREE.Vector3(Math.cos(a) * d, OUT - 0.2, Math.sin(a) * d), q.setFromAxisAngle(up, a * 7), new THREE.Vector3(s, s * rng.range(0.6, 1.3), s))); }
      im.castShadow = im.receiveShadow = true; im.frustumCulled = false; m.add(im); return im;
    });
    return m;
  }

  update(dt: number, hp: number): void {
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

/** Stars, haze at the horizon and a planet that fills part of the sky. */
function makeSky(w: WorldDef): THREE.Mesh {
  const c = w.colors;
  const m = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { uTime, uFog: { value: new THREE.Color(c.fog).multiplyScalar(0.9) }, uSky: { value: new THREE.Color(c.sky) }, uTint: { value: new THREE.Color(c.fill) }, uSun: { value: new THREE.Color(c.sun) }, uPlanet: { value: new THREE.Color(w.id === 'moon' ? 0x9a5a34 : w.id === 'ice' ? 0x4a7ac0 : 0xc04a20) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: `uniform float uTime; uniform vec3 uFog, uSky, uTint, uSun, uPlanet; varying vec3 d; ${NOISE}
      void main(){ vec3 n = normalize(d); vec3 col = mix(uFog * 1.5, uSky, smoothstep(-.02, .34, n.y));
      float neb = fbm(n * 3.2 + 4.); col += uTint * pow(neb, 4.) * .5 * smoothstep(.05, .5, n.y);
      vec3 sp = n * 190.; float s = h31(floor(sp)); vec3 f = fract(sp) - .5; col += vec3(1., .95, .9) * step(.9925, s) * smoothstep(.45, .0, length(f)) * smoothstep(.04, .22, n.y) * (1.2 + 1.8 * h31(floor(sp) + 9.)) * (.8 + .2 * sin(uTime * 2. + s * 900.));
      for (int i = 0; i < 2; i++) { // one planet on each side, so any title angle has one
        vec3 pc = normalize(i == 0 ? vec3(-.75, .27, -.7) : vec3(.8, .2, .62)); float R = i == 0 ? .3 : .13; vec3 q = n - pc * dot(n, pc); float r = length(q) / R;
        if (dot(n, pc) > 0.) { float z = sqrt(max(0., 1. - r * r)); vec3 nn = normalize(q / R - pc * z); float lit = smoothstep(-.15, .8, dot(nn, normalize(vec3(.55, .5, .65))));
          float band = fbm(vec3(nn.x * 1.2, nn.y * 7. + fbm(nn * 3.) * 1.2, nn.z)); vec3 pcol = mix(uPlanet * .45, uPlanet * 1.5 + .1, band) * lit * uSun; float disc = smoothstep(1., .985, r);
          col = mix(col, pcol, disc * smoothstep(-.02, .12, n.y)); col += uPlanet * 1.4 * smoothstep(1.18, 1., r) * step(1., r) * .35 * smoothstep(.0, .15, n.y); } }
      gl_FragColor = vec4(col, 1.); }`,
  }));
  m.renderOrder = -10; m.frustumCulled = false; return m;
}

function plain(m: THREE.MeshStandardMaterial): THREE.Material { return m; }
const rockMats = new WeakMap<THREE.MeshStandardMaterial, THREE.MeshStandardMaterial>();
/** The ground shader reads world positions, so instanced rocks need the instance matrix applied. */
function instancedRock(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let r = rockMats.get(m);
  if (!r) {
    r = m.clone(); r.userData.u = m.userData.u; const base = m.onBeforeCompile;
    r.customProgramCacheKey = () => 'rock';
    r.onBeforeCompile = (s, renderer) => { base.call(m, s, renderer); s.vertexShader = s.vertexShader.replace('(modelMatrix * vec4(position, 1.)).xyz', '(modelMatrix * instanceMatrix * vec4(position, 1.)).xyz').replace('vWN = normal;', 'vWN = vec3(0., 1., 0.);'); };
    rockMats.set(m, r);
  }
  return r;
}
function mesh(g: THREE.BufferGeometry, m: THREE.Material, shadow = true): THREE.Mesh {
  if (!g.getAttribute('iFx')) g.setAttribute('iFx', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4));
  const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o;
}

const memo = new Map<string, THREE.BufferGeometry>();
const once = (id: string, f: (k: Kit) => void): THREE.BufferGeometry => { let g = memo.get(id); if (!g) { const k = new Kit(); f(k); memo.set(id, (g = k.build())); } return g; };

const oreModel = (): THREE.BufferGeometry => once('ore', (k) => {
  for (const [x, z, h, r, a] of [[0, 0, 0.5, 0.1, 0.1], [0.17, 0.06, 0.34, 0.075, -0.4], [-0.15, 0.1, 0.38, 0.08, 0.45], [0.05, -0.18, 0.28, 0.07, 0.2], [-0.1, -0.14, 0.2, 0.06, -0.2]] as const) {
    k.lathe([[r * 0.7, 0], [r, h * 0.55], [0, h]], 6, { c: 0x1c9c68, r: 0.1, m: 0.25, e: 0.16 }, { at: [x, -0.02, z], rot: [a, x * 9, a * 0.6], flat: true });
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
