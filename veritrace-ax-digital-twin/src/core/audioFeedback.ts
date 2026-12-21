/**
 * Procedural Web Audio synthesizer emulating the ESP32 active piezo buzzer.
 * Runs 100% locally with zero external audio files.
 */

class BuzzerAudio {
  private ctx: AudioContext | null = null;
  public enabled = true;

  private ensureContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(freq: number, startOffset: number, duration: number, type: OscillatorType, gainPeak = 0.08) {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + startOffset);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime + startOffset);
    gain.gain.exponentialRampToValueAtTime(gainPeak, ctx.currentTime + startOffset + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(ctx.currentTime + startOffset);
    osc.stop(ctx.currentTime + startOffset + duration + 0.02);
  }

  /** Green pass confirmation chirp */
  pass() {
    this.tone(1480, 0, 0.08, 'sine', 0.06);
    this.tone(1975, 0.09, 0.11, 'sine', 0.065);
  }

  /** Yellow re-verify / maintenance trigger double-beep */
  warn() {
    this.tone(880, 0, 0.11, 'triangle', 0.07);
    this.tone(740, 0.14, 0.14, 'triangle', 0.07);
  }

  /** Red fault / blocked / quality hold buzzer */
  alarm() {
    this.tone(420, 0, 0.16, 'square', 0.05);
    this.tone(360, 0.19, 0.22, 'square', 0.055);
  }

  /** Mechanical click / tool confirmation */
  click() {
    this.tone(1100, 0, 0.04, 'triangle', 0.035);
  }
}

export const buzzer = new BuzzerAudio();
