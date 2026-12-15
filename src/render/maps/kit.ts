import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rng } from '../../core/rng';
import { LANE_SPLIT, LANE_WIDTH } from '../../game/balance';
import type { MapScene } from './types';

/*
 * Shared tools for the map builders. A map is a few long textured planes (road, ground, water)
 * whose textures scroll, plus props laid out in a tile of fixed length that repeats along the
 * road. Each tile's props are merged into one geometry per material and drawn as one instanced
 * mesh, so a whole map costs a handful of draw calls however many props it has.
 */

/** The road runs from NEAR_Z (behind the camera) to FAR_Z (deep in the fog). */
export const NEAR_Z = 30;
export const FAR_Z = -310;
export const LENGTH = NEAR_Z - FAR_Z;
export const HALF = LANE_WIDTH / 2;

/**
 * Paints the dashed lines between the three lanes into a road texture: `centre` is the road's
 * centre in px, `px` the px per world unit, and the dashes repeat `repeats` times per tile.
 */
export function laneLines(g: CanvasRenderingContext2D, s: number, centre: number, px: number, colour: string, width = 0.2, dash = 3, repeats = 2): void {
  g.fillStyle = colour;
  for (const side of [-1, 1]) {
    const x = centre + side * LANE_SPLIT * px - (width / 2) * px;
    for (let y = 0; y < s; y += s / repeats) g.fillRect(x, y + 0.5 * px, width * px, dash * px);
  }
}

export type Rand = () => number;

/** A random number in [a, b). */
export const range = (r: Rand, a: number, b: number): number => a + (b - a) * r();
/** -1 or +1. */
export const sign = (r: Rand): number => (r() < 0.5 ? -1 : 1);

export type Paint = (g: CanvasRenderingContext2D, s: number, r: Rand) => void;

/** A repeating sRGB canvas texture of `size` px, painted with seeded randomness. */
export function canvasTexture(size: number, seed: number, paint: Paint): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  paint(c.getContext('2d')!, size, rng(seed));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

/** Sprinkles `n` soft blotches of the given colours: cheap texture noise. */
export function blotches(g: CanvasRenderingContext2D, s: number, r: Rand, n: number, colours: string[], min: number, max: number, alpha = 0.25): void {
  g.save();
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const colour = colours[Math.floor(r() * colours.length)];
    g.fillStyle = colour;
    const x = r() * s;
    const y = r() * s;
    const rad = range(r, min, max);
    const squash = range(r, 0.5, 1);
    const turn = r() * Math.PI;
    const soft = rad > 6;
    // Drawn three times across the edges so the texture tiles without seams.
    for (const dx of [-s, 0, s]) {
      for (const dy of [-s, 0, s]) {
        if (x + dx + rad < 0 || x + dx - rad > s || y + dy + rad < 0 || y + dy - rad > s) continue;
        g.beginPath();
        g.ellipse(x + dx, y + dy, rad, rad * squash, turn, 0, Math.PI * 2);
        if (soft) {
          // A radial fade, so big blotches read as mottling rather than spots.
          const grad = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, rad);
          grad.addColorStop(0, colour);
          // Fade to the same colour at zero alpha: 'transparent' would fade through black.
          grad.addColorStop(1, colour.length === 7 ? colour + '00' : 'transparent');
          g.fillStyle = grad;
        }
        g.fill();
      }
    }
  }
  g.restore();
}

/** Thin wandering cracks, wrapped at the texture's edges. */
export function cracks(g: CanvasRenderingContext2D, s: number, r: Rand, n: number, colour: string, width: number): void {
  g.save();
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    let x = r() * s;
    let y = r() * s;
    let a = r() * Math.PI * 2;
    const steps = 4 + Math.floor(r() * 8);
    for (let k = 0; k < steps; k++) {
      const nx = x + Math.cos(a) * 14;
      const ny = y + Math.sin(a) * 14;
      for (const dx of [-s, 0, s]) {
        for (const dy of [-s, 0, s]) {
          g.beginPath();
          g.moveTo(x + dx, y + dy);
          g.lineTo(nx + dx, ny + dy);
          g.stroke();
        }
      }
      x = nx;
      y = ny;
      a += range(r, -0.9, 0.9);
    }
  }
  g.restore();
}

/**
 * A flat strip along the road (road, ground, water) whose texture scrolls with the distance run.
 * `tile` is how many world units one texture repeat covers along z.
 */
export class Strip {
  readonly mesh: THREE.Mesh;
  constructor(
    readonly texture: THREE.Texture,
    material: THREE.MeshStandardMaterial,
    width: number,
    readonly tile: number,
    x = 0,
    y = 0,
    tileX = width,
  ) {
    texture.repeat.set(width / tileX, LENGTH / tile);
    material.map = texture;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, LENGTH), material);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.set(x, y, NEAR_Z - LENGTH / 2);
  }

  scroll(distance: number): void {
    // Kept in [0, 1) so the offset never loses float precision on long runs.
    this.texture.offset.y = (distance / this.tile) % 1;
  }
}

/** Where and how a part sits: position, rotation (radians) and scale. */
export interface Place {
  x?: number;
  y?: number;
  z?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Uniform scale, multiplied with the per-axis ones. */
  s?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpP = new THREE.Vector3();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();

export function placeMatrix(p: Place, out = tmpM): THREE.Matrix4 {
  const s = p.s ?? 1;
  tmpE.set(p.rx ?? 0, p.ry ?? 0, p.rz ?? 0, 'YXZ');
  tmpQ.setFromEuler(tmpE);
  tmpP.set(p.x ?? 0, p.y ?? 0, p.z ?? 0);
  tmpS.set((p.sx ?? 1) * s, (p.sy ?? 1) * s, (p.sz ?? 1) * s);
  return out.compose(tmpP, tmpQ, tmpS);
}

/**
 * Collects coloured, placed copies of simple geometries and merges them into one. Colours may go
 * above 1 for glowing parts (they feed the bloom pass).
 */
export class Parts {
  private list: THREE.BufferGeometry[] = [];
  private r: Rand;

  constructor(seed = 1) {
    this.r = rng(seed);
  }

  /** Adds `geo` at `p` in `colour`; `vary` darkens or lightens the copy by up to that fraction. */
  add(geo: THREE.BufferGeometry, colour: THREE.ColorRepresentation, p: Place, vary = 0, intensity = 1): this {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name);
    }
    g.applyMatrix4(placeMatrix(p));
    tmpC.set(colour).multiplyScalar(intensity * (1 + (this.r() * 2 - 1) * vary));
    const n = g.attributes.position.count;
    // A geometry with its own vertex colours (a fading disc) is tinted rather than overwritten.
    const own = g.getAttribute('color');
    const c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const k = own ? own.getX(i) : 1;
      c[i * 3] = tmpC.r * k;
      c[i * 3 + 1] = tmpC.g * k;
      c[i * 3 + 2] = tmpC.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.list.push(g);
    return this;
  }

  get empty(): boolean {
    return this.list.length === 0;
  }

  build(): THREE.BufferGeometry {
    const g = mergeGeometries(this.list, false)!;
    for (const x of this.list) x.dispose();
    this.list = [];
    return g;
  }
}

/**
 * Scenery laid out in a tile of `period` units (local z from 0 to -period) and repeated along the
 * whole road. Scrolling moves the group by the distance modulo the period, so the wrap is
 * invisible: every copy moves onto the place of its neighbour.
 */
export class Tiles {
  readonly group = new THREE.Group();
  private copies: number;

  constructor(readonly period: number) {
    // One more copy than the road needs, so the far end is still covered just before a wrap.
    this.copies = Math.ceil(LENGTH / period) + 1;
  }

  /** Adds `parts` drawn with `material` as one instanced mesh (one draw call). */
  add(parts: Parts, material: THREE.Material): THREE.InstancedMesh | null {
    if (parts.empty) return null;
    const mesh = new THREE.InstancedMesh(parts.build(), material, this.copies);
    for (let k = 0; k < this.copies; k++) {
      mesh.setMatrixAt(k, tmpM.makeTranslation(0, 0, NEAR_Z - k * this.period));
    }
    mesh.frustumCulled = false;
    this.group.add(mesh);
    return mesh;
  }

  scroll(distance: number): void {
    this.group.position.z = distance % this.period;
  }
}

/** The lit material for props: vertex colours, flat shaded for the faceted, modelled-in-code look. */
export function propMaterial(roughness = 0.9, metalness = 0): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness, metalness });
}

/** The unlit material for lamps, windows and fires: bright vertex colours that bloom. */
export function glowMaterial(): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({ vertexColors: true });
}

/** Frees every geometry, material and texture under `group`. */
export function disposeGroup(group: THREE.Object3D): void {
  group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
}

// Base geometries, shared by the builders (Parts copies them, so they are never modified).
export const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
  /** A box centred on its origin (for beams and cables). */
  cbox: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 8).translate(0, 0.5, 0),
  cyl5: new THREE.CylinderGeometry(0.5, 0.5, 1, 5).translate(0, 0.5, 0),
  cone: new THREE.ConeGeometry(0.5, 1, 7).translate(0, 0.5, 0),
  /** A three-sided cone: leaves, fronds and blades, where facets don't show. */
  spike: new THREE.ConeGeometry(0.5, 1, 3).translate(0, 0.5, 0),
  rock: new THREE.DodecahedronGeometry(0.5, 0),
  ico: new THREE.IcosahedronGeometry(0.5, 0),
  blob: new THREE.IcosahedronGeometry(0.5, 1),
  dome: new THREE.SphereGeometry(0.5, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2),
  plane: new THREE.PlaneGeometry(1, 1),
  torus: new THREE.TorusGeometry(0.5, 0.05, 3, 10),
};

/** A flat disc lying on the ground, bright in the middle and black at the rim (for additive light pools). */
export function fadeDisc(): THREE.BufferGeometry {
  const g = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  // CircleGeometry's first vertex is the centre; the rest are on the rim.
  c[0] = c[1] = c[2] = 1;
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Additive, unlit and not writing depth: for soft light pools and glows that only add light. */
export function additiveMaterial(): THREE.MeshBasicMaterial {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
  // Fog would blend added light towards the fog colour, so distant pools would glow in it; fade
  // them out with distance instead.
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        gl_FragColor.rgb *= 1.0 - smoothstep(fogNear, fogFar, vFogDepth);
      #endif`,
    );
  };
  return m;
}

/** A beam (centred box) from point a to point b with the given thickness. */
export function beam(a: THREE.Vector3Like, b: THREE.Vector3Like, thick: number): Place {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  const len = Math.hypot(dx, dy, dz);
  // Yaw about y, then pitch about x, so the box's z axis points from a to b.
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    z: (a.z + b.z) / 2,
    ry: Math.atan2(dx, dz),
    rx: -Math.atan2(dy, Math.hypot(dx, dz)),
    sx: thick,
    sy: thick,
    sz: len,
  };
}

/** Anything that follows the distance run. */
export interface Scroller {
  scroll(distance: number): void;
}

/** The settings part of a MapScene. */
export type MapLook = Pick<MapScene, 'sky' | 'fogNear' | 'fogFar' | 'hemi' | 'sun' | 'bloom' | 'exposure' | 'enemy'>;

/** Puts a map together: its look, its scrolling parts and an optional animation. */
export function assemble(group: THREE.Group, look: MapLook, scrollers: Scroller[], update?: (time: number) => void): MapScene {
  return {
    group,
    ...look,
    scroll: (d) => {
      for (const s of scrollers) s.scroll(d);
    },
    update,
    dispose: () => disposeGroup(group),
  };
}
