/**
 * DeltaZero Web Audio API Racing Engine
 *
 * Uses a lightweight real-time procedural hybrid-V6 synthesizer as an immediate
 * fallback while approved Higgsfield audio exports are not yet placed in
 * /public/assets/audio/. Cleanly disposes all nodes on stop().
 */
export interface RacingAudioParams {
  rpm: number;
  speedKmh: number;
  throttle: number; // 0..100
  brake: number; // 0..100
  gear: number;
  lateralG: number;
  wetness: number; // 0..100
  frontLockup: boolean;
  ersDeployKw: number;
  paused: boolean;
}

export class RacingAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null;
  private engineOsc2: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private mgukOsc: OscillatorNode | null = null;
  private mgukGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private enabled = false;
  private lastGear = 1;

  isEnabled(): boolean {
    return this.enabled;
  }

  start(): void {
    if (this.enabled || typeof window === 'undefined') return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);

    // Dual-oscillator V6 hybrid engine body
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 1400;

    const engineGain = ctx.createGain();
    engineGain.gain.value = 0.14;

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.value = 160;

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = 320;

    osc1.connect(engineFilter);
    osc2.connect(engineFilter);
    engineFilter.connect(engineGain);
    engineGain.connect(master);

    // High-pitched MGU-K / turbo whine
    const mgukOsc = ctx.createOscillator();
    mgukOsc.type = 'sine';
    mgukOsc.frequency.value = 900;
    const mgukGain = ctx.createGain();
    mgukGain.gain.value = 0.0;
    mgukOsc.connect(mgukGain);
    mgukGain.connect(master);

    // Filtered noise for wind rush & wet spray ambience
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const windSource = ctx.createBufferSource();
    windSource.buffer = noiseBuffer;
    windSource.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 600;
    windFilter.Q.value = 0.9;

    const windGain = ctx.createGain();
    windGain.gain.value = 0.02;

    windSource.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);

    osc1.start();
    osc2.start();
    mgukOsc.start();
    windSource.start();

    this.ctx = ctx;
    this.masterGain = master;
    this.engineOsc1 = osc1;
    this.engineOsc2 = osc2;
    this.engineGain = engineGain;
    this.mgukOsc = mgukOsc;
    this.mgukGain = mgukGain;
    this.windSource = windSource;
    this.windFilter = windFilter;
    this.windGain = windGain;
    this.enabled = true;
  }

  update(params: RacingAudioParams): void {
    if (!this.enabled || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const muted = params.paused;
    this.masterGain.gain.setTargetAtTime(muted ? 0.0 : 0.22, now, 0.05);
    if (muted) return;

    // 3-cylinder firing order harmonic base freq for V6 at RPM
    const baseHz = Math.max(55, (params.rpm / 60) * 1.5);
    const throttleNorm = params.throttle / 100;
    const speedNorm = Math.min(1, params.speedKmh / 350);

    this.engineOsc1?.frequency.setTargetAtTime(baseHz, now, 0.03);
    this.engineOsc2?.frequency.setTargetAtTime(baseHz * 2.0, now, 0.03);
    this.engineGain?.gain.setTargetAtTime(0.06 + throttleNorm * 0.14, now, 0.04);

    // MGU-K whine rises with speed & deployment
    const ersActive = params.ersDeployKw > 0 ? 1 : 0;
    this.mgukOsc?.frequency.setTargetAtTime(650 + speedNorm * 1800, now, 0.05);
    this.mgukGain?.gain.setTargetAtTime(0.008 + ersActive * 0.025 + speedNorm * 0.012, now, 0.06);

    // Wind rush + wet spray noise
    const wetBoost = (params.wetness / 100) * 0.06;
    this.windFilter?.frequency.setTargetAtTime(380 + speedNorm * 1400, now, 0.06);
    this.windGain?.gain.setTargetAtTime(0.01 + speedNorm * 0.08 + wetBoost, now, 0.08);

    // Subtle gear-shift exhaust cut pop
    if (params.gear !== this.lastGear) {
      this.lastGear = params.gear;
      this.engineGain?.gain.setValueAtTime(0.02, now);
      this.engineGain?.gain.setTargetAtTime(0.08 + throttleNorm * 0.12, now + 0.045, 0.02);
    }
  }

  stop(): void {
    if (!this.enabled) return;
    try {
      this.engineOsc1?.stop();
      this.engineOsc2?.stop();
      this.mgukOsc?.stop();
      this.windSource?.stop();
      this.ctx?.close().catch(() => {});
    } catch {
      // ignore already-stopped nodes
    }
    this.ctx = null;
    this.masterGain = null;
    this.engineOsc1 = null;
    this.engineOsc2 = null;
    this.engineGain = null;
    this.mgukOsc = null;
    this.mgukGain = null;
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;
    this.enabled = false;
  }
}
