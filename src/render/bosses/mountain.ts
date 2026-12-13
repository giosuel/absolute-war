import type { BossBuilder } from './types';
import { Kit, pulse, track } from './kit';

/*
 * Map 3, mountain pass: the Rock Crawler (regular) and the Quarrymaster (map boss), in olive
 * plate with hazard stripes.
 */

const ROCK = '#8a7f70';

/** A low tracked digger pushing a boulder, with a shovel arm that tosses rubble. */
export const rockCrawler: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(9.5, 11, 0.8);

  const body = kit.part([0, 0, 0]);
  for (const s of [-1, 1] as const) track(body, s * 3.4, -0.4, 6.6, 2.0, 1.5, c, s);
  body.box([4.8, 1.4, 5.8], [0, 2.0, -0.4], c.hull);
  body.box([5.2, 0.25, 6.0], [0, 2.8, -0.4], c.hull2);
  body.box([4.6, 0.8, 1.2], [0, 1.6, 2.8], c.hull2, { rot: [0.5, 0, 0] });
  // Cab on the right, a slit visor facing the squad.
  body.box([2.2, 1.7, 2.2], [2.0, 3.7, 0.4], c.hull);
  body.box([2.4, 0.22, 2.4], [2.0, 4.65, 0.4], c.hull2);
  body.box([1.6, 0.14, 0.1], [2.0, 3.9, 1.52], c.glow, { glow: 1 });
  body.box([0.3, 0.2, 0.1], [2.75, 4.85, 1.0], c.lamp, { glow: 0.8 });
  body.cyl(0.15, 1.6, [2.6, 4.2, -2.4], c.dark, { seg: 6 });
  // Push arms and the cradle that holds the boulder.
  for (const s of [-1, 1]) {
    body.box([0.4, 0.4, 2.6], [s * 2.0, 1.7, 3.2], c.metal);
    body.box([0.5, 1.6, 0.4], [s * 2.15, 1.5, 4.4], c.hull2);
  }
  for (let i = 0; i < 6; i++) body.box([0.4, 0.14, 0.06], [-2.0 + i * 0.8, 2.3, 3.24], c.accent, { rot: [0.5, 0, 0.6] });

  // The boulder (x −2…2) is a shield part, rolling ahead of the digger.
  const boulder = kit.part([0, 2.0, 5.3], undefined, 'boulder');
  boulder.ico(2.05, [0, 2.0, 5.3], ROCK, { detail: 1, jitter: 0.14, vary: 0.25, scale: [1, 0.95, 0.85] });
  boulder.ico(0.6, [-1.2, 3.2, 5.8], '#6e665a', { detail: 0, jitter: 0.2 });
  boulder.ico(0.5, [1.4, 1.0, 6.4], '#6e665a', { detail: 0, jitter: 0.2 });

  // Shovel arm on the left deck with a scoop of rubble; it swings up and over for the toss.
  const arm = kit.part([-1.3, 3.0, -2.4]);
  for (const s of [-1, 1]) arm.box([0.25, 0.3, 3.4], [-1.3 + s * 0.45, 3.0, -0.9], c.metal);
  arm.box([1.8, 0.25, 1.3], [-1.3, 3.0, 0.9], c.dark);
  arm.box([1.8, 0.8, 0.2], [-1.3, 3.3, 1.5], c.dark);
  arm.box([0.2, 0.8, 1.3], [-2.2, 3.3, 0.9], c.dark);
  arm.box([0.2, 0.8, 1.3], [-0.4, 3.3, 0.9], c.dark);
  for (const [x, z] of [[-1.7, 0.7], [-0.9, 1.0], [-1.3, 0.6]] as const) arm.ico(0.42, [x, 3.55, z], ROCK, { jitter: 0.25 });
  arm.box([1.4, 0.12, 0.12], [-1.3, 3.75, 1.62], c.glow, { glow: 1 });
  arm.cyl(0.3, 1.3, [-1.3, 3.0, -2.4], c.hull2, { axis: 'x', seg: 8 });

  return kit.model((time, view) => {
    kit.roll(body, 0.45, view.dead);
    const bob = view.dead ? 0 : Math.abs(Math.sin(time * 5)) * 0.05;
    body.pivot.position.y = bob;
    if (!boulder.broken && !view.dead) boulder.pivot.rotation.x += (kit.dt * 9) / 2.0;
    const toss = kit.ease('toss', view.attacking === 'rubble' ? 1 : 0, 4.5);
    arm.pivot.position.y = 3.0 + bob;
    arm.pivot.rotation.x = -1.6 * toss;
    arm.glow.value = 0.3 + toss * 1.5 * pulse(time, 6);
  });
};

/** A war-converted excavator: wide tracks, turntable body, boom and stick with a giant bucket. */
export const quarrymaster: BossBuilder = (spec) => {
  const kit = new Kit(spec);
  const c = kit.pal;
  kit.shadow(11, 11, 1);

  const base = kit.part([0, 0, 0]);
  for (const s of [-1, 1] as const) track(base, s * 3.9, 0, 9, 2.3, 1.9, c, s);
  base.box([5.2, 1.0, 4.2], [0, 1.4, 0], c.dark);

  // Upper body on a turntable, with the cab, counterweight and engine house.
  const upper = kit.part([0, 2.0, 0]);
  upper.cyl(2.6, 0.5, [0, 2.15, 0], c.metal, { seg: 14 });
  upper.box([8.4, 2.6, 6.0], [0, 3.7, -0.6], c.hull);
  upper.box([8.6, 0.25, 6.2], [0, 5.05, -0.6], c.hull2);
  upper.box([8.2, 2.4, 2.0], [0, 3.6, -4.4], c.hull2);
  for (let i = 0; i < 8; i++) upper.box([0.55, 2.2, 0.06], [-3.6 + i * 1.03, 3.6, -5.42], i % 2 ? c.dark : c.accent, { rot: [0, 0, 0.5] });
  upper.box([2.8, 2.6, 2.8], [-2.7, 6.4, 1.2], c.hull);
  upper.box([2.4, 1.0, 0.1], [-2.7, 6.7, 2.62], c.glass);
  upper.box([2.0, 0.14, 0.1], [-2.7, 6.2, 2.64], c.glow, { glow: 1 });
  upper.box([3.0, 0.25, 3.0], [-2.7, 7.8, 1.2], c.hull2);
  upper.box([2.6, 1.4, 2.6], [2.8, 5.8, -2.4], c.hull2);
  upper.cyl(0.22, 2.2, [3.6, 7.2, -2.8], c.dark, { seg: 6 });
  for (const s of [-1, 1]) upper.box([0.45, 0.3, 0.1], [s * 3.8, 4.4, 2.42], c.lamp, { glow: 0.8 });
  // Boom foot.
  upper.box([2.0, 1.2, 1.6], [0, 5.0, 2.0], c.hull2);

  // Boom: built lying along +z from its foot, raised by the pivot.
  const boom = kit.part([0, 5.0, 2.2], upper);
  boom.box([1.3, 1.2, 7.0], [0, 5.0, 5.5], c.hull);
  boom.box([1.5, 0.2, 6.4], [0, 5.65, 5.5], c.hull2);
  for (const s of [-1, 1]) boom.cyl(0.22, 4.4, [s * 0.75, 4.3, 4.6], c.metal, { axis: 'z', seg: 6 });

  // Stick: hangs from the joint at the boom's tip. The joint (x −2.5…2.5) is the weak point.
  const stick = kit.part([0, 5.0, 9.0], boom);
  stick.cyl(0.8, 2.6, [0, 5.0, 9.0], c.metal, { axis: 'x', seg: 10 });
  stick.cyl(0.84, 1.6, [0, 5.0, 9.0], c.glow, { axis: 'x', seg: 10, glow: 1 });
  for (const s of [-1, 1]) stick.cyl(0.55, 0.4, [s * 1.5, 5.0, 9.0], c.hull2, { axis: 'x', seg: 8 });
  stick.box([1.0, 5.2, 1.0], [0, 2.4, 9.0], c.hull);
  stick.cyl(0.18, 4.0, [0, 3.0, 9.6], c.metal, { seg: 6 });

  // Bucket at the stick's foot: an open scoop with five teeth.
  const bucket = kit.part([0, 0.0, 9.0], stick);
  bucket.box([4.6, 0.3, 2.2], [0, -1.6, 9.9], c.metal);
  bucket.box([4.6, 2.0, 0.3], [0, -0.7, 8.9], c.metal);
  bucket.box([0.3, 2.0, 2.2], [-2.3, -0.7, 9.9], c.metal);
  bucket.box([0.3, 2.0, 2.2], [2.3, -0.7, 9.9], c.metal);
  bucket.box([4.0, 0.25, 0.25], [0, 0.0, 9.0], c.metal);
  for (let i = 0; i < 5; i++) bucket.cyl(0.0, 0.7, [-1.8 + i * 0.9, -1.6, 11.3], c.accent, { axis: 'z', seg: 4, r2: 0.22 });
  for (let i = 0; i < 4; i++) bucket.box([0.6, 0.1, 0.06], [-1.6 + i * 1.07, -1.2, 8.72], c.accent, { rot: [0, 0, 0.6] });

  return kit.model((time, view) => {
    kit.roll(base, 0.57, view.dead);
    const a = view.attacking;
    const exposed = view.exposed.has('joint');
    const slam = kit.ease('slam', a === 'bucket-slam' || a === 'double-slam' ? 1 : 0, 4);
    const down = kit.ease('down', exposed ? 1 : 0, 7);
    const slide = kit.ease('slide', a === 'landslide' ? 1 : 0, 3);
    // Double Slam swings between the sides; the plain slam favours one side per cycle.
    const side = a === 'double-slam' ? Math.sign(Math.sin(time * 4)) : (view.side || (Math.floor(time / 2.5) % 2 ? 1 : -1));
    const sway = view.dead ? 0 : Math.sin(time * 0.7) * 0.05;
    upper.pivot.rotation.y = sway + kit.ease('yaw', side * 0.4 * slam - 0.55 * slide, 4);
    // Boom elevation and stick swing (absolute, from vertical), blended across the poses.
    // At rest the bucket hangs low in front under the raised joint; for a slam the stick swings
    // up and the bucket is held high over the lane; after it, the bucket lies on the road.
    let boomUp = 0.55 + 0.25 * slam + 0.1 * slide;
    let stickOut = 0.35 + 1.35 * slam + 0.2 * slide;
    boomUp = boomUp * (1 - down) + 0.15 * down;
    stickOut = stickOut * (1 - down) + 0.6 * down;
    if (view.dead) {
      boomUp = 0.1;
      stickOut = 0.9;
    }
    const bu = kit.ease('boomUp', boomUp, 5);
    const so = kit.ease('stickOut', stickOut, 5);
    boom.pivot.rotation.x = -bu;
    stick.pivot.rotation.x = bu - so;
    bucket.pivot.rotation.x = 0.9 * slam + 0.3 * down - 0.6 * slide;
    stick.glow.value = down * (1.4 + 1.2 * pulse(time, 4)) + 0.05;
  });
};
