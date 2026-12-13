import type { BossBuilder } from './types';
import { Kit, pulse, wheel } from './kit';

/*
 * Map 1, desert highway: the Plough Truck (regular) and the Dust Marshal (map boss), in sand
 * armour with red enemy lights.
 */

/** A six-wheeled truck behind a three-plate dozer blade, tossing burning fuel drums. */
export const ploughTruck: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(9.5, 11, 0.5);

  const body = kit.part([0, 0, 0]);
  // Chassis, lower hull and the cab facing the squad.
  body.box([5.4, 0.7, 7.6], [0, 1.15, -0.2], c.dark);
  body.box([6.2, 1.2, 7.0], [0, 1.95, -0.3], c.hull);
  body.box([5.6, 1.8, 2.5], [0, 3.4, 1.9], c.hull);
  body.box([5.9, 0.28, 2.8], [0, 4.4, 1.85], c.hull2);
  body.box([4.8, 0.6, 0.1], [0, 3.75, 3.16], c.glass);
  body.box([3.8, 0.12, 0.12], [0, 3.3, 3.18], c.glow, { glow: 1 });
  for (const x of [-1.8, -0.6, 0.6, 1.8]) body.box([0.4, 0.22, 0.22], [x, 4.65, 2.7], c.lamp, { glow: 0.8 });
  body.box([4.2, 0.9, 0.2], [0, 1.95, 3.25], c.dark);
  // Exhaust stacks either side of the cab.
  for (const s of [-1, 1]) body.cyl(0.16, 2, [s * 2.55, 4.4, 0.7], c.dark, { seg: 6 });
  // Open rear bed with spare drums.
  body.box([6.2, 0.9, 0.2], [0, 3.0, -3.7], c.hull2);
  for (const s of [-1, 1]) body.box([0.2, 0.9, 4.4], [s * 3.0, 3.0, -1.6], c.hull2);
  for (const [x, z] of [[-2.1, -3.0], [-1.2, -3.0], [1.4, -3.0], [2.2, -2.2]] as const) {
    body.cyl(0.4, 1.0, [x, 3.05, z], c.accent, { seg: 8 });
    body.cyl(0.42, 0.1, [x, 3.15, z], c.dark, { seg: 8 });
  }
  for (const s of [-1, 1]) for (const z of [-2.6, -0.4, 2.2]) wheel(body, [s * 3.25, 0.85, z], 0.85, 0.75, c);

  // Blade frame: a skeleton, so a shot-off plate leaves a visible hole.
  const frame = kit.part([0, 0, 0]);
  frame.box([9.0, 0.22, 0.25], [0, 0.55, 4.75], c.metal);
  frame.box([9.0, 0.22, 0.25], [0, 2.3, 4.75], c.metal);
  for (const x of [-4.4, -1.5, 1.5, 4.4]) frame.box([0.22, 2.0, 0.25], [x, 1.42, 4.75], c.metal);
  for (const s of [-1, 1]) {
    frame.box([0.3, 0.3, 1.8], [s * 2.2, 1.4, 4.0], c.dark);
    frame.cyl(0.13, 2.0, [s * 1.2, 2.2, 3.9], c.metal, { axis: 'z', rot: [0.35, 0, 0] });
  }

  // The three blade plates are shield parts (x −4.5…−1.5, −1.5…1.5, 1.5…4.5).
  const plates = [-3, 0, 3].map((x, i) => {
    const id = ['plate-l', 'plate-m', 'plate-r'][i];
    const p = kit.part([x, 1.45, 5.0], undefined, id);
    const yaw = -x * 0.05;
    p.box([2.95, 1.9, 0.3], [x, 1.45, 5.0], c.hull, { rot: [0, yaw, 0] });
    p.box([2.95, 0.24, 0.42], [x, 0.42, 5.05], c.metal, { rot: [0, yaw, 0] });
    p.box([2.95, 0.12, 0.34], [x, 2.42, 5.0], c.hull2, { rot: [0, yaw, 0] });
    p.box([0.1, 1.5, 0.34], [x - 0.9, 1.5, 5.02], c.hull2, { rot: [0, yaw, 0] });
    p.box([0.1, 1.5, 0.34], [x + 0.9, 1.5, 5.02], c.hull2, { rot: [0, yaw, 0] });
    return p;
  });

  // The drum thrower on the bed: a cradle that swings a burning drum up over the cab.
  const arm = kit.part([0, 3.4, -3.3]);
  for (const s of [-1, 1]) arm.box([0.22, 0.22, 2.4], [s * 0.6, 3.4, -2.2], c.metal);
  arm.box([1.5, 0.2, 0.6], [0, 3.4, -1.1], c.dark);
  arm.cyl(0.45, 1.05, [0, 3.95, -1.1], c.accent, { seg: 8 });
  arm.cyl(0.47, 0.12, [0, 4.1, -1.1], c.glow, { seg: 8, glow: 1 });
  arm.cyl(0.47, 0.12, [0, 3.7, -1.1], c.glow, { seg: 8, glow: 1 });
  arm.cyl(0.3, 0.5, [0, 3.4, -3.3], c.dark, { axis: 'x', seg: 8 });

  return kit.model((time, view) => {
    kit.roll(body, 0.85, view.dead);
    const bob = view.dead ? 0 : Math.sin(time * 7) * 0.04;
    body.pivot.position.y = bob;
    frame.pivot.position.y = bob;
    for (const p of plates) if (!p.broken) p.pivot.position.y = 1.45 + bob;
    const cock = kit.ease('cock', view.attacking === 'drum' ? 1 : 0, 5);
    arm.pivot.position.y = 3.4 + bob;
    arm.pivot.rotation.x = -1.25 * cock;
    arm.glow.value = 0.25 + cock * (1.2 + 0.6 * pulse(time, 9));
  });
};

/** A desert gun carrier: eight wheels, dozer blade, twin-barrelled turret and two MG sponsons. */
export const dustMarshal: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(12, 11, 0.5);

  const body = kit.part([0, 0, 0]);
  body.box([7.4, 1.1, 7.6], [0, 1.75, 0], c.hull2);
  body.box([9.2, 1.5, 8.2], [0, 3.0, 0], c.hull);
  body.box([9.2, 1.2, 2.0], [0, 2.9, 4.6], c.hull, { rot: [0.5, 0, 0] });
  body.box([8.6, 0.25, 7.2], [0, 3.85, -0.4], c.hull2);
  // Front lights, stowage, antenna.
  for (const s of [-1, 1]) body.box([0.5, 0.25, 0.1], [s * 3.6, 3.25, 5.18], c.glow, { glow: 1 });
  for (let i = 0; i < 5; i++) body.box([0.32, 0.55, 0.22], [-2.6 + i * 0.42, 4.25, -3.8], c.accent);
  body.box([2.2, 0.6, 1.2], [2.8, 4.25, -3.4], c.hull2);
  body.cyl(0.04, 3.2, [-3.6, 5.5, -3.3], c.dark, { seg: 4 });
  for (const s of [-1, 1]) for (const z of [-3, -1, 1, 3]) wheel(body, [s * 4.15, 1.1, z * 0.95], 1.1, 0.8, c);

  // Turret ring: the weak point, glowing once the blade is down (x −2…2).
  const ring = kit.part([0, 3.95, -0.6]);
  ring.cyl(1.85, 0.4, [0, 4.05, -0.6], c.metal, { seg: 14 });
  ring.cyl(1.9, 0.16, [0, 4.05, -0.6], c.glow, { seg: 14, glow: 1 });

  const turret = kit.part([0, 4.2, -0.6]);
  turret.box([4.0, 1.3, 4.0], [0, 4.85, -0.6], c.hull);
  turret.box([3.4, 0.25, 3.4], [0, 5.6, -0.8], c.hull2);
  turret.cyl(0.5, 0.5, [-1.0, 5.9, -1.4], c.hull2, { seg: 8 });
  turret.box([0.6, 0.18, 0.1], [-1.0, 5.95, -0.9], c.glow, { glow: 1 });
  turret.box([2.5, 1.1, 0.7], [0, 4.85, 1.65], c.hull2);
  const guns = kit.part([0, 4.85, 1.9], turret);
  for (const s of [-1, 1]) {
    guns.cyl(0.24, 4.6, [s * 0.6, 4.85, 4.2], c.dark, { axis: 'z', seg: 8 });
    guns.box([0.6, 0.6, 0.6], [s * 0.6, 4.85, 6.5], c.metal);
  }

  // Sponsons (x ±4.6…6.2) are shield parts with their own MG and ammo light.
  const sponsons = [-1, 1].map((s) => {
    const p = kit.part([s * 5.4, 3.0, 0.8], undefined, s < 0 ? 'sponson-l' : 'sponson-r');
    p.box([1.6, 1.3, 2.4], [s * 5.4, 3.0, 0.8], c.hull);
    p.box([1.0, 0.7, 0.5], [s * 5.4, 3.05, 2.15], c.hull2);
    p.cyl(0.13, 1.8, [s * 5.4, 3.05, 3.1], c.dark, { axis: 'z', seg: 6 });
    p.box([0.5, 0.3, 0.1], [s * 5.4, 3.5, 2.05], c.glow, { glow: 1 });
    return p;
  });

  // Dozer blade (about 11 wide) on rams; it drops for the Wreck Push.
  const blade = kit.part([0, 2.0, 4.2]);
  blade.box([3.9, 1.7, 0.35], [0, 1.25, 5.6], c.hull2);
  for (const s of [-1, 1]) {
    blade.box([3.9, 1.7, 0.35], [s * 3.75, 1.25, 5.3], c.hull2, { rot: [0, -s * 0.16, 0] });
    blade.box([0.3, 0.3, 1.6], [s * 2.6, 1.5, 4.6], c.dark);
    blade.cyl(0.15, 1.8, [s * 1.2, 2.2, 4.7], c.metal, { axis: 'z', rot: [0.4, 0, 0] });
  }
  blade.box([11.3, 0.22, 0.42], [0, 0.42, 5.55], c.metal);

  return kit.model((time, view) => {
    kit.roll(body, 1.1, view.dead);
    const a = view.attacking;
    const push = kit.ease('push', a === 'wreck-push' || view.exposed.has('turret-ring') ? 1 : 0, 4);
    const open = kit.ease('open', view.exposed.has('turret-ring') ? 1 : 0, 6);
    const shells = kit.ease('shells', a === 'twin-shells' ? 1 : 0, 5);
    // Twin Shells: the turret traverses towards a side and the barrels lift.
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    const idleYaw = view.dead ? 0 : Math.sin(time * 0.6) * 0.12;
    turret.pivot.rotation.y = idleYaw * (1 - shells) + side * 0.32 * shells;
    turret.pivot.position.y = 4.2 + open * 0.45;
    guns.pivot.rotation.x = -0.22 * shells - (view.dead ? -0.25 : 0);
    ring.glow.value = open * (1.3 + pulse(time, 4) * 1.2);
    // Wreck Push: the blade drops to the road.
    blade.pivot.position.y = 2.0 - 0.38 * push;
    blade.pivot.rotation.x = 0.1 * push;
    for (const [i, s] of sponsons.entries()) {
      if (s.broken) continue;
      const id = i ? 'stream-r' : 'stream-l';
      const k = kit.ease(id, a === id ? 1 : 0, 6);
      s.pivot.rotation.y = k * (i ? 1 : -1) * (0.25 + Math.sin(time * 5) * 0.2);
      s.glow.value = 0.6 + k * (1.6 * pulse(time, 6));
    }
  });
};
