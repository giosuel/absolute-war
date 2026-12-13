import type { Demo } from './demo';
import type { Renderer } from '../render/renderer';

/** The stress panel: FPS, draw calls and triangles, and sliders for how much to draw. */
export class Panel {
  private stats: HTMLElement;
  private frames = 0;
  private since = performance.now();

  constructor(root: HTMLElement, demo: Demo, renderer: Renderer) {
    const el = document.createElement('div');
    el.className = 'panel';
    el.innerHTML = `
      <button class="toggle" aria-label="Stress panel">⚙</button>
      <div class="body">
        <div class="stats">–</div>
        <label>Units drawn <output data-out="units"></output>
          <input type="range" data-in="units" min="1" max="4.3" step="0.01"></label>
        <label>Bolts drawn <output data-out="bolts"></output>
          <input type="range" data-in="bolts" min="0" max="4.3" step="0.01"></label>
        <div class="row">Squad
          <button data-squad="24">24</button><button data-squad="500">500</button>
          <button data-squad="5000">5K</button><button data-squad="1000000">1M</button></div>
        <label class="check"><input type="checkbox" data-in="bloom" checked> Bloom</label>
        <label class="check"><input type="checkbox" data-in="hidpi" checked> Full resolution</label>
      </div>`;
    root.appendChild(el);
    this.stats = el.querySelector('.stats')!;

    el.querySelector('.toggle')!.addEventListener('click', () => el.classList.toggle('open'));
    el.addEventListener('pointerdown', (e) => e.stopPropagation());

    // Log sliders: 10^x, so one slider covers 1 to 20,000.
    const log = (name: 'units' | 'bolts', initial: number, set: (n: number) => void) => {
      const input = el.querySelector<HTMLInputElement>(`[data-in="${name}"]`)!;
      const out = el.querySelector<HTMLOutputElement>(`[data-out="${name}"]`)!;
      const apply = () => {
        const n = Math.round(10 ** Number(input.value)) - (name === 'bolts' ? 1 : 0);
        out.textContent = String(n);
        set(n);
      };
      input.value = String(Math.log10(initial + (name === 'bolts' ? 1 : 0)));
      input.addEventListener('input', apply);
      apply();
    };
    log('units', demo.unitCap, (n) => (demo.unitCap = n));
    log('bolts', demo.boltCap, (n) => (demo.boltCap = n));

    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-squad]')) {
      b.addEventListener('click', () => demo.setSquad(Number(b.dataset.squad)));
    }
    el.querySelector<HTMLInputElement>('[data-in="bloom"]')!.addEventListener('change', (e) => {
      renderer.bloomEnabled = (e.target as HTMLInputElement).checked;
    });
    el.querySelector<HTMLInputElement>('[data-in="hidpi"]')!.addEventListener('change', (e) => {
      renderer.maxPixelRatio = (e.target as HTMLInputElement).checked ? 2 : 1;
      renderer.resize();
    });
  }

  frame(renderer: Renderer): void {
    this.frames++;
    const now = performance.now();
    if (now - this.since < 500) return;
    const fps = (this.frames * 1000) / (now - this.since);
    const info = renderer.gl.info.render;
    this.stats.textContent = `${fps.toFixed(0)} fps · ${info.calls} draws · ${(info.triangles / 1000).toFixed(0)}K tris`;
    this.frames = 0;
    this.since = now;
  }
}
