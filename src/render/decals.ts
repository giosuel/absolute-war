import * as THREE from 'three';
import { clock } from './soldiers';

/*
 * Warning markers on the road: one visual language for every attack and strike. A red outline
 * marks the zone, the fill grows towards the moment it lands (the fill is the timer), and it
 * flashes as it hits. White marks a safe zone (the gap in a wall of fire). All decals are one
 * instanced mesh.
 */

export const DANGER = 0;
export const SAFE = 1;
export const ADDS = 2;

export interface Decal {
  x0: number;
  x1: number;
  /** Near and far edge in world z (z1 < z0). */
  z0: number;
  z1: number;
  /** 0 … 1 while warning; above 1 just after landing (flash). */
  fill: number;
  kind: number;
}

const MAX = 64;

const vertex = /* glsl */ `
  attribute float aFill;
  attribute float aKind;
  varying vec2 vUv;
  varying float vFill;
  varying float vKind;
  varying vec2 vSize;
  void main() {
    vUv = uv;
    vFill = aFill;
    vKind = aKind;
    vSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;

const fragment = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  varying float vFill;
  varying float vKind;
  varying vec2 vSize;
  void main() {
    vec3 col = vKind < 0.5 ? vec3(1.0, 0.18, 0.12) : (vKind < 1.5 ? vec3(0.9, 1.0, 1.0) : vec3(0.3, 0.6, 1.0));
    // Outline about 0.25 units wide, whatever the decal's size.
    vec2 d = min(vUv, 1.0 - vUv) * vSize;
    float edge = 1.0 - smoothstep(0.12, 0.28, min(d.x, d.y));
    float hatch = step(0.5, fract((vUv.x * vSize.x + vUv.y * vSize.y) * 0.9 - uTime * 1.5));
    // The fill rises from the near edge (uv.y = 0) towards the far edge as time runs out.
    float filled = step(vUv.y, clamp(vFill, 0.0, 1.0));
    float pulse = 0.75 + 0.25 * sin(uTime * 14.0);
    float a = edge * 0.95 + filled * (0.28 + 0.12 * hatch) + 0.06;
    float flash = vFill > 1.0 ? (2.0 - vFill) : 0.0;
    a = max(a, flash * 0.85);
    if (vKind > 0.5 && vKind < 1.5) a = edge * 0.9 + 0.08;
    gl_FragColor = vec4(col * (1.4 + flash * 2.0) * pulse, a);
  }
`;

export class Decals {
  readonly mesh: THREE.InstancedMesh;
  private fill: THREE.InstancedBufferAttribute;
  private kind: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();

  constructor() {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateX(-Math.PI / 2);
    // After the rotation, uv.y = 0 is at +z (near the squad) and 1 at -z.
    this.fill = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    this.kind = new THREE.InstancedBufferAttribute(new Float32Array(MAX), 1);
    geo.setAttribute('aFill', this.fill);
    geo.setAttribute('aKind', this.kind);
    const mat = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      uniforms: { uTime: clock },
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 2;
  }

  set(decals: Decal[]): void {
    const n = Math.min(MAX, decals.length);
    for (let i = 0; i < n; i++) {
      const d = decals[i];
      const w = Math.max(0.1, d.x1 - d.x0);
      const l = Math.max(0.1, d.z0 - d.z1);
      this.m.makeScale(w, 1, l).setPosition((d.x0 + d.x1) / 2, 0.06, (d.z0 + d.z1) / 2);
      this.mesh.setMatrixAt(i, this.m);
      this.fill.setX(i, d.fill);
      this.kind.setX(i, d.kind);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.fill.needsUpdate = true;
    this.kind.needsUpdate = true;
  }
}
