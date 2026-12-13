import * as B from './balance';
import { bossFor } from './bosses';
import { play } from './bot';
import type { GateSpec, Level, LevelObject, Mode, PanelSpec } from './level';
import { apply } from './ops';
import { rng } from '../core/rng';
import { hitRate, type WeaponKind } from './weapons';

/*
 * Seeded level generator. Level N of a mode is the same on every device. Obstacles are sized
 * against an estimate of the squad at that point (so the numbers scale freely), and the boss's HP
 * is then tuned by playing the level with the balance bot at typical skill: the generator only
 * returns levels the bot wins with at least MIN_SURVIVAL of the squad it brought to the boss.
 */

/** Difficulty index: campaign level N, or endless stage K continuing after level 10. */
export function difficulty(number: number, mode: Mode): number {
  return mode === 'campaign' ? number : B.ENDLESS_UNLOCK + number;
}

export function mapOf(number: number, mode: Mode): number {
  return mode === 'campaign'
    ? Math.floor((number - 1) / B.LEVELS_PER_MAP) % B.MAPS
    : Math.floor((difficulty(number, mode) - 1) / B.LEVELS_PER_MAP) % B.MAPS;
}

export function startSquad(D: number): number {
  return Math.round(B.START_SQUAD * B.LEVEL_GROWTH ** (D - 1));
}

const WEAPONS: WeaponKind[] = ['rapid', 'spread', 'rockets'];

interface Ctx {
  r: () => number;
  D: number;
  /** 0 at level 1, 1 at level 60 and beyond. */
  hard: number;
  est: number;
  length: number;
  objects: LevelObject[];
}

const between = (c: Ctx, lo: number, hi: number) => lo + c.r() * (hi - lo);
const int = (c: Ctx, lo: number, hi: number) => Math.floor(between(c, lo, hi + 1));
const share = (c: Ctx, lo: number, hi: number, min: number) => Math.max(min, Math.round(c.est * between(c, lo, hi)));
const side = (c: Ctx): -1 | 1 => (c.r() < 0.5 ? -1 : 1);

/** Shooting a +/- gate moves its value by about 2% of the squad per volley. */
const stepFor = (c: Ctx) => Math.max(1, Math.round(c.est * 0.02));

function goodGate(c: Ctx): GateSpec {
  if (c.r() < 0.3) return { op: 'x', value: c.r() < 0.75 ? 2 : 3, step: 1 };
  return { op: '+', value: share(c, 0.35 - 0.1 * c.hard, 0.9 - 0.3 * c.hard, 3), step: stepFor(c) };
}

function badGate(c: Ctx): GateSpec {
  if (c.r() < 0.3) return { op: '/', value: c.r() < 0.7 ? 2 : 3, step: 1 };
  return { op: '-', value: share(c, 0.2 + 0.1 * c.hard, 0.55 + 0.15 * c.hard, 3), step: stepFor(c) };
}

/** Weapon tier the squad will have at distance d (automatic upgrades). */
function tierAt(c: Ctx, d: number): number {
  return B.AUTO_UPGRADES.filter((u) => d >= u * c.length).length;
}

function addGates(c: Ctx, d: number): void {
  let good: PanelSpec = goodGate(c);
  if (c.D >= 5 && c.r() < 0.12) good = { op: 'weapon', weapon: WEAPONS[int(c, 0, 2)] };
  const bad = badGate(c);
  const [left, right] = c.r() < 0.5 ? [good, bad] : [bad, good];
  c.objects.push({ kind: 'gates', d, left, right });
  if (good.op !== 'weapon') c.est = Math.max(3, apply(c.est, good.op, good.value));
}

function addHorde(c: Ctx, d: number, scale = 1): void {
  const count = share(c, (0.55 + 0.35 * c.hard) * scale, (0.95 + 0.45 * c.hard) * scale, 4);
  const full = c.r() < 0.6;
  const s = side(c);
  const [x0, x1] = full ? [-B.LANE_HALF, B.LANE_HALF] : s < 0 ? [-B.LANE_HALF, 0.5] : [-0.5, B.LANE_HALF];
  c.objects.push({ kind: 'horde', d, count, x0, x1 });
  // Fire thins it by about a third of the squad's size before contact.
  c.est = Math.max(c.est * 0.25, c.est - Math.max(0, count - 0.35 * c.est));
}

function addObject(c: Ctx, d: number, index: number): number {
  const weights: [string, number][] = [
    ['gates', 4],
    ['horde', index >= 2 ? 2 : 0],
    ['barrel', c.D >= 3 ? 1 : 0],
    ['crate', c.D >= 4 ? 0.7 : 0],
    ['lock', c.D >= 6 ? 0.8 : 0],
    ['mines', c.D >= 10 ? 0.8 : 0],
    ['turret', c.D >= 14 ? 0.7 : 0],
    ['artillery', c.D >= 18 ? 0.8 : 0],
  ];
  const total = weights.reduce((a, [, w]) => a + w, 0);
  let pick = c.r() * total;
  let kind = 'gates';
  for (const [k, w] of weights) {
    pick -= w;
    if (pick <= 0) {
      kind = k;
      break;
    }
  }
  const approach = (B.FIRE_RANGE / B.RUN_SPEED) * B.TYPICAL_SKILL;
  switch (kind) {
    case 'gates':
      addGates(c, d);
      return d;
    case 'horde':
      addHorde(c, d);
      return d;
    case 'barrel': {
      // A barrel guarding a horde: shoot it and the horde behind it shrinks.
      const x = between(c, -5, 5);
      c.objects.push({ kind: 'barrel', d, x, hits: int(c, 5, 9) });
      addHorde(c, d + 8, 1.15);
      return d + 8;
    }
    case 'crate':
      c.objects.push({ kind: 'crate', d, x: between(c, -5, 5), hits: int(c, 8, 14), weapon: WEAPONS[int(c, 0, 2)] });
      return d;
    case 'lock': {
      const s = side(c);
      const [x0, x1] = s < 0 ? [-B.LANE_HALF, -1] : [1, B.LANE_HALF];
      // Needs most of the approach spent shooting it: that's the commitment.
      const hits = Math.round(hitRate({ kind: 'rifle', tier: tierAt(c, d) }) * approach * between(c, 0.6, 0.85));
      const reward: PanelSpec = c.r() < 0.4 ? { op: 'weapon', weapon: WEAPONS[int(c, 0, 2)] } : { op: 'x', value: int(c, 3, 5), step: 1 };
      c.objects.push({ kind: 'lock', d, x0, x1, hits, reward });
      return d;
    }
    case 'mines': {
      const s = side(c);
      const wide = between(c, 5, 9);
      const [x0, x1] = s < 0 ? [-B.LANE_HALF, -B.LANE_HALF + wide] : [B.LANE_HALF - wide, B.LANE_HALF];
      c.objects.push({ kind: 'mines', d, length: 10, x0, x1, hits: int(c, 8, 14), share: 0.3 });
      c.est *= 0.95;
      return d + 10;
    }
    case 'turret':
      c.objects.push({ kind: 'turret', d, side: side(c), hits: int(c, 14, 22), sharePerSecond: between(c, 0.02, 0.035) });
      c.est *= 0.95;
      return d;
    default: {
      const w = between(c, 3, 5);
      const x0 = between(c, -B.LANE_HALF, B.LANE_HALF - w);
      c.objects.push({ kind: 'artillery', d, x0, x1: x0 + w, share: 0.25 });
      return d;
    }
  }
}

function seedOf(number: number, mode: Mode): number {
  return (Math.imul(number, 0x9e3779b1) ^ (mode === 'campaign' ? 0x1234567 : 0x7654321)) >>> 0;
}

const cache = new Map<string, Level>();

export function generate(number: number, mode: Mode = 'campaign'): Level {
  const key = `${mode}:${number}`;
  const hit = cache.get(key);
  if (hit) return hit;
  // Try layout variants in a fixed order until one can be won: still the same level everywhere.
  let level: Level | null = null;
  for (let variant = 0; variant < 16; variant++) {
    level = build(number, mode, variant);
    if (level) break;
  }
  // Practically unreachable; the balance tests would flag it.
  level ??= build(number, mode, 0, true)!;
  cache.set(key, level);
  return level;
}

/** Builds one layout variant and tunes its boss; null if the typical bot can't win it. */
function build(number: number, mode: Mode, variant: number, force = false): Level | null {
  const D = difficulty(number, mode);
  const seed = (seedOf(number, mode) + Math.imul(variant, 0x85ebca6b)) >>> 0;
  const map = mapOf(number, mode);
  const mapLevel = (D - 1) % B.LEVELS_PER_MAP;
  const start = startSquad(D);
  const length = Math.min(B.LENGTH_MAX, B.LENGTH_BASE + B.LENGTH_PER_LEVEL * D);
  const c: Ctx = { r: rng(seed), D, hard: Math.min(1, (D - 1) / 59), est: start, length, objects: [] };

  let d = 45;
  let i = 0;
  while (d < length - 25) {
    d = addObject(c, d, i++);
    d += between(c, B.SPACING_MIN, B.SPACING_MAX);
  }

  const level: Level = {
    number,
    mode,
    seed,
    map,
    mapLevel,
    start,
    length,
    objects: c.objects,
    boss: bossFor(map, mapLevel, 1),
  };

  // Tune the boss: start from the formula in N-2, then weaken it until the typical bot wins.
  const before = play(level, B.TYPICAL_SKILL, true);
  if (before.nAtBoss < 1 && !force) return null;
  const nTyp = Math.max(1, before.nAtBoss);
  const fire = B.DAMAGE_PER_SOLDIER * before.weaponAtBoss * B.TYPICAL_SKILL;
  const mapIndex = Math.min(5, Math.floor((D - 1) / B.LEVELS_PER_MAP));
  const toll = Math.min(0.7, Math.max(0.15, 0.15 + 0.06 * mapIndex + 0.035 * Math.min(mapLevel, 8)));
  let hp =
    level.boss.kind === 'regular'
      ? nTyp * (fire * 0.85 * ((B.BOSS_SPAWN_AHEAD - 1) / (B.RUN_SPEED + B.BOSS_APPROACH_SPEED)) + toll)
      : nTyp * fire * 0.7 * level.boss.parTime;
  for (let attempt = 0; attempt < 12; attempt++) {
    level.boss = bossFor(map, mapLevel, Math.max(1, Math.round(hp)));
    const result = play(level, B.TYPICAL_SKILL);
    if (result.won && result.n >= B.MIN_SURVIVAL * nTyp) return level;
    hp *= 0.8;
  }
  return force ? level : null;
}
