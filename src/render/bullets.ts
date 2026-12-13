import * as THREE from 'three';
import { clock } from './soldiers';

const tmp = new THREE.Matrix4();

/**
 * The squad's fire, drawn as instanced tracer bolts. Each bolt's flight is computed in the vertex
 * shader from the clock (start + speed × time, wrapping at the target's range), so thousands of
 * bolts cost the CPU nothing per frame. The game logic counts hits as numbers, not per bolt.
 */
export class Bullets {
  readonly mesh: THREE.InstancedMesh;
  private range = { value: 40 };
  private laidOut = -1;

  constructor(readonly capacity: number, color: THREE.ColorRepresentation) {
    const geo = new THREE.BoxGeometry(0.06, 0.06, 0.8);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2) });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = clock;
      shader.uniforms.uRange = this.range;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform float uRange;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float seed = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);
          // Bolts fly at 60 units per second and re-fire every second, so each muzzle has a
          // steady stream. The period is fixed, so changing the range never makes bolts jump.
          float travel = fract(uTime + seed) * 60.0;
          transformed.z -= travel;
          // Bolts past the target have hit it: hide them under the ground until they re-fire.
          if (travel > uRange) transformed.y -= 1000.0;`,
        );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Spreads `n` bolts across the front of a crowd `width` wide. */
  layout(n: number, width: number): void {
    const count = Math.min(n, this.capacity);
    if (count === this.laidOut) return;
    this.laidOut = count;
    for (let i = 0; i < count; i++) {
      const s = Math.sin(i * 91.7) * 43758.5453;
      tmp.makeTranslation((s - Math.floor(s) - 0.5) * width * 0.9, 1.16, -0.9);
      this.mesh.setMatrixAt(i, tmp);
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Forces a new layout, e.g. after the formation's width changed. */
  invalidate(): void {
    this.laidOut = -1;
  }

  setRange(r: number): void {
    this.range.value = r;
  }
}
