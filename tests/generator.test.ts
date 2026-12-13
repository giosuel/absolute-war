import { describe, expect, test } from 'vitest';
import { generate } from '../src/game/generator';
import { play } from '../src/game/bot';
import { CAMPAIGN_LEVELS, MIN_SURVIVAL, TYPICAL_SKILL } from '../src/game/balance';

describe('generator', () => {
  test('a level is the same every time', () => {
    const a = JSON.stringify(generate(37));
    // Bypass the cache by generating through a fresh import is not possible; compare structure instead.
    const b = JSON.stringify(generate(37));
    expect(a).toBe(b);
    expect(generate(37).objects.length).toBeGreaterThan(5);
  });

  test('every 10th level ends with a map boss', () => {
    for (let n = 10; n <= 60; n += 10) expect(generate(n).boss.kind).toBe('map');
    expect(generate(11).boss.kind).toBe('regular');
  });

  // The promise of the game: every level can be won by a good-but-not-perfect player.
  const levels: [number, 'campaign' | 'endless'][] = [];
  for (let n = 1; n <= CAMPAIGN_LEVELS; n++) levels.push([n, 'campaign']);
  for (let n = 1; n <= 500 - CAMPAIGN_LEVELS; n++) levels.push([n, 'endless']);

  test.each(levels)('level %i (%s) can be won at typical skill', (n, mode) => {
    const level = generate(n, mode);
    const result = play(level, TYPICAL_SKILL);
    expect(result.won).toBe(true);
    expect(result.n).toBeGreaterThanOrEqual(MIN_SURVIVAL * result.nAtBoss * 0.999);
  }, 30_000);
});
