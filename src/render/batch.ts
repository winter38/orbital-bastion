import * as THREE from 'three';

/** Grows-as-needed instanced mesh that is refilled every frame. */
export class Batch {
  mesh: THREE.InstancedMesh;
  private fx: THREE.InstancedBufferAttribute;
  private n = 0;
  private scene: THREE.Object3D;

  constructor(scene: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, cap = 16, shadow = true) {
    this.scene = scene;
    const g = geo.clone();
    this.fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iFx', this.fx);
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.castShadow = this.mesh.receiveShadow = shadow;
    this.mesh.frustumCulled = false; this.mesh.count = 0;
    scene.add(this.mesh);
  }
  begin(): void { this.n = 0; }
  add(m: THREE.Matrix4, a = 0, b = 0, c = 0, d = 0): void {
    if (this.n >= this.fx.count) this.grow();
    m.toArray(this.mesh.instanceMatrix.array, this.n * 16);
    const f = this.fx.array as Float32Array, i = this.n * 4;
    f[i] = a; f[i + 1] = b; f[i + 2] = c; f[i + 3] = d;
    this.n++;
  }
  end(): void {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (!this.n) return;
    this.mesh.instanceMatrix.clearUpdateRanges(); this.mesh.instanceMatrix.addUpdateRange(0, this.n * 16); this.mesh.instanceMatrix.needsUpdate = true;
    this.fx.clearUpdateRanges(); this.fx.addUpdateRange(0, this.n * 4); this.fx.needsUpdate = true;
  }
  private grow(): void {
    const old = this.mesh, cap = this.fx.count * 2;
    const g = old.geometry.clone();
    const fx = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage);
    (fx.array as Float32Array).set(this.fx.array as Float32Array);
    g.setAttribute('iFx', fx);
    const mesh = new THREE.InstancedMesh(g, old.material, cap);
    (mesh.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.castShadow = old.castShadow; mesh.receiveShadow = old.receiveShadow; mesh.frustumCulled = false; mesh.renderOrder = old.renderOrder;
    this.scene.remove(old); this.scene.add(mesh); old.geometry.dispose(); old.dispose();
    this.mesh = mesh; this.fx = fx;
  }
}
