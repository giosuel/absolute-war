import * as THREE from 'three';
import { rng } from '../../core/rng';
import { LANE_WIDTH } from '../../game/balance';
import {
  GEO, HALF, laneLines, Parts, Strip, Tiles, assemble, blotches, canvasTexture, propMaterial, range, sign,
} from './kit';
import type { MapScene } from './types';

const PERIOD = 150;
const WATER_Y = -1.6;
/** The river's banks: open water between the causeway and here. */
const BANK = 21;

/** Map 4: a wooden causeway across a wide, muddy jungle river, ruins half swallowed by trees. */
export function buildJungle(): MapScene {
  const group = new THREE.Group();

  const deck = new Strip(plankTexture(), new THREE.MeshStandardMaterial({ roughness: 0.9 }), LANE_WIDTH + 1, 8);
  const waterTex = waterTexture();
  const water = new Strip(waterTex, new THREE.MeshStandardMaterial({ color: '#b0b090', roughness: 0.4, metalness: 0.1 }), BANK * 2 + 20, 24, 0, WATER_Y, 24);
  const floorTex = floorTexture();
  const floors = [-1, 1].map((side) => new Strip(floorTex, new THREE.MeshStandardMaterial({ roughness: 1 }), 260, 30, side * (BANK + 130), -0.4, 30));
  group.add(deck.mesh, water.mesh, ...floors.map((f) => f.mesh));

  const tiles = new Tiles(PERIOD);
  const p = new Parts(41);
  const r = rng(404);

  // The causeway's frame: edge logs, piles every few metres, low posts.
  for (let z = 0; z < PERIOD; z += 3) {
    for (const side of [-1, 1]) {
      p.add(GEO.cyl5, '#4a3524', { x: side * (HALF + 0.7), y: WATER_Y - 1, z: -z, sx: 0.5, sz: 0.5, sy: 1.6 - WATER_Y + range(r, 0, 0.5) }, 0.15);
    }
  }
  for (const side of [-1, 1]) {
    for (let z = 0; z < PERIOD; z += 10) {
      p.add(GEO.cyl5, '#5a4029', { x: side * (HALF + 0.55), y: 0.1, z: -z - 5, rx: Math.PI / 2, sx: 0.4, sz: 0.4, sy: 10.2 }, 0.1);
    }
  }
  // Banks: muddy mounds at the water's edge, then the jungle.
  for (let i = 0; i < 36; i++) {
    const side = sign(r);
    const w = range(r, 8, 18);
    p.add(GEO.dome, i % 2 ? '#5b5034' : '#4d5a2e', { x: side * (BANK + range(r, -4, 3)), y: -1.8, z: -range(r, 0, PERIOD), sx: w, sy: range(r, 2, 3.5), sz: w * 1.4, ry: r() * 3 }, 0.08);
  }
  // The jungle: a dense wall of trees from the bank outwards, undergrowth between them.
  for (let i = 0; i < 90; i++) {
    const side = sign(r);
    const near = i < 55;
    tree(p, r, side * (near ? range(r, BANK, BANK + 22) : range(r, BANK + 22, BANK + 110)), -0.4, -range(r, 0, PERIOD), range(r, 1, 1.7));
  }
  for (let i = 0; i < 60; i++) {
    const w = range(r, 3, 7);
    p.add(GEO.ico, i % 2 ? '#2c4a26' : '#35562a', { x: sign(r) * range(r, BANK - 1, BANK + 25), y: -0.6, z: -range(r, 0, PERIOD), sx: w * 1.3, sy: w * 0.6, sz: w, ry: r() * 6 }, 0.12);
  }
  // A few palms leaning out over the water.
  for (let i = 0; i < 8; i++) {
    const side = sign(r);
    palm(p, r, side * range(r, BANK - 2, BANK + 4), -0.4, -range(r, 0, PERIOD), -side * range(r, 0.25, 0.5));
  }
  // Snags standing in the river.
  // Small reed islands in the river (no trees there: their crowns would hang over the lane).
  for (let i = 0; i < 6; i++) {
    const x = sign(r) * range(r, HALF + 5, BANK - 5);
    const z = -range(r, 0, PERIOD);
    p.add(GEO.dome, '#4a4a2c', { x, y: WATER_Y - 0.4, z, sx: 4, sy: 1, sz: 5 });
    for (let k = 0; k < 3; k++) fern(p, r, x + range(r, -1, 1), WATER_Y + 0.4, z + range(r, -1.5, 1.5), 0.9);
  }
  for (let i = 0; i < 8; i++) {
    p.add(GEO.cyl5, '#5a4a3a', { x: sign(r) * range(r, HALF + 4, BANK - 4), y: WATER_Y + 0.3, z: -range(r, 0, PERIOD), rx: Math.PI / 2 - 0.15, ry: r() * 6, sx: 0.5, sz: 0.5, sy: range(r, 4, 8) }, 0.1);
  }
  // Ferns and reeds along the banks and around the piles.
  for (let i = 0; i < 90; i++) {
    const near = i < 30;
    const x = sign(r) * (near ? range(r, HALF + 1.6, HALF + 4) : range(r, BANK - 4, BANK + 12));
    fern(p, r, x, near ? WATER_Y + 0.1 : -0.4, -range(r, 0, PERIOD), range(r, 0.7, 1.3));
  }
  // Ruins on the banks: a stepped temple and broken stone pillars, overgrown.
  for (const [side, z] of [[-1, -40], [1, -115]] as const) {
    const x = side * (BANK + 16);
    for (let k = 0; k < 4; k++) {
      const w = 18 - k * 3.6;
      p.add(GEO.box, k % 2 ? '#78806a' : '#6c7460', { x, y: -0.4 + k * 2.6, z, sx: w, sy: 2.6, sz: w, ry: 0.15 }, 0.05);
    }
    p.add(GEO.box, '#4b5a35', { x: x + 2, y: 9.9, z: z + 1, sx: 5, sy: 1.2, sz: 3, ry: 0.4 });
  }
  for (let i = 0; i < 9; i++) {
    const x = sign(r) * range(r, BANK - 1, BANK + 10);
    const z = -range(r, 0, PERIOD);
    const h = range(r, 1.5, 5);
    p.add(GEO.box, '#7a8070', { x, y: -0.4, z, sx: 1.4, sy: h, sz: 1.4, rz: range(r, -0.15, 0.15) }, 0.08);
    p.add(GEO.box, '#55663e', { x, y: h - 0.5, z, sx: 1.6, sy: 0.5, sz: 1.6 });
    if (r() < 0.5) p.add(GEO.box, '#737a68', { x: x + 2, y: -0.4, z: z + 1, sx: 3.5, sy: 0.9, sz: 1.2, ry: r() * 3 }, 0.08);
  }
  tiles.add(p, propMaterial());
  group.add(tiles.group);

  return assemble(
    group,
    {
      sky: '#8fb2a2',
      fogNear: 50,
      fogFar: 180,
      hemi: ['#dff2e2', '#34402a', 1.35],
      sun: { color: '#fff0c8', intensity: 2.3, position: [-14, 26, 10] },
      bloom: 0.2,
      exposure: 1.0,
      enemy: { armour: '#c0342c', cloth: '#3a1e1a', glow: '#ff4a2e' },
    },
    [deck, water, ...floors, tiles],
    (t) => {
      // The river flows across the causeway, from left to right.
      waterTex.offset.x = (-t * 0.02) % 1;
    },
  );
}

/** A jungle tree: a tall trunk and a cluster of lumpy crowns. */
function tree(p: Parts, r: () => number, x: number, y: number, z: number, s: number): void {
  const h = range(r, 9, 16) * s;
  p.add(GEO.cyl5, '#4e4032', { x, y, z, sx: 0.8 * s, sz: 0.8 * s, sy: h, rz: range(r, -0.06, 0.06) }, 0.15);
  const greens = ['#2a5226', '#356030', '#244526', '#3f682e', '#2e4a22'];
  const n = 3 + Math.floor(r() * 3);
  for (let k = 0; k < n; k++) {
    const w = range(r, 5, 9) * s;
    p.add(GEO.ico, greens[Math.floor(r() * greens.length)], {
      x: x + range(r, -3, 3) * s, y: y + h - range(r, -1, 3) * s, z: z + range(r, -3, 3) * s, sx: w, sy: w * 0.7, sz: w, ry: r() * 6,
    }, 0.1);
  }
}

/** A palm: a curved, leaning trunk and a crown of drooping fronds. */
function palm(p: Parts, r: () => number, x: number, y: number, z: number, lean: number): void {
  const h = range(r, 8, 12);
  const seg = 4;
  let px = x;
  let py = y;
  for (let k = 0; k < seg; k++) {
    // Each segment leans a little more, so the trunk curves out over the water.
    const a = lean * (0.4 + (k / seg) * 0.9);
    p.add(GEO.cyl5, '#6a5a44', { x: px, y: py, z, rz: -a, sx: 0.45, sz: 0.45, sy: h / seg + 0.1 }, 0.1);
    px += Math.sin(a) * (h / seg);
    py += Math.cos(a) * (h / seg);
  }
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + r();
    p.add(GEO.spike, '#3a6a2c', { x: px, y: py, z, ry: a, rx: 1.9, sx: 0.9, sz: 0.15, sy: 4.5 }, 0.12);
  }
}

/** A fern: a rosette of flattened leaf blades. */
function fern(p: Parts, r: () => number, x: number, y: number, z: number, s: number): void {
  const n = 5 + Math.floor(r() * 3);
  const colour = r() < 0.5 ? '#2f5a28' : '#3a6a2e';
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2 + r();
    p.add(GEO.spike, colour, { x: x + Math.sin(a) * 0.6 * s, y, z: z + Math.cos(a) * 0.6 * s, ry: a, rx: 1.0, sx: 0.5 * s, sz: 0.12 * s, sy: 1.8 * s }, 0.12);
  }
}

function plankTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 12, (g, s, r) => {
    // Planks laid across the causeway; 8 units per repeat, so 16 planks of half a metre.
    const n = 16;
    const h = s / n;
    for (let i = 0; i < n; i++) {
      // Weathered, greyish wood: the squad's green and the enemies' red both read against it.
      const c = 0.85 + r() * 0.3;
      g.fillStyle = `rgb(${Math.round(128 * c)},${Math.round(114 * c)},${Math.round(94 * c)})`;
      g.fillRect(0, i * h, s, h);
      // Grain.
      g.strokeStyle = 'rgba(70,50,32,0.25)';
      g.lineWidth = 1;
      for (let k = 0; k < 3; k++) {
        const y = i * h + range(r, 3, h - 3);
        g.beginPath();
        g.moveTo(0, y);
        g.lineTo(s, y + range(r, -2, 2));
        g.stroke();
      }
      g.fillStyle = '#3a2a1c';
      g.fillRect(0, i * h, s, 3);
      // Nails over the beams below.
      g.fillStyle = '#2a2520';
      for (const bx of [0.06, 0.5, 0.94]) g.fillRect(bx * s - 2, i * h + h / 2 - 2, 4, 4);
    }
    // Mud carried onto the deck, and moss along the edges.
    blotches(g, s, r, 50, ['#5a4a32', '#6a5a3c'], 8, 30, 0.3);
    blotches(g, s, r, 40, ['#4a6a30'], 4, 14, 0.4);
    // Painted lane marks between the three lanes.
    laneLines(g, s, s / 2, s / (LANE_WIDTH + 1), 'rgba(226,214,180,0.6)', 0.22, 1.6, 4);
  });
}

function waterTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 13, (g, s, r) => {
    g.fillStyle = '#5e5a3c';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 70, ['#6a6444', '#4f4e34', '#5c6040'], 10, 40, 0.45);
    for (let i = 0; i < 180; i++) {
      const x = r() * s;
      const y = r() * s;
      const w = range(r, 6, 22);
      g.fillStyle = `rgba(170,170,130,${range(r, 0.12, 0.3)})`;
      // Streaks run across, the way the river flows.
      g.fillRect(x, y, w, 1.5);
      if (x + w > s) g.fillRect(x - s, y, w, 1.5);
    }
  });
}

function floorTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 14, (g, s, r) => {
    g.fillStyle = '#3d4a28';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 80, ['#4a5a2e', '#34401f', '#5a5232'], 10, 40, 0.5);
    blotches(g, s, r, 300, ['#2a3218', '#66703a'], 1, 3, 0.5);
  });
}
