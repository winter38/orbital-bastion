import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FXAAPass } from 'three/examples/jsm/postprocessing/FXAAPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { Game } from '../sim/game.ts';
import type { Enemy, GameEvent, ReactionId, SectorOption, Tower, TowerRun } from '../sim/types.ts';
import { WORLDS, type WorldDef } from '../sim/content/worlds.ts';
import { TOWERS } from '../sim/content/towers.ts';
import { ENEMIES } from '../sim/content/enemies.ts';
import { Batch } from './batch.ts';
import { Fx } from './fx.ts';
import { Kit, S, glow } from './kit.ts';
import { hologramMaterial, machineMaterial, makeEnvironment, NOISE, uTime } from './materials.ts';
import { cellHeight, Terrain } from './terrain.ts';
import { droneModel, towerModel } from './tower-models.ts';
import { enemyModel } from './enemy-models.ts';
import { T } from '../i18n/index.ts';
import { COMMANDER_IDS } from '../sim/content/commanders.ts';
import { commanderModel, COMMANDER_PORTRAIT } from './commander-models.ts';

export type Quality = 'low' | 'medium' | 'high';
interface TowerVis { aim: number; kick: number; spin: number; spinV: number; build: number; flash: number; arm: THREE.Matrix4; barrel: number; next: number }
interface EnemyVis { heading: number; seen: number; next: number }
interface Corpse { kind: string; x: number; y: number; z: number; vx: number; vy: number; vz: number; heading: number; roll: number; t: number; dur: number; scale: number; walk: number; boss: boolean; frozen: boolean }
export interface ViewHooks { text(kind: ReactionId | 'credits', x: number, y: number, z: number, label: string): void; hurt(amount: number): void }

const C = {
  gun: new THREE.Color(1, 0.62, 0.22), fire: new THREE.Color(1, 0.36, 0.07), ice: new THREE.Color(0.35, 0.8, 1), volt: new THREE.Color(0.42, 0.5, 1),
  red: new THREE.Color(1, 0.12, 0.06), cyan: new THREE.Color(0.25, 0.75, 1), green: new THREE.Color(0.4, 1, 0.3), violet: new THREE.Color(0.62, 0.25, 1),
  yellow: new THREE.Color(1, 0.78, 0.18), white: new THREE.Color(1, 0.95, 0.85), laser: new THREE.Color(1, 0.1, 0.28), plasma: new THREE.Color(0.75, 0.35, 1), soot: new THREE.Color(0.09, 0.085, 0.085), steam: new THREE.Color(0.75, 0.85, 0.92),
};
const UP = new THREE.Vector3(0, 1, 0);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);

export class View {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera = new THREE.PerspectiveCamera(38, 1, 0.3, 600);
  fx: Fx; terrain!: Terrain; hooks: ViewHooks;
  /** The player steers these. Nothing else moves them during a run. */
  cam = { x: 3, z: -2, yaw: 0.55, dist: 17 };
  private shown = { x: 3, z: -2, yaw: 0.55, dist: 17, pitch: 0.95 };
  title = false; shake = 1; flashes = true;
  private trauma = 0; private hurtT = 0; private punch = 0;
  private composer!: EffectComposer; private bloom!: UnrealBloomPass; private grade!: ShaderPass;
  private sun = new THREE.DirectionalLight(); private hemi = new THREE.HemisphereLight();
  private mat = machineMaterial();
  private batches = new Map<string, Batch>();
  private towers = new Map<number, TowerVis>(); private foes = new Map<number, EnemyVis>(); private corpses: Corpse[] = [];
  private ice: Batch; private dome: Batch; private bars: Batch; private blobs: Batch; private marker: Batch;
  private game: Game | null = null; private world: WorldDef = WORLDS.moon!;
  private ghost = new THREE.Group(); private ghostKey = ''; private ghostOk = hologramMaterial(0x4cd8ff, 1.1); private ghostBad = hologramMaterial(0xff3a22, 1.1);
  private rangeMesh: THREE.Mesh; private rangeOn = 0; private rangeR = 1;
  private pixel = 1; private quality: Quality = 'high'; private slow = 0; private low = 1; private calm = 0; private wait = 12;
  private later: { t: number; f: () => void }[] = [];
  private m = new THREE.Matrix4(); private a = new THREE.Matrix4(); private b = new THREE.Matrix4(); private c = new THREE.Matrix4();
  private q = new THREE.Quaternion(); private e = new THREE.Euler(); private v = new THREE.Vector3(); private s = new THREE.Vector3(1, 1, 1); private one = new THREE.Vector3(1, 1, 1);
  private ray = new THREE.Raycaster();

  constructor(canvas: HTMLCanvasElement, hooks: ViewHooks) {
    this.hooks = hooks;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.info.autoReset = false; this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.scene.add(this.sun, this.sun.target, this.hemi, this.ghost);
    this.sun.castShadow = true; this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.03;
    const casing = new Kit().cyl(0.5, 0.5, 1.6, 6, S.brass, { at: [0, -0.8, 0], ch: 0.1 }).build(false);
    const shard = new Kit().box(1, 0.35, 0.8, S.hull2, { top: [0.6, 0.4], lean: [0.2, 0], ch: 0.1 }).box(0.5, 0.2, 0.5, glow(0xff5a1c, 1.2), { at: [0.1, -0.2, 0] }).build(false);
    this.fx = new Fx(this.scene, casing, shard, this.mat);

    const glass = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uTime },
      vertexShader: `attribute vec4 iFx; varying vec3 vN, vV, vP; varying vec4 vFx; void main(){ vFx = iFx; vP = position; vec4 mv = modelViewMatrix * instanceMatrix * vec4(position,1.); vV = -mv.xyz; vN = normalMatrix * mat3(instanceMatrix) * normal; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `uniform float uTime; varying vec3 vN, vV, vP; varying vec4 vFx; ${NOISE}
        void main(){ float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 2.2);
        vec2 h = vec2(atan(vP.x, vP.z) * 3.2, vP.y * 6.); h.x += step(1., mod(h.y, 2.)) * .5; vec2 c = abs(fract(h) - .5); float hex = smoothstep(.38, .5, max(c.x, c.y));
        float a = f * 1.1 + hex * .16 + vFx.w * .8; vec3 col = vFx.rgb * a * (.8 + .4 * vnoise(vP * 5. + uTime)); gl_FragColor = vec4(col, a); }`,
    });
    this.dome = new Batch(this.scene, new THREE.SphereGeometry(1, 20, 12), glass, 32, false); this.dome.mesh.renderOrder = 4;
    const icy = new THREE.MeshPhysicalMaterial({ color: 0xa8e4ff, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.55, emissive: 0x1a5a80, emissiveIntensity: 0.6, flatShading: true });
    const cube = new Kit(); const iceS = { c: 0xffffff, r: 0.1, m: 0 };
    cube.box(1.1, 0.9, 1.2, iceS, { at: [0, 0.42, 0], top: [0.7, 0.7], ch: 0.16 }).box(0.5, 0.8, 0.5, iceS, { at: [0.45, 0.35, 0.2], rot: [0, 0, -0.5], top: [0.2, 0.2], ch: 0.08 }).box(0.45, 0.7, 0.45, iceS, { at: [-0.4, 0.3, -0.3], rot: [-0.4, 0, 0.5], top: [0.2, 0.2], ch: 0.08 }).box(0.4, 0.7, 0.4, iceS, { at: [-0.1, 0.35, 0.5], rot: [0.5, 0, 0.1], top: [0.2, 0.2], ch: 0.08 });
    this.ice = new Batch(this.scene, cube.build(false), icy, 24, true);
    this.bars = new Batch(this.scene, new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false,
      vertexShader: `attribute vec4 iFx; varying vec2 vUv; varying vec4 vFx; void main(){ vUv = uv; vFx = iFx; vec4 mv = viewMatrix * vec4(instanceMatrix[3].xyz, 1.); mv.xy += position.xy * vec2(iFx.z, iFx.w); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vFx; void main(){ vec2 px = vec2(.035 / vFx.z, .02 / vFx.w); float in_ = step(px.x * .5, vUv.x) * step(vUv.x, 1. - px.x * .5) * step(px.y * .7, vUv.y) * step(vUv.y, 1. - px.y * .7);
        vec3 c = vec3(.02); vec3 hp = mix(vec3(1., .16, .06), vec3(1., .62, .12), smoothstep(.2, .7, vFx.x)); if (vUv.x < vFx.x) c = hp * 1.25; if (vFx.y > 0. && vUv.y > .55) c = vUv.x < vFx.y ? vec3(.25, .75, 1.6) : c * .6;
        gl_FragColor = vec4(mix(vec3(0.), c, in_), .82); }`,
    }), 64, false); this.bars.mesh.renderOrder = 20;
    const blobMat = (color: string): THREE.ShaderMaterial => new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
      vertexShader: 'varying vec2 vUv; varying vec4 vFx; attribute vec4 iFx; void main(){ vUv = uv * 2. - 1.; vFx = iFx; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position,1.); }',
      fragmentShader: color,
    });
    const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    this.blobs = new Batch(this.scene, flat, blobMat('varying vec2 vUv; void main(){ float d = length(vUv); gl_FragColor = vec4(0.,0.,0., smoothstep(1., .1, d) * .55); }'), 64, false);
    this.marker = new Batch(this.scene, flat, blobMat('varying vec2 vUv; varying vec4 vFx; void main(){ vec2 a = abs(vUv); float m = max(a.x, a.y); float e = smoothstep(.86, .9, m) * smoothstep(1., .97, m) * step(.45, min(a.x, a.y)); gl_FragColor = vec4(vFx.rgb * (e * 2.4 + .22 * step(m, .86)), (e + .16) * vFx.w); }'), 8, false);

    this.rangeMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { uTime, uR: { value: 1 }, uMin: { value: 0 }, uA: { value: 0 }, uC: { value: new THREE.Color(0x4cd8ff) } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `uniform float uTime, uR, uMin, uA; uniform vec3 uC; varying vec2 p; void main(){ float d = length(p) * uR; if (d > uR) discard; float ang = atan(p.y, p.x);
        float edge = smoothstep(uR - .07, uR - .03, d); float tick = step(.5, fract(ang * 9.549 + uTime * .12)); float a = edge * (.5 + tick * .9) + pow(d / uR, 4.) * .13 + .025;
        if (uMin > 0.) { a += smoothstep(uMin - .05, uMin - .02, d) * step(d, uMin) * .8; if (d < uMin) a *= .6; } float sweep = fract(ang / 6.283 - uTime * .15); a += pow(sweep, 10.) * .12; gl_FragColor = vec4(uC * a * uA, a * uA); }`,
    }));
    this.rangeMesh.renderOrder = 3; this.scene.add(this.rangeMesh);
    this.setQuality('high');
  }

  // ------------------------------------------------------------------- setup

  setQuality(q: Quality): void {
    this.quality = q; this.low = 1; this.wait = 12;
    // Legs are most of a swarm's triangles, and their shadows are too thin to miss on a phone.
    for (const [k, b] of this.batches) if (k[0] === 'e' && k.endsWith('l')) b.mesh.castShadow = q === 'high';
    const set = { low: { ms: 0, sh: 1024, d: 0.4 }, medium: { ms: 2, sh: 2048, d: 0.7 }, high: { ms: 4, sh: 4096, d: 1 } }[q];
    this.fx.density = set.d;
    this.sun.shadow.mapSize.set(set.sh, set.sh); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.composer?.dispose();
    this.composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: set.ms }));
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.42, 0.5, 1);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime, uHurt: { value: 0 }, uPunch: { value: 0 }, uTint: { value: new THREE.Color(1, 1, 1) }, uAspect: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */ `uniform sampler2D tDiffuse; uniform float uTime, uHurt, uPunch, uAspect; uniform vec3 uTint; varying vec2 vUv;
        vec3 film(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
        void main(){
          vec2 p = vUv - .5; float d = dot(p, p);
          vec2 off = p * (d * .004 + uPunch * .012);
          vec3 c = vec3(texture2D(tDiffuse, vUv - off).r, texture2D(tDiffuse, vUv).g, texture2D(tDiffuse, vUv + off).b) * uTint * .86;
          // Half per-channel, half by brightness: glow keeps its colour instead of washing out to white.
          float l = max(dot(c, vec3(.2126, .7152, .0722)), 1e-4); vec3 byLuma = c / l * film(vec3(l)).r; byLuma = mix(byLuma, vec3(1.), clamp((max(max(byLuma.r, byLuma.g), byLuma.b) - 1.) * .35, 0., 1.)); 
          c = mix(film(c), clamp(byLuma, 0., 1.), .5);
          c = mix(c, c * c * (3. - 2. * c), .28);
          c = mix(vec3(dot(c, vec3(.3, .6, .1))), c, 1.12);
          c += vec3(-.006, .0, .014) * (1. - c);
          c *= 1. - smoothstep(.12, .62, d) * .55;
          c = mix(c, vec3(.75, .03, .01), uHurt * smoothstep(.08, .42, d) * .7);
          c = pow(max(c, 0.), vec3(1. / 2.2));
          c += (fract(sin(dot(vUv * 917. + uTime, vec2(12.9898, 78.233))) * 43758.5453) - .5) * .018;
          gl_FragColor = vec4(c, 1.);
        }`,
    });
    this.composer.addPass(this.grade);
    // Bright edges stay jagged until the picture has its final brightness, so they are smoothed here, last.
    if (q !== 'low') this.composer.addPass(q === 'high' ? new SMAAPass() : new FXAAPass());
    this.resize();
  }
  resize(): void {
    const w = innerWidth, h = innerHeight;
    const cap = { low: 1, medium: 1.35, high: 2 }[this.quality];
    // "High" on an ordinary screen draws more pixels than the screen has and shrinks the picture: thin lines stop breaking up.
    const want = this.quality === 'high' && w >= 900 ? Math.max(devicePixelRatio, Math.min(1.4, Math.sqrt(5e6 / (w * h)))) : devicePixelRatio;
    this.pixel = Math.min(want, w < 900 ? Math.min(cap, 1.5) : cap) * this.low;
    this.renderer.setPixelRatio(this.pixel); this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pixel); this.composer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 52 : 38; this.camera.updateProjectionMatrix();
  }

  /** Shows a run. Called for a new run and after a load. */
  load(g: Game): void {
    this.game = g; const w = (this.world = g.world), c = w.colors;
    if (this.terrain) { this.scene.remove(this.terrain.root); this.terrain.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); }); }
    this.towers.clear(); this.foes.clear(); this.corpses = []; this.later = []; this.fx.clear();
    this.scene.background = new THREE.Color(c.fog).multiplyScalar(0.55); this.scene.fog = new THREE.FogExp2(new THREE.Color(c.fog).multiplyScalar(0.75), 0.0105);
    this.scene.environment?.dispose(); this.scene.environment = makeEnvironment(this.renderer, c.sky, c.fill, c.sun, c.bounce); this.scene.environmentIntensity = 0.85;
    this.sun.color.setHex(c.sun); this.sun.intensity = w.sunI; this.hemi.color.setHex(c.fill); this.hemi.groundColor.setHex(c.bounce); this.hemi.intensity = w.fillI;
    this.fx.dust.setHex(c.dust); this.fx.setSun(new THREE.Color(c.sun).multiplyScalar(1.5).lerp(new THREE.Color(c.fill), 0.3));
    this.terrain = new Terrain(this.scene, w, this.renderer, this.quality === 'high' ? 2048 : 1024); this.terrain.rebuild(g.map);
    for (const t of g.st.towers) { this.vis(t.id).build = 1; if (t.type === 'drill') this.terrain.hideOre(t.x, t.z, true); }
    Object.assign(this.cam, { x: 3, z: -2, yaw: 0.55, dist: innerWidth < innerHeight ? 22 : innerHeight < 500 ? 21 : 17 }); Object.assign(this.shown, this.cam);
    this.showSectors(null, -1); this.setGhost(null); this.setRange(null);
  }

  /** Compiles every shader once so the first shot does not hitch. The driver works in parallel while the loading screen stays alive. */
  async warm(step: (done: number, all: number) => void = () => {}): Promise<void> {
    const g = this.game; if (!g) return;
    for (const id of Object.keys(TOWERS)) towerModel(id, 0).parts.forEach((p, i) => this.batch(`t${id}0${i}`, p.geo));
    for (const id of Object.keys(ENEMIES)) { const m = enemyModel(id); this.batch(`e${id}b`, m.body); if (m.limb) this.batch(`e${id}l`, m.limb); }
    this.fx.fireball(3, -50, 3, 0.1, 0.1, C.fire); this.fx.ring(3, -50, 3, 0, 1, 0.1, C.fire);
    // Shaders depend on the target they draw to, so compile for the one the composer uses.
    const all = [this.ghost, this.rangeMesh].map((o) => { const v = o.visible; o.visible = true; return () => { o.visible = v; }; });
    this.renderer.setRenderTarget(this.composer.readBuffer); const left = [...this.renderer.compile(this.scene, this.camera)] as THREE.Material[], total = left.length; this.renderer.setRenderTarget(null); for (const f of all) f();
    const busy = (m: THREE.Material): boolean => { const p = (this.renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }).currentProgram; return !!p && !p.isReady(); };
    for (;;) { const n = left.filter(busy).length; step(total - n, total); if (!n) return; await new Promise((r) => setTimeout(r, 16)); }
  }

  private batch(key: string, geo: THREE.BufferGeometry, mat: THREE.Material = this.mat): Batch {
    let b = this.batches.get(key);
    if (!b) { const limb = key[0] === 'e' && key.endsWith('l'); this.batches.set(key, (b = new Batch(this.scene, geo, mat, limb ? 192 : key[0] === 'e' ? 48 : 16))); if (limb) b.mesh.castShadow = this.quality === 'high'; }
    return b;
  }
  private vis(id: number): TowerVis {
    let v = this.towers.get(id);
    if (!v) this.towers.set(id, (v = { aim: Math.PI, kick: 0, spin: 0, spinV: 0, build: 0, flash: 0, arm: new THREE.Matrix4(), barrel: 0, next: 0 }));
    return v;
  }
  private ground(x: number, z: number): number { return this.game ? this.terrain.height(this.game.map, x, z) : 0; }
  private towerY(t: { x: number; z: number }): number { return cellHeight(this.game!.map.get(t.x, t.z)); }

  // ------------------------------------------------------------ pointer and ui

  pick(px: number, py: number): { x: number; z: number; cx: number; cz: number } | null {
    this.ray.setFromCamera(new THREE.Vector2((px / innerWidth) * 2 - 1, 1 - (py / innerHeight) * 2), this.camera);
    const { origin: o, direction: d } = this.ray.ray; if (d.y > -0.02) return null;
    let y = 0.2, x = 0, z = 0;
    for (let i = 0; i < 5; i++) { const t = (y - o.y) / d.y; x = o.x + d.x * t; z = o.z + d.z * t; y = Math.max(0, this.ground(x, z)); }
    return { x, z, cx: Math.round(x), cz: Math.round(z) };
  }
  /** World point to CSS pixels. */
  project(x: number, y: number, z: number): { x: number; y: number; behind: boolean } {
    this.v.set(x, y, z).project(this.camera);
    return { x: (this.v.x * 0.5 + 0.5) * innerWidth, y: (0.5 - this.v.y * 0.5) * innerHeight, behind: this.v.z > 1 };
  }
  setGhost(g: { type: string; x: number; z: number; ok: boolean } | null): void {
    this.ghost.visible = !!g; this.terrain.gridWant = g ? 1 : 0;
    if (!g) return;
    const key = g.type;
    if (key !== this.ghostKey) {
      this.ghost.clear(); this.ghostKey = key;
      const md = towerModel(g.type, 0); const by: Record<string, THREE.Object3D> = {};
      for (const p of md.parts) { const o = new THREE.Group(); o.position.set(...p.pivot); if (p.kind === 'pitch') o.rotation.x = md.pitch0; o.add(new THREE.Mesh(p.geo, this.ghostOk)); (p.kind === 'pitch' ? by.yaw! : p.kind === 'spin' ? by.pitch! : this.ghost).add(o); by[p.kind] = o; }
    }
    this.ghost.traverse((o) => { if (o instanceof THREE.Mesh) o.material = g.ok ? this.ghostOk : this.ghostBad; });
    this.ghost.position.set(g.x, Math.max(0, cellHeight(this.game!.map.get(g.x, g.z))), g.z);
  }
  grid(on: boolean): void { this.terrain.gridWant = on ? 1 : 0; }
  setRange(r: { x: number; z: number; r: number; min?: number; color?: number } | null): void {
    const u = (this.rangeMesh.material as THREE.ShaderMaterial).uniforms;
    this.rangeOn = r ? 1 : 0; if (!r) return;
    this.rangeMesh.position.set(r.x, Math.max(0, this.ground(r.x, r.z)) + 0.06, r.z); this.rangeR = r.r; u.uMin!.value = r.min ?? 0; u.uC!.value.setHex(r.color ?? 0x4cd8ff);
  }
  showSectors(o: SectorOption[] | null, active: number): void { this.terrain.showOptions(o, active); }
  addTrauma(n: number): void { this.trauma = Math.min(1, Math.max(this.trauma, n)); }
  private after(t: number, f: () => void): void { this.later.push({ t, f }); }

  // ------------------------------------------------------------------- frame

  frame(dt: number, alpha: number, simDt: number): void {
    uTime.value += simDt > 0 ? simDt : dt * 0.35;
    const g = this.game;
    for (const l of [...this.later]) { l.t -= simDt; if (l.t <= 0) { this.later.splice(this.later.indexOf(l), 1); l.f(); } }
    if (g) {
      for (const b of this.batches.values()) b.begin();
      this.ice.begin(); this.dome.begin(); this.bars.begin(); this.blobs.begin(); this.marker.begin();
      this.drawTowers(g, dt, simDt); this.drawFoes(g, alpha, dt, simDt); this.drawCorpses(simDt); this.drawShells(g, alpha);
      for (const b of this.batches.values()) b.end();
      this.ice.end(); this.dome.end(); this.bars.end(); this.blobs.end(); this.marker.end();
      this.terrain.update(dt, g.st.hp / g.st.maxHp, this.title);
      for (const p of this.terrain.vents) if (Math.random() < dt * 2.2 && Math.hypot(p.x - this.shown.x, p.z - this.shown.z) < this.shown.dist * 1.6 + 6) this.fx.smokeAt(p.x, p.y, p.z, rnd(-0.1, 0.2), 0.9, rnd(-0.1, 0.1), 3.4, 0.35, 1.5, 0.09, 0.07, 0.07, 0.3);
      if (g.st.hp < g.st.maxHp * 0.5 && Math.random() < dt * 9) this.fx.smokeAt(3 + rnd(-0.6, 0.6), 0.9, 3 + rnd(-0.6, 0.6), 0, 0.9, 0, 2.2, 0.3, 1.1, 0.06, 0.06, 0.065, 0.4);
    }
    const ru = (this.rangeMesh.material as THREE.ShaderMaterial).uniforms;
    ru.uA!.value += (this.rangeOn - ru.uA!.value) * Math.min(1, dt * 14); ru.uR!.value += (this.rangeR - ru.uR!.value) * Math.min(1, dt * 18);
    this.rangeMesh.scale.set(ru.uR!.value, 1, ru.uR!.value); this.rangeMesh.visible = ru.uA!.value > 0.01;
    this.ambient(dt);
    this.fx.update(simDt > 0 ? simDt : dt * 0.35);
    this.moveCamera(dt);
    this.grade.uniforms.uHurt!.value = this.flashes ? this.hurtT : this.hurtT * 0.35; this.grade.uniforms.uPunch!.value = this.punch * this.shake;
    this.hurtT = Math.max(0, this.hurtT - dt * 1.6); this.punch = Math.max(0, this.punch - dt * 3);
    this.renderer.info.reset();
    this.composer.render(dt);
    // Lower the resolution a step when the device cannot keep up.
    this.slow = dt > 0.024 && dt < 0.2 ? this.slow + 1 : Math.max(0, this.slow - 0.5);
    if (this.slow > 90 && this.low > 0.55) { if (this.calm < 10) this.wait = Math.min(300, this.wait * 2); this.low -= 0.15; this.slow = this.calm = 0; this.resize(); }
    // And back up once it copes again. Every failed try doubles the wait before the next one.
    this.calm = this.slow > 0 ? Math.min(this.calm, 10) : this.calm + dt;
    if (this.low < 1 && this.calm > this.wait) { this.low = Math.min(1, this.low + 0.15); this.calm = 0; this.resize(); }
  }

  private moveCamera(dt: number): void {
    const s = this.shown, c = this.cam, k = 1 - Math.exp(-12 * dt);
    if (this.title) { s.yaw += dt * 0.045; s.x = 3; s.z = 3; s.dist = innerWidth < innerHeight ? 13 : 9.5; s.pitch = 0.1; }
    else {
      s.x += (c.x - s.x) * k; s.z += (c.z - s.z) * k; s.dist += (c.dist - s.dist) * k; s.yaw += wrap(c.yaw - s.yaw) * k;
      const want = 0.72 + 0.32 * THREE.MathUtils.smoothstep(s.dist, 6, 24); s.pitch += (want - s.pitch) * k;
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.5);
    const sh = this.trauma ** 2 * this.shake * (s.dist / 17), t = performance.now() / 1000;
    const cp = Math.cos(s.pitch), y = this.title ? 1.75 : 0.3;
    this.camera.position.set(s.x + Math.sin(s.yaw) * cp * s.dist, y + Math.sin(s.pitch) * s.dist, s.z + Math.cos(s.yaw) * cp * s.dist);
    this.camera.lookAt(s.x, this.title && innerWidth > innerHeight ? y + 0.75 : y, s.z);
    if (this.title) { if (innerWidth > innerHeight) this.camera.translateX(-1.9); else this.camera.translateY(-1.5); }
    if (sh > 0) {
      this.camera.translateX((Math.sin(t * 61) + Math.sin(t * 97)) * 0.22 * sh); this.camera.translateY((Math.sin(t * 73) + Math.sin(t * 111)) * 0.22 * sh);
      this.camera.rotateZ(Math.sin(t * 83) * 0.018 * sh);
    }
    // The shadow box follows the view and snaps to its own texels, so edges do not crawl.
    const span = Math.min(34, 8 + s.dist * 0.95), sc = this.sun.shadow.camera, texel = (span * 2) / this.sun.shadow.mapSize.x;
    if (sc.right !== span) { Object.assign(sc, { left: -span, right: span, top: span, bottom: -span, near: 1, far: 90 }); sc.updateProjectionMatrix(); }
    const tx = Math.round(s.x / texel) * texel, tz = Math.round(s.z / texel) * texel;
    this.sun.target.position.set(tx, 0, tz); this.sun.position.set(tx + 17, 26, tz + 13);
  }

  private ambient(dt: number): void {
    const s = this.shown, id = this.world.id, R = s.dist * 0.9;
    const rate = id === 'ice' ? (this.game?.st.plan.blizzard && this.game.st.phase === 'wave' ? 170 : 26) : id === 'lava' ? 16 : 7;
    let n = rate * dt * this.fx.density; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
    while (n-- > 0) {
      const x = s.x + rnd(-R, R), z = s.z + rnd(-R, R);
      if (id === 'ice') { const f = this.game?.st.plan.blizzard && this.game.st.phase === 'wave' ? 3 : 0.8; this.fx.glowAt(x, rnd(1, 5), z, -f * rnd(1, 2), -0.5, f * rnd(0.3, 0.8), 0, rnd(2, 4), 0.045, 0.03, 0.8, 0.95, 1.1, 0, 0.05); }
      else if (id === 'lava') this.fx.glowAt(x, -0.4, z, rnd(-0.2, 0.2), rnd(0.3, 0.9), rnd(-0.2, 0.2), 0, rnd(2, 5), 0.05, 0.01, 2.6, 0.7, 0.12, 0, 0.1);
      else this.fx.glowAt(x, rnd(0.2, 3), z, rnd(-0.1, 0.1), rnd(-0.03, 0.06), rnd(-0.1, 0.1), 0, rnd(3, 6), 0.02, 0.02, 0.6, 0.6, 0.62, 0, 0.05);
    }
  }

  // ------------------------------------------------------------------ towers

  private drawTowers(g: Game, dt: number, simDt: number): void {
    const now = uTime.value;
    for (const t of g.st.towers) {
      const r = g.runs.get(t.id)!, v = this.vis(t.id), md = towerModel(t.type, t.level), y = this.towerY(t);
      v.build = Math.min(1, v.build + dt / 0.75); v.flash = Math.max(0, v.flash - dt * 2.2); v.kick = Math.max(0, v.kick - dt * (t.type === 'rail' ? 1.3 : t.type === 'mortar' ? 2.6 : 9));
      const wave = g.st.phase === 'wave';
      if (!wave && md.recoil) r.aim += Math.sin(now * 0.5 + t.id * 2) * dt * 0.12;
      v.aim += wrap(r.aim - v.aim) * (1 - Math.exp(-18 * dt));
      const want = t.type === 'gun' ? (r.active ? 14 + r.heat * 26 : 0) : t.type === 'drill' ? (wave ? 7 : 1) : t.type === 'post' ? 1 : t.type === 'cryo' ? (r.active ? 5 : 0.8) : t.type === 'well' ? (r.active ? 5 : 1.4) : 1.6;
      v.spinV += (want - v.spinV) * Math.min(1, simDt * (want > v.spinV ? 5 : 1.6)); if (r.jam <= 0) v.spin += v.spinV * simDt;
      const pop = v.build < 1 ? 1 : 1 + Math.sin(v.flash * Math.PI) * 0.09;
      const cut = v.build < 1 ? -(1 - v.build) - 0.001 : 0, fl = v.flash * 0.5 + (r.boost > 0 ? 0.1 + 0.08 * Math.sin(now * 18) : 0);
      this.a.compose(this.v.set(t.x, y, t.z), this.q.identity(), this.s.set(pop, pop, pop));
      let yaw = this.a, arm = this.a;
      md.parts.forEach((p, i) => {
        const b = this.batch(`t${t.type}${t.level}${i}`, p.geo);
        const [px, py, pz] = p.pivot;
        if (p.kind === 'base') b.add(this.a, fl, 0, 0, cut);
        else if (p.kind === 'free') { this.m.compose(this.v.set(px, py + (t.type === 'cryo' || t.type === 'well' ? Math.sin(now * 2 + t.id) * 0.015 : 0), pz), this.q.setFromAxisAngle(UP, v.spin), this.one).premultiply(this.a); b.add(this.m, fl, 0, 0, cut); }
        else if (p.kind === 'yaw') { yaw = this.b.compose(this.v.set(px, py, pz), this.q.setFromAxisAngle(UP, v.aim), this.one).premultiply(this.a); arm = yaw; b.add(yaw, fl, 0, 0, cut); }
        else if (p.kind === 'pitch') {
          this.c.compose(this.v.set(px, py, pz), this.q.setFromEuler(this.e.set(md.pitch0 - (t.type === 'mortar' ? 0 : r.aimPitch), 0, 0)), this.one).premultiply(yaw);
          const k = t.type === 'rail' || t.type === 'mortar' ? v.kick * v.kick : v.kick;
          this.c.multiply(this.m.makeTranslation(0, 0, -md.recoil * k)); arm = this.c;
          b.add(this.c, fl, 0, t.type === 'laser' && r.active ? r.heat * 0.3 : 0, cut); v.arm.copy(this.c);
        } else { this.m.compose(this.v.set(px, py, pz), this.q.setFromEuler(this.e.set(0, 0, v.spin)), this.one).premultiply(arm); b.add(this.m, fl, 0, Math.max(0, r.heat - 0.45) * 0.55, cut); }
      });
      if (md.parts.every((p) => p.kind !== 'pitch')) v.arm.copy(this.a);
      if (simDt > 0) this.towerFx(g, t, r, v, y, simDt);
      if (r.jam > 0) { this.dome.add(this.m.compose(this.v.set(t.x, y + 0.45, t.z), this.q.identity(), this.s.setScalar(0.62)), 1.2, 0.85, 0.15, 0.12); if (Math.random() < dt * 14) this.fx.sparks(t.x + rnd(-0.3, 0.3), y + rnd(0.3, 0.9), t.z + rnd(-0.3, 0.3), 3, 1.2, C.yellow); }
    }
    for (const id of this.towers.keys()) if (!g.runs.has(id)) this.towers.delete(id);
    for (const r of g.runs.values()) for (const d of r.drones) {
      if (d.dive > 0) continue;
      this.m.compose(this.v.set(d.x, d.y, d.z), this.q.setFromEuler(this.e.set(d.vz * 0.06, Math.atan2(d.vx, d.vz), -d.vx * 0.06, 'YXZ')), this.s.setScalar(1.25));
      this.batch('drone', drone()).add(this.m);
      if (simDt > 0 && Math.random() < 0.4) this.fx.glowAt(d.x, d.y, d.z, 0, 0, 0, 0, 0.25, 0.09, 0.01, 0.4, 1.4, 0.3, 0);
    }
  }

  private muzzle(r: TowerRun, i = 0): THREE.Vector3 {
    const v = this.vis(r.t.id), list = towerModel(r.t.type, r.t.level).muzzles, m = list[i % list.length]!;
    return new THREE.Vector3(...m).applyMatrix4(v.arm);
  }

  /** Effects that run for as long as a tower works. */
  private towerFx(g: Game, t: Tower, r: TowerRun, v: TowerVis, y: number, dt: number): void {
    const now = uTime.value;
    if (r.boost > 0 && Math.random() < dt * 20) this.fx.glowAt(t.x + rnd(-0.4, 0.4), y + 0.1, t.z + rnd(-0.4, 0.4), 0, 2, 0, 0, 0.5, 0.07, 0.01, 2.4, 1.6, 0.4, 1);
    if (t.type === 'flamer' && r.active && r.jam <= 0) {
      const n = Math.min(6, Math.max(1, Math.round(150 * dt * this.fx.density))), blue = t.specs.includes('b'), R = g.statsOf(t).range;
      const count = towerModel(t.type, t.level).muzzles.length;
      for (let i = 0; i < n; i++) {
        const p = this.muzzle(r, i % count), a = v.aim + rnd(-0.2, 0.2), sp = R * rnd(2.6, 3.6);
        this.fx.glowAt(p.x, p.y, p.z, Math.sin(a) * sp, rnd(-1.3, 0.1), Math.cos(a) * sp, 1.6, rnd(0.35, 0.6), 0.1, rnd(0.6, 1), blue ? 0.35 : 1.5, blue ? 0.7 : 0.55, blue ? 2 : 0.12, 2, 2.3);
      }
      if (Math.random() < dt * 14) { const a = v.aim; this.fx.smokeAt(t.x + Math.sin(a) * R * 0.8, 0.6, t.z + Math.cos(a) * R * 0.8, Math.sin(a), 1, Math.cos(a), 1.2, 0.3, 0.9, 0.07, 0.06, 0.06); }
      if (now > v.next) { v.next = now + 0.1; const p = this.muzzle(r); this.fx.light(p.x + Math.sin(v.aim), 0.8, p.z + Math.cos(v.aim), blue ? C.cyan : C.fire, 7, 0.16); }
    }
    if (t.type === 'laser' && r.active && r.jam <= 0) {
      const p = this.muzzle(r); let from: { x: number; y: number; z: number } = p;
      const many = t.specs.includes('a'); const main = g.enemies.find((e) => e.id === r.target);
      const beam = (e: Enemy, w: number): void => {
        const q = { x: e.x, y: e.y + 0.28, z: e.z };
        this.fx.beam(from, q, w * (0.1 + r.heat * 0.14), dt * 1.6 + 0.017, C.laser, 1.2 + r.heat * 1.8, 2);
        if (Math.random() < dt * 40) this.fx.sparks(q.x, q.y, q.z, 2, 2 + r.heat * 2, C.fire, 0.8, 0.03);
        this.fx.glowAt(q.x, q.y, q.z, 0, 0, 0, 0, 0.06, 0.35 + r.heat * 0.5, 0.2, 2, 0.4, 0.5, 0);
      };
      if (main) {
        beam(main, 1); if (Math.random() < dt * 5) this.fx.burnMark(main.x, this.ground(main.x, main.z) + 0.03, main.z, 0.16, 1, 5);
        if (many) { from = { x: main.x, y: main.y + 0.28, z: main.z }; g.near(t.x, t.z, g.statsOf(t).range).filter((e) => e !== main).slice(0, 2).forEach((e) => beam(e, 0.6)); }
        if (now > v.next) { v.next = now + 0.12; this.fx.light(main.x, main.y + 0.6, main.z, C.laser, 3 + r.heat * 6, 0.2); }
      }
    }
    if (t.type === 'rail' && r.cd > 0 && r.cd < 0.7 && r.active) { const p = this.muzzle(r); if (Math.random() < dt * 60) { const a = rnd(0, 6.28); this.fx.glowAt(p.x + Math.cos(a) * 0.5, p.y + rnd(-0.4, 0.4), p.z + Math.sin(a) * 0.5, -Math.cos(a) * 1.8, 0, -Math.sin(a) * 1.8, 0, 0.26, 0.05, 0.02, 0.6, 1.8, 2.8, 1); } }
    if (t.type === 'tesla' && Math.random() < dt * (r.active ? 5 : 1.2)) { const p = this.muzzle(r), a = rnd(0, 6.28); this.fx.lightning([p, { x: t.x + Math.cos(a) * 0.35, y: y + 0.85, z: t.z + Math.sin(a) * 0.35 }], 0.03, C.volt, 1.6, 0.12); }
    if (t.type === 'cryo' && Math.random() < dt * 6) this.fx.smokeAt(t.x + rnd(-0.2, 0.2), y + 0.7, t.z + rnd(-0.2, 0.2), rnd(-0.3, 0.3), -0.35, rnd(-0.3, 0.3), 1.3, 0.12, 0.45, 0.55, 0.75, 0.9);
    if (t.type === 'drill') { if (Math.random() < dt * 7) this.fx.puff(t.x, y + 0.1, t.z, 1, 0.22, this.fx.dust, 0.9, 0.5); if (Math.random() < dt * 5) this.fx.sparks(t.x, y + 0.12, t.z, 2, 1.6, C.gun); }
    if (t.type === 'well' && Math.random() < dt * 14) { const a = rnd(0, 6.28); this.fx.glowAt(t.x + Math.cos(a) * 0.7, y + 0.74, t.z + Math.sin(a) * 0.7, -Math.cos(a) * 1.7, rnd(-0.2, 0.2), -Math.sin(a) * 1.7, 0, 0.36, 0.05, 0.01, 1.4, 0.5, 2.6, 1); }
  }

  // ------------------------------------------------------------------ enemies

  private drawFoes(g: Game, alpha: number, dt: number, simDt: number): void {
    const now = uTime.value;
    for (const e of g.enemies) {
      let v = this.foes.get(e.id);
      if (!v) this.foes.set(e.id, (v = { heading: e.heading, seen: 0, next: 0 }));
      v.heading += wrap(e.heading - v.heading) * (1 - Math.exp(-12 * dt)); v.seen = now;
      const x = e.px + (e.x - e.px) * alpha, z = e.pz + (e.z - e.pz) * alpha, y = e.py + (e.y - e.py) * alpha;
      let sink = 0;
      if (e.hidden > 0) { sink = Math.min(1, Math.min(e.hidden * 2.5, (2.4 - e.hidden) * 3)) * 1.3; if (simDt > 0 && Math.random() < dt * 40) this.fx.puff(x, 0.1, z, 1, 0.5, this.fx.dust, 1, 1); }
      const def = ENEMIES[e.kind]!, scale = e.elite ? 1.32 : 1, tFlash = Math.max(0, 1 - (g.time - e.lastHit) * 8) * (e.boss ? 0.3 : 0.55);
      const frost = e.freeze > 0 ? 1 : (e.chill / 100) * 0.65, cut = e.age < 0.45 ? (1 - e.age / 0.45) * 0.75 : 0;
      this.foe(e.kind, x, y - sink, z, v.heading, 0, scale, e.s, tFlash, frost, e.burnT > 0 ? 1 : 0, cut, e.freeze > 0 || e.stun > 0, g, e);
      if (e.hidden > 0) continue;
      const w = def.size, top = y + enemyModel(e.kind).height * scale;
      if (e.freeze > 0 && !e.boss) this.ice.add(this.m.compose(this.v.set(x, y - 0.03, z), this.q.setFromAxisAngle(UP, e.id), this.s.setScalar(w * 1.25 * scale)));
      if (e.shield > 0) this.dome.add(this.m.compose(this.v.set(x, y + enemyModel(e.kind).height * 0.45, z), this.q.identity(), this.s.setScalar(enemyModel(e.kind).height * (e.boss ? 0.75 : 0.72) * scale + 0.12)), 0.2, 0.75, 1.9, Math.max(0, 0.4 - (g.time - e.lastHit) * 3));
      if (!e.boss && (e.hp < e.maxHp || e.shield > 0)) this.bars.add(this.m.makeTranslation(x, top + 0.16, z), e.hp / e.maxHp, e.maxShield > 0 ? e.shield / e.maxShield : 0, 0.3 + w * 0.6, 0.075);
      const bs = w * 2.5 * scale; this.blobs.add(this.m.compose(this.v.set(x, 0.03, z), this.q.identity(), this.s.set(bs, 1, bs)));
      if (e.elite) this.marker.add(this.m.compose(this.v.set(x, 0.05, z), this.q.setFromAxisAngle(UP, now * 1.5), this.s.set(bs, 1, bs)), 1, 0.35, 0.1, 0.9);
      if (simDt <= 0) continue;
      if (e.burnT > 0 && Math.random() < dt * 16) this.fx.glowAt(x + rnd(-w, w) * 0.5, y + rnd(0.1, 0.4), z + rnd(-w, w) * 0.5, 0, rnd(0.6, 1.4), 0, 0.5, rnd(0.3, 0.55), w * 0.7, 0.1, 1.5, 0.5, 0.1, 2, 0.6);
      if (e.shock > 0 && Math.random() < dt * 7) this.fx.beam({ x: x + rnd(-w, w), y: y + rnd(0.1, 0.5), z: z + rnd(-w, w) }, { x: x + rnd(-w, w), y: y + rnd(0.1, 0.5), z: z + rnd(-w, w) }, 0.05, 0.1, C.volt, 2);
      if (e.chill > 30 && Math.random() < dt * 5) this.fx.smokeAt(x, y + 0.3, z, rnd(-0.2, 0.2), -0.2, rnd(-0.2, 0.2), 0.8, 0.1, 0.35, 0.6, 0.8, 0.95);
      if (e.rush > 0 && Math.random() < dt * 24) { this.fx.puff(x, 0.08, z, 1, 0.22, this.fx.dust, 0.7, 0.4); if (e.boss) this.fx.glowAt(x - Math.sin(v.heading) * 0.7, 0.56, z - Math.cos(v.heading) * 0.7, rnd(-1, 1), 0.4, rnd(-1, 1), 0, 0.4, 0.5, 0.1, 1.8, 0.5, 0.08, 2); }
      if (e.boss && e.hp < e.maxHp * 0.5 && Math.random() < dt * 8) this.fx.smokeAt(x + rnd(-0.3, 0.3), top * 0.7 + y, z + rnd(-0.3, 0.3), 0, 1, 0, 1.6, 0.25, 0.8, 0.07, 0.065, 0.065, 0.5);
    }
    if (this.foes.size > 400) for (const [id, v] of this.foes) if (now - v.seen > 2) this.foes.delete(id);
  }

  /** Draws one machine: body, moving limbs, spinning part and tail segments. */
  private foe(kind: string, x: number, y: number, z: number, heading: number, roll: number, scale: number, walk: number, fl: number, frost: number, heat: number, cut: number, still: boolean, g?: Game, e?: Enemy): void {
    const md = enemyModel(kind), now = uTime.value, ph = walk * md.stride * Math.PI * 2;
    const flying = md.limbKind !== 'leg';
    const bob = still ? 0 : flying ? Math.sin(now * 3 + x * 3) * md.bob : Math.abs(Math.sin(ph)) * md.bob;
    const lean = flying ? 0.12 : Math.sin(ph) * 0.025;
    this.a.compose(this.v.set(x, y + bob, z), this.q.setFromEuler(this.e.set(flying ? lean : 0, heading, roll + (flying ? 0 : lean), 'YXZ')), this.s.setScalar(scale));
    this.batch(`e${kind}b`, md.body).add(this.a, fl, frost, heat, cut);
    if (md.limb) {
      const b = this.batch(`e${kind}l`, md.limb);
      for (const l of md.limbs) {
        if (md.limbKind === 'leg') { const p = ph + l.phase; this.e.set(0, l.yaw + Math.sin(p) * 0.36 * l.side, Math.max(0, Math.cos(p)) * 0.34, 'YXZ'); }
        else if (md.limbKind === 'wing') this.e.set(0, l.yaw, still ? -0.3 : Math.sin(now * 62 + l.phase + x) * 0.55 + 0.12, 'YXZ');
        else this.e.set(0, now * 26 + l.phase, 0, 'YXZ');
        this.m.compose(this.v.set(...l.at), this.q.setFromEuler(this.e), this.one).premultiply(this.a);
        b.add(this.m, fl, frost, heat, cut);
      }
    }
    if (md.spin) {
      this.m.compose(this.v.set(...md.spin.at), this.q.setFromEuler(this.e.set(md.spin.tilt ?? 0, still ? 0 : md.spin.tilt ? 0 : now * md.spin.speed, 0, 'YXZ')), this.one);
      if (md.spin.tilt) this.m.multiply(this.c.makeRotationY(now * md.spin.speed));
      this.batch(`e${kind}s`, md.spin.geo).add(this.m.premultiply(this.a), fl, frost, heat, cut);
    }
    if (md.segment && g && e) {
      const r = g.map.routes[e.route]!, o = { x: 0, z: 0, heading: 0 };
      for (let i = 1; i <= 5; i++) {
        if (e.s - i * 0.4 < 0) break;
        r.at(e.s - i * 0.4, 0, o); const k = 1 - i * 0.09;
        this.m.compose(this.v.set(o.x, y + Math.sin(ph * 0.5 - i * 0.9) * 0.05, o.z), this.q.setFromAxisAngle(UP, o.heading), this.s.setScalar(k));
        this.batch(`e${kind}g`, md.segment).add(this.m, fl, frost, heat, cut);
      }
    }
  }

  private drawCorpses(dt: number): void {
    for (const c of this.corpses) {
      c.t += dt; const k = c.t / c.dur;
      c.x += c.vx * dt; c.z += c.vz * dt; c.vy -= 7 * dt; c.y = Math.max(0, c.y + c.vy * dt); if (c.y === 0) { c.vx *= 0.9; c.vz *= 0.9; c.vy = Math.abs(c.vy) * 0.2; }
      c.roll += (c.boss ? 0.25 : 2.4) * dt * Math.max(0, 1 - k * 1.4);
      this.foe(c.kind, c.x, c.y, c.z, c.heading, c.roll, c.scale, c.walk, Math.max(0, 0.7 - c.t * 7), c.frozen ? 1 : 0, c.frozen ? 0 : 0.7, Math.max(0.001, k), true);
    }
    this.corpses = this.corpses.filter((c) => c.t < c.dur);
  }

  private drawShells(g: Game, alpha: number): void {
    for (const s of g.shells) {
      const t = Math.min(1, (s.t + alpha / 30) / s.dur), y0 = s.y0 + (s.kind === 'shell' ? this.towerY(s.src.t) : 0);
      const at = (k: number): THREE.Vector3 => new THREE.Vector3(s.x0 + (s.x1 - s.x0) * k, y0 * (1 - k) + 4 * s.arc * k * (1 - k), s.z0 + (s.z1 - s.z0) * k);
      const p = at(t), d = at(Math.min(1, t + 0.02)).sub(at(Math.max(0, t - 0.02))).normalize(), size = s.kind === 'shell' ? 1 : 0.6;
      this.m.compose(p, this.q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d), this.s.setScalar(size));
      this.batch('shell', shellModel()).add(this.m);
      if (Math.random() < 0.7) this.fx.smokeAt(p.x, p.y, p.z, 0, 0.1, 0, 0.7, 0.08 * size, 0.3 * size, 0.32, 0.31, 0.3);
      this.fx.glowAt(p.x - d.x * 0.12, p.y - d.y * 0.12, p.z - d.z * 0.12, 0, 0, 0, 0, 0.12, 0.2 * size, 0.04, 2, 0.8, 0.2, 0);
    }
    for (const f of g.fires) if (Math.random() < 0.35) this.fx.glowAt(f.x + rnd(-f.r, f.r) * 0.7, 0.05, f.z + rnd(-f.r, f.r) * 0.7, 0, rnd(0.5, 1.2), 0, 0.3, rnd(0.4, 0.7), 0.35, 0.08, 1.4, 0.45, 0.08, 2, 0.6);
  }

  // ------------------------------------------------------------------- events

  handle(ev: GameEvent): void {
    const f = this.fx;
    switch (ev.t) {
      case 'shot': {
        const v = this.vis(ev.tower.t.id), p = this.muzzle(ev.tower), to = { x: ev.x + rnd(-0.08, 0.08), y: ev.y + rnd(-0.05, 0.1), z: ev.z + rnd(-0.08, 0.08) };
        v.kick = 1; const big = 1 + ev.tower.t.level * 0.22;
        f.beam(p, to, 0.075 * big, 0.075, C.gun, 2.6, 1);
        const dx = Math.sin(v.aim), dz = Math.cos(v.aim);
        f.beam(p, { x: p.x + dx * 0.34 * big, y: p.y, z: p.z + dz * 0.34 * big }, 0.24 * big, 0.05, C.gun, 2.4);
        f.glowAt(p.x + dx * 0.08, p.y, p.z + dz * 0.08, 0, 0, 0, 0, 0.055, 0.42 * big, 0.2, 2.6, 1.5, 0.5, 0);
        if (Math.random() < 0.3) f.light(p.x + dx * 0.2, p.y + 0.15, p.z + dz * 0.2, C.gun, 4 * big, 0.08);
        if (Math.random() < 0.5) f.smokeAt(p.x, p.y, p.z, dx * 0.5, 0.5, dz * 0.5, 0.6, 0.06, 0.28, 0.35, 0.34, 0.33);
        f.chunk(p.x - dx * 0.35, p.y + 0.02, p.z - dz * 0.35, dz * rnd(1, 1.8) + dx * 0.2, rnd(1.4, 2.4), -dx * rnd(1, 1.8), 0.032, 0, 1.1);
        break;
      }
      case 'launch': {
        const v = this.vis(ev.tower.t.id), p = this.muzzle(ev.tower, ev.tower.shots); v.kick = 1;
        ev.shell.x0 = p.x; ev.shell.z0 = p.z; ev.shell.y0 = Math.max(0.2, p.y - this.towerY(ev.tower.t));
        f.glowAt(p.x, p.y, p.z, 0, 0.6, 0, 0, 0.11, 1.05, 0.3, 2.6, 1.2, 0.35, 0); f.sparks(p.x, p.y, p.z, 9, 2.6, C.gun, 1.6); f.light(p.x, p.y + 0.3, p.z, C.gun, 14, 0.16);
        const s = 1.4; for (let i = 0; i < 6; i++) f.smokeAt(p.x, p.y, p.z, Math.sin(v.aim) * rnd(0.3, 1.4) * s + rnd(-0.4, 0.4), rnd(0.6, 2) * s, Math.cos(v.aim) * rnd(0.3, 1.4) * s + rnd(-0.4, 0.4), rnd(0.7, 1.3), 0.14, rnd(0.5, 0.85), 0.42, 0.4, 0.38, 3);
        f.ring(ev.tower.t.x, this.towerY(ev.tower.t) + 0.05, ev.tower.t.z, 0.3, 0.95, 0.35, this.fx.dust, 0.35); break;
      }
      case 'nova': {
        const t = ev.tower.t, y = this.towerY(t); this.vis(t.id).flash = 0.35;
        f.ring(t.x, 0.09, t.z, 0.3, ev.r, 0.75, C.ice, 1.15, 1); f.ring(t.x, y + 0.12, t.z, 0.2, ev.r * 1.02, 0.42, C.ice, 1.2, 0); f.light(t.x, y + 1.1, t.z, C.ice, 11, 0.4);
        const p = this.muzzle(ev.tower); f.glowAt(p.x, p.y, p.z, 0, 0, 0, 0, 0.24, 1.2, 0.2, 0.8, 1.9, 2.8, 0);
        for (let i = 0; i < 16 * f.density; i++) { const a = rnd(0, 6.28), s = ev.r * rnd(1.6, 2.6); f.smokeAt(t.x, 0.25, t.z, Math.cos(a) * s, rnd(0, 0.4), Math.sin(a) * s, rnd(0.6, 1), 0.2, rnd(0.5, 0.8), 0.5, 0.74, 0.92, 2.4); if (i % 2) f.glowAt(t.x, y + 0.6, t.z, Math.cos(a) * s * 1.2, rnd(0.2, 1.2), Math.sin(a) * s * 1.2, -2.4, 0.7, 0.05, 0.02, 1.2, 2.1, 2.8, 1, 1.6); } break;
      }
      case 'chain': {
        const pts = ev.points.map((p) => ({ ...p })); if (ev.tower.t.type === 'tesla' && pts.length > 1 && Math.hypot(pts[0]!.x - ev.tower.t.x, pts[0]!.z - ev.tower.t.z) < 0.1) { const m = this.muzzle(ev.tower); pts[0] = { x: m.x, y: m.y, z: m.z }; this.vis(ev.tower.t.id).flash = 0.4; f.glowAt(m.x, m.y, m.z, 0, 0, 0, 0, 0.16, ev.big ? 2 : 1, 0.2, 1.1, 1.3, 2.8, 0); f.light(m.x, m.y + 0.3, m.z, C.volt, ev.big ? 26 : 12, 0.24); }
        f.lightning(pts, ev.big ? 0.17 : 0.085, C.volt, ev.big ? 3.4 : 2.4, ev.big ? 0.32 : 0.2);
        for (const p of pts.slice(1)) { f.sparks(p.x, p.y, p.z, ev.big ? 9 : 4, 2.2, C.volt, 0.8, 0.028, 0.35, 3); f.glowAt(p.x, p.y, p.z, 0, 0, 0, 0, 0.13, ev.big ? 1 : 0.55, 0.1, 0.9, 1.1, 2.6, 0); }
        if (ev.big) this.addTrauma(0.22); break;
      }
      case 'rail': {
        const v = this.vis(ev.tower.t.id), p = this.muzzle(ev.tower), end = { x: ev.x, y: 0.35, z: ev.z }; v.kick = 1;
        f.beam(p, end, 0.2, 0.13, C.white, 3.2); f.beam(p, end, 0.34, 0.9, C.cyan, 1.3, 3, 2.4);
        const L = Math.hypot(end.x - p.x, end.z - p.z), dx = (end.x - p.x) / L, dz = (end.z - p.z) / L, dy = (end.y - p.y) / L;
        for (let d = 0.3; d < L; d += 0.22 / f.density) { const a = d * 5; f.glowAt(p.x + dx * d + dz * Math.cos(a) * 0.12, p.y + dy * d + Math.sin(a) * 0.12, p.z + dz * d - dx * Math.cos(a) * 0.12, dz * Math.cos(a) * 0.5, Math.sin(a) * 0.5, -dx * Math.cos(a) * 0.5, 0, rnd(0.35, 0.7), 0.055, 0.015, 0.7, 1.8, 2.8, 0, 2); }
        f.glowAt(p.x, p.y, p.z, 0, 0, 0, 0, 0.15, 1.7, 0.3, 1.4, 2.4, 3, 0); f.light(p.x, p.y + 0.3, p.z, C.cyan, 30, 0.25); f.sparks(p.x, p.y, p.z, 14, 4, C.cyan); f.puff(p.x, p.y, p.z, 4, 0.35, C.steam, 0.8, 0.9);
        this.addTrauma(0.26); this.punch = Math.max(this.punch, 0.35); break;
      }
      case 'pull': {
        const t = ev.tower.t; this.vis(t.id).flash = 0.8; f.ring(t.x, 0.1, t.z, ev.r, ev.r * 0.9, 0.8, C.violet, 1.5, 3); f.ring(t.x, 0.12, t.z, ev.r, 0.2, 0.5, C.violet, 1.3, 0); f.light(t.x, 1.2, t.z, C.violet, 20, 0.5);
        for (let i = 0; i < 34 * f.density; i++) { const a = rnd(0, 6.28), d = ev.r * rnd(0.6, 1); f.glowAt(t.x + Math.cos(a) * d, rnd(0.1, 0.7), t.z + Math.sin(a) * d, -Math.cos(a) * d * 2.4 - Math.sin(a) * 2, 0.8, -Math.sin(a) * d * 2.4 + Math.cos(a) * 2, 0, 0.42, 0.06, 0.02, 1.5, 0.6, 2.8, 1); } break;
      }
      case 'drone': f.beam(ev, { x: ev.tx, y: ev.ty, z: ev.tz }, 0.05, 0.08, C.green, 2.4, 1); f.glowAt(ev.x, ev.y, ev.z, 0, 0, 0, 0, 0.06, 0.24, 0.1, 1, 2.4, 0.7, 0); break;
      case 'boom': this.boom(ev); break;
      case 'react': this.react(ev); break;
      case 'hit': {
        const e = ev.enemy, y = e.y + enemyModel(e.kind).height * 0.5;
        if (ev.shielded) { f.glowAt(e.x, y, e.z, 0, 0, 0, 0, 0.1, 0.5, 0.2, 0.5, 1.4, 2.4, 0); if (Math.random() < 0.4) f.sparks(e.x, y, e.z, 2, 2, C.cyan); break; }
        if (ev.type === 'kinetic') { f.sparks(e.x, y, e.z, ev.heavy ? 12 : 3, ev.heavy ? 4.5 : 2.4, C.gun, 0.6, 0.026, 0.35); if (ev.heavy) for (let i = 0; i < 3; i++) f.chunk(e.x, y, e.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.05, 1, 1); } break;
      }
      case 'death': this.death(ev.enemy); break;
      case 'spawn': { const e = ev.enemy; if (e.s < 0.5) { f.glowAt(e.x, e.y + 0.4, e.z, 0, 0, 0, 0, 0.3, 1.2, 0.2, 2, 0.3, 0.12, 0); f.sparks(e.x, e.y + 0.3, e.z, 5, 1.8, C.red); if (e.boss) { this.addTrauma(0.8); f.ring(e.x, 0.1, e.z, 0.3, 4.5, 1.1, C.red, 1.4); f.puff(e.x, 0.2, e.z, 16, 1, f.dust, 2, 2); f.light(e.x, 1.5, e.z, C.red, 40, 1); } } break; }
      case 'leak': {
        const e = ev.enemy; this.addTrauma(0.35 + ev.amount * 0.05); this.hurtT = 1; this.hooks.hurt(ev.amount);
        f.fireball(e.x, 0.6, e.z, 0.7, 0.8, C.fire); f.sparks(e.x, 0.6, e.z, 26, 5, C.fire); f.ring(3, 0.2, 3, 1, 3.4, 0.6, C.red, 1.6); f.light(3, 2, 3, C.red, 40, 0.6); f.puff(e.x, 0.4, e.z, 8, 0.7, C.soot, 1.8, 1.2); break;
      }
      case 'jam': { const t = ev.tower.t, y = this.towerY(t); if (ev.from) f.lightning([ev.from, { x: t.x, y: y + 0.6, z: t.z }], 0.09, C.yellow, 2.2, 0.35); f.sparks(t.x, y + 0.6, t.z, 14, 2.6, C.yellow); f.ring(t.x, y + 0.08, t.z, 0.2, 0.9, 0.5, C.yellow, 1.2); break; }
      case 'shield': f.ring(ev.enemy.x, 0.15, ev.enemy.z, 0.2, 1.9, 0.6, C.cyan, 1.5); f.light(ev.enemy.x, 1, ev.enemy.z, C.cyan, 10, 0.4); break;
      case 'heal': f.ring(ev.enemy.x, 0.12, ev.enemy.z, 0.2, 1.9, 0.6, C.green, 0.3); for (let i = 0; i < 8; i++) f.glowAt(ev.enemy.x + rnd(-1.2, 1.2), 0.2, ev.enemy.z + rnd(-1.2, 1.2), 0, 1, 0, 0, 0.7, 0.09, 0.02, 0.5, 2.2, 0.8, 0); break;
      case 'freeze': f.glowAt(ev.enemy.x, ev.enemy.y + 0.3, ev.enemy.z, 0, 0, 0, 0, 0.25, 0.9, 0.3, 0.8, 1.8, 2.6, 0); f.sparks(ev.enemy.x, ev.enemy.y + 0.3, ev.enemy.z, 8, 1.8, C.ice, 1); break;
      case 'thaw': f.sparks(ev.enemy.x, ev.enemy.y + 0.3, ev.enemy.z, 8, 2, C.ice, 0.6); break;
      case 'burrow': f.puff(ev.enemy.x, 0.2, ev.enemy.z, 16, 0.9, f.dust, 1.6, 2); f.burnMark(ev.enemy.x, 0.03, ev.enemy.z, 0.9, 0, 9); this.addTrauma(0.4); for (let i = 0; i < 9; i++) f.chunk(ev.enemy.x, 0.2, ev.enemy.z, rnd(-3, 3), rnd(2, 5), rnd(-3, 3), 0.08, 1); break;
      case 'charge': case 'bossphase': { const e = ev.enemy; this.addTrauma(0.75); this.punch = 1; f.ring(e.x, 0.12, e.z, 0.4, 5, 0.9, C.red, 2); f.ring(e.x, 0.14, e.z, 0.4, 3, 0.5, C.yellow, 1.5); f.sparks(e.x, 1, e.z, 40, 6, C.fire); f.light(e.x, 1.6, e.z, C.red, 50, 0.8); break; }
      case 'warn': f.ring(ev.x, 0.1, ev.z, ev.r, ev.r, ev.time, ev.kind === 'strike' ? C.cyan : C.fire, 1.3, 2); break;
      case 'ability': {
        if (ev.id === 'strike') { this.after(0.78, () => { f.beam({ x: ev.x + 3, y: 26, z: ev.z - 2 }, { x: ev.x, y: 0, z: ev.z }, 0.9, 0.3, C.white, 3); f.beam({ x: ev.x + 3, y: 26, z: ev.z - 2 }, { x: ev.x, y: 0, z: ev.z }, 2, 0.7, C.cyan, 1.4, 3); }); }
        else { const col = ev.id === 'stasis' ? C.volt : C.yellow; f.ring(ev.x, 0.12, ev.z, 0.2, ev.r, 0.7, col, 2); f.ring(ev.x, 0.1, ev.z, ev.r, ev.r, ev.id === 'stasis' ? 3.6 : 1.4, col, 1.1, 3); f.light(ev.x, 2, ev.z, col, 40, 0.8); this.addTrauma(0.35); for (let i = 0; i < 40; i++) { const a = rnd(0, 6.28), d = rnd(0.2, ev.r); f.glowAt(ev.x + Math.cos(a) * d, 0.1, ev.z + Math.sin(a) * d, 0, rnd(1, 3), 0, 0, 0.8, 0.06, 0.02, col.r * 3, col.g * 3, col.b * 3, 1); } }
        break;
      }
      case 'build': { const t = ev.tower, y = this.towerY(t); this.vis(t.id).build = 0; if (t.type === 'drill') this.terrain.hideOre(t.x, t.z, true); f.ring(t.x, y + 0.06, t.z, 0.2, 1, 0.5, C.cyan, 1.4); f.puff(t.x, y + 0.05, t.z, 7, 0.45, f.dust, 1, 1.1); f.light(t.x, y + 1, t.z, C.cyan, 9, 0.6); this.addTrauma(0.12); break; }
      case 'upgrade': case 'spec': {
        const t = ev.tower, y = this.towerY(t), big = ev.t === 'spec', col = new THREE.Color(TOWERS[t.type]!.color); this.vis(t.id).flash = 1;
        f.ring(t.x, y + 0.08, t.z, 0.2, big ? 1.8 : 1.15, 0.6, col, 1.8); f.sparks(t.x, y + 0.5, t.z, big ? 34 : 16, big ? 4 : 2.8, col, 1.4); f.light(t.x, y + 1.2, t.z, col, big ? 28 : 14, 0.6); if (big) { f.beam({ x: t.x, y, z: t.z }, { x: t.x, y: y + 7, z: t.z }, 0.7, 0.8, col, 1.6, 0, 0.2); this.addTrauma(0.3); }
        for (let i = 0; i < (big ? 26 : 12); i++) { const a = rnd(0, 6.28); f.glowAt(t.x + Math.cos(a) * 0.42, y + 0.1, t.z + Math.sin(a) * 0.42, 0, rnd(1.4, 3), 0, 0, 0.7, 0.06, 0.02, col.r * 2.6, col.g * 2.6, col.b * 2.6, 1); } break;
      }
      case 'sell': { const t = ev.tower, y = this.towerY(t); if (t.type === 'drill') this.terrain.hideOre(t.x, t.z, false); f.puff(t.x, y + 0.2, t.z, 10, 0.6, f.dust, 1.2, 1.2); for (let i = 0; i < 6; i++) f.chunk(t.x, y + 0.4, t.z, rnd(-2, 2), rnd(1, 3), rnd(-2, 2), 0.09, 1); break; }
      case 'credits': this.hooks.text('credits', ev.x, ev.y, ev.z, `+${ev.amount}`); break;
      case 'sector': { this.terrain.addSector(this.game!.map, ev.index, true); this.showSectors(null, -1); const s = this.game!.map.sectors[ev.index]!, x = s.cx * 7 + 3, z = s.cz * 7 + 3; this.addTrauma(0.45); f.ring(x, 0.1, z, 0.5, 6, 1.2, new THREE.Color(this.world.colors.accent), 1.2); for (let i = 0; i < 26; i++) f.puff(x + rnd(-3.5, 3.5), 0.1, z + rnd(-3.5, 3.5), 1, 0.9, f.dust, 2, 0.8); break; }
      case 'lost': { this.addTrauma(1); this.punch = 1; for (let i = 0; i < 9; i++) this.after(i * 0.22, () => { const x = 3 + rnd(-1.2, 1.2), z = 3 + rnd(-1.2, 1.2); f.fireball(x, rnd(0.4, 1.6), z, rnd(0.8, 1.5), 1.1, C.fire); f.sparks(x, 1, z, 24, 6, C.fire); f.light(x, 2, z, C.fire, 50, 0.5); f.puff(x, 0.8, z, 6, 1.2, C.soot, 2.6, 1.4); this.addTrauma(0.7); }); break; }
      default: break;
    }
  }

  private boom(ev: Extract<GameEvent, { t: 'boom' }>): void {
    const f = this.fx, { x, y, z, r } = ev;
    if (ev.kind === 'frost') { f.ring(x, 0.12, z, 0.1, r, 0.5, C.ice, 1.8, 1); f.sparks(x, y + 0.3, z, 18, 3.4, C.ice, 0.9, 0.04); f.puff(x, 0.3, z, 6, 0.6, C.steam, 0.9, 1.4); f.light(x, 1, z, C.ice, 14, 0.3); return; }
    if (ev.kind === 'plasma') { f.fireball(x, y + 0.25, z, r * 0.62, 0.5, C.plasma, 0.3); f.ring(x, 0.12, z, 0.1, r * 1.25, 0.4, C.plasma, 2.4); f.sparks(x, y + 0.3, z, 20, 4.4, C.plasma); f.light(x, 1, z, C.plasma, 26, 0.35); f.burnMark(x, 0.03, z, r * 0.6); this.addTrauma(0.24); return; }
    if (ev.kind === 'core') { f.ring(3, 0.2, 3, 1, r * 1.2, 0.9, C.cyan, 3); f.ring(3, 0.3, 3, 0.5, r, 0.6, C.white, 2); f.light(3, 3, 3, C.cyan, 90, 0.8); f.sparks(3, 1.5, 3, 80, 9, C.cyan); this.addTrauma(0.95); this.punch = 1; return; }
    if (ev.kind === 'erupt') { f.fireball(x, 0.2, z, r * 0.7, 0.8, C.fire, 1.4); for (let i = 0; i < 26 * f.density; i++) f.glowAt(x + rnd(-0.2, 0.2), 0.05, z + rnd(-0.2, 0.2), rnd(-1.6, 1.6), rnd(3, 7.5), rnd(-1.6, 1.6), -9, rnd(0.7, 1.3), 0.09, 0.03, 3, 0.8, 0.1, 1, 0.3); f.light(x, 1.2, z, C.fire, 26, 0.6); f.burnMark(x, 0.03, z, r); f.puff(x, 0.4, z, 5, 0.8, C.soot, 1.7, 1); this.addTrauma(0.2); return; }
    const big = ev.kind === 'strike' ? 2.1 : ev.kind === 'dive' ? 0.75 : Math.max(0.6, r), n = f.density;
    f.fireball(x, y + 0.1 * big, z, big * 0.62, 0.55 + big * 0.22, C.fire, 0.5 * big);
    f.glowAt(x, y + 0.3, z, 0, 0, 0, 0, 0.12, big * 3, big, 3, 2, 1, 0);
    f.ring(x, 0.1, z, 0.1, big * 1.75, 0.36 + big * 0.1, C.gun, 1.5); f.burnMark(x, 0.03, z, big * 0.95);
    f.sparks(x, y + 0.2, z, 20 * big, 3.6 + big * 1.6, C.fire, 0.9, 0.034 + big * 0.008, 0.6); f.puff(x, y + 0.2, z, 6 * big, 0.62 * big, C.soot, 1.5, 0.9 * big); f.puff(x, 0.08, z, 6 * big, 0.5 * big, f.dust, 1.1, 2 * big);
    for (let i = 0; i < 4 * big * n; i++) f.chunk(x, 0.2, z, rnd(-2.6, 2.6) * big, rnd(2, 4.5), rnd(-2.6, 2.6) * big, rnd(0.03, 0.08), 1, 1.4);
    f.light(x, y + 0.8, z, C.fire, 20 * big, 0.3 + big * 0.1); this.addTrauma(ev.kind === 'strike' ? 0.95 : 0.14 + big * 0.1);
    if (ev.kind === 'strike') { this.punch = 1; f.ring(x, 0.13, z, 0.2, 6, 0.8, C.cyan, 1.8); f.light(x, 3, z, C.white, 120, 0.4); for (let i = 0; i < 5; i++) this.after(0.05 + i * 0.06, () => f.fireball(x + rnd(-1, 1), 0.3, z + rnd(-1, 1), rnd(0.6, 1), 0.9, C.fire, 1)); }
  }

  private react(ev: Extract<GameEvent, { t: 'react' }>): void {
    const f = this.fx, { x, y, z } = ev; const label = T.reactions[ev.kind]!.name;
    this.hooks.text(ev.kind, x, y + 0.5, z, label);
    if (ev.kind === 'thermal') { f.puff(x, y, z, 9, 0.6, C.steam, 1.1, 1.7); f.ring(x, 0.12, z, 0.1, 1, 0.35, C.white, 1.8); f.sparks(x, y, z, 12, 3.6, C.fire); f.light(x, 1, z, C.fire, 14, 0.25); }
    if (ev.kind === 'shatter') { f.sparks(x, y, z, 26, 4.6, C.ice, 0.9, 0.05, 0.6, 2.4); f.ring(x, 0.12, z, 0.1, 1.2, 0.3, C.ice, 2.4); f.puff(x, y, z, 5, 0.5, C.steam, 0.8, 1.3); f.light(x, 1, z, C.ice, 20, 0.25); this.addTrauma(0.22); }
    if (ev.kind === 'conduct') { f.ring(x, 0.12, z, 0.1, 2.1, 0.4, C.volt, 1.6); f.light(x, 1, z, C.volt, 18, 0.3); }
  }

  private death(e: Enemy): void {
    const f = this.fx, def = ENEMIES[e.kind]!, w = def.size * (e.elite ? 1.3 : 1), y = e.y + enemyModel(e.kind).height * 0.4, frozen = e.freeze > 0;
    const back = 0.8, vx = -Math.sin(e.heading) * back + rnd(-0.6, 0.6), vz = -Math.cos(e.heading) * back + rnd(-0.6, 0.6);
    this.corpses.push({ kind: e.kind, x: e.x, y: e.y, z: e.z, vx: e.boss ? 0 : vx, vy: e.boss ? 0 : rnd(1, 2.2), vz: e.boss ? 0 : vz, heading: this.foes.get(e.id)?.heading ?? e.heading, roll: 0, t: 0, dur: e.boss ? 2.6 : 0.75, scale: e.elite ? 1.32 : 1, walk: e.s, boss: e.boss, frozen });
    if (e.boss) {
      this.addTrauma(0.9); this.punch = 1;
      for (let i = 0; i < 12; i++) this.after(i * 0.17, () => { const px = e.x + rnd(-0.6, 0.6), pz = e.z + rnd(-0.6, 0.6), py = e.y + rnd(0.2, 1.2); f.fireball(px, py, pz, rnd(0.5, 0.9), 0.8, C.fire); f.sparks(px, py, pz, 18, 5, C.fire); f.light(px, py + 0.6, pz, C.fire, 30, 0.3); this.addTrauma(0.5); });
      this.after(2.1, () => { this.boom({ t: 'boom', x: e.x, y: 0.5, z: e.z, r: 2, kind: 'strike' }); for (let i = 0; i < 26; i++) f.chunk(e.x, 0.8, e.z, rnd(-5, 5), rnd(3, 8), rnd(-5, 5), rnd(0.08, 0.2), 1, 2.4); });
      return;
    }
    const col = frozen ? C.ice : C.fire;
    if (w > 0.25) f.fireball(e.x, y, e.z, w * 0.75, 0.42, frozen ? C.cyan : C.fire, 0.3);
    f.glowAt(e.x, y, e.z, 0, 0, 0, 0, 0.12, w * 3.4, 0.2, col.r * 2.4, col.g * 2.4, col.b * 2.4, 0); f.sparks(e.x, y, e.z, 9 + w * 18, 2.6 + w * 3, col, 0.8, 0.032);
    for (let i = 0; i < (2 + w * 9) * f.density; i++) f.chunk(e.x, y, e.z, vx + rnd(-2, 2), rnd(1.4, 3.8), vz + rnd(-2, 2), rnd(0.04, 0.09) * (0.6 + w), 1, 1.5);
    if (w > 0.3) { f.puff(e.x, y, e.z, 3, w * 0.8, C.soot, 1, 0.7); if (!e.fly) f.burnMark(e.x, 0.03, e.z, w * 1.1, 0.8, 8); f.light(e.x, y + 0.4, e.z, col, 6 + w * 12, 0.2); }
  }

  /** Enemy under the pointer. */
  foeAt(px: number, py: number): Enemy | null {
    let best: Enemy | null = null, bd = 34;
    for (const e of this.game?.enemies ?? []) { if (e.hidden > 0) continue; const p = this.project(e.x, e.y + 0.3, e.z), d = Math.hypot(p.x - px, p.y - py) - ENEMIES[e.kind]!.size * 16; if (d < bd) { bd = d; best = e; } }
    return best;
  }
  get stats(): { calls: number; tris: number; pixel: number } { return { calls: this.renderer.info.render.calls, tris: this.renderer.info.render.triangles, pixel: this.pixel }; }
}

let droneGeo: THREE.BufferGeometry | null = null;
const drone = (): THREE.BufferGeometry => (droneGeo ??= droneModel());
let shellGeo: THREE.BufferGeometry | null = null;
function shellModel(): THREE.BufferGeometry {
  if (!shellGeo) { const k = new Kit(); k.group({ at: [0, 0, -0.12], rot: [Math.PI / 2, 0, 0] }, () => { k.lathe([[0, 0], [0.05, 0.01], [0.062, 0.1], [0.05, 0.19], [0, 0.28]], 10, S.gun); k.torus(0.06, 0.012, 10, S.hazard, { at: [0, 0.1, 0] }); k.ring(4, () => k.box(0.012, 0.07, 0.05, S.steel, { at: [0, 0, 0.06], ch: 0.003 })); }); shellGeo = k.build(false); }
  return shellGeo;
}

/** Pictures of models for buttons and cards, drawn once at the start. */
export function makePortraits(): Record<string, string> {
  let px = 176; const canvas = document.createElement('canvas'); const r = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.setSize(px, px, false); r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.7;
  const env = makeEnvironment(r, 0x101a2a, 0x8fb8ff, 0xfff0d8, 0x40302a), mat = machineMaterial(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 50), out: Record<string, string> = {};
  const shoot = (key: string, build: (add: (g: THREE.BufferGeometry, parent: THREE.Object3D) => THREE.Mesh, root: THREE.Group) => void, yaw: number, up = 0.42, bust = false): void => {
    const scene = new THREE.Scene(), root = new THREE.Group(); scene.environment = env; const key1 = new THREE.DirectionalLight(0xfff0d8, 3.2); key1.position.set(3, 5, 4); const rim = new THREE.DirectionalLight(0x6ab8ff, 3); rim.position.set(-4, 2, -4); scene.add(root, key1, rim);
    build((g, parent) => { const geo = g.clone(); geo.setAttribute('iFx', new THREE.Float32BufferAttribute(new Float32Array(g.getAttribute('position').count * 4), 4)); const m = new THREE.Mesh(geo, mat); parent.add(m); return m; }, root);
    root.rotation.y = yaw; const box = new THREE.Box3().setFromObject(root), c = box.getCenter(new THREE.Vector3()), R = box.getSize(new THREE.Vector3()).length() / 2;
    cam.position.copy(c).add(new THREE.Vector3(0, up, 1).normalize().multiplyScalar(R / Math.sin(THREE.MathUtils.degToRad(12)) * 0.93)); cam.lookAt(c); cam.clearViewOffset(); cam.updateMatrixWorld();
    // Crop to the model's real outline, so small and tall machines fill the picture alike.
    let l = 1, t = 1, rr = -1, bt = -1; const pv = new THREE.Vector3(); root.updateMatrixWorld(true); root.traverse((o) => { if (!(o instanceof THREE.Mesh)) return; const p = o.geometry.getAttribute('position'); for (let i = 0; i < p.count; i += 3) { pv.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).project(cam); l = Math.min(l, pv.x); rr = Math.max(rr, pv.x); bt = Math.max(bt, pv.y); t = Math.min(t, pv.y); } });
    if (bust) { const w = (bt - t) * 0.5; l = -w; rr = w; bt += 0.02; } // head and shoulders, cut by the frame
    const span = (Math.max(rr - l, bt - t) / 2) * px * (bust ? 1 : 1.06), mx = ((l + rr) / 2 + 1) / 2 * px, my = (1 - (t + bt) / 2) / 2 * px; cam.setViewOffset(px, px, mx - span / 2, my - span / 2, span, span);
    r.render(scene, cam); out[key] = canvas.toDataURL('image/png'); root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
  };
  for (const id of Object.keys(TOWERS)) shoot(id, (add, root) => { const md = towerModel(id, 1), by: Record<string, THREE.Object3D> = {}; for (const p of md.parts) { const o = new THREE.Group(); o.position.set(...p.pivot); if (p.kind === 'pitch') o.rotation.x = md.pitch0; if (p.kind === 'yaw') o.rotation.y = 0; add(p.geo, o); (p.kind === 'pitch' ? by.yaw! : p.kind === 'spin' ? by.pitch! : root).add(o); by[p.kind] = o; } }, 0.65);
  for (const id of Object.keys(ENEMIES)) shoot(id, (add, root) => { const md = enemyModel(id); add(md.body, root); for (const l of md.limbs) { const m = add(md.limb!, root); m.position.set(...l.at); m.rotation.y = l.yaw; } if (md.spin) { const m = add(md.spin.geo, root); m.position.set(...md.spin.at); m.rotation.x = md.spin.tilt ?? 0; } if (md.segment) for (let k = 1; k < 4; k++) add(md.segment, root).position.z = -k * 0.4; }, 0.6);
  px = 288; r.setSize(px, px, false); for (const id of COMMANDER_IDS) shoot(COMMANDER_PORTRAIT + id, (add, root) => { add(commanderModel(id), root); }, 0.36, 0.06, true);
  env.dispose(); r.dispose(); r.forceContextLoss();
  return out;
}
