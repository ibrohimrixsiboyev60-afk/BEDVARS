class BedwarsAudio {
  private ctx: AudioContext | null = null;
  private soundEnabled = true;
  private musicEnabled = true;
  private soundVolume = 0.65;
  private musicVolume = 0.25;
  private musicTimer: number | null = null;
  private musicStep = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  configure(opts: {
    soundEnabled: boolean;
    musicEnabled: boolean;
    soundVolume: number;
    musicVolume: number;
  }) {
    this.soundEnabled = opts.soundEnabled;
    this.musicEnabled = opts.musicEnabled;
    this.soundVolume = Math.max(0, Math.min(1, opts.soundVolume));
    this.musicVolume = Math.max(0, Math.min(1, opts.musicVolume));
    if (this.musicEnabled && this.musicVolume > 0.01) {
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  unlock() {
    this.ensureContext();
    if (this.musicEnabled) this.startMusicLoop();
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainMult = 0.2,
    delay = 0,
  ) {
    if (!this.soundEnabled || this.soundVolume <= 0.01) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(gainMult * this.soundVolume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playHit() {
    this.playTone(220, 90, 0.11, 'sawtooth', 0.22);
    this.playTone(460, 180, 0.08, 'square', 0.1, 0.01);
  }

  playPlace() {
    this.playTone(170, 260, 0.08, 'triangle', 0.22);
  }

  playBreak() {
    this.playTone(280, 85, 0.12, 'square', 0.18);
    this.playTone(140, 55, 0.14, 'sawtooth', 0.12, 0.03);
  }

  playBedDestroyed() {
    this.playTone(150, 42, 0.65, 'sawtooth', 0.34);
    this.playTone(520, 390, 0.22, 'square', 0.2, 0.05);
    this.playTone(390, 260, 0.28, 'square', 0.2, 0.24);
  }

  playExplosion() {
    this.playTone(120, 28, 0.55, 'sawtooth', 0.35);
    this.playTone(75, 22, 0.45, 'triangle', 0.3, 0.04);
  }

  playPickup(kind: 'iron' | 'gold' | 'diamond' | 'emerald' | 'coin' = 'iron') {
    if (kind === 'emerald' || kind === 'diamond') {
      this.playTone(740, 1180, 0.14, 'sine', 0.2);
      this.playTone(1110, 1480, 0.16, 'sine', 0.14, 0.06);
    } else if (kind === 'coin' || kind === 'gold') {
      this.playTone(660, 990, 0.12, 'triangle', 0.2);
    } else {
      this.playTone(520, 680, 0.09, 'sine', 0.15);
    }
  }

  playBuy() {
    this.playTone(523, 659, 0.09, 'triangle', 0.2);
    this.playTone(784, 1046, 0.12, 'triangle', 0.18, 0.07);
  }

  playVictory() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 1.01, 0.32, 'triangle', 0.24, idx * 0.11);
    });
  }

  playDefeat() {
    const notes = [330, 293.66, 246.94, 196];
    notes.forEach((n, idx) => {
      this.playTone(n, n * 0.96, 0.34, 'sawtooth', 0.14, idx * 0.13);
    });
  }

  private startMusicLoop() {
    if (this.musicTimer !== null || typeof window === 'undefined') return;
    // Gentle sky-archipelago pentatonic synth melody
    const scale = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 392.0, 329.63];
    this.musicTimer = window.setInterval(() => {
      if (!this.musicEnabled || this.musicVolume <= 0.01) return;
      const ctx = this.ctx;
      if (!ctx || ctx.state !== 'running') return;
      const freq = scale[this.musicStep % scale.length];
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.06 * this.musicVolume, now + 0.12);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 1.4);
      this.musicStep += 1;
    }, 1150);
  }

  private stopMusicLoop() {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }
}

export const soundEngine = new BedwarsAudio();
