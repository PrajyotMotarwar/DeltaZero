import React, { useMemo } from 'react';
import { RotateCcw, Sliders, Sparkles } from 'lucide-react';
import {
  COMPOUND_SPECS,
  formatLapTime,
  getSetupImpactNotes,
  predictLapTime,
} from '../sim/physics';
import { BASELINE_SETUP, type CarSetup, type TireCompound } from '../types/sim';

interface SetupPanelProps {
  setup: CarSetup;
  onChange: (next: CarSetup) => void;
  onReset: () => void;
}

const COMPOUNDS: TireCompound[] = ['soft', 'medium', 'hard', 'intermediate', 'wet'];

interface SliderRowProps {
  label: string;
  valueDisplay: string;
  min: number;
  max: number;
  step: number;
  value: number;
  hint?: string;
  onChange: (v: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  valueDisplay,
  min,
  max,
  step,
  value,
  hint,
  onChange,
}) => (
  <div className="space-y-1">
    <div className="flex items-center justify-between text-xs">
      <span className="text-zinc-300 font-medium">{label}</span>
      <span className="font-mono-tech font-semibold text-white">{valueDisplay}</span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="apex-slider"
    />
    {hint && <p className="text-[10px] text-zinc-500 leading-tight">{hint}</p>}
  </div>
);

export const SetupPanel: React.FC<SetupPanelProps> = ({ setup, onChange, onReset }) => {
  const perf = useMemo(() => predictLapTime(setup), [setup]);
  const notes = useMemo(() => getSetupImpactNotes(setup), [setup]);

  const delta = perf.deltaSec;
  const deltaFormatted =
    Math.abs(delta) < 0.005
      ? '±0.000s'
      : `${delta > 0 ? '+' : ''}${delta.toFixed(3)}s`;
  const deltaColor =
    Math.abs(delta) < 0.005
      ? 'text-zinc-400'
      : delta < 0
        ? 'text-emerald-400'
        : 'text-red-400';

  const isBaseline =
    setup.frontWing === BASELINE_SETUP.frontWing &&
    setup.rearWing === BASELINE_SETUP.rearWing &&
    setup.suspensionStiffness === BASELINE_SETUP.suspensionStiffness &&
    setup.brakeBalance === BASELINE_SETUP.brakeBalance &&
    setup.tirePressure === BASELINE_SETUP.tirePressure &&
    setup.tireCompound === BASELINE_SETUP.tireCompound &&
    setup.trackWetness === BASELINE_SETUP.trackWetness;

  return (
    <aside className="flex flex-col h-full bg-[#121419] border border-zinc-800/90 rounded-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-zinc-800 bg-zinc-900/60">
        <div className="flex items-center gap-2">
          <Sliders className="w-4 h-4 text-red-500" />
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-100">
            Car Setup
          </h2>
        </div>
        <button
          onClick={onReset}
          disabled={isBaseline}
          className="flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 disabled:cursor-not-allowed text-zinc-200 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          Reset
        </button>
      </div>

      {/* Predicted Lap Time Banner */}
      <div className="px-3.5 py-2.5 bg-zinc-950/70 border-b border-zinc-800/80">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px] uppercase tracking-wider text-zinc-400">
            Predicted Lap
          </span>
          <span className={`text-xs font-mono-tech font-semibold ${deltaColor}`}>
            {deltaFormatted} vs base
          </span>
        </div>
        <div className="flex items-baseline justify-between mt-0.5">
          <span className="text-xl font-mono-tech font-bold text-white">
            {formatLapTime(perf.lapTimeSec)}
          </span>
          <span className="text-[11px] font-mono-tech text-zinc-400">
            Vmax {Math.round(perf.topSpeedKmh)} km/h
          </span>
        </div>
      </div>

      {/* Controls */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 space-y-3.5">
        {/* Tire Compound Selector */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium">Tire Compound</span>
            <span className="text-[11px] text-zinc-400">
              {COMPOUND_SPECS[setup.tireCompound].optTempMin}–
              {COMPOUND_SPECS[setup.tireCompound].optTempMax}°C
            </span>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {COMPOUNDS.map((c) => {
              const spec = COMPOUND_SPECS[c];
              const active = setup.tireCompound === c;
              return (
                <button
                  key={c}
                  onClick={() => onChange({ ...setup, tireCompound: c })}
                  className={`flex flex-col items-center py-1.5 rounded-lg border text-[10px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-zinc-800 border-red-500 text-white shadow-sm'
                      : 'bg-zinc-900/60 border-zinc-800 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full mb-1 border border-black/30"
                    style={{ backgroundColor: spec.color }}
                  />
                  {spec.label}
                </button>
              );
            })}
          </div>
        </div>

        <SliderRow
          label="Front Wing Angle"
          valueDisplay={`${setup.frontWing}°`}
          min={0}
          max={45}
          step={1}
          value={setup.frontWing}
          hint="More angle = sharper front turn-in + slight drag"
          onChange={(v) => onChange({ ...setup, frontWing: v })}
        />

        <SliderRow
          label="Rear Wing Angle"
          valueDisplay={`${setup.rearWing}°`}
          min={0}
          max={45}
          step={1}
          value={setup.rearWing}
          hint="More angle = higher corner speed, lower top speed"
          onChange={(v) => onChange({ ...setup, rearWing: v })}
        />

        <SliderRow
          label="Suspension Stiffness"
          valueDisplay={`${setup.suspensionStiffness} / 10`}
          min={1}
          max={10}
          step={1}
          value={setup.suspensionStiffness}
          hint="Stiffer for dry precision; softer for wet grip"
          onChange={(v) => onChange({ ...setup, suspensionStiffness: v })}
        />

        <SliderRow
          label="Brake Balance"
          valueDisplay={`${setup.brakeBalance}% F`}
          min={45}
          max={70}
          step={1}
          value={setup.brakeBalance}
          hint="Above 61% front risks locking the front tires"
          onChange={(v) => onChange({ ...setup, brakeBalance: v })}
        />

        <SliderRow
          label="Tire Pressure"
          valueDisplay={`${setup.tirePressure.toFixed(1)} PSI`}
          min={18}
          max={26}
          step={0.5}
          value={setup.tirePressure}
          hint="Optimal contact patch near 22.0 PSI"
          onChange={(v) => onChange({ ...setup, tirePressure: v })}
        />

        <SliderRow
          label="Track Wetness"
          valueDisplay={`${setup.trackWetness}%`}
          min={0}
          max={100}
          step={5}
          value={setup.trackWetness}
          hint="Rain slashes slick grip; use Inter or Wet tires"
          onChange={(v) => onChange({ ...setup, trackWetness: v })}
        />

        {/* Educational Impact Notes */}
        <div className="pt-2 border-t border-zinc-800/80 space-y-1.5">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            <Sparkles className="w-3.5 h-3.5 text-red-400" />
            Setup Impact
          </div>
          {notes.map((n, idx) => (
            <div
              key={idx}
              className={`rounded-lg px-2.5 py-2 text-[11px] leading-snug border ${
                n.tone === 'warning'
                  ? 'bg-red-950/35 border-red-900/60 text-red-200'
                  : n.tone === 'positive'
                    ? 'bg-emerald-950/25 border-emerald-900/50 text-emerald-200'
                    : 'bg-zinc-900/80 border-zinc-800 text-zinc-300'
              }`}
            >
              <span className="font-semibold block mb-0.5">{n.label}</span>
              <span className="opacity-90">{n.effect}</span>
            </div>
          ))}
        </div>
      </div>
    </aside>
  );
};
