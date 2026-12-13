import * as THREE from 'three';
import { rng } from '../../core/rng';
import { LANE_WIDTH } from '../../game/balance';
import {
  GEO, HALF, laneLines, LENGTH, NEAR_Z, Parts, Strip, Tiles, assemble, beam, blotches, canvasTexture, cracks, glowMaterial,
  propMaterial, range, sign, type Rand,
} from './kit';
import type { MapScene } from './types';

const PERIOD = 120;
/** The inner face of the fortress walls. */
const WALL = HALF + 9;
const WALL_H = 13;
const COIL_PITCH = 0.45;

/** Map 6: the enemy fortress at dusk: a concrete road between high red-black walls. */
export function buildFortress(): MapScene {
  const group = new THREE.Group();

  const road = new Strip(roadTexture(), new THREE.MeshStandardMaterial({ roughness: 0.85 }), LANE_WIDTH, 14);
  const yard = new Strip(yardTexture(), new THREE.MeshStandardMaterial({ roughness: 1 }), 200, 12, 0, -0.03, 12);
  group.add(road.mesh, yard.mesh);

  // The walls' long bodies are uniform; only their buttresses, stripes and lights repeat.
  const walls = new Parts(6);
  for (const side of [-1, 1]) {
    walls.add(GEO.box, '#3a1e20', { x: side * (WALL + 2), z: NEAR_Z - LENGTH / 2, sx: 4, sy: WALL_H, sz: LENGTH });
    walls.add(GEO.box, '#a82420', { x: side * (WALL - 0.05), y: WALL_H - 3.4, z: NEAR_Z - LENGTH / 2, sx: 0.1, sy: 1.6, sz: LENGTH });
    walls.add(GEO.box, '#3a2a2a', { x: side * (WALL + 2), y: WALL_H, z: NEAR_Z - LENGTH / 2, sx: 5, sy: 0.6, sz: LENGTH });
    // A low kerb of concrete blocks along the road.
    walls.add(GEO.box, '#8a8884', { x: side * (HALF + 0.3), z: NEAR_Z - LENGTH / 2, sx: 0.6, sy: 0.35, sz: LENGTH });
  }
  group.add(new THREE.Mesh(walls.build(), propMaterial()));

  const tiles = new Tiles(PERIOD);
  const p = new Parts(61);
  const glow = new Parts(62);
  const r = rng(606);

  for (const side of [-1, 1]) {
    // Buttresses with crenellations, a red warning light on every other one.
    for (let z = 0; z < PERIOD; z += 12) {
      const x = side * (WALL + 0.6);
      p.add(GEO.box, '#241a1c', { x, z: -z, sx: 1.4, sy: WALL_H + 1.4, sz: 2.4 }, 0.05);
      p.add(GEO.box, '#8c2420', { x: side * (WALL - 0.15), y: 1, z: -z, sx: 0.12, sy: 0.8, sz: 2.4 });
      if ((z / 12) % 2 === 0) glow.add(GEO.cbox, '#ff2a1a', { x: side * (WALL - 0.2), y: WALL_H + 0.9, z: -z, sx: 0.4, sy: 0.4, sz: 0.4 }, 0, 4);
    }
    for (let z = 0; z < PERIOD; z += 3) p.add(GEO.box, '#2f2425', { x: side * (WALL + 0.5), y: WALL_H, z: -z - 1.5, sx: 1, sy: 1.1, sz: 1.5 });
    // A hazard band at the foot of the wall, between the buttresses.
    for (let z = 0; z < PERIOD; z += 1.5) {
      p.add(GEO.box, (z / 1.5) % 2 ? '#c8961e' : '#1e1a1a', { x: side * (WALL - 0.08), y: 0.2, z: -z - 0.75, sx: 0.1, sy: 1.2, sz: 1.5 });
    }
  }
  // Bunkers, tank traps and barbed wire in the strip between the road and the walls.
  for (const [side, z] of [[-1, -30], [1, -88]] as const) bunker(p, glow, side * (HALF + 5.5), z, side);
  for (let i = 0; i < 16; i++) {
    const side = sign(r);
    hedgehog(p, side * range(r, HALF + 2.2, WALL - 1.5), -range(r, 0, PERIOD), r() * 3);
  }
  // Posts for the concertina wire (the wire itself is a line, below).
  for (const side of [-1, 1]) {
    for (let z = 0; z < PERIOD; z += 6) p.add(GEO.box, '#3e342c', { x: side * (HALF + 1.5), z: -z, sx: 0.12, sy: 1.3, sz: 0.12 });
  }
  // Searchlight towers inside the walls, alternating sides.
  tower(p, glow, -(WALL - 2.5), -12);
  tower(p, glow, WALL - 2.5, -72);
  // The fortress beyond the walls: keeps, chimneys and masts with red lights.
  for (let i = 0; i < 10; i++) {
    const side = sign(r);
    const x = side * range(r, WALL + 10, WALL + 60);
    const z = -range(r, 0, PERIOD);
    const h = range(r, 18, 40);
    const w = range(r, 6, 14);
    if (i % 3 === 0) {
      p.add(GEO.cyl, '#2a2022', { x, z, sx: 3, sz: 3, sy: h * 1.3 }, 0.1);
      glow.add(GEO.cbox, '#ff2a1a', { x, y: h * 1.3 + 0.4, z, sx: 0.7, sy: 0.7, sz: 0.7 }, 0, 3);
    } else {
      p.add(GEO.box, '#2e2427', { x, z, sx: w, sy: h, sz: w }, 0.1);
      p.add(GEO.box, '#3a2c2e', { x, y: h, z, sx: w * 0.6, sy: 4, sz: w * 0.6 }, 0.1);
      glow.add(GEO.plane, '#ff8a40', { x, y: h * 0.7, z: z + w / 2 + 0.05, sx: w * 0.5, sy: 0.6 }, 0.2, 1.2);
    }
  }
  // Concertina wire along both sides of the road: a helix drawn as thin lines (cheap, and wire
  // is thin anyway). It repeats every turn, so it scrolls by the distance modulo one turn.
  const wire = new THREE.Group();
  const wireMat = new THREE.LineBasicMaterial({ color: '#45454c' });
  for (const side of [-1, 1]) {
    const coil = new THREE.Line(concertina(LENGTH + COIL_PITCH * 2, 0.55, COIL_PITCH), wireMat);
    coil.position.set(side * (HALF + 1.5), 0.6, NEAR_Z + COIL_PITCH);
    coil.frustumCulled = false;
    wire.add(coil);
  }
  const wireScroll = { scroll: (d: number) => (wire.position.z = d % COIL_PITCH) };
  group.add(wire);
  tiles.add(p, propMaterial(0.8, 0.1));
  tiles.add(glow, glowMaterial());
  group.add(tiles.group);

  return assemble(
    group,
    {
      sky: '#4e3a52',
      fogNear: 55,
      fogFar: 190,
      hemi: ['#c0aed6', '#241c22', 1.8],
      sun: { color: '#ff9a62', intensity: 1.8, position: [-24, 10, -20] },
      bloom: 0.7,
      exposure: 1.15,
      enemy: { armour: '#a81e1e', cloth: '#241818', glow: '#ff2a18' },
    },
    [road, yard, tiles, wireScroll],
  );
}

/** A concrete pillbox with a firing slit glowing faintly from inside. */
function bunker(p: Parts, glow: Parts, x: number, z: number, side: number): void {
  p.add(GEO.box, '#7a7672', { x, z, sx: 6, sy: 2.4, sz: 7 }, 0.04);
  p.add(GEO.dome, '#726e6a', { x, y: 2.3, z, sx: 6, sy: 1.6, sz: 7 });
  p.add(GEO.box, '#1a1414', { x: x - side * 3.02, y: 1.4, z, sx: 0.06, sy: 0.4, sz: 4 });
  glow.add(GEO.plane, '#ff5020', { x: x - side * 3.06, y: 1.6, z, ry: -side * Math.PI / 2, sx: 3.6, sy: 0.15 }, 0, 1.5);
  // Sandbags around it.
  for (let k = 0; k < 7; k++) p.add(GEO.ico, '#8c7a5a', { x: x - side * 3.8, y: 0.3, z: z - 3.6 + k * 1.2, sx: 1.2, sy: 0.6, sz: 0.9 }, 0.1);
}

/** A coil of barbed wire `len` long, of radius `radius`, one turn every `pitch` units. */
class Coil extends THREE.Curve<THREE.Vector3> {
  constructor(
    private len: number,
    private radius: number,
    private turns: number,
  ) {
    super();
  }

  override getPoint(t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const a = t * this.turns * Math.PI * 2;
    return out.set(Math.cos(a) * this.radius, Math.sin(a) * this.radius, -t * this.len);
  }
}

function concertina(len: number, radius: number, pitch: number): THREE.BufferGeometry {
  const turns = Math.round(len / pitch);
  return new THREE.BufferGeometry().setFromPoints(new Coil(turns * pitch, radius, turns).getPoints(turns * 10));
}

/** A Czech hedgehog: three crossed steel beams. */
function hedgehog(p: Parts, x: number, z: number, ry: number): void {
  for (let k = 0; k < 3; k++) {
    const a = ry + (k * Math.PI * 2) / 3;
    p.add(GEO.cbox, '#34302e', { x, y: 1, z, ry: a, rz: 0.95, sx: 0.25, sy: 2.8, sz: 0.25 });
  }
}

/** A lattice searchlight tower with a cabin and a bright lamp. */
function tower(p: Parts, glow: Parts, x: number, z: number): void {
  const h = 18;
  for (const dx of [-1.2, 1.2]) {
    for (const dz of [-1.2, 1.2]) {
      p.add(GEO.cbox, '#2a2224', beam({ x: x + dx * 1.4, y: 0, z: z + dz * 1.4 }, { x: x + dx, y: h, z: z + dz }, 0.25));
    }
  }
  for (let y = 3; y < h; y += 4) p.add(GEO.cbox, '#2a2224', { x, y, z, sx: 2.6, sy: 0.15, sz: 2.6 });
  p.add(GEO.box, '#3a2c2e', { x, y: h, z, sx: 3.6, sy: 2.4, sz: 3.6 });
  p.add(GEO.cone, '#2a2224', { x, y: h + 2.4, z, sx: 4.4, sz: 4.4, sy: 1.2 });
  glow.add(GEO.cyl, '#fff4d8', { x: x - Math.sign(x) * 1.9, y: h + 1.2, z, rz: Math.PI / 2, sx: 1.1, sz: 1.1, sy: 0.3 }, 0, 6);
  glow.add(GEO.cbox, '#ff2a1a', { x, y: h + 3.8, z, sx: 0.4, sy: 0.4, sz: 0.4 }, 0, 4);
}

function roadTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 18, (g, s, r) => {
    const px = s / LANE_WIDTH;
    // Cool grey concrete, so the dusk light doesn't turn the lane brown.
    g.fillStyle = '#7a7d82';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 160, ['#82858a', '#6f7277', '#898c90'], 12, 44, 0.3);
    blotches(g, s, r, 500, ['#62656a', '#969a9e'], 1, 2.5, 0.5);
    // Concrete slabs, 3 wide and 7 long, with dark joints.
    g.fillStyle = '#4e4c4a';
    for (let x = 0; x <= s; x += 3 * px) g.fillRect(x - 1.5, 0, 3, s);
    for (let y = 0; y < s; y += s / 2) g.fillRect(0, y - 1.5, s, 3);
    cracks(g, s, r, 10, 'rgba(60,56,54,0.6)', 1.5);
    blotches(g, s, r, 20, ['#4e4640'], 6, 20, 0.25);
    // Hazard stripes along both edges.
    for (const x0 of [0, s - 0.45 * px]) {
      // 16 stripes per repeat, so the pattern tiles without a seam.
      for (let k = 0; k < 16; k++) {
        g.fillStyle = k % 2 ? '#c89a26' : '#26221e';
        g.fillRect(x0, (k * s) / 16, 0.45 * px, s / 16);
      }
    }
    laneLines(g, s, s / 2, px, 'rgba(224,170,40,0.8)', 0.24);
  });
}

function yardTexture(): THREE.CanvasTexture {
  return canvasTexture(256, 19, (g, s, r: Rand) => {
    g.fillStyle = '#3c3a3e';
    g.fillRect(0, 0, s, s);
    blotches(g, s, r, 60, ['#363438', '#454248', '#302e32'], 8, 30, 0.5);
    blotches(g, s, r, 400, ['#28262a', '#5a565c'], 1, 3, 0.6);
  });
}
