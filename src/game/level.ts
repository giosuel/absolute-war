import type { Op } from './ops';
import type { WeaponKind } from './weapons';

/*
 * A level is plain data: where every obstacle stands along the road and what it does. The
 * generator writes it from a seed, the simulation plays it, and the renderer draws it. Distances
 * (`d`) are measured along the road from the start; x runs across the road (-9 … +9), which is
 * split into three lanes: the middle one (|x| < 3), where the enemy stream walks, and two side
 * lanes, where the upgrade walls stand.
 */

export type Mode = 'campaign' | 'endless';

export interface GateSpec {
  op: Op;
  value: number;
  /** How much one volley changes the value (shooting raises it). */
  step: number;
}

export type PanelSpec = GateSpec;

/** What breaking an upgrade wall gives. */
export type Reward =
  | { kind: 'tier' }
  | { kind: 'weapon'; weapon: WeaponKind }
  | { kind: 'add'; value: number }
  | { kind: 'mul'; value: number };

export type LevelObject =
  /** Two gates side by side, left over x < 0 and right over x > 0. */
  | { kind: 'gates'; d: number; left: PanelSpec; right: PanelSpec }
  /**
   * Enemy soldiers over [x0, x1]. They cancel out against the squad if it runs into them. Stream
   * groups walk towards the squad at `speed` once it comes near, and each one the squad shoots
   * adds `recruit` soldiers to it.
   */
  | { kind: 'horde'; d: number; count: number; x0: number; x1: number; speed?: number; recruit?: number }
  /** Shoot it to blow up the hordes behind it; running into it costs soldiers. */
  | { kind: 'barrel'; d: number; x: number; hits: number }
  /**
   * An upgrade wall across one side lane: `hits` volleys break it and give the reward. Running
   * into it while it still stands costs soldiers.
   */
  | { kind: 'wall'; d: number; side: -1 | 1; hits: number; reward: Reward }
  /** A minefield from d to d + length over [x0, x1]; shooting clears it. */
  | { kind: 'mines'; d: number; length: number; x0: number; x1: number; hits: number; share: number }
  /** A turret beside the lane that fires into the squad until it is shot down. */
  | { kind: 'turret'; d: number; side: -1 | 1; hits: number; sharePerSecond: number }
  /** An artillery strike on [x0, x1], marked on the road, landing as the squad reaches d. */
  | { kind: 'artillery'; d: number; x0: number; x1: number; share: number };

export type ObjectKind = LevelObject['kind'];

// ---- Bosses ----

export interface PartSpec {
  id: string;
  /** Extent across the lane, relative to the boss's centre. */
  x0: number;
  x1: number;
  /** Own HP as a share of the boss's max HP; 0 means it is the body and shares the main HP. */
  hpShare: number;
  /** A shield takes the fire in its x-range until it is destroyed. */
  shield: boolean;
  /** Damage multiplier while it can be hit (weak points are above 1). */
  mult: number;
  /** A weak point only takes damage while this pattern has exposed it. */
  exposedBy?: string;
  /** Destroying this part stops this pattern. */
  disables?: string;
}

interface PatternBase {
  id: string;
  /** Seconds of warning before it lands. */
  telegraph: number;
  /** After the attack, expose a part for this many seconds. */
  exposes?: { part: string; duration: number };
}

export type PatternSpec = PatternBase &
  (
    | { type: 'bands'; count: number; width: number; share: number }
    | { type: 'lock'; width: number; share: number }
    | { type: 'sweep'; from: 'left' | 'right' | 'alternate'; stopAt: number; duration: number; sharePerSecond: number }
    | { type: 'stomps'; count: number; width: number; interval: number; share: number }
    | { type: 'adds'; width: number; hpShare: number; where: 'edge' | 'centre' }
    | { type: 'gap'; gap: number; duration: number; drift: number; sharePerSecond: number }
    | { type: 'barrage'; bands: number; red: number; repeats: number; share: number }
  );

export interface PhaseSpec {
  /** The phase starts once HP falls below this share of max HP. */
  below: number;
  patterns: string[];
  /** Seconds between attacks. */
  cadence: number;
}

export interface BossSpec {
  id: string;
  name: string;
  kind: 'regular' | 'map';
  map: number;
  hp: number;
  /** The body's extent across the lane, relative to its centre. */
  halfWidth: number;
  parts: PartSpec[];
  patterns: PatternSpec[];
  phases: PhaseSpec[];
  /** Sideways weaving of the boss's centre. */
  weave?: { amplitude: number; period: number };
  /** Map bosses: the expected fight length in seconds; they charge after F_MAX_FACTOR times it. */
  parTime: number;
  /** Visual size factor. */
  scale: number;
}

export interface Level {
  number: number;
  mode: Mode;
  seed: number;
  map: number;
  /** 0 … 9 within the map. */
  mapLevel: number;
  start: number;
  /** Where the boss fight begins. */
  length: number;
  objects: LevelObject[];
  boss: BossSpec;
}
