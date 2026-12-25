import React from 'react';
import { Activity, AlertTriangle, Flame, Fuel, Gauge } from 'lucide-react';
import { COMPOUND_SPECS, formatLapTime } from '../sim/physics';
import type { CarSetup, TelemetrySnapshot } from '../types/sim';

interface TelemetryPanelProps {
  telemetry: TelemetrySnapshot;
  setup: CarSetup;
}

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({ telemetry, setup }) => {
  const spec = COMPOUND_SPECS[setup.tireCompound];
  const rpmPct = Math.min(100, Math.max(0, ((telemetry.rpm - 5000) / 8500) * 100));

  const getTempColor = (temp: number) => {
    if (temp < spec.optTempMin - 5) return 'text-sky-400 border-sky-900/60 bg-sky-950/30';
    if (temp > spec.optTempMax + 5) return 'text-red-400 border-red-900/60 bg-red-950/35';
    return 'text-emerald-400 border-emerald-900/60 bg-emerald-950/30';
  };

  return (
    <aside className="flex flex-col h-full bg-[#121419] border border-zinc-800/90 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-800 bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-red-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
            Simulated Telemetry
          </h2>
        </div>
        <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[9px] font-semibold uppercase tracking-wider text-zinc-300">
          Simulated
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3">
        {/* Speed, Gear, RPM */}
        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-[10px] uppercase tracking-wider text-zinc-500 block">
                Speed
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-mono-tech font-bold text-white leading-none">
                  {telemetry.speedKmh}
                </span>
                <span className="text-xs text-zinc-400">km/h</span>
              </div>
            </div>

            <div className="text-center bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5">
              <span className="text-[9px] uppercase tracking-wider text-zinc-500 block">
                Gear
              </span>
              <span className="text-2xl font-mono-tech font-bold text-red-500 leading-none">
                {telemetry.gear}
              </span>
            </div>
          </div>

          {/* RPM Bar */}
          <div className="mt-2.5">
            <div className="flex justify-between text-[10px] font-mono-tech text-zinc-400 mb-1">
              <span>RPM</span>
              <span>{telemetry.rpm.toLocaleString()}</span>
            </div>
            <div className="h-2 w-full bg-zinc-900 rounded-full overflow-hidden flex">
              <div
                className="h-full transition-all duration-75 rounded-full"
                style={{
                  width: `${rpmPct}%`,
                  background:
                    rpmPct > 85
                      ? 'linear-gradient(90deg, #22c55e, #eab308, #ef4444)'
                      : 'linear-gradient(90deg, #22c55e, #eab308)',
                }}
              />
            </div>
          </div>

          {/* Throttle & Brake */}
          <div className="grid grid-cols-2 gap-2.5 mt-3">
            <div>
              <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                <span>Throttle</span>
                <span className="font-mono-tech text-emerald-400">{telemetry.throttle}%</span>
              </div>
              <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all duration-75"
                  style={{ width: `${telemetry.throttle}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between text-[10px] text-zinc-400 mb-1">
                <span>Brake</span>
                <span className="font-mono-tech text-red-400">{telemetry.brake}%</span>
              </div>
              <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-red-500 transition-all duration-75"
                  style={{ width: `${telemetry.brake}%` }}
                />
              </div>
            </div>
          </div>

          {/* G-Forces */}
          <div className="grid grid-cols-2 gap-2 mt-2.5 pt-2 border-t border-zinc-800/70 text-[11px]">
            <div className="flex justify-between">
              <span className="text-zinc-500">Long. G</span>
              <span className="font-mono-tech text-zinc-200">
                {telemetry.accelG > 0 ? '+' : ''}
                {telemetry.accelG.toFixed(2)}g
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Lat. G</span>
              <span className="font-mono-tech text-zinc-200">{telemetry.lateralG.toFixed(2)}g</span>
            </div>
          </div>

          {telemetry.frontLockup && (
            <div className="mt-2 flex items-center gap-1.5 bg-red-950/60 border border-red-700/60 text-red-200 rounded-md px-2 py-1 text-[10px] font-medium">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              Front tire lockup! Reduce front brake bias.
            </div>
          )}
        </div>

        {/* Tire Temperatures & Wear */}
        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
              <Flame className="w-3.5 h-3.5 text-red-400" />
              <span>Tire Temps</span>
            </div>
            <span className="text-[10px] text-zinc-500">
              Target {spec.optTempMin}–{spec.optTempMax}°C
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {(
              [
                ['FL', telemetry.tireTemps.fl],
                ['FR', telemetry.tireTemps.fr],
                ['RL', telemetry.tireTemps.rl],
                ['RR', telemetry.tireTemps.rr],
              ] as const
            ).map(([corner, temp]) => (
              <div
                key={corner}
                className={`flex items-center justify-between px-2 py-1.5 rounded-lg border text-xs ${getTempColor(
                  temp
                )}`}
              >
                <span className="font-semibold text-[10px] opacity-80">{corner}</span>
                <span className="font-mono-tech font-bold">{temp.toFixed(0)}°C</span>
              </div>
            ))}
          </div>

          {/* Tire Wear & Fuel */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                <span className="flex items-center gap-1">
                  <Gauge className="w-3 h-3" /> Tire Life
                </span>
                <span className="font-mono-tech text-zinc-200">{telemetry.tireWear}%</span>
              </div>
              <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    telemetry.tireWear > 50
                      ? 'bg-emerald-500'
                      : telemetry.tireWear > 25
                        ? 'bg-amber-500'
                        : 'bg-red-500'
                  }`}
                  style={{ width: `${telemetry.tireWear}%` }}
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
                <span className="flex items-center gap-1">
                  <Fuel className="w-3 h-3" /> Fuel
                </span>
                <span className="font-mono-tech text-zinc-200">{telemetry.fuelKg} kg</span>
              </div>
              <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                <div
                  className="h-full bg-sky-500 transition-all"
                  style={{ width: `${Math.min(100, (telemetry.fuelKg / 110) * 100)}%` }}
                />
              </div>
            </div>
          </div>
        </div>

        {/* Lap & Sector Timing */}
        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-3 space-y-2">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-300">Timing • Lap {telemetry.currentLap}</span>
            <span className="font-mono-tech text-red-400 font-semibold">
              Sector {telemetry.currentSector}
            </span>
          </div>

          <div className="space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-zinc-500">Current</span>
              <span className="font-mono-tech font-bold text-white">
                {formatLapTime(telemetry.lapTimeSec)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Last Lap</span>
              <span className="font-mono-tech text-zinc-300">
                {formatLapTime(telemetry.lastLapTimeSec)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Best Lap</span>
              <span className="font-mono-tech text-emerald-400 font-semibold">
                {formatLapTime(telemetry.bestLapTimeSec)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5 pt-1.5 border-t border-zinc-800/70 text-center">
            {[
              ['S1', telemetry.sector1Sec, 1],
              ['S2', telemetry.sector2Sec, 2],
              ['S3', telemetry.sector3Sec, 3],
            ].map(([label, val, secNum]) => (
              <div
                key={String(label)}
                className={`rounded-md py-1 px-1 border text-[10px] ${
                  telemetry.currentSector === secNum
                    ? 'border-red-500/60 bg-red-950/20 text-zinc-100'
                    : 'border-zinc-800 bg-zinc-900/60 text-zinc-400'
                }`}
              >
                <span className="block text-[9px] opacity-70">{label}</span>
                <span className="font-mono-tech font-semibold">
                  {typeof val === 'number' ? `${val.toFixed(2)}s` : '--.--'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
};
