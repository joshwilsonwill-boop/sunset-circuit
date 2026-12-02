// Procedural sound, all WebAudio, no audio files: an engine hum that follows speed,
// a boost whoosh, countdown beeps and a finish chime. Nothing here loads a file.

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.engineOsc = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.muted = false;
    this.ready = false;
  }

  /** Create the audio graph on the first user gesture. Safe to call repeatedly. */
  ensure() {
    if (this.ready) return;
    try {
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      // Engine: two detuned saws through a low pass, quiet until the race runs.
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 900;
      this.engineOsc = this.ctx.createOscillator();
      this.engineOsc.type = 'sawtooth';
      this.engineOsc.frequency.value = 70;
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'square';
      this.engineOsc2.frequency.value = 35;
      const osc2Gain = this.ctx.createGain();
      osc2Gain.gain.value = 0.4;
      this.engineOsc.connect(filter);
      this.engineOsc2.connect(osc2Gain);
      osc2Gain.connect(filter);
      filter.connect(this.engineGain);
      this.engineGain.connect(this.master);
      this.engineOsc.start();
      this.engineOsc2.start();
      this.ready = true;
    } catch (err) {
      // Headless or blocked audio must never break the game.
      this.ready = false;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(muted ? 0 : 0.5, this.ctx.currentTime, 0.05);
    }
  }

  /** Engine pitch and volume follow speed and throttle. Call every frame. */
  setEngine(speed, throttle, racing) {
    if (!this.ready || !this.ctx) return;
    const t = this.ctx.currentTime;
    const targetGain = racing ? 0.05 + Math.min(0.12, Math.abs(speed) / 420 * 0.12) + (throttle ? 0.02 : 0) : 0;
    this.engineGain.gain.setTargetAtTime(targetGain, t, 0.08);
    const freq = 62 + Math.abs(speed) * 0.42;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.06);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.06);
  }

  beep(freq, duration, when = 0) {
    if (!this.ready || !this.ctx) return;
    try {
      const t = this.ctx.currentTime + when;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = freq;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.16, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + duration);
      osc.connect(gain);
      gain.connect(this.master);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    } catch (err) { /* ignore */ }
  }

  countdownBeep(final) {
    this.beep(final ? 880 : 440, final ? 0.35 : 0.16);
  }

  /** A short filtered noise sweep for boost pads. */
  boost() {
    if (!this.ready || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const length = Math.floor(this.ctx.sampleRate * 0.4);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(500, t);
      filter.frequency.exponentialRampToValueAtTime(3200, t + 0.35);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t);
    } catch (err) { /* ignore */ }
  }

  /** A scrape burst when the car grinds the track edge. */
  scrape() {
    if (!this.ready || !this.ctx) return;
    try {
      const t = this.ctx.currentTime;
      const length = Math.floor(this.ctx.sampleRate * 0.12);
      const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < length; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / length);
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1800;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.12, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.master);
      src.start(t);
    } catch (err) { /* ignore */ }
  }

  /** Four rising notes for the finish. */
  finishChime() {
    [523, 659, 784, 1047].forEach((freq, i) => this.beep(freq, 0.3, i * 0.13));
  }
}
