import * as B from './balance';
import type { BossSpec, Level, PanelSpec, PartSpec, PatternSpec, Reward } from './level';
import { apply } from './ops';
import { rng } from '../core/rng';
import { WEAPON_KINDS, damageMultiplier, hitRate, reach, type Weapon, type WeaponKind } from './weapons';

/*
 * The game's rules as a deterministic fixed-step simulation. It knows nothing about rendering:
 * the renderer reads the state and drains `events` for effects and sounds, and the balance bot
 * plays the very same code. Every quantity that matters is a share or an overlap, so the rules
 * work the same with 20 soldiers and with 1e12.
 */

// ---- Runtime objects ----

export interface Panel {
  spec: PanelSpec;
  /** Current value (shooting changes it). */
  value: number;
  x0: number;
  x1: number;
}

interface Base {
  d: number;
  done: boolean;
}

export type RGates = Base & { kind: 'gates'; left: Panel; right: Panel; chosen?: -1 | 1 };
export type RHorde = Base & {
  kind: 'horde';
  count: number;
  start: number;
  x0: number;
  x1: number;
  /** Walking speed towards the squad (0 for hordes that wait). */
  speed: number;
  recruit: number;
};
export type RBarrel = Base & { kind: 'barrel'; x: number; hp: number; hits: number; exploded: boolean };
export type RWall = Base & {
  kind: 'wall';
  side: -1 | 1;
  x0: number;
  x1: number;
  hp: number;
  hits: number;
  reward: Reward;
  broken: boolean;
};
export type RMines = Base & {
  kind: 'mines';
  length: number;
  x0: number;
  x1: number;
  hp: number;
  hits: number;
  share: number;
};
export type RTurret = Base & { kind: 'turret'; side: -1 | 1; hp: number; hits: number; sharePerSecond: number };
export type RArtillery = Base & { kind: 'artillery'; x0: number; x1: number; share: number };

export type RObject = RGates | RHorde | RBarrel | RWall | RMines | RTurret | RArtillery;

// ---- Boss runtime ----

export interface RPart {
  spec: PartSpec;
  hp: number;
  maxHp: number;
  alive: boolean;
  exposedUntil: number;
}

/** A lane-band attack: one zone across the lane with a warning time. */
export interface Attack {
  pattern: string;
  x0: number;
  x1: number;
  /** Fight time when the warning started and when it lands. */
  warnAt: number;
  landsAt: number;
  /** Instant attacks hit once; continuous ones hurt per second until `endsAt`. */
  share: number;
  perSecond: boolean;
  endsAt: number;
  /** Continuous zones can move: called every tick while active. */
  move?: (t: number, a: Attack) => void;
  /** For gap walls the zone is everything except [x0, x1]. */
  inverted?: boolean;
  landed: boolean;
}

/** Enemy soldiers sent by a boss: they run at the squad down a band of the lane. */
export interface Adds {
  count: number;
  x0: number;
  x1: number;
  /** Distance ahead of the squad. */
  ahead: number;
}

export interface BossState {
  spec: BossSpec;
  hp: number;
  maxHp: number;
  parts: RPart[];
  phase: number;
  transitionUntil: number;
  /** Fight time. */
  t: number;
  /** Distance ahead of the squad. */
  ahead: number;
  cx: number;
  nextAttack: number;
  attacks: Attack[];
  adds: Adds[];
  charging: boolean;
  contact: boolean;
  dead: boolean;
  patternTurn: number;
  disabled: Set<string>;
  sideTurn: number;
}

// ---- Events for the renderer ----

export type GameEvent =
  | { type: 'gate'; side: -1 | 1; text: string; good: boolean; before: number; after: number }
  | { type: 'weapon'; weapon: Weapon; source: 'wall' | 'upgrade' }
  | { type: 'explode'; d: number; x: number }
  | { type: 'loss'; amount: number; x0: number; x1: number; cause: string }
  | { type: 'opened'; d: number; x: number; what: 'wall' | 'mines' | 'turret' }
  | { type: 'melee'; start: boolean }
  | { type: 'boss'; what: 'appear' | 'phase' | 'part' | 'charge' | 'contact' | 'down'; detail?: string }
  | { type: 'strike'; x0: number; x1: number; pattern: string }
  | { type: 'end'; won: boolean };

export interface Squad {
  n: number;
  x: number;
  weapon: Weapon;
}

export type Phase = 'run' | 'boss' | 'won' | 'lost';

export interface GameState {
  level: Level;
  phase: Phase;
  /** Total time and the squad's distance along the road. */
  time: number;
  dist: number;
  squad: Squad;
  objects: RObject[];
  /** The horde the squad is fighting, if any. */
  melee: RHorde | null;
  boss: BossState | null;
  upgradesDone: number;
  /** Share of ideal fire that lands: 1 for players, lower for the balance bot. */
  skill: number;
  /** The squad's count when the boss fight began, for the balance checks. */
  nAtBoss: number;
  random: () => number;
  events: GameEvent[];
}

// ---- Helpers ----

export function footprint(n: number): number {
  return Math.max(B.SQUAD_WIDTH_PER_ROOT, Math.min(B.SQUAD_MAX_WIDTH, B.SQUAD_WIDTH_PER_ROOT * Math.sqrt(Math.max(1, n))));
}

export function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

function squadRange(s: Squad): [number, number] {
  const w = footprint(s.n);
  return [s.x - w / 2, s.x + w / 2];
}

/** Share of the squad inside [x0, x1]. */
export function coverage(s: Squad, x0: number, x1: number): number {
  const [a, b] = squadRange(s);
  return overlap(a, b, x0, x1) / (b - a);
}

export function panelText(p: Panel): string {
  const spec = p.spec;
  const v = Math.round(p.value);
  switch (spec.op) {
    case '+':
    case '-': {
      const signed = spec.op === '+' ? v : -v;
      return (signed >= 0 ? '+' : '−') + Math.abs(signed);
    }
    case 'x':
      return '×' + v;
    case '/':
      return '÷' + v;
  }
}

export function panelGood(p: Panel): boolean {
  const spec = p.spec;
  if (spec.op === 'x') return true;
  if (spec.op === '/') return false;
  return spec.op === '+' ? p.value >= 0 : p.value <= 0;
}

function applyPanel(n: number, p: Panel): number {
  return apply(n, p.spec.op, p.value);
}

function makePanel(spec: PanelSpec, x0: number, x1: number): Panel {
  return { spec, value: spec.value, x0, x1 };
}

/** The x-range of a side lane. */
export function laneRange(side: -1 | 1): [number, number] {
  return side < 0 ? [-B.LANE_HALF, -B.LANE_SPLIT] : [B.LANE_SPLIT, B.LANE_HALF];
}

/** The short text on an upgrade wall. */
export function rewardText(r: Reward): string {
  switch (r.kind) {
    case 'tier':
      return 'WEAPON +1';
    case 'weapon':
      return WEAPON_KINDS[r.weapon].name.toUpperCase();
    case 'add':
      return '+' + Math.round(r.value);
    case 'mul':
      return '×' + r.value;
  }
}

// ---- Setup ----

export function createGame(level: Level, skill = 1): GameState {
  const objects: RObject[] = level.objects.map((o): RObject => {
    switch (o.kind) {
      case 'gates':
        return {
          kind: 'gates',
          d: o.d,
          done: false,
          left: makePanel(o.left, -B.LANE_HALF, 0),
          right: makePanel(o.right, 0, B.LANE_HALF),
        };
      case 'horde':
        return { ...o, start: o.count, done: false, speed: o.speed ?? 0, recruit: o.recruit ?? 0 };
      case 'barrel':
        return { ...o, hp: o.hits, done: false, exploded: false };
      case 'wall': {
        const [x0, x1] = laneRange(o.side);
        return { ...o, x0, x1, hp: o.hits, done: false, broken: false };
      }
      case 'mines':
        return { ...o, hp: o.hits, done: false };
      case 'turret':
        return { ...o, hp: o.hits, done: false };
      case 'artillery':
        return { ...o, done: false };
    }
  });
  return {
    level,
    phase: 'run',
    time: 0,
    dist: 0,
    squad: { n: level.start, x: 0, weapon: { kind: 'rifle', tier: 0 } },
    objects,
    melee: null,
    boss: null,
    upgradesDone: 0,
    skill,
    nAtBoss: 0,
    random: rng(level.seed ^ 0x5bd1e995),
    events: [],
  };
}

// ---- The step ----

/** Advances the game by one tick; `steerX` is where the player wants the squad to be. */
export function step(g: GameState, steerX: number): void {
  if (g.phase === 'won' || g.phase === 'lost') return;
  const dt = B.TICK;
  g.time += dt;
  const s = g.squad;

  // Steering: towards the target at a capped speed, inside the lane.
  const half = B.LANE_HALF - footprint(s.n) / 2;
  const target = Math.max(-half, Math.min(half, steerX));
  const move = B.STEER_SPEED * dt;
  s.x += Math.max(-move, Math.min(move, target - s.x));
  s.x = Math.max(-half, Math.min(half, s.x));

  if (g.phase === 'run') runStep(g, dt);
  else bossStep(g, dt);

  if (s.n < 1 && (g.phase as Phase) !== 'won') {
    s.n = 0;
    g.phase = 'lost';
    g.events.push({ type: 'end', won: false });
  }
}

function lose(g: GameState, share: number, x0: number, x1: number, cause: string): void {
  const s = g.squad;
  const amount = Math.min(s.n * B.MAX_LOSS, s.n * share * coverage(s, x0, x1));
  if (amount <= 0) return;
  s.n = Math.max(0, s.n - amount);
  g.events.push({ type: 'loss', amount, x0, x1, cause });
}

function grantWeapon(g: GameState, kind: WeaponKind): void {
  g.squad.weapon = { kind, tier: g.squad.weapon.tier };
  g.events.push({ type: 'weapon', weapon: { ...g.squad.weapon }, source: 'wall' });
}

function grantReward(g: GameState, w: RWall): void {
  const s = g.squad;
  const r = w.reward;
  switch (r.kind) {
    case 'tier':
      s.weapon = { ...s.weapon, tier: s.weapon.tier + 1 };
      g.events.push({ type: 'weapon', weapon: { ...s.weapon }, source: 'wall' });
      break;
    case 'weapon':
      grantWeapon(g, r.weapon);
      break;
    case 'add':
    case 'mul': {
      const before = s.n;
      s.n = r.kind === 'add' ? s.n + r.value : s.n * r.value;
      g.events.push({ type: 'gate', side: w.side, text: rewardText(r), good: true, before, after: s.n });
      break;
    }
  }
}

/**
 * Stream enemies near the squad walk towards it; they queue up at its front during a fight, and
 * the ones it has passed walk on behind it.
 */
function walk(g: GameState, dt: number): void {
  for (const o of g.objects) {
    if (o.kind !== 'horde' || o.speed === 0 || o === g.melee) continue;
    if (o.d - g.dist > B.STREAM_WAKE) continue;
    o.d = o.done ? o.d - o.speed * dt : Math.max(g.dist, o.d - o.speed * dt);
  }
}

function runStep(g: GameState, dt: number): void {
  const s = g.squad;
  const level = g.level;

  if (!g.melee) g.dist += B.RUN_SPEED * dt;

  // Automatic weapon upgrades at set points of the level.
  while (g.upgradesDone < B.AUTO_UPGRADES.length && g.dist >= B.AUTO_UPGRADES[g.upgradesDone] * level.length) {
    g.upgradesDone++;
    s.weapon = { ...s.weapon, tier: s.weapon.tier + 1 };
    g.events.push({ type: 'weapon', weapon: { ...s.weapon }, source: 'upgrade' });
  }

  walk(g, dt);
  fireAtObjects(g, dt);

  // Turrets fire into the squad while it approaches them.
  for (const o of g.objects) {
    if (o.kind === 'turret' && !o.done && o.hp > 0 && g.dist >= o.d - B.TURRET_RANGE && g.dist < o.d) {
      s.n -= s.n * o.sharePerSecond * dt;
    }
  }

  // The fight with a horde the squad ran into.
  if (g.melee) {
    const h = g.melee;
    const k = Math.max(1, Math.min(h.count, s.n) * B.MELEE_RATE * dt);
    const n = Math.min(k, h.count, s.n);
    h.count -= n;
    s.n -= n;
    if (h.count < 1) {
      h.count = 0;
      h.done = true;
      g.melee = null;
      g.events.push({ type: 'melee', start: false });
    }
    return;
  }

  // What the squad's front reaches this tick.
  for (const o of g.objects) {
    if (o.done || g.dist < o.d) continue;
    reach_(g, o);
  }

  if (g.dist >= level.length && g.objects.every((o) => o.done)) startBoss(g);
}

/** The squad's front has reached object `o`. */
function reach_(g: GameState, o: RObject): void {
  const s = g.squad;
  switch (o.kind) {
    case 'gates': {
      const side = s.x < 0 ? -1 : 1;
      const p = side < 0 ? o.left : o.right;
      const before = s.n;
      s.n = applyPanel(s.n, p);
      g.events.push({ type: 'gate', side, text: panelText(p), good: panelGood(p), before, after: s.n });
      o.chosen = side;
      o.done = true;
      break;
    }
    case 'horde': {
      const cov = o.count >= 1 ? coverage(s, o.x0, o.x1) : 0;
      if (cov >= 0.999) {
        // Head on: the squad stops and fights it out.
        g.melee = o;
        g.events.push({ type: 'melee', start: true });
        break;
      }
      if (cov > 0) {
        // A glancing clash while changing lanes: only the soldiers on its band fight, and the
        // squad keeps running.
        const n = Math.min(o.count, s.n * cov);
        o.count -= n;
        s.n -= n;
        g.events.push({ type: 'loss', amount: n, x0: o.x0, x1: o.x1, cause: 'clash' });
      }
      o.done = true;
      break;
    }
    case 'barrel':
      if (!o.exploded && coverage(s, o.x - 1, o.x + 1) > 0) {
        explode(g, o);
        lose(g, B.BARREL_SQUAD_SHARE, o.x - 3, o.x + 3, 'barrel');
      }
      o.done = true;
      break;
    case 'wall':
      if (!o.broken) lose(g, B.WALL_CRASH_SHARE * (o.hp / o.hits), o.x0, o.x1, 'wall');
      o.done = true;
      break;
    case 'mines':
      if (o.hp > 0) lose(g, o.share * (o.hp / o.hits), o.x0, o.x1, 'mines');
      o.done = true;
      break;
    case 'turret':
      o.done = true;
      break;
    case 'artillery':
      lose(g, o.share, o.x0, o.x1, 'artillery');
      g.events.push({ type: 'strike', x0: o.x0, x1: o.x1, pattern: 'artillery' });
      o.done = true;
      break;
  }
}

function explode(g: GameState, b: RBarrel): void {
  b.exploded = true;
  b.hp = 0;
  g.events.push({ type: 'explode', d: b.d, x: b.x });
  for (const o of g.objects) {
    if (o.kind === 'horde' && !o.done && o.d >= b.d && o.d <= b.d + B.BARREL_REACH) {
      o.count *= 1 - B.BARREL_HORDE_SHARE;
    }
  }
}

/** The x-range a shootable object takes up, or null if it can't be shot (now). */
function targetRange(o: RObject, g: GameState): [number, number] | null {
  switch (o.kind) {
    case 'gates':
      return null; // handled per panel
    case 'horde':
      return o.count >= 1 ? [o.x0, o.x1] : null;
    case 'barrel':
      return o.exploded ? null : [o.x - 0.9, o.x + 0.9];
    case 'wall':
      return o.broken ? null : [o.x0, o.x1];
    case 'mines':
      return o.hp > 0 ? [o.x0, o.x1] : null;
    case 'turret':
      if (o.hp <= 0 || g.dist < o.d - B.TURRET_RANGE) return null;
      return o.side > 0 ? [B.TURRET_HIT_INNER, B.LANE_HALF + 1] : [-B.LANE_HALF - 1, -B.TURRET_HIT_INNER];
    case 'artillery':
      return null;
  }
}

/** What one fire column aims at: an object (or one of a gate pair's panels), or nothing. */
export interface ColumnTarget {
  object: RObject | null;
  panel: Panel | null;
  /** Distance ahead of the squad, or FIRE_RANGE when the column has nothing to hit. */
  ahead: number;
}

/** The squad's fire columns: where the leftmost starts and how wide each is, in world x. */
export function fireColumns(s: Squad): { left: number; width: number } {
  const w = footprint(s.n);
  const r = reach(s.weapon);
  return { left: s.x - w / 2 - r, width: (w + 2 * r) / B.FIRE_COLUMNS };
}

/**
 * Splits the squad's fire into columns; each column aims at the nearest thing in front of it.
 * The renderer draws the bolts from the same answer, so what you see is what gets hit.
 */
export function aimColumns(g: GameState): ColumnTarget[] {
  const { left, width } = fireColumns(g.squad);
  const out: ColumnTarget[] = [];
  for (let c = 0; c < B.FIRE_COLUMNS; c++) {
    const cx = left + (c + 0.5) * width;
    let best: RObject | null = null;
    let bestPanel: Panel | null = null;
    let bestD = Infinity;
    for (const o of g.objects) {
      if (o.done) continue;
      const ahead = o.d - g.dist;
      if (ahead < -0.5 || ahead > B.FIRE_RANGE || o.d >= bestD) continue;
      if (o.kind === 'gates') {
        const p = cx < 0 ? o.left : o.right;
        if (p.spec.op === '+' || p.spec.op === '-') {
          best = o;
          bestPanel = p;
          bestD = o.d;
        }
        continue;
      }
      const range = targetRange(o, g);
      if (range && cx >= range[0] && cx <= range[1]) {
        best = o;
        bestPanel = null;
        bestD = o.d;
      }
    }
    out.push({ object: best, panel: bestPanel, ahead: best ? Math.max(0, bestD - g.dist) : B.FIRE_RANGE });
  }
  return out;
}

function fireAtObjects(g: GameState, dt: number): void {
  const s = g.squad;
  const dps = (s.n * B.DAMAGE_PER_SOLDIER * damageMultiplier(s.weapon) * g.skill) / B.FIRE_COLUMNS;
  const hits = (hitRate(s.weapon) * g.skill * dt) / B.FIRE_COLUMNS;
  for (const t of aimColumns(g)) {
    if (t.panel) shootPanel(t.panel, hits);
    else if (t.object) hitObject(g, t.object, dps * dt, hits);
  }
}

function shootPanel(p: Panel, hits: number): void {
  const spec = p.spec;
  if (spec.op === '+') p.value += spec.step * hits;
  else if (spec.op === '-') p.value -= spec.step * hits;
}

function hitObject(g: GameState, o: RObject, damage: number, hits: number): void {
  switch (o.kind) {
    case 'horde': {
      const killed = Math.min(o.count, damage);
      o.count -= killed;
      g.squad.n += killed * o.recruit;
      if (o.count < 1 && g.melee !== o) o.done = true;
      break;
    }
    case 'barrel':
      o.hp -= hits;
      if (o.hp <= 0) explode(g, o);
      break;
    case 'wall':
      o.hp -= hits;
      if (o.hp <= 0) {
        o.hp = 0;
        o.broken = true;
        g.events.push({ type: 'opened', d: o.d, x: (o.x0 + o.x1) / 2, what: 'wall' });
        grantReward(g, o);
      }
      break;
    case 'mines':
      o.hp = Math.max(0, o.hp - hits);
      if (o.hp === 0) g.events.push({ type: 'opened', d: o.d, x: (o.x0 + o.x1) / 2, what: 'mines' });
      break;
    case 'turret':
      o.hp -= hits;
      if (o.hp <= 0) g.events.push({ type: 'opened', d: o.d, x: o.side * B.LANE_HALF, what: 'turret' });
      break;
    default:
      break;
  }
}

// ---- Bosses ----

function startBoss(g: GameState): void {
  const spec = g.level.boss;
  g.phase = 'boss';
  g.nAtBoss = g.squad.n;
  g.boss = {
    spec,
    hp: spec.hp,
    maxHp: spec.hp,
    parts: spec.parts.map((p) => {
      const hp = p.hpShare * spec.hp;
      return { spec: p, hp, maxHp: hp, alive: true, exposedUntil: -1 };
    }),
    phase: 0,
    transitionUntil: 0,
    t: 0,
    ahead: spec.kind === 'map' ? B.MAP_BOSS_DISTANCE + 20 : B.BOSS_SPAWN_AHEAD,
    cx: 0,
    nextAttack: spec.kind === 'map' ? 2.5 : 1.5,
    attacks: [],
    adds: [],
    charging: false,
    contact: false,
    dead: false,
    patternTurn: 0,
    disabled: new Set(),
    sideTurn: 0,
  };
  g.events.push({ type: 'boss', what: 'appear', detail: spec.name });
}

function bossStep(g: GameState, dt: number): void {
  const b = g.boss!;
  const s = g.squad;
  const spec = b.spec;
  b.t += dt;
  if (!b.contact) g.dist += B.RUN_SPEED * dt;

  // Position: regular bosses drive in; map bosses keep pace, then charge after F_max.
  if (spec.kind === 'regular') {
    b.ahead -= B.BOSS_APPROACH_SPEED * dt + B.RUN_SPEED * dt;
  } else if (!b.charging) {
    b.ahead += (B.MAP_BOSS_DISTANCE - b.ahead) * Math.min(1, dt * 1.5);
    if (b.t >= spec.parTime * B.F_MAX_FACTOR) {
      b.charging = true;
      b.attacks = [];
      g.events.push({ type: 'boss', what: 'charge' });
    }
  } else {
    b.ahead -= (B.MAP_BOSS_DISTANCE / B.CHARGE_TIME) * dt;
  }
  b.cx = spec.weave ? spec.weave.amplitude * Math.sin((2 * Math.PI * b.t) / spec.weave.period) : 0;

  if (!b.contact && b.ahead <= 1) {
    b.contact = true;
    b.ahead = 1;
    b.attacks = [];
    g.events.push({ type: 'boss', what: 'contact' });
  }

  if (b.contact) {
    // Remaining HP cancels against the squad one for one, like a horde.
    const k = Math.max(1, Math.min(b.hp, s.n) * B.MELEE_RATE * dt);
    const n = Math.min(k, b.hp, s.n);
    b.hp -= n;
    s.n -= n;
    if (b.hp < 1) bossDown(g, false);
    return;
  }

  fireAtBoss(g, dt);
  if (b.dead) return;
  updatePhase(g);
  updateAdds(g, dt);
  if (!b.charging) schedule(g);
  resolveAttacks(g, dt);
}

function bossDown(g: GameState, clean: boolean): void {
  const b = g.boss!;
  b.hp = 0;
  b.dead = true;
  if (clean && b.spec.kind === 'regular') g.squad.n += g.squad.n * B.CLEAN_KILL_BONUS;
  g.events.push({ type: 'boss', what: 'down' });
  g.phase = 'won';
  g.events.push({ type: 'end', won: true });
}

/** How far each fire column's bolts fly during a boss fight: to an add, to the boss, or out. */
export function bossColumnReach(g: GameState): number[] {
  const b = g.boss!;
  const { left, width } = fireColumns(g.squad);
  const out: number[] = [];
  for (let c = 0; c < B.FIRE_COLUMNS; c++) {
    const cx = left + (c + 0.5) * width;
    const add = b.adds.find((a) => a.count > 0 && cx >= a.x0 && cx <= a.x1 && a.ahead <= B.FIRE_RANGE);
    if (add) out.push(add.ahead);
    else if (!b.dead && Math.abs(cx - b.cx) <= b.spec.halfWidth) out.push(Math.min(B.FIRE_RANGE, b.ahead));
    else out.push(B.FIRE_RANGE);
  }
  return out;
}

function fireAtBoss(g: GameState, dt: number): void {
  const b = g.boss!;
  const s = g.squad;

  // Adds are in front of the boss: they take the fire in their band first.
  const w = footprint(s.n);
  const r = reach(s.weapon);
  const left = s.x - w / 2 - r;
  const colW = (w + 2 * r) / B.FIRE_COLUMNS;
  const dmg = (s.n * B.DAMAGE_PER_SOLDIER * damageMultiplier(s.weapon) * g.skill * dt) / B.FIRE_COLUMNS;
  const invulnerable = b.t < b.transitionUntil;

  for (let c = 0; c < B.FIRE_COLUMNS; c++) {
    const cx = left + (c + 0.5) * colW;
    const add = b.adds.find((a) => a.count > 0 && cx >= a.x0 && cx <= a.x1 && a.ahead <= B.FIRE_RANGE);
    if (add) {
      add.count = Math.max(0, add.count - dmg);
      continue;
    }
    if (b.ahead > B.FIRE_RANGE || invulnerable) continue;
    const rel = cx - b.cx;
    const shield = b.parts.find((p) => p.alive && p.spec.shield && rel >= p.spec.x0 && rel <= p.spec.x1);
    if (shield) {
      shield.hp -= dmg * shield.spec.mult;
      if (shield.hp <= 0) {
        shield.alive = false;
        if (shield.spec.disables) b.disabled.add(shield.spec.disables);
        g.events.push({ type: 'boss', what: 'part', detail: shield.spec.id });
      }
      continue;
    }
    const weak = b.parts.find(
      (p) =>
        p.alive &&
        !p.spec.shield &&
        p.spec.exposedBy &&
        p.exposedUntil > b.t &&
        rel >= p.spec.x0 &&
        rel <= p.spec.x1,
    );
    if (weak) {
      b.hp -= dmg * weak.spec.mult;
      continue;
    }
    if (rel >= -b.spec.halfWidth && rel <= b.spec.halfWidth) b.hp -= dmg;
  }
  if (b.hp < 1) bossDown(g, true);
}

function updatePhase(g: GameState): void {
  const b = g.boss!;
  const share = b.hp / b.maxHp;
  let phase = 0;
  b.spec.phases.forEach((p, i) => {
    if (share < p.below) phase = i;
  });
  if (phase > b.phase) {
    b.phase = phase;
    b.transitionUntil = b.t + B.PHASE_TRANSITION;
    b.attacks = [];
    b.nextAttack = b.transitionUntil + 0.5;
    g.events.push({ type: 'boss', what: 'phase', detail: String(phase) });
  }
}

function updateAdds(g: GameState, dt: number): void {
  const b = g.boss!;
  const s = g.squad;
  for (const a of b.adds) {
    if (a.count <= 0) continue;
    a.ahead -= 14 * dt;
    if (a.ahead <= 0) {
      // They cancel one for one with the soldiers in their band, then they're gone.
      const met = s.n * coverage(s, a.x0, a.x1);
      const n = Math.min(a.count, met);
      s.n -= n;
      if (n > 0) g.events.push({ type: 'loss', amount: n, x0: a.x0, x1: a.x1, cause: 'adds' });
      a.count = 0;
    }
  }
  b.adds = b.adds.filter((a) => a.count > 0);
}

function schedule(g: GameState): void {
  const b = g.boss!;
  if (b.t < b.nextAttack || b.t < b.transitionUntil || b.attacks.length > 0) return;
  const phase = b.spec.phases[b.phase];
  const options = phase.patterns.filter((id) => !b.disabled.has(id));
  if (options.length === 0) {
    b.nextAttack = b.t + phase.cadence;
    return;
  }
  const id = options[b.patternTurn++ % options.length];
  const pattern = b.spec.patterns.find((p) => p.id === id)!;
  const end = launch(g, pattern);
  b.nextAttack = end + phase.cadence;
}

const SAFE = B.SQUAD_MAX_WIDTH + 0.5;

/** Starts an attack; returns the fight time when it's over. */
function launch(g: GameState, p: PatternSpec): number {
  const b = g.boss!;
  const t = b.t;
  const rand = g.random;
  const L = B.LANE_HALF;
  const add = (x0: number, x1: number, landsAt: number, share: number, extra: Partial<Attack> = {}) =>
    b.attacks.push({
      pattern: p.id,
      x0,
      x1,
      warnAt: t,
      landsAt,
      share,
      perSecond: false,
      endsAt: landsAt,
      landed: false,
      ...extra,
    });

  switch (p.type) {
    case 'bands': {
      // Keep one safe stretch wider than any squad, then put the bands outside it.
      const safeC = -L + SAFE / 2 + rand() * (2 * L - SAFE);
      const safe0 = safeC - SAFE / 2;
      const safe1 = safeC + SAFE / 2;
      const spans: [number, number][] = [
        [-L, safe0],
        [safe1, L],
      ].filter(([a, c]) => c - a >= p.width) as [number, number][];
      for (let i = 0; i < p.count && spans.length > 0; i++) {
        const [a, c] = spans[Math.floor(rand() * spans.length)];
        const x0 = a + rand() * (c - a - p.width);
        add(x0, x0 + p.width, t + p.telegraph, p.share);
      }
      return t + p.telegraph;
    }
    case 'lock': {
      const x = g.squad.x;
      add(x - p.width / 2, x + p.width / 2, t + p.telegraph, p.share);
      return t + p.telegraph;
    }
    case 'sweep': {
      const from = p.from === 'alternate' ? (b.sideTurn++ % 2 === 0 ? -1 : 1) : p.from === 'left' ? -1 : 1;
      const stop = from * p.stopAt; // the edge stops at this x, mirrored for the right side
      const start = from * L;
      add(Math.min(start, start), Math.max(start, start), t + p.telegraph, p.sharePerSecond, {
        perSecond: true,
        endsAt: t + p.telegraph + p.duration,
        move: (now, a) => {
          const k = Math.max(0, Math.min(1, (now - a.landsAt) / p.duration));
          const edge = start + (stop - start) * k;
          a.x0 = Math.min(start, edge);
          a.x1 = Math.max(start, edge);
        },
      });
      // During the warning the whole path is marked.
      const last = b.attacks[b.attacks.length - 1];
      last.x0 = Math.min(start, stop);
      last.x1 = Math.max(start, stop);
      return t + p.telegraph + p.duration;
    }
    case 'stomps': {
      const dir = rand() < 0.5 ? -1 : 1;
      for (let i = 0; i < p.count; i++) {
        const k = p.count === 1 ? 0.5 : i / (p.count - 1);
        const c = dir * (-L + p.width / 2 + k * (2 * L - p.width));
        add(c - p.width / 2, c + p.width / 2, t + p.telegraph + i * p.interval, p.share, {
          warnAt: t + i * p.interval,
        });
      }
      return t + p.telegraph + (p.count - 1) * p.interval;
    }
    case 'adds': {
      const side = b.sideTurn++ % 2 === 0 ? -1 : 1;
      const [x0, x1] = p.where === 'centre' ? [-p.width / 2, p.width / 2] : side < 0 ? [-L, -L + p.width] : [L - p.width, L];
      b.adds.push({ count: b.maxHp * p.hpShare, x0, x1, ahead: b.ahead });
      // The warning is a marker on the lane; the adds themselves are the attack.
      add(x0, x1, t + p.telegraph, 0);
      return t + p.telegraph;
    }
    case 'gap': {
      const c0 = g.squad.x;
      add(c0 - p.gap / 2, c0 + p.gap / 2, t + p.telegraph, p.sharePerSecond, {
        perSecond: true,
        inverted: true,
        endsAt: t + p.telegraph + p.duration,
        move: (now, a) => {
          // Holds still for a second, then drifts to the far side and back.
          const run = Math.max(0, now - a.landsAt - 1);
          const far = c0 <= 0 ? L - p.gap / 2 : -L + p.gap / 2;
          const span = Math.abs(far - c0);
          const travel = (run * p.drift) % (2 * Math.max(span, 0.01));
          const pos = travel <= span ? travel : 2 * span - travel;
          const c = c0 + Math.sign(far - c0) * pos;
          a.x0 = c - p.gap / 2;
          a.x1 = c + p.gap / 2;
        },
      });
      return t + p.telegraph + p.duration;
    }
    case 'barrage': {
      const w = (2 * L) / p.bands;
      let when = t;
      for (let r = 0; r < p.repeats; r++) {
        const order = Array.from({ length: p.bands }, (_, i) => i).sort(() => rand() - 0.5);
        for (const i of order.slice(0, p.red)) {
          add(-L + i * w, -L + (i + 1) * w, when + p.telegraph, p.share, { warnAt: when });
        }
        when += p.telegraph + 0.3;
      }
      return when;
    }
  }
}

function resolveAttacks(g: GameState, dt: number): void {
  const b = g.boss!;
  const s = g.squad;
  for (const a of b.attacks) {
    if (b.t < a.landsAt) continue;
    if (a.move) a.move(b.t, a);
    if (!a.landed) {
      a.landed = true;
      g.events.push({ type: 'strike', x0: a.x0, x1: a.x1, pattern: a.pattern });
      const p = b.spec.patterns.find((q) => q.id === a.pattern);
      if (p?.exposes) {
        const part = b.parts.find((q) => q.spec.id === p.exposes!.part);
        if (part) part.exposedUntil = b.t + p.exposes.duration;
      }
      if (!a.perSecond && a.share > 0) lose(g, a.share, a.x0, a.x1, a.pattern);
    }
    if (a.perSecond) {
      const cov = a.inverted ? 1 - coverage(s, a.x0, a.x1) : coverage(s, a.x0, a.x1);
      s.n -= s.n * a.share * cov * dt;
    }
  }
  b.attacks = b.attacks.filter((a) => b.t < a.endsAt || b.t < a.landsAt);
}
