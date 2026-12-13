import * as THREE from 'three';
import { format } from '../core/num';
import { rng } from '../core/rng';
import type { Input } from '../core/input';
import { apply } from '../game/ops';
import { Bullets } from '../render/bullets';
import { Crowd } from '../render/crowd';
import { GatePair, GatePanel } from '../render/gates';
import { trooperGeometry, trooperMaterial } from '../render/soldiers';
import { LANE_WIDTH } from '../render/world';

/*
 * A throwaway gameplay loop for the 3D style test: gates and hordes come at the squad until it
 * falls, then it starts over. It is not the real game logic (no levels, balance or boss); it
 * exists to judge the look and feel and to stress the renderer. The real logic will live in
 * src/game/ with fixed-step tests, and the real difficulty comes from the level generator.
 */

const MAX_UNITS = 20000;
const SPEED = 9;
const SPAWN_GAP = 34;
const START = 24;
// The squad's widest footprint: narrower than one gate panel, so a squad of any size can still
// steer and always passes through exactly one gate. Past this width it only grows deeper.
const SQUAD_WIDTH = 5.5;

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
  private muzzles = new THREE.Group();
  private squadLabel: HTMLElement;
  private status: HTMLElement;
  private banner: HTMLElement;
  private entities: Entity[] = [];
  private hordePool: Crowd[] = [];
  private random = rng(37);
  private spawnIndex = 0;
  private gateTimer = 0;
  private lastWidth = -1;
  private runStart = 0;
  private best = 0;
  private gatePassed = false;
  /** `?autopilot` in the URL: steer to the better gate by itself, to check a run is beatable. */
  private autopilot = new URLSearchParams(location.search).has('autopilot');

  constructor(
    private scene: THREE.Scene,
    private hud: HTMLElement,
  ) {
    const geo = trooperGeometry();
    this.squad = new Crowd(geo, trooperMaterial({ armour: '#c9d3e3', glow: '#45e0ff' }), MAX_UNITS, SQUAD_WIDTH, -1);
    this.bolts = new Bullets(MAX_UNITS, '#7fe9ff');
    this.muzzles.add(this.bolts.mesh);
    scene.add(this.squad.group, this.muzzles);

    const enemyMat = trooperMaterial({ armour: '#9a2c3a', glow: '#ff3a3a' });
    for (let i = 0; i < 3; i++) {
      const c = new Crowd(geo, enemyMat, MAX_UNITS, LANE_WIDTH - 1, 1);
      c.group.visible = false;
      scene.add(c.group);
      this.hordePool.push(c);
    }
    this.squadLabel = this.makeLabel('count squad');
    this.status = this.makeLabel('status');
    this.banner = this.makeLabel('banner');
    this.reset();
  }

  reset(): void {
    for (const e of [...this.entities]) this.remove(e);
    this.squadCount = START;
    this.spawnIndex = 0;
    this.random = rng(37);
    this.runStart = this.distance;
  }

  setSquad(n: number): void {
    this.squadCount = n;
  }

  step(dt: number, input: Input): void {
    // Steering: drag moves the squad by the dragged fraction of the lane, keys at a fixed speed.
    const half = Math.max(0, (LANE_WIDTH - this.squad.width) / 2 - 0.3);
    this.squadX += input.takeDrag() * LANE_WIDTH * 1.4 + input.keyAxis() * 12 * dt;
    if (this.autopilot) this.steerToBetterGate(dt);
    this.squadX = THREE.MathUtils.clamp(this.squadX, -half, half);

    const melee = this.entities.find((e): e is HordeEntity => e.kind === 'horde' && e.z >= -0.6);
    const speed = melee ? 0 : SPEED;
    this.distance += speed * dt;
    for (const e of this.entities) e.z += speed * dt;

    // Fire at the nearest thing ahead. Gates improve slowly, hordes thin out slowly: a big
    // horde still reaches the squad unless the squad is much bigger.
    const ahead = this.entities.filter((e) => e.z < 0).sort((a, b) => b.z - a.z)[0];
    if (ahead?.kind === 'gate' && -ahead.z < 40) {
      this.gateTimer += dt * Math.min(6, 1 + Math.log2(1 + this.squadCount) * 0.7);
      const panel = this.squadX < 0 ? ahead.pair.left : ahead.pair.right;
      while (this.gateTimer >= 1) {
        panel.hit(1);
        this.gateTimer -= 1;
      }
    }
    if (ahead?.kind === 'horde' && -ahead.z < 40) {
      ahead.count = Math.max(0, ahead.count - (2 + this.squadCount * 0.1) * dt);
    }
    this.bolts.setRange(ahead ? Math.min(-ahead.z, 60) : 60);

    if (melee) {
      // Units cancel out one for one, quickly but visibly.
      const k = Math.max(1, Math.ceil(Math.min(melee.count, this.squadCount) * dt * 2.5));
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
          this.gatePassed = true;
          this.remove(e);
        }
      } else if (e.count < 1) {
        this.remove(e);
      }
    }
    this.squadCount = Math.min(this.squadCount, 1e15);
    if (this.squadCount < 1) {
      const run = this.distance - this.runStart;
      this.best = Math.max(this.best, run);
      this.flash(`Squad lost at ${Math.round(run)} m`);
      this.reset();
    }

    const farthest = this.entities.reduce((m, e) => Math.min(m, e.z), 0);
    if (farthest > -150) this.spawn(farthest - SPAWN_GAP);
  }

  /** Moves the crowds and syncs the visuals with the state; called once per rendered frame. */
  sync(dt: number, camera: THREE.Camera): void {
    // New soldiers from a gate burst out where the squad crossed it.
    this.squad.show(this.squadCount, this.unitCap, this.squadX, this.gatePassed ? -0.4 : 0);
    this.gatePassed = false;
    this.squad.update(dt, this.squadX);
    this.muzzles.position.x = this.squadX;
    if (this.squad.width !== this.lastWidth) {
      this.lastWidth = this.squad.width;
      this.bolts.invalidate();
    }
    this.bolts.layout(Math.min(this.boltCap, this.squadCount), this.squad.width);
    this.place(this.squadLabel, new THREE.Vector3(this.squadX, 2.6, 0), camera, format(this.squadCount));
    for (const e of this.entities) {
      if (e.kind === 'gate') e.pair.group.position.z = e.z;
      else {
        e.crowd.group.position.z = e.z;
        e.crowd.show(e.count, this.unitCap);
        e.crowd.update(dt, 0);
        this.place(e.label, new THREE.Vector3(0, 2.6, e.z - e.crowd.depth / 2), camera, format(e.count));
      }
    }
    const run = Math.round(this.distance - this.runStart);
    this.status.textContent = `${run} m · best ${Math.round(Math.max(this.best, run))} m`;
  }

  private spawn(z: number): void {
    const i = this.spawnIndex++;
    if (i % 3 === 2) {
      const crowd = this.hordePool.find((c) => !c.group.visible);
      if (crowd) {
        crowd.group.visible = true;
        // Fire thins a horde by about 9 + 44% of the squad before contact, so this leaves a
        // fight that costs a good part of the squad but can be won.
        const count = this.share(0.7, 1.2, 8);
        this.entities.push({ kind: 'horde', z, count, crowd, label: this.makeLabel('count horde') });
        return;
      }
    }
    // One good gate and one bad gate per pair, sized to the squad, so there is always a way
    // through and always a way to get it wrong. Shooting can turn a small "−" gate around.
    const good = this.goodGate();
    const bad = this.badGate();
    const [left, right] = this.random() < 0.5 ? [good, bad] : [bad, good];
    const pair = new GatePair(left, right);
    this.scene.add(pair.group);
    this.entities.push({ kind: 'gate', z, pair });
  }

  private steerToBetterGate(dt: number): void {
    const gate = this.entities
      .filter((e): e is GateEntity => e.kind === 'gate' && e.z < 0)
      .sort((a, b) => b.z - a.z)[0];
    if (!gate) return;
    const { left, right } = gate.pair;
    const leftWins = apply(this.squadCount, left.op, left.value) >= apply(this.squadCount, right.op, right.value);
    const target = leftWins ? -LANE_WIDTH / 4 : LANE_WIDTH / 4;
    this.squadX += THREE.MathUtils.clamp(target - this.squadX, -12 * dt, 12 * dt);
  }

  private pick(lo: number, hi: number): number {
    return lo + Math.floor(this.random() * (hi - lo + 1));
  }

  /** A share of the squad, at least `min`. */
  private share(lo: number, hi: number, min: number): number {
    return Math.max(min, Math.round(this.squadCount * (lo + this.random() * (hi - lo))));
  }

  private goodGate(): GatePanel {
    const r = this.random();
    if (r < 0.3) return new GatePanel('x', this.pick(2, 3));
    return new GatePanel('+', this.share(0.3, 0.9, 6));
  }

  private badGate(): GatePanel {
    const r = this.random();
    if (r < 0.3) return new GatePanel('/', this.pick(2, 3));
    // Small ones can be shot positive before the squad reaches them; big ones can't.
    return new GatePanel('-', this.share(0.15, 0.6, 4));
  }

  private remove(e: Entity): void {
    this.entities = this.entities.filter((x) => x !== e);
    if (e.kind === 'gate') {
      this.scene.remove(e.pair.group);
      e.pair.dispose();
    } else {
      e.crowd.group.visible = false;
      e.crowd.clear();
      e.label.remove();
    }
  }

  private flash(text: string): void {
    this.banner.textContent = text;
    this.banner.classList.remove('show');
    void this.banner.offsetWidth; // Restart the CSS animation.
    this.banner.classList.add('show');
  }

  private makeLabel(className: string): HTMLElement {
    const el = document.createElement('div');
    el.className = className;
    this.hud.appendChild(el);
    return el;
  }

  private place(el: HTMLElement, at: THREE.Vector3, camera: THREE.Camera, text: string): void {
    const p = at.project(camera);
    el.style.display = p.z < 1 ? '' : 'none';
    el.style.transform = `translate(-50%, -100%) translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
    el.textContent = text;
  }
}
