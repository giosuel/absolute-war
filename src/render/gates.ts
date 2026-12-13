import * as THREE from 'three';
import { clock } from './soldiers';
import { LANE_WIDTH } from './world';
import type { Op } from '../game/ops';


const GOOD = new THREE.Color('#38c8ff');
const BAD = new THREE.Color('#ff3b4f');
const PANEL_W = LANE_WIDTH / 2 - 0.25;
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

export class GatePanel {
  readonly group = new THREE.Group();
  private field: THREE.ShaderMaterial;
  private label: THREE.CanvasTexture;
  private canvas = document.createElement('canvas');
  private shown = '';
  op: Op;
  value: number;

  constructor(op: Op, value: number) {
    this.op = op;
    this.value = value;
    this.field = new THREE.ShaderMaterial({
      vertexShader: fieldVertex,
      fragmentShader: fieldFragment,
      uniforms: { uColor: { value: GOOD.clone() }, uTime: clock, uFlash: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const field = new THREE.Mesh(new THREE.PlaneGeometry(PANEL_W, PANEL_H), this.field);
    field.position.y = PANEL_H / 2;

    this.canvas.width = 256;
    this.canvas.height = 128;
    this.label = new THREE.CanvasTexture(this.canvas);
    this.label.colorSpace = THREE.SRGBColorSpace;
    const label = new THREE.Mesh(
      new THREE.PlaneGeometry(3.2, 1.6),
      new THREE.MeshBasicMaterial({ map: this.label, transparent: true, depthWrite: false, toneMapped: false }),
    );
    label.position.set(0, PANEL_H + 1.0, 0.05);
    this.group.add(field, label);
    this.redraw();
  }

  get good(): boolean {
    return this.op === 'x' || (this.op === '+' && this.value >= 0) || (this.op === '-' && this.value <= 0);
  }

  /** The label text, e.g. "+12", "-3", "x2", "÷4". A "-" gate shot past zero becomes a "+" gate. */
  text(): string {
    const v = Math.round(this.value);
    switch (this.op) {
      case '+':
      case '-': {
        const signed = this.op === '+' ? v : -v;
        return (signed >= 0 ? '+' : '−') + Math.abs(signed);
      }
      case 'x':
        return '×' + v;
      case '/':
        return '÷' + v;
    }
  }

  hit(amount: number): void {
    if (this.op === '+') this.value += amount;
    else if (this.op === '-') this.value -= amount;
    this.field.uniforms.uFlash.value = 1;
    this.redraw();
  }

  update(dt: number): void {
    const f = this.field.uniforms.uFlash;
    f.value = Math.max(0, f.value - dt * 5);
  }

  private redraw(): void {
    const t = this.text();
    if (t === this.shown) return;
    this.shown = t;
    (this.field.uniforms.uColor.value as THREE.Color).copy(this.good ? GOOD : BAD);
    const g = this.canvas.getContext('2d')!;
    g.clearRect(0, 0, 256, 128);
    g.font = '900 96px system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 10;
    g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(t, 128, 68);
    g.fillStyle = this.good ? '#e9fbff' : '#ffe3e6';
    g.fillText(t, 128, 68);
    this.label.needsUpdate = true;
  }
}

/** Two panels side by side across the lane, with pylons between and around them. */
export class GatePair {
  readonly group = new THREE.Group();
  constructor(readonly left: GatePanel, readonly right: GatePanel) {
    left.group.position.x = -LANE_WIDTH / 4;
    right.group.position.x = LANE_WIDTH / 4;
    const mat = new THREE.MeshStandardMaterial({ color: '#2b3447', metalness: 0.8, roughness: 0.3 });
    const cap = new THREE.MeshBasicMaterial({ color: new THREE.Color('#c9f3ff').multiplyScalar(2.5) });
    for (const x of [-LANE_WIDTH / 2, 0, LANE_WIDTH / 2]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.45, PANEL_H + 0.4, 0.45), mat);
      post.position.set(x, (PANEL_H + 0.4) / 2, 0);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.55), cap);
      top.position.set(x, PANEL_H + 0.45, 0);
      this.group.add(post, top);
    }
    this.group.add(left.group, right.group);
  }

  update(dt: number): void {
    this.left.update(dt);
    this.right.update(dt);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        const m = o.material as THREE.Material & { map?: THREE.Texture };
        m.map?.dispose();
        m.dispose();
      }
    });
  }
}
