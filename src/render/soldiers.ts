import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * A trooper is one low-poly mesh (about 150 triangles) drawn with GPU instancing, so a whole crowd
 * is a single draw call. Walking is done in the vertex shader from the instance id: the CPU never
 * touches individual soldiers after the formation is laid out.
 *
 * Every vertex carries:
 *   aPart.x  0 = rigid, 1 = left leg, 2 = right leg   aPart.y  hip height (leg pivot)
 *   aKind    0 = fixed colour, 1 = team armour, 2 = team glow (visor, energy cells)
 */

const RIGID = 0;
const LEG_L = 1;
const LEG_R = 2;
const FIXED = 0;
const ARMOUR = 1;
const GLOW = 2;

const HIP = 0.78;
const DARK = new THREE.Color('#20242c');
const MID = new THREE.Color('#3a414e');

function part(
  shape: [number, number, number] | THREE.BufferGeometry,
  at: [number, number, number],
  kind: number,
  limb = RIGID,
  color = DARK,
): THREE.BufferGeometry {
  const base = Array.isArray(shape) ? new THREE.BoxGeometry(...shape) : shape;
  const g = base.index ? base.toNonIndexed() : base;
  g.translate(...at);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  const parts = new Float32Array(n * 2);
  const kinds = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    colors.set([color.r, color.g, color.b], i * 3);
    parts.set([limb, HIP], i * 2);
    kinds[i] = kind;
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.setAttribute('aPart', new THREE.BufferAttribute(parts, 2));
  g.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  g.deleteAttribute('uv');
  return g;
}

/** The trooper, facing -z, feet at y = 0, about 1.8 units tall. */
export function trooperGeometry(): THREE.BufferGeometry {
  const parts = [
    // Legs: armoured shins over dark under-suit.
    part([0.17, 0.5, 0.2], [-0.12, 0.53, 0], FIXED, LEG_L, MID),
    part([0.19, 0.34, 0.24], [-0.12, 0.17, -0.02], ARMOUR, LEG_L),
    part([0.17, 0.5, 0.2], [0.12, 0.53, 0], FIXED, LEG_R, MID),
    part([0.19, 0.34, 0.24], [0.12, 0.17, -0.02], ARMOUR, LEG_R),
    // Torso, chest plate, backpack with an energy cell.
    part([0.46, 0.56, 0.3], [0, 1.08, 0], FIXED, RIGID, MID),
    part([0.5, 0.34, 0.12], [0, 1.18, -0.14], ARMOUR),
    part([0.34, 0.4, 0.16], [0, 1.12, 0.21], FIXED, RIGID, MID),
    part([0.05, 0.16, 0.02], [0, 1.12, 0.3], GLOW),
    // Shoulder pads.
    part([0.17, 0.12, 0.26], [-0.29, 1.33, 0], ARMOUR),
    part([0.17, 0.12, 0.26], [0.29, 1.33, 0], ARMOUR),
    // Arms holding the rifle forward.
    part([0.13, 0.13, 0.42], [-0.26, 1.1, -0.2], FIXED, RIGID, MID),
    part([0.13, 0.13, 0.42], [0.22, 1.12, -0.18], FIXED, RIGID, MID),
    // Helmet and visor.
    part(new THREE.IcosahedronGeometry(0.175, 1).scale(1, 0.92, 1.08), [0, 1.56, 0], ARMOUR),
    part([0.24, 0.07, 0.05], [0, 1.56, -0.165], GLOW),
    // Rifle with a glowing muzzle and a stripe.
    part([0.08, 0.13, 0.78], [0.08, 1.16, -0.44], FIXED),
    part([0.03, 0.03, 0.5], [0.08, 1.24, -0.46], GLOW),
    part([0.06, 0.06, 0.05], [0.08, 1.16, -0.85], GLOW),
  ];
  const g = mergeGeometries(parts);
  g.computeBoundingSphere();
  return g;
}

export interface Team {
  armour: THREE.ColorRepresentation;
  glow: THREE.ColorRepresentation;
}

/** Shared clock for every animated material. */
export const clock = { value: 0 };

export function trooperMaterial(team: Team): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
  const armour = { value: new THREE.Color(team.armour) };
  const glow = { value: new THREE.Color(team.glow) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.uniforms.uArmour = armour;
    shader.uniforms.uGlow = glow;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aPart;
        attribute float aKind;
        uniform float uTime;
        uniform vec3 uArmour;
        uniform vec3 uGlow;
        varying float vGlow;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = aKind > 1.5 ? uGlow : (aKind > 0.5 ? uArmour : vColor.rgb);
        vGlow = aKind > 1.5 ? 1.0 : 0.0;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        // A per-soldier phase from the instance id, so the crowd doesn't march in lockstep.
        float phase = fract(sin(float(gl_InstanceID) * 12.9898) * 43758.5453) * 6.2831;
        float swing = sin(uTime * 9.0 + phase);
        if (aPart.x > 0.5) {
          float a = swing * 0.6 * (aPart.x < 1.5 ? 1.0 : -1.0);
          float c = cos(a), s = sin(a);
          float y = transformed.y - aPart.y;
          float z = transformed.z;
          transformed.y = aPart.y + c * y - s * z;
          transformed.z = s * y + c * z;
        }
        transformed.y += abs(swing) * 0.05;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGlow;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow * 1.6;`,
      );
  };
  return mat;
}

const tmp = new THREE.Matrix4();

/**
 * A crowd of troopers in formation. The true unit count lives in the game state; the crowd draws
 * at most `cap` of them and lays them out in ranks.
 */
export class Crowd {
  readonly group = new THREE.Group();
  readonly mesh: THREE.InstancedMesh;
  private shadow: THREE.Mesh;
  private shown = -1;
  private spacing = 0.78;
  depth = 0;
  width = 0;

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    readonly capacity: number,
    private maxWidth: number,
    private facing: 1 | -1,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    // Instances spread far beyond the base geometry's bounds, so culling per mesh would be wrong.
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    if (facing === 1) this.mesh.rotation.y = Math.PI;

    // One soft blob shadow under the whole formation is far cheaper than shadow maps.
    const tex = blobTexture();
    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.7 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.position.y = 0.02;
    this.group.add(this.shadow, this.mesh);
  }

  /** Shows `n` soldiers (capped) and re-lays the formation if the number shown changed. */
  show(n: number, cap: number): void {
    const count = Math.max(0, Math.min(Math.floor(n), cap, this.capacity));
    if (count === this.shown) return;
    this.shown = count;
    // Big crowds pack tighter, like a blob, so they stay on screen.
    this.spacing = 0.78 - 0.18 * Math.min(1, Math.max(0, (count - 100) / 900));
    const maxCols = Math.max(1, Math.floor(this.maxWidth / this.spacing));
    // Wider than deep, like a battle line, until the lane is full.
    const cols = Math.min(maxCols, Math.max(1, Math.ceil(Math.sqrt(count * 2.2))));
    const rows = Math.ceil(count / cols);
    for (let i = 0; i < count; i++) {
      const r = Math.floor(i / cols);
      const inRow = r === rows - 1 ? count - r * cols : cols;
      const c = i % cols;
      const jx = (hash(i) - 0.5) * 0.18;
      const jz = (hash(i + 7919) - 0.5) * 0.18;
      tmp.makeTranslation((c - (inRow - 1) / 2) * this.spacing + jx, 0, r * this.spacing + jz);
      this.mesh.setMatrixAt(i, tmp);
    }
    this.mesh.count = count;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.width = Math.min(cols, count) * this.spacing;
    this.depth = rows * this.spacing;
    // Rows extend away from the facing direction.
    const back = this.facing === -1 ? 1 : -1;
    this.shadow.scale.set(this.width + 1.2, this.depth + 1.2, 1);
    this.shadow.position.z = (back * this.depth) / 2;
    this.shadow.visible = count > 0;
  }

  /** The x offset of a soldier in the front rank, for placing muzzles. */
  frontX(i: number): number {
    const cols = Math.max(1, Math.round(this.width / this.spacing));
    return ((i % cols) - (cols - 1) / 2) * this.spacing + 0.08;
  }
}

function hash(i: number): number {
  const s = Math.sin(i * 127.1) * 43758.5453;
  return s - Math.floor(s);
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
