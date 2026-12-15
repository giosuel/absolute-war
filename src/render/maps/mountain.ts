import * as THREE from 'three';
import { rng } from '../../core/rng';
import { LANE_WIDTH } from '../../game/balance';
import {
  GEO, HALF, laneLines, Parts, Strip, Tiles, assemble, blotches, canvasTexture, cracks, propMaterial, range,
} from './kit';
import type { MapScene } from './types';

const PERIOD = 140;
const ROAD_W = LANE_WIDTH + 3;
/** Where the shoulder on the right ends and the slope down to the valley begins. */
const EDGE = HALF + 3.2;
const VALLEY_Y = -45;
const SLOPE = 0.7;

/** Map 3: a mountain road cut into a cliff, a deep valley on the right, snow and pines. */
export function buildMountain(): MapScene {
  const group = new THREE.Group();

  const road = new Strip(roadTexture(), new THREE.MeshStandardMaterial({ roughness: 0.9 }), ROAD_W, 14);
  const gravel = new Strip(gravelTexture(), new THREE.MeshStandardMaterial({ roughness: 1 }), 40, 16, -HALF - 20, -0.03, 16);
  // The valley side: a steep slope tilted about the road's edge, and the valley floor far below.
  const slopeW = -VALLEY_Y / Math.sin(SLOPE) + 4;
  const slope = new Strip(slopeTexture(), new THREE.MeshStandardMaterial({ roughness: 1 }), slopeW, 20, slopeW / 2, 0, 20);
  const slopeHolder = new THREE.Group();
  slopeHolder.position.set(EDGE, 0.02, 0);
  slopeHolder.rotation.z = -SLOPE;
  slopeHolder.add(slope.mesh);
  const floor = new Strip(valleyTexture(), new THREE.MeshStandardMaterial({ roughness: 1 }), 600, 60, 300 + EDGE, VALLEY_Y, 60);
  group.add(road.mesh, gravel.mesh, slopeHolder, floor.mesh);

  const tiles = new Tiles(PERIOD);
  const p = new Parts(31);
  const r = rng(303);
  const slopeX = (y: number) => EDGE + -y / Math.tan(SLOPE);

  // The cliff wall on the left: big faceted boulders stacked into a rising face.
  for (let i = 0; i < 46; i++) {
    const z = -range(r, 0, PERIOD);
    const row = i % 3;
    const x = -HALF - 7 - row * 6 - range(r, 0, 4);
    const s = range(r, 7, 13) + row * 3;
    const rock = ['#7c7670', '#6f6a66', '#878079'][row];
    const y = row * 7 + s * 0.2;
    const sy = s * range(r, 1.2, 2);
    p.add(GEO.rock, rock, { x, y, z, sx: s, sy, sz: s * 1.2, ry: r() * 6, rx: range(r, -0.3, 0.3) }, 0.08);
    // Snow caught on top, sunk into the rock so it reads as a cap rather than a plate.
    if (r() < 0.45) p.add(GEO.rock, '#d6dee6', { x, y: y + sy * 0.34, z, sx: s * 0.75, sy: s * 0.35, sz: s * 0.85, ry: r() * 6 }, 0.03);
  }
  // Fallen rocks and snow patches along the left shoulder.
  for (let i = 0; i < 20; i++) {
    const s = range(r, 0.5, 1.8);
    p.add(GEO.rock, '#77716b', { x: -HALF - range(r, 1.5, 5), y: s * 0.2, z: -range(r, 0, PERIOD), s, sy: s * 0.7, ry: r() * 6 }, 0.12);
  }
  for (let i = 0; i < 14; i++) {
    const s = range(r, 1.5, 4);
    p.add(GEO.rock, '#dfe6ec', { x: -HALF - range(r, 2, 6), y: -0.1, z: -range(r, 0, PERIOD), sx: s * 1.6, sy: 0.35, sz: s, ry: r() * 6 }, 0.03);
  }
  // Pines on the left shoulder and down the slope; a few big ones on the valley floor.
  for (let i = 0; i < 12; i++) pine(p, r, -HALF - range(r, 3, 6), 0, -range(r, 0, PERIOD), range(r, 0.8, 1.2));
  for (let i = 0; i < 46; i++) {
    const y = -range(r, 2, -VALLEY_Y - 4);
    pine(p, r, slopeX(y) + range(r, -0.5, 0.5), y, -range(r, 0, PERIOD), range(r, 0.9, 1.5));
  }
  for (let i = 0; i < 40; i++) {
    pine(p, r, slopeX(VALLEY_Y) + range(r, 4, 140), VALLEY_Y, -range(r, 0, PERIOD), range(r, 1.2, 2));
  }
  // Guardrail on the drop side: posts and a steel rail.
  for (let z = 0; z < PERIOD; z += 3.5) p.add(GEO.box, '#8f969b', { x: EDGE - 0.6, z: -z, sx: 0.16, sy: 0.9, sz: 0.16 });
  // Snow-capped peaks across the valley (seen on wide screens).
  for (let i = 0; i < 4; i++) {
    const x = range(r, 110, 200);
    const z = -range(r, 0, PERIOD);
    const h = range(r, 60, 110);
    const w = h * range(r, 1.1, 1.6);
    p.add(GEO.cone, '#7a8590', { x, y: VALLEY_Y, z, sx: w, sz: w * 0.8, sy: h, ry: r() * 3 }, 0.04);
    p.add(GEO.cone, '#f0f4f8', { x, y: VALLEY_Y + h * 0.62, z, sx: w * 0.39, sz: w * 0.31, sy: h * 0.39, ry: r() * 3 });
  }
  tiles.add(p, propMaterial());

  // The steel rail is uniform along the road, so one long box that never scrolls.
  const rail = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.35, 340), new THREE.MeshStandardMaterial({ color: '#a9b0b5', roughness: 0.4, metalness: 0.6 }));
  rail.position.set(EDGE - 0.7, 0.75, -140);
  group.add(tiles.group, rail);

  return assemble(
    group,
    {
      sky: '#b9d0e6',
      fogNear: 70,
      fogFar: 225,
      hemi: ['#e4efff', '#5b6470', 1.35],
      sun: { color: '#fff3e2', intensity: 2.8, position: [18, 30, 12] },
      bloom: 0.2,
      exposure: 1.0,
      enemy: { armour: '#9a2028', cloth: '#2a1c1e', glow: '#ff3a2e' },
    },
    [road, gravel, slope, floor, tiles],
  );
}

/** A pine: a trunk and three stacked cones, sometimes dusted with snow. */
function pine(p: Parts, r: () => number, x: number, y: number, z: number, s: number): void {
  const h = 6 * s;
  p.add(GEO.cyl5, '#4b3626', { x, y, z, sx: 0.35 * s, sz: 0.35 * s, sy: h * 0.3 });
  const green = r() < 0.5 ? '#2f4a36' : '#2a4232';
  for (let k = 0; k < 3; k++) {
    const w = (2.8 - k * 0.7) * s;
    p.add(GEO.cone, green, { x, y: y + h * (0.2 + k * 0.22), z, sx: w, sz: w, sy: h * 0.42, ry: r() * 3 }, 0.1);
  }
  if (r() < 0.4) p.add(GEO.cone, '#e8eef2', { x, y: y + h * 0.8, z, sx: 0.9 * s, sz: 0.9 * s, sy: h * 0.2 });
}

function roadTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 8, (g, s, r) => {
    const px = s / ROAD_W;
    const edge = (ROAD_W - LANE_WIDTH) / 2;
    g.fillStyle = '#626468';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 150, ['#6b6d71', '#585a5e', '#717377'], 12, 44, 0.3);
    blotches(g, s, r, 600, ['#4f5155', '#7e8084'], 1, 2.5, 0.5);
    cracks(g, s, r, 10, 'rgba(40,42,46,0.6)', 1.5);
    // Gravel shoulders on both sides of the asphalt.
    g.fillStyle = '#8a8580';
    g.fillRect(0, 0, edge * px, s);
    g.fillRect(s - edge * px, 0, edge * px, s);
    blotches(g, s, r, 300, ['#6d6964', '#a29c95'], 1, 3, 0.6);
    // White edge lines and dashed lines between the lanes.
    g.fillStyle = 'rgba(236,238,240,0.8)';
    g.fillRect(edge * px + 0.3 * px, 0, 0.22 * px, s);
    g.fillRect(s - edge * px - 0.52 * px, 0, 0.22 * px, s);
    laneLines(g, s, s / 2, px, 'rgba(236,238,240,0.8)');
    // A dusting of snow on the gravel shoulders only.
    g.save();
    g.beginPath();
    g.rect(0, 0, edge * px, s);
    g.rect(s - edge * px, 0, edge * px, s);
    g.clip();
    blotches(g, s, r, 40, ['#e6ebef'], 6, 18, 0.35);
    g.restore();
  });
}

function gravelTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 9, (g, s, r) => {
    g.fillStyle = '#86817b';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 60, ['#7a756f', '#938d86'], 8, 30, 0.4);
    blotches(g, s, r, 500, ['#5f5b57', '#a8a29b'], 1, 2.5, 0.6);
    blotches(g, s, r, 14, ['#e8edf1'], 10, 30, 0.35);
  });
}

function slopeTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 10, (g, s, r) => {
    g.fillStyle = '#6d6a5e';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 70, ['#5b6150', '#7a766a', '#4e5a48'], 10, 40, 0.5);
    blotches(g, s, r, 25, ['#e6ebef'], 6, 24, 0.6);
    blotches(g, s, r, 300, ['#4a4740', '#8a867a'], 1, 3, 0.5);
  });
}

function valleyTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 11, (g, s, r) => {
    g.fillStyle = '#5f7058';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 80, ['#536650', '#6f7d60', '#4a5c48', '#7d8068'], 12, 50, 0.5);
    blotches(g, s, r, 200, ['#3e4e3e'], 1, 4, 0.5);
  });
}
