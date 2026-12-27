import * as THREE from 'three';

/** Shared clock for every animated shader. */
export const uTime = { value: 0 };

const NOISE = /* glsl */ `
float h31(vec3 p){ p = fract(p * .1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float vnoise(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p){ return vnoise(p) * .5 + vnoise(p * 2.03) * .27 + vnoise(p * 4.1) * .15 + vnoise(p * 8.3) * .08; }
`;
export { NOISE };

/**
 * One material for all machines. Per vertex: colour and aSurf (roughness, metalness, glow).
 * Per instance: iFx = (hit flash, frost, heat, cut). cut > 0 burns the model away, cut < 0 prints it from the ground up.
 */
export function machineMaterial(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec3 aSurf; attribute vec4 iFx;
        varying vec3 vSurf; varying vec4 vFx; varying vec3 vObj; varying float vUp;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSurf = aSurf; vFx = iFx; vObj = position;
        #ifdef USE_INSTANCING
          vUp = (modelMatrix * instanceMatrix * vec4(position, 1.)).y;
        #else
          vUp = position.y;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uTime; varying vec3 vSurf; varying vec4 vFx; varying vec3 vObj; varying float vUp; float gCut; float gWear;
        ${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        gCut = 0.;
        if (vFx.w > 0.) {
          float n = fbm(vObj * 9.);
          if (n < vFx.w * .85) discard;
          gCut = smoothstep(vFx.w * .85 + .12, vFx.w * .85, n);
        } else if (vFx.w < 0.) {
          float edge = (1. + vFx.w) * 1.9 - .05;
          if (vUp > edge) discard;
          gCut = -smoothstep(edge - .1, edge, vUp);
        }
        gWear = fbm(vObj * 13.);
        diffuseColor.rgb *= mix(.72, 1.14, gWear);
        // Fine scratches show bare metal.
        float scratch = smoothstep(.7, .86, vnoise(vObj * vec3(44., 7., 44.))) * step(vSurf.z, .01);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.5), scratch * .1);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.72, .9, 1.), vFx.y * (.45 + .4 * gWear));`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vSurf.x + (gWear - .5) * .35, .08, 1.);
        roughnessFactor = mix(roughnessFactor, .18, vFx.y * .7);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vSurf.y * (1. - vFx.y * .7);`)
      .replace('#include <emissivemap_fragment>', `
        totalEmissiveRadiance += diffuseColor.rgb * vSurf.z;
        totalEmissiveRadiance += vec3(1., .93, .85) * vFx.x * 1.6;
        totalEmissiveRadiance += vec3(1., .28, .05) * vFx.z * (.25 + .75 * smoothstep(.42, .7, vnoise(vObj * 11. + vec3(0., -uTime * 3., 0.))));
        totalEmissiveRadiance += vec3(.12, .4, .6) * vFx.y * .25;
        if (gCut > 0.) totalEmissiveRadiance += vec3(4., 1.1, .25) * gCut;
        if (gCut < 0.) totalEmissiveRadiance += vec3(.3, 1.6, 3.) * -gCut;`);
  };
  return m;
}

/** See-through hologram used for placement ghosts and sector previews. */
export function hologramMaterial(color: number, opacity = 0.55): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { uTime, uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vec4 mv = viewMatrix * w; vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `uniform float uTime, uOpacity; uniform vec3 uColor; varying vec3 vN; varying vec3 vV; varying vec3 vW;
      void main(){
        float f = pow(1. - abs(dot(normalize(vN), normalize(vV))), 1.6);
        float scan = .65 + .35 * sin(vW.y * 90. - uTime * 7.);
        float a = (f * .9 + .22) * scan * uOpacity;
        gl_FragColor = vec4(uColor * a * 1.6, a);
        #include <colorspace_fragment>
      }`,
  });
}

/** Small studio of soft boxes. Gives metal something to reflect. */
export function makeEnvironment(renderer: THREE.WebGLRenderer, sky: number, fill: number, sun: number, bounce: number): THREE.Texture {
  const scene = new THREE.Scene();
  const card = (color: number, power: number, w: number, h: number, x: number, y: number, z: number): void => {
    const c = new THREE.Color(color).multiplyScalar(power);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
    mesh.position.set(x, y, z); mesh.lookAt(0, 0, 0); scene.add(mesh);
  };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 12), new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { a: { value: new THREE.Color(sky).lerp(new THREE.Color(fill), 0.28) }, b: { value: new THREE.Color(fill).multiplyScalar(0.42) }, c: { value: new THREE.Color(bounce).multiplyScalar(0.7) } },
    vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 a,b,c; varying vec3 p; void main(){ vec3 k = p.y > 0. ? mix(b, a, pow(p.y,.6)) : mix(b, c, min(1.,-p.y*3.)); gl_FragColor = vec4(k,1.); }',
  }));
  scene.add(dome);
  card(sun, 9, 14, 10, 18, 20, 10);
  card(fill, 3.5, 22, 6, -22, 12, -8);
  card(fill, 2.2, 6, 24, 4, 14, -26);
  card(sun, 1.6, 30, 3, 0, 4, 28);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const tex = pmrem.fromScene(scene, 0.03).texture;
  pmrem.dispose();
  return tex;
}
