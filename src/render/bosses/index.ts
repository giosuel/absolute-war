import * as THREE from 'three';
import type { BossSpec } from '../../game/level';
import type { BossBuilder, BossModel } from './types';
import { breacherApc, spanBreaker } from './bridge';
import { dustMarshal, ploughTruck } from './desert';
import { gateSled, ironGatehouse } from './fortress';
import { swampSkimmer, wadingStrider } from './jungle';
import { quarrymaster, rockCrawler } from './mountain';
import { nightwatch, searchlightCar } from './night';

/** Stand-in until a boss has its own model: a box as wide as its body, with its parts. */
const placeholder: BossBuilder = (spec: BossSpec): BossModel => {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: '#5b4a3a', metalness: 0.4, roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(spec.halfWidth * 2, 4, 5), mat);
  body.position.y = 2;
  group.add(body);
  const parts = new Map<string, THREE.Object3D>();
  for (const p of spec.parts) {
    const m = new THREE.Mesh(
      new THREE.BoxGeometry(p.x1 - p.x0, 1.5, 1),
      new THREE.MeshStandardMaterial({ color: p.shield ? '#8a8f99' : '#ff5a3a', emissive: p.shield ? '#000' : '#ff3a1a' }),
    );
    m.position.set((p.x0 + p.x1) / 2, 2.5, 2.8);
    group.add(m);
    parts.set(p.id, m);
  }
  group.scale.setScalar(spec.scale);
  return {
    group,
    update(time, view) {
      body.position.y = 2 + Math.sin(time * 3) * 0.05;
      for (const p of spec.parts) {
        if (p.exposedBy) parts.get(p.id)!.visible = view.exposed.has(p.id);
      }
    },
    partDestroyed(id) {
      const m = parts.get(id);
      if (m) m.visible = false;
    },
    dispose() {
      group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    },
  };
};

/** Boss models by boss id (BossSpec.id). */
export const BOSS_BUILDERS: Record<string, BossBuilder> = {
  'plough-truck': ploughTruck,
  'breacher-apc': breacherApc,
  'rock-crawler': rockCrawler,
  'swamp-skimmer': swampSkimmer,
  'searchlight-car': searchlightCar,
  'gate-sled': gateSled,
  'dust-marshal': dustMarshal,
  'span-breaker': spanBreaker,
  quarrymaster: quarrymaster,
  'wading-strider': wadingStrider,
  nightwatch: nightwatch,
  'iron-gatehouse': ironGatehouse,
};

export function buildBoss(spec: BossSpec): BossModel {
  return (BOSS_BUILDERS[spec.id] ?? placeholder)(spec);
}
