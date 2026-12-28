import * as THREE from 'three';

/**
 * Ground detail, drawn once by the graphics card when a world loads. The picture tiles, has smaller copies for the distance
 * and is filtered at flat angles, so the ground stays sharp up close and calm far away.
 * Channels: red and green = slope along x and z, blue = height, alpha = how open the spot is (cracks are dark, bumps are light).
 */
const TILE = /* glsl */ `
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float pn(vec2 p, float per){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6. - 15.) + 10.);
  vec2 a = mod(i, per), b = mod(i + 1., per); return mix(mix(h2(a), h2(vec2(b.x, a.y)), f.x), mix(h2(vec2(a.x, b.y)), h2(b), f.x), f.y); }
float pf(vec2 u, float per, int oct){ float s = 0., a = .5, t = 0.; for (int i = 0; i < 8; i++) { if (i >= oct) break; s += a * pn(u * per + float(i) * 3., per); t += a; a *= .52; per *= 2.; } return s / t; }
/** Distances to the nearest and the second nearest point, and the number of the nearest one. */
vec3 cells(vec2 u, float per, float salt){ vec2 p = u * per, i = floor(p), f = p - i; float a = 9., b = 9., id = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, per) + salt; vec2 o = g + vec2(h2(c), h2(c + 71.7)) * .86 + .07 - f; float d = dot(o, o); if (d < a) { b = a; a = d; id = h2(c + 13.1); } else if (d < b) b = d; }
  return vec3(sqrt(a), sqrt(b), id); }
/** Bowls with a raised rim and thrown-out dust. */
float craters(vec2 u, float per, float salt, float amount){ vec2 p = u * per, i = floor(p), f = p - i; float s = 0.;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), c = mod(i + g, per) + salt; if (h2(c + 5.3) > amount) continue;
    float r = .14 + .3 * pow(h2(c + 9.1), 2.2); vec2 o = g + vec2(h2(c), h2(c + 71.7)) * .6 + .2 - f; float d = length(o) / r, old = .35 + .65 * h2(c + 2.2);
    d += (pn(u * per * 5. + salt, per * 5.) - .5) * .22 * smoothstep(.3, 1., d);
    s += r * old * (d < 1. ? mix(-.62, .3, smoothstep(.25, 1., d * d)) : .3 * exp(-(d - 1.) * 4.2)); }
  return s / per; }
float pebbles(vec2 u, float per, float salt, float amount){ vec3 c = cells(u, per, salt); float on = step(c.z, amount), r = .16 + .26 * fract(c.z * 57.); return on * sqrt(max(0., 1. - (c.x * c.x) / (r * r))) * r / per; }
`;
const LAND: Record<string, string> = {
  // Dust beaten by impacts of every size, with small stones on top.
  moon: `float land(vec2 u){ vec2 w = u + (vec2(pf(u, 4., 3), pf(u + .37, 4., 3)) - .5) * .05; float soft = pf(u + .11, 5., 3);
    return pf(w, 4., 7) * .055 + craters(w, 3., 1., .3) * .5 + craters(w, 7., 17., .3) * .5 + (craters(w, 15., 41., .26) * .6 + craters(w, 34., 77., .26) * .66 + craters(w, 71., 23., .24) * .6) * smoothstep(.34, .6, soft + .06)
      + pf(u, 64., 4) * .0042 + (pebbles(u, 46., 3., .1) + pebbles(u, 90., 29., .16)) * (.35 + .5 * soft); }`,
  // Snow pressed into ridges by the wind, broken by cracks.
  ice: `float land(vec2 u){ vec2 w = u + (vec2(pf(u, 4., 3), pf(u + .37, 4., 3)) - .5) * .09; vec3 c = cells(w, 5., 7.), c2 = cells(w + .013, 13., 31.);
    float ridge = pf(vec2(w.x + w.y, w.y * 3.), 6., 5); float crack = mix(1., smoothstep(.0, .035, c.y - c.x), step(.45, h2(vec2(c.z * 91., 3.)))), thin = smoothstep(.0, .03, c2.y - c2.x);
    return pf(w, 3., 6) * .06 + (1. - abs(ridge * 2. - 1.)) * .026 + (c.z - .5) * .004 * crack - (1. - crack) * .008 - (1. - thin) * .002 * step(.7, c.z) + pf(u, 120., 2) * .0016; }`,
  // Cooled lava: plates that drifted apart, blistered on top.
  lava: `float land(vec2 u){ vec2 w = u + (vec2(pf(u, 5., 4), pf(u + .37, 5., 4)) - .5) * .11; vec3 c = cells(w, 4., 7.), c2 = cells(w + .07, 11., 31.), c3 = cells(u, 38., 3.);
    float gap = smoothstep(.0, .13, c.y - c.x), gap2 = smoothstep(.0, .1, c2.y - c2.x);
    return pf(w, 6., 6) * .034 + gap * .034 + (c.z - .5) * .016 * gap + gap2 * .009 + pf(vec2(w.x * 2., w.y), 24., 4) * .009 - smoothstep(.3, .1, c3.x) * step(c3.z, .4) * .003 + pf(u, 130., 2) * .0016; }`,
};
/** Lowest and highest value of each height function, so the blue channel uses its full range. */
const SPAN: Record<string, [number, number]> = { moon: [-0.03, 0.075], ice: [-0.005, 0.085], lava: [0.005, 0.095] };

let kept: { key: string; target: THREE.WebGLRenderTarget } | null = null;
/** One world at a time stays in memory. */
export function groundMap(r: THREE.WebGLRenderer, world: string, size: number): THREE.Texture {
  const key = `${world}${size}`; if (kept?.key === key) return kept.target.texture;
  kept?.target.dispose();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; scene.add(quad);
  const vertexShader = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }', [lo, hi] = SPAN[world]!;
  const raw = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const out = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, anisotropy: Math.min(8, r.capabilities.getMaxAnisotropy()) });
  const draw = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, to: THREE.WebGLRenderTarget): void => {
    const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, uniforms, depthTest: false, depthWrite: false }); quad.material = m; r.setRenderTarget(to); r.render(scene, cam); r.setRenderTarget(null); m.dispose();
  };
  draw(`precision highp float; varying vec2 u; ${TILE} ${LAND[world]} void main(){ gl_FragColor = vec4((land(u) - ${lo.toFixed(4)}) / ${(hi - lo).toFixed(4)}, 0., 0., 1.); }`, {}, raw);
  draw(`precision highp float; varying vec2 u; uniform sampler2D t; uniform float px; float H(vec2 o){ return texture2D(t, u + o * px).r; }
    void main(){ float h = H(vec2(0.)), k = ${((hi - lo) * 0.5).toFixed(5)} / px; vec2 s = vec2(H(vec2(1., 0.)) - H(vec2(-1., 0.)), H(vec2(0., 1.)) - H(vec2(0., -1.))) * k;
      float sum = 0.; for (int i = 0; i < 24; i++) { float a = float(i) * 2.39996, d = 1.5 + float(i) * ${(size / 2048 * 1.7).toFixed(3)}; sum += clamp((h - H(vec2(cos(a), sin(a)) * d)) * ${((hi - lo) * 2048).toFixed(2)} / (d * ${(2048 / size).toFixed(2)}) , -1.2, 1.2); }
      gl_FragColor = vec4(clamp(-s * .5 + .5, 0., 1.), clamp(h, 0., 1.), clamp(.5 + sum / 24. * 1.1, 0., 1.)); }`, { t: { value: raw.texture }, px: { value: 1 / size } }, out);
  raw.dispose(); quad.geometry.dispose(); kept = { key, target: out };
  return out.texture;
}
