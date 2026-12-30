import { useEffect, useRef, useState } from 'react';
import type { SimulationEngine } from '../sim/engine';

type Clips = Partial<Record<'engine' | 'shift' | 'tire' | 'wind' | 'kerb', string>>;

/** Audio starts only after a user gesture. Missing exports use a quiet synthesized engine. */
class RaceAudio {
  private context = new AudioContext();
  private master = this.context.createGain();
  private oscillator = this.context.createOscillator();
  private synthGain = this.context.createGain();
  private buffers = new Map<keyof Clips, AudioBuffer>();
  private loops = new Map<keyof Clips, { source: AudioBufferSourceNode; gain: GainNode }>();
  private lastGear = 0;
  private closed = false;

  constructor() {
    this.master.gain.value = 0.22;
    this.master.connect(this.context.destination);
    this.oscillator.type = 'sawtooth';
    const filter = this.context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 550;
    this.synthGain.gain.value = 0.1;
    this.oscillator.connect(filter).connect(this.synthGain).connect(this.master);
    this.oscillator.start();
  }

  async load() {
    await this.context.resume();
    try {
      const response = await fetch('/assets/audio/manifest.json');
      if (!response.ok) return;
      const clips: Clips = await response.json();
      await Promise.all(Object.entries(clips).map(async ([name, path]) => {
        if (typeof path !== 'string' || !path.startsWith('/assets/audio/')) return;
        const file = await fetch(path);
        if (!file.ok) return;
        const buffer = await this.context.decodeAudioData(await file.arrayBuffer());
        if (this.closed) return;
        const key = name as keyof Clips;
        this.buffers.set(key, buffer);
        if (key === 'engine' || key === 'wind' || key === 'tire') {
          const source = this.context.createBufferSource();
          const gain = this.context.createGain();
          source.buffer = buffer;
          source.loop = true;
          gain.gain.value = 0;
          source.connect(gain).connect(this.master);
          source.start();
          this.loops.set(key, { source, gain });
          if (key === 'engine') this.synthGain.gain.value = 0;
        }
      }));
    } catch {
      // A missing or invalid export leaves the synthesized engine available.
    }
  }

  update(engine: SimulationEngine, paused: boolean) {
    const t = this.context.currentTime;
    const smooth = (param: AudioParam, value: number) => param.setTargetAtTime(value, t, 0.08);
    const speed = Math.min(1, engine.speedMs / 95);
    smooth(this.master.gain, paused ? 0 : 0.22);
    smooth(this.oscillator.frequency, Math.max(35, engine.rpm / 60 * 0.65));
    for (const [key, loop] of this.loops) {
      if (key === 'engine') {
        smooth(loop.source.playbackRate, Math.max(0.5, Math.min(2, engine.rpm / 11000)));
        smooth(loop.gain.gain, 0.35 + engine.throttle / 160);
      } else if (key === 'wind') smooth(loop.gain.gain, speed * speed * 0.35);
      else if (key === 'tire') smooth(loop.gain.gain, Math.min(0.4, Math.max(0, engine.lateralG - 2) * 0.1));
    }
    if (!paused && this.lastGear && this.lastGear !== engine.gear) this.oneShot('shift');
    this.lastGear = engine.gear;
  }

  private oneShot(key: keyof Clips) {
    const buffer = this.buffers.get(key);
    if (!buffer) return;
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.master);
    source.onended = () => source.disconnect();
    source.start();
  }

  close() {
    this.closed = true;
    this.oscillator.stop();
    for (const { source } of this.loops.values()) source.stop();
    void this.context.close();
  }
}

export function RaceAudioControl({ engine, paused = false }: { engine: SimulationEngine; paused?: boolean }) {
  const audio = useRef<RaceAudio | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState('');
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    const tick = () => {
      audio.current?.update(engine, pausedRef.current);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [enabled, engine]);
  useEffect(() => () => { audio.current?.close(); audio.current = null; }, []);
  const toggle = () => {
    if (audio.current) {
      audio.current.close();
      audio.current = null;
      setEnabled(false);
      return;
    }
    try {
      const instance = new RaceAudio();
      audio.current = instance;
      setEnabled(true);
      setError('');
      void instance.load().catch(() => {
        if (audio.current !== instance) return;
        instance.close();
        audio.current = null;
        setEnabled(false);
        setError('Audio unavailable');
      });
    } catch {
      setError('Audio unavailable');
    }
  };
  return <button className="glass-panel rounded-lg px-3 py-2 text-xs text-white" aria-pressed={enabled} onClick={toggle}>
    {error || (enabled ? 'Sound on' : 'Sound off')}
  </button>;
}
