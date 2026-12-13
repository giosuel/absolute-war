import * as THREE from 'three';
import { rng } from '../../core/rng';
import { LANE_WIDTH } from '../../game/balance';
import {
  GEO, HALF, laneLines, LENGTH, NEAR_Z, Parts, Strip, Tiles, additiveMaterial, assemble, blotches, canvasTexture, cracks, fadeDisc,
  glowMaterial, propMaterial, range, sign, type Rand,
} from './kit';
import type { MapScene } from './types';

const PERIOD = 144;
const WALK = 5;
const STREET = HALF + WALK;
const FLOOR_H = 3.2;

/** Map 5: a ruined city at night, streetlights and fires along a cracked avenue under the moon. */
export function buildCity(): MapScene {
  const group = new THREE.Group();

  const road = new Strip(roadTexture(), new THREE.MeshStandardMaterial({ roughness: 0.85 }), LANE_WIDTH, 14);
  const walkTex = walkTexture();
  const walks = [-1, 1].map((side) => new Strip(walkTex, new THREE.MeshStandardMaterial({ roughness: 0.95 }), WALK, 5, side * (HALF + WALK / 2), 0.2, WALK));
  const lot = new Strip(lotTexture(), new THREE.MeshStandardMaterial({ roughness: 1 }), 400, 24, 0, -0.02, 24);
  group.add(road.mesh, lot.mesh, ...walks.map((w) => w.mesh));

  // Kerbs, uniform along the whole street.
  const kerbs = new Parts(5);
  for (const side of [-1, 1]) kerbs.add(GEO.box, '#5a6070', { x: side * (HALF + 0.2), y: -0.1, z: NEAR_Z - LENGTH / 2, sx: 0.4, sy: 0.32, sz: LENGTH });
  group.add(new THREE.Mesh(kerbs.build(), propMaterial()));

  const tiles = new Tiles(PERIOD);
  const solid = new Parts(51);
  const glow = new Parts(52);
  const pools = new Parts(53);
  const fireA = new Parts(54);
  const fireB = new Parts(55);
  const r = rng(505);

  // Ruined blocks along both sides, facing the street.
  for (const side of [-1, 1]) {
    let z = range(r, 0, 6);
    while (z < PERIOD) {
      const d = range(r, 12, 22);
      if (r() < 0.18) {
        // A gap where a block has collapsed: a heap of rubble instead.
        rubble(solid, r, side * range(r, STREET + 3, STREET + 10), -z - d / 2, 8);
      } else {
        building(solid, glow, fireA, r, side, STREET + range(r, 1.5, 5), -z - d / 2, d);
      }
      z += d + range(r, 1, 4);
    }
    // A second row behind, taller, mostly dark: the skyline on wide screens.
    for (let z2 = 0; z2 < PERIOD; z2 += range(r, 18, 30)) {
      const h = range(r, 20, 48);
      const w = range(r, 10, 20);
      const x = side * range(r, STREET + 28, STREET + 70);
      solid.add(GEO.box, '#1c2230', { x, z: -z2, sx: w, sy: h, sz: w }, 0.15);
      for (let k = 0; k < 6; k++) {
        if (r() < 0.5) glow.add(GEO.plane, '#ffb070', { x: x + range(r, -w / 3, w / 3), y: range(r, 3, h - 3), z: -z2 + w / 2 + 0.05, sx: 1.4, sy: 1.6 }, 0.3, 0.7);
      }
    }
  }
  // Streetlights along both kerbs; a few are dead.
  for (let z = 6; z < PERIOD; z += 24) {
    for (const side of [-1, 1]) {
      const zz = -z - (side > 0 ? 12 : 0);
      const x = side * (HALF + 1.4);
      const dead = r() < 0.25;
      solid.add(GEO.cyl, '#3a404c', { x, z: zz, sx: 0.25, sz: 0.25, sy: 7.5, rz: dead ? side * 0.25 : 0 });
      if (dead) continue;
      solid.add(GEO.cbox, '#3a404c', { x: x - side * 0.9, y: 7.5, z: zz, sx: 2, sy: 0.15, sz: 0.2 });
      glow.add(GEO.cbox, '#ffd9a0', { x: x - side * 1.7, y: 7.35, z: zz, sx: 0.9, sy: 0.2, sz: 0.45 }, 0, 4);
      pools.add(fadeDisc(), '#ffae5a', { x: x - side * 1.7, y: 0.25, z: zz, sx: 4.5, sz: 4.5 }, 0, 0.28);
    }
  }
  // Fires: burning wrecks and rubble heaps along the sidewalks, flickering in two groups.
  const fires: [number, number][] = [[-1, -20], [1, -46], [-1, -78], [1, -101], [-1, -126], [1, -135]];
  fires.forEach(([side, z], i) => {
    const x = side * (HALF + range(r, 2.6, 3.8));
    if (i % 2) {
      car(solid, x, z, range(r, -0.6, 0.6));
    } else {
      rubble(solid, r, x, z, 2.2);
    }
    fire(i % 2 ? fireA : fireB, r, x, i % 2 ? 1.2 : 0.6, z, i % 2 ? 1.1 : 1);
    pools.add(fadeDisc(), '#ff7a28', { x, y: 0.26, z, sx: 3.6, sz: 3.6 }, 0, 0.35);
  });
  // Scattered debris on the sidewalks.
  for (let i = 0; i < 40; i++) {
    const s = range(r, 0.3, 1.1);
    solid.add(GEO.rock, '#4a4e58', { x: sign(r) * range(r, HALF + 2.2, STREET), y: 0.2, z: -range(r, 0, PERIOD), s, sy: s * 0.5, ry: r() * 6 }, 0.2);
  }

  tiles.add(solid, propMaterial(0.9));
  tiles.add(glow, glowMaterial());
  const poolMesh = tiles.add(pools, additiveMaterial());
  if (poolMesh) poolMesh.renderOrder = 1;
  const matA = glowMaterial();
  const matB = glowMaterial();
  tiles.add(fireA, matA);
  tiles.add(fireB, matB);
  group.add(tiles.group);

  return assemble(
    group,
    {
      sky: '#121b33',
      fogNear: 45,
      fogFar: 170,
      hemi: ['#5470b0', '#181420', 1.3],
      sun: { color: '#b4c8ff', intensity: 1.9, position: [8, 24, 6] },
      bloom: 0.85,
      exposure: 1.15,
      enemy: { armour: '#c02c32', cloth: '#2a1a20', glow: '#ff3a30' },
    },
    [road, lot, ...walks, tiles],
    (t) => {
      // Two out-of-step flickers, so the fires don't pulse together.
      matA.color.setScalar(0.85 + 0.15 * Math.sin(t * 13) + 0.1 * Math.sin(t * 31 + 1));
      matB.color.setScalar(0.85 + 0.15 * Math.sin(t * 11 + 2) + 0.1 * Math.sin(t * 27));
    },
  );
}

/** A ruined block: a lower intact part, broken upper columns, dark windows and some lit ones. */
function building(solid: Parts, glow: Parts, fire: Parts, r: Rand, side: number, inner: number, z: number, d: number): void {
  const w = range(r, 10, 16);
  const x = side * (inner + w / 2);
  const floors = 2 + Math.floor(r() * 5);
  const h = floors * FLOOR_H;
  const tone = ['#3a3f4c', '#454a56', '#36353e', '#4a4640'][Math.floor(r() * 4)];
  solid.add(GEO.box, tone, { x, z, sx: w, sy: h, sz: d }, 0.08);
  // Broken upper floors: a few columns of different heights on top.
  const cols = 2 + Math.floor(r() * 3);
  let topFloors = 0;
  for (let c = 0; c < cols; c++) {
    if (r() < 0.3) continue;
    const extra = 1 + Math.floor(r() * 4);
    topFloors = Math.max(topFloors, extra);
    const cd = d / cols;
    solid.add(GEO.box, tone, { x: x + side * range(r, -1, 1), z: z - d / 2 + cd * (c + 0.5), y: h, sx: w * range(r, 0.5, 0.95), sy: extra * FLOOR_H - range(r, 0, 2), sz: cd * range(r, 0.6, 1) }, 0.08);
  }
  // Floor slabs sticking out of the broken top.
  solid.add(GEO.box, '#2a2d34', { x, y: h, z, sx: w + 0.4, sy: 0.3, sz: d + 0.4 });
  // Windows on the street face and on the face towards the camera.
  const faceX = side * inner;
  for (let f = 0; f < floors; f++) {
    const y = f * FLOOR_H + 1.1;
    for (let k = 1.6; k < d - 1; k += 2.6) {
      pane(solid, glow, fire, r, { x: faceX - side * 0.05, y, z: z - d / 2 + k, ry: -side * Math.PI / 2 });
    }
    for (let k = 1.6; k < w - 1; k += 2.6) {
      pane(solid, glow, fire, r, { x: x - side * (w / 2 - k), y, z: z + d / 2 + 0.05, ry: 0 });
    }
  }
}

function pane(solid: Parts, glow: Parts, fire: Parts, r: Rand, at: { x: number; y: number; z: number; ry: number }): void {
  const roll = r();
  const place = { ...at, sx: 1.2, sy: 1.5 };
  if (roll < 0.14) glow.add(GEO.plane, roll < 0.03 ? '#c8e0ff' : '#ffb466', place, 0.3, 0.9);
  else if (roll < 0.17) fire.add(GEO.plane, '#ff7a20', place, 0.2, 1.6);
  else solid.add(GEO.plane, '#0c0e14', place, 0.3);
}

/** A heap of broken concrete. */
function rubble(p: Parts, r: Rand, x: number, z: number, size: number): void {
  for (let i = 0; i < 9; i++) {
    const s = range(r, 0.4, 1) * size;
    p.add(GEO.rock, i % 3 ? '#4b4f5a' : '#5a5650', { x: x + range(r, -1, 1) * size * 0.8, y: 0.1, z: z + range(r, -1, 1) * size * 0.8, s, sy: s * 0.5, ry: r() * 6 }, 0.15);
  }
  p.add(GEO.cbox, '#5a3a2a', { x, y: size * 0.4, z, sx: 0.2, sy: 0.2, sz: size * 1.6, rx: 0.5, ry: r() * 3 });
}

/** A burnt-out car. */
function car(p: Parts, x: number, z: number, ry: number): void {
  p.add(GEO.box, '#231f20', { x, y: 0.3, z, sx: 2, sy: 0.8, sz: 4.2, ry });
  p.add(GEO.box, '#2e2624', { x, y: 1.1, z, sx: 1.8, sy: 0.7, sz: 2.2, ry });
}

/** A fire: a few bright flame cones, yellow at the core. */
function fire(p: Parts, r: Rand, x: number, y: number, z: number, s: number): void {
  for (let i = 0; i < 5; i++) {
    const hot = i < 2;
    const h = range(r, 1.2, 2.6) * s * (hot ? 0.7 : 1);
    p.add(GEO.cone, hot ? '#ffd27a' : '#ff6a1a', { x: x + range(r, -0.6, 0.6) * s, y, z: z + range(r, -0.6, 0.6) * s, sx: range(r, 0.6, 1) * s, sz: range(r, 0.6, 1) * s, sy: h, ry: r() * 3 }, 0.1, hot ? 3.2 : 2.2);
  }
}

function roadTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 15, (g, s, r) => {
    const px = s / LANE_WIDTH;
    // Light enough under the blue moonlight that the lane, gates and red markers read clearly.
    g.fillStyle = '#5a6272';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 150, ['#626a7a', '#4e5564', '#687080'], 12, 44, 0.35);
    blotches(g, s, r, 500, ['#444b58', '#757d8c'], 1, 2.5, 0.5);
    // Patches and potholes.
    blotches(g, s, r, 8, ['#3e4450'], 10, 22, 0.6);
    cracks(g, s, r, 26, 'rgba(30,34,42,0.75)', 2);
    g.fillStyle = 'rgba(220,224,230,0.55)';
    g.fillRect(0.35 * px, 0, 0.2 * px, s);
    g.fillRect(s - 0.55 * px, 0, 0.2 * px, s);
    laneLines(g, s, s / 2, px, 'rgba(220,224,230,0.6)');
    blotches(g, s, r, 30, ['#5a6272'], 2, 6, 0.6);
  });
}

function walkTexture(): THREE.CanvasTexture {
  return canvasTexture(128, 16, (g, s, r) => {
    g.fillStyle = '#4c5260';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 40, ['#444a56', '#565c6a'], 4, 16, 0.4);
    g.fillStyle = '#353a44';
    for (let y = 0; y < s; y += s / 4) g.fillRect(0, y, s, 2);
    for (let x = 0; x < s; x += s / 4) g.fillRect(x, 0, 2, s);
    cracks(g, s, r, 6, 'rgba(30,32,40,0.7)', 1.5);
  });
}

function lotTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 17, (g, s, r) => {
    g.fillStyle = '#262a34';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 80, ['#2e323c', '#20242c', '#34343a'], 8, 30, 0.5);
    blotches(g, s, r, 400, ['#3a3e48', '#181a20'], 1, 3, 0.6);
  });
}
