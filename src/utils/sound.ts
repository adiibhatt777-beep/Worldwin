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

  // Seamless Gapless Hardware-Looped Gaming Music Engine (120 BPM Electronic Arcade Groove)
  private bgCtx: AudioContext | null = null;
  private bgMasterGain: GainNode | null = null;
  private bgCompressor: DynamicsCompressorNode | null = null;
  private bgSourceNode: AudioBufferSourceNode | null = null;
  private bgLoopBuffer: AudioBuffer | null = null;
  private bgLoopBufferPromise: Promise<AudioBuffer | null> | null = null;
  private bgStopCleanupTimer: number | null = null;
  private bgShouldPlay = false;
  private bgLifecycleBound = false;
  public bgMusicMuted = false;
  public bgMusicVolume = 100; // 0 to 100
  private sfxMasterGain: GainNode | null = null;
  private sfxCompressor: DynamicsCompressorNode | null = null;
  private audioUnlockBound = false;

  private computeBgGain(): number {
    if (this.bgMusicMuted || this.bgMusicVolume <= 0) return 0;
    const normalized = Math.max(0, Math.min(1, this.bgMusicVolume / 100));
    return Math.pow(normalized, 0.95) * 1.0;
  }

  private bindGestureUnlock() {
    if (this.audioUnlockBound || typeof window === 'undefined') return;
    this.audioUnlockBound = true;
    const unlock = () => {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      if (this.bgCtx && this.bgCtx.state === 'suspended' && this.bgShouldPlay && !this.bgMusicMuted) {
        this.bgCtx.resume().catch(() => {});
      }
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  private getCtx(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    this.bindGestureUnlock();
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
        this.sfxMasterGain = this.ctx.createGain();
        this.sfxMasterGain.gain.value = 1.0;

        this.sfxCompressor = this.ctx.createDynamicsCompressor();
        this.sfxCompressor.threshold.value = -8;
        this.sfxCompressor.knee.value = 8;
        this.sfxCompressor.ratio.value = 6;
        this.sfxCompressor.attack.value = 0.002;
        this.sfxCompressor.release.value = 0.14;

        this.sfxMasterGain.connect(this.sfxCompressor);
        this.sfxCompressor.connect(this.ctx.destination);
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getSfxDest(ctx: AudioContext): AudioNode {
    return this.sfxMasterGain || ctx.destination;
  }

  private ensureBgCtx(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    this.bindGestureUnlock();
    if (!this.bgCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.bgCtx = new AudioCtx();

      this.bgMasterGain = this.bgCtx.createGain();
      this.bgMasterGain.gain.value = this.computeBgGain();

      this.bgCompressor = this.bgCtx.createDynamicsCompressor();
      this.bgCompressor.threshold.value = -6;
      this.bgCompressor.knee.value = 8;
      this.bgCompressor.ratio.value = 5;
      this.bgCompressor.attack.value = 0.004;
      this.bgCompressor.release.value = 0.15;

      this.bgMasterGain.connect(this.bgCompressor);
      this.bgCompressor.connect(this.bgCtx.destination);
    }

    if (!this.bgLifecycleBound && typeof document !== 'undefined') {
      this.bgLifecycleBound = true;
      const resumeIfNeeded = () => {
        if (this.bgShouldPlay && !this.bgMusicMuted && this.bgMusicVolume > 0 && this.bgCtx) {
          if (this.bgCtx.state === 'suspended') {
            this.bgCtx.resume().catch(() => {});
          }
        }
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') resumeIfNeeded();
      });
      window.addEventListener('focus', resumeIfNeeded);
    }

    if (this.bgCtx.state === 'suspended') {
      this.bgCtx.resume().catch(() => {});
    }
    return this.bgCtx;
  }

  private connectPanned(
    ctx: BaseAudioContext,
    node: AudioNode,
    dest: AudioNode,
    pan: number
  ) {
    if (typeof ctx.createStereoPanner === 'function' && pan !== 0) {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(panner);
      panner.connect(dest);
    } else {
      node.connect(dest);
    }
  }

  private renderKick(ctx: OfflineAudioContext, dest: AudioNode, t: number) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.11);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.58, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.24);
  }

  private renderSnare(
    ctx: OfflineAudioContext,
    dest: AudioNode,
    noiseBuf: AudioBuffer,
    t: number
  ) {
    // Punchy body
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195, t);
    osc.frequency.exponentialRampToValueAtTime(115, t + 0.08);
    oscGain.gain.setValueAtTime(0.24, t);
    oscGain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    osc.connect(oscGain);
    oscGain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.13);

    // Crisp noise snap
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(2100, t);
    bp.Q.value = 0.9;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.26, t);
    nGain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    noise.connect(bp);
    bp.connect(nGain);
    this.connectPanned(ctx, nGain, dest, -0.05);
    noise.start(t);
    noise.stop(t + 0.16);
  }

  private renderHiHat(
    ctx: OfflineAudioContext,
    dest: AudioNode,
    noiseBuf: AudioBuffer,
    t: number,
    open: boolean,
    accent: number
  ) {
    const noise = ctx.createBufferSource();
    noise.buffer = noiseBuf;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(6800, t);
    const gain = ctx.createGain();
    const dur = open ? 0.13 : 0.05;
    gain.gain.setValueAtTime(0.11 * accent, t);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    noise.connect(hp);
    hp.connect(gain);
    this.connectPanned(ctx, gain, dest, 0.18);
    noise.start(t);
    noise.stop(t + dur + 0.01);
  }

  private renderGamingBass(
    ctx: OfflineAudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    dur: number
  ) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(760, t);
    lp.frequency.exponentialRampToValueAtTime(260, t + dur * 0.85);
    lp.Q.value = 2.0;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.012);
    gain.gain.setValueAtTime(0.2, t + dur * 0.55);
    gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

    osc1.connect(lp);
    osc2.connect(lp);
    lp.connect(gain);
    gain.connect(dest);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.02);
    osc2.stop(t + dur + 0.02);
  }

  private renderGamingPad(
    ctx: OfflineAudioContext,
    dest: AudioNode,
    freqs: number[],
    t: number,
    dur: number
  ) {
    freqs.forEach((f, idx) => {
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const lp = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(f, t);
      osc2.frequency.setValueAtTime(f, t);
      osc1.detune.setValueAtTime(-6, t);
      osc2.detune.setValueAtTime(6, t);

      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1650, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.048, t + 0.16);
      gain.gain.setValueAtTime(0.044, t + dur - 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      osc1.connect(lp);
      osc2.connect(lp);
      lp.connect(gain);
      this.connectPanned(ctx, gain, dest, idx % 2 === 0 ? -0.28 : 0.28);

      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + dur + 0.03);
      osc2.stop(t + dur + 0.03);
    });
  }

  private renderGamingArp(
    ctx: OfflineAudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    dur: number,
    pan: number
  ) {
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, t);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4800, freq * 5), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(700, freq * 1.6), t + dur);
    lp.Q.value = 1.4;

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.095, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    osc.connect(lp);
    lp.connect(gain);
    this.connectPanned(ctx, gain, dest, pan);

    osc.start(t);
    osc.stop(t + dur + 0.02);
  }

  private renderGamingLead(
    ctx: OfflineAudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    dur: number
  ) {
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc1.type = 'sawtooth';
    osc2.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, t);
    osc2.frequency.setValueAtTime(freq * 2, t);
    osc1.detune.setValueAtTime(-4, t);
    osc2.detune.setValueAtTime(4, t);

    const octGain = ctx.createGain();
    octGain.gain.value = 0.28;

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(3600, t);
    lp.frequency.exponentialRampToValueAtTime(1800, t + dur);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.15, t + 0.018);
    gain.gain.setValueAtTime(0.125, t + Math.max(0.03, dur * 0.72));
    gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

    osc1.connect(lp);
    osc2.connect(octGain);
    octGain.connect(lp);
    lp.connect(gain);
    this.connectPanned(ctx, gain, dest, 0.06);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + dur + 0.03);
    osc2.stop(t + dur + 0.03);
  }

  /**
   * Pre-renders an 8-bar (16.0s @ 120 BPM) stereo Gaming Music track with tail-folding
   * so hardware AudioBufferSourceNode looping has zero gaps, zero stutters, and zero pauses.
   */
  private async getOrRenderLoopBuffer(sampleRate: number): Promise<AudioBuffer | null> {
    if (this.bgLoopBuffer) return this.bgLoopBuffer;
    if (this.bgLoopBufferPromise) return this.bgLoopBufferPromise;

    const OfflineCtx =
      window.OfflineAudioContext ||
      (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
        .webkitOfflineAudioContext;
    if (!OfflineCtx) return null;

    this.bgLoopBufferPromise = (async () => {
      try {
        const beatDur = 0.5; // 120 BPM
        const barDur = beatDur * 4; // 2.0s per bar
        const numBars = 8;
        const loopDur = barDur * numBars; // 16.0s seamless loop
        const tailDur = 2.0; // Capture reverb/delay/pad tails for cross-boundary folding
        const totalDur = loopDur + tailDur;

        const loopFrames = Math.round(sampleRate * loopDur);
        const totalFrames = Math.round(sampleRate * totalDur);
        const offline = new OfflineCtx(2, totalFrames, sampleRate);

        // Master bus + dotted-eighth stereo gaming echo send
        const masterBus = offline.createGain();
        masterBus.gain.value = 0.95;

        const delayL = offline.createDelay(1.0);
        delayL.delayTime.value = 0.375;
        const delayFilter = offline.createBiquadFilter();
        delayFilter.type = 'lowpass';
        delayFilter.frequency.value = 2600;
        const delayFeedback = offline.createGain();
        delayFeedback.gain.value = 0.25;
        const delayWet = offline.createGain();
        delayWet.gain.value = 0.22;

        masterBus.connect(offline.destination);
        masterBus.connect(delayL);
        delayL.connect(delayFilter);
        delayFilter.connect(delayFeedback);
        delayFeedback.connect(delayL);
        delayFilter.connect(delayWet);
        delayWet.connect(offline.destination);

        // White noise buffer for crisp snare & hi-hat synthesis
        const noiseLen = Math.round(sampleRate * 0.5);
        const noiseBuf = offline.createBuffer(1, noiseLen, sampleRate);
        const noiseCh = noiseBuf.getChannelData(0);
        for (let i = 0; i < noiseLen; i += 1) {
          noiseCh[i] = Math.random() * 2 - 1;
        }

        // 8-Bar Electronic Gaming Progression: Am -> F -> C -> G -> Am -> F -> Dm -> Em/G
        const bars: Array<{
          bassRoot: number;
          pad: number[];
          arp: number[];
          lead: Array<{ beat: number; f: number; d: number }>;
        }> = [
          // Bar 0: A Minor
          {
            bassRoot: 110.0, // A2
            pad: [220.0, 261.63, 329.63, 392.0],
            arp: [440.0, 523.25, 659.25, 880.0],
            lead: [
              { beat: 0.0, f: 880.0, d: 0.44 },
              { beat: 0.75, f: 783.99, d: 0.35 },
              { beat: 1.5, f: 659.25, d: 0.44 },
              { beat: 2.0, f: 783.99, d: 0.44 },
              { beat: 2.75, f: 880.0, d: 0.55 },
              { beat: 3.5, f: 1046.5, d: 0.42 },
            ],
          },
          // Bar 1: F Major
          {
            bassRoot: 87.31, // F2
            pad: [174.61, 220.0, 261.63, 329.63],
            arp: [349.23, 440.0, 523.25, 698.46],
            lead: [
              { beat: 0.0, f: 880.0, d: 0.68 },
              { beat: 1.0, f: 783.99, d: 0.44 },
              { beat: 1.5, f: 698.46, d: 0.44 },
              { beat: 2.25, f: 659.25, d: 0.48 },
              { beat: 3.0, f: 523.25, d: 0.75 },
            ],
          },
          // Bar 2: C Major
          {
            bassRoot: 130.81, // C3
            pad: [261.63, 329.63, 392.0, 493.88],
            arp: [523.25, 659.25, 783.99, 1046.5],
            lead: [
              { beat: 0.0, f: 783.99, d: 0.45 },
              { beat: 0.75, f: 880.0, d: 0.45 },
              { beat: 1.5, f: 1046.5, d: 0.65 },
              { beat: 2.5, f: 987.77, d: 0.45 },
              { beat: 3.25, f: 783.99, d: 0.65 },
            ],
          },
          // Bar 3: G Major
          {
            bassRoot: 98.0, // G2
            pad: [196.0, 246.94, 293.66, 392.0],
            arp: [392.0, 493.88, 587.33, 783.99],
            lead: [
              { beat: 0.0, f: 783.99, d: 0.65 },
              { beat: 1.0, f: 659.25, d: 0.44 },
              { beat: 1.75, f: 587.33, d: 0.48 },
              { beat: 2.5, f: 659.25, d: 0.44 },
              { beat: 3.25, f: 783.99, d: 0.65 },
            ],
          },
          // Bar 4: A Minor (Lift)
          {
            bassRoot: 110.0,
            pad: [220.0, 261.63, 329.63, 440.0],
            arp: [440.0, 523.25, 659.25, 880.0],
            lead: [
              { beat: 0.0, f: 880.0, d: 0.44 },
              { beat: 0.5, f: 1046.5, d: 0.44 },
              { beat: 1.25, f: 1174.66, d: 0.62 },
              { beat: 2.25, f: 1046.5, d: 0.44 },
              { beat: 3.0, f: 880.0, d: 0.78 },
            ],
          },
          // Bar 5: F Major
          {
            bassRoot: 87.31,
            pad: [174.61, 220.0, 261.63, 349.23],
            arp: [349.23, 440.0, 523.25, 698.46],
            lead: [
              { beat: 0.0, f: 1046.5, d: 0.52 },
              { beat: 0.75, f: 880.0, d: 0.45 },
              { beat: 1.5, f: 783.99, d: 0.52 },
              { beat: 2.25, f: 880.0, d: 0.52 },
              { beat: 3.0, f: 1046.5, d: 0.82 },
            ],
          },
          // Bar 6: D Minor
          {
            bassRoot: 73.42, // D2
            pad: [146.83, 220.0, 261.63, 349.23],
            arp: [293.66, 349.23, 440.0, 587.33],
            lead: [
              { beat: 0.0, f: 1174.66, d: 0.65 },
              { beat: 1.0, f: 1046.5, d: 0.44 },
              { beat: 1.75, f: 880.0, d: 0.52 },
              { beat: 2.5, f: 783.99, d: 0.48 },
              { beat: 3.25, f: 698.46, d: 0.65 },
            ],
          },
          // Bar 7: E Minor -> G Turnaround (Seamless Lead-In back to Bar 0)
          {
            bassRoot: 98.0, // G2
            pad: [196.0, 246.94, 329.63, 392.0],
            arp: [392.0, 493.88, 587.33, 783.99],
            lead: [
              { beat: 0.0, f: 783.99, d: 0.48 },
              { beat: 0.75, f: 880.0, d: 0.45 },
              { beat: 1.5, f: 987.77, d: 0.65 },
              { beat: 2.5, f: 1046.5, d: 0.48 },
              { beat: 3.25, f: 987.77, d: 0.68 },
            ],
          },
        ];

        bars.forEach((bar, barIdx) => {
          const barStart = barIdx * barDur;

          // Continuous Lush Pad overlapping bar boundaries
          this.renderGamingPad(offline, masterBus, bar.pad, barStart, barDur + 0.12);

          // Driving 4-beat Kick, Snare & Hi-Hats
          for (let beat = 0; beat < 4; beat += 1) {
            const bt = barStart + beat * beatDur;
            this.renderKick(offline, masterBus, bt);
            if (beat === 1 || beat === 3) {
              this.renderSnare(offline, masterBus, noiseBuf, bt);
            }
            // Offbeat open hat + light closed hat pulse
            this.renderHiHat(offline, masterBus, noiseBuf, bt + beatDur * 0.5, true, 1.0);
            if (barIdx === 3 || barIdx === 7 || beat % 2 === 1) {
              this.renderHiHat(offline, masterBus, noiseBuf, bt + beatDur * 0.25, false, 0.55);
              this.renderHiHat(offline, masterBus, noiseBuf, bt + beatDur * 0.75, false, 0.65);
            }
          }

          // Energetic 8th-Note Octave Gaming Synth Bassline
          for (let step = 0; step < 8; step += 1) {
            const st = barStart + step * (beatDur * 0.5);
            const bassFreq = step % 2 === 0 ? bar.bassRoot * 0.5 : bar.bassRoot;
            this.renderGamingBass(offline, masterBus, bassFreq, st, beatDur * 0.46);
          }

          // Crisp 16th-Note Arcade Pluck Arpeggio
          for (let sub = 0; sub < 16; sub += 1) {
            const at = barStart + sub * (beatDur * 0.25);
            const note = bar.arp[sub % bar.arp.length];
            const pan = sub % 2 === 0 ? -0.22 : 0.22;
            this.renderGamingArp(offline, masterBus, note, at, 0.14, pan);
          }

          // Catchy Gaming Synth Lead Melody
          bar.lead.forEach((n) => {
            this.renderGamingLead(offline, masterBus, n.f, barStart + n.beat * beatDur, n.d);
          });
        });

        const rendered = await offline.startRendering();

        // Fold reverb/pad tail (16.0s..18.0s) cleanly onto start (0.0s..2.0s) for 100% seamless loop
        const seamless = offline.createBuffer(2, loopFrames, sampleRate);
        const tailFrames = totalFrames - loopFrames;
        let maxAbs = 0.001;

        for (let ch = 0; ch < 2; ch += 1) {
          const srcData = rendered.getChannelData(ch);
          const dstData = seamless.getChannelData(ch);
          for (let i = 0; i < loopFrames; i += 1) {
            let sample = srcData[i];
            if (i < tailFrames) {
              sample += srcData[loopFrames + i];
            }
            dstData[i] = sample;
            const abs = Math.abs(sample);
            if (abs > maxAbs) maxAbs = abs;
          }
        }

        // Gentle normalization so track stays loud, punchy & clipping-free
        const normScale = Math.min(1.15, 0.86 / maxAbs);
        for (let ch = 0; ch < 2; ch += 1) {
          const dstData = seamless.getChannelData(ch);
          for (let i = 0; i < loopFrames; i += 1) {
            dstData[i] *= normScale;
          }
        }

        this.bgLoopBuffer = seamless;
        return seamless;
      } catch {
        return null;
      } finally {
        this.bgLoopBufferPromise = null;
      }
    })();

    return this.bgLoopBufferPromise;
  }

  public startBgMusic() {
    if (typeof window === 'undefined' || this.bgMusicMuted || this.bgMusicVolume <= 0) return;
    this.bgShouldPlay = true;

    if (this.bgStopCleanupTimer !== null) {
      window.clearTimeout(this.bgStopCleanupTimer);
      this.bgStopCleanupTimer = null;
    }

    const ctx = this.ensureBgCtx();
    if (!ctx || !this.bgMasterGain) return;

    const launchLoop = async () => {
      if (!this.bgShouldPlay || this.bgMusicMuted || this.bgMusicVolume <= 0) return;

      if (this.bgMasterGain) {
        this.bgMasterGain.gain.setTargetAtTime(this.computeBgGain(), ctx.currentTime, 0.08);
      }

      // Already playing seamlessly on the audio thread — never restart or interrupt!
      if (this.bgSourceNode) return;

      const loopBuf = await this.getOrRenderLoopBuffer(ctx.sampleRate || 44100);
      if (!loopBuf || !this.bgShouldPlay || this.bgMusicMuted || this.bgMusicVolume <= 0) return;
      if (this.bgSourceNode || !this.bgMasterGain) return;

      const src = ctx.createBufferSource();
      src.buffer = loopBuf;
      src.loop = true;
      src.onended = () => {
        if (this.bgSourceNode === src) {
          this.bgSourceNode = null;
        }
      };
      src.connect(this.bgMasterGain);
      src.start(0);
      this.bgSourceNode = src;
    };

    if (ctx.state === 'suspended') {
      ctx.resume()
        .then(() => launchLoop())
        .catch(() => {});
      return;
    }

    void launchLoop();
  }

  public stopBgMusic() {
    this.bgShouldPlay = false;
    if (this.bgCtx && this.bgMasterGain) {
      this.bgMasterGain.gain.setTargetAtTime(0, this.bgCtx.currentTime, 0.06);
    }
    if (this.bgSourceNode) {
      const nodeToStop = this.bgSourceNode;
      if (this.bgStopCleanupTimer !== null) {
        window.clearTimeout(this.bgStopCleanupTimer);
      }
      this.bgStopCleanupTimer = window.setTimeout(() => {
        if (!this.bgShouldPlay && this.bgSourceNode === nodeToStop) {
          try {
            nodeToStop.stop();
            nodeToStop.disconnect();
          } catch {
            // Ignore
          }
          this.bgSourceNode = null;
        }
      }, 150);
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
      this.bgMasterGain.gain.setTargetAtTime(this.computeBgGain(), this.bgCtx.currentTime, 0.05);
    }
    this.startBgMusic();
  }

  private createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const len = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < len; i += 1) {
      ch[i] = Math.random() * 2 - 1;
    }
    return buf;
  }

  playChip() {
    this.vibrate(10);
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1100, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1750, ctx.currentTime + 0.045);
    gain.gain.setValueAtTime(0.42, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.065);
    osc.connect(gain);
    gain.connect(dest);
    osc.start();
    osc.stop(ctx.currentTime + 0.07);
  }

  playCard() {
    this.vibrate(15);
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(180, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.36, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.095);
    osc.connect(gain);
    gain.connect(dest);
    osc.start();
    osc.stop(ctx.currentTime + 0.1);
  }

  playTick() {
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(620, ctx.currentTime);
    gain.gain.setValueAtTime(0.22, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.035);
    osc.connect(gain);
    gain.connect(dest);
    osc.start();
    osc.stop(ctx.currentTime + 0.04);
  }

  playTigerRoar() {
    this.vibrate([45, 25, 75]);
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const now = ctx.currentTime;
    const dur = 1.18;

    // 1. Deep Bengal Tiger guttural vocal cord growl + AM rumble LFO
    const growlMain = ctx.createOscillator();
    const growlSub = ctx.createOscillator();
    const lfo = ctx.createOscillator();
    const lfoDepth = ctx.createGain();
    const growlFilter = ctx.createBiquadFilter();
    const growlGain = ctx.createGain();

    growlMain.type = 'sawtooth';
    growlMain.frequency.setValueAtTime(155, now);
    growlMain.frequency.exponentialRampToValueAtTime(92, now + 0.32);
    growlMain.frequency.exponentialRampToValueAtTime(58, now + dur);

    growlSub.type = 'triangle';
    growlSub.frequency.setValueAtTime(78, now);
    growlSub.frequency.exponentialRampToValueAtTime(46, now + dur);

    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(28, now);
    lfo.frequency.linearRampToValueAtTime(19, now + dur);
    lfoDepth.gain.setValueAtTime(24, now);
    lfo.connect(lfoDepth);
    lfoDepth.connect(growlMain.frequency);

    growlFilter.type = 'lowpass';
    growlFilter.frequency.setValueAtTime(920, now);
    growlFilter.frequency.exponentialRampToValueAtTime(340, now + dur);
    growlFilter.Q.value = 3.2;

    growlGain.gain.setValueAtTime(0.001, now);
    growlGain.gain.linearRampToValueAtTime(0.85, now + 0.08);
    growlGain.gain.setValueAtTime(0.75, now + 0.42);
    growlGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    growlMain.connect(growlFilter);
    growlSub.connect(growlFilter);
    growlFilter.connect(growlGain);
    growlGain.connect(dest);

    growlMain.start(now);
    growlSub.start(now);
    lfo.start(now);
    growlMain.stop(now + dur + 0.03);
    growlSub.stop(now + dur + 0.03);
    lfo.stop(now + dur + 0.03);

    // 2. Breathy Tiger snarl formant roar layer
    const noise = ctx.createBufferSource();
    noise.buffer = this.createNoiseBuffer(ctx, dur);
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(540, now);
    bp.frequency.exponentialRampToValueAtTime(1050, now + 0.22);
    bp.frequency.exponentialRampToValueAtTime(360, now + dur);
    bp.Q.value = 2.2;

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.001, now);
    noiseGain.gain.linearRampToValueAtTime(0.72, now + 0.09);
    noiseGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    noise.connect(bp);
    bp.connect(noiseGain);
    noiseGain.connect(dest);
    noise.start(now);
    noise.stop(now + dur + 0.02);
  }

  playDragonRoar() {
    this.vibrate([30, 20, 45, 20, 85]);
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const now = ctx.currentTime;
    const dur = 1.32;

    // 1. Thunderous Dragon cry (fierce soaring resonance + vibrato)
    const cryA = ctx.createOscillator();
    const cryB = ctx.createOscillator();
    const vibrato = ctx.createOscillator();
    const vibGain = ctx.createGain();
    const cryFilter = ctx.createBiquadFilter();
    const cryGain = ctx.createGain();

    cryA.type = 'sawtooth';
    cryA.frequency.setValueAtTime(340, now);
    cryA.frequency.exponentialRampToValueAtTime(690, now + 0.22);
    cryA.frequency.exponentialRampToValueAtTime(195, now + dur);

    cryB.type = 'square';
    cryB.frequency.setValueAtTime(170, now);
    cryB.frequency.exponentialRampToValueAtTime(345, now + 0.22);
    cryB.frequency.exponentialRampToValueAtTime(98, now + dur);

    vibrato.type = 'sine';
    vibrato.frequency.setValueAtTime(34, now);
    vibGain.gain.setValueAtTime(32, now);
    vibrato.connect(vibGain);
    vibGain.connect(cryA.frequency);

    cryFilter.type = 'bandpass';
    cryFilter.frequency.setValueAtTime(1200, now);
    cryFilter.frequency.exponentialRampToValueAtTime(2200, now + 0.28);
    cryFilter.frequency.exponentialRampToValueAtTime(520, now + dur);
    cryFilter.Q.value = 1.8;

    cryGain.gain.setValueAtTime(0.001, now);
    cryGain.gain.linearRampToValueAtTime(0.82, now + 0.06);
    cryGain.gain.setValueAtTime(0.68, now + 0.45);
    cryGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    cryA.connect(cryFilter);
    cryB.connect(cryFilter);
    cryFilter.connect(cryGain);
    cryGain.connect(dest);

    cryA.start(now);
    cryB.start(now);
    vibrato.start(now);
    cryA.stop(now + dur + 0.03);
    cryB.stop(now + dur + 0.03);
    vibrato.stop(now + dur + 0.03);

    // 2. Deep chest sub-boom + lightning-fire breath sweep
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(125, now);
    boom.frequency.exponentialRampToValueAtTime(40, now + 0.85);
    boomGain.gain.setValueAtTime(0.75, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    boom.connect(boomGain);
    boomGain.connect(dest);
    boom.start(now);
    boom.stop(now + 0.92);

    const breath = ctx.createBufferSource();
    breath.buffer = this.createNoiseBuffer(ctx, dur);
    const hp = ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.frequency.setValueAtTime(2800, now);
    hp.frequency.exponentialRampToValueAtTime(750, now + dur);
    hp.Q.value = 1.3;
    const breathGain = ctx.createGain();
    breathGain.gain.setValueAtTime(0.001, now);
    breathGain.gain.linearRampToValueAtTime(0.66, now + 0.08);
    breathGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    breath.connect(hp);
    hp.connect(breathGain);
    breathGain.connect(dest);
    breath.start(now);
    breath.stop(now + dur + 0.02);
  }

  playWin() {
    this.vibrate([20, 40, 30]);
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = ctx.currentTime + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.55, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  playLose() {
    this.vibrate(35);
    const ctx = this.getCtx();
    if (!ctx) return;
    const dest = this.getSfxDest(ctx);
    const notes = [310, 230];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      const t = ctx.currentTime + idx * 0.1;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.32, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.22);
    });
  }
}

export const casinoSound = new CasinoAudioEngine();
