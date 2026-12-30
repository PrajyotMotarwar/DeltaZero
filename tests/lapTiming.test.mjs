import test from 'node:test';
import assert from 'node:assert/strict';
import { LapRecorder, sampleLapAt } from '../src/sim/lapTiming.ts';

const sample = (progress, time) => ({ progress, time, speed: 200, throttle: 80, brake: 0, gear: 5 });

test('interpolates elapsed time at equal distance without extrapolation', () => {
  const points = [sample(0, 0), sample(0.5, 40), sample(1, 85)];
  assert.equal(sampleLapAt(points, 0.25).time, 20);
  assert.equal(sampleLapAt(points, 0.75).time, 62.5);
  assert.equal(sampleLapAt(points, 1.1), null);
});

test('keeps finish and next-lap time separate', () => {
  const recorder = new LapRecorder();
  recorder.record(sample(0, 0), 1);
  recorder.record(sample(0.99, 99), 1);
  recorder.record(sample(0.01, 101), 1);
  assert.equal(recorder.laps.length, 1);
  assert.ok(Math.abs(recorder.laps[0].samples.at(-1).time - 100) < 1e-8);
  assert.ok(Math.abs(recorder.current[0].time) < 1e-8);
  assert.ok(Math.abs(recorder.current.at(-1).time - 1) < 1e-8);
  recorder.record(sample(0.02, 2), 2);
  assert.ok(Math.abs(sampleLapAt(recorder.current, 0.02).time - 2) < 1e-8);
});

test('does not publish an incomplete opening lap', () => {
  const recorder = new LapRecorder();
  recorder.record(sample(0.2, 0), 1);
  recorder.record(sample(0.99, 79), 1);
  recorder.record(sample(0.01, 81), 1);
  assert.equal(recorder.laps.length, 0);
});
