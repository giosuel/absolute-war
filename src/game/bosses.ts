import type { BossSpec, PartSpec, PatternSpec, PhaseSpec } from './level';

/*
 * The boss catalogue, after the design draft (AgentFlow note N-2), built from the shared
 * lane-band patterns in sim.ts. Every map has a regular boss (levels 1–9 of the map) and a map
 * boss (level 10). HP comes from the level generator, which tunes it with the balance bot.
 */

type Draft = Omit<BossSpec, 'hp' | 'map' | 'kind' | 'scale'>;

const part = (
  id: string,
  x0: number,
  x1: number,
  hpShare: number,
  opts: Partial<PartSpec> = {},
): PartSpec => ({ id, x0, x1, hpShare, shield: hpShare > 0, mult: 1, ...opts });

const phase = (below: number, patterns: string[], cadence: number): PhaseSpec => ({ below, patterns, cadence });

// ---- Regular bosses: no attack in levels 1–3 of a map, one attack in 4–6, stronger in 7–9 ----

function regular(map: number, mapLevel: number): Draft {
  const armed = mapLevel >= 3;
  const strong = mapLevel >= 6;
  const cadence = strong ? 1.6 : 2.4;
  const one = (patterns: PatternSpec[], ids: string[]): Pick<Draft, 'patterns' | 'phases'> => ({
    patterns,
    phases: [phase(1.01, armed ? ids : [], cadence)],
  });
  switch (map) {
    case 0:
      return {
        id: 'plough-truck',
        name: 'Plough Truck',
        halfWidth: 4.5,
        parts: [part('plate-l', -4.5, -1.5, 0.06), part('plate-m', -1.5, 1.5, 0.06), part('plate-r', 1.5, 4.5, 0.06)],
        parTime: 0,
        ...one([{ id: 'drum', type: 'bands', count: strong ? 2 : 1, width: 3, telegraph: 1.2, share: 0.15 }], ['drum']),
      };
    case 1:
      return {
        id: 'breacher-apc',
        name: 'Breacher APC',
        halfWidth: 4,
        parts: [part('side-shield', -4, 0, 0.12)],
        parTime: 0,
        ...one([{ id: 'grapnel', type: 'bands', count: strong ? 2 : 1, width: 2.5, telegraph: 1.0, share: 0.12 }], ['grapnel']),
      };
    case 2:
      return {
        id: 'rock-crawler',
        name: 'Rock Crawler',
        halfWidth: 4.5,
        parts: [part('boulder', -2, 2, 0.12)],
        parTime: 0,
        ...one([{ id: 'rubble', type: 'bands', count: 1, width: strong ? 6 : 5, telegraph: 1.3, share: 0.15 }], ['rubble']),
      };
    case 3:
      return {
        id: 'swamp-skimmer',
        name: 'Swamp Skimmer',
        halfWidth: 3.5,
        parts: [],
        weave: { amplitude: 3.5, period: strong ? 3 : 4 },
        parTime: 0,
        ...one(
          [{ id: 'spray', type: 'sweep', from: strong ? 'alternate' : 'left', stopAt: 0, duration: 1.2, telegraph: 1.2, sharePerSecond: 0.2 }],
          ['spray'],
        ),
      };
    case 4:
      return {
        id: 'searchlight-car',
        name: 'Searchlight Car',
        halfWidth: 4,
        parts: [],
        parTime: 0,
        ...one([{ id: 'burst', type: 'lock', width: 3, telegraph: strong ? 1.2 : 1.4, share: 0.2 }], ['burst']),
      };
    default:
      return {
        id: 'gate-sled',
        name: 'Gate Sled',
        halfWidth: 5.5,
        parts: [
          part('turret-l', -5.5, -3.5, 0.08, { disables: 'crossfire' }),
          part('turret-r', 3.5, 5.5, 0.08),
        ],
        parTime: 0,
        patterns: [
          { id: 'crossfire', type: 'bands', count: 1, width: 3, telegraph: 1.0, share: 0.15 },
          { id: 'sally', type: 'adds', width: 3, hpShare: 0.05, where: 'edge', telegraph: 1.2 },
        ],
        phases: [phase(1.01, armed ? (strong ? ['crossfire', 'sally'] : ['crossfire']) : [], cadence)],
      };
  }
}

// ---- Map bosses: levels 10, 20, … 60 ----

function mapBoss(map: number): Draft {
  switch (map) {
    case 0:
      return {
        id: 'dust-marshal',
        name: 'Dust Marshal',
        halfWidth: 5,
        parts: [
          part('sponson-l', -6.2, -4.6, 0.12, { disables: 'stream-l' }),
          part('sponson-r', 4.6, 6.2, 0.12, { disables: 'stream-r' }),
          part('turret-ring', -2, 2, 0, { shield: false, mult: 2, exposedBy: 'wreck-push' }),
        ],
        parTime: 30,
        patterns: [
          { id: 'twin-shells', type: 'bands', count: 2, width: 3.5, telegraph: 1.2, share: 0.2 },
          { id: 'stream-l', type: 'sweep', from: 'left', stopAt: 1, duration: 1.5, telegraph: 0.8, sharePerSecond: 0.25 },
          { id: 'stream-r', type: 'sweep', from: 'right', stopAt: 1, duration: 1.5, telegraph: 0.8, sharePerSecond: 0.25 },
          { id: 'wreck-push', type: 'bands', count: 1, width: 4.6, telegraph: 2.0, share: 0.3, exposes: { part: 'turret-ring', duration: 2 } },
        ],
        phases: [phase(1.01, ['twin-shells', 'stream-l', 'twin-shells', 'stream-r'], 1.3), phase(0.5, ['wreck-push', 'twin-shells'], 1.1)],
      };
    case 1:
      return {
        id: 'span-breaker',
        name: 'Span Breaker',
        halfWidth: 4.5,
        parts: [part('davit-l', -6.5, -4.5, 0.1, { disables: 'boarding' }), part('davit-r', 4.5, 6.5, 0.1)],
        parTime: 32,
        patterns: [
          { id: 'deck-charges', type: 'bands', count: 2, width: 4, telegraph: 2.2, share: 0.3 },
          { id: 'crane-swing', type: 'sweep', from: 'alternate', stopAt: -2.3, duration: 0.5, telegraph: 1.0, sharePerSecond: 0.6 },
          { id: 'boarding', type: 'adds', width: 3, hpShare: 0.06, where: 'edge', telegraph: 1.5 },
        ],
        phases: [
          phase(1.01, ['deck-charges', 'crane-swing'], 1.4),
          phase(0.6, ['deck-charges', 'boarding', 'crane-swing'], 1.2),
          phase(0.25, ['deck-charges', 'boarding'], 1.0),
        ],
      };
    case 2:
      return {
        id: 'quarrymaster',
        name: 'Quarrymaster',
        halfWidth: 5,
        parts: [part('joint', -2.5, 2.5, 0, { shield: false, mult: 2.5, exposedBy: 'bucket-slam' })],
        parTime: 34,
        patterns: [
          { id: 'bucket-slam', type: 'bands', count: 1, width: 5, telegraph: 1.3, share: 0.3, exposes: { part: 'joint', duration: 1.8 } },
          { id: 'landslide', type: 'sweep', from: 'left', stopAt: 1, duration: 0.4, telegraph: 1.6, sharePerSecond: 0.7 },
          { id: 'double-slam', type: 'stomps', count: 2, width: 5, interval: 0.8, telegraph: 1.3, share: 0.3, exposes: { part: 'joint', duration: 2.5 } },
        ],
        phases: [
          phase(1.01, ['bucket-slam', 'landslide'], 1.4),
          phase(0.5, ['bucket-slam', 'landslide', 'double-slam'], 1.2),
          phase(0.2, ['double-slam', 'landslide'], 1.0),
        ],
      };
    case 3:
      return {
        id: 'wading-strider',
        name: 'Wading Strider',
        halfWidth: 3,
        weave: { amplitude: 2.5, period: 5 },
        parts: [
          part('pod-l', -3.9, -2.5, 0.08, { disables: 'flares' }),
          part('pod-r', 2.5, 3.9, 0.08),
          part('belly', -1.5, 1.5, 0, { shield: false, mult: 2, exposedBy: 'stilt-stomp' }),
        ],
        parTime: 36,
        patterns: [
          { id: 'stilt-stomp', type: 'stomps', count: 3, width: 2.5, interval: 0.7, telegraph: 1.0, share: 0.25, exposes: { part: 'belly', duration: 2 } },
          { id: 'flares', type: 'bands', count: 2, width: 3, telegraph: 1.4, share: 0.2 },
          { id: 'river-mines', type: 'bands', count: 2, width: 2, telegraph: 2.5, share: 0.25 },
        ],
        phases: [
          phase(1.01, ['stilt-stomp', 'flares'], 1.6),
          phase(0.55, ['river-mines', 'flares'], 1.3),
          phase(0.25, ['stilt-stomp', 'river-mines'], 1.1),
        ],
      };
    case 4:
      return {
        id: 'nightwatch',
        name: 'Nightwatch',
        halfWidth: 4.5,
        parts: [part('floodlights', -3, 3, 0.15)],
        parTime: 38,
        patterns: [
          { id: 'searchlight-lock', type: 'lock', width: 3, telegraph: 1.4, share: 0.25 },
          { id: 'facade-drop', type: 'bands', count: 1, width: 4, telegraph: 1.5, share: 0.3 },
          { id: 'flare-barrage', type: 'barrage', bands: 5, red: 3, repeats: 2, telegraph: 1.2, share: 0.2 },
        ],
        phases: [
          phase(1.01, ['searchlight-lock', 'facade-drop'], 1.2),
          phase(0.5, ['flare-barrage', 'searchlight-lock'], 1.4),
          phase(0.2, ['searchlight-lock', 'facade-drop'], 0.9),
        ],
      };
    default:
      return {
        id: 'iron-gatehouse',
        name: 'The Iron Gatehouse',
        halfWidth: 4.5,
        parts: [
          part('tower-l', -6.5, -4, 0.15, { disables: 'crossfire-l' }),
          part('tower-r', 4, 6.5, 0.15, { disables: 'crossfire-r' }),
          part('core', -1.2, 1.2, 0, { shield: false, mult: 2, exposedBy: 'sally' }),
        ],
        parTime: 40,
        patterns: [
          { id: 'crossfire-l', type: 'bands', count: 1, width: 3.5, telegraph: 1.1, share: 0.2 },
          { id: 'crossfire-r', type: 'bands', count: 1, width: 3.5, telegraph: 1.1, share: 0.2 },
          { id: 'sally', type: 'adds', width: 4, hpShare: 0.08, where: 'centre', telegraph: 1.0, exposes: { part: 'core', duration: 3 } },
          { id: 'lurch', type: 'stomps', count: 2, width: 4.6, interval: 0, telegraph: 1.0, share: 0.15 },
          { id: 'breach-barrage', type: 'gap', gap: 6.5, telegraph: 1.0, duration: 4, drift: 4, sharePerSecond: 0.15 },
        ],
        phases: [
          phase(1.01, ['crossfire-l', 'sally', 'crossfire-r'], 1.2),
          phase(0.6, ['lurch', 'sally', 'crossfire-l', 'crossfire-r'], 1.2),
          phase(0.25, ['breach-barrage', 'sally'], 1.2),
        ],
      };
  }
}

export function bossFor(map: number, mapLevel: number, hp: number): BossSpec {
  const isMapBoss = mapLevel === 9;
  const draft = isMapBoss ? mapBoss(map) : regular(map, mapLevel);
  return {
    ...draft,
    kind: isMapBoss ? 'map' : 'regular',
    map,
    hp,
    // Regular bosses grow a little over the map's levels, so level 9 looks heavier than level 1.
    scale: isMapBoss ? 1 : 0.9 + (0.2 * mapLevel) / 8,
  };
}
