import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/*
 * The built-in trooper, which stands in when the soldier models (see vat.ts) can't be loaded, and
 * the uniforms both are dressed in.
 *
 * A trooper is one low-poly mesh (about 150 triangles) drawn with GPU instancing, so a whole crowd
 * is a single draw call. Walking is done in the vertex shader from the instance id: the CPU never
 * touches individual soldiers after the formation is laid out.
 *
 * Every vertex carries:
 *   aPart.x  0 = rigid, 1 = left leg, 2 = right leg   aPart.y  hip height (leg pivot)
 *   aKind    0 = fixed colour, 1 = team armour, 2 = team glow (visor, energy cells),
 *            3 = team cloth (the under-suit)
 */

const RIGID = 0;
const LEG_L = 1;
const LEG_R = 2;
const FIXED = 0;
const ARMOUR = 1;
const GLOW = 2;
const CLOTH = 3;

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
    part([0.17, 0.5, 0.2], [-0.12, 0.53, 0], CLOTH, LEG_L, MID),
    part([0.19, 0.34, 0.24], [-0.12, 0.17, -0.02], ARMOUR, LEG_L),
    part([0.17, 0.5, 0.2], [0.12, 0.53, 0], CLOTH, LEG_R, MID),
    part([0.19, 0.34, 0.24], [0.12, 0.17, -0.02], ARMOUR, LEG_R),
    // Torso, chest plate, backpack with an energy cell.
    part([0.46, 0.56, 0.3], [0, 1.08, 0], CLOTH, RIGID, MID),
    part([0.5, 0.34, 0.12], [0, 1.18, -0.14], ARMOUR),
    part([0.34, 0.4, 0.16], [0, 1.12, 0.21], CLOTH, RIGID, MID),
    part([0.05, 0.16, 0.02], [0, 1.12, 0.3], GLOW),
    // Shoulder pads.
    part([0.17, 0.12, 0.26], [-0.29, 1.33, 0], ARMOUR),
    part([0.17, 0.12, 0.26], [0.29, 1.33, 0], ARMOUR),
    // Arms holding the rifle forward.
    part([0.13, 0.13, 0.42], [-0.26, 1.1, -0.2], CLOTH, RIGID, MID),
    part([0.13, 0.13, 0.42], [0.22, 1.12, -0.18], CLOTH, RIGID, MID),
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
  /** The under-suit; dark grey if left out. */
  cloth?: THREE.ColorRepresentation;
}

/** Shared clock for every animated material. */
export const clock = { value: 0 };

export function trooperMaterial(team: Team): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.35 });
  const armour = { value: new THREE.Color(team.armour) };
  const glow = { value: new THREE.Color(team.glow) };
  const cloth = { value: new THREE.Color(team.cloth ?? MID) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = clock;
    shader.uniforms.uArmour = armour;
    shader.uniforms.uGlow = glow;
    shader.uniforms.uCloth = cloth;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec2 aPart;
        attribute float aKind;
        uniform float uTime;
        uniform vec3 uArmour;
        uniform vec3 uGlow;
        uniform vec3 uCloth;
        varying float vGlow;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vColor.rgb = aKind > 2.5 ? uCloth : (aKind > 1.5 ? uGlow : (aKind > 0.5 ? uArmour : vColor.rgb));
        vGlow = aKind > 1.5 && aKind < 2.5 ? 1.0 : 0.0;`,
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

/**
 * The squad's uniform per map, so it belongs in each setting: armour plates, under-suit, and the
 * cyan visor that marks the player's side on every map (enemies glow red).
 */
export const UNIFORMS: Team[] = [
  { armour: '#c9ad78', cloth: '#7d6a48', glow: '#59e0ff' }, // desert tan
  { armour: '#5d7aa0', cloth: '#2e3d55', glow: '#6fe6ff' }, // navy
  { armour: '#e6eaee', cloth: '#8b949c', glow: '#59e0ff' }, // snow camo
  { armour: '#6f8a42', cloth: '#3d4f27', glow: '#59e0ff' }, // jungle green
  { armour: '#9aa2aa', cloth: '#4a5058', glow: '#59e0ff' }, // urban grey, light enough for the night
  { armour: '#8f9e6a', cloth: '#3a4232', glow: '#59e0ff' }, // assault olive
];
