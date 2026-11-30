class CasinoAudioEngine {
  private ctx: AudioContext | null = null;
  public enabled = true;
  public vibrateEnabled = true;

  public vibrate(pattern: number | number[]) {
    if (!this.vibrateEnabled || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
      return;
    }
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore environments blocking vibration
    }
  }

  // Classic Romantic Ballad Ambient Loop State
  private bgCtx: AudioContext | null = null;
  private bgMasterGain: GainNode | null = null;
  private bgCompressor: DynamicsCompressorNode | null = null;
  private bgFilter: BiquadFilterNode | null = null;
  private bgLoopTimer: number | null = null;
  private bgStep = 0;
  private bgStarted = false;
  public bgMusicMuted = false;
  public bgMusicVolume = 100; // 0 to 100 (Full High default)

  private computeBgGain(): number {
    if (this.bgMusicMuted || this.bgMusicVolume <= 0) return 0;
    const normalized = Math.max(0, Math.min(1, this.bgMusicVolume / 100));
    // Musical curve reaching full high 0.92 master gain before compressor
    return Math.pow(normalized, 1.35) * 0.92;
  }

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private ensureBgCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.bgCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.bgCtx = new AudioCtx();

      this.bgFilter = this.bgCtx.createBiquadFilter();
      this.bgFilter.type = 'lowpass';
      this.bgFilter.frequency.value = 2600;
      this.bgFilter.Q.value = 0.65;

      this.bgMasterGain = this.bgCtx.createGain();
      this.bgMasterGain.gain.value = this.computeBgGain();

      // Gentle master limiter/compressor so 100% Full High volume stays loud & warm without clipping
      this.bgCompressor = this.bgCtx.createDynamicsCompressor();
      this.bgCompressor.threshold.value = -10;
      this.bgCompressor.knee.value = 18;
      this.bgCompressor.ratio.value = 4;
      this.bgCompressor.attack.value = 0.01;
      this.bgCompressor.release.value = 0.25;

      this.bgFilter.connect(this.bgMasterGain);
      this.bgMasterGain.connect(this.bgCompressor);
      this.bgCompressor.connect(this.bgCtx.destination);
    }
    if (this.bgCtx.state === 'suspended') {
      this.bgCtx.resume().catch(() => {});
    }
    return this.bgCtx;
  }

  private playRomanticVoice(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    wave: OscillatorType,
    attack = 0.08,
    detuneCents = 4
  ) {
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = wave;
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc2.frequency.setValueAtTime(freq, startTime);
    osc.detune.setValueAtTime(-detuneCents, startTime);
    osc2.detune.setValueAtTime(detuneCents, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(attack, duration * 0.35));
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + duration);

    osc.connect(gain);
    osc2.connect(gain);
    gain.connect(dest);
    osc.start(startTime);
    osc2.start(startTime);
    osc.stop(startTime + duration + 0.06);
    osc2.stop(startTime + duration + 0.06);
  }

  // Classic Romantic Fmaj7 -> Dm7 -> Bbmaj7 -> C9sus4 grand piano arpeggio + warm strings progression
  private scheduleRomanticBar() {
    if (this.bgMusicMuted || this.bgMusicVolume <= 0) return;
    const ctx = this.ensureBgCtx();
    if (!ctx || !this.bgFilter) return;

    const bars = [
      // Bar 0: F Major 7 (warm romantic opening)
      {
        bass: 87.31,
        pad: [174.61, 220.0, 261.63, 329.63],
        arp: [349.23, 440.0, 523.25, 659.25, 523.25, 440.0],
        melody: [
          { t: 0.0, f: 659.25, d: 1.5 },
          { t: 1.5, f: 698.46, d: 0.9 },
          { t: 2.4, f: 880.0, d: 1.4 },
        ],
      },
      // Bar 1: D Minor 9 (nostalgic classic Bollywood/Hollywood strings feel)
      {
        bass: 73.42,
        pad: [146.83, 220.0, 261.63, 329.63],
        arp: [293.66, 349.23, 440.0, 523.25, 440.0, 349.23],
        melody: [
          { t: 0.0, f: 783.99, d: 1.4 },
          { t: 1.4, f: 698.46, d: 1.0 },
          { t: 2.4, f: 659.25, d: 1.4 },
        ],
      },
      // Bar 2: Bb Major 7 (soaring tender refrain)
      {
        bass: 116.54,
        pad: [174.61, 233.08, 293.66, 349.23],
        arp: [233.08, 349.23, 440.0, 587.33, 440.0, 349.23],
        melody: [
          { t: 0.0, f: 587.33, d: 1.4 },
          { t: 1.4, f: 659.25, d: 1.0 },
          { t: 2.4, f: 698.46, d: 1.4 },
        ],
      },
      // Bar 3: C9sus4 -> C7 (gentle romantic turnaround)
      {
        bass: 130.81,
        pad: [196.0, 233.08, 293.66, 329.63],
        arp: [261.63, 392.0, 440.0, 523.25, 440.0, 329.63],
        melody: [
          { t: 0.0, f: 659.25, d: 1.3 },
          { t: 1.3, f: 587.33, d: 1.1 },
          { t: 2.4, f: 523.25, d: 1.4 },
        ],
      },
    ];

    const bar = bars[this.bgStep % bars.length];
    this.bgStep += 1;
    const now = ctx.currentTime + 0.04;
    const barDur = 3.6;

    // Warm upright/cello bass
    this.playRomanticVoice(ctx, this.bgFilter, bar.bass, now, barDur, 0.28, 'triangle', 0.14, 3);
    // Lush romantic string pad
    bar.pad.forEach((f) => {
      this.playRomanticVoice(ctx, this.bgFilter!, f, now, barDur * 0.98, 0.075, 'sine', 0.45, 7);
    });
    // Flowing grand piano / harp arpeggio
    bar.arp.forEach((f, idx) => {
      const beatTime = now + idx * (barDur / bar.arp.length);
      this.playRomanticVoice(ctx, this.bgFilter!, f, beatTime, 1.35, 0.14, 'triangle', 0.03, 4);
    });
    // Expressive romantic violin / celesta lead melody
    bar.melody.forEach((n) => {
      this.playRomanticVoice(ctx, this.bgFilter!, n.f, now + n.t, n.d, 0.17, 'sine', 0.12, 6);
    });
  }

  public startBgMusic() {
    if (typeof window === 'undefined' || this.bgMusicMuted || this.bgMusicVolume <= 0) return;
    const ctx = this.ensureBgCtx();
    if (!ctx) return;
    if (this.bgMasterGain) {
      this.bgMasterGain.gain.setTargetAtTime(this.computeBgGain(), ctx.currentTime, 0.15);
    }
    if (this.bgStarted && this.bgLoopTimer !== null) return;
    this.bgStarted = true;
    this.scheduleRomanticBar();
    this.bgLoopTimer = window.setInterval(() => {
      this.scheduleRomanticBar();
    }, 3600);
  }

  public stopBgMusic() {
    if (this.bgLoopTimer !== null) {
      window.clearInterval(this.bgLoopTimer);
      this.bgLoopTimer = null;
    }
    this.bgStarted = false;
    if (this.bgCtx && this.bgMasterGain) {
      this.bgMasterGain.gain.setTargetAtTime(0, this.bgCtx.currentTime, 0.08);
    }
  }

  public setBgMusicMuted(muted: boolean) {
    this.bgMusicMuted = muted;
    if (muted || this.bgMusicVolume <= 0) {
      this.stopBgMusic();
    } else {
      this.startBgMusic();
    }
  }

  public setBgMusicVolume(volume: number) {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    this.bgMusicVolume = clamped;
    if (clamped === 0) {
      this.bgMusicMuted = true;
      this.stopBgMusic();
      return;
    }
    this.bgMusicMuted = false;
    if (this.bgCtx && this.bgMasterGain) {
      this.bgMasterGain.gain.setTargetAtTime(this.computeBgGain(), this.bgCtx.currentTime, 0.06);
    }
    if (!this.bgStarted) {
      this.startBgMusic();
    }
  }

  playChip() {
    this.vibrate(10);
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1750, ctx.currentTime + 0.045);
    gain.gain.setValueAtTime(0.12, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.065);
  }

  playCard() {
    this.vibrate(15);
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.09, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.09);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.095);
  }

  playTick() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    gain.gain.setValueAtTime(0.04, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.03);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.035);
  }

  playWin() {
    this.vibrate([20, 40, 30]);
    const ctx = this.getCtx();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = ctx.currentTime + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.14, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  playLose() {
    this.vibrate(35);
    const ctx = this.getCtx();
    if (!ctx) return;
    const notes = [310, 230];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = ctx.currentTime + idx * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.07, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }
}

export const casinoSound = new CasinoAudioEngine();
