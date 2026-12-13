import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RUN_SPEED } from '../../game/balance';
import type { BossSpec } from '../../game/level';
import type { BossModel, BossView } from './types';

/*
 * Shared toolkit for boss models. A boss is a tree of parts; each part is a pivot group holding one
 * mesh merged from boxes, cylinders and icosahedra with vertex colours, so a boss costs one draw
 * call per moving part. All coordinates handed to the kit are boss coordinates (origin on the ground
 * at the boss's centre, +z towards the squad); a part's pivot is only the point it turns about.
 *
 * Every vertex carries:
 *   color   its colour (linear)
 *   aGlow   0 = lit surface, > 0 = self-lit (enemy lights, weak points), scaled by the part's glow
 *   aSpin   x: 0 = rigid, 1 = wheel (turns about the x axis through y = a, z = b),
 *           2 / 3 = track shoe sliding along z (+ / -) with its centre at a, on a run from b, length c
 */

type V3 = [number, number, number];
export type ColorIn = THREE.ColorRepresentation;

/** Per-map colours. Glow colours are pushed above 1 in the shader so they catch the bloom. */
export interface Palette {
  hull: THREE.Color;
  hull2: THREE.Color;
  dark: THREE.Color;
  metal: THREE.Color;
  accent: THREE.Color;
  glow: THREE.Color;
  lamp: THREE.Color;
  glass: THREE.Color;
}

const pal = (hull: string, hull2: string, dark: string, metal: string, accent: string, glow: string, lamp: string): Palette => ({
  hull: new THREE.Color(hull),
  hull2: new THREE.Color(hull2),
  dark: new THREE.Color(dark),
  metal: new THREE.Color(metal),
  accent: new THREE.Color(accent),
  glow: new THREE.Color(glow),
  lamp: new THREE.Color(lamp),
  glass: new THREE.Color('#101418'),
});

/** By map index: sand, navy grey, olive, jungle camo, black with amber, fortress red-black. */
export const PALETTES: Palette[] = [
  pal('#bf9a5e', '#86683f', '#2a2520', '#5d554c', '#7a3b22', '#ff3a14', '#ffaa2a'),
  pal('#6a7786', '#4b5664', '#1c2026', '#717b86', '#d6aa2a', '#ff3424', '#ffb03a'),
  pal('#6f7442', '#54592f', '#23251b', '#5c5a52', '#d9a522', '#ff4a16', '#ffb030'),
  pal('#5c6b36', '#394526', '#1f2318', '#6b5636', '#7c6a3e', '#ff3a1a', '#ffa82a'),
  pal('#303238', '#1f2024', '#0e0f11', '#3a3b40', '#c88a1e', '#ff2a18', '#ffa624'),
  pal('#9a2c21', '#5c1a15', '#1b1818', '#6a6262', '#c42a1c', '#ff3a14', '#ffae30'),
];

export const WHITE = new THREE.Color('#ffffff');

export interface ShapeOpts {
  /** Euler rotation in radians, applied before the shape is moved into place. */
  rot?: V3;
  /** Self-lit strength (see aGlow). */
  glow?: number;
  /** Wheel: turns about the x axis through the shape's own centre. */
  wheel?: boolean;
  /** Track shoe: slides along z on the run [z0, z0 + len] (boss coords), dir +1 or -1. */
  tread?: { z0: number; len: number; dir: 1 | -1 };
  /** Varies each triangle's brightness by up to this share (rock, camo). */
  vary?: number;
}

const GLOW_GAIN = 3.2;

/** Ties the boss materials' shared uniforms to one per-boss object. */
interface Shared {
  uFlash: { value: number };
  uDark: { value: number };
}

export class Part {
  readonly pivot = new THREE.Group();
  readonly at: THREE.Vector3;
  readonly glow = { value: 1 };
  readonly spin = { value: 0 };
  readonly tread = { value: 0 };
  /** Overrides the glow vertices' colour: rgb and the mix amount. */
  readonly tint = { value: new THREE.Vector4(0, 0, 0, 0) };
  mesh: THREE.Mesh | null = null;
  readonly material: THREE.MeshStandardMaterial;
  private geoms: THREE.BufferGeometry[] = [];
  /** Break-off state once destroyed. */
  broken: { t0: number; v: THREE.Vector3; w: THREE.Vector3; home: THREE.Vector3 } | null = null;

  constructor(shared: Shared, at: V3) {
    this.at = new THREE.Vector3(...at);
    this.material = bossMaterial(shared, this);
  }

  box(size: V3, at: V3, color: ColorIn, o: ShapeOpts = {}): this {
    return this.add(new THREE.BoxGeometry(...size), at, color, o);
  }

  /** A cylinder along `axis` (default y). */
  cyl(r: number, h: number, at: V3, color: ColorIn, o: ShapeOpts & { axis?: 'x' | 'y' | 'z'; seg?: number; r2?: number } = {}): this {
    const g = new THREE.CylinderGeometry(r, o.r2 ?? r, h, o.seg ?? 10);
    if (o.axis === 'x') g.rotateZ(Math.PI / 2);
    if (o.axis === 'z') g.rotateX(Math.PI / 2);
    return this.add(g, at, color, o);
  }

  /** An icosahedron; `jitter` dents it into a rock (shared corners move together, so no cracks). */
  ico(r: number, at: V3, color: ColorIn, o: ShapeOpts & { detail?: number; scale?: V3; jitter?: number } = {}): this {
    const g = new THREE.IcosahedronGeometry(r, o.detail ?? 0);
    if (o.jitter) {
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453;
        const k = 1 + (h - Math.floor(h) - 0.5) * 2 * o.jitter;
        pos.setXYZ(i, x * k, y * k, z * k);
      }
      g.computeVertexNormals();
    }
    if (o.scale) g.scale(...o.scale);
    return this.add(g, at, color, o);
  }

  add(shape: THREE.BufferGeometry, at: V3, color: ColorIn, o: ShapeOpts = {}): this {
    const g = shape.index ? shape.toNonIndexed() : shape;
    if (g !== shape) shape.dispose();
    if (o.rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...o.rot)));
    g.translate(at[0] - this.at.x, at[1] - this.at.y, at[2] - this.at.z);
    const n = g.attributes.position.count;
    const c = new THREE.Color(color);
    const colors = new Float32Array(n * 3);
    const glows = new Float32Array(n);
    const spins = new Float32Array(n * 4);
    const ly = at[1] - this.at.y;
    const lz = at[2] - this.at.z;
    let f = 1;
    for (let i = 0; i < n; i++) {
      if (o.vary && i % 3 === 0) f = 1 - o.vary * Math.abs(Math.sin(i * 91.7 + at[0] * 13.1 + at[2] * 7.3));
      colors.set([c.r * f, c.g * f, c.b * f], i * 3);
      glows[i] = o.glow ?? 0;
      if (o.wheel) spins.set([1, ly, lz, 0], i * 4);
      else if (o.tread) spins.set([o.tread.dir > 0 ? 2 : 3, lz, o.tread.z0 - this.at.z, o.tread.len], i * 4);
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('aGlow', new THREE.BufferAttribute(glows, 1));
    g.setAttribute('aSpin', new THREE.BufferAttribute(spins, 4));
    g.deleteAttribute('uv');
    this.geoms.push(g);
    return this;
  }

  /** Merges the shapes into this part's mesh. */
  build(): void {
    if (!this.geoms.length) return;
    const g = mergeGeometries(this.geoms);
    for (const s of this.geoms) s.dispose();
    this.geoms = [];
    g.computeBoundingSphere();
    this.mesh = new THREE.Mesh(g, this.material);
    this.pivot.add(this.mesh);
  }
}

function bossMaterial(shared: Shared, part: Part): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0.3 });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uFlash = shared.uFlash;
    shader.uniforms.uDark = shared.uDark;
    shader.uniforms.uGlow = part.glow;
    shader.uniforms.uSpin = part.spin;
    shader.uniforms.uTread = part.tread;
    shader.uniforms.uTint = part.tint;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aGlow;
        attribute vec4 aSpin;
        uniform float uSpin;
        uniform float uTread;
        uniform vec4 uTint;
        varying float vGlow;`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float sc = cos(uSpin), ss = sin(uSpin);
        if (aSpin.x > 0.5 && aSpin.x < 1.5) {
          objectNormal = vec3(objectNormal.x, sc * objectNormal.y - ss * objectNormal.z, ss * objectNormal.y + sc * objectNormal.z);
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (aSpin.x > 0.5 && aSpin.x < 1.5) {
          float wy = transformed.y - aSpin.y, wz = transformed.z - aSpin.z;
          transformed.y = aSpin.y + sc * wy - ss * wz;
          transformed.z = aSpin.z + ss * wy + sc * wz;
        } else if (aSpin.x > 1.5) {
          // Track shoes slide along their run and wrap, so the track seems to roll.
          float dir = aSpin.x > 2.5 ? -1.0 : 1.0;
          float nc = aSpin.z + mod(aSpin.y - aSpin.z + dir * uTread, aSpin.w);
          transformed.z += nc - aSpin.y;
        }`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vGlow = aGlow;
        if (aGlow > 0.0) vColor.rgb = mix(vColor.rgb, uTint.rgb, uTint.w);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uFlash;
        uniform float uDark;
        uniform float uGlow;
        varying float vGlow;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Lights that are switched off read as dark glass, not as bright paint.
        if (vGlow > 0.0) diffuseColor.rgb *= mix(0.3, 1.0, clamp(uGlow * (1.0 - uDark), 0.0, 1.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), uFlash * 0.35) * (1.0 - uDark * 0.65);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vColor.rgb * vGlow * uGlow * ${GLOW_GAIN.toFixed(2)} * (1.0 - uDark) + vec3(uFlash * 0.08);`,
      );
  };
  // Every boss material runs the same program; only the uniforms differ.
  mat.customProgramCacheKey = () => 'boss-kit';
  return mat;
}

const softShadowMaterial = (): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uOpacity: { value: 0.55 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uOpacity; varying vec2 vUv;
      void main() { float r = length(vUv); gl_FragColor = vec4(0.0, 0.0, 0.0, uOpacity * (1.0 - smoothstep(0.45, 1.0, r))); }`,
  });

/** A light beam: an additive cone fading towards its far end. Points along -y from its apex. */
export function beamMaterial(color: ColorIn, opacity: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: opacity } },
    vertexShader: `varying float vT;
      void main() { vT = clamp(-position.y, 0.0, 1.0); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uOpacity; varying float vT;
      void main() { float k = 1.0 - vT; gl_FragColor = vec4(uColor * uOpacity * k * k, 1.0); }`,
  });
}

/** A unit-length open truncated cone from the origin, widening along -y (scale it to size). */
export function beamGeometry(radius: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(radius * 0.3, radius, 1, 14, 1, true);
  g.translate(0, -0.5, 0);
  return g;
}

/** Eases `cur` towards `target` at `rate` per second, frame-rate independent. */
export const approach = (cur: number, target: number, rate: number, dt: number): number =>
  cur + (target - cur) * (1 - Math.exp(-rate * dt));

export const pulse = (time: number, hz: number): number => 0.5 + 0.5 * Math.sin(time * hz * Math.PI * 2);

const BREAK_TIME = 1.3;

/**
 * Owns a boss's parts, its shared uniforms and the behaviour every boss shares: hit flash, idle
 * wheels and tracks, the charge lurch, breaking off destroyed parts and the collapse on death.
 */
export class Kit {
  /** Placed by the stage; carries the spec's scale. */
  readonly group = new THREE.Group();
  /** Animated by the kit (lurch, collapse) under the stage's placement. */
  readonly root = new THREE.Group();
  readonly pal: Palette;
  private shared: Shared = { uFlash: { value: 0 }, uDark: { value: 0 } };
  private parts: Part[] = [];
  private named = new Map<string, Part>();
  private eased = new Map<string, number>();
  private extras: { geometry: THREE.BufferGeometry; material: THREE.Material }[] = [];
  private last = -1;
  private deadAt = -1;
  /** Seconds since the last update (0 on the first). */
  dt = 0;
  /** The road's speed under the boss, for wheels and tracks (it keeps pace with the squad). */
  roadSpeed = RUN_SPEED;

  constructor(readonly spec: BossSpec) {
    this.pal = PALETTES[spec.map] ?? PALETTES[0];
    this.group.add(this.root);
    this.group.scale.setScalar(spec.scale);
  }

  /** A new part with its pivot at `at` (boss coords), under `parent` or the root. */
  part(at: V3 = [0, 0, 0], parent?: Part, id?: string): Part {
    const p = new Part(this.shared, at);
    if (parent) {
      p.pivot.position.copy(p.at).sub(parent.at);
      parent.pivot.add(p.pivot);
    } else {
      p.pivot.position.copy(p.at);
      this.root.add(p.pivot);
    }
    this.parts.push(p);
    if (id) this.named.set(id, p);
    return p;
  }

  /** A soft dark blob on the ground under the boss, so it doesn't float. */
  shadow(w: number, d: number, z = 0): void {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const material = softShadowMaterial();
    const m = new THREE.Mesh(geometry, material);
    m.rotation.x = -Math.PI / 2;
    m.scale.set(w * 1.25, d * 1.25, 1);
    m.position.set(0, 0.04, z);
    m.renderOrder = -1;
    this.group.add(m);
    this.extras.push({ geometry, material });
  }

  /** A light beam under `parent`, starting at `at` (boss coords), pointing along -y of its own mesh. */
  beam(parent: Part, at: V3, radius: number, color: ColorIn, opacity: number): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
    const geometry = beamGeometry(radius);
    const material = beamMaterial(color, opacity);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(at[0] - parent.at.x, at[1] - parent.at.y, at[2] - parent.at.z);
    mesh.renderOrder = 2;
    parent.pivot.add(mesh);
    this.extras.push({ geometry, material });
    return { mesh, material };
  }

  build(): void {
    for (const p of this.parts) p.build();
  }

  /** Smoothly eased value by key; call once per frame per key. */
  ease(key: string, target: number, rate: number): number {
    const v = approach(this.eased.get(key) ?? target, target, rate, this.dt);
    this.eased.set(key, v);
    return v;
  }

  /** Shared per-frame work; call first in the boss's update. */
  update(time: number, view: BossView): void {
    this.dt = this.last < 0 ? 0 : Math.min(0.1, Math.max(0, time - this.last));
    this.last = time;
    this.shared.uFlash.value = view.dead ? 0 : Math.max(0, 1 - view.sinceHit / 0.1);

    // The charge: lurching forward in heavy shoves, nose down.
    const charge = this.ease('charge', view.charging || view.contact ? 1 : 0, 4);
    const shove = Math.max(0, Math.sin(time * 7));
    this.root.position.z = charge * (0.6 + shove * 0.7);
    this.root.rotation.x = charge * (0.04 + shove * 0.05);
    this.root.position.x = view.contact ? Math.sin(time * 37) * 0.12 : 0;

    if (view.dead) {
      if (this.deadAt < 0) this.deadAt = time;
      const k = Math.min(1, (time - this.deadAt) / 1.4);
      const e = 1 - (1 - k) * (1 - k);
      // Slumps nose-first and sideways, sinking into the road, lights going out.
      this.root.position.y = -0.9 * e;
      this.root.rotation.x = 0.14 * e;
      this.root.rotation.z = 0.1 * e;
      this.shared.uDark.value = e;
    } else {
      this.deadAt = -1;
      this.shared.uDark.value = 0;
      this.root.position.y = 0;
      this.root.rotation.z = 0;
    }

    for (const p of this.parts) if (p.broken) this.tumble(p, time);
  }

  /** Spins this part's wheels and slides its track shoes as if driving at road speed. */
  roll(p: Part, wheelRadius: number, stopped = false): void {
    if (stopped) return;
    p.spin.value -= (this.roadSpeed / wheelRadius) * this.dt;
    p.tread.value += this.roadSpeed * this.dt;
  }

  /** A shield part was shot off: it tumbles away, fades and is hidden. */
  breakOff(id: string): void {
    const p = this.named.get(id);
    if (!p || p.broken) return;
    const side = Math.sign(p.at.x) || (Math.random() < 0.5 ? -1 : 1);
    p.broken = {
      t0: -1,
      home: p.pivot.position.clone(),
      v: new THREE.Vector3(side * (1.5 + Math.random()), 4 + Math.random() * 1.5, 2.5 + Math.random()),
      w: new THREE.Vector3(2 + Math.random() * 2, (Math.random() - 0.5) * 3, side * (2 + Math.random() * 2)),
    };
    p.pivot.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | undefined;
      if (m && !(m instanceof THREE.ShaderMaterial)) m.transparent = true;
    });
  }

  private tumble(p: Part, time: number): void {
    const b = p.broken!;
    if (b.t0 < 0) b.t0 = time;
    const t = time - b.t0;
    if (t > BREAK_TIME) {
      p.pivot.visible = false;
      return;
    }
    p.pivot.position.set(b.home.x + b.v.x * t, Math.max(b.home.y - p.at.y + 0.3, b.home.y + b.v.y * t - 7 * t * t), b.home.z + b.v.z * t);
    p.pivot.rotation.set(b.w.x * t, b.w.y * t, b.w.z * t);
    const fade = 1 - Math.max(0, (t - 0.5) / (BREAK_TIME - 0.5));
    p.pivot.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material & { opacity: number; uniforms?: Record<string, { value: number }> };
      if (!m) return;
      if (m instanceof THREE.ShaderMaterial) m.uniforms.uOpacity.value = 0;
      else m.opacity = fade;
    });
    p.glow.value = 0;
  }

  dispose(): void {
    for (const p of this.parts) {
      p.mesh?.geometry.dispose();
      p.material.dispose();
    }
    for (const e of this.extras) {
      e.geometry.dispose();
      e.material.dispose();
    }
  }

  /** The BossModel around this kit, with the boss's own pose code. */
  model(update: (time: number, view: BossView) => void): BossModel {
    this.build();
    return {
      group: this.group,
      update: (time, view) => {
        this.update(time, view);
        update(time, view);
      },
      partDestroyed: (id) => this.breakOff(id),
      dispose: () => this.dispose(),
    };
  }
}

// ---- Shared running gear ----

/** A road wheel turning with its part's spin: tyre, hub and a bolt cross so the turning shows. */
export function wheel(p: Part, at: V3, r: number, width: number, pal: Palette): void {
  p.cyl(r, width, at, pal.dark, { axis: 'x', seg: 10, wheel: true });
  p.cyl(r * 0.55, width + 0.06, at, pal.metal, { axis: 'x', seg: 8, wheel: true });
  p.box([width + 0.1, r * 0.95, r * 0.2], at, pal.hull2, { wheel: true });
  p.box([width + 0.1, r * 0.2, r * 0.95], at, pal.hull2, { wheel: true });
}

/**
 * A track unit along z, centred at (x, z), from the ground up to `h`: the block, road wheels on
 * its outer side, a front sprocket, and shoes on the top run that slide as the part's tread grows.
 */
export function track(p: Part, x: number, z: number, len: number, w: number, h: number, pal: Palette, outer: 1 | -1): void {
  p.box([w, h * 0.72, len - h * 0.6], [x, h * 0.5, z], pal.dark);
  const r = h * 0.3;
  const n = Math.max(3, Math.round((len - h) / (r * 2.4)));
  for (let i = 0; i < n; i++) {
    const zi = z - (len - h) / 2 + ((len - h) * i) / (n - 1);
    p.cyl(r, 0.12, [x + outer * (w / 2 + 0.04), r + 0.05, zi], pal.metal, { axis: 'x', seg: 8, wheel: true });
  }
  for (const s of [-1, 1]) {
    p.cyl(h * 0.42, w * 0.95, [x, h * 0.48, z + (s * (len - h * 0.85)) / 2], pal.dark, { axis: 'x', seg: 8, wheel: true });
    p.box([w * 1.02, h * 0.18, h * 0.18], [x, h * 0.48, z + (s * (len - h * 0.85)) / 2], pal.metal, { wheel: true });
  }
  // Shoes evenly spaced over the run, so the wrap-around is seamless.
  const run = len - h * 0.6;
  const z0 = z - run / 2;
  const count = Math.round(run / 0.55);
  const shoe = run / count;
  for (let i = 0; i < count; i++) {
    p.box([w + 0.06, 0.12, shoe * 0.6], [x, h * 0.86 + 0.02, z0 + (i + 0.5) * shoe], pal.metal, { tread: { z0, len: run, dir: -1 } });
  }
}
