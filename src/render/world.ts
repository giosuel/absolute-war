import * as THREE from 'three';

export const LANE_WIDTH = 14;
const LENGTH = 320;
const PROP_SPACING = 12;
// The scenery pattern repeats every PROP_PERIOD units, so scrolling can wrap without popping.
const PROP_PERIOD = PROP_SPACING * 5;

/**
 * The causeway the squad runs along: a dark armoured road with glowing edges, a grid plain on both
 * sides, and pylons that scroll past. The squad stays at z = 0 and the world moves towards it.
 */
export class World {
  readonly group = new THREE.Group();
  private road: THREE.Texture;
  private ground: THREE.Texture;
  private props = new THREE.Group();

  constructor() {
    this.road = roadTexture();
    this.road.wrapS = this.road.wrapT = THREE.RepeatWrapping;
    this.road.repeat.set(1, LENGTH / LANE_WIDTH);
    this.road.anisotropy = 8;
    const road = new THREE.Mesh(
      new THREE.PlaneGeometry(LANE_WIDTH, LENGTH),
      new THREE.MeshStandardMaterial({
        map: this.road,
        emissiveMap: this.road,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.6,
        roughness: 0.7,
        metalness: 0.4,
      }),
    );
    road.rotation.x = -Math.PI / 2;
    road.position.z = -LENGTH / 2 + 30;

    this.ground = gridTexture();
    this.ground.wrapS = this.ground.wrapT = THREE.RepeatWrapping;
    this.ground.repeat.set(30, 40);
    this.ground.anisotropy = 8;
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(240, LENGTH),
      new THREE.MeshStandardMaterial({
        map: this.ground,
        emissiveMap: this.ground,
        emissive: new THREE.Color('#ffffff'),
        emissiveIntensity: 0.5,
        roughness: 0.95,
      }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.6, -LENGTH / 2 + 30);

    // Raised kerbs along both edges.
    const kerbMat = new THREE.MeshStandardMaterial({ color: '#1b2233', metalness: 0.6, roughness: 0.4 });
    for (const side of [-1, 1]) {
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, LENGTH), kerbMat);
      kerb.position.set(side * (LANE_WIDTH / 2 + 0.3), -0.15, -LENGTH / 2 + 30);
      this.group.add(kerb);
    }

    this.buildProps();
    this.group.add(road, ground, this.props);
  }

  private buildProps(): void {
    // Pylons and towers along both sides; one instanced mesh each.
    const count = Math.ceil(LENGTH / PROP_SPACING) * 2;
    const pylon = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.7, 6, 0.7).translate(0, 3, 0),
      new THREE.MeshStandardMaterial({ color: '#2a3346', metalness: 0.7, roughness: 0.35 }),
      count,
    );
    const lamp = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.6, 0.18, 0.5).translate(0, 6, 0),
      new THREE.MeshBasicMaterial({ color: new THREE.Color('#5fe3ff').multiplyScalar(1.6) }),
      count,
    );
    const tower = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
      new THREE.MeshStandardMaterial({ color: '#141b29', metalness: 0.5, roughness: 0.6 }),
      count,
    );
    const m = new THREE.Matrix4();
    let i = 0;
    for (let z = 0; z < LENGTH; z += PROP_SPACING) {
      for (const side of [-1, 1]) {
        m.makeTranslation(side * (LANE_WIDTH / 2 + 1.6), -0.6, -z + 30);
        pylon.setMatrixAt(i, m);
        m.makeTranslation(side * (LANE_WIDTH / 2 + 1.2), -0.6, -z + 30);
        lamp.setMatrixAt(i, m);
        const k = (z / PROP_SPACING) % 5;
        const h = 5 + ((k * 7 + (side + 1) * 5) % 17);
        const w = 4 + ((k * 3) % 5);
        m.makeScale(w, h, w).setPosition(side * (LANE_WIDTH / 2 + 12 + ((k * 11 + side * 4) % 18)), -0.6, -z + 30);
        tower.setMatrixAt(i, m);
        i++;
      }
    }
    for (const mesh of [pylon, lamp, tower]) mesh.frustumCulled = false;
    this.props.add(pylon, lamp, tower);
  }

  /** Moves the scenery by the distance the squad has travelled. */
  scroll(distance: number): void {
    this.road.offset.y = distance / LANE_WIDTH;
    this.ground.offset.y = (distance * 40) / LENGTH;
    this.props.position.z = distance % PROP_PERIOD;
  }
}

function roadTexture(): THREE.CanvasTexture {
  const s = 512;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  g.fillStyle = '#121826';
  g.fillRect(0, 0, s, s);
  // Armour plates.
  g.strokeStyle = '#0a0e17';
  g.lineWidth = 4;
  for (let y = 0; y < s; y += 128) {
    for (let x = 0; x < s; x += 128) {
      g.fillStyle = (x + y) % 256 === 0 ? '#161d2d' : '#131a28';
      g.fillRect(x + 3, y + 3, 122, 122);
      g.strokeRect(x, y, 128, 128);
    }
  }
  // Glowing edge lines and a dashed centre line. Only these are bright enough to bloom.
  g.fillStyle = '#3fd8ff';
  g.fillRect(6, 0, 10, s);
  g.fillRect(s - 16, 0, 10, s);
  g.fillStyle = '#1d6f8a';
  for (let y = 0; y < s; y += 128) g.fillRect(s / 2 - 3, y + 20, 6, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function gridTexture(): THREE.CanvasTexture {
  const s = 128;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  g.fillStyle = '#070b15';
  g.fillRect(0, 0, s, s);
  g.strokeStyle = '#173a55';
  g.lineWidth = 2;
  g.strokeRect(0, 0, s, s);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
