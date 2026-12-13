import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// `?closeup` in the URL puts the camera next to the squad, to look at the soldiers.
const closeup = new URLSearchParams(location.search).has('closeup');

export const SKY = new THREE.Color('#0a1226');

/** Owns the WebGL renderer, the scene, the chase camera and the bloom pass. */
export class Renderer {
  readonly gl: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.5, 400);
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  bloomEnabled = true;
  maxPixelRatio = 2;

  constructor(canvas: HTMLCanvasElement) {
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.toneMappingExposure = 1.1;

    this.scene.background = SKY;
    this.scene.fog = new THREE.Fog(SKY, 45, 150);

    const hemi = new THREE.HemisphereLight('#9fc4ff', '#1a1420', 1.4);
    const sun = new THREE.DirectionalLight('#ffe2c4', 2.2);
    sun.position.set(-6, 14, 8);
    this.scene.add(hemi, sun);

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

  /**
   * Places the camera behind and above the squad. Portrait screens are narrow, so the camera pulls
   * back and up until the whole lane width fits.
   */
  follow(x: number, laneWidth: number, crowdDepth = 0): void {
    const aspect = this.camera.aspect;
    const vfov = THREE.MathUtils.degToRad(this.camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    // Distance at which the lane (plus a margin) fills the screen width.
    const fit = (laneWidth * 0.62) / Math.tan(hfov / 2);
    // Deep crowds push the camera back too, so the whole squad stays in view.
    const dist = closeup ? 6 : THREE.MathUtils.clamp(Math.max(fit, crowdDepth * 1.1 + 12), 19, 45);
    this.camera.position.set(x * 0.5, dist * 0.62, dist * 0.78 + crowdDepth * 0.5);
    this.camera.lookAt(x * 0.5, 0, -dist * 0.55);
  }

  render(): void {
    if (this.bloomEnabled) this.composer.render();
    else this.gl.render(this.scene, this.camera);
  }
}
