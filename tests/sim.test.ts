import { describe, expect, test } from 'vitest';
import { apply } from '../src/game/ops';
import { coverage, createGame, footprint, step } from '../src/game/sim';
import type { Level } from '../src/game/level';
import { bossFor } from '../src/game/bosses';
import { SQUAD_MAX_WIDTH } from '../src/game/balance';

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
    expect(SQUAD_MAX_WIDTH).toBeLessThan(7);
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
});
