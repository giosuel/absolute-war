/**
 * Steering input: one code path for touch and mouse (Pointer Events) plus the keyboard.
 * `takeDrag()` returns the horizontal drag since the last call as a fraction of the screen width.
 */
export class Input {
  private dragPx = 0;
  private lastX: number | null = null;
  private keys = new Set<string>();

  constructor(private target: HTMLElement) {
    target.addEventListener('pointerdown', (e) => {
      this.lastX = e.clientX;
      target.setPointerCapture(e.pointerId);
    });
    target.addEventListener('pointermove', (e) => {
      if (this.lastX === null) return;
      this.dragPx += e.clientX - this.lastX;
      this.lastX = e.clientX;
    });
    const end = () => (this.lastX = null);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    window.addEventListener('keydown', (e) => this.keys.add(e.key.toLowerCase()));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());
  }

  takeDrag(): number {
    const d = this.dragPx / Math.max(1, this.target.clientWidth);
    this.dragPx = 0;
    return d;
  }

  /** -1 (left), 0 or 1 (right) from the arrow keys and A/D. */
  keyAxis(): number {
    const left = this.keys.has('arrowleft') || this.keys.has('a');
    const right = this.keys.has('arrowright') || this.keys.has('d');
    return (right ? 1 : 0) - (left ? 1 : 0);
  }
}
