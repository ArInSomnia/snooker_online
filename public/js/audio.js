const MUTE_KEY = 'snooker_online_muted';
const VOLUME_KEY = 'snooker_online_volume';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.muted = this.loadMuted();
    this.volume = this.loadVolume();
    this.lastBallHitAt = 0;
    this.lastCushionAt = 0;
  }

  loadMuted() {
    try {
      return localStorage.getItem(MUTE_KEY) === 'true';
    } catch {
      return false;
    }
  }

  loadVolume() {
    try {
      const saved = localStorage.getItem(VOLUME_KEY);
      if (saved !== null && saved !== '') {
        const raw = Number(saved);
        if (Number.isFinite(raw) && raw >= 0 && raw <= 1) return raw;
      }
    } catch {
      // Fallback to default volume if storage is restricted.
    }
    return 0.75;
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    try {
      localStorage.setItem(MUTE_KEY, String(this.muted));
    } catch {
      // Ignore storage failures.
    }
  }

  setVolume(vol) {
    const clamped = Math.max(0, Math.min(1, Number(vol)));
    if (!Number.isFinite(clamped)) return;
    this.volume = clamped;
    try {
      localStorage.setItem(VOLUME_KEY, String(this.volume));
    } catch {
      // Ignore storage failures.
    }
  }

  ensureContext() {
    if (this.muted || this.volume <= 0.001) return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.noiseBuffer = this.createNoiseBuffer(this.ctx);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  createNoiseBuffer(ctx) {
    const length = Math.floor(ctx.sampleRate * 0.25);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  playCueStrike(power = 0.5) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const strength = Math.max(0.2, Math.min(1, power));
    const gainScale = this.volume * (0.28 + strength * 0.55);

    // Leather tip pop
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150 + strength * 450, now);
    filter.Q.setValueAtTime(1.8, now);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(gainScale * 0.85, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

    noise.connect(filter).connect(noiseGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.04);

    // Subtle wooden shaft knock
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(270 + strength * 70, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.045);

    const oscGain = ctx.createGain();
    oscGain.gain.setValueAtTime(gainScale * 0.55, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
  }

  playBallHit(intensity = 0.5) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const nowMs = performance.now();
    if (nowMs - this.lastBallHitAt < 22) return;
    this.lastBallHitAt = nowMs;

    const now = ctx.currentTime;
    const level = Math.max(0.08, Math.min(1, intensity));
    const master = this.volume * Math.pow(level, 0.72) * 0.65;
    const jitter = 0.965 + Math.random() * 0.07;

    // Phenolic ball clack partials
    const freqs = [2280 * jitter, 4050 * jitter];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, now + 0.028);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(master * (idx === 0 ? 0.62 : 0.34), now);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.032);

      osc.connect(gain).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.036);
    });

    // Short sharp impact transient
    const click = ctx.createBufferSource();
    click.buffer = this.noiseBuffer;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(1800, now);

    const clickGain = ctx.createGain();
    clickGain.gain.setValueAtTime(master * 0.5, now);
    clickGain.gain.exponentialRampToValueAtTime(0.001, now + 0.012);

    click.connect(hp).connect(clickGain).connect(ctx.destination);
    click.start(now);
    click.stop(now + 0.015);
  }

  playCushionHit(intensity = 0.4) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const nowMs = performance.now();
    if (nowMs - this.lastCushionAt < 38) return;
    this.lastCushionAt = nowMs;

    const now = ctx.currentTime;
    const level = Math.max(0.1, Math.min(1, intensity));
    const master = this.volume * Math.pow(level, 0.8) * 0.5;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145 + level * 25, now);
    osc.frequency.exponentialRampToValueAtTime(62, now + 0.085);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(master, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.095);

    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(360, now);

    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(master * 0.42, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

    noise.connect(lp).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.055);
  }

  playPocketDrop(intensity = 0.5) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const level = Math.max(0.25, Math.min(1, intensity));
    const master = this.volume * (0.34 + level * 0.32);

    // Initial drop into leather pocket well
    const thud = ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(195, now);
    thud.frequency.exponentialRampToValueAtTime(84, now + 0.11);

    const thudGain = ctx.createGain();
    thudGain.gain.setValueAtTime(master * 0.75, now);
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    thud.connect(thudGain).connect(ctx.destination);
    thud.start(now);
    thud.stop(now + 0.13);

    // Soft net settle rattle
    [0.055, 0.115].forEach((offset, idx) => {
      const noise = ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(idx === 0 ? 480 : 360, now + offset);
      bp.Q.setValueAtTime(1.4, now + offset);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(master * (idx === 0 ? 0.55 : 0.34), now + offset);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065);

      noise.connect(bp).connect(nGain).connect(ctx.destination);
      noise.start(now + offset);
      noise.stop(now + offset + 0.07);
    });
  }

  playFoul() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const master = this.volume * 0.24;
    const notes = [310, 232];

    notes.forEach((freq, idx) => {
      const start = now + idx * 0.12;
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(master, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.16);

      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.17);
    });
  }

  playFrameWin() {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const master = this.volume * 0.22;
    const chord = [261.63, 329.63, 392.0, 523.25];

    chord.forEach((freq, idx) => {
      const start = now + idx * 0.075;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(master, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.38);

      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.4);
    });
  }
}
