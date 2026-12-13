// Tiny WebAudio synth: no audio files, everything is oscillators + noise.
class LakeAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }
  wake() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
  }
  tone(freq, dur, type = 'sine', gain = 0.12, slideTo = null, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }
  noise(dur, gain = 0.1, freq = 900, delay = 0) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = freq;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(amp).connect(this.ctx.destination);
    src.start(t0);
  }
  castWhoosh() { this.noise(0.35, 0.06, 1600); }
  splash(big = false) { this.noise(big ? 0.5 : 0.3, big ? 0.16 : 0.1, 700); this.tone(320, 0.18, 'sine', 0.05, 140); }
  bite() { this.tone(880, 0.09, 'square', 0.05); this.tone(1174, 0.12, 'square', 0.05, null, 0.09); }
  reelTick() { this.tone(1500 + Math.random() * 500, 0.03, 'square', 0.018); }
  snap() { this.noise(0.12, 0.14, 3000); this.tone(220, 0.25, 'sawtooth', 0.06, 70); }
  coin() { this.tone(1318, 0.09, 'square', 0.05); this.tone(1760, 0.16, 'square', 0.05, null, 0.08); }
  catchJingle(rare = false) {
    const notes = rare ? [523, 659, 784, 1046, 1318] : [523, 659, 784, 1046];
    notes.forEach((n, i) => this.tone(n, 0.22, 'triangle', 0.11, null, i * 0.09));
    this.splash(true);
  }
  dayEnd() { [392, 523, 659, 523].forEach((n, i) => this.tone(n, 0.4, 'triangle', 0.09, null, i * 0.22)); }
}
