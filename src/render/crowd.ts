import * as THREE from 'three';

/*
 * A living crowd of troopers. The true unit count lives in the game state; the crowd draws at
 * most `cap` of them as one instanced mesh and moves each soldier itself:
 *
 * - Every soldier has a spot in a packed, organic blob (a sunflower spiral) that squeezes into a
 *   column when it gets wider than the lane.
 * - Soldiers spring towards their spots, so the crowd sways and settles instead of snapping.
 * - Each soldier follows the squad's steering with a delay that grows towards the back, so the
 *   crowd bends when it turns, and soldiers turn towards where they're going.
 * - New soldiers burst out of a point (the gate) and grow in; fallen soldiers drop and shrink away.
 *
 * This is plain JS over typed arrays: a few dozen operations per soldier per frame, about a
 * millisecond for 20,000 soldiers. The walk cycle itself stays in the vertex shader.
 */

const SPACING = 0.72;
const MIN_SPACING = 0.44;
/** Crowds deeper than this pack tighter, so a huge squad still fits on screen. */
const MAX_DEPTH = 18;
/** Up to this many soldiers, one is drawn per soldier; past it, the drawn crowd grows slower. */
const EXACT = 120;
/** Crowds drawing more soldiers than this use the coarse geometry; they're small on screen then. */
const FAR_FROM = 220;

/** How many soldiers to draw for a true count of n: exact when small, sublinear when huge. */
export function drawnCount(n: number): number {
  return n <= EXACT ? Math.floor(n) : Math.floor(EXACT * Math.pow(n / EXACT, 0.45));
}
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
const STIFF = 55;
const DAMP = 11;
const GROW = 5;
const DIE = 2.6;

export class Crowd {
  /** Past this many drawn soldiers the crowd switches to the coarse geometry. */
  farFrom = FAR_FROM;
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  private shadow: THREE.Mesh;
  private near: THREE.BufferGeometry;
  private far: THREE.BufferGeometry;

  // Per soldier: position, velocity, own idea of the squad's x, spot, scale and dying progress.
  private px: Float32Array;
  private pz: Float32Array;
  private vx: Float32Array;
  private vz: Float32Array;
  private ax: Float32Array;
  private sx: Float32Array;
  private sz: Float32Array;
  private scale: Float32Array;
  private dying: Float32Array;

  /** Soldiers alive and shown; soldiers from `alive` to `used` are falling. */
  private alive = 0;
  private used = 0;
  private time = 0;
  width = 0;
  depth = 0;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    readonly capacity: number,
    public maxWidth: number,
    facing: 1 | -1,
  ) {
    this.near = this.far = geometry;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Instances spread far beyond the base geometry's bounds, so culling per mesh would be wrong.
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    // Enemies face the squad: the whole crowd is turned around, so their "back" points away.
    if (facing === 1) this.group.rotation.y = Math.PI;

    const n = capacity;
    this.px = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.vx = new Float32Array(n);
    this.vz = new Float32Array(n);
    this.ax = new Float32Array(n);
    this.sx = new Float32Array(n);
    this.sz = new Float32Array(n);
    this.scale = new Float32Array(n);
    this.dying = new Float32Array(n);

    // One soft blob shadow under the whole crowd is far cheaper than shadow maps.
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.7 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.group.add(this.shadow, this.mesh);
  }

  /** Sets the soldier's geometry, and a coarser one (same material) for big crowds. */
  setGeometry(near: THREE.BufferGeometry, far = near): void {
    this.near = near;
    this.far = far;
    this.mesh.geometry = this.alive > this.farFrom ? far : near;
  }

  /**
   * Sets how many soldiers to show. New ones burst out of (`fromX`, `fromZ`) in crowd space;
   * surplus ones fall.
   */
  show(n: number, cap: number, fromX = 0, fromZ = 0): void {
    const target = Math.max(0, Math.min(drawnCount(n), cap, this.capacity));
    if (target === this.alive) {
      this.pickDetail(target);
      return;
    }
    if (target < this.alive) {
      for (let i = target; i < this.alive; i++) this.dying[i] = Math.max(this.dying[i], 1e-3);
    } else {
      for (let i = this.alive; i < target; i++) {
        if (i < this.used && this.dying[i] > 0) {
          this.dying[i] = 0; // Not dead yet: back on their feet.
          continue;
        }
        const a = Math.random() * Math.PI * 2;
        const burst = 3 + Math.random() * 5;
        this.px[i] = fromX + (Math.random() - 0.5) * 0.6;
        this.pz[i] = fromZ;
        this.vx[i] = Math.cos(a) * burst;
        this.vz[i] = Math.abs(Math.sin(a)) * burst;
        this.ax[i] = fromX;
        this.scale[i] = 0;
        this.dying[i] = 0;
      }
    }
    this.alive = target;
    this.used = Math.max(this.used, target);
    this.pickDetail(target);
    this.layout();
  }

  /** With a little hysteresis, so a crowd hovering at the threshold doesn't flicker. */
  private pickDetail(target: number): void {
    if (target > this.farFrom * 1.1) this.mesh.geometry = this.far;
    else if (target < this.farFrom * 0.9) this.mesh.geometry = this.near;
  }

  /** Lays out the spots of the blob for the current number of soldiers. */
  private layout(): void {
    const n = this.alive;
    const half = this.maxWidth / 2;
    // Sunflower spiral: radius c·√i gives one soldier per spacing² of ground.
    const spacing = Math.max(MIN_SPACING, Math.min(SPACING, Math.sqrt((half * 2 * MAX_DEPTH) / Math.max(1, n))));
    const SPIRAL = spacing / Math.sqrt(Math.PI);
    const radius = SPIRAL * Math.sqrt(Math.max(1, n));
    // Squeeze a blob that is wider than the lane into a column of the same area.
    const squeeze = Math.min(1, half / radius);
    const stretch = 1 / squeeze;
    for (let i = 0; i < n; i++) {
      const r = SPIRAL * Math.sqrt(i + 0.5);
      const a = i * GOLDEN;
      this.sx[i] = Math.cos(a) * r * squeeze;
      // The front of the crowd stays at z = 0; it grows backwards (+z).
      this.sz[i] = (radius + Math.sin(a) * r) * stretch;
    }
    this.width = 2 * Math.min(radius, half);
    this.depth = 2 * radius * stretch;
    this.shadow.scale.set(this.width + 1.4, this.depth + 1.4, 1);
    this.shadow.position.z = this.depth / 2;
    this.shadow.visible = n > 0;
  }

  /** Moves every soldier one frame; `anchorX` is where the squad is steering to. */
  update(dt: number, anchorX: number): void {
    this.time += dt;
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const t = this.time;
    let used = this.used;

    for (let i = 0; i < used; i++) {
      // Soldiers further back react later to steering, so the crowd bends through turns.
      const follow = 12 / (1 + this.sz[i] * 0.22);
      this.ax[i] += (anchorX - this.ax[i]) * Math.min(1, follow * dt);

      // A little drift per soldier so the crowd never stands perfectly still.
      const wx = Math.sin(t * 1.3 + i * 1.7) * 0.07;
      const wz = Math.cos(t * 1.1 + i * 2.3) * 0.07;
      const tx = this.ax[i] + this.sx[i] + wx;
      const tz = this.sz[i] + wz;
      this.vx[i] += ((tx - this.px[i]) * STIFF - this.vx[i] * DAMP) * dt;
      this.vz[i] += ((tz - this.pz[i]) * STIFF - this.vz[i] * DAMP) * dt;
      this.px[i] += this.vx[i] * dt;
      this.pz[i] += this.vz[i] * dt;

      let s = this.scale[i];
      let y = 0;
      if (this.dying[i] > 0) {
        this.dying[i] += dt * DIE;
        s = Math.max(0, 1 - this.dying[i]);
        y = -this.dying[i] * 0.6;
      } else {
        s = Math.min(1, s + dt * GROW);
      }
      this.scale[i] = s;

      // Turn towards the sideways motion, as if running there.
      const yaw = Math.max(-0.7, Math.min(0.7, -this.vx[i] * 0.12));
      const c = Math.cos(yaw) * s;
      const sn = Math.sin(yaw) * s;
      const o = i * 16;
      m[o] = c;
      m[o + 1] = 0;
      m[o + 2] = -sn;
      m[o + 3] = 0;
      m[o + 4] = 0;
      m[o + 5] = s;
      m[o + 6] = 0;
      m[o + 7] = 0;
      m[o + 8] = sn;
      m[o + 9] = 0;
      m[o + 10] = c;
      m[o + 11] = 0;
      m[o + 12] = this.px[i];
      m[o + 13] = y;
      m[o + 14] = this.pz[i];
      m[o + 15] = 1;
    }

    // Drop fallen soldiers from the end once they've disappeared.
    while (used > this.alive && this.dying[used - 1] >= 1) used--;
    this.used = used;
    this.mesh.count = used;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.shadow.position.x = anchorX;
  }

  /** Clears the crowd at once, e.g. when a horde is recycled. */
  clear(): void {
    this.alive = 0;
    this.used = 0;
    this.mesh.count = 0;
    this.shadow.visible = false;
  }
}

let blob: THREE.Texture | null = null;
function blobTexture(): THREE.Texture {
  if (blob) return blob;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 32);
  g.addColorStop(0, 'rgba(0,0,0,0.85)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  blob = new THREE.CanvasTexture(c);
  return blob;
}
