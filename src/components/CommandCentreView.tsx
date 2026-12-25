import React from 'react';
import {
  Activity,
  BarChart3,
  Bot,
  Cpu,
  MapPin,
  Server,
  TrendingUp,
  Wind,
  Wrench,
} from 'lucide-react';
import { F1_CIRCUITS, F1_TEAMS, type F1Circuit } from '../data/f1Catalog';
import { formatLapTime, predictLapTime } from '../sim/physics';
import type { CarSetup, ViewMode } from '../types/sim';

interface CommandCentreViewProps {
  setup: CarSetup;
  selectedCircuitId: F1Circuit['id'];
  selectedTeamId: string;
  selectedDriverCode: string;
  backendOnline: boolean;
  onNavigate: (view: ViewMode) => void;
}

export const CommandCentreView: React.FC<CommandCentreViewProps> = ({
  setup,
  selectedCircuitId,
  selectedTeamId,
  selectedDriverCode,
  backendOnline,
  onNavigate,
}) => {
  const perf = predictLapTime(setup);
  const circuit = F1_CIRCUITS.find((c) => c.id === selectedCircuitId) ?? F1_CIRCUITS[0];
  const team = F1_TEAMS.find((t) => t.id === selectedTeamId) ?? F1_TEAMS[0];

  const modules: {
    id: ViewMode;
    title: string;
    desc: string;
    tag: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    {
      id: 'garage',
      title: '3D Engineering Garage',
      desc: 'Inspect car components and tune aero, suspension, brakes & tyres.',
      tag: 'Simulated Data',
      icon: Wrench,
    },
    {
      id: 'circuit',
      title: 'Circuit Simulation',
      desc: 'Drive the 60fps physics model around the track with live telemetry.',
      tag: 'Simulated Data',
      icon: MapPin,
    },
    {
      id: 'wind-tunnel',
      title: 'Virtual Wind Tunnel',
      desc: 'Visualize airflow velocity, streamlines, smoke, and downforce/drag.',
      tag: 'Simulated Data',
      icon: Wind,
    },
    {
      id: 'strategy',
      title: 'Race Strategy Optimizer',
      desc: 'Compare 3 pit-stop plans across weather with 1-stop & 2-stop search.',
      tag: 'Simulated Data',
      icon: TrendingUp,
    },
    {
      id: 'f1-lab',
      title: 'F1 Data & Telemetry Lab',
      desc: 'Circuit speed maps, tyre degradation scatter plots, & driver delta.',
      tag: 'Representative F1',
      icon: BarChart3,
    },
    {
      id: 'ai-studio',
      title: 'AI Engineer, ML & Challenges',
      desc: 'Grounded AI assistant, Random Forest lap predictor, challenges & exports.',
      tag: 'ML + AI',
      icon: Bot,
    },
  ];

  return (
    <div className="flex flex-col h-full bg-[#0c0e13] border border-zinc-800/90 rounded-xl p-4 overflow-y-auto space-y-4">
      {/* Hero Operations Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#15191F] border border-zinc-800 rounded-xl p-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded bg-[#FF3030]/20 border border-[#FF3030]/50 text-[#FF3030] text-[10px] font-bold uppercase tracking-wider">
              DeltaZero Control Room
            </span>
            <span className="px-2 py-0.5 rounded bg-[#00D9FF]/15 border border-[#00D9FF]/40 text-[#00D9FF] text-[10px] font-semibold">
              Every Millisecond Matters.
            </span>
          </div>
          <h2 className="text-xl font-bold text-white font-display tracking-wide">
            {team.name} ({team.chassis}) • {selectedDriverCode} @ {circuit.name}
          </h2>
          <p className="text-xs text-zinc-400 mt-0.5">
            Three operating modes: History and separate synthetic F1 Lab, Engineering Simulation, and ML/AI Predictive Intelligence.
          </p>
        </div>

        <div className="flex items-center gap-2 bg-zinc-950/90 border border-zinc-800 rounded-lg px-3 py-2 text-xs">
          <Server
            className={`w-4 h-4 ${backendOnline ? 'text-emerald-400' : 'text-amber-400'}`}
          />
          <div>
            <span className="block font-semibold text-zinc-200">
              FastAPI Backend: {backendOnline ? 'Connected' : 'Offline Fallback'}
            </span>
            <span className="text-[10px] text-zinc-500">
              {backendOnline ? '/api/v1 active' : 'Client simulation active'}
            </span>
          </div>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3">
          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
            <span>Predicted Sim Lap</span>
            <span className="text-[#00D9FF]">Simulated</span>
          </div>
          <div className="font-mono-tech text-xl font-bold text-white">
            {formatLapTime(perf.lapTimeSec)}
          </div>
        </div>

        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3">
          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
            <span>Estimated Top Speed</span>
            <span className="text-[#00D9FF]">Simulated</span>
          </div>
          <div className="font-mono-tech text-xl font-bold text-[#FF3030]">
            {Math.round(perf.topSpeedKmh)} km/h
          </div>
        </div>

        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3">
          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
            <span>Downforce @ 250 km/h</span>
            <span className="text-[#00D9FF]">Aero</span>
          </div>
          <div className="font-mono-tech text-xl font-bold text-emerald-400">
            {Math.round(perf.downforceAt250N).toLocaleString()} N
          </div>
        </div>

        <div className="bg-[#15191F] border border-zinc-800 rounded-xl p-3">
          <div className="flex items-center justify-between text-[10px] text-zinc-400 mb-1">
            <span>Circuit & Conditions</span>
            <span className="text-zinc-400">{circuit.country}</span>
          </div>
          <div className="font-mono-tech text-lg font-bold text-zinc-100">
            {circuit.lengthKm} km • {setup.trackWetness}% Wet
          </div>
        </div>
      </div>

      {/* Module Launch Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 flex-1">
        {modules.map(({ id, title, desc, tag, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onNavigate(id)}
            className="text-left bg-[#15191F] hover:bg-zinc-900 border border-zinc-800 hover:border-[#FF3030]/60 rounded-xl p-3.5 transition-all flex flex-col justify-between group cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="w-8 h-8 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center group-hover:border-[#FF3030]/50">
                  <Icon className="w-4 h-4 text-[#FF3030]" />
                </div>
                <span className="px-2 py-0.5 rounded bg-zinc-950 border border-zinc-800 text-[10px] font-medium text-[#00D9FF]">
                  {tag}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white font-display tracking-wide">
                {title}
              </h3>
              <p className="text-xs text-zinc-400 mt-1 leading-relaxed">{desc}</p>
            </div>
            <div className="mt-3 flex items-center gap-1 text-[11px] font-semibold text-[#00D9FF] group-hover:translate-x-0.5 transition-transform">
              <Activity className="w-3 h-3" /> Open Module →
            </div>
          </button>
        ))}
      </div>

      {/* Provenance Footer */}
      <div className="flex items-center justify-between text-[11px] text-zinc-500 border-t border-zinc-800/80 pt-2">
        <span className="flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#00D9FF]" />
          Open History for imported races. The F1 Data Lab uses generated comparisons.
        </span>
      </div>
    </div>
  );
};
