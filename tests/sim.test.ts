import { describe, expect, test } from 'vitest';
import { apply } from '../src/game/ops';
import { aimColumns, coverage, createGame, fireColumns, footprint, step } from '../src/game/sim';
import type { Level } from '../src/game/level';
import { bossFor } from '../src/game/bosses';
import { FIRE_RANGE, LANE_SPLIT, RECRUIT_SHARE, SQUAD_MAX_WIDTH } from '../src/game/balance';

function level(objects: Level['objects'], start = 20): Level {
  return { number: 1, mode: 'campaign', seed: 1, map: 0, mapLevel: 0, start, length: 100, objects, boss: bossFor(0, 0, 5) };
}

describe('rules', () => {
  test('gate maths', () => {
    expect(apply(10, '+', 5)).toBe(15);
    expect(apply(10, '-', 15)).toBe(0);
    expect(apply(10, 'x', 3)).toBe(30);
    expect(apply(10, '/', 3)).toBe(3);
    // A "-" gate shot past zero adds.
    expect(apply(10, '-', -4)).toBe(14);
  });

  test('the squad never gets wider than a gate', () => {
    expect(footprint(1e12)).toBe(SQUAD_MAX_WIDTH);
    // ...and it always fits into one of the three lanes.
    expect(SQUAD_MAX_WIDTH).toBeLessThan(2 * LANE_SPLIT);
  });

  test('the squad passes through the gate on its side', () => {
    const g = createGame(level([{ kind: 'gates', d: 20, left: { op: 'x', value: 2, step: 1 }, right: { op: '/', value: 2, step: 1 } }]));
    while (g.dist < 21) step(g, -5);
    expect(g.squad.n).toBe(40);
  });

  test('shooting a minus gate turns it around', () => {
    const g = createGame(level([{ kind: 'gates', d: 40, left: { op: '-', value: 5, step: 1 }, right: { op: '+', value: 1, step: 1 } }]));
    while (g.dist < 41) step(g, -5);
    expect(g.squad.n).toBeGreaterThan(20);
  });

  test('a horde the squad avoids does nothing; one it meets cancels out', () => {
    const avoid = createGame(level([{ kind: 'horde', d: 30, count: 1000, x0: -7, x1: 0 }]));
    while (avoid.dist < 31) step(avoid, 5);
    expect(avoid.squad.n).toBe(20);
    const meet = createGame(level([{ kind: 'horde', d: 30, count: 1000, x0: -7, x1: 7 }]));
    for (let i = 0; i < 600 && meet.phase === 'run'; i++) step(meet, 0);
    expect(meet.phase).toBe('lost');
  });

  test('coverage is the share of the footprint inside a band', () => {
    const g = createGame(level([], 100));
    g.squad.x = 0;
    expect(coverage(g.squad, -10, 10)).toBe(1);
    expect(coverage(g.squad, 0, 10)).toBeCloseTo(0.5);
  });

  test('one artillery hit takes at most the capped share', () => {
    const g = createGame(level([{ kind: 'artillery', d: 10, x0: -7, x1: 7, share: 0.9 }], 1000));
    while (g.dist < 11) step(g, 0);
    expect(g.squad.n).toBeCloseTo(650);
  });

  test('stream enemies walk towards the squad, and shooting them recruits soldiers', () => {
    const g = createGame(level([{ kind: 'horde', d: 60, count: 10, x0: -3, x1: 3, speed: 4, recruit: RECRUIT_SHARE }], 200));
    step(g, 0);
    const o = g.objects[0];
    expect(o.d).toBeLessThan(60);
    for (let i = 0; i < 600 && !o.done; i++) step(g, 0);
    // 200 soldiers shoot all ten before they arrive: five join.
    expect(g.squad.n).toBeGreaterThan(204);
    expect(g.squad.n).toBeLessThanOrEqual(205);
  });

  test('a squad in a side lane lets the stream pass', () => {
    const g = createGame(level([{ kind: 'horde', d: 30, count: 1000, x0: -3, x1: 3, speed: 4, recruit: 0.5 }], 20));
    g.squad.x = 6;
    for (let i = 0; i < 400; i++) step(g, 6);
    expect(g.squad.n).toBe(20);
    expect(g.objects[0].done).toBe(true);
  });

  test('breaking a wall gives its reward; running into a standing one costs soldiers', () => {
    const broken = createGame(level([{ kind: 'wall', d: 40, side: 1, hits: 5, reward: { kind: 'mul', value: 2 } }], 20));
    broken.squad.x = 6;
    while (broken.dist < 41) step(broken, 6);
    expect(broken.squad.n).toBe(40);
    const crash = createGame(level([{ kind: 'wall', d: 5, side: 1, hits: 500, reward: { kind: 'tier' } }], 100));
    crash.squad.x = 6;
    while (crash.dist < 6) step(crash, 6);
    expect(crash.squad.n).toBeLessThan(75);
    expect(crash.squad.weapon.tier).toBe(0);
  });

  test('a wall in the other lane is out of reach', () => {
    const g = createGame(level([{ kind: 'wall', d: 40, side: -1, hits: 5, reward: { kind: 'tier' } }], 20));
    g.squad.x = 6;
    while (g.dist < 41) step(g, 6);
    expect(g.squad.weapon.tier).toBe(0);
    expect(g.squad.n).toBe(20);
  });

  test('each fire column stops at what is in front of it, not at the nearest thing anywhere', () => {
    const g = createGame(
      level([
        { kind: 'wall', d: 15, side: -1, hits: 50, reward: { kind: 'tier' } },
        { kind: 'horde', d: 30, count: 100, x0: -2.6, x1: 2.6 },
      ]),
    );
    g.squad.n = 2000;
    g.squad.x = -4;
    const { left, width } = fireColumns(g.squad);
    const aims = aimColumns(g);
    aims.forEach((t, c) => {
      const cx = left + (c + 0.5) * width;
      if (cx < -LANE_SPLIT) expect(t.ahead).toBe(15);
      else if (cx > -2.6 && cx < 2.6) expect(t.ahead).toBe(30);
    });
    expect(aims.some((t) => t.ahead === 30)).toBe(true);
    // Once the wall is down, its columns fly on to the full range.
    g.objects[0].done = true;
    expect(aimColumns(g)[0].ahead).toBe(FIRE_RANGE);
  });
});
