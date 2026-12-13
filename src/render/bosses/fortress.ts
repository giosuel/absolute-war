import * as THREE from 'three';
import type { BossBuilder } from './types';
import { Kit, type Part, type Palette, pulse, track } from './kit';

/*
 * Map 6, enemy fortress: the Gate Sled (regular) and the Iron Gatehouse (map boss), in fortress
 * red and black iron; their gate lamps turn from red to amber when the gate is about to open.
 */

const AMBER = new THREE.Color('#ffae30');

/** A gun tower block with a turret (its own part, so it can traverse) on top. */
function tower(kit: Kit, c: Palette, x: number, w: number, h: number, y0: number, z: number, id: string): { tower: Part; turret: Part } {
  const t = kit.part([x, y0, z], undefined, id);
  const top = y0 + h;
  t.box([w, h, w * 1.1], [x, y0 + h / 2, z], c.hull);
  t.box([w + 0.2, 0.3, w * 1.1 + 0.2], [x, y0 + h * 0.55, z], c.dark);
  t.box([w + 0.2, 0.3, w * 1.1 + 0.2], [x, top - 0.1, z], c.dark);
  for (const s of [-1, 1]) t.box([0.5, 0.55, w * 1.1], [x + s * (w / 2 - 0.25), top + 0.27, z], c.hull);
  t.box([0.18, 0.9, 0.08], [x, y0 + h * 0.75, z + w * 0.55 + 0.02], c.glow, { glow: 1 });
  t.box([0.18, 0.9, 0.08], [x, y0 + h * 0.32, z + w * 0.55 + 0.02], c.glow, { glow: 1 });
  const turret = kit.part([x, top, z], t);
  turret.cyl(w * 0.38, 0.3, [x, top + 0.15, z], c.metal, { seg: 10 });
  turret.box([w * 0.75, 1.0, w * 0.8], [x, top + 0.75, z], c.metal);
  turret.cyl(w * 0.11, w * 1.2, [x, top + 0.8, z + w * 0.9], c.dark, { axis: 'z', seg: 8 });
  turret.box([w * 0.3, 0.14, 0.08], [x, top + 1.1, z + w * 0.42], c.glow, { glow: 1 });
  return { tower: t, turret };
}

/** A wall section on tracks with a small sally door and a turret tower at each end. */
export const gateSled: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(11.5, 6, 0);

  const body = kit.part([0, 0, 0]);
  for (const s of [-1, 1] as const) track(body, s * 2.8, 0, 4.6, 2.6, 1.3, c, s);
  body.box([11.0, 0.7, 3.4], [0, 1.45, 0], c.dark);
  // The wall: two blocks either side of a door opening, a lintel, crenellations, iron bands.
  for (const s of [-1, 1]) body.box([2.6, 3.4, 1.4], [s * 2.2, 3.5, 0.3], c.hull);
  body.box([1.8, 1.1, 1.4], [0, 4.65, 0.3], c.hull);
  body.box([1.8, 2.3, 0.2], [0, 2.95, -0.2], c.dark);
  body.box([7.2, 0.25, 1.5], [0, 2.4, 0.3], c.dark);
  body.box([7.2, 0.25, 1.5], [0, 4.6, 0.3], c.dark);
  for (let i = 0; i < 5; i++) body.box([0.7, 0.6, 1.4], [-2.8 + i * 1.4, 5.5, 0.3], c.hull);
  for (const s of [-1, 1]) body.box([0.6, 2.4, 1.6], [s * 2.2, 2.9, -1.0], c.hull2, { rot: [-0.5, 0, 0] });
  const lamp = kit.part([0, 4.85, 1.05]);
  lamp.box([0.5, 0.3, 0.12], [0, 4.85, 1.05], c.glow, { glow: 1.2 });

  // Sally door: two leaves that slide apart.
  const doors = [-1, 1].map((s) => {
    const d = kit.part([s * 0.45, 2.95, 1.05]);
    d.box([0.9, 2.2, 0.15], [s * 0.45, 2.95, 1.05], c.metal);
    d.box([0.9, 0.12, 0.2], [s * 0.45, 3.6, 1.1], c.dark);
    d.box([0.9, 0.12, 0.2], [s * 0.45, 2.3, 1.1], c.dark);
    return d;
  });

  // Turret towers (x ±3.5…5.5) are shield parts.
  const towers = [-1, 1].map((s) => tower(kit, c, s * 4.5, 2.0, 3.8, 1.8, 0.3, s < 0 ? 'turret-l' : 'turret-r'));

  return kit.model((time, view) => {
    kit.roll(body, 0.4, view.dead);
    const a = view.attacking;
    // Crossfire: the towers take turns aiming across the lane.
    const turn = Math.floor(time / 2.5) % 2;
    const cross = kit.ease('cross', a === 'crossfire' ? 1 : 0, 5);
    for (const [i, t] of towers.entries()) {
      if (t.tower.broken) continue;
      const s = i ? 1 : -1;
      const firing = cross * (i === turn || towers[1 - i].tower.broken ? 1 : 0);
      t.turret.pivot.rotation.y = -s * 0.5 * firing + (view.dead ? 0 : Math.sin(time * 0.7 + i) * 0.15) * (1 - firing);
      t.tower.glow.value = 0.5 + firing * 0.9 * pulse(time, 7);
    }
    // Sally: the lamp goes amber and the door slides open.
    const sally = kit.ease('sally', a === 'sally' ? 1 : 0, 4);
    for (const [i, d] of doors.entries()) d.pivot.position.x = (i ? 1 : -1) * (0.45 + 0.85 * sally);
    lamp.tint.value.set(AMBER.r, AMBER.g, AMBER.b, sally);
    lamp.glow.value = 0.8 + sally * pulse(time, 4);
  });
};

/** The fortress's last defence: a gatehouse on tracks, two gun towers and a gate over its core. */
export const ironGatehouse: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(13.5, 7.5, 0);

  const body = kit.part([0, 0, 0]);
  for (const x of [-5.0, -1.8, 1.8, 5.0]) track(body, x, 0, 6.2, 2.5, 1.5, c, x < 0 ? -1 : 1);
  body.box([13.0, 0.5, 6.0], [0, 1.6, 0], c.dark);
  // Wall with a gate opening (x ±1.5) and a niche for the core.
  for (const s of [-1, 1]) body.box([2.6, 5.0, 3.0], [s * 2.7, 4.35, 0], c.hull2);
  body.box([3.0, 0.9, 3.0], [0, 6.4, 0], c.hull2);
  body.box([3.0, 4.2, 0.4], [0, 3.95, -1.3], c.dark);
  body.box([3.0, 0.3, 3.0], [0, 1.95, 0], c.dark);
  for (const y of [2.6, 5.4]) body.box([8.2, 0.3, 3.1], [0, y, 0], c.dark);
  for (let i = 0; i < 5; i++) body.box([0.9, 0.8, 3.0], [-3.6 + i * 1.8, 7.25, 0], c.hull2);
  // Banners either side of the gate.
  for (const s of [-1, 1]) {
    body.box([1.3, 2.8, 0.06], [s * 2.7, 4.1, 1.56], c.accent);
    body.box([1.5, 0.14, 0.12], [s * 2.7, 5.55, 1.58], c.dark);
    body.ico(0.36, [s * 2.7, 4.3, 1.6], c.dark, { scale: [1, 1, 0.2] });
  }

  // Gun ports along the wall that blaze for the Breach Barrage.
  const ports = kit.part([0, 0, 0]);
  for (const s of [-1, 1]) for (const x of [1.9, 3.5]) ports.box([0.5, 0.22, 0.08], [s * x, 6.1, 1.53], c.glow, { glow: 1 });

  // The core (x −1.2…1.2), in its niche behind the gate.
  const core = kit.part([0, 4.0, -0.2]);
  core.ico(1.15, [0, 4.0, -0.2], c.glow, { detail: 1, glow: 1 });
  core.cyl(0.4, 0.4, [0, 2.4, -0.2], c.metal, { seg: 8 });
  const lamp = kit.part([0, 6.4, 1.6]);
  lamp.box([0.7, 0.4, 0.14], [0, 6.4, 1.55], c.glow, { glow: 1.2 });

  // Gate leaves slide apart in front of the wall.
  const doors = [-1, 1].map((s) => {
    const d = kit.part([s * 0.76, 3.95, 1.7]);
    d.box([1.52, 4.1, 0.35], [s * 0.76, 3.95, 1.7], c.metal);
    for (const y of [2.6, 3.9, 5.2]) d.box([1.52, 0.18, 0.45], [s * 0.76, y, 1.72], c.dark);
    d.box([0.12, 4.1, 0.45], [s * 0.05, 3.95, 1.72], c.metal);
    return d;
  });

  // Gun towers (x ±4…6.5) are big shield parts with their own crossfire.
  const towers = [-1, 1].map((s) => tower(kit, c, s * 5.25, 2.5, 6.4, 1.8, 0, s < 0 ? 'tower-l' : 'tower-r'));

  return kit.model((time, view) => {
    kit.roll(body, 0.5, view.dead);
    const a = view.attacking;
    // Lurch: a heavy rocking shove forward.
    const lurch = kit.ease('lurch', a === 'lurch' ? 1 : 0, 6);
    const shove = Math.max(0, Math.sin(time * 6));
    kit.root.rotation.x += lurch * shove * 0.06;
    kit.root.position.z += lurch * shove * 0.8;
    for (const [i, t] of towers.entries()) {
      if (t.tower.broken) continue;
      const s = i ? 1 : -1;
      const id = i ? 'crossfire-r' : 'crossfire-l';
      const firing = kit.ease(id, a === id ? 1 : 0, 5);
      const barrage = kit.ease('barrage' + i, a === 'breach-barrage' ? 1 : 0, 4);
      t.turret.pivot.rotation.y = -s * 0.55 * firing + (view.dead ? 0 : Math.sin(time * 0.6 + i * 2) * 0.12) * (1 - firing);
      t.turret.pivot.rotation.x = -0.15 * barrage;
      t.tower.glow.value = 0.5 + Math.min(1, firing + barrage) * 0.9 * pulse(time, 7);
    }
    ports.glow.value = 0.3 + kit.ease('ports', a === 'breach-barrage' ? 1 : 0, 4) * 2 * pulse(time, 6);
    // Sally: the lamp turns amber and the gate opens; it stays open while the core is exposed.
    const open = kit.ease('open', a === 'sally' || view.exposed.has('core') ? 1 : 0, 3);
    for (const [i, d] of doors.entries()) d.pivot.position.x = (i ? 1 : -1) * (0.76 + 1.45 * open);
    lamp.tint.value.set(AMBER.r, AMBER.g, AMBER.b, kit.ease('amber', a === 'sally' || view.exposed.has('core') ? 1 : 0, 6));
    core.glow.value = 0.35 + open * (0.45 + (view.exposed.has('core') ? 0.5 * pulse(time, 3) : 0));
  });
};
