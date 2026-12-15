import * as THREE from 'three';
import { LANE_HALF } from '../game/balance';
import type { RBarrel, RMines, RTurret, RWall } from '../game/sim';
import { rewardText } from '../game/sim';
import { TextLabel } from './label';
import { clock } from './soldiers';

/*
 * Views of the hazards and pickups on the road. Each view reads its simulation object every frame;
 * the stage places it along the road and disposes of it once it's behind the camera.
 */

export interface ObjectView {
  group: THREE.Group;
  update(dt: number): void;
  dispose(): void;
}

const glow = (hex: string, k = 2.5) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k) });

function disposeGroup(g: THREE.Object3D): void {
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      const m = o.material as THREE.Material | THREE.Material[];
      (Array.isArray(m) ? m : [m]).forEach((x) => x.dispose());
    }
  });
}

/** A bar that empties as hits land: a dark back plate and a coloured fill. */
class Progress {
  readonly group = new THREE.Group();
  private fill: THREE.Mesh;
  constructor(width: number, color: string) {
    const back = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.28), new THREE.MeshBasicMaterial({ color: '#111', transparent: true, opacity: 0.7, depthWrite: false }));
    this.fill = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.2), new THREE.MeshBasicMaterial({ color, toneMapped: false, depthWrite: false, transparent: true }));
    this.fill.position.z = 0.01;
    this.group.add(back, this.fill);
    this.width = width;
  }
  private width: number;
  set(share: number): void {
    const s = Math.max(0.0001, Math.min(1, share));
    this.fill.scale.x = s;
    this.fill.position.x = (-this.width * (1 - s)) / 2;
  }
}

export class BarrelView implements ObjectView {
  readonly group = new THREE.Group();
  private label = new TextLabel(1.8, 0.9);
  constructor(private o: RBarrel) {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 1.3, 14), new THREE.MeshStandardMaterial({ color: '#b3261e', metalness: 0.4, roughness: 0.5 }));
    body.position.y = 0.65;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.16, 14), new THREE.MeshStandardMaterial({ color: '#f2c230' }));
    band.position.y = 0.85;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 10), glow('#ff8a2a'));
    cap.position.y = 1.32;
    this.label.mesh.position.set(0, 2.2, 0);
    this.group.add(body, band, cap, this.label.mesh);
    this.group.position.x = o.x;
  }
  update(): void {
    this.group.visible = !this.o.exploded;
    this.label.set(String(Math.max(0, Math.ceil(this.o.hp))), '#ffd9a0', 72);
  }
  dispose(): void {
    this.label.dispose();
    disposeGroup(this.group);
  }
}

/**
 * An upgrade wall across a side lane: a barrier with a hit counter and a progress bar, and the
 * reward written above it. It bursts apart when it breaks.
 */
export class WallView implements ObjectView {
  readonly group = new THREE.Group();
  private wall = new THREE.Group();
  private label = new TextLabel(3, 1.2);
  private reward = new TextLabel(5, 1.5);
  private bar: Progress;
  private core: THREE.Mesh;
  constructor(private o: RWall) {
    const w = o.x1 - o.x0 - 0.4;
    const power = o.reward.kind === 'tier' || o.reward.kind === 'weapon';
    const tint = power ? '#ffb12a' : '#38d6ff';
    const steel = new THREE.MeshStandardMaterial({ color: '#3d434c', metalness: 0.75, roughness: 0.4 });
    // Two pylons and an energy pane between them, with a steel base.
    for (const x of [-w / 2, w / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.5, 3.2, 0.7), steel);
      post.position.set(x, 1.6, 0);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.16, 0.76), glow(tint, 2));
      cap.position.set(x, 3.25, 0);
      this.wall.add(post, cap);
    }
    const base = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, 0.9), steel);
    base.position.y = 0.25;
    const stripes = new THREE.Mesh(new THREE.BoxGeometry(w + 0.02, 0.14, 0.92), new THREE.MeshStandardMaterial({ color: '#e0b11a', roughness: 0.6 }));
    stripes.position.y = 0.42;
    this.core = new THREE.Mesh(
      new THREE.BoxGeometry(w - 0.5, 2.5, 0.25),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(tint).multiplyScalar(0.9), transparent: true, opacity: 0.55, depthWrite: false }),
    );
    this.core.position.y = 1.75;
    this.wall.add(base, stripes, this.core);
    this.bar = new Progress(w * 0.8, tint);
    this.bar.group.position.set(0, 3.65, 0.45);
    this.label.mesh.position.set(0, 1.75, 0.3);
    this.reward.mesh.position.set(0, 4.6, 0.45);
    this.wall.add(this.bar.group, this.label.mesh, this.reward.mesh);
    this.group.add(this.wall);
    this.group.position.x = (o.x0 + o.x1) / 2;
    this.reward.set(rewardText(o.reward), power ? '#ffe08a' : '#c9f4ff', 80);
  }
  update(): void {
    const o = this.o;
    this.group.visible = !o.broken;
    if (o.broken) return;
    this.label.set(String(Math.max(0, Math.ceil(o.hp))), '#ffffff', 96);
    this.bar.set(o.hp / o.hits);
    (this.core.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.15 * Math.sin(clock.value * 4);
  }
  dispose(): void {
    this.label.dispose();
    this.reward.dispose();
    disposeGroup(this.group);
  }
}

export class MinesView implements ObjectView {
  readonly group = new THREE.Group();
  private mines: THREE.InstancedMesh;
  private sign = new TextLabel(3, 1);
  private zone: THREE.Mesh;
  constructor(private o: RMines) {
    // Mines are scattered over the zone; they show once the zone has been shot at.
    const n = 14;
    this.mines = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.32, 0.14, 10), glow('#ff3a2a', 2), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = Math.sin(i * 91.7 + o.d) * 43758.5;
      const b = Math.sin(i * 37.3 + o.d) * 12345.6;
      const fx = a - Math.floor(a);
      const fz = b - Math.floor(b);
      m.makeTranslation(o.x0 + 0.4 + fx * (o.x1 - o.x0 - 0.8), 0.08, -fz * o.length);
      this.mines.setMatrixAt(i, m);
    }
    this.zone = new THREE.Mesh(
      new THREE.PlaneGeometry(o.x1 - o.x0, o.length),
      new THREE.MeshBasicMaterial({ color: '#ff5030', transparent: true, opacity: 0.12, depthWrite: false }),
    );
    this.zone.rotation.x = -Math.PI / 2;
    this.zone.position.set((o.x0 + o.x1) / 2, 0.03, -o.length / 2);
    this.sign.mesh.position.set((o.x0 + o.x1) / 2, 1.2, 0.3);
    this.group.add(this.zone, this.mines, this.sign.mesh);
  }
  update(): void {
    const o = this.o;
    const cleared = o.hp <= 0;
    this.mines.visible = !cleared && o.hp < o.hits;
    (this.mines.material as THREE.MeshBasicMaterial).opacity = 1;
    this.zone.visible = !cleared;
    this.sign.mesh.visible = !cleared;
    this.sign.set('MINES ' + Math.max(0, Math.ceil(o.hp)), '#ffb3a0', 70);
  }
  dispose(): void {
    this.sign.dispose();
    disposeGroup(this.group);
  }
}

export class TurretView implements ObjectView {
  readonly group = new THREE.Group();
  private head = new THREE.Group();
  private flash: THREE.Mesh;
  private label = new TextLabel(1.8, 0.9);
  private down = 0;
  constructor(private o: RTurret) {
    const steel = new THREE.MeshStandardMaterial({ color: '#3b3f46', metalness: 0.7, roughness: 0.4 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.1, 2.6, 8), steel);
    base.position.y = 1.3;
    const housing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 1.3), steel);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 1.8, 6), steel);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 1;
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(0.25, 6, 4), glow('#ffb347', 4));
    this.flash.position.z = 1.95;
    const eye = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.15, 0.05), glow('#ff3a2a', 3));
    eye.position.set(0, 0.15, 0.66);
    this.head.add(housing, barrel, this.flash, eye);
    this.head.position.y = 3;
    this.label.mesh.position.set(0, 4.3, 0);
    this.group.add(base, this.head, this.label.mesh);
    this.group.position.x = o.side * (LANE_HALF + 1.4);
  }
  update(dt: number): void {
    const alive = this.o.hp > 0;
    if (!alive) {
      this.down = Math.min(1, this.down + dt * 1.5);
      this.group.rotation.z = -this.o.side * this.down * 1.3;
      this.label.mesh.visible = false;
      this.flash.visible = false;
      return;
    }
    // Aim at the squad (the stage puts it at the origin).
    const p = this.group.position;
    this.head.rotation.y = Math.atan2(-p.x, -p.z) ;
    this.flash.visible = Math.sin(clock.value * 40) > 0.3 && p.z > -45 && p.z < 0;
    this.label.set(String(Math.ceil(this.o.hp)), '#ffb3a0', 80);
  }
  dispose(): void {
    this.label.dispose();
    disposeGroup(this.group);
  }
}
