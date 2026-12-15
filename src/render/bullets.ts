import * as THREE from 'three';
import { clock } from './soldiers';
import { FIRE_COLUMNS, FIRE_RANGE } from '../game/balance';

const tmp = new THREE.Matrix4();

/**
 * The squad's fire, drawn as instanced tracer bolts. Each bolt's flight is computed in the vertex
 * shader from the clock (start + speed × time, wrapping at the target's range), so thousands of
 * bolts cost the CPU nothing per frame. The game logic counts hits as numbers, not per bolt.
 */
export class Bullets {
  readonly mesh: THREE.InstancedMesh;
  /** How far each fire column's bolts fly before they hit something (see aimColumns). */
  private ranges = { value: new Array<number>(FIRE_COLUMNS).fill(40) };
  /** The columns in the crowd's own x: where the leftmost starts, and how wide each is. */
  private colLeft = { value: -1 };
  private colWidth = { value: 1 };
  private laidOut = -1;
  private laidOutWidth = 0;

  constructor(readonly capacity: number, color: THREE.ColorRepresentation) {
    const geo = new THREE.BoxGeometry(0.06, 0.06, 0.8);
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(2) });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = clock;
      shader.uniforms.uRanges = this.ranges;
      shader.uniforms.uColLeft = this.colLeft;
      shader.uniforms.uColWidth = this.colWidth;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform float uRanges[${FIRE_COLUMNS}];\nuniform float uColLeft;\nuniform float uColWidth;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          float seed = fract(sin(float(gl_InstanceID) * 78.233) * 43758.5453);
          // Bolts fly at 60 units per second and re-fire every second, so each muzzle has a
          // steady stream. The period is fixed, so changing the range never makes bolts jump.
          float travel = fract(uTime + seed) * 60.0;
          transformed.z -= travel;
          // Bolts past the target have hit it: hide them under the ground until they re-fire.
          int col = int(clamp(floor((instanceMatrix[3].x - uColLeft) / uColWidth), 0.0, ${FIRE_COLUMNS - 1}.0));
          if (travel > uRanges[col]) transformed.y -= 1000.0;`,
        );
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
  }

  /** Spreads `n` bolts across the front of a crowd `width` wide. */
  layout(n: number, width: number): void {
    const count = Math.min(n, this.capacity);
    // A crowd keeps widening after its bolt count is capped, so the width counts too.
    if (count === this.laidOut && Math.abs(width - this.laidOutWidth) < 0.05 * this.laidOutWidth) return;
    this.laidOut = count;
    this.laidOutWidth = width;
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

  /** Per-column ranges, with the columns given in the crowd's own x. */
  setRanges(ranges: number[], left: number, width: number): void {
    for (let i = 0; i < FIRE_COLUMNS; i++) this.ranges.value[i] = Math.max(1, ranges[i] ?? FIRE_RANGE);
    this.colLeft.value = left;
    this.colWidth.value = width;
  }
}
