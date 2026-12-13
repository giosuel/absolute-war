import * as THREE from 'three';
import type { BossBuilder } from './types';
import { Kit, type Part, type Palette, pulse } from './kit';

/*
 * Map 4, jungle river: the Swamp Skimmer (regular) and the Wading Strider (map boss), in jungle
 * camo with red enemy lights.
 */

/** Scatters camo patches over a top surface: flat boxes in the palette's second and brown tones. */
function camo(p: Part, c: Palette, x: number, y: number, z: number, w: number, d: number, n: number, seed: number): void {
  for (let i = 0; i < n; i++) {
    const r1 = Math.abs(Math.sin(seed * 12.7 + i * 7.1));
    const r2 = Math.abs(Math.sin(seed * 3.3 + i * 13.9));
    const r3 = Math.abs(Math.sin(seed * 5.1 + i * 4.7));
    p.box([0.6 + r3 * 1.2, 0.04, 0.5 + r1 * 0.9], [x + (r1 - 0.5) * (w - 1), y, z + (r2 - 0.5) * (d - 1)], i % 2 ? c.hull2 : c.metal, {
      rot: [0, r3 * 3, 0],
    });
  }
}

/** Tracks the stage's sideways motion, for banking while weaving. */
function weaveBank(group: THREE.Object3D): (dt: number) => number {
  let lastX = NaN;
  let v = 0;
  return (dt) => {
    const x = group.position.x;
    if (dt > 0 && !Number.isNaN(lastX)) v += ((x - lastX) / dt - v) * Math.min(1, dt * 4);
    lastX = x;
    return THREE.MathUtils.clamp(v * 0.04, -0.2, 0.2);
  };
}

/** A hovercraft with a big rear fan and a spray gun on its bow. */
export const swampSkimmer: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(8.6, 10, 0);
  const bank = weaveBank(kit.group);

  const hull = kit.part([0, 0, 0]);
  // Rubber skirt (an octagon stretched to 8.4 × 9.6), deck and cabin.
  const skirt = new THREE.CylinderGeometry(1, 1.08, 0.9, 8);
  skirt.rotateY(Math.PI / 8);
  skirt.scale(4.2, 1, 4.8);
  hull.add(skirt, [0, 0.75, 0], c.dark);
  hull.box([6.6, 0.7, 8.0], [0, 1.45, 0], c.hull, { vary: 0.12 });
  camo(hull, c, 0, 1.82, 0.4, 6.6, 7.4, 10, 1);
  hull.box([3.2, 1.4, 2.8], [0, 2.5, 0.2], c.hull2);
  hull.box([3.4, 0.2, 3.0], [0, 3.28, 0.2], c.hull);
  hull.box([2.8, 0.55, 0.1], [0, 2.75, 1.62], c.glass);
  hull.box([2.2, 0.12, 0.1], [0, 2.3, 1.64], c.glow, { glow: 1 });
  for (const s of [-1, 1]) {
    hull.box([0.5, 0.2, 0.1], [s * 2.7, 1.55, 4.02], c.lamp, { glow: 0.8 });
    hull.box([1.0, 0.8, 2.6], [s * 2.9, 2.2, -1.2], c.hull2);
    hull.cyl(0.35, 1.2, [s * 2.9, 2.2, 0.6], c.metal, { axis: 'z', seg: 8 });
  }
  // Fan duct with struts and rudders.
  const duct = new THREE.TorusGeometry(2.1, 0.26, 6, 16);
  hull.add(duct, [0, 4.0, -2.9], c.hull2);
  for (const s of [-1, 1]) {
    hull.box([0.25, 2.4, 0.4], [s * 1.8, 2.7, -2.9], c.hull2, { rot: [0, 0, s * 0.3] });
    hull.box([0.12, 3.0, 1.0], [s * 0.9, 4.0, -3.6], c.hull);
  }
  const fan = kit.part([0, 4.0, -2.85], hull);
  fan.cyl(0.35, 0.5, [0, 4.0, -2.85], c.metal, { axis: 'z', seg: 8 });
  for (let i = 0; i < 4; i++) fan.box([0.45, 3.8, 0.06], [0, 4.0, -2.85], c.dark, { rot: [0.25, 0, (i * Math.PI) / 4] });

  // Spray gun on the bow.
  const gun = kit.part([0, 1.8, 3.0], hull);
  gun.cyl(0.6, 0.4, [0, 2.0, 3.0], c.metal, { seg: 10 });
  gun.box([0.8, 0.7, 1.3], [0, 2.5, 3.1], c.hull2);
  gun.cyl(0.17, 1.8, [0, 2.6, 4.4], c.dark, { axis: 'z', seg: 6 });
  gun.cyl(0.24, 0.25, [0, 2.6, 5.25], c.glow, { axis: 'z', seg: 6, glow: 1 });
  gun.cyl(0.35, 0.9, [0, 2.75, 2.2], c.accent, { axis: 'x', seg: 8 });

  return kit.model((time, view) => {
    const tilt = bank(kit.dt);
    hull.pivot.position.y = view.dead ? -0.4 : 0.15 + Math.sin(time * 2.6) * 0.12;
    hull.pivot.rotation.z = -tilt + (view.dead ? 0 : Math.sin(time * 1.9) * 0.02);
    hull.pivot.rotation.x = view.dead ? 0 : Math.sin(time * 2.1) * 0.02;
    if (!view.dead) fan.pivot.rotation.z += kit.dt * 16;
    const spray = kit.ease('spray', view.attacking === 'spray' ? 1 : 0, 5);
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    gun.pivot.rotation.y = (view.dead ? 0 : Math.sin(time * 0.9) * 0.25) * (1 - spray) - side * 0.75 * spray;
    gun.pivot.rotation.x = -0.1 * spray;
    gun.glow.value = 0.4 + spray * 1.8 * pulse(time, 8);
  });
};

interface Leg {
  upper: Part;
  lower: Part;
  hip: THREE.Vector3;
  rest: THREE.Vector3;
  phase: number;
  side: number;
}

const L1 = 4.2;
const L2 = 5.8;
const DOWN = new THREE.Vector3(0, -1, 0);

/** Points a part's -y axis from `from` to `to` and puts its pivot at `from`. */
function aim(p: Part, from: THREE.Vector3, to: THREE.Vector3): void {
  p.pivot.position.copy(from);
  p.pivot.quaternion.setFromUnitVectors(DOWN, to.clone().sub(from).normalize());
}

/** A four-legged amphibious walker: armoured body on stilt legs, rocket pods, flare launcher. */
export const wadingStrider: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(11, 9, 0);
  const bank = weaveBank(kit.group);
  const BODY_Y = 6.3;

  const body = kit.part([0, BODY_Y, 0]);
  body.box([5.4, 2.8, 5.6], [0, BODY_Y, 0], c.hull, { vary: 0.12 });
  body.box([4.4, 0.7, 4.4], [0, BODY_Y + 1.6, -0.3], c.hull2);
  camo(body, c, 0, BODY_Y + 1.97, -0.3, 4.4, 4.4, 6, 3);
  body.box([5.2, 0.5, 0.5], [0, BODY_Y - 0.9, 2.95], c.hull2);
  // Sensor head with a glowing eye, flare launcher on top.
  body.ico(1.0, [0, BODY_Y + 0.3, 2.9], c.metal, { detail: 0 });
  body.box([1.2, 0.24, 0.1], [0, BODY_Y + 0.4, 3.85], c.glow, { glow: 1.2 });
  body.box([1.6, 0.8, 1.6], [0, BODY_Y + 2.3, -1.0], c.hull);
  body.cyl(0.5, 1.4, [0, BODY_Y + 3.0, -0.8], c.dark, { seg: 8, rot: [0.3, 0, 0] });
  body.cyl(0.52, 0.2, [0, BODY_Y + 3.65, -0.6], c.glow, { seg: 8, glow: 0.8, rot: [0.3, 0, 0] });
  for (const s of [-1, 1]) body.box([0.6, 0.6, 1.2], [s * 2.1, BODY_Y - 0.9, 0], c.dark);

  // Belly (x −1.5…1.5): a glowing grille behind a shutter that slides up when it's exposed.
  const belly = kit.part([0, BODY_Y - 1.7, 0], body);
  belly.box([3.0, 1.0, 3.0], [0, BODY_Y - 1.8, 0], c.dark);
  belly.box([2.6, 0.7, 0.08], [0, BODY_Y - 1.8, 1.52], c.glow, { glow: 1 });
  belly.box([2.6, 0.08, 2.6], [0, BODY_Y - 2.32, 0], c.glow, { glow: 1 });
  const shutter = kit.part([0, BODY_Y - 1.8, 1.62], body);
  shutter.box([2.9, 0.9, 0.12], [0, BODY_Y - 1.8, 1.62], c.hull2);

  // Rocket pods (x ±2.5…3.9) are shield parts, each with a 3 × 3 grid of glowing tubes.
  const pods = [-1, 1].map((s) => {
    const p = kit.part([s * 3.2, BODY_Y + 0.2, 0.3], body, s < 0 ? 'pod-l' : 'pod-r');
    p.box([1.4, 1.8, 3.0], [s * 3.2, BODY_Y + 0.2, 0.3], c.hull2);
    p.box([0.6, 0.4, 1.0], [s * 2.6, BODY_Y + 0.2, 0], c.dark);
    for (let i = 0; i < 9; i++) {
      p.box([0.28, 0.28, 0.06], [s * 3.2 + ((i % 3) - 1) * 0.4, BODY_Y + 0.2 + (Math.floor(i / 3) - 1) * 0.5, 1.82], c.glow, { glow: 1 });
    }
    return p;
  });

  // Legs: hips under the body corners; knees found by two-bone IK each frame.
  const legs: Leg[] = [];
  for (const [sx, sz, phase] of [[-1, 1, 0], [1, 1, 0.5], [1, -1, 0.25], [-1, -1, 0.75]] as const) {
    const hip = new THREE.Vector3(sx * 2.2, BODY_Y - 0.6, sz * 1.8);
    const upper = kit.part([hip.x, hip.y, hip.z]);
    upper.box([1.0, L1, 1.0], [hip.x, hip.y - L1 / 2, hip.z], c.hull, { vary: 0.1 });
    upper.box([1.15, L1 * 0.45, 0.7], [hip.x, hip.y - L1 * 0.4, hip.z + 0.2], c.hull2);
    upper.cyl(0.18, L1 * 0.7, [hip.x + 0.42, hip.y - L1 / 2, hip.z], c.metal, { seg: 6 });
    upper.cyl(0.5, 0.8, [hip.x, hip.y, hip.z], c.dark, { axis: 'x', seg: 8 });
    const lower = kit.part([hip.x, hip.y, hip.z]);
    lower.ico(0.65, [hip.x, hip.y, hip.z], c.metal, { detail: 0 });
    lower.box([0.75, L2, 0.75], [hip.x, hip.y - L2 / 2, hip.z], c.hull2);
    lower.box([0.95, L2 * 0.3, 0.95], [hip.x, hip.y - L2 * 0.78, hip.z], c.dark);
    // A round pad, so it looks right whatever angle the shin is at.
    lower.ico(0.7, [hip.x, hip.y - L2, hip.z], c.dark, { detail: 0, scale: [1, 0.6, 1] });
    legs.push({ upper, lower, hip, rest: new THREE.Vector3(sx * 4.8, 0.15, sz * 3.2), phase, side: sx });
  }

  const H = new THREE.Vector3();
  const F = new THREE.Vector3();
  const K = new THREE.Vector3();
  const u = new THREE.Vector3();
  const b = new THREE.Vector3();
  const bodyQ = new THREE.Quaternion();

  return kit.model((time, view) => {
    const a = view.attacking;
    const exposed = view.exposed.has('belly');
    const tilt = bank(kit.dt);
    const stomp = kit.ease('stomp', a === 'stilt-stomp' ? 1 : 0, 5);
    const mines = kit.ease('mines', a === 'river-mines' ? 1 : 0, 2.5);
    const flares = kit.ease('flares', a === 'flares' ? 1 : 0, 5);
    const rear = kit.ease('rear', exposed ? 1 : 0, 4);
    const dead = kit.ease('dead', view.dead ? 1 : 0, 2);

    // River Mines: the body sinks towards the water; exposed: it rears up, belly shown.
    const y = BODY_Y - 1.6 * mines + 0.5 * rear - 2.8 * dead + Math.sin(time * 4.6) * 0.08 * (1 - dead);
    body.pivot.position.set(0, y, 0);
    body.pivot.rotation.set(-0.12 * rear + 0.2 * dead, 0, -tilt + 0.15 * dead);
    bodyQ.setFromEuler(body.pivot.rotation);
    // (Both hang under the body, so their positions are relative to its pivot.)
    shutter.pivot.position.y = -1.8 + 1.0 * rear;
    belly.pivot.position.y = -1.7 - 0.35 * rear;
    belly.glow.value = 0.2 + rear * (1.3 + pulse(time, 4));

    for (const p of pods) p.glow.value = 0.5 + flares * 1.6 * pulse(time, 7);
    body.glow.value = 0.8 + flares * 1.5 + mines * pulse(time, 3);

    // Walk: feet plant and slide back with the river, then swing forward (a slow crawl gait).
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    for (const leg of legs) {
      H.copy(leg.hip).sub(body.at).applyQuaternion(bodyQ).add(body.pivot.position);
      const t = (time * 0.75 + leg.phase) % 1;
      const duty = 0.7;
      const stride = 3.2 * (1 - dead);
      F.copy(leg.rest);
      if (t < duty) F.z += stride * (t / duty - 0.5);
      else {
        const s = (t - duty) / (1 - duty);
        F.z += stride * (0.5 - s);
        F.y += Math.sin(s * Math.PI) * 1.3 * (1 - dead);
      }
      F.x += leg.side * (0.6 * mines + 1.2 * dead);
      // Stilt Stomp: the front leg on the stomping side rears up high.
      if (leg.rest.z > 0 && leg.side === side) {
        F.y = THREE.MathUtils.lerp(F.y, 4.2, stomp);
        F.z = THREE.MathUtils.lerp(F.z, leg.rest.z + 1.6, stomp);
        F.x = THREE.MathUtils.lerp(F.x, leg.rest.x + leg.side * 0.4, stomp);
      }
      // Two-bone IK, knee bending up and outward.
      const d = Math.min(H.distanceTo(F), L1 + L2 - 0.01);
      u.copy(F).sub(H).normalize();
      F.copy(H).addScaledVector(u, d);
      b.set(leg.side, 1.6, 0).addScaledVector(u, -(leg.side * u.x + 1.6 * u.y)).normalize();
      const along = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
      const up = Math.sqrt(Math.max(0, L1 * L1 - along * along));
      K.copy(H).addScaledVector(u, along).addScaledVector(b, up);
      aim(leg.upper, H, K);
      aim(leg.lower, K, F);
    }
  });
};
