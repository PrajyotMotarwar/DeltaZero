import React from 'react';
import { Activity, AlertTriangle, BatteryCharging, Flame, Fuel, Gauge, Trophy } from 'lucide-react';
import { COMPOUND_SPECS, formatLapTime } from '../sim/physics';
import type { CarSetup, TelemetrySnapshot } from '../types/sim';

interface TelemetryPanelProps {
  telemetry: TelemetrySnapshot;
  setup: CarSetup;
}

const SHIFT_LEDS = 12;

export const TelemetryPanel: React.FC<TelemetryPanelProps> = ({ telemetry, setup }) => {
  const spec = COMPOUND_SPECS[setup.tireCompound];
  const rpmPct = Math.min(100, Math.max(0, ((telemetry.rpm - 5000) / 8500) * 100));
  const activeLeds = Math.round((rpmPct / 100) * SHIFT_LEDS);

  const getTempColor = (temp: number) => {
    if (temp < spec.optTempMin - 5) return 'text-sky-400 border-sky-900/60 bg-sky-950/30';
    if (temp > spec.optTempMax + 5) return 'text-red-400 border-red-900/60 bg-red-950/35';
    return 'text-emerald-400 border-emerald-900/60 bg-emerald-950/30';
  };

  // G-force dot position inside 56x56 circle (max 5.5G)
  const gx = Math.max(-1, Math.min(1, telemetry.lateralG / 5.5));
  const gy = Math.max(-1, Math.min(1, -telemetry.accelG / 5.5));
  const dotX = 28 + gx * 22;
  const dotY = 28 + gy * 22;

  // Steering indicator offset (-1..+1)
  const steerPct = Math.max(0, Math.min(100, 50 + (telemetry.steeringDeg / 28) * 45));

  return (
    <aside className="flex flex-col h-full bg-[#121419] border border-zinc-800/90 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-800 bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-red-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
            Broadcast HUD
          </h2>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            className={`px-1.5 py-0.5 rounded border text-[9px] font-bold uppercase tracking-wider ${
              telemetry.flagStatus === 'yellow'
                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
            }`}
          >
            {telemetry.flagStatus === 'yellow' ? 'YEL' : 'GRN'}
          </span>
          <span className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[9px] font-mono-tech font-bold text-zinc-100">
            P{telemetry.racePosition}/{telemetry.totalCars}
          </span>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5">
        {/* Speed, Gear, Shift Lights, ERS & DRS */}
        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-2.5">
          {/* LED Shift Lights */}
          <div className="flex items-center justify-between gap-1 mb-2">
            {Array.from({ length: SHIFT_LEDS }).map((_, i) => {
              const lit = i < activeLeds;
              const color =
                i < 4 ? 'bg-emerald-500' : i < 8 ? 'bg-amber-400' : i < 10 ? 'bg-red-500' : 'bg-fuchsia-500';
              return (
                <div
                  key={i}
                  className={`h-1.5 flex-1 rounded-full transition-opacity duration-75 ${
                    lit ? `${color} opacity-100` : 'bg-zinc-800 opacity-45'
                  }`}
                />
              );
            })}
          </div>

          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="text-[10px] uppercase tracking-wider text-zinc-500">Speed</span>
                <span
                  className={`px-1 rounded text-[9px] font-bold uppercase ${
                    telemetry.drsActive
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-zinc-900 text-zinc-600 border border-zinc-800'
                  }`}
                >
                  DRS
                </span>
              </div>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-mono-tech font-bold text-white leading-none">
                  {telemetry.speedKmh}
                </span>
                <span className="text-[11px] text-zinc-400">km/h</span>
              </div>
            </div>

            <div className="text-center bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1">
              <span className="text-[9px] uppercase tracking-wider text-zinc-500 block">Gear</span>
              <span className="text-2xl font-mono-tech font-bold text-red-500 leading-none">
                {telemetry.gear}
              </span>
            </div>
          </div>

          {/* RPM */}
          <div className="mt-1.5 flex justify-between text-[10px] font-mono-tech text-zinc-400">
            <span>RPM</span>
            <span className="text-zinc-200">{telemetry.rpm.toLocaleString()}</span>
          </div>

          {/* Throttle & Brake */}
          <div className="grid grid-cols-2 gap-2 mt-2">
            <div>
              <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                <span>THR</span>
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
              <div className="flex justify-between text-[10px] text-zinc-400 mb-0.5">
                <span>BRK</span>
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

          {/* Steering Input Bar */}
          <div className="mt-2">
            <div className="flex justify-between text-[9px] text-zinc-500 font-mono-tech mb-0.5">
              <span>STR</span>
              <span>
                {telemetry.steeringDeg > 0 ? `+${telemetry.steeringDeg}` : telemetry.steeringDeg}° ·
                Slip {telemetry.slipAngleDeg}°
              </span>
            </div>
            <div className="relative h-1.5 bg-zinc-900 rounded-full">
              <div className="absolute left-1/2 top-0 bottom-0 w-px bg-zinc-600" />
              <div
                className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-[#00e5ff] transition-all duration-75"
                style={{ left: `${steerPct}%` }}
              />
            </div>
          </div>

          {/* G-Force Circle + ERS */}
          <div className="flex items-center gap-2.5 mt-2.5 pt-2 border-t border-zinc-800/70">
            <svg width="56" height="56" viewBox="0 0 56 56" className="shrink-0">
              <circle cx="28" cy="28" r="24" fill="#090b0f" stroke="#27272a" strokeWidth="1" />
              <circle cx="28" cy="28" r="14" fill="none" stroke="#1e2430" strokeWidth="0.8" />
              <line x1="28" y1="4" x2="28" y2="52" stroke="#1e2430" strokeWidth="0.8" />
              <line x1="4" y1="28" x2="52" y2="28" stroke="#1e2430" strokeWidth="0.8" />
              <circle cx={dotX} cy={dotY} r="3.5" fill="#00e5ff" />
            </svg>
            <div className="flex-1 space-y-1.5 text-[10px]">
              <div className="flex justify-between">
                <span className="text-zinc-500">Long / Lat</span>
                <span className="font-mono-tech text-zinc-200">
                  {telemetry.accelG > 0 ? '+' : ''}
                  {telemetry.accelG.toFixed(1)} / {telemetry.lateralG.toFixed(1)}g
                </span>
              </div>
              <div>
                <div className="flex items-center justify-between text-[10px] mb-0.5">
                  <span className="flex items-center gap-1 text-zinc-400">
                    <BatteryCharging className="w-3 h-3 text-[#00e5ff]" /> ERS
                  </span>
                  <span className="font-mono-tech text-[#00e5ff]">
                    {telemetry.ersChargePct}%
                    {telemetry.ersDeployKw > 0 ? ` · ${telemetry.ersDeployKw}kW` : ''}
                  </span>
                </div>
                <div className="h-1.5 bg-zinc-900 rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      telemetry.ersDeployKw > 0 ? 'bg-[#00e5ff]' : 'bg-emerald-500'
                    }`}
                    style={{ width: `${telemetry.ersChargePct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {telemetry.frontLockup && (
            <div className="mt-2 flex items-center gap-1.5 bg-red-950/60 border border-red-700/60 text-red-200 rounded-md px-2 py-1 text-[10px] font-medium">
              <AlertTriangle className="w-3.5 h-3.5 text-red-400 shrink-0" />
              Front lockup! Reduce front brake bias.
            </div>
          )}
          {telemetry.pitLimiter && (
            <div className="mt-2 flex items-center gap-1.5 bg-sky-950/60 border border-sky-700/60 text-sky-200 rounded-md px-2 py-1 text-[10px] font-medium">
              Pit lane speed limiter active (80 km/h)
            </div>
          )}
        </div>

        {/* Tire Temperatures, Compound & Wear */}
        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-300">
              <Flame className="w-3.5 h-3.5 text-red-400" />
              <span>Tires</span>
              <span
                className="w-4 h-4 rounded-full text-[9px] font-bold flex items-center justify-center border border-black/40 text-black"
                style={{ backgroundColor: spec.color }}
                title={spec.label}
              >
                {spec.badgeText}
              </span>
            </div>
            <span className="text-[10px] text-zinc-500">
              {spec.optTempMin}–{spec.optTempMax}°C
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
                className={`flex items-center justify-between px-2 py-1 rounded-lg border text-xs ${getTempColor(
                  temp
                )}`}
              >
                <span className="font-semibold text-[10px] opacity-80">{corner}</span>
                <span className="font-mono-tech font-bold">{temp.toFixed(0)}°C</span>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <div>
              <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-0.5">
                <span className="flex items-center gap-1">
                  <Gauge className="w-3 h-3" /> Wear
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
              <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-0.5">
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

        {/* Lap, Delta & Sector Timing */}
        <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-2.5 space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-zinc-300">Lap {telemetry.currentLap}</span>
            <span
              className={`font-mono-tech text-[10px] font-bold ${
                telemetry.deltaToBestSec === null
                  ? 'text-zinc-500'
                  : telemetry.deltaToBestSec <= 0
                    ? 'text-emerald-400'
                    : 'text-red-400'
              }`}
            >
              Δ{' '}
              {telemetry.deltaToBestSec === null
                ? '--.---'
                : `${telemetry.deltaToBestSec > 0 ? '+' : ''}${telemetry.deltaToBestSec.toFixed(3)}s`}
            </span>
          </div>

          <div className="space-y-0.5 text-xs">
            <div className="flex justify-between">
              <span className="text-zinc-500">Current</span>
              <span className="font-mono-tech font-bold text-white">
                {formatLapTime(telemetry.lapTimeSec)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-zinc-500">Best</span>
              <span className="font-mono-tech text-emerald-400 font-semibold">
                {formatLapTime(telemetry.bestLapTimeSec)}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 pt-1 border-t border-zinc-800/70 text-center">
            {[
              ['S1', telemetry.sector1Sec, 1],
              ['S2', telemetry.sector2Sec, 2],
              ['S3', telemetry.sector3Sec, 3],
            ].map(([label, val, secNum]) => (
              <div
                key={String(label)}
                className={`rounded-md py-0.5 px-1 border text-[10px] ${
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

        {/* AI Race Timing Tower */}
        {telemetry.opponents.length > 0 && (
          <div className="bg-zinc-950/80 border border-zinc-800/80 rounded-xl p-2.5 space-y-1">
            <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-400 mb-1">
              <Trophy className="w-3 h-3 text-amber-400" />
              Live Field
            </div>
            {telemetry.opponents.map((opp) => (
              <div
                key={opp.id}
                className="flex items-center justify-between text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-zinc-900/60 border border-zinc-800/60"
              >
                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-500 w-3">P{opp.position}</span>
                  <span
                    className="w-1.5 h-3 rounded-sm"
                    style={{ backgroundColor: opp.teamColor }}
                  />
                  <span className="text-zinc-100 font-bold">{opp.code}</span>
                </div>
                <span className={opp.gapSec > 0 ? 'text-amber-300' : 'text-emerald-400'}>
                  {opp.gapSec > 0 ? `+${opp.gapSec.toFixed(1)}s` : `${opp.gapSec.toFixed(1)}s`}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
};
