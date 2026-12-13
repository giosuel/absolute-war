import * as THREE from 'three';

/** A text sign in the 3D scene: a canvas texture on a plane, redrawn only when the text changes. */
export class TextLabel {
  readonly mesh: THREE.Mesh;
  private canvas = document.createElement('canvas');
  private texture: THREE.CanvasTexture;
  private shown = '';

  constructor(width: number, height: number) {
    this.canvas.width = 256;
    this.canvas.height = Math.round((256 * height) / width);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(width, height),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false, toneMapped: false, fog: false }),
    );
  }

  set(text: string, color = '#ffffff', size = 96): void {
    const key = `${text}|${color}|${size}`;
    if (key === this.shown) return;
    this.shown = key;
    const g = this.canvas.getContext('2d')!;
    const w = this.canvas.width;
    const h = this.canvas.height;
    g.clearRect(0, 0, w, h);
    let px = size;
    g.font = `900 ${px}px system-ui, sans-serif`;
    // Shrink long texts to fit.
    while (g.measureText(text).width > w - 16 && px > 20) {
      px -= 4;
      g.font = `900 ${px}px system-ui, sans-serif`;
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = Math.max(4, px / 10);
    g.strokeStyle = 'rgba(0,0,0,0.75)';
    g.strokeText(text, w / 2, h / 2 + 4);
    g.fillStyle = color;
    g.fillText(text, w / 2, h / 2 + 4);
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
