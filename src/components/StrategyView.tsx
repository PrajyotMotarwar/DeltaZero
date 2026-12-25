import React, { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CloudRain, Flag, Sparkles, Sun, Trophy, Zap } from 'lucide-react';
import { COMPOUND_SPECS } from '../sim/physics';
import { compareStrategies, optimizeStrategies } from '../sim/strategy';
import type {
  CarSetup,
  StrategyPlan,
  TireCompound,
  WeatherScenario,
} from '../types/sim';

interface StrategyViewProps {
  setup: CarSetup;
}

const COMPOUNDS: TireCompound[] = ['soft', 'medium', 'hard', 'intermediate', 'wet'];

function formatRaceTime(totalSec: number): string {
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${secs.toFixed(1).padStart(4, '0')}`;
  }
  return `${mins}:${secs.toFixed(1).padStart(4, '0')}`;
}

export const StrategyView: React.FC<StrategyViewProps> = ({ setup }) => {
  const [raceLaps, setRaceLaps] = useState(40);
  const [weather, setWeather] = useState<WeatherScenario>('dry');

  const [plans, setPlans] = useState<StrategyPlan[]>([
    {
      id: 'strat-a',
      name: 'Strategy A',
      color: '#ef4444',
      stints: [
        { compound: 'medium', endLap: 18 },
        { compound: 'hard', endLap: 40 },
      ],
    },
    {
      id: 'strat-b',
      name: 'Strategy B',
      color: '#38bdf8',
      stints: [
        { compound: 'soft', endLap: 13 },
        { compound: 'soft', endLap: 27 },
        { compound: 'medium', endLap: 40 },
      ],
    },
    {
      id: 'strat-c',
      name: 'Strategy C',
      color: '#22c55e',
      stints: [
        { compound: 'hard', endLap: 24 },
        { compound: 'soft', endLap: 40 },
      ],
    },
  ]);

  const [optSummary, setOptSummary] = useState<{
    oneStopText: string;
    twoStopText: string;
  } | null>(null);

  // Ensure final stint endLap always matches raceLaps
  const normalizedPlans = useMemo(
    () =>
      plans.map((p) => ({
        ...p,
        stints: p.stints.map((s, idx) =>
          idx === p.stints.length - 1
            ? { ...s, endLap: raceLaps }
            : { ...s, endLap: Math.min(s.endLap, raceLaps - (p.stints.length - 1 - idx) * 2) }
        ),
      })),
    [plans, raceLaps]
  );

  const { results, chartData } = useMemo(
    () => compareStrategies(normalizedPlans, raceLaps, weather, setup),
    [normalizedPlans, raceLaps, weather, setup]
  );

  const updatePlanStops = (planIdx: number, stops: 0 | 1 | 2) => {
    setPlans((prev) =>
      prev.map((p, i) => {
        if (i !== planIdx) return p;
        const c0 = p.stints[0]?.compound ?? 'medium';
        const c1 = p.stints[1]?.compound ?? 'hard';
        const c2 = p.stints[2]?.compound ?? 'soft';
        if (stops === 0) {
          return { ...p, stints: [{ compound: c0, endLap: raceLaps }] };
        }
        if (stops === 1) {
          return {
            ...p,
            stints: [
              { compound: c0, endLap: Math.round(raceLaps * 0.45) },
              { compound: c1, endLap: raceLaps },
            ],
          };
        }
        return {
          ...p,
          stints: [
            { compound: c0, endLap: Math.round(raceLaps * 0.3) },
            { compound: c1, endLap: Math.round(raceLaps * 0.65) },
            { compound: c2, endLap: raceLaps },
          ],
        };
      })
    );
  };

  const updateStintCompound = (
    planIdx: number,
    stintIdx: number,
    compound: TireCompound
  ) => {
    setPlans((prev) =>
      prev.map((p, i) =>
        i !== planIdx
          ? p
          : {
              ...p,
              stints: p.stints.map((s, si) => (si === stintIdx ? { ...s, compound } : s)),
            }
      )
    );
  };

  const updatePitLap = (planIdx: number, stintIdx: number, lap: number) => {
    setPlans((prev) =>
      prev.map((p, i) =>
        i !== planIdx
          ? p
          : {
              ...p,
              stints: p.stints.map((s, si) => (si === stintIdx ? { ...s, endLap: lap } : s)),
            }
      )
    );
  };

  const handleRunOptimizer = () => {
    const opt = optimizeStrategies(raceLaps, weather, setup);
    const fmtStints = (stints: StrategyPlan['stints']) =>
      stints
        .map((s, idx) => {
          const startLap = idx === 0 ? 1 : stints[idx - 1].endLap + 1;
          return idx < stints.length - 1
            ? `${COMPOUND_SPECS[s.compound].badgeText} (L${startLap}–${s.endLap})`
            : `${COMPOUND_SPECS[s.compound].badgeText} (L${startLap}–${raceLaps})`;
        })
        .join(' → ');

    setOptSummary({
      oneStopText: `${fmtStints(opt.oneStop.stints)} • ${formatRaceTime(
        opt.oneStopResult.totalTimeSec
      )}`,
      twoStopText: `${fmtStints(opt.twoStop.stints)} • ${formatRaceTime(
        opt.twoStopResult.totalTimeSec
      )}`,
    });

    // Apply optimal 1-stop to Strategy B and optimal 2-stop to Strategy C
    setPlans((prev) => [
      prev[0],
      { ...opt.oneStop, id: 'strat-b', name: 'Strategy B (Opt 1-Stop)', color: '#38bdf8' },
      { ...opt.twoStop, id: 'strat-c', name: 'Strategy C (Opt 2-Stop)', color: '#22c55e' },
    ]);
  };

  const fastestTime = Math.min(...results.map((r) => r.totalTimeSec));

  return (
    <div className="flex flex-col h-full bg-[#0e1015] border border-zinc-800/90 rounded-xl p-3.5 overflow-y-auto space-y-3">
      {/* Top Controls: Distance, Weather, Optimizer */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-950/80 border border-zinc-800 rounded-xl p-3">
        <div className="flex flex-wrap items-center gap-4">
          <div className="flex items-center gap-2">
            <Flag className="w-4 h-4 text-red-500" />
            <span className="text-xs font-bold uppercase tracking-wider text-zinc-100">
              Race Strategy Planner
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-zinc-400">Distance:</span>
            <input
              type="range"
              min={20}
              max={60}
              step={5}
              value={raceLaps}
              onChange={(e) => setRaceLaps(Number(e.target.value))}
              className="apex-slider w-24"
            />
            <span className="font-mono-tech text-xs font-bold text-white">{raceLaps} Laps</span>
          </div>

          <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-lg">
            {(
              [
                ['dry', 'Dry', Sun],
                ['light-rain', 'Light Rain', CloudRain],
                ['heavy-rain', 'Heavy Rain', CloudRain],
                ['mid-race-shower', 'Shower', CloudRain],
              ] as const
            ).map(([wId, label, Icon]) => (
              <button
                key={wId}
                onClick={() => setWeather(wId)}
                className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  weather === wId
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
              >
                <Icon className="w-3 h-3" />
                {label}
              </button>
            ))}
          </div>
        </div>

        <button
          onClick={handleRunOptimizer}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors shadow-lg shadow-red-950/40 cursor-pointer"
        >
          <Zap className="w-3.5 h-3.5" />
          Optimize 1-Stop & 2-Stop
        </button>
      </div>

      {optSummary && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-950/30 border border-emerald-800/50 rounded-xl px-3.5 py-2 text-xs">
          <div className="flex items-center gap-1.5 text-emerald-300 font-semibold">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Optimizer Results Applied to B & C:</span>
          </div>
          <div className="flex flex-wrap gap-4 text-[11px] font-mono-tech text-zinc-200">
            <span>1-Stop: {optSummary.oneStopText}</span>
            <span>2-Stop: {optSummary.twoStopText}</span>
          </div>
        </div>
      )}

      {/* 3 Strategy Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-2.5">
        {normalizedPlans.map((plan, pIdx) => {
          const res = results[pIdx];
          const gapToBest = res.totalTimeSec - fastestTime;
          const stops = (plan.stints.length - 1) as 0 | 1 | 2;

          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-3 flex flex-col justify-between space-y-2.5 transition-colors ${
                res.isFastest
                  ? 'bg-zinc-900/95 border-emerald-500/70 shadow-lg shadow-emerald-950/20'
                  : 'bg-zinc-950/80 border-zinc-800'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-2">
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: plan.color }}
                    />
                    <h3 className="text-xs font-bold text-white">{plan.name}</h3>
                  </div>

                  {res.isFastest ? (
                    <span className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-[10px] font-bold uppercase">
                      <Trophy className="w-3 h-3" /> Fastest
                    </span>
                  ) : (
                    <span className="font-mono-tech text-[11px] text-red-400 font-semibold">
                      +{gapToBest.toFixed(1)}s
                    </span>
                  )}
                </div>

                {/* Stops selector */}
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] text-zinc-400">Pit Stops</span>
                  <div className="flex gap-1">
                    {([0, 1, 2] as const).map((s) => (
                      <button
                        key={s}
                        onClick={() => updatePlanStops(pIdx, s)}
                        className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                          stops === s
                            ? 'bg-zinc-100 text-zinc-950'
                            : 'bg-zinc-900 text-zinc-400 hover:text-zinc-200'
                        }`}
                      >
                        {s}-Stop
                      </button>
                    ))}
                  </div>
                </div>

                {/* Stints */}
                <div className="space-y-2">
                  {plan.stints.map((stint, sIdx) => {
                    const isLast = sIdx === plan.stints.length - 1;
                    const prevEnd = sIdx === 0 ? 1 : plan.stints[sIdx - 1].endLap + 1;
                    return (
                      <div
                        key={sIdx}
                        className="bg-zinc-900/70 border border-zinc-800/80 rounded-lg p-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between text-[10px]">
                          <span className="text-zinc-400 font-medium">
                            Stint {sIdx + 1} (L{prevEnd}–{stint.endLap})
                          </span>
                          <select
                            value={stint.compound}
                            onChange={(e) =>
                              updateStintCompound(pIdx, sIdx, e.target.value as TireCompound)
                            }
                            className="bg-zinc-950 border border-zinc-700 rounded px-1.5 py-0.5 text-[11px] text-zinc-100 outline-none cursor-pointer"
                          >
                            {COMPOUNDS.map((c) => (
                              <option key={c} value={c}>
                                {COMPOUND_SPECS[c].label}
                              </option>
                            ))}
                          </select>
                        </div>

                        {!isLast && (
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] text-zinc-500 shrink-0">Pit Lap:</span>
                            <input
                              type="range"
                              min={prevEnd + 2}
                              max={raceLaps - (plan.stints.length - 1 - sIdx) * 3}
                              value={stint.endLap}
                              onChange={(e) =>
                                updatePitLap(pIdx, sIdx, Number(e.target.value))
                              }
                              className="apex-slider"
                            />
                            <span className="font-mono-tech text-[10px] text-zinc-200 w-6 text-right">
                              {stint.endLap}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Finishing Time */}
              <div className="pt-2 border-t border-zinc-800/80 flex items-baseline justify-between">
                <span className="text-[10px] uppercase tracking-wider text-zinc-400">
                  Total Race Time
                </span>
                <span className="font-mono-tech text-sm font-bold text-white">
                  {formatRaceTime(res.totalTimeSec)}
                </span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Lap-by-Lap Gap Chart */}
      <div className="flex-1 min-h-[190px] bg-zinc-950/80 border border-zinc-800 rounded-xl p-3 flex flex-col">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-semibold text-zinc-200">
            Cumulative Gap vs. Strategy A (seconds — lower is faster)
          </span>
          <span className="text-[10px] text-zinc-500">
            Pit stops create a +22.5s jump; fresher tires recover time each lap
          </span>
        </div>
        <div className="flex-1 min-h-[140px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 6, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
              <XAxis
                dataKey="lap"
                tick={{ fontSize: 10, fill: '#71717a' }}
                tickFormatter={(v) => `L${v}`}
              />
              <YAxis
                tick={{ fontSize: 10, fill: '#71717a' }}
                tickFormatter={(v) => `${v > 0 ? '+' : ''}${v}s`}
              />
              <ReferenceLine y={0} stroke="#52525b" strokeDasharray="4 4" />
              <Tooltip
                contentStyle={{
                  backgroundColor: '#09090b',
                  border: '1px solid #27272a',
                  borderRadius: '8px',
                  fontSize: '11px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '11px' }} />
              {normalizedPlans.map((p) => (
                <Line
                  key={p.id}
                  type="monotone"
                  dataKey={p.id}
                  name={p.name}
                  stroke={p.color}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
};
