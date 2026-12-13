import * as THREE from 'three';
import { format } from '../core/num';
import { rng } from '../core/rng';
import type { Input } from '../core/input';
import { apply, type Op } from '../game/ops';
import { Bullets } from '../render/bullets';
import { GatePair, GatePanel } from '../render/gates';
import { Crowd, trooperGeometry, trooperMaterial } from '../render/soldiers';
import { LANE_WIDTH } from '../render/world';

/*
 * A throwaway gameplay loop for the 3D style test: gates and hordes come at the squad forever.
 * It is not the real game logic (no levels, balance or boss); it exists to see the look and to
 * stress the renderer. The real logic will live in src/game/ with fixed-step tests.
 */

const MAX_UNITS = 20000;
const SPEED = 9;
const SPAWN_GAP = 34;
const START = 24;

interface GateEntity {
  kind: 'gate';
  z: number;
  pair: GatePair;
}
interface HordeEntity {
  kind: 'horde';
  z: number;
  count: number;
  crowd: Crowd;
  label: HTMLElement;
}
type Entity = GateEntity | HordeEntity;

export class Demo {
  squadCount = START;
  squadX = 0;
  distance = 0;
  unitCap = 800;
  boltCap = 300;

  readonly squad: Crowd;
  private bolts: Bullets;
  private squadLabel: HTMLElement;
  private entities: Entity[] = [];
  private hordePool: Crowd[] = [];
  private random = rng(37);
  private spawnIndex = 0;
  private gateTimer = 0;
  private lastWidth = -1;

  constructor(
    private scene: THREE.Scene,
    private hud: HTMLElement,
  ) {
    const geo = trooperGeometry();
    this.squad = new Crowd(geo, trooperMaterial({ armour: '#c9d3e3', glow: '#45e0ff' }), MAX_UNITS, LANE_WIDTH - 1, -1);
    this.bolts = new Bullets(MAX_UNITS, '#7fe9ff');
    this.squad.group.add(this.bolts.mesh);
    scene.add(this.squad.group);

    const enemyMat = trooperMaterial({ armour: '#9a2c3a', glow: '#ff3a3a' });
    for (let i = 0; i < 3; i++) {
      const c = new Crowd(geo, enemyMat, MAX_UNITS, LANE_WIDTH - 1, 1);
      c.group.visible = false;
      scene.add(c.group);
      this.hordePool.push(c);
    }
    this.squadLabel = this.makeLabel('squad');
    this.reset();
  }

  reset(): void {
    for (const e of this.entities) this.remove(e);
    this.entities = [];
    this.squadCount = START;
    this.spawnIndex = 0;
    this.random = rng(37);
  }

  setSquad(n: number): void {
    this.squadCount = n;
  }

  step(dt: number, input: Input): void {
    // Steering: drag moves the squad by the dragged fraction of the lane, keys at a fixed speed.
    const half = Math.max(0, (LANE_WIDTH - this.squad.width) / 2 - 0.3);
    this.squadX += input.takeDrag() * LANE_WIDTH * 1.4 + input.keyAxis() * 12 * dt;
    this.squadX = THREE.MathUtils.clamp(this.squadX, -half, half);

    const melee = this.entities.find((e): e is HordeEntity => e.kind === 'horde' && e.z >= -0.6);
    const speed = melee ? 0 : SPEED;
    this.distance += speed * dt;
    for (const e of this.entities) e.z += speed * dt;

    // Fire at the nearest thing ahead.
    const ahead = this.entities.filter((e) => e.z < 0).sort((a, b) => b.z - a.z)[0];
    if (ahead?.kind === 'gate' && -ahead.z < 42) {
      this.gateTimer += dt * Math.min(12, 2 + Math.log2(1 + this.squadCount));
      const panel = this.squadX < 0 ? ahead.pair.left : ahead.pair.right;
      while (this.gateTimer >= 1) {
        panel.hit(1);
        this.gateTimer -= 1;
      }
    }
    if (ahead?.kind === 'horde' && -ahead.z < 45) {
      ahead.count = Math.max(0, ahead.count - this.squadCount * 0.5 * dt);
    }
    this.bolts.setRange(ahead ? Math.min(-ahead.z, 60) : 60);

    if (melee) {
      // Units cancel out one for one, quickly but visibly.
      const k = Math.max(1, Math.ceil(Math.min(melee.count, this.squadCount) * dt * 3));
      const n = Math.min(k, melee.count, this.squadCount);
      melee.count -= n;
      this.squadCount -= n;
    }

    for (const e of [...this.entities]) {
      if (e.kind === 'gate') {
        e.pair.update(dt);
        if (e.z >= 0) {
          const p = this.squadX < 0 ? e.pair.left : e.pair.right;
          this.squadCount = apply(this.squadCount, p.op, p.value);
          this.remove(e);
        }
      } else if (e.count < 1) {
        this.remove(e);
      }
    }
    this.squadCount = Math.min(this.squadCount, 1e15);
    if (this.squadCount < 1) this.reset();

    const farthest = this.entities.reduce((m, e) => Math.min(m, e.z), 0);
    if (farthest > -150) this.spawn(farthest - SPAWN_GAP);
  }

  /** Syncs the visuals with the state; called once per rendered frame. */
  sync(camera: THREE.Camera): void {
    this.squad.group.position.x = this.squadX;
    this.squad.show(this.squadCount, this.unitCap);
    if (this.squad.width !== this.lastWidth) {
      this.lastWidth = this.squad.width;
      this.bolts.invalidate();
    }
    this.bolts.layout(Math.min(this.boltCap, this.squadCount), this.squad);
    this.place(this.squadLabel, new THREE.Vector3(this.squadX, 2.6, 0), camera, this.squadCount);
    for (const e of this.entities) {
      if (e.kind === 'gate') e.pair.group.position.z = e.z;
      else {
        e.crowd.group.position.z = e.z;
        e.crowd.show(e.count, this.unitCap);
        this.place(e.label, new THREE.Vector3(0, 2.6, e.z - e.crowd.depth / 2), camera, e.count);
      }
    }
  }

  private spawn(z: number): void {
    const i = this.spawnIndex++;
    if (i % 3 === 2) {
      const crowd = this.hordePool.find((c) => !c.group.visible);
      if (crowd) {
        crowd.group.visible = true;
        const count = Math.max(5, Math.round(this.squadCount * (0.6 + this.random() * 0.8)));
        this.entities.push({ kind: 'horde', z, count, crowd, label: this.makeLabel('horde') });
        return;
      }
    }
    const pair = new GatePair(this.randomGate(), this.randomGate());
    this.scene.add(pair.group);
    this.entities.push({ kind: 'gate', z, pair });
  }

  private randomGate(): GatePanel {
    const r = this.random();
    const pick = (lo: number, hi: number) => lo + Math.floor(this.random() * (hi - lo + 1));
    let op: Op = '+';
    let value = pick(5, 30);
    if (r < 0.3) [op, value] = ['-', pick(5, 25)];
    else if (r < 0.5) [op, value] = ['x', pick(2, 4)];
    else if (r < 0.62) [op, value] = ['/', pick(2, 3)];
    return new GatePanel(op, value);
  }

  private remove(e: Entity): void {
    this.entities = this.entities.filter((x) => x !== e);
    if (e.kind === 'gate') {
      this.scene.remove(e.pair.group);
      e.pair.dispose();
    } else {
      e.crowd.group.visible = false;
      e.crowd.show(0, 0);
      e.label.remove();
    }
  }

  private makeLabel(kind: string): HTMLElement {
    const el = document.createElement('div');
    el.className = `count ${kind}`;
    this.hud.appendChild(el);
    return el;
  }

  private place(el: HTMLElement, at: THREE.Vector3, camera: THREE.Camera, count: number): void {
    const p = at.project(camera);
    el.style.display = p.z < 1 ? '' : 'none';
    el.style.transform = `translate(-50%, -100%) translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
    el.textContent = format(count);
  }
}
