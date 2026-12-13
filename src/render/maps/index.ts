import { buildDesert } from './desert';
import { buildBridge } from './bridge';
import { buildMountain } from './mountain';
import { buildJungle } from './jungle';
import { buildCity } from './city';
import { buildFortress } from './fortress';
import type { MapBuilder } from './types';

export const MAP_NAMES = ['Desert Highway', 'Coastal Bridge', 'Mountain Pass', 'Jungle River', 'Ruined City', 'Enemy Fortress'];

/** One scenery builder per map, in campaign order. */
export const MAP_BUILDERS: MapBuilder[] = [buildDesert, buildBridge, buildMountain, buildJungle, buildCity, buildFortress];
