import { BASE_HIT_RATE, TIER_DAMAGE, TIER_RATE } from './balance';

/*
 * Weapons last only for the level they're found in (D-14). The squad starts every level with the
 * rifle at tier 0; the rifle upgrades itself at set points of the level, and pickups (weapon
 * crates, commitment locks, weapon gates) swap the weapon kind.
 */

export type WeaponKind = 'rifle' | 'rapid' | 'spread' | 'rockets';

export interface Weapon {
  kind: WeaponKind;
  tier: number;
}

interface KindStats {
  /** Damage multiplier against hordes and bosses. */
  damage: number;
  /** Volley multiplier against gates and objects. */
  rate: number;
  /** Extra reach on each side of the footprint. */
  reach: number;
  name: string;
}

export const WEAPON_KINDS: Record<WeaponKind, KindStats> = {
  rifle: { damage: 1, rate: 1, reach: 0, name: 'Rifles' },
  rapid: { damage: 1.4, rate: 1.6, reach: 0, name: 'Rapid fire' },
  spread: { damage: 1.2, rate: 1.2, reach: 1.6, name: 'Spread shot' },
  rockets: { damage: 2, rate: 0.8, reach: 0.6, name: 'Rockets' },
};

export function damageMultiplier(w: Weapon): number {
  return WEAPON_KINDS[w.kind].damage * TIER_DAMAGE ** w.tier;
}

export function hitRate(w: Weapon): number {
  return (BASE_HIT_RATE + TIER_RATE * w.tier) * WEAPON_KINDS[w.kind].rate;
}

export function reach(w: Weapon): number {
  return WEAPON_KINDS[w.kind].reach;
}

export function weaponName(w: Weapon): string {
  return WEAPON_KINDS[w.kind].name + (w.tier > 0 ? ' ' + 'I'.repeat(w.tier + 1) : '');
}
