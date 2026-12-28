import * as THREE from 'three';
import type { WorldDef } from '../sim/content/worlds.ts';
import { Kit, S, glow } from './kit.ts';
import { NOISE, uTime } from './materials.ts';

/** Where the sunlight comes from. The same direction lights the battlefield. */
export const SUN = new THREE.Vector3(17, 26, 13).normalize();

const COMMON = /* glsl */ `
float ridge(vec3 p){ return 1. - abs(fbm(p) * 2. - 1.); }
/** Stars that keep their size on any screen. */
vec3 stars(vec3 n, float k, float amount, float px){ vec3 p = n * k, i = floor(p), c = vec3(0.); float s = h31(i); if (s < 1. - amount) return c;
  vec3 at = i + .2 + .6 * vec3(h31(i + 3.), h31(i + 7.), h31(i + 11.)); float d = length(normalize(at) - n), b = pow(h31(i + 17.), 5.), size = max(px * (.55 + b * .9), .00042); float t = h31(i + 23.);
  return mix(vec3(1., .78, .56), vec3(.68, .82, 1.), t) * exp(-d * d / (size * size)) * (.16 + 3.4 * b) * (.82 + .18 * sin(uTime * (1. + t * 3.) + s * 900.)); }
struct Ball { vec3 n; float r; float z; vec2 q; };
/** The ball seen in direction pc with an angular radius R. q runs along the horizon and up. */
Ball ball(vec3 n, vec3 pc, float R){ Ball b; vec3 X = normalize(cross(vec3(0., 1., 0.), pc)), Y = cross(pc, X), d = n - pc * dot(n, pc); b.q = vec2(dot(d, X), dot(d, Y)) / R; b.r = dot(n, pc) > 0. ? length(b.q) : 9.; b.z = sqrt(max(0., 1. - b.r * b.r)); b.n = normalize(X * b.q.x + Y * b.q.y - pc * b.z); return b; }
vec3 tilt(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x * c - p.y * s, p.x * s + p.y * c, p.z); }
vec3 spin(vec3 p, float a){ float c = cos(a), s = sin(a); return vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c); }
float pits(vec3 p){ vec3 i = floor(p), f = fract(p); float s = 0.; for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 g = vec3(x, y, z), c = i + g; float r = .16 + .3 * h31(c + 5.); float d = length(g + .2 + .6 * vec3(h31(c), h31(c + 1.7), h31(c + 9.2)) - f) / r; s += d < 1. ? mix(-.5, .35, d * d) : .35 * exp(-(d - 1.) * 5.); } return s; }
/** Light on the ball, a soft day and night border and air that glows on the lit side. */
vec4 lit(Ball b, vec3 col, vec3 air, float thick, float px){ float l = dot(b.n, SUN), day = smoothstep(-.16, .6, l); float edge = pow(1. - b.z, 3.);
  vec3 c = col * (day * 1.25 + .02) + air * edge * (smoothstep(-.3, .5, l) + .05) * thick; return vec4(c, smoothstep(1. + px, 1. - px, b.r)); }
vec3 halo(Ball b, vec3 pc, vec3 air, float thick){ vec3 X = normalize(cross(vec3(0., 1., 0.), pc)), Y = cross(pc, X); vec2 s = normalize(vec2(dot(SUN, X), dot(SUN, Y))); float side = smoothstep(-.55, .8, dot(normalize(b.q + 1e-5), s)); return air * exp(-max(0., b.r - 1.) * 11.) * step(1., b.r) * side * thick; }
/** A small grey moon with craters. */
vec4 moonlet(vec3 n, vec3 pc, float R, vec3 tint, float px){ Ball b = ball(n, pc, R); if (b.r > 1.1) return vec4(0.); vec3 p = b.n * 7.; float a = pits(p), sea = smoothstep(.42, .60, fbm(b.n * 1.9 + pc * 5.)), h = fbm(b.n * 9.) * .6 + a * .16 + pits(p * 2.4) * .12; float e = .06; Ball c = b; c.n = normalize(b.n - .045 * vec3(pits(p + vec3(e, 0., 0.)) - a, pits(p + vec3(0., e, 0.)) - a, pits(p + vec3(0., 0., e)) - a) / e);
  vec4 m = lit(c, tint * (.45 + h * .9) * (1. - sea * .45), vec3(0.), 0., px / R); m.rgb += tint * (.4 + h * .8) * (1. - sea * .4) * .045 * b.z; return m; }
`;
const SKIES: Record<string, string> = {
  // A ringed gas giant, its rocky moon and a band of the galaxy.
  moon: /* glsl */ `
    vec3 bn = normalize(vec3(.55, .62, -.56)); float w = dot(n, bn) + (fbm(n * 2.4) - .5) * .35, band = exp(-w * w * 9.); float gas = fbm(n * 4. + fbm(n * 7.) * 1.4), dust = smoothstep(.42, .66, fbm(n * 6.5 + 7.) + (.2 - abs(w)) * .5);
    col += (vec3(.10, .16, .34) * gas + vec3(.42, .20, .30) * pow(gas, 3.) * 1.5 + vec3(.55, .42, .30) * exp(-w * w * 60.) * .28) * band * (1. - dust * .82) * up;
    col += (stars(n, 95., .13, px) + stars(n, 190., .10 + band * .12, px) * .7 + stars(n, 370., .05 + band * .2, px) * .45) * (1. - dust * band * .7) * up;
    { vec3 pc = normalize(vec3(-.75, .185, -.70)); float R = .185; Ball b = ball(n, pc, R);
      vec3 sp = spin(tilt(b.n, .42), uTime * .004); float la = sp.y * 5.5, warp = fbm(sp * vec3(2.2, 7., 2.2)) - .5; float f = fbm(vec3(sp.x * 1.6, la * 2.2 + warp * 3.4, sp.z * 1.6)), thin = fbm(vec3(sp.x * 4., la * 9. + warp * 9., sp.z * 4.));
      vec3 g = mix(vec3(.30, .11, .05), vec3(.86, .47, .22), smoothstep(.3, .68, f)); g = mix(g, vec3(1., .80, .56), smoothstep(.5, .74, thin) * .55); g = mix(g, vec3(.20, .08, .06), smoothstep(.62, .3, thin) * .5 * smoothstep(.2, .9, abs(sp.y)));
      vec3 so = normalize(vec3(.42, -.26, .87)); vec3 ds = spin(tilt(b.n, .42), -.9) - so; float st = length(ds * vec3(1., 1.9, 1.)); g = mix(g, vec3(.95, .34, .14) * (.7 + .6 * fbm(vec3(st * 22., atan(ds.y, ds.x) * 1.2 + st * 14., 3.))), smoothstep(.27, .18, st));
      // Ring: a flat disc leaning towards the viewer. Half of it passes behind the planet.
      vec2 rq = mat2(.913, -.408, .408, .913) * b.q; rq.y /= .23; float rr = length(rq), rp = px / R * 3.; float front = step(rq.y, 0.); float dens = rr < 3. ? (.35 + .65 * fbm(vec3(rr * 17., 1., 4.))) * smoothstep(1.32 - rp, 1.38 + rp, rr) * smoothstep(2.35 + rp, 2.22 - rp, rr) * (1. - .85 * smoothstep(.045, .02, abs(rr - 1.86))) * (.55 + .45 * smoothstep(1.35, 1.7, rr)) : 0.;
      vec3 rc = mix(vec3(.62, .44, .32), vec3(.95, .84, .70), fbm(vec3(rr * 30., 7., 2.))) * .62; float dark = smoothstep(.95, .75, abs(rq.x * .55 + rq.y * .835)) * step(rq.x * .835 - rq.y * .55, 0.); rc *= 1. - dark * .93;
      float shade = smoothstep(.1, .02, abs(b.q.y * .913 + b.q.x * .408 - .30 + b.q.x * b.q.x * .1) - .05); g *= 1. - shade * .6;
      col = mix(col, rc, dens * .85 * (1. - front)); vec4 pl = lit(b, g, vec3(1., .55, .28), .55, px / R); col += halo(b, pc, vec3(1., .42, .16), .42); col = mix(col, pl.rgb, pl.a); col = mix(col, rc, dens * .88 * front); }
    { vec4 m = moonlet(n, normalize(vec3(-.98, .20, -.12)), .03, vec3(.62, .60, .60), px); col = mix(col, m.rgb, m.a); }
    { vec4 m = moonlet(n, normalize(vec3(.80, .19, .55)), .085, vec3(.52, .47, .46), px); col = mix(col, m.rgb, m.a); }
    `,
  // A crescent ice giant behind curtains of polar light.
  ice: /* glsl */ `
    float gas = fbm(n * 3.1 + 2.); col += vec3(.05, .20, .34) * pow(gas, 2.) * .8 * up; col += (stars(n, 95., .11, px) + stars(n, 190., .1, px) * .6 + stars(n, 370., .06, px) * .4) * up;
    { vec3 pc = normalize(vec3(-.75, .185, -.70)); float R = .165; Ball b = ball(n, pc, R); vec3 sp = spin(tilt(b.n, -.5), uTime * .005); float f = fbm(vec3(sp.x * 1.5, sp.y * 8. + fbm(sp * 3.) * 2.2, sp.z * 1.5)), cloud = smoothstep(.55, .75, fbm(vec3(sp.x * 5., sp.y * 24. + f * 5., sp.z * 5.)));
      vec3 g = mix(vec3(.02, .10, .28), vec3(.10, .32, .52), smoothstep(.3, .7, f)); g = mix(g, vec3(.50, .62, .70), cloud * .6); vec4 pl = lit(b, g, vec3(.20, .50, .75), .5, px / R); col += halo(b, pc, vec3(.12, .36, .70), .4); col = mix(col, pl.rgb, pl.a);
      vec2 rq = mat2(.88, .475, -.475, .88) * b.q; rq.y /= .1; float rr = length(rq), rp = px / R * 5.; float dens = rr < 3. ? (smoothstep(1.5 - rp, 1.52 + rp, rr) * smoothstep(1.60 + rp, 1.57 - rp, rr) + .5 * smoothstep(1.8 - rp, 1.82 + rp, rr) * smoothstep(1.95 + rp, 1.9 - rp, rr)) : 0.; col = mix(col, vec3(.62, .82, .95) * .7, dens * .55 * (1. - step(0., rq.y) * pl.a)); }
    { vec4 m = moonlet(n, normalize(vec3(-.98, .19, -.2)), .026, vec3(.60, .72, .80), px); col = mix(col, m.rgb, m.a); }
    { vec4 m = moonlet(n, normalize(vec3(.80, .19, .55)), .075, vec3(.50, .64, .74), px); col = mix(col, m.rgb, m.a); }
    for (int i = 0; i < 3; i++) { float k = float(i); vec2 a = normalize(n.xz); float bend = fbm(vec3(a * (1.3 + k * .5), uTime * .02 + k * 9.)), base = .07 + k * .045 + (bend - .5) * .34, d = n.y - base; float rays = fbm(vec3(a * (16. + k * 6.), uTime * .09 + k * 4.)); float cur = smoothstep(0., .02, d) * exp(-max(d, 0.) * (7. + 5. * rays)) * smoothstep(.35, .7, rays) * smoothstep(.36, .62, fbm(vec3(a * 1.9, uTime * .015 + k * 5.))); col += mix(vec3(.10, 1., .55), vec3(.35, .30, 1.), clamp(d * 3.6, 0., 1.)) * cur * .5 * (1. - .75 * smoothstep(1.02, .98, length(n - normalize(vec3(-.75, .185, -.70))) / .165)); }
    `,
  // A planet cracked open, its pieces drifting away, over a sky of lit smoke.
  lava: /* glsl */ `
    float smoke = fbm(vec3(n.xz / max(.16, n.y + .16) * .55 + uTime * .006, 2.)), under = fbm(vec3(n.xz / max(.16, n.y + .16) * 1.6 - uTime * .004, 8.)); col += (stars(n, 95., .10, px) + stars(n, 190., .08, px) * .6) * up * smoothstep(.6, .35, smoke);
    { vec3 pc = normalize(vec3(-.75, .195, -.70)); float R = .165; Ball b = ball(n, pc, R); vec3 q = vec3(b.q, 0.); vec3 sp = spin(tilt(b.n, .3), uTime * .003 + 1.);
      float away = b.q.x * .8 + b.q.y * .6; float bite = fbm(vec3(b.q * 3.2, 5.)) * .55 + away; float gone = smoothstep(.93, .97, bite);
      float cr = abs(vnoise(sp * 3.4 + fbm(sp * 5.) * 1.1) - .5), cr2 = abs(vnoise(sp * 8. + fbm(sp * 9.)) - .5); float heat = smoothstep(.07, .0, cr) + smoothstep(.05, .0, cr2) * .45 + smoothstep(.80, .95, bite) * 1.5; vec3 g = vec3(.16, .09, .08) * (.5 + fbm(sp * 6.) * 1.1);
      vec4 pl = lit(b, g, vec3(1., .30, .10), .5, px / R); pl.rgb += (vec3(1.7, .25, .03) * heat + vec3(1.4, .7, .15) * heat * heat * .5) * (.65 + .35 * vnoise(sp * 3. + uTime * .2)); pl.a *= 1. - gone; col += halo(b, pc, vec3(1., .20, .05), .45) * (1. - smoothstep(.3, .9, away)); col = mix(col, pl.rgb, pl.a);
      // The pieces: grains of a grid pushed away from the bite.
      vec2 dq = b.q; float span = smoothstep(.45, .8, away) * smoothstep(2.6, 1., b.r) * smoothstep(.95, .2, abs(dq.x * .6 - dq.y * .8)); if (span > 0.) for (int i = 0; i < 2; i++) { float k = i == 0 ? 6. : 13.; vec2 c = dq * k, id = floor(c); vec3 s = vec3(id, k); vec2 f = fract(c) - .5 - (vec2(h31(s), h31(s + 3.)) - .5) * .5; float ang = atan(f.y, f.x), rad = (.12 + .26 * h31(s + 6.)) * (.8 + .3 * sin(ang * 3. + h31(s) * 9.) + .15 * sin(ang * 5.)); float on = step(1. - span * .62, h31(s + 12.)); float rock = smoothstep(rad + px / R * k, rad - px / R * k, length(f)) * on * step(b.r > 1. ? 0. : .94, bite); vec3 rcol = vec3(.13, .075, .07) * (1. + 2.4 * clamp(dot(normalize(f + 1e-4), vec2(.5, .8)), 0., 1.)) + vec3(1.4, .24, .03) * smoothstep(.1, .9, dot(normalize(f + 1e-4), vec2(-.8, -.6))) * smoothstep(1.8, 1., b.r) * .7; col = mix(col, rcol, rock); } }
    { vec4 m = moonlet(n, normalize(vec3(.80, .19, .55)), .08, vec3(.50, .27, .20), px); col = mix(col, m.rgb, m.a); }
    float lowGlow = smoothstep(.55, .0, n.y); col = mix(col, vec3(.045, .016, .014) + vec3(.62, .10, .025) * pow(under, 2.) * (.35 + lowGlow * 1.3), smoothstep(.42, .72, smoke + lowGlow * .16) * .88);
    `,
};

/** Stars, planets and haze. Drawn after the land and only where nothing covers it, so it costs nothing while the camera looks down. */
export function makeSky(w: WorldDef): THREE.Mesh {
  const c = w.colors;
  const m = new THREE.Mesh(new THREE.SphereGeometry(500, 48, 32), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, defines: { SUN: `vec3(${SUN.toArray().map((v) => v.toFixed(4)).join(',')})` },
    uniforms: { uTime, uFog: { value: new THREE.Color(c.fog).multiplyScalar(0.75) }, uSky: { value: new THREE.Color(c.sky) }, uRock: { value: new THREE.Color(c.rock) } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = vec4(p.xy, p.w * .99999, p.w); }',
    fragmentShader: `uniform float uTime; uniform vec3 uFog, uSky, uRock; varying vec3 d; ${NOISE} ${COMMON}
      void main(){ vec3 n = normalize(d); float px = length(fwidth(n)) * .7, up = smoothstep(.0, .16, n.y); vec3 col = mix(uSky * 1.1 + uFog * .12, uSky, smoothstep(.1, .7, n.y));
      ${SKIES[w.id]}
      col = mix(col, uFog * 1.35, exp(-max(n.y, 0.) * 20.) * .9);
      // Two far ranges, paler with distance.
      vec2 a = normalize(n.xz); for (int i = 0; i < 2; i++) { float k = float(i), h = (i == 0 ? .085 : .05) * (.25 + ridge(vec3(a * (i == 0 ? 3.1 : 5.2), k * 7.)) * .95) - .012; float in_ = smoothstep(px, -px, n.y - h); vec3 rock = mix(uFog * (i == 0 ? 1.12 : .86), uRock * .22, (i == 0 ? .10 : .22)); col = mix(col, rock, in_); }
      gl_FragColor = vec4(col, 1.); }`,
  }));
  m.renderOrder = 10; m.frustumCulled = false; return m;
}

/** Warships of the fleet that hangs over the landing zone. They show on the title only: during a run the camera looks down. */
export class Fleet {
  root = new THREE.Group(); private ships: { o: THREE.Object3D; a: number; r: number; y: number; v: number }[] = [];
  constructor(mat: THREE.Material) {
    const geo = frigate(); geo.setAttribute('iFx', new THREE.Float32BufferAttribute(new Float32Array(geo.getAttribute('position').count * 4), 4));
    for (const [a, r, y, s, v] of [[3.42, 56, 12.4, 0.95, 0.004], [3.78, 60, 10.2, 0.6, 0.005], [0.4, 54, 12, 0.9, 0.004], [1.9, 58, 11, 0.7, 0.005], [5.4, 56, 12.5, 0.8, 0.0045]] as const) {
      const o = new THREE.Mesh(geo, mat); o.scale.setScalar(s); this.root.add(o); this.ships.push({ o, a, r, y, v });
    }
  }
  update(show: boolean): void {
    this.root.visible = show; if (!show) return;
    for (const s of this.ships) { const a = s.a + uTime.value * s.v; s.o.position.set(3 + Math.sin(a) * s.r, s.y + Math.sin(uTime.value * 0.2 + s.r) * 0.3, 3 + Math.cos(a) * s.r); s.o.rotation.set(0, a + Math.PI / 2, 0); }
  }
}
function frigate(): THREE.BufferGeometry {
  const k = new Kit(), lamp = glow(0xffd9a0, 3), eng = glow(0x59c8ff, 9), red = glow(0xff4a36, 7);
  k.box(1.5, 0.9, 8, S.plate, { top: [0.6, 0.94], ch: 0.12 }); k.box(1.1, 0.7, 3.4, S.armor, { at: [0, 0.02, 5.2], top: [0.5, 0.8], ch: 0.1 }); k.box(0.5, 0.4, 1.6, S.dark, { at: [0, -0.06, 7.4], top: [0.4, 0.8], ch: 0.06 });
  k.box(2.4, 1.2, 2.4, S.armor, { at: [0, 0.05, -3.6], top: [0.7, 0.8], ch: 0.14 }); k.box(0.9, 0.7, 1.6, S.white, { at: [0, 0.9, -2.4], top: [0.7, 0.6], ch: 0.08 }); k.box(0.5, 0.5, 0.7, S.dark, { at: [0, 1.4, -2.5], ch: 0.05 }); k.cyl(0.03, 0.02, 1.4, 5, S.steel, { at: [0.1, 1.6, -2.6] }); k.ball(0.07, red, { at: [0.1, 3, -2.6], seg: 6 });
  k.mirror((s) => {
    k.box(0.7, 0.5, 4.6, S.gun, { at: [s * 1.2, -0.12, -0.6], top: [0.7, 0.9], ch: 0.08 }); k.box(2.2, 0.14, 1.5, S.plate, { at: [s * 2.2, 0, -3.2], rot: [0, s * 0.28, s * 0.14], top: [0.9, 0.7], ch: 0.04 }); k.ball(0.06, red, { at: [s * 3.2, 0.18, -3.5], seg: 6 });
    k.cyl(0.42, 0.5, 1, 10, S.dark, { at: [s * 0.62, 0.05, -5.3], rot: [Math.PI / 2, 0, 0] }); k.cyl(0.32, 0.32, 0.1, 10, eng, { at: [s * 0.62, 0.05, -5.42], rot: [Math.PI / 2, 0, 0] });
    for (let i = 0; i < 9; i++) k.box(0.03, 0.05, 0.16, lamp, { at: [s * 0.71, 0.02 + (i % 3) * 0.12, 3 - i * 0.62], ch: 0.006 });
    for (let i = 0; i < 3; i++) { k.cyl(0.24, 0.2, 0.16, 8, S.gun, { at: [s * 0.32, 0.45, 2.6 - i * 1.5] }); k.box(0.07, 0.07, 0.9, S.dark, { at: [s * 0.32, 0.56, 3.1 - i * 1.5], ch: 0.01 }); }
  });
  return k.build();
}
