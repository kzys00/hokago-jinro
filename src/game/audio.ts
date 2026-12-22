/** Procedural Web Audio API synthesizer for Japanese school ambience & SFX (zero external audio files). */
class SchoolAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private volume = 0.55;
  private muted = false;
  private unlocked = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || !this.unlocked) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.volume;
        this.masterGain.connect(this.ctx.destination);
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock() {
    this.unlocked = true;
    this.ensureContext();
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain) {
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
    }
  }

  public setMuted(m: boolean) {
    this.muted = m;
    if (this.masterGain) {
      this.masterGain.gain.value = m ? 0 : this.volume;
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getVolume(): number {
    return this.volume;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gainVal: number,
    delay = 0,
    endFreq?: number
  ) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainVal, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  private playNoise(duration: number, gainVal: number, filterFreq: number, filterType: BiquadFilterType = 'bandpass', delay = 0) {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < sampleCount; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = filterFreq;
    filter.Q.value = 1.6;
    const g = ctx.createGain();
    const t0 = ctx.currentTime + delay;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(gainVal, t0 + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(t0);
    src.stop(t0 + duration + 0.02);
  }

  /** Classic Japanese school chime: キーンコーンカーンコーン (Westminster quarters) */
  public playSchoolChime(full = true) {
    const notes = full
      ? [
          { f: 659.25, t: 0, d: 0.7 }, // E5
          { f: 523.25, t: 0.55, d: 0.7 }, // C5
          { f: 587.33, t: 1.1, d: 0.7 }, // D5
          { f: 392.0, t: 1.65, d: 1.25 }, // G4
        ]
      : [
          { f: 659.25, t: 0, d: 0.5 },
          { f: 523.25, t: 0.4, d: 0.65 },
        ];
    for (const n of notes) {
      this.playTone(n.f, n.d, 'sine', 0.22, n.t);
      this.playTone(n.f * 2, n.d * 0.6, 'triangle', 0.05, n.t);
    }
  }

  public playTap() {
    this.playTone(540 + (Math.random() - 0.5) * 40, 0.06, 'triangle', 0.12);
  }

  public playChalk() {
    this.playNoise(0.11, 0.09, 2600 + Math.random() * 500, 'bandpass');
    this.playTone(1200 + Math.random() * 250, 0.05, 'sine', 0.025);
  }

  public playFootstep(outdoor = false) {
    const pitchJitter = 0.92 + Math.random() * 0.16;
    if (outdoor) {
      this.playNoise(0.065, 0.055, 620 * pitchJitter, 'lowpass');
    } else {
      this.playTone(130 * pitchJitter, 0.045, 'triangle', 0.05, 0, 72);
      this.playNoise(0.04, 0.03, 950 * pitchJitter, 'bandpass');
    }
  }

  public playCountdownTick(final = false) {
    if (final) {
      this.playTone(880, 0.45, 'sine', 0.22);
      this.playTone(1320, 0.35, 'triangle', 0.08);
    } else {
      this.playTone(620, 0.12, 'sine', 0.14);
    }
  }

  public playTaskComplete() {
    this.playTone(523.25, 0.2, 'sine', 0.16, 0);
    this.playTone(659.25, 0.22, 'sine', 0.16, 0.09);
    this.playTone(783.99, 0.42, 'sine', 0.2, 0.18);
  }

  public playShutter() {
    this.playNoise(0.05, 0.24, 2400, 'highpass', 0);
    this.playTone(900, 0.03, 'square', 0.06, 0, 280);
    this.playNoise(0.07, 0.18, 1700, 'bandpass', 0.06);
  }

  public playEmergencyBell() {
    for (let i = 0; i < 6; i++) {
      this.playTone(1080, 0.09, 'square', 0.11, i * 0.12);
      this.playTone(1420, 0.09, 'triangle', 0.08, i * 0.12 + 0.05);
    }
  }

  public playBlackout() {
    this.playTone(320, 0.55, 'sawtooth', 0.12, 0, 55);
    this.playNoise(0.28, 0.14, 300, 'lowpass', 0);
  }

  public playKill() {
    this.playTone(190, 0.28, 'sawtooth', 0.14, 0, 62);
    this.playNoise(0.18, 0.16, 520, 'bandpass', 0.02);
  }

  public playProtectSuccess() {
    this.playTone(587.33, 0.2, 'sine', 0.16, 0);
    this.playTone(783.99, 0.28, 'triangle', 0.14, 0.08);
    this.playTone(1174.66, 0.45, 'sine', 0.11, 0.16);
  }

  public playVoteConfirm() {
    this.playTone(480, 0.08, 'triangle', 0.14, 0);
    this.playTone(720, 0.14, 'sine', 0.13, 0.06);
  }

  public playDrumRoll(durationSec = 1.1) {
    const steps = Math.max(6, Math.floor(durationSec / 0.065));
    for (let i = 0; i < steps; i++) {
      const t = i * 0.065;
      const accent = 0.04 + (i / steps) * 0.08;
      this.playNoise(0.04, accent, 320 + (i % 2) * 90, 'bandpass', t);
    }
    this.playTone(146.8, 0.45, 'triangle', 0.18, durationSec, 98);
    this.playNoise(0.22, 0.18, 900, 'lowpass', durationSec);
  }

  public playSabotageFix() {
    this.playTone(440, 0.1, 'square', 0.07, 0);
    this.playTone(659.25, 0.12, 'sine', 0.14, 0.07);
    this.playTone(880, 0.26, 'triangle', 0.16, 0.14);
  }

  public playResultFanfare(studentsWon: boolean) {
    if (studentsWon) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((f, i) => {
        this.playTone(f, 0.45, 'triangle', 0.18, i * 0.13);
        this.playTone(f * 0.5, 0.55, 'sine', 0.08, i * 0.13);
      });
    } else {
      const notes = [392, 349.23, 311.13, 261.63];
      notes.forEach((f, i) => {
        this.playTone(f, 0.5, 'sawtooth', 0.09, i * 0.17);
        this.playTone(f * 0.5, 0.6, 'sine', 0.11, i * 0.17);
      });
    }
  }

  // ===== Tactile Mini-Game & Carry SFX (Part B-1) =====
  public playClick() {
    this.playTone(980 + Math.random() * 140, 0.032, 'triangle', 0.11, 0, 420);
    this.playNoise(0.018, 0.06, 2800, 'highpass');
  }

  public playSnap() {
    this.playTone(420, 0.045, 'square', 0.06, 0, 880);
    this.playTone(880, 0.075, 'sine', 0.14, 0.025, 1120);
  }

  public playScrub() {
    this.playNoise(0.055, 0.055, 1500 + Math.random() * 700, 'bandpass');
  }

  public playBeep(freq = 760) {
    this.playTone(freq, 0.07, 'sine', 0.12);
  }

  public playErrorBuzz() {
    this.playTone(170, 0.14, 'sawtooth', 0.11, 0, 128);
    this.playTone(135, 0.16, 'square', 0.06, 0.08, 108);
  }

  public playShockWarn() {
    this.playTone(820, 0.08, 'sawtooth', 0.09, 0, 480);
    this.playTone(960, 0.11, 'triangle', 0.12, 0.08, 640);
  }

  public playDialTick(pitchBoost = 0) {
    this.playTone(620 + pitchBoost * 240, 0.022, 'triangle', 0.085, 0, 320);
  }

  public playTapeZip() {
    this.playNoise(0.14, 0.09, 2400, 'bandpass', 0);
    this.playTone(540, 0.09, 'sine', 0.05, 0.02, 1100);
  }

  public playCarryPickup() {
    this.playTone(392, 0.09, 'triangle', 0.13, 0);
    this.playTone(523.25, 0.14, 'sine', 0.15, 0.07);
    this.playTone(659.25, 0.18, 'sine', 0.14, 0.14);
  }

  public playCarryDrop() {
    this.playTone(220, 0.09, 'triangle', 0.14, 0, 110);
    this.playNoise(0.08, 0.09, 650, 'lowpass');
    this.playTone(587.33, 0.18, 'sine', 0.13, 0.06);
  }

  // ===== Part B-4 Continuous Feedback Tone (un_feedback) =====
  private feedbackOsc: OscillatorNode | null = null;
  private feedbackGain: GainNode | null = null;

  public updateFeedbackSqueal(intensity: number, freq = 2480) {
    const clamped = Math.max(0, Math.min(1, intensity));
    if (clamped <= 0.02) {
      this.stopFeedbackSqueal();
      return;
    }
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    try {
      if (!this.feedbackOsc || !this.feedbackGain) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.value = 0.0001;
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start();
        this.feedbackOsc = osc;
        this.feedbackGain = g;
      }
      this.feedbackOsc.frequency.setTargetAtTime(freq, ctx.currentTime, 0.04);
      this.feedbackGain.gain.setTargetAtTime(clamped * 0.075, ctx.currentTime, 0.05);
    } catch {
      this.stopFeedbackSqueal();
    }
  }

  public stopFeedbackSqueal() {
    if (this.feedbackOsc) {
      try {
        this.feedbackOsc.stop();
        this.feedbackOsc.disconnect();
      } catch {
        // ignore stop errors
      }
      this.feedbackOsc = null;
    }
    if (this.feedbackGain) {
      try {
        this.feedbackGain.disconnect();
      } catch {
        // ignore
      }
      this.feedbackGain = null;
    }
  }
}

export const schoolAudio = new SchoolAudio();
