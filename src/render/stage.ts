import * as THREE from 'three';
import * as B from '../game/balance';
import type { Level } from '../game/level';
import { footprint, type GameEvent, type GameState, type RHorde, type RObject, type Adds } from '../game/sim';
import { format } from '../core/num';
import { Bullets } from './bullets';
import { Crowd, drawnCount } from './crowd';
import { ADDS, DANGER, Decals, SAFE, type Decal } from './decals';
import { Effects } from './effects';
import { GatePairView } from './gates';
import { BarrelView, MinesView, TurretView, WallView, type ObjectView } from './objects';
import type { Renderer } from './renderer';
import { UNIFORMS } from './soldiers';
import { troops } from './vat';
import { MAP_BUILDERS } from './maps';
import type { MapScene } from './maps/types';
import { buildBoss } from './bosses';
import type { BossModel } from './bosses/types';

/*
 * Draws a running game: the map, the squad, the obstacles, the boss, warnings and effects. It
 * only reads the simulation state; the app feeds it the state and the events once per frame.
 */

const MAX_UNITS = 6000;

const VIEW_AHEAD = 175;
const ENEMY_FAR_FROM = 40;
/** Enemy crowds further up the road than this always use the coarse model. */
const ENEMY_NEAR_Z = 30;
const VIEW_BEHIND = 18;

export interface StageOptions {
  /** Most soldiers drawn for the squad. */
  unitCap: number;
  /** Most enemy soldiers drawn at once, shared by every enemy crowd on screen. */
  enemyCap: number;
  boltCap: number;
  reducedMotion: boolean;
}

type View = ObjectView | GatePairView;

/** Which side of the boss an attack's band lies on, so its model aims there. */
function sideOf(a: { x0: number; x1: number; inverted?: boolean } | undefined, cx: number): -1 | 0 | 1 {
  if (!a || a.inverted) return 0;
  const c = (a.x0 + a.x1) / 2 - cx;
  return c > 1 ? 1 : c < -1 ? -1 : 0;
}

export class Stage {
  private group = new THREE.Group();
  private map: MapScene | null = null;
  private enemyLook = troops().enemy;
  private squadMat = troops().squad.material(UNIFORMS[0]);
  private enemyMat: THREE.Material | null = null;
  readonly squad: Crowd;
  private bolts = new Bullets(MAX_UNITS, '#9feeff');
  private muzzles = new THREE.Group();
  private decals = new Decals();
  readonly effects = new Effects();
  private views = new Map<RObject, View>();
  private hordes = new Map<RHorde | Adds, Crowd>();
  private shown: { c: Crowd; n: number; cx: number; z: number }[] = [];
  private pool: Crowd[] = [];
  private labels = new Map<object, HTMLElement>();
  private boss: BossModel | null = null;
  private bossHp = 0;
  private sinceHit = 9;
  private flashes: { x0: number; x1: number; until: number; kind: number }[] = [];
  private lastDist = 0;
  private spawnFrom: [number, number] | null = null;
  private time = 0;

  constructor(
    private renderer: Renderer,
    private hud: HTMLElement,
    public options: StageOptions,
  ) {
    this.squad = new Crowd(troops().squad.geometry, this.squadMat, MAX_UNITS, B.SQUAD_MAX_WIDTH, -1);
    this.muzzles.add(this.bolts.mesh);
    this.group.add(this.squad.group, this.muzzles, this.decals.mesh, this.effects.mesh);
    renderer.scene.add(this.group);
  }

  load(level: Level): void {
    this.unload();
    this.map = MAP_BUILDERS[level.map]();
    this.renderer.applyMap(this.map);
    this.renderer.scene.add(this.map.group);
    // The soldier models may have arrived since the last level.
    const look = troops();
    this.enemyLook = look.enemy;
    this.enemyMat = look.enemy.material({ cloth: '#2a2626', ...this.map.enemy });
    this.squadMat.dispose();
    this.squadMat = look.squad.material(UNIFORMS[level.map] ?? UNIFORMS[0]);
    this.squad.setGeometry(look.squad.geometry, look.squad.far);
    this.squad.mesh.material = this.squadMat;
    this.pool = [];
    this.squad.clear();
    this.lastDist = 0;
    this.time = 0;
    this.effects.reduced = this.options.reducedMotion;
  }

  unload(): void {
    for (const v of this.views.values()) {
      this.group.remove(v.group);
      v.dispose();
    }
    this.views.clear();
    for (const c of this.hordes.values()) this.release(c);
    this.hordes.clear();
    for (const c of this.pool) this.group.remove(c.group);
    this.pool = [];
    for (const el of this.labels.values()) el.remove();
    this.labels.clear();
    if (this.boss) {
      this.group.remove(this.boss.group);
      this.boss.dispose();
      this.boss = null;
    }
    if (this.map) {
      this.renderer.scene.remove(this.map.group);
      this.map.dispose();
      this.map = null;
    }
    this.enemyMat?.dispose();
    this.enemyMat = null;
    this.decals.set([]);
    this.flashes = [];
  }

  /** Reacts to simulation events with effects. */
  handle(e: GameEvent, g: GameState): void {
    switch (e.type) {
      case 'gate':
        this.spawnFrom = [g.squad.x, -0.5];
        this.effects.burst(g.squad.x, 1.5, -0.5, 16, e.good ? '#5fd8ff' : '#ff5060', 6, 0.25);
        break;
      case 'explode':
        this.effects.explosion(e.x, -(e.d - g.dist), 1.2);
        this.renderer.shake = Math.max(this.renderer.shake, 0.6);
        break;
      case 'loss':
        this.effects.strike(Math.max(e.x0, -B.LANE_HALF), Math.min(e.x1, B.LANE_HALF), 1);
        this.renderer.shake = Math.max(this.renderer.shake, 0.5);
        break;
      case 'strike':
        this.flashes.push({ x0: e.x0, x1: e.x1, until: this.time + 0.3, kind: DANGER });
        this.effects.strike(Math.max(e.x0, -B.LANE_HALF), Math.min(e.x1, B.LANE_HALF), 1, '#ffb070');
        break;
      case 'opened':
        if (e.what === 'wall') {
          // The wall shatters: shards across its whole lane.
          const z = -(e.d - g.dist);
          for (let k = -2; k <= 2; k++) this.effects.burst(e.x + k * 1.1, 1.8, z, 14, k % 2 ? '#ffc23a' : '#9feeff', 9, 0.3);
        } else this.effects.burst(e.x, 1.5, -(e.d - g.dist), 30, '#ffc23a', 8, 0.3);
        break;
      case 'boss':
        if (e.what === 'appear' && g.boss) {
          this.boss = buildBoss(g.boss.spec);
          this.group.add(this.boss.group);
          this.bossHp = g.boss.hp;
        }
        if (e.what === 'part' && e.detail) this.boss?.partDestroyed(e.detail);
        if (e.what === 'down' && this.boss) {
          const z = -(g.boss?.ahead ?? 20);
          for (let i = 0; i < 4; i++) this.effects.explosion((Math.random() - 0.5) * 8, z + (Math.random() - 0.5) * 3, 1.6);
          this.renderer.shake = 1.2;
        }
        if (e.what === 'phase') this.renderer.shake = Math.max(this.renderer.shake, 0.4);
        break;
      default:
        break;
    }
  }

  frame(g: GameState, dt: number): void {
    this.time += dt;
    const scroll = g.dist - this.lastDist;
    this.lastDist = g.dist;
    this.map?.scroll(g.dist);
    this.map?.update?.(this.time);

    // The squad.
    const from = this.spawnFrom ?? [g.squad.x, 0];
    this.squad.show(g.squad.n, this.options.unitCap, from[0], from[1]);
    this.spawnFrom = null;
    this.squad.update(dt, g.squad.x);
    this.muzzles.position.x = g.squad.x;
    this.bolts.layout(Math.min(this.options.boltCap, Math.ceil(g.squad.n)), footprint(g.squad.n));
    this.bolts.setRange(this.fireRange(g));
    this.label(this.squad, 'count squad', new THREE.Vector3(g.squad.x, 2.7, 0), g.squad.n > 0 ? format(g.squad.n) : '');

    this.syncObjects(g, dt);
    this.syncBoss(g, dt);
    this.drawEnemies(dt);
    this.syncDecals(g);
    this.effects.update(dt, scroll);
  }

  private fireRange(g: GameState): number {
    let r = B.FIRE_RANGE;
    for (const o of g.objects) {
      if (o.done) continue;
      const ahead = o.d - g.dist;
      if (ahead >= 0 && ahead < r && o.kind !== 'artillery' && o.kind !== 'turret') r = ahead;
    }
    if (g.boss && !g.boss.dead) r = Math.min(r, g.boss.ahead);
    return Math.max(1, r);
  }

  private syncObjects(g: GameState, dt: number): void {
    // Only the stream group closest ahead shows its count: a column of badges is just noise.
    let lead: RObject | null = null;
    for (const o of g.objects) {
      if (o.kind === 'horde' && o.speed > 0 && !o.done && o.count >= 1 && o.d >= g.dist - 1 && (!lead || o.d < lead.d)) lead = o;
    }
    for (const o of g.objects) {
      const z = -(o.d - g.dist);
      const far = o.kind === 'mines' ? z - o.length : z;
      const inView = z > -VIEW_AHEAD && far < VIEW_BEHIND;
      if (o.kind === 'horde') {
        this.syncHorde(o, z, inView && o.count >= 1, (o.x0 + o.x1) / 2, o.x1 - o.x0, o.speed === 0 || o === lead || o === g.melee);
        continue;
      }
      if (o.kind === 'artillery') continue;
      let v = this.views.get(o);
      if (!inView) {
        if (v) {
          this.group.remove(v.group);
          v.dispose();
          this.views.delete(o);
        }
        continue;
      }
      if (!v) {
        v = this.makeView(o);
        this.views.set(o, v);
        this.group.add(v.group);
      }
      v.group.position.z = z;
      v.update(dt);
      // Gates fade out once passed.
      if (o.kind === 'gates' && o.done) v.group.visible = z < 2;
    }
  }

  private makeView(o: RObject): View {
    switch (o.kind) {
      case 'gates':
        return new GatePairView(o.left, o.right);
      case 'barrel':
        return new BarrelView(o);
      case 'wall':
        return new WallView(o);
      case 'mines':
        return new MinesView(o);
      case 'turret':
        return new TurretView(o);
      default:
        throw new Error(`no view for ${o.kind}`);
    }
  }

  private syncHorde(key: RHorde | Adds, z: number, show: boolean, cx: number, width: number, labelled = true): void {
    let c = this.hordes.get(key);
    if (!show) {
      if (c) {
        this.release(c);
        this.hordes.delete(key);
      }
      this.unlabel(key);
      return;
    }
    if (!c) {
      c = this.pool.pop() ?? this.newEnemyCrowd();
      c.clear();
      c.maxWidth = Math.max(1, Math.min(13, width - 0.6));
      c.group.visible = true;
      this.hordes.set(key, c);
    }
    c.group.position.set(0, 0, z);
    this.shown.push({ c, n: key.count, cx, z });
    if (labelled) this.label(key, 'count horde', new THREE.Vector3(cx, 2.7, z - Math.min(c.depth, 8) / 2), format(key.count));
    else this.unlabel(key);
  }

  /**
   * Shares the enemy budget among the crowds shown this frame, in proportion to what each would
   * draw on its own: a long stream of groups mustn't multiply the soldiers on screen.
   */
  private drawEnemies(dt: number): void {
    let want = 0;
    for (const s of this.shown) want += drawnCount(s.n);
    const k = Math.min(1, this.options.enemyCap / Math.max(1, want));
    for (const s of this.shown) {
      // Only small groups close to the squad get the detailed model.
      s.c.farFrom = s.z > -ENEMY_NEAR_Z ? ENEMY_FAR_FROM : 0;
      s.c.show(s.n, Math.max(Math.min(3, drawnCount(s.n)), Math.floor(drawnCount(s.n) * k)), s.cx, 0);
      s.c.update(dt, s.cx);
    }
    this.shown.length = 0;
  }

  /** Soldiers and their triangles drawn last frame, for performance checks. */
  stats(): { squad: number; enemies: number; triangles: number } {
    const tris = (c: Crowd) => {
      const geo = c.mesh.geometry;
      const all = geo.index ? geo.index.count : geo.attributes.position.count;
      return (c.mesh.count * Math.min(all, geo.drawRange.count)) / 3;
    };
    let enemies = 0;
    let triangles = tris(this.squad);
    for (const c of this.hordes.values()) {
      enemies += c.mesh.count;
      triangles += tris(c);
    }
    return { squad: this.squad.mesh.count, enemies, triangles: Math.round(triangles) };
  }

  private newEnemyCrowd(): Crowd {
    const c = new Crowd(this.enemyLook.geometry, this.enemyMat!, MAX_UNITS, 13, 1);
    c.setGeometry(this.enemyLook.geometry, this.enemyLook.far);
    this.group.add(c.group);
    return c;
  }

  private release(c: Crowd): void {
    c.clear();
    c.group.visible = false;
    this.pool.push(c);
  }

  private syncBoss(g: GameState, dt: number): void {
    const b = g.boss;
    if (!b || !this.boss) {
      return;
    }
    this.boss.group.position.set(b.cx, 0, -b.ahead);
    if (b.hp < this.bossHp - 1e-9) this.sinceHit = 0;
    else this.sinceHit += dt;
    this.bossHp = b.hp;
    const exposed = new Set(b.parts.filter((p) => p.spec.exposedBy && p.exposedUntil > b.t).map((p) => p.spec.id));
    this.boss.update(b.t, {
      hp: b.hp / b.maxHp,
      phase: b.phase,
      exposed,
      attacking: b.attacks[0]?.pattern ?? null,
      side: sideOf(b.attacks[0], b.cx),
      charging: b.charging,
      contact: b.contact,
      dead: b.dead,
      sinceHit: this.sinceHit,
    });
    // Adds are hordes running down a band.
    const live = new Set(b.adds);
    for (const key of [...this.hordes.keys()]) {
      if (!('ahead' in key) || live.has(key)) continue;
      this.syncHorde(key, 0, false, 0, 1);
    }
    for (const a of b.adds) this.syncHorde(a, -a.ahead, true, (a.x0 + a.x1) / 2, a.x1 - a.x0);
  }

  private syncDecals(g: GameState): void {
    const out: Decal[] = [];
    // Squad-zone decals cover the squad's whole depth.
    const near = 2 + Math.min(this.squad.depth, 12);
    const farZ = -5;
    for (const o of g.objects) {
      if (o.kind !== 'artillery' || o.done) continue;
      const ahead = o.d - g.dist;
      if (ahead > B.ARTILLERY_WARNING + 12) continue;
      const fill = 1 - Math.max(0, ahead) / B.ARTILLERY_WARNING;
      out.push({ x0: o.x0, x1: o.x1, z0: -ahead + 3, z1: -ahead - 3, fill: Math.min(1, fill), kind: DANGER });
    }
    const b = g.boss;
    if (b && !b.dead) {
      for (const a of b.attacks) {
        if (b.t < a.warnAt) continue;
        const fill = a.landed ? 1 : (b.t - a.warnAt) / Math.max(0.01, a.landsAt - a.warnAt);
        const isAdds = b.spec.patterns.find((p) => p.id === a.pattern)?.type === 'adds';
        if (a.inverted) {
          out.push({ x0: a.x0, x1: a.x1, z0: near, z1: farZ, fill: 0, kind: SAFE });
          out.push({ x0: -B.LANE_HALF, x1: a.x0, z0: near, z1: farZ, fill, kind: DANGER });
          out.push({ x0: a.x1, x1: B.LANE_HALF, z0: near, z1: farZ, fill, kind: DANGER });
        } else {
          out.push({ x0: Math.max(-B.LANE_HALF, a.x0), x1: Math.min(B.LANE_HALF, a.x1), z0: near, z1: farZ, fill, kind: isAdds ? ADDS : DANGER });
        }
      }
    }
    this.flashes = this.flashes.filter((f) => f.until > this.time);
    for (const f of this.flashes) {
      out.push({ x0: Math.max(-B.LANE_HALF, f.x0), x1: Math.min(B.LANE_HALF, f.x1), z0: near, z1: farZ, fill: 1 + (f.until - this.time) / 0.3, kind: f.kind });
    }
    this.decals.set(out);
  }

  private label(key: object, className: string, at: THREE.Vector3, text: string): void {
    let el = this.labels.get(key);
    if (!el) {
      el = document.createElement('div');
      el.className = className;
      this.hud.appendChild(el);
      this.labels.set(key, el);
    }
    const p = at.project(this.renderer.camera);
    const visible = text !== '' && p.z < 1 && p.y > -1.2 && p.y < 1.2;
    el.style.display = visible ? '' : 'none';
    if (!visible) return;
    el.style.transform = `translate(-50%, -100%) translate(${((p.x + 1) / 2) * innerWidth}px, ${((1 - p.y) / 2) * innerHeight}px)`;
    if (el.textContent !== text) el.textContent = text;
  }

  private unlabel(key: object): void {
    const el = this.labels.get(key);
    if (el) {
      el.remove();
      this.labels.delete(key);
    }
  }

  /** How deep the squad's crowd is, for the camera. */
  get crowdDepth(): number {
    return this.squad.depth;
  }
}
