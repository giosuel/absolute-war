import * as B from './balance';
import { apply } from './ops';
import { coverage, createGame, footprint, step, type GameState, type Panel, type RObject, type RWall } from './sim';
import type { Level } from './level';
import { damageMultiplier, hitRate } from './weapons';

/*
 * A bot that plays the game through the same simulation as the player. The level generator uses
 * it to prove every level can be won and to tune boss HP; the browser can run it too
 * (`?bot`). It decides every `reaction` seconds, which stands in for a person's reaction time,
 * and its skill is the share of its fire that lands.
 */

const CANDIDATES = 29;

function candidates(g: GameState): number[] {
  const half = B.LANE_HALF - footprint(g.squad.n) / 2;
  const xs: number[] = [];
  for (let i = 0; i < CANDIDATES; i++) xs.push(-half + (2 * half * i) / (CANDIDATES - 1));
  return xs;
}

function at(g: GameState, x: number) {
  return { ...g.squad, x };
}

function panelValueAfterFire(g: GameState, p: Panel, seconds: number): number {
  const spec = p.spec;
  if (spec.op !== '+' && spec.op !== '-') return p.value;
  const hits = hitRate(g.squad.weapon) * g.skill * seconds;
  return spec.op === '+' ? p.value + spec.step * hits : p.value - spec.step * hits;
}

function panelResult(n: number, p: Panel, value: number): number {
  return apply(n, p.spec.op, value);
}

/** What breaking a wall is worth, in soldiers after it. */
function rewardResult(n: number, w: RWall): number {
  const r = w.reward;
  switch (r.kind) {
    case 'tier':
      return n * B.TIER_VALUE;
    case 'weapon':
      return n * B.WEAPON_VALUE;
    case 'add':
      return n + r.value;
    case 'mul':
      return n * r.value;
  }
}

/** Rough squad size after the next stretch of road if the squad holds x. */
function runScore(g: GameState, x: number): number {
  const s = at(g, x);
  let n = g.squad.n;
  let seenGate = false;
  // Fire spent on nearer enemies isn't there for the ones behind them.
  const spent = { fire: 0 };
  const upcoming = g.objects
    .filter((o) => !o.done && o.d >= g.dist - 0.5 && o.d - g.dist <= B.FIRE_RANGE + 4)
    .sort((a, b) => a.d - b.d);
  for (const o of upcoming) {
    const closing = B.RUN_SPEED + (o.kind === 'horde' && o.d - g.dist <= B.STREAM_WAKE ? o.speed : 0);
    const t = Math.max(0, (o.d - g.dist) / closing);
    n = objectEffect(g, o, s, n, t, seenGate, spent);
    if (o.kind === 'gates') seenGate = true;
    if (n < 1) return -1e9;
  }
  return Math.log(n);
}

function objectEffect(
  g: GameState,
  o: RObject,
  s: GameState['squad'],
  n: number,
  t: number,
  seenGate: boolean,
  spent: { fire: number },
): number {
  const fire = n * B.DAMAGE_PER_SOLDIER * damageMultiplier(g.squad.weapon) * g.skill;
  const hits = hitRate(g.squad.weapon) * g.skill * t;
  switch (o.kind) {
    case 'gates': {
      if (seenGate) return n;
      const p = s.x < 0 ? o.left : o.right;
      return panelResult(n, p, panelValueAfterFire(g, p, t));
    }
    case 'horde': {
      const cov = coverage(s, o.x0, o.x1);
      if (cov <= 0) return n;
      const shot = Math.min(o.count, Math.max(0, fire * t * cov - spent.fire));
      spent.fire += shot;
      const left = o.count - shot;
      // Head on it's a fight to the end; a glancing clash only costs the soldiers on its band.
      return n + shot * o.recruit - (cov >= 0.999 ? left : Math.min(left, n * cov));
    }
    case 'barrel':
      if (o.exploded) return n;
      if (hits * coverage(s, o.x - 0.9, o.x + 0.9) >= o.hp) return n * 1.05; // blowing it up helps
      return n - n * B.BARREL_SQUAD_SHARE * coverage(s, o.x - 3, o.x + 3);
    case 'wall': {
      const cov = coverage(s, o.x0, o.x1);
      if (cov <= 0) return n;
      if (o.broken) return n;
      if (hits * cov >= o.hp) return rewardResult(n, o);
      return n - n * B.WALL_CRASH_SHARE * (o.hp / o.hits) * cov;
    }
    case 'mines': {
      const cov = coverage(s, o.x0, o.x1);
      const left = Math.max(0, o.hp - hits * cov) / o.hits;
      return n - n * o.share * left * cov;
    }
    case 'turret': {
      const side = o.side > 0 ? coverage(s, B.TURRET_HIT_INNER, B.LANE_HALF) : coverage(s, -B.LANE_HALF, -B.TURRET_HIT_INNER);
      return side > 0 ? n * 1.02 : n * (1 - o.sharePerSecond * t);
    }
    case 'artillery':
      return o.d - g.dist <= B.ARTILLERY_WARNING ? n - n * o.share * coverage(s, o.x0, o.x1) : n;
  }
}

function bossScore(g: GameState, x: number): number {
  const b = g.boss!;
  const s = at(g, x);
  let danger = 0;
  for (const a of b.attacks) {
    const cov = a.inverted ? 1 - coverage(s, a.x0, a.x1) : coverage(s, a.x0, a.x1);
    const soon = a.landsAt - b.t < 2.2 ? 1 : 0.3;
    danger += cov * Math.max(a.share, 0.1) * soon * (a.perSecond ? 2 : 1);
  }
  for (const a of b.adds) {
    const cov = coverage(s, a.x0, a.x1);
    danger += cov * Math.min(1, a.count / Math.max(1, g.squad.n)) * 0.6;
  }
  // Damage potential: how much of the squad lines up with something worth hitting.
  let aim = coverage(s, b.cx - b.spec.halfWidth, b.cx + b.spec.halfWidth);
  for (const p of b.parts) {
    if (p.spec.exposedBy && p.exposedUntil > b.t) aim += coverage(s, b.cx + p.spec.x0, b.cx + p.spec.x1) * p.spec.mult;
  }
  const travel = Math.abs(x - g.squad.x) * 0.01;
  return aim * 0.25 - danger * 4 - travel;
}

/** Where the bot wants the squad to be. */
export function decide(g: GameState): number {
  const score = g.phase === 'boss' ? (x: number) => bossScore(g, x) : (x: number) => runScore(g, x);
  let bestX = g.squad.x;
  let best = score(bestX);
  for (const x of candidates(g)) {
    const v = score(x) - Math.abs(x - g.squad.x) * 1e-4;
    if (v > best + 1e-9) {
      best = v;
      bestX = x;
    }
  }
  return bestX;
}

export interface PlayResult {
  won: boolean;
  n: number;
  nAtBoss: number;
  weaponAtBoss: number;
  time: number;
  bossTime: number;
}

/**
 * Plays a whole level with the bot. `untilBoss` stops when the boss fight begins; `reaction` is
 * the time in seconds between its decisions.
 */
export function play(level: Level, skill: number, untilBoss = false, reaction = B.TYPICAL_REACTION): PlayResult {
  const every = Math.max(1, Math.round(reaction / B.TICK));
  const g = createGame(level, skill);
  let steer = 0;
  let ticks = 0;
  let weaponAtBoss = 1;
  let bossStart = 0;
  const limit = 60 * 60 * 6;
  while (g.phase !== 'won' && g.phase !== 'lost' && ticks < limit) {
    if (ticks % every === 0) steer = decide(g);
    const wasRun = g.phase === 'run';
    step(g, steer);
    g.events.length = 0;
    ticks++;
    if (wasRun && g.phase === 'boss') {
      weaponAtBoss = damageMultiplier(g.squad.weapon);
      bossStart = g.time;
      if (untilBoss) break;
    }
  }
  return {
    won: g.phase === 'won',
    n: g.squad.n,
    nAtBoss: g.nAtBoss,
    weaponAtBoss,
    time: g.time,
    bossTime: bossStart ? g.time - bossStart : 0,
  };
}
