import './style.css';
import { Input } from './core/input';
import { Demo } from './proto/demo';
import { Panel } from './proto/panel';
import { Renderer } from './render/renderer';
import { clock } from './render/soldiers';
import { LANE_WIDTH, World } from './render/world';

const canvas = document.querySelector<HTMLCanvasElement>('#game')!;
const hud = document.querySelector<HTMLElement>('#hud')!;

const renderer = new Renderer(canvas);
const world = new World();
renderer.scene.add(world.group);
const input = new Input(canvas);
const demo = new Demo(renderer.scene, hud);
const panel = new Panel(hud, demo, renderer);
// Counted per frame by hand: the bloom passes would otherwise reset the numbers mid-frame.
renderer.gl.info.autoReset = false;

// Fixed 60 Hz logic so the game plays the same on every device; rendering runs at display rate.
const STEP = 1 / 60;
let last = performance.now();
let acc = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  acc += dt;
  last = now;
  while (acc >= STEP) {
    demo.step(STEP, input);
    acc -= STEP;
  }
  clock.value = now / 1000;
  world.scroll(demo.distance);
  renderer.follow(demo.squadX, LANE_WIDTH, demo.squad.depth);
  renderer.camera.updateMatrixWorld();
  demo.sync(dt, renderer.camera);
  renderer.gl.info.reset();
  renderer.render();
  panel.frame(renderer);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
