import { useMemo, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { sampleLapAt, type LapRecorder } from '../sim/lapTiming';

export function LapComparison({ recorder }: { recorder: LapRecorder }) {
  const [referenceLap, setReferenceLap] = useState<number | null>(null);
  const [comparisonLap, setComparisonLap] = useState<number | null>(null);
  const [metric, setMetric] = useState<'delta' | 'speed' | 'throttle' | 'brake' | 'gear'>('delta');
  const laps = recorder.laps;
  const fastest = laps.reduce<typeof laps[number] | undefined>((best, lap) =>
    !best || lap.samples.at(-1)!.time < best.samples.at(-1)!.time ? lap : best, undefined);
  const reference = laps.find(l => l.lap === referenceLap) ?? fastest;
  const comparison = laps.find(l => l.lap === comparisonLap);
  const samples = comparison?.samples ?? recorder.current;
  const data = useMemo(() => {
    if (!reference) return [];
    return Array.from({ length: 201 }, (_, i) => {
      const progress = i / 200;
      const a = sampleLapAt(reference.samples, progress);
      const b = sampleLapAt(samples, progress);
      return {
        distance: progress * 100,
        reference: a ? metric === 'delta' ? 0 : a[metric] : null,
        comparison: a && b ? metric === 'delta' ? b.time - a.time : b[metric] : null,
      };
    });
  }, [reference, samples, samples.length, metric]);
  const sectors = [0, 0.34, 0.68, 1].map(p => ({
    ref: reference && sampleLapAt(reference.samples, p),
    cmp: sampleLapAt(samples, p),
  }));
  return <div className="space-y-3 text-zinc-100">
    <p className="text-xs text-zinc-400">Simulated telemetry · aligned by distance. Positive delta means the comparison is slower.</p>
    {!reference ? <p className="text-sm">Complete a lap to establish a reference.</p> : <>
      <div className="flex flex-wrap gap-3 text-xs">
        <label>Reference <select className="bg-zinc-900 p-1" value={reference.lap} onChange={e => setReferenceLap(+e.target.value)}>
          {laps.map(l => <option key={l.lap} value={l.lap}>Lap {l.lap}</option>)}
        </select></label>
        <label>Compare <select className="bg-zinc-900 p-1" value={comparisonLap ?? 'live'} onChange={e => setComparisonLap(e.target.value === 'live' ? null : +e.target.value)}>
          <option value="live">Current lap</option>
          {laps.map(l => <option key={l.lap} value={l.lap}>Lap {l.lap}</option>)}
        </select></label>
        <label>Trace <select className="bg-zinc-900 p-1" value={metric} onChange={e => setMetric(e.target.value as typeof metric)}>
          <option value="delta">Time delta (s)</option><option value="speed">Speed (km/h)</option>
          <option value="throttle">Throttle (%)</option><option value="brake">Brake (%)</option><option value="gear">Gear</option>
        </select></label>
      </div>
      <div className="h-52">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data}>
            <CartesianGrid stroke="#30343b" strokeDasharray="3 3" />
            <XAxis dataKey="distance" type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 10, fill: '#a1a1aa' }} />
            <YAxis tick={{ fontSize: 10, fill: '#a1a1aa' }} />
            <Tooltip contentStyle={{ background: '#18181b', border: '1px solid #3f3f46' }} />
            <Line dataKey="reference" stroke="#38bdf8" dot={false} isAnimationActive={false} />
            <Line dataKey="comparison" stroke="#f87171" dot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="grid grid-cols-3 gap-2 text-xs">
        {[0, 1, 2].map(i => {
          const a = sectors[i].ref, b = sectors[i + 1].ref;
          const c = sectors[i].cmp, d = sectors[i + 1].cmp;
          const delta = a && b && c && d ? (d.time - c.time) - (b.time - a.time) : null;
          return <div key={i} className="rounded bg-zinc-900 p-2">Sector {i + 1} · {delta === null ? '—' : (delta >= 0 ? '+' : '') + delta.toFixed(3) + ' s'}</div>;
        })}
      </div>
      <p className="text-xs text-zinc-400">Blue · reference &nbsp; Red · comparison</p>
    </>}
  </div>;
}
