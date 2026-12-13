// All sound is synthesized with WebAudio: no audio files, nothing to load.
// A soft cave drone underfoot, plucked notes for pickups, a low bell for the
// Sun Door. M toggles everything.
export class SoundBank {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.droneNodes = null;
  }

  ensure() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.5;
    this.master.connect(this.ctx.destination);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.5;
    return this.muted;
  }

  tone(freq, dur = 0.18, type = 'sine', gain = 0.16, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g).connect(this.master);
    osc.start(t); osc.stop(t + dur + 0.05);
  }

  step() { this.tone(90 + Math.random() * 30, 0.07, 'triangle', 0.035, 60); }
  bump() { this.tone(70, 0.1, 'square', 0.05, 50); }
  gem(n = 0) { this.tone(880 * Math.pow(1.059, Math.min(n, 12)), 0.22, 'sine', 0.14); this.tone(1320 * Math.pow(1.059, Math.min(n, 12)), 0.3, 'sine', 0.06, null, 0.04); }
  key() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, 0.32, 'triangle', 0.15, null, i * 0.09)); }
  oil() { this.tone(392, 0.3, 'sine', 0.12, 587); }
  heart() { this.tone(659, 0.25, 'sine', 0.13); this.tone(880, 0.35, 'sine', 0.13, null, 0.1); }
  hurt() { this.tone(220, 0.3, 'sawtooth', 0.13, 110); }
  doorLocked() { this.tone(164, 0.35, 'square', 0.09, 147); this.tone(164, 0.35, 'square', 0.09, 147, 0.16); }
  doorOpen() { this.tone(98, 1.1, 'sine', 0.22, 196); [392, 523, 659].forEach((f, i) => this.tone(f, 0.6, 'triangle', 0.12, null, 0.15 + i * 0.12)); }
  wardenNear() { this.tone(1175, 0.5, 'sine', 0.045, 1109); }
  win() { [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => this.tone(f, 0.5, 'triangle', 0.15, null, i * 0.13)); }
  lose() { [392, 349, 311, 262].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.14, null, i * 0.2)); }
  click() { this.tone(740, 0.08, 'triangle', 0.08); }

  startDrone() {
    if (!this.ctx || this.droneNodes) return;
    const g = this.ctx.createGain(); g.gain.value = 0.028;
    const o1 = this.ctx.createOscillator(); o1.type = 'sine'; o1.frequency.value = 55;
    const o2 = this.ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 82.4;
    const lfo = this.ctx.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = this.ctx.createGain(); lfoGain.gain.value = 0.012;
    lfo.connect(lfoGain).connect(g.gain);
    o1.connect(g); o2.connect(g); g.connect(this.master);
    o1.start(); o2.start(); lfo.start();
    this.droneNodes = { o1, o2, lfo, g };
  }
}
