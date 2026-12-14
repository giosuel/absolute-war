import * as B from './balance';
import { bossFor } from './bosses';
import { play } from './bot';
import type { GateSpec, Level, LevelObject, Mode, Reward } from './level';
import { apply } from './ops';
import { rng } from '../core/rng';
import { hitRate, type WeaponKind } from './weapons';
import { laneRange } from './sim';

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
  /** Where the gate pairs and the walls are. */
  gates: number[];
  walls: number[];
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
  const good = goodGate(c);
  const bad = badGate(c);
  const [left, right] = c.r() < 0.5 ? [good, bad] : [bad, good];
  c.objects.push({ kind: 'gates', d, left, right });
  c.gates.push(d);
  c.est = Math.max(3, apply(c.est, good.op, good.value));
}

/** A full-width wave that waits on the road: it can't be dodged, only thinned. */
function addWave(c: Ctx, d: number, scale = 1): void {
  const count = share(c, (0.45 + 0.3 * c.hard) * scale, (0.8 + 0.4 * c.hard) * scale, 4);
  c.objects.push({ kind: 'horde', d, count, x0: -B.LANE_HALF, x1: B.LANE_HALF });
  // Fire thins it by about a third of the squad's size before contact.
  c.est = Math.max(c.est * 0.25, c.est - Math.max(0, count - 0.35 * c.est));
}

/** Volleys the squad can put into something during the approach at typical skill. */
function approachHits(c: Ctx, d: number): number {
  return hitRate({ kind: 'rifle', tier: tierAt(c, d) }) * (B.FIRE_RANGE / B.RUN_SPEED) * B.TYPICAL_SKILL;
}

function reward(c: Ctx): Reward {
  const roll = c.r();
  if (roll < 0.35) return { kind: 'tier' };
  if (roll < 0.55 && c.D >= 3) return { kind: 'weapon', weapon: WEAPONS[int(c, 0, 2)] };
  if (roll < 0.8) return { kind: 'add', value: share(c, 0.3, 0.7, 3) };
  return { kind: 'mul', value: c.D >= 20 && c.r() < 0.25 ? 3 : 2 };
}

function addWall(c: Ctx, d: number, s: -1 | 1): void {
  const easy = c.D <= 3 ? 0.75 : 1;
  const hits = Math.max(3, Math.round(approachHits(c, d) * between(c, 0.3, 0.6) * easy));
  const r = reward(c);
  c.objects.push({ kind: 'wall', d, side: s, hits, reward: r });
  c.walls.push(d);
  // Walls are optional: count about half of what they give.
  if (r.kind === 'add') c.est += r.value * 0.5;
  else if (r.kind === 'mul') c.est *= 1 + (r.value - 1) * 0.5;
  else c.est *= 1.1;
}

function addObject(c: Ctx, d: number, index: number): number {
  const weights: [string, number][] = [
    ['wall', 4],
    ['gates', index >= 1 ? 1 : 0],
    ['wave', c.D >= 4 && index >= 2 ? 0.8 : 0],
    ['barrel', c.D >= 3 ? 0.9 : 0],
    ['mines', c.D >= 6 ? 0.9 : 0],
    ['turret', c.D >= 10 ? 0.7 : 0],
    ['artillery', c.D >= 14 ? 0.8 : 0],
  ];
  const total = weights.reduce((a, [, w]) => a + w, 0);
  let pick = c.r() * total;
  let kind = 'wall';
  for (const [k, w] of weights) {
    pick -= w;
    if (pick <= 0) {
      kind = k;
      break;
    }
  }
  switch (kind) {
    case 'wall':
      // Sometimes a wall in each side lane: pick one.
      if (c.r() < 0.35) {
        addWall(c, d, -1);
        addWall(c, d, 1);
      } else addWall(c, d, side(c));
      return d;
    case 'gates':
      addGates(c, d);
      return d;
    case 'wave':
      addWave(c, d);
      return d;
    case 'barrel':
      // In the middle lane: shoot it and the stream behind it goes up with it.
      c.objects.push({ kind: 'barrel', d, x: between(c, -1.5, 1.5), hits: int(c, 5, 9) });
      return d;
    case 'mines': {
      // A minefield in a side lane, often guarding a wall behind it.
      const s = side(c);
      const [x0, x1] = laneRange(s);
      c.objects.push({ kind: 'mines', d, length: 10, x0, x1, hits: int(c, 8, 14), share: 0.3 });
      if (c.r() < 0.6) addWall(c, d + 16, s);
      return d + 16;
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

/**
 * Stream groups start walking when the squad is STREAM_WAKE away, so they meet it about this far
 * before where they were placed.
 */
const STREAM_DRIFT = B.STREAM_WAKE * (B.STREAM_SPEED / (B.RUN_SPEED + B.STREAM_SPEED));

/**
 * The enemy stream down the middle lane, in bursts, sized against the squad expected at each
 * point. It leaves the squad a quiet moment around each wall: clear the burst, then go for it.
 */
function addStream(c: Ctx, marks: [number, number][]): void {
  let k = 0;
  let z = 36;
  let burst = int(c, 3, 6);
  while (z < c.length - 4) {
    while (k + 1 < marks.length && marks[k + 1][0] <= z) k++;
    const est = marks[k][1];
    // Where this group meets the squad.
    const meet = z - STREAM_DRIFT;
    // Gate pairs span the whole road: leave the stream a gap around them, and around the stretch
    // where the squad shoots at a wall.
    const quiet =
      c.gates.some((g) => Math.abs(g - meet) < 12) || c.walls.some((w) => meet > w - B.FIRE_RANGE * 0.6 && meet < w + 4);
    if (!quiet) {
      const count = Math.max(3, Math.round(est * between(c, 0.07, 0.12) * (1 + 0.8 * c.hard)));
      c.objects.push({
        kind: 'horde',
        d: z,
        count,
        x0: -B.LANE_SPLIT + 0.4,
        x1: B.LANE_SPLIT - 0.4,
        speed: B.STREAM_SPEED,
        recruit: B.RECRUIT_SHARE,
      });
    }
    z += between(c, 9, 13);
    if (--burst <= 0) {
      z += between(c, 20, 32); // a breather between bursts
      burst = int(c, 3, 6);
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
  const c: Ctx = { r: rng(seed), D, hard: Math.min(1, (D - 1) / 59), est: start, length, objects: [], gates: [], walls: [] };

  let d = 45;
  let i = 0;
  const marks: [number, number][] = [[0, c.est]];
  while (d < length - 25) {
    d = addObject(c, d, i++);
    marks.push([d, c.est]);
    d += between(c, B.SPACING_MIN, B.SPACING_MAX);
  }
  addStream(c, marks);
  c.objects.sort((a, b) => a.d - b.d);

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

  // Tune the boss: start from the formula in N-2, then search for HP at which the typical bot wins
  // but leaves a real share of its squad there.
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
  // Search the HP between too weak (the bot keeps too much) and too strong (it loses or keeps
  // too little); the strongest boss that is still fair wins.
  let fair: number | null = null;
  let lo = 0;
  let hi = Infinity;
  for (let attempt = 0; attempt < 14; attempt++) {
    level.boss = bossFor(map, mapLevel, Math.max(1, Math.round(hp)));
    const result = play(level, B.TYPICAL_SKILL);
    const kept = result.won ? result.n / nTyp : 0;
    if (kept >= B.MIN_SURVIVAL) {
      fair = hp;
      if (kept <= B.MAX_SURVIVAL) return level;
      lo = hp;
    } else {
      hi = hp;
    }
    hp = hi === Infinity ? hp * 1.6 : Math.max(1, (lo + hi) / 2);
    if (hi - lo < 1) break;
  }
  if (fair !== null) {
    level.boss = bossFor(map, mapLevel, Math.max(1, Math.round(fair)));
    return level;
  }
  return force ? level : null;
}
