/** Dev page: draws every model side by side. /models.html?set=towers|enemies|bosses */
import * as THREE from 'three';
import { machineMaterial, makeEnvironment } from '../src/render/materials.ts';
import { towerModel } from '../src/render/tower-models.ts';
import { enemyModel } from '../src/render/enemy-models.ts';
import { TOWER_IDS } from '../src/sim/content/towers.ts';

const q = new URLSearchParams(location.search);
const set = q.get('set') ?? 'towers';
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setSize(innerWidth, innerHeight); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x39414b);
scene.environment = makeEnvironment(renderer, 0x05070d, 0x7fa6e8, 0xfff0d8, 0x4a3c34);
const sun = new THREE.DirectionalLight(0xfff0d8, 3.4); sun.position.set(6, 10, 7); sun.castShadow = true;
sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9 }); scene.add(sun);
const mat = machineMaterial();
const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6b7078, roughness: 0.95 }));
floor.receiveShadow = true; scene.add(floor);
const add = (g: THREE.BufferGeometry): THREE.Mesh => {
  if (!g.getAttribute('iFx')) g.setAttribute('iFx', new THREE.Float32BufferAttribute(new Float32Array((g.getAttribute('position').count) * 4), 4));
  const m = new THREE.Mesh(g, mat); m.castShadow = m.receiveShadow = true; return m;
};
let tris = 0;
const count = (g: THREE.BufferGeometry): void => { tris += g.getAttribute('position').count / 3; };
const cam = new THREE.PerspectiveCamera(24, innerWidth / innerHeight, 0.1, 100);
if (set === 'towers') {
  const ids = q.get('ids')?.split(',') ?? TOWER_IDS;
  ids.forEach((id, i) => [0, 1, 2, 3].forEach((lv) => {
    const md = towerModel(id, lv); const root = new THREE.Group(); root.position.set((i - (ids.length - 1) / 2) * 1.35, 0, (lv - 1.5) * 1.6); root.scale.setScalar(1.05);
    const parent: Record<string, THREE.Object3D> = {};
    for (const p of md.parts) { const o = new THREE.Group(); o.position.set(...p.pivot); o.add(add(p.geo)); count(p.geo); if (p.kind === 'pitch') o.rotation.x = md.pitch0; if (p.kind === 'yaw') o.rotation.y = 0.5; (p.kind === 'pitch' ? parent.yaw! : p.kind === 'spin' ? parent.pitch! : root).add(o); parent[p.kind] = o; }
    scene.add(root);
  }));
  cam.position.set(0, 11, ids.length * 1.55 + 3); cam.lookAt(0, 0.2, 0);
} else {
  const ids = q.get('ids')?.split(',') ?? (set === 'bosses' ? ['ram', 'colossus', 'weaver', 'carrier'] : ['scarab', 'mite', 'hound', 'shell', 'wasp', 'mender', 'bulwark', 'jammer', 'brood']);
  const gap = set === 'bosses' ? 2.5 : 1.15;
  ids.forEach((id, i) => [0.6, -2.2].forEach((yaw, row) => {
    const md = enemyModel(id); const root = new THREE.Group(); root.position.set((i - (ids.length - 1) / 2) * gap, id === 'wasp' || id === 'carrier' ? 0.7 : 0, (row - 0.5) * gap * 1.1); root.rotation.y = yaw;
    root.add(add(md.body)); count(md.body);
    for (const l of md.limbs) { const m = add(md.limb!); count(md.limb!); m.position.set(...l.at); m.rotation.y = l.yaw; root.add(m); }
    if (md.spin) { const m = add(md.spin.geo); m.position.set(...md.spin.at); m.rotation.x = md.spin.tilt ?? 0; root.add(m); }
    if (md.segment) for (let k = 1; k < 4; k++) { const m = add(md.segment); m.position.z = -k * 0.42; root.add(m); }
    scene.add(root);
  }));
  cam.position.set(0, gap * 4.2, gap * ids.length * 1.25 + 2); cam.lookAt(0, 0.3, 0);
}
renderer.shadowMap.autoUpdate = true;
renderer.render(scene, cam);
document.title = `ready ${Math.round(tris)} tris`;
