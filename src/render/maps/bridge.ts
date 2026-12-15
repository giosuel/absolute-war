import * as THREE from 'three';
import { rng } from '../../core/rng';
import { LANE_WIDTH } from '../../game/balance';
import {
  GEO, HALF, laneLines, LENGTH, NEAR_Z, Parts, Strip, Tiles, assemble, beam, blotches, canvasTexture, cracks, propMaterial, range,
} from './kit';
import type { MapScene } from './types';

const PERIOD = 160;
const SEA_Y = -16;
/** The deck's outer edge: a walkway runs from the lane to here, the railing stands on it. */
const DECK = HALF + 3;

/** Map 2: a long concrete bridge over a grey sea, harbour cranes in the haze. */
export function buildBridge(): MapScene {
  const group = new THREE.Group();

  const road = new Strip(roadTexture(), new THREE.MeshStandardMaterial({ roughness: 0.9 }), LANE_WIDTH, 14);
  // Raised walkways between the kerb and the railing, one strip per side sharing a texture.
  const walkTex = walkTexture();
  const walks = [-1, 1].map((side) => new Strip(walkTex, new THREE.MeshStandardMaterial({ roughness: 0.95 }), 2.5, 6, side * (HALF + 1.75), 0.205, 2.5));
  const seaTex = seaTexture();
  const sea = new Strip(seaTex, new THREE.MeshStandardMaterial({ color: '#9fb2bd', roughness: 0.35, metalness: 0.2 }), 700, 30, 0, SEA_Y, 30);
  group.add(road.mesh, sea.mesh, ...walks.map((w) => w.mesh));

  // The deck slab and the kerbs, uniform along the whole bridge, so they need not scroll.
  const slab = new Parts(3);
  // Its top stays just under the road strip, so the two never fight for the same depth.
  slab.add(GEO.box, '#8d9296', { y: -2.2, z: NEAR_Z, sx: DECK * 2 + 0.6, sy: 2.1, sz: LENGTH });
  for (const side of [-1, 1]) {
    slab.add(GEO.box, '#a3a7a8', { x: side * (HALF + 0.25), y: -0.2, z: NEAR_Z, sx: 0.5, sy: 0.42, sz: LENGTH });
    slab.add(GEO.box, '#9a9fa2', { x: side * (HALF + 1.75), y: -0.2, z: NEAR_Z, sx: 2.5, sy: 0.4, sz: LENGTH });
    slab.add(GEO.box, '#868b8e', { x: side * (DECK - 0.1), y: -0.2, z: NEAR_Z, sx: 0.5, sy: 0.55, sz: LENGTH });
    // Railing: top and middle rails.
    slab.add(GEO.box, '#5e6870', { x: side * (DECK - 0.15), y: 1.1, z: NEAR_Z, sx: 0.12, sy: 0.12, sz: LENGTH });
    slab.add(GEO.box, '#5e6870', { x: side * (DECK - 0.15), y: 0.6, z: NEAR_Z, sx: 0.06, sy: 0.06, sz: LENGTH });
  }
  const slabGeo = slab.build();
  // Boxes are built upwards from their origin; shift them so they run from NEAR_Z to FAR_Z.
  slabGeo.translate(0, 0, -LENGTH / 2);
  group.add(new THREE.Mesh(slabGeo, propMaterial(0.85)));

  const tiles = new Tiles(PERIOD);
  const p = new Parts(21);
  const r = rng(202);

  // Railing posts and lamp posts on both walkways.
  for (let z = 0; z < PERIOD; z += 2.5) {
    for (const side of [-1, 1]) p.add(GEO.box, '#5e6870', { x: side * (DECK - 0.15), y: 0, z: -z, sx: 0.14, sy: 1.15, sz: 0.14 });
  }
  for (let z = 20; z < PERIOD; z += 40) {
    for (const side of [-1, 1]) {
      p.add(GEO.cyl, '#6a737a', { x: side * (DECK - 0.6), z: -z, sx: 0.22, sz: 0.22, sy: 7 });
      p.add(GEO.cbox, '#6a737a', { x: side * (DECK - 1.2), y: 7, z: -z, sx: 1.4, sy: 0.15, sz: 0.3 });
    }
  }
  // A cable-stayed pylon pair: a tall A-frame on each side of the deck, fans of stay cables.
  const towerZ = -60;
  const top = 46;
  for (const side of [-1, 1]) {
    const x = side * (DECK + 1.6);
    for (const dz of [-2.2, 2.2]) {
      p.add(GEO.box, '#9aa0a4', { x, y: SEA_Y, z: towerZ + dz, sx: 2.2, sy: top - SEA_Y, sz: 1.6 }, 0.03);
    }
    p.add(GEO.box, '#8a9094', { x, y: top - 6, z: towerZ, sx: 2.4, sy: 1.6, sz: 6 });
    p.add(GEO.box, '#8a9094', { x, y: -3, z: towerZ, sx: 2.6, sy: 1.4, sz: 6 });
    p.add(GEO.box, '#878d91', { x, y: top, z: towerZ, sx: 2.4, sy: 2, sz: 6 });
    for (let k = 1; k <= 7; k++) {
      for (const dir of [-1, 1]) {
        const a = { x: x - side * 0.3, y: top - 1 - k * 1.6, z: towerZ + dir * 1.5 };
        const b = { x: side * (DECK - 0.4), y: 0.3, z: towerZ + dir * (8 + k * 8.5) };
        p.add(GEO.cbox, '#d6dadc', beam(a, b, 0.14));
      }
    }
  }
  // Piers under the deck, standing in the sea.
  for (let z = 0; z < PERIOD; z += 40) {
    if (z === 60) continue;
    for (const side of [-1, 1]) p.add(GEO.box, '#7d8488', { x: side * 6, y: SEA_Y - 1, z: -z, sx: 2.4, sy: -SEA_Y - 1.2, sz: 3 });
    p.add(GEO.box, '#7a8185', { y: -4.6, z: -z, sx: DECK * 2, sy: 1.6, sz: 3.4 });
  }
  // The harbour: quays with container stacks and gantry cranes, far out on both sides.
  const containerColours = ['#8a3b2c', '#2f5a78', '#a87b2a', '#3d6b4a', '#7a7f84', '#b0502c'];
  for (const side of [-1, 1]) {
    const qx = side * range(r, 70, 90);
    const qz = -range(r, 10, 90);
    p.add(GEO.box, '#6d7276', { x: qx + side * 25, y: SEA_Y - 1, z: qz, sx: 70, sy: 3.2, sz: 70 });
    for (let i = 0; i < 30; i++) {
      const cx = qx + side * range(r, 8, 50);
      const cz = qz + range(r, -28, 28);
      const h = 1 + Math.floor(r() * 4);
      for (let k = 0; k < h; k++) {
        p.add(GEO.box, containerColours[Math.floor(r() * containerColours.length)], { x: cx, y: SEA_Y + 2.2 + k * 2.6, z: cz, sx: 2.5, sy: 2.6, sz: 12, ry: Math.PI / 2 }, 0.1);
      }
    }
    for (let c = 0; c < 3; c++) crane(p, qx + side * 2, SEA_Y + 2.2, qz - 25 + c * 22, side, c % 2 ? '#c0582e' : '#c9a032');
  }
  // Ships at anchor.
  for (let i = 0; i < 4; i++) {
    const x = (i % 2 ? 1 : -1) * range(r, 30, 140);
    const z = -range(r, 0, PERIOD);
    const len = range(r, 20, 50);
    const ry = range(r, -0.4, 0.4);
    p.add(GEO.box, '#3c4248', { x, y: SEA_Y - 1, z, sx: len * 0.18, sy: 3.5, sz: len, ry });
    p.add(GEO.box, '#d0d4d6', { x: x + Math.sin(ry) * len * 0.35, y: SEA_Y + 2.5, z: z + Math.cos(ry) * len * 0.35, sx: len * 0.14, sy: 4, sz: len * 0.15, ry });
  }
  tiles.add(p, propMaterial(0.8));
  group.add(tiles.group);

  return assemble(
    group,
    {
      sky: '#93a3b1',
      fogNear: 60,
      fogFar: 200,
      hemi: ['#d0dce6', '#4e5a64', 1.5],
      sun: { color: '#e8eef2', intensity: 1.5, position: [12, 30, 8] },
      bloom: 0.2,
      exposure: 1.0,
      enemy: { armour: '#b02a26', cloth: '#3a2420', glow: '#ff3a26' },
    },
    [road, ...walks, sea, tiles],
    (t) => {
      // Waves drift sideways while the sea scrolls with the run.
      seaTex.offset.x = (t * 0.012) % 1;
    },
  );
}

/** A ship-to-shore gantry crane: four legs, a portal and a boom reaching out over the water. */
function crane(p: Parts, x: number, y: number, z: number, side: number, colour: string): void {
  for (const dx of [0, 10]) {
    for (const dz of [-4, 4]) p.add(GEO.box, colour, { x: x + side * dx, y, z: z + dz, sx: 0.8, sy: 26, sz: 0.8 });
  }
  p.add(GEO.box, colour, { x: x + side * 5, y: y + 24, z, sx: 12, sy: 2, sz: 9 });
  // The boom points back towards the open water, the machine house sits on top.
  p.add(GEO.cbox, colour, { x: x - side * 8, y: y + 27, z, sx: 34, sy: 1.4, sz: 2.4 });
  p.add(GEO.box, '#d8dadb', { x: x + side * 4, y: y + 26, z, sx: 5, sy: 3, sz: 4 });
  p.add(GEO.cbox, colour, beam({ x: x + side * 4, y: y + 34, z }, { x: x - side * 22, y: y + 27.5, z }, 0.4));
  p.add(GEO.box, colour, { x: x + side * 4, y: y + 26, z, sx: 0.8, sy: 8.5, sz: 0.8 });
}

function roadTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 5, (g, s, r) => {
    const px = s / LANE_WIDTH;
    g.fillStyle = '#5a6066';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 160, ['#62686e', '#50565c', '#6a7076'], 12, 46, 0.3);
    blotches(g, s, r, 500, ['#464c52', '#767c82'], 1, 2.5, 0.5);
    cracks(g, s, r, 8, 'rgba(50,54,58,0.6)', 1.5);
    // Expansion joint across the deck, once per repeat.
    g.fillStyle = '#3c4044';
    g.fillRect(0, s * 0.5 - 3, s, 6);
    g.fillStyle = '#8a8f92';
    g.fillRect(0, s * 0.5 + 3, s, 2);
    // Lane lines: solid white edges and dashed lines between the lanes, kept faint so they don't compete
    // with gates and markers.
    g.fillStyle = 'rgba(232,234,234,0.7)';
    g.fillRect(0.35 * px, 0, 0.22 * px, s);
    g.fillRect(s - 0.57 * px, 0, 0.22 * px, s);
    laneLines(g, s, s / 2, px, 'rgba(232,234,234,0.6)', 0.2, 3.5);
  });
}

function walkTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 6, (g, s, r) => {
    g.fillStyle = '#a2a6a8';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 40, ['#979b9e', '#adb1b3'], 4, 16, 0.4);
    g.fillStyle = '#80868a';
    for (let y = 0; y < s; y += s / 4) g.fillRect(0, y, s, 2);
  });
}

function seaTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 7, (g, s, r) => {
    g.fillStyle = '#4a5f6c';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 80, ['#41566a', '#566c78', '#3e5160'], 10, 40, 0.4);
    // Short wave crests.
    for (let i = 0; i < 260; i++) {
      const x = r() * s;
      const y = r() * s;
      const w = range(r, 4, 16);
      g.fillStyle = `rgba(${200 + r() * 40},${215 + r() * 30},225,${range(r, 0.15, 0.45)})`;
      g.fillRect(x, y, w, 1.5);
      if (x + w > s) g.fillRect(x - s, y, w, 1.5);
    }
  });
}
