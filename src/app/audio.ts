/*
 * Procedural sound effects with WebAudio: no audio files. Every sound is a short synth envelope
 * or a burst of filtered noise. The context starts on the first tap, as browsers require.
 */

export class Sound {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private lastShot = 0;
  enabled = true;

  /** Call from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      void this.ctx.resume();
      return;
    }
    try {
      this.ctx = new AudioContext();
    } catch {
      return;
    }
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }

  private ready(): AudioContext | null {
    return this.enabled && this.ctx && this.ctx.state === 'running' ? this.ctx : null;
  }

  private tone(freq: number, end: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
    const c = this.ready();
    if (!c || !this.master) return;
    const t = c.currentTime + delay;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, end), t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  private hiss(dur: number, from: number, to: number, vol: number, delay = 0): void {
    const c = this.ready();
    if (!c || !this.master || !this.noise) return;
    const t = c.currentTime + delay;
    const s = c.createBufferSource();
    s.buffer = this.noise;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(from, t);
    f.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master);
    s.start(t, Math.random() * 0.5);
    s.stop(t + dur + 0.02);
  }

  /** Gunfire: a soft tick, at most every 70 ms however many soldiers shoot. */
  shot(): void {
    const c = this.ready();
    if (!c || c.currentTime - this.lastShot < 0.07) return;
    this.lastShot = c.currentTime;
    this.hiss(0.05, 4000, 800, 0.08);
  }
  gate(good: boolean): void {
    if (good) [523, 659, 784].forEach((f, i) => this.tone(f, f * 1.02, 0.14, 'triangle', 0.18, i * 0.06));
    else [392, 311, 233].forEach((f, i) => this.tone(f, f * 0.98, 0.16, 'sawtooth', 0.1, i * 0.07));
  }
  explosion(): void {
    this.hiss(0.7, 1800, 60, 0.6);
    this.tone(90, 30, 0.5, 'sine', 0.5);
  }
  hit(): void {
    this.hiss(0.2, 1200, 200, 0.25);
  }
  pickup(): void {
    [660, 880, 1320].forEach((f, i) => this.tone(f, f, 0.12, 'square', 0.07, i * 0.05));
  }
  warn(): void {
    this.tone(880, 880, 0.08, 'square', 0.06);
  }
  boss(): void {
    this.tone(70, 55, 1.4, 'sawtooth', 0.25);
    this.tone(105, 80, 1.4, 'sawtooth', 0.15);
  }
  win(): void {
    [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.3, 'triangle', 0.2, i * 0.12));
  }
  lose(): void {
    [392, 330, 262, 196].forEach((f, i) => this.tone(f, f * 0.97, 0.35, 'triangle', 0.18, i * 0.16));
  }
  click(): void {
    this.tone(1200, 900, 0.04, 'square', 0.05);
  }
}
