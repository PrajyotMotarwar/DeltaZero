export interface LapSample {
  progress: number;
  time: number;
  speed: number;
  throttle: number;
  brake: number;
  gear: number;
}

export interface LapTrace {
  lap: number;
  samples: LapSample[];
}

/** Interpolate only within a recorded lap. Missing distance has no time estimate. */
export function sampleLapAt(samples: readonly LapSample[], progress: number): LapSample | null {
  if (!samples.length || progress < samples[0].progress || progress > samples[samples.length - 1].progress) return null;
  let lo = 0;
  let hi = samples.length - 1;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (samples[mid].progress < progress) lo = mid + 1;
    else hi = mid;
  }
  const b = samples[lo];
  if (b.progress === progress || lo === 0) return b;
  const a = samples[lo - 1];
  const f = (progress - a.progress) / (b.progress - a.progress);
  const mix = (x: number, y: number) => x + (y - x) * f;
  return {
    progress, time: mix(a.time, b.time), speed: mix(a.speed, b.speed),
    throttle: mix(a.throttle, b.throttle), brake: mix(a.brake, b.brake),
    gear: f < 0.5 ? a.gear : b.gear,
  };
}

/** Record at fixed distance intervals, interpolating across the finish line. */
export class LapRecorder {
  current: LapSample[] = [];
  laps: LapTrace[] = [];
  private previous: LapSample | null = null;
  private nextIndex = 0;

  reset() {
    this.current = [];
    this.laps = [];
    this.previous = null;
    this.nextIndex = 0;
  }

  record(sample: LapSample, lap: number) {
    const prev = this.previous;
    if (!prev) {
      this.previous = sample;
      this.nextIndex = Math.ceil(sample.progress * 200);
      if (this.nextIndex / 200 === sample.progress) {
        this.current.push(sample);
        this.nextIndex++;
      }
      return;
    }
    const wrapped = sample.progress < prev.progress;
    const end = sample.progress + (wrapped ? 1 : 0);
    const endTime = sample.time;
    const interpolate = (p: number): LapSample => {
      const f = (p - prev.progress) / Math.max(1e-12, end - prev.progress);
      const mix = (a: number, b: number) => a + (b - a) * f;
      return {
        progress: p, time: mix(prev.time, endTime), speed: mix(prev.speed, sample.speed),
        throttle: mix(prev.throttle, sample.throttle), brake: mix(prev.brake, sample.brake),
        gear: f < 0.5 ? prev.gear : sample.gear,
      };
    };
    while (this.nextIndex <= 200 && this.nextIndex / 200 <= end) {
      this.current.push(interpolate(this.nextIndex / 200));
      this.nextIndex++;
    }
    if (wrapped) {
      const finish = interpolate(1);
      if (this.current[0]?.progress === 0) {
        this.laps = [...this.laps, { lap, samples: this.current }].slice(-20);
      }
      this.current = [{ ...finish, progress: 0, time: 0 }];
      this.nextIndex = 1;
      while (this.nextIndex / 200 <= sample.progress) {
        const point = interpolate(1 + this.nextIndex / 200);
        this.current.push({ ...point, progress: this.nextIndex / 200, time: point.time - finish.time });
        this.nextIndex++;
      }
      this.previous = { ...sample, time: sample.time - finish.time };
    } else {
      this.previous = sample;
    }
  }
}
