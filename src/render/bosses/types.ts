import type * as THREE from 'three';
import type { BossSpec } from '../../game/level';

/*
 * A boss model, built in code from primitives like the troopers (see ../soldiers.ts). The stage
 * places `group` at the boss's position: origin on the ground at the boss's centre, facing +z
 * (towards the squad). One unit is about 1/1.8 of a soldier's height.
 */
export interface BossView {
  /** Remaining HP as a share of max HP (0 … 1). */
  hp: number;
  phase: number;
  /** Ids of parts whose weak point is exposed right now (BossSpec.parts[].exposedBy). */
  exposed: ReadonlySet<string>;
  /** The pattern id being telegraphed or fired right now, if any (BossSpec.patterns[].id). */
  attacking: string | null;
  /** Which side of the boss that attack lands on (-1 left, 1 right, 0 centre or none). */
  side: -1 | 0 | 1;
  /** Map bosses charge the squad at the end; contact is the final melee. */
  charging: boolean;
  contact: boolean;
  dead: boolean;
  /** Seconds since the last time the boss took damage (for a hit flash). */
  sinceHit: number;
}

export interface BossModel {
  group: THREE.Group;
  /** Called every frame with the fight time in seconds. */
  update(time: number, view: BossView): void;
  /** A shield part was destroyed: break it off or hide it. */
  partDestroyed(id: string): void;
  dispose(): void;
}

export type BossBuilder = (spec: BossSpec) => BossModel;
