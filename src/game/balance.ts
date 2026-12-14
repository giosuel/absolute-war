/*
 * Every tuning constant of the game lives here. The level generator, the simulation and the
 * balance tests all read from this file, so changing a number here changes the game everywhere.
 */

/** Road width in world units; x runs from -LANE_HALF to +LANE_HALF. */
export const LANE_WIDTH = 18;
export const LANE_HALF = LANE_WIDTH / 2;
/** The road has three lanes of equal width: the middle one is |x| < LANE_SPLIT. */
export const LANE_SPLIT = LANE_WIDTH / 6;

/** The squad's widest footprint: narrower than one lane, so any squad fits into a side lane. */
export const SQUAD_MAX_WIDTH = 5.5;
/** Footprint width per √soldier while the squad is small. */
export const SQUAD_WIDTH_PER_ROOT = 0.8;

/** Forward speed of the squad, units per second. */
export const RUN_SPEED = 9;
/** How fast the squad moves sideways towards where the player steers, units per second. */
export const STEER_SPEED = 14;

/** Fixed logic step. */
export const TICK = 1 / 60;

/** How far ahead the squad's fire reaches. */
export const FIRE_RANGE = 42;
/** Damage per soldier per second against hordes and bosses (counted in soldiers). */
export const DAMAGE_PER_SOLDIER = 0.1;
/** Volleys per second against gates, barrels, locks, crates, mines and turrets at weapon tier 0. */
export const BASE_HIT_RATE = 5;
/** The footprint is split into this many columns; each column fires at what is in front of it. */
export const FIRE_COLUMNS = 8;

/** Units cancel out one for one at this share of the smaller side per second (at least 1). */
export const MELEE_RATE = 2.5;

/** No single hazard hit may take more than this share of the squad. */
export const MAX_LOSS = 0.35;

/** A barrel blows up hordes within this distance behind it, taking this share of each. */
export const BARREL_REACH = 12;
export const BARREL_HORDE_SHARE = 0.45;
/** Running into a barrel that is still intact costs this share of the overlapping soldiers. */
export const BARREL_SQUAD_SHARE = 0.2;

/** Turrets fire while the squad is within this distance in front of them. */
export const TURRET_RANGE = 45;
/** Where a turret can be hit: the side lane on its side. */
export const TURRET_HIT_INNER = LANE_SPLIT;

/** Stream enemies start walking towards the squad when it is this close, at this speed. */
export const STREAM_WAKE = 70;
export const STREAM_SPEED = 4;
/** Soldiers that join the squad for each stream enemy it shoots. */
export const RECRUIT_SHARE = 0.5;

/** Running into an upgrade wall that still stands costs this share of the overlapping soldiers. */
export const WALL_CRASH_SHARE = 0.3;
/** Soldiers (as a share of the squad) a weapon change or tier is worth to the bot. */
export const TIER_VALUE = 1.25;
export const WEAPON_VALUE = 1.3;

/** Artillery marks are visible this far ahead of the squad before they land. */
export const ARTILLERY_WARNING = 22;

/** Automatic weapon upgrades happen at these shares of the level's length; walls give the rest. */
export const AUTO_UPGRADES = [0.5];
/** Each weapon tier multiplies damage by this and adds this many volleys per second. */
export const TIER_DAMAGE = 1.25;
export const TIER_RATE = 1;

/** Squad at the start of campaign level L (1-based): START_SQUAD · LEVEL_GROWTH^(L-1). */
export const START_SQUAD = 10;
export const LEVEL_GROWTH = 1.25;

/** Level length grows with the level number, up to a cap. */
export const LENGTH_BASE = 300;
export const LENGTH_PER_LEVEL = 4;
export const LENGTH_MAX = 520;
/** Distance between consecutive obstacles. */
export const SPACING_MIN = 24;
export const SPACING_MAX = 32;

/** Regular boss: appears this far ahead and drives towards the squad at this speed. */
export const BOSS_SPAWN_AHEAD = 60;
export const BOSS_APPROACH_SPEED = 3;
/** Clean kill bonus: share of the squad added when a regular boss dies before contact. */
export const CLEAN_KILL_BONUS = 0.1;
/** Map bosses keep this distance ahead of the squad. */
export const MAP_BOSS_DISTANCE = 28;
/** Map boss fights last about F_par seconds; after F_max = F_MAX_FACTOR · F_par the boss charges. */
export const F_MAX_FACTOR = 1.6;
export const CHARGE_TIME = 3;
/** Phase transitions: the boss can't be hurt for this long and pending attacks are cancelled. */
export const PHASE_TRANSITION = 1.5;

/**
 * The player the levels are tuned for, played by the bot: the share of the ideal fire that lands,
 * and how often it changes its mind (a person reacts in about half a second, not every tick).
 */
export const TYPICAL_SKILL = 0.7;
export const TYPICAL_REACTION = 0.5;
/**
 * The typical bot must finish with at least MIN_SURVIVAL of the squad it brought to the boss, and
 * the boss must cost it more than 1 - MAX_SURVIVAL: a boss that takes nothing is no fight.
 */
export const MIN_SURVIVAL = 0.2;
export const MAX_SURVIVAL = 0.55;

/** How many levels the campaign has, and how many maps (10 levels each). */
export const CAMPAIGN_LEVELS = 60;
export const MAPS = 6;
export const LEVELS_PER_MAP = 10;
/** Endless mode unlocks after this campaign level is cleared. */
export const ENDLESS_UNLOCK = 10;
