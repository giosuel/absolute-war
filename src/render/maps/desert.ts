import * as THREE from 'three';
import { rng } from '../../core/rng';
import { LANE_WIDTH } from '../../game/balance';
import {
  GEO, HALF, laneLines, Parts, Strip, Tiles, assemble, beam, blotches, canvasTexture, cracks, propMaterial, range, sign,
} from './kit';
import type { MapScene } from './types';

const PERIOD = 120;
const POLE_GAP = 30;
const ROAD_W = LANE_WIDTH + 4;

/** Map 1: a desert highway in the late-afternoon sun, littered with the wrecks of an earlier push. */
export function buildDesert(): MapScene {
  const group = new THREE.Group();

  const road = new Strip(roadTexture(), new THREE.MeshStandardMaterial({ roughness: 0.95 }), ROAD_W, 14);
  const sand = new Strip(sandTexture(), new THREE.MeshStandardMaterial({ roughness: 1 }), 520, 40, 0, -0.05, 40);
  group.add(road.mesh, sand.mesh);

  const tiles = new Tiles(PERIOD);
  const p = new Parts(11);
  const r = rng(101);

  // Dunes: wide, low domes, smaller and closer near the road, big further out.
  for (let i = 0; i < 26; i++) {
    const side = sign(r);
    const far = r() < 0.6;
    const x = side * (far ? range(r, 40, 170) : range(r, 16, 40));
    const w = far ? range(r, 30, 70) : range(r, 10, 22);
    const h = w * range(r, 0.2, 0.32);
    // Half buried, so the dune rises from the sand on a slope instead of a rim.
    p.add(GEO.dome, i % 3 ? '#d9b07a' : '#cfa068', { x, y: -h * 0.4, z: -range(r, 0, PERIOD), sx: w, sy: h, sz: w * range(r, 0.6, 1.2), ry: r() * 3 }, 0.05);
  }
  // Mesas on the skyline (seen on wide screens): stacked, tapering rock slabs.
  for (let i = 0; i < 3; i++) {
    const x = sign(r) * range(r, 90, 160);
    const z = -range(r, 0, PERIOD);
    const w = range(r, 18, 34);
    const h = range(r, 14, 26);
    p.add(GEO.cyl5, '#b47a52', { x, z, sx: w, sz: w * 0.7, sy: h * 0.75, ry: r() * 3 }, 0.05);
    p.add(GEO.cyl5, '#a86e48', { x, y: h * 0.75, z, sx: w * 0.8, sz: w * 0.55, sy: h * 0.25, ry: r() * 3 }, 0.05);
  }
  // Rocks and dry scrub along the shoulders.
  for (let i = 0; i < 40; i++) {
    const x = sign(r) * range(r, HALF + 2.5, 34);
    const s = range(r, 0.4, 2.2) * (Math.abs(x) > 18 ? 1.6 : 1);
    p.add(GEO.rock, '#8f6a4c', { x, y: s * 0.15, z: -range(r, 0, PERIOD), s, sy: s * 0.6, ry: r() * 6 }, 0.15);
  }
  for (let i = 0; i < 30; i++) {
    const x = sign(r) * range(r, HALF + 2.2, 30);
    const s = range(r, 0.6, 1.4);
    p.add(GEO.ico, '#7d7248', { x, y: s * 0.2, z: -range(r, 0, PERIOD), s, sy: s * 0.55 }, 0.2);
  }
  // Burnt-out wrecks on the shoulders.
  wreck(p, -HALF - 4, -18, 0.5, false);
  wreck(p, HALF + 5.5, -52, -0.9, true);
  wreck(p, -HALF - 6, -88, 2.4, false);
  wreck(p, HALF + 3.6, -104, 0.2, false);
  // Telegraph poles along the right, wires sagging between them.
  for (let z = 0; z < PERIOD; z += POLE_GAP) {
    const lean = range(r, -0.05, 0.05);
    p.add(GEO.cyl, '#5a4330', { x: HALF + 6, z: -z, sx: 0.32, sz: 0.32, sy: 8.5, rz: lean }, 0.1);
    p.add(GEO.cbox, '#4d3a2a', { x: HALF + 6 + lean * -8, y: 7.8, z: -z, sx: 2.6, sy: 0.18, sz: 0.18 });
    for (const dx of [-1.1, 0, 1.1]) {
      const a = { x: HALF + 6 + dx, y: 7.95, z: -z };
      const mid = { x: a.x, y: 6.9, z: -z - POLE_GAP / 2 };
      const b = { x: a.x, y: 7.95, z: -z - POLE_GAP };
      p.add(GEO.cbox, '#2a2420', beam(a, mid, 0.05));
      p.add(GEO.cbox, '#2a2420', beam(mid, b, 0.05));
    }
  }
  tiles.add(p, propMaterial());
  group.add(tiles.group);

  return assemble(
    group,
    {
      sky: '#e4c29b',
      fogNear: 55,
      fogFar: 210,
      hemi: ['#ffe2bf', '#8a6446', 1.15],
      sun: { color: '#ffc58a', intensity: 2.6, position: [-24, 16, 6] },
      bloom: 0.25,
      exposure: 1.0,
      enemy: { armour: '#8e2420', cloth: '#2a1a18', glow: '#ff3b22' },
    },
    [road, sand, tiles],
  );
}

/** A burnt-out car (or a truck): charred body, a cabin, scorched sand under it. */
function wreck(p: Parts, x: number, z: number, ry: number, truck: boolean): void {
  const len = truck ? 6.5 : 4.2;
  const c = Math.cos(ry);
  const s = Math.sin(ry);
  // Offsets along the vehicle's own axis.
  const at = (along: number, y: number) => ({ x: x + s * along, y, z: z + c * along, ry });
  p.add(GEO.cyl, '#6b5038', { x, y: -0.02, z, sx: len * 1.5, sz: len * 1.2, sy: 0.04 });
  p.add(GEO.box, '#3a2e28', { ...at(0, 0.35), sx: 2, sy: 0.8, sz: len }, 0.1);
  p.add(GEO.box, '#5a3a26', { ...at(truck ? len * 0.36 : 0.2, 1.15), sx: 1.8, sy: truck ? 1.1 : 0.7, sz: truck ? 1.8 : 2.2 }, 0.1);
  if (truck) p.add(GEO.box, '#4a3527', { ...at(-len * 0.15, 1.15), sx: 2, sy: 1.3, sz: len * 0.6, rz: 0.08 }, 0.1);
  for (const w of [-1, 1]) {
    for (const a of [-len * 0.32, len * 0.32]) {
      p.add(GEO.cyl, '#1c1a18', { x: x + s * a + c * w * 1.0, y: 0.35, z: z + c * a - s * w * 1.0, rz: Math.PI / 2, ry, sx: 0.7, sz: 0.7, sy: 0.3 });
    }
  }
}

function roadTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 3, (g, s, r) => {
    const px = s / ROAD_W;
    const edge = (ROAD_W - LANE_WIDTH) / 2;
    // Sun-bleached asphalt: light enough that red enemies and markers stand out against it.
    g.fillStyle = '#5f5a55';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 160, ['#69625b', '#524d49', '#706860'], 14, 50, 0.3);
    blotches(g, s, r, 500, ['#4a4542', '#7a7068'], 1, 2.5, 0.5);
    cracks(g, s, r, 14, 'rgba(30,26,24,0.7)', 2);
    // Sand drifting over the asphalt from both shoulders.
    for (const [x0, dir] of [[0, 1], [s, -1]] as const) {
      const grad = g.createLinearGradient(x0, 0, x0 + dir * edge * px * 1.3, 0);
      grad.addColorStop(0, '#c9a273');
      grad.addColorStop(0.55, 'rgba(190,150,105,0.85)');
      grad.addColorStop(1, 'rgba(190,150,105,0)');
      g.fillStyle = grad;
      g.fillRect(dir > 0 ? 0 : s - edge * px * 1.3, 0, edge * px * 1.3, s);
    }
    blotches(g, s, r, 30, ['#bf9a6c'], 6, 22, 0.25);
    // Faded white edge lines and yellow dashes between the lanes (two per repeat).
    g.fillStyle = 'rgba(225,220,205,0.55)';
    g.fillRect(edge * px + 0.4 * px, 0, 0.25 * px, s);
    g.fillRect(s - edge * px - 0.65 * px, 0, 0.25 * px, s);
    laneLines(g, s, s / 2, px, 'rgba(222,178,60,0.75)', 0.26);
    blotches(g, s, r, 40, ['#5f5a55'], 2, 5, 0.4);
  });
}

function sandTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 4, (g, s, r) => {
    g.fillStyle = '#d6ae7c';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 60, ['#cfa36d', '#dcb788', '#c99a64'], 12, 50, 0.35);
    // Wind ripples.
    g.strokeStyle = 'rgba(150,110,70,0.18)';
    g.lineWidth = 2;
    for (let y = 0; y < s; y += 9) {
      g.beginPath();
      for (let x = 0; x <= s; x += 16) g.lineTo(x, y + Math.sin((x / s) * Math.PI * 4 + y * 0.3) * 3);
      g.stroke();
    }
    blotches(g, s, r, 200, ['#a4805a', '#e5c79c'], 1, 2.5, 0.5);
  });
}
