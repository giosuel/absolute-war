import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { LANE_WIDTH } from '../game/balance';
import type { MapScene } from './maps/types';

/** Owns the WebGL renderer, the scene, the chase camera, the lights and the bloom pass. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.5, 420);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private hemi = new THREE.HemisphereLight('#9fc4ff', '#1a1420', 1.4);
  private sun = new THREE.DirectionalLight('#ffe2c4', 2.2);
  private fog = new THREE.Fog('#000000', 45, 150);
  private background = new THREE.Color('#0a1226');
  private camX = 0;
  private camDist = 22;
  bloomEnabled = true;
  maxPixelRatio = 2;
  shake = 0;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.1;
    this.scene.background = this.background;
    this.scene.fog = this.fog;
    this.scene.add(this.hemi, this.sun);

    this.composer = new EffectComposer(this.gl);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.7, 0.4, 0.9);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const pr = Math.min(window.devicePixelRatio || 1, this.maxPixelRatio);
    this.gl.setPixelRatio(pr);
    this.gl.setSize(w, h, true);
    this.composer.setPixelRatio(pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** Takes a map's sky, fog, light and bloom. */
  applyMap(map: MapScene): void {
    this.background.set(map.sky);
    this.fog.color.set(map.sky);
    this.fog.near = map.fogNear;
    this.fog.far = map.fogFar;
    this.hemi.color.set(map.hemi[0]);
    this.hemi.groundColor.set(map.hemi[1]);
    this.hemi.intensity = map.hemi[2];
    this.sun.color.set(map.sun.color);
    this.sun.intensity = map.sun.intensity;
    this.sun.position.set(...map.sun.position);
    this.bloom.strength = map.bloom;
    this.gl.toneMappingExposure = map.exposure;
  }

  /**
   * Places the camera behind and above the squad. Portrait screens are narrow, so the camera pulls
   * back and up until the whole lane fits; `zoom` above 1 pulls back further (boss fights).
   */
  follow(x: number, crowdDepth: number, zoom: number, dt: number, reducedMotion: boolean): void {
    const aspect = this.camera.aspect;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const fit = (LANE_WIDTH * 0.62) / Math.tan(hfov / 2);
    const want = THREE.MathUtils.clamp(Math.max(fit, Math.min(crowdDepth, 24) * 0.8 + 12), 19, 44) * zoom;
    // Deep crowds shift the view backwards so their rear stays on screen.
    const back = Math.min(crowdDepth, 20) * 0.55;
    const k = Math.min(1, dt * 3);
    this.camDist += (want - this.camDist) * k;
    this.camX += (x * 0.5 - this.camX) * Math.min(1, dt * 6);
    const d = this.camDist;
    let sx = 0;
    let sy = 0;
    if (this.shake > 0 && !reducedMotion) {
      sx = (Math.random() - 0.5) * this.shake;
      sy = (Math.random() - 0.5) * this.shake;
    }
    this.shake = Math.max(0, this.shake - dt * 2.5);
    this.camera.position.set(this.camX + sx, d * 0.62 + sy, d * 0.78 + back);
    this.camera.lookAt(this.camX, 0, -d * 0.55 + back);
  }

  render(): void {
    if (this.bloomEnabled) this.composer.render();
    else this.gl.render(this.scene, this.camera);
  }
}
