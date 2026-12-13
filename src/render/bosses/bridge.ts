import type { BossBuilder } from './types';
import { Kit, pulse, track, wheel } from './kit';

/*
 * Map 2, coastal bridge: the Breacher APC (regular) and the Span Breaker (map boss), in navy grey
 * with hazard yellow and red enemy lights.
 */

/** A boxy eight-wheeled APC behind a hinged shield over its left half, with a grapnel launcher. */
export const breacherApc: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(8.5, 10, 0.3);

  const body = kit.part([0, 0, 0]);
  body.box([6.2, 1.2, 7.6], [0, 1.6, 0], c.hull2);
  body.box([7.0, 1.4, 6.6], [0, 2.85, -0.3], c.hull);
  body.box([7.0, 1.5, 1.7], [0, 2.55, 3.55], c.hull, { rot: [0.62, 0, 0] });
  body.box([6.2, 0.22, 5.8], [0, 3.65, -0.6], c.hull2);
  body.box([1.6, 0.14, 0.1], [2.1, 3.25, 3.25], c.glow, { glow: 1, rot: [0.62, 0, 0] });
  for (const s of [-1, 1]) body.box([0.45, 0.22, 0.1], [s * 3.0, 2.1, 4.22], c.lamp, { glow: 0.7 });
  // Hazard chevrons on the nose and a stowage box on the roof.
  for (let i = 0; i < 4; i++) body.box([0.5, 0.16, 0.08], [0.6 + i * 0.7, 1.55, 3.86], c.accent, { rot: [0, 0, 0.6] });
  body.box([2.0, 0.6, 1.4], [-1.6, 4.05, -2.2], c.hull2);
  for (const s of [-1, 1]) for (const z of [-2.7, -0.9, 0.9, 2.7]) wheel(body, [s * 3.4, 0.9, z], 0.9, 0.7, c);

  // Grapnel launcher on the right of the roof: a tube with a glowing hook.
  const launcher = kit.part([1.7, 3.8, 0.2]);
  launcher.cyl(0.75, 0.4, [1.7, 3.95, 0.2], c.metal, { seg: 10 });
  launcher.box([1.1, 0.7, 1.4], [1.7, 4.45, 0.0], c.hull2);
  launcher.cyl(0.26, 2.6, [1.7, 4.5, 1.6], c.dark, { axis: 'z', seg: 8 });
  launcher.cyl(0.12, 0.5, [1.7, 4.5, 3.05], c.metal, { axis: 'z', seg: 6 });
  for (const a of [0, 2.1, 4.2]) {
    launcher.box([0.1, 0.45, 0.12], [1.7 + Math.sin(a) * 0.22, 4.5 + Math.cos(a) * 0.22, 3.3], c.glow, { glow: 1, rot: [0.5 * Math.cos(a), 0, -a] });
  }
  launcher.cyl(0.4, 0.8, [1.7, 4.5, -0.9], c.accent, { axis: 'x', seg: 8 });

  // The side shield (x −4…0) is a shield part, hinged at its inner edge.
  const shield = kit.part([0, 2.3, 4.5], undefined, 'side-shield');
  shield.box([4.0, 3.3, 0.35], [-2.0, 2.15, 4.75], c.hull);
  shield.box([3.6, 0.22, 0.45], [-2.0, 3.55, 4.8], c.hull2);
  shield.box([3.6, 0.22, 0.45], [-2.0, 0.85, 4.8], c.hull2);
  for (const x of [-3.2, -0.8]) shield.box([0.22, 2.4, 0.45], [x, 2.2, 4.8], c.hull2);
  shield.box([1.0, 0.12, 0.1], [-2.0, 2.85, 4.95], c.glass);
  for (let i = 0; i < 5; i++) shield.box([0.18, 0.7, 0.06], [-3.5 + i * 0.7, 1.25, 4.95], c.accent, { rot: [0, 0, 0.6] });
  shield.cyl(0.16, 3.0, [0.05, 2.15, 4.6], c.glow, { seg: 6, glow: 0.6 });

  return kit.model((time, view) => {
    kit.roll(body, 0.9, view.dead);
    const bob = view.dead ? 0 : Math.sin(time * 8) * 0.035;
    body.pivot.position.y = bob;
    const hook = kit.ease('hook', view.attacking === 'grapnel' ? 1 : 0, 5);
    // Grapnel: the launcher swings towards a lane edge and lowers; the hook glows.
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    launcher.pivot.position.y = 3.8 + bob;
    launcher.pivot.rotation.y = (view.dead ? 0 : Math.sin(time * 0.8) * 0.2) * (1 - hook) + side * 0.6 * hook;
    launcher.pivot.rotation.x = 0.12 * hook;
    launcher.glow.value = 0.5 + hook * 1.6 * pulse(time, 7);
    if (!shield.broken) {
      shield.pivot.position.y = 2.3 + bob;
      shield.pivot.rotation.y = view.dead ? 0 : Math.sin(time * 1.3) * 0.035;
      shield.glow.value = 0.6 + hook * pulse(time, 5);
    }
  });
};

/** A tracked demolition crane: lattice boom with a wrecking weight, charge rack, two boat davits. */
export const spanBreaker: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(11, 10, 0);

  const body = kit.part([0, 0, 0]);
  for (const s of [-1, 1] as const) track(body, s * 3.5, 0, 7.4, 1.9, 1.6, c, s);
  body.box([9.0, 1.4, 7.0], [0, 2.2, 0], c.hull);
  body.box([9.2, 0.25, 7.2], [0, 2.95, 0], c.hull2);
  for (let i = 0; i < 8; i++) body.box([0.5, 0.2, 0.08], [-3.9 + i * 1.1, 1.85, 3.53], c.accent, { rot: [0, 0, 0.6] });
  // Cab on the left front.
  body.box([3.0, 2.0, 2.4], [-2.7, 4.1, 2.0], c.hull2);
  body.box([2.6, 0.5, 0.1], [-2.7, 4.5, 3.22], c.glass);
  body.box([2.4, 0.14, 0.1], [-2.7, 4.2, 3.24], c.glow, { glow: 1 });
  body.box([3.2, 0.2, 2.6], [-2.7, 5.2, 2.0], c.hull);
  // Rack base for the demolition charges.
  body.box([3.6, 0.35, 2.0], [2.2, 3.25, 2.3], c.dark);

  const rack = kit.part([2.2, 3.4, 2.3]);
  for (let i = 0; i < 4; i++) {
    for (const z of [1.85, 2.75]) {
      rack.box([0.42, 0.6, 0.42], [0.9 + i * 0.85, 3.75, z], c.accent);
      rack.box([0.3, 0.1, 0.3], [0.9 + i * 0.85, 4.1, z], c.glow, { glow: 1 });
    }
  }

  // Crane: a turntable on the rear deck, a lattice boom, and a wrecking weight on its cable.
  const crane = kit.part([1.2, 3.0, -2.2]);
  crane.cyl(1.25, 0.6, [1.2, 3.35, -2.2], c.metal, { seg: 12 });
  crane.box([2.4, 1.4, 2.6], [1.2, 4.3, -2.6], c.hull2);
  crane.box([2.0, 1.0, 1.2], [1.2, 4.2, -4.1], c.dark);
  const boom = kit.part([1.2, 4.4, -1.6], crane);
  const L = 8.4;
  for (const s of [-1, 1]) boom.box([0.32, 0.32, L], [1.2 + s * 0.45, 4.4, -1.6 + L / 2], c.accent);
  for (let i = 1; i < 7; i++) {
    const z = -1.6 + (L * i) / 7;
    boom.box([0.9, 0.12, 0.12], [1.2, 4.4, z], c.accent);
    boom.box([0.1, 0.1, 1.5], [1.2, 4.4, z - 0.6], c.accent, { rot: [0, 0.55 * (i % 2 ? 1 : -1), 0] });
  }
  boom.box([1.1, 0.5, 0.6], [1.2, 4.4, -1.6 + L], c.dark);
  boom.box([0.4, 0.2, 0.1], [1.2, 4.75, -1.6 + L], c.glow, { glow: 1 });
  const ball = kit.part([1.2, 4.2, -1.6 + L], boom);
  ball.cyl(0.05, 2.6, [1.2, 2.9, -1.6 + L], c.dark, { seg: 4 });
  ball.ico(1.05, [1.2, 0.7, -1.6 + L], c.dark, { detail: 0 });
  ball.box([0.3, 0.3, 0.3], [1.2, 1.7, -1.6 + L], c.metal);

  // Davits (x ±4.5…6.5): shield parts, each holding a raiding boat over the side.
  const davits = [-1, 1].map((s) => {
    const p = kit.part([s * 4.5, 3.0, 0], undefined, s < 0 ? 'davit-l' : 'davit-r');
    for (const z of [-1.0, 1.0]) {
      p.box([0.3, 2.6, 0.3], [s * 4.7, 4.2, z], c.metal);
      p.box([1.5, 0.3, 0.3], [s * 5.35, 5.4, z], c.metal);
      p.cyl(0.04, 1.0, [s * 5.95, 4.8, z], c.dark, { seg: 4 });
    }
    p.box([1.35, 0.75, 3.4], [s * 5.75, 3.95, 0], c.dark);
    p.box([1.45, 0.2, 3.5], [s * 5.75, 4.35, 0], c.hull2);
    p.box([1.0, 0.3, 0.5], [s * 5.75, 4.6, -1.1], c.hull);
    p.box([0.3, 0.2, 0.1], [s * 5.75, 4.55, 1.76], c.glow, { glow: 1 });
    return p;
  });

  return kit.model((time, view) => {
    kit.roll(body, 0.5, view.dead);
    const a = view.attacking;
    const side = (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    const swing = kit.ease('swing', a === 'crane-swing' ? 1 : 0, 3.5);
    const raised = view.dead ? 0.15 : 0.85;
    // Crane Swing: the boom winds back to one side, the weight trailing.
    // At rest the boom leans out over the left of the lane, so it reads from behind the squad.
    crane.pivot.rotation.y = side * 1.0 * swing + (view.dead ? 0 : -0.4 + Math.sin(time * 0.5) * 0.1) * (1 - swing);
    boom.pivot.rotation.x = -kit.ease('raise', raised - 0.15 * swing, 2);
    ball.pivot.rotation.x = -boom.pivot.rotation.x + Math.sin(time * 1.7) * 0.08;
    ball.pivot.rotation.z = -side * 0.35 * swing + Math.sin(time * 1.3) * 0.06;
    // Deck Charges: the rack blinks fast.
    const charges = kit.ease('charges', a === 'deck-charges' ? 1 : 0, 6);
    rack.glow.value = 0.4 + 0.4 * pulse(time, 1) + charges * 1.4 * pulse(time, 6);
    // Boarding: a live davit swings its boat out over the rail.
    const boarding = kit.ease('boarding', a === 'boarding' ? 1 : 0, 3);
    for (const [i, d] of davits.entries()) {
      if (d.broken) continue;
      const s = i ? 1 : -1;
      const live = davits[1 - i].broken || s === side;
      d.pivot.rotation.z = -s * 0.3 * boarding * (live ? 1 : 0);
      d.glow.value = 0.5 + (live ? boarding : 0) * 1.5 * pulse(time, 5);
    }
  });
};
