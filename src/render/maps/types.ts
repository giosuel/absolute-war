import type * as THREE from 'three';

/*
 * A map's scenery: the road, the land on both sides, props, sky, fog and light. The squad stays at
 * z = 0 facing -z; the road runs from about z = +30 (behind the camera) to z = -300 (into the
 * fog). The road is 18 wide (x = -9 … +9, three lanes of 6) and its surface is at y = 0. Everything outside the
 * lane is free for scenery, but nothing may stand on the lane itself.
 */
export interface MapScene {
  /** Everything the map draws; the stage adds it to the scene. */
  group: THREE.Group;
  /** Background and fog colour, and the fog's start and end distance. */
  sky: THREE.ColorRepresentation;
  fogNear: number;
  fogFar: number;
  /** Hemisphere light (sky colour, ground colour, intensity) and the sun. */
  hemi: [THREE.ColorRepresentation, THREE.ColorRepresentation, number];
  sun: { color: THREE.ColorRepresentation; intensity: number; position: [number, number, number] };
  /** Bloom strength for this map (night maps glow more). */
  bloom: number;
  /** Tone mapping exposure. */
  exposure: number;
  /** Enemy colours on this map: armour and the glow of visors and weapons. */
  enemy: { armour: THREE.ColorRepresentation; glow: THREE.ColorRepresentation; cloth?: THREE.ColorRepresentation };
  /** Scrolls the scenery: `distance` is how far the squad has run. Must not pop when wrapping. */
  scroll(distance: number): void;
  /** Optional animation (water, fires, lights), with the time in seconds. */
  update?(time: number): void;
  dispose(): void;
}

export type MapBuilder = () => MapScene;
