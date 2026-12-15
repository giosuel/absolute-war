/*
 * Development preview for maps and boss models, not part of the game.
 *   /preview.html?map=2            map 2 (0-based) scrolling, with a squad for scale
 *   /preview.html?map=2&boss=quarrymaster
 *                                  the same with a boss model in front, cycling its attacks
 *   &still                         freeze the scroll (for screenshots); &t=12 sets the time
 *   &orbit                         camera circles the boss instead of following the squad
 *   &n=60 &enemies=40              squad size, and a horde of that many enemies ahead
 *   &close                         a close-up of the squad; &cam=x,y,z,tx,ty,tz any camera
 *   &classic                       the built-in trooper instead of the soldier models
 * window.__ready is set once the first frame has rendered.
 */
import * as THREE from 'three';
import { bossFor } from './game/bosses';
import { Renderer } from './render/renderer';
import { Crowd } from './render/crowd';
import { clock, UNIFORMS } from './render/soldiers';
import { loadTroops, troops } from './render/vat';
import { MAP_BUILDERS } from './render/maps';
import { buildBoss } from './render/bosses';
import type { BossView } from './render/bosses/types';

const q = new URLSearchParams(location.search);
const mapIndex = Number(q.get('map') ?? 0);
const bossId = q.get('boss');
const still = q.has('still');
const orbit = q.has('orbit');
const t0 = Number(q.get('t') ?? 0);

const renderer = new Renderer(document.querySelector('#game') as HTMLCanvasElement);
const map = MAP_BUILDERS[mapIndex]();
renderer.applyMap(map);
renderer.scene.add(map.group);

if (!q.has('classic')) await loadTroops();
const look = troops();
const count = Number(q.get('n') ?? 60);
const squad = new Crowd(look.squad.geometry, look.squad.material(UNIFORMS[mapIndex] ?? UNIFORMS[0]), 6000, 5.5, -1);
// At most 1100 drawn, like the game on high quality.
squad.setGeometry(look.squad.geometry, look.squad.far);
squad.show(count, 1100, 0, 0);
renderer.scene.add(squad.group);
const enemyCount = Number(q.get('enemies') ?? 0);
const horde = new Crowd(look.enemy.geometry, look.enemy.material({ cloth: '#2a2626', ...map.enemy }), 6000, 13, 1);
horde.group.position.z = -9;
horde.setGeometry(look.enemy.geometry, look.enemy.far);
horde.show(enemyCount, 1100, 0, 0);
renderer.scene.add(horde.group);

let boss: ReturnType<typeof buildBoss> | null = null;
let spec: ReturnType<typeof bossFor> | null = null;
if (bossId) {
  for (let m = 0; m < 6 && !spec; m++) {
    for (const lvl of [0, 6, 9]) {
      const s = bossFor(m, lvl, 1000);
      if (s.id === bossId) spec = bossFor(m, lvl === 0 ? 6 : lvl, 1000);
    }
  }
  if (spec) {
    boss = buildBoss(spec);
    boss.group.position.z = spec.kind === 'map' ? -28 : -22;
    renderer.scene.add(boss.group);
  }
}

let last = performance.now();
let time = t0;
function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!still) time += dt;
  clock.value = time;
  map.scroll(time * 9);
  map.update?.(time);
  squad.update(dt, 0);
  horde.update(dt, 0);
  if (boss && spec) {
    const ids = spec.patterns.map((p) => p.id);
    const k = Math.floor(time / 2.5);
    const view: BossView = {
      hp: 1 - ((time / 40) % 1),
      phase: Math.floor(((time / 40) % 1) * spec.phases.length),
      exposed: new Set(spec.parts.filter((p) => p.exposedBy && k % 2 === 1).map((p) => p.id)),
      attacking: ids.length ? ids[k % ids.length] : null,
      side: k % 2 ? 1 : -1,
      charging: false,
      contact: false,
      dead: false,
      sinceHit: (time * 4) % 1,
    };
    boss.update(time, view);
  }
  if (orbit && boss) {
    const a = time * 0.4;
    const z = boss.group.position.z;
    renderer.camera.position.set(Math.sin(a) * 22, 9, z + Math.cos(a) * 22);
    renderer.camera.lookAt(0, 3, z);
  } else if (q.has('close') || q.has('cam')) {
    // &cam=x,y,z,tx,ty,tz places the camera freely.
    const c = (q.get('cam') ?? '2.6,3.2,7.5,0,0.9,1.2').split(',').map(Number);
    renderer.camera.position.set(c[0], c[1], c[2]);
    renderer.camera.lookAt(c[3], c[4], c[5]);
  } else {
    renderer.follow(0, squad.depth, boss?.group && spec?.kind === 'map' ? 1.15 : 1, 1, true);
  }
  const info = renderer.gl.info;
  info.autoReset = false;
  info.reset();
  renderer.render();
  // Draw calls and triangles over all passes of the last frame, for comparisons.
  Object.assign(window, { __ready: true, __info: { ...info.render } });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
void THREE;
