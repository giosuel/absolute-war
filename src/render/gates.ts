import * as THREE from 'three';
import { clock } from './soldiers';
import { LANE_HALF } from '../game/balance';
import { panelGood, panelText, type Panel } from '../game/sim';
import { WEAPON_KINDS } from '../game/weapons';
import { TextLabel } from './label';

const GOOD = new THREE.Color('#38c8ff');
const BAD = new THREE.Color('#ff3b4f');
const WEAPON = new THREE.Color('#ffc23a');
const PANEL_H = 3.4;

const fieldVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

// An energy curtain: bright edges, drifting scan lines and a flash when hit.
const fieldFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uTime;
  uniform float uFlash;
  varying vec2 vUv;
  void main() {
    float edge = smoothstep(0.06, 0.0, min(min(vUv.x, 1.0 - vUv.x), min(vUv.y, 1.0 - vUv.y)));
    float scan = 0.5 + 0.5 * sin(vUv.y * 60.0 - uTime * 6.0);
    float a = 0.16 + 0.10 * scan + 0.9 * edge + 0.15 * uFlash;
    gl_FragColor = vec4(uColor * (1.2 + 2.5 * edge + 0.6 * uFlash), a);
  }
`;

/** One gate: a curtain with its label, showing a simulation panel. */
export class GateView {
  readonly group = new THREE.Group();
  private field: THREE.ShaderMaterial;
  private label: TextLabel;
  private lastValue: number;

  constructor(readonly panel: Panel) {
    const width = panel.x1 - panel.x0 - 0.5;
    this.field = new THREE.ShaderMaterial({
      vertexShader: fieldVertex,
      fragmentShader: fieldFragment,
      uniforms: { uColor: { value: GOOD.clone() }, uTime: clock, uFlash: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const field = new THREE.Mesh(new THREE.PlaneGeometry(width, PANEL_H), this.field);
    field.position.y = PANEL_H / 2;
    this.label = new TextLabel(3.4, 1.7);
    this.label.mesh.position.set(0, PANEL_H + 1.0, 0.05);
    this.group.position.x = (panel.x0 + panel.x1) / 2;
    this.group.add(field, this.label.mesh);
    this.lastValue = panel.value;
    this.redraw();
  }

  update(dt: number): void {
    const f = this.field.uniforms.uFlash;
    if (this.panel.value !== this.lastValue) {
      this.lastValue = this.panel.value;
      f.value = 1;
      this.redraw();
    }
    f.value = Math.max(0, f.value - dt * 5);
  }

  private redraw(): void {
    const spec = this.panel.spec;
    const weapon = spec.op === 'weapon';
    const good = panelGood(this.panel);
    (this.field.uniforms.uColor.value as THREE.Color).copy(weapon ? WEAPON : good ? GOOD : BAD);
    const text = weapon ? WEAPON_KINDS[spec.weapon].name.toUpperCase() : panelText(this.panel);
    this.label.set(text, weapon ? '#fff1c9' : good ? '#e9fbff' : '#ffe3e6', weapon ? 54 : 96);
  }

  dispose(): void {
    this.field.dispose();
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.label.dispose();
  }
}

/** Two gates side by side across the lane, with posts between and around them. */
export class GatePairView {
  readonly group = new THREE.Group();
  readonly left: GateView;
  readonly right: GateView;

  constructor(left: Panel, right: Panel) {
    this.left = new GateView(left);
    this.right = new GateView(right);
    const mat = new THREE.MeshStandardMaterial({ color: '#3a4150', metalness: 0.7, roughness: 0.35 });
    const cap = new THREE.MeshBasicMaterial({ color: new THREE.Color('#c9f3ff').multiplyScalar(2.2) });
    for (const x of [-LANE_HALF, 0, LANE_HALF]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, PANEL_H + 0.4, 0.45), mat);
      post.position.set(x, (PANEL_H + 0.4) / 2, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.55), cap);
      top.position.set(x, PANEL_H + 0.45, 0);
      this.group.add(post, top);
    }
    this.group.add(this.left.group, this.right.group);
  }

  update(dt: number): void {
    this.left.update(dt);
    this.right.update(dt);
  }

  dispose(): void {
    this.left.dispose();
    this.right.dispose();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
