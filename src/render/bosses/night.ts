import * as THREE from 'three';
import type { BossBuilder } from './types';
import { Kit, type Part, pulse, track, wheel } from './kit';

/*
 * Map 5, ruined city at night: the Searchlight Car (regular) and the Nightwatch (map boss), black
 * with amber hazard lights; their beams turn red when they lock on.
 */

const BEAM_WHITE = new THREE.Color('#ffe2a8');
const BEAM_RED = new THREE.Color('#ff2a14');

/** A searchlight on a yoke, its beam reaching `reach` units ahead and down to the road. */
function searchlight(kit: Kit, at: [number, number, number], parent: Part | undefined, reach: number) {
  const c = kit.pal;
  const p = kit.part(at, parent);
  const [x, y, z] = at;
  p.box([1.7, 0.2, 0.5], [x, y - 0.75, z], c.metal);
  for (const s of [-1, 1]) p.box([0.18, 0.9, 0.4], [x + s * 0.8, y - 0.35, z], c.metal);
  p.cyl(0.62, 1.1, [x, y, z], c.hull2, { axis: 'z', seg: 12, r2: 0.5 });
  p.cyl(0.55, 0.08, [x, y, z + 0.58], BEAM_WHITE, { axis: 'z', seg: 12, glow: 1.4 });
  const beam = kit.beam(p, [x, y, z + 0.6], 0.085, BEAM_WHITE, 0.32);
  beam.mesh.rotation.x = -Math.PI / 2;
  beam.mesh.scale.setScalar(Math.hypot(reach, y));
  const pitch = Math.atan2(y, reach);
  return { part: p, beam, pitch };
}

/** An armoured six-wheeler with a roof searchlight and a twin MG. */
export const searchlightCar: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(8.5, 9, 0);

  const body = kit.part([0, 0, 0]);
  body.box([6.2, 1.2, 7.0], [0, 1.55, 0], c.hull2);
  body.box([7.0, 1.3, 5.8], [0, 2.75, -0.4], c.hull);
  body.box([7.0, 1.3, 1.6], [0, 2.45, 3.0], c.hull, { rot: [0.6, 0, 0] });
  body.box([6.4, 0.2, 5.0], [0, 3.48, -0.6], c.hull2);
  body.box([2.0, 0.14, 0.1], [-1.6, 2.75, 3.4], c.glow, { glow: 1, rot: [0.6, 0, 0] });
  for (const s of [-1, 1]) {
    body.box([0.6, 0.3, 0.1], [s * 2.8, 1.8, 3.52], c.lamp, { glow: 1.2 });
    for (const z of [-2.6, -0.6, 1.4]) body.box([0.08, 0.2, 0.5], [s * 3.52, 2.9, z], c.lamp, { glow: 1 });
    body.box([1.6, 0.12, 0.06], [s * 2.0, 1.15, 3.52], c.accent, { rot: [0, 0, 0.5] });
  }
  body.box([0.45, 1.7, 0.45], [0, 4.3, -1.2], c.metal);
  for (const s of [-1, 1]) for (const z of [-2.4, 0, 2.4]) wheel(body, [s * 3.45, 0.95, z], 0.95, 0.75, c);

  const light = searchlight(kit, [0, 5.4, -1.2], undefined, 18);
  const gun = kit.part([2.0, 3.6, 0.4]);
  gun.cyl(0.55, 0.3, [2.0, 3.7, 0.4], c.metal, { seg: 8 });
  gun.box([0.9, 0.6, 1.0], [2.0, 4.1, 0.4], c.hull2);
  for (const s of [-1, 1]) gun.cyl(0.08, 1.4, [2.0 + s * 0.2, 4.15, 1.5], c.dark, { axis: 'z', seg: 5 });
  gun.box([0.5, 0.12, 0.08], [2.0, 4.3, 0.92], c.glow, { glow: 1 });

  return kit.model((time, view) => {
    kit.roll(body, 0.95, view.dead);
    const bob = view.dead ? 0 : Math.sin(time * 7.5) * 0.035;
    body.pivot.position.y = bob;
    light.part.pivot.position.y = 5.4 + bob;
    gun.pivot.position.y = 3.6 + bob;
    // Burst: the sweep stops on one side and the beam turns red; the MG lines up.
    const lock = kit.ease('lock', view.attacking === 'burst' ? 1 : 0, 6);
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    const sweep = view.dead ? 0 : Math.sin(time * 1.1) * 0.35;
    light.part.pivot.rotation.y = sweep * (1 - lock) + side * 0.2 * lock;
    light.part.pivot.rotation.x = view.dead ? 1.2 : light.pitch;
    light.beam.material.uniforms.uColor.value.copy(BEAM_WHITE).lerp(BEAM_RED, lock);
    light.beam.material.uniforms.uOpacity.value = view.dead ? 0 : 0.3 + 0.25 * lock;
    light.part.tint.value.set(BEAM_RED.r, BEAM_RED.g, BEAM_RED.b, lock);
    gun.pivot.rotation.y = side * 0.18 * lock + (1 - lock) * sweep * 0.5;
    gun.glow.value = 0.5 + lock * 1.5 * pulse(time, 8);
  });
};

/** A tracked observation tower: tapering mast, twin searchlights, rotary cannon, floodlight panel. */
export const nightwatch: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(11, 9, 0);

  const body = kit.part([0, 0, 0]);
  for (const s of [-1, 1] as const) track(body, s * 3.9, 0, 7.4, 2.0, 1.7, c, s);
  body.box([7.2, 1.7, 6.8], [0, 2.1, 0], c.hull);
  body.box([7.6, 0.22, 7.0], [0, 3.0, 0], c.hull2);
  for (const s of [-1, 1]) {
    body.box([0.15, 1.0, 7.0], [s * 5.0, 1.4, 0], c.hull2);
    for (const z of [-2.6, -0.9, 0.8, 2.5]) body.box([0.08, 0.22, 0.45], [s * 5.08, 1.6, z], c.lamp, { glow: 1.1 });
    body.box([2.2, 0.14, 0.06], [s * 2.4, 1.5, 3.42], c.accent, { rot: [0, 0, s * 0.5] });
  }
  // Mast, tapering, with amber corner lights and a red beacon.
  body.box([3.0, 3.0, 3.0], [0, 4.6, -0.6], c.hull2);
  body.box([2.1, 2.8, 2.1], [0, 7.5, -0.6], c.hull);
  body.box([1.6, 0.9, 1.6], [0, 9.35, -0.6], c.hull2);
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]] as const) {
    body.box([0.15, 0.15, 0.15], [x * 1.08, 8.85, -0.6 + z * 1.08], c.lamp, { glow: 1.2 });
    body.box([0.18, 0.18, 0.18], [x * 1.52, 6.05, -0.6 + z * 1.52], c.lamp, { glow: 1.2 });
  }
  body.cyl(0.2, 0.3, [0, 9.95, -0.6], c.glow, { seg: 6, glow: 1.4 });
  // Core behind the floodlight panel, seen once the panel is shot away.
  body.box([2.6, 0.9, 0.1], [0, 3.4, 3.42], c.glow, { glow: 1 });
  // Flare mortars on the rear deck.
  const mortars = kit.part([0, 3.1, -2.6]);
  for (let i = 0; i < 5; i++) {
    const x = -2.4 + i * 1.2;
    mortars.cyl(0.25, 1.1, [x, 3.6, -2.6], c.dark, { seg: 6, rot: [-0.35, 0, 0] });
    mortars.cyl(0.26, 0.1, [x, 4.12, -2.8], c.glow, { seg: 6, glow: 1, rot: [-0.35, 0, 0] });
  }

  // Floodlight panel (x −3…3): a shield part over the core, four glowing lamps.
  const panel = kit.part([0, 3.4, 3.6], undefined, 'floodlights');
  panel.box([6.0, 1.2, 0.3], [0, 3.4, 3.6], c.hull2);
  for (let i = 0; i < 4; i++) panel.box([1.1, 0.8, 0.08], [-2.2 + i * 1.47, 3.4, 3.78], c.lamp, { glow: 0.45 });
  for (const s of [-1, 1]) panel.box([0.25, 0.25, 0.6], [s * 2.6, 3.4, 3.3], c.metal);

  // Rotary cannon on the mast's front.
  const cannon = kit.part([0, 6.3, 1.0]);
  cannon.box([1.5, 1.3, 1.6], [0, 6.3, 1.2], c.hull2);
  cannon.box([0.9, 0.12, 0.08], [0, 6.75, 2.02], c.glow, { glow: 1 });
  const barrels = kit.part([0, 6.2, 2.0], cannon);
  barrels.cyl(0.38, 0.5, [0, 6.2, 2.2], c.metal, { axis: 'z', seg: 8 });
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    barrels.cyl(0.11, 2.6, [Math.cos(a) * 0.28, 6.2 + Math.sin(a) * 0.28, 3.5], c.dark, { axis: 'z', seg: 5 });
  }
  barrels.cyl(0.45, 0.15, [0, 6.2, 4.6], c.metal, { axis: 'z', seg: 8 });

  const lights = [-1, 1].map((s) => searchlight(kit, [s * 1.3, 9.4, 0.3], undefined, 22));

  return kit.model((time, view) => {
    kit.roll(body, 0.5, view.dead);
    const a = view.attacking;
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    const lock = kit.ease('lock', a === 'searchlight-lock' ? 1 : 0, 5);
    const facade = kit.ease('facade', a === 'facade-drop' ? 1 : 0, 4);
    const barrage = kit.ease('barrage', a === 'flare-barrage' ? 1 : 0, 4);
    // Beams sweep at different speeds; on a lock they converge on one spot and turn red.
    for (const [i, l] of lights.entries()) {
      const free = Math.sin(time * (i ? 0.9 : 1.37) + i * 2) * 0.42 * (1 + barrage * 0.5);
      const target = side * 0.15 - (i ? 0.06 : -0.06);
      l.part.pivot.rotation.y = view.dead ? 0 : free * (1 - lock) + target * lock;
      l.part.pivot.rotation.x = view.dead ? 1.3 : l.pitch;
      l.beam.material.uniforms.uColor.value.copy(BEAM_WHITE).lerp(BEAM_RED, lock);
      l.beam.material.uniforms.uOpacity.value = view.dead ? 0 : 0.26 + 0.22 * lock;
      l.part.tint.value.set(BEAM_RED.r, BEAM_RED.g, BEAM_RED.b, lock);
    }
    // Facade Drop: the cannon turns to a lane edge and spins up; it also follows a lock.
    cannon.pivot.rotation.y = side * (0.55 * facade + 0.15 * lock);
    cannon.pivot.rotation.x = 0.12 * (1 - facade) + (view.dead ? 0.4 : 0);
    if (!view.dead) barrels.pivot.rotation.z += kit.dt * (1 + 22 * Math.max(facade, lock));
    cannon.glow.value = 0.4 + Math.max(facade, lock) * 1.5 * pulse(time, 9);
    // Flare Barrage: the mortar tubes flash.
    mortars.glow.value = 0.25 + barrage * 2 * pulse(time, 5);
    panel.glow.value = view.dead ? 0 : 0.9 + 0.1 * pulse(time, 0.5);
  });
};
