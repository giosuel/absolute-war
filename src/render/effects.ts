import * as THREE from 'three';

/*
 * Particles for explosions, strikes and bursts: a fixed pool of glowing shards in one instanced
 * mesh, simulated on the CPU (a few hundred at most, so it's cheap).
 */

const MAX = 700;

export class Effects {
  readonly mesh: THREE.InstancedMesh;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private size = new Float32Array(MAX);
  private next = 0;
  private m = new THREE.Matrix4();
  private c = new THREE.Color();
  reduced = false;

  constructor() {
    this.mesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
      MAX,
    );
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 3), 3);
    this.mesh.frustumCulled = false;
    this.mesh.count = MAX;
    for (let i = 0; i < MAX; i++) {
      this.m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
  }

  /** A burst of `n` shards at (x, y, z) in the given colour. */
  burst(x: number, y: number, z: number, n: number, color: THREE.ColorRepresentation, speed = 8, size = 0.35): void {
    if (this.reduced) n = Math.ceil(n / 3);
    this.c.set(color).multiplyScalar(2.5);
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % MAX;
      const a = Math.random() * Math.PI * 2;
      const up = Math.random();
      const v = speed * (0.4 + Math.random() * 0.6);
      this.pos.set([x, y, z], i * 3);
      this.vel.set([Math.cos(a) * v * (1 - up * 0.5), up * v * 1.2, Math.sin(a) * v * (1 - up * 0.5)], i * 3);
      this.life[i] = 0.6 + Math.random() * 0.5;
      this.size[i] = size * (0.6 + Math.random() * 0.8);
      this.mesh.setColorAt(i, this.c);
    }
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** An explosion: fire, smoke-dark shards and sparks. */
  explosion(x: number, z: number, scale = 1): void {
    this.burst(x, 0.8, z, Math.round(40 * scale), '#ff8a2a', 9 * scale, 0.45 * scale);
    this.burst(x, 0.8, z, Math.round(20 * scale), '#ffe27a', 14 * scale, 0.2);
  }

  /** Shards along a band of the lane where a strike landed. */
  strike(x0: number, x1: number, z: number, color: THREE.ColorRepresentation = '#ff5a3a'): void {
    const n = Math.round((x1 - x0) * 5);
    for (let i = 0; i < n; i++) this.burst(x0 + Math.random() * (x1 - x0), 0.3, z + (Math.random() - 0.5) * 4, 1, color, 7, 0.4);
  }

  /** Moves the shards; `scroll` is how far the road moved this frame (they lie on it). */
  update(dt: number, scroll: number): void {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const o = i * 3;
      this.vel[o + 1] -= 18 * dt;
      this.pos[o] += this.vel[o] * dt;
      this.pos[o + 1] = Math.max(0.05, this.pos[o + 1] + this.vel[o + 1] * dt);
      this.pos[o + 2] += this.vel[o + 2] * dt + scroll;
      const s = this.life[i] > 0 ? this.size[i] * Math.min(1, this.life[i] * 2.5) : 0;
      this.m.makeScale(s, s, s).setPosition(this.pos[o], this.pos[o + 1], this.pos[o + 2]);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
