import React, { useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { ContactShadows, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  Activity,
  BarChart3,
  Bot,
  CloudRain,
  Cpu,
  Gauge,
  MapPin,
  Server,
  Sparkles,
  Sun,
  Thermometer,
  TrendingUp,
  Wind,
  Wrench,
} from 'lucide-react';
import { CarModel3D } from './CarModel3D';
import { F1_CIRCUITS, F1_TEAMS, type F1Circuit } from '../data/f1Catalog';
import { COMPOUND_SPECS, formatLapTime, predictLapTime } from '../sim/physics';
import { StudioEnvironment } from '../three/PostProcessingPipeline';
import {
  getGraphicsConfig,
  type CarSetup,
  type GraphicsQuality,
  type TelemetrySnapshot,
  type ViewMode,
} from '../types/sim';

interface CommandCentreViewProps {
  setup: CarSetup;
  telemetry?: TelemetrySnapshot;
  selectedCircuitId: F1Circuit['id'];
  selectedTeamId: string;
  selectedDriverCode: string;
  backendOnline: boolean;
  graphicsQuality?: GraphicsQuality;
  reducedMotion?: boolean;
  onNavigate: (view: ViewMode) => void;
}

const TurntableCar: React.FC<{
  setup: CarSetup;
  speedKmh: number;
  isBraking: boolean;
  liveryPrimary: string;
  liveryAccent: string;
  reducedMotion: boolean;
}> = ({ setup, speedKmh, isBraking, liveryPrimary, liveryAccent, reducedMotion }) => {
  const groupRef = useRef<THREE.Group>(null);
  const wheelSpinRef = useRef(0);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    if (groupRef.current && !reducedMotion) {
      groupRef.current.rotation.y += dt * 0.22;
    }
    wheelSpinRef.current += (speedKmh / 3.6) * dt * 0.4;
  });

  return (
    <group ref={groupRef}>
      <CarModel3D
        setup={setup}
        wheelSpinRef={wheelSpinRef}
        isBraking={isBraking}
        liveryPrimary={liveryPrimary}
        liveryAccent={liveryAccent}
        liveryFinish="metallic"
      />
    </group>
  );
};

export const CommandCentreView: React.FC<CommandCentreViewProps> = ({
  setup,
  telemetry,
  selectedCircuitId,
  selectedTeamId,
  selectedDriverCode,
  backendOnline,
  graphicsQuality = 'high',
  reducedMotion = false,
  onNavigate,
}) => {
  const perf = predictLapTime(setup);
  const circuit = F1_CIRCUITS.find((c) => c.id === selectedCircuitId) ?? F1_CIRCUITS[0];
  const team = F1_TEAMS.find((t) => t.id === selectedTeamId) ?? F1_TEAMS[0];
  const compound = COMPOUND_SPECS[setup.tireCompound];
  const graphics = getGraphicsConfig(graphicsQuality, reducedMotion);

  const speedKmh = telemetry?.speedKmh ?? Math.round(perf.topSpeedKmh * 0.72);
  const rpm = telemetry?.rpm ?? 11200;
  const gear = telemetry?.gear ?? 6;
  const throttle = telemetry?.throttle ?? 88;
  const brake = telemetry?.brake ?? 0;
  const tireWear = telemetry?.tireWear ?? 96;
  const temps = telemetry?.tireTemps ?? { fl: 94, fr: 95, rl: 91, rr: 92 };
  const trackProgress = telemetry?.trackProgress ?? 0.22;

  // Grounded AI Race Engineer insights from live telemetry & setup
  const engineerInsights = useMemo(() => {
    const notes: { level: 'warn' | 'info' | 'good'; text: string }[] = [];
    const avgTemp = (temps.fl + temps.fr + temps.rl + temps.rr) * 0.25;

    if (setup.trackWetness > 35 && (setup.tireCompound === 'soft' || setup.tireCompound === 'medium' || setup.tireCompound === 'hard')) {
      notes.push({
        level: 'warn',
        text: `Track wetness is ${setup.trackWetness}% on ${compound.label} slicks — pit for Intermediate or Wet tyres immediately.`,
      });
    } else if (setup.trackWetness < 12 && (setup.tireCompound === 'intermediate' || setup.tireCompound === 'wet')) {
      notes.push({
        level: 'warn',
        text: `Surface is drying (${setup.trackWetness}% wet) — ${compound.label} tyres will overheat.`,
      });
    }

    if (telemetry?.frontLockup) {
      notes.push({
        level: 'warn',
        text: `Front lockup detected at ${setup.brakeBalance}% brake bias. Shift bias rearward 1-2%.`,
      });
    }

    if (avgTemp < compound.optTempMin) {
      notes.push({
        level: 'info',
        text: `Tyres below ${compound.optTempMin}°C window (${avgTemp.toFixed(0)}°C). Lower pressure slightly or push in fast corners.`,
      });
    } else if (avgTemp > compound.optTempMax) {
      notes.push({
        level: 'warn',
        text: `Tyres running hot (${avgTemp.toFixed(0)}°C > ${compound.optTempMax}°C). Manage thermal deg in traction zones.`,
      });
    } else {
      notes.push({
        level: 'good',
        text: `Tyre core temps optimal (${avgTemp.toFixed(0)}°C) with ${perf.aeroBalancePct.toFixed(1)}% front aero balance.`,
      });
    }

    return notes.slice(0, 3);
  }, [setup, telemetry, temps, compound, perf.aeroBalancePct]);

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
      desc: 'F1/F2 car models, exploded view, livery studio & component inspection.',
      tag: '3D Studio',
      icon: Wrench,
    },
    {
      id: 'circuit',
      title: 'Circuit Simulation',
      desc: '60fps physics model, dynamic weather, wet track & broadcast cameras.',
      tag: 'Live Sim',
      icon: MapPin,
    },
    {
      id: 'wind-tunnel',
      title: 'Virtual Wind Tunnel',
      desc: 'Streamlines, smoke plumes, wingtip vortices & pressure distribution.',
      tag: 'Aero Lab',
      icon: Wind,
    },
    {
      id: 'strategy',
      title: 'Race Strategy Optimizer',
      desc: 'Compare pit-stop plans across weather with 1-stop & 2-stop search.',
      tag: 'Strategy',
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
      desc: 'Grounded AI assistant, Random Forest lap predictor & exports.',
      tag: 'ML + AI',
      icon: Bot,
    },
  ];

  const getTempColor = (t: number) => {
    if (t < compound.optTempMin) return 'text-[#00e5ff] border-[#00e5ff]/30 bg-[#00e5ff]/10';
    if (t > compound.optTempMax) return 'text-[#ff2a2a] border-[#ff2a2a]/40 bg-[#ff2a2a]/15';
    return 'text-emerald-400 border-emerald-500/35 bg-emerald-500/10';
  };

  return (
    <div className="flex flex-col h-full carbon-surface border border-white/10 rounded-xl p-3.5 overflow-y-auto space-y-3">
      {/* Control Room Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 glass-panel rounded-xl px-4 py-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2 py-0.5 rounded bg-[#ff2a2a]/20 border border-[#ff2a2a]/50 text-[#ff2a2a] text-[10px] font-bold uppercase tracking-wider">
              DeltaZero Control Room
            </span>
            <span className="px-2 py-0.5 rounded bg-[#00e5ff]/15 border border-[#00e5ff]/40 text-[#00e5ff] text-[10px] font-semibold font-mono-tech">
              LAP {telemetry?.currentLap ?? 1}/{circuit.laps} • S{telemetry?.currentSector ?? 1}
            </span>
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-white font-display tracking-tight">
            {team.name} ({team.chassis}) • {selectedDriverCode} @ {circuit.name}
          </h2>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="flex items-center gap-1.5 bg-zinc-950/90 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs">
            {setup.trackWetness > 20 ? (
              <CloudRain className="w-3.5 h-3.5 text-[#00e5ff]" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span className="font-mono-tech text-zinc-200">{setup.trackWetness}% Wet</span>
          </div>

          <div className="flex items-center gap-2 bg-zinc-950/90 border border-white/10 rounded-lg px-3 py-1.5 text-xs">
            <Server
              className={`w-3.5 h-3.5 ${backendOnline ? 'text-emerald-400' : 'text-amber-400'}`}
            />
            <span className="font-semibold text-zinc-200">
              {backendOnline ? 'API Online' : 'Sim Engine'}
            </span>
          </div>
        </div>
      </div>

      {/* Hero Row: 3D Featured Car + Live Telemetry + Circuit Visualization */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-3">
        {/* Featured 3D F1 Car Turntable */}
        <div className="xl:col-span-5 telemetry-card rounded-xl overflow-hidden relative min-h-[210px]">
          <div className="absolute top-2.5 left-3 z-10 flex items-center gap-1.5">
            <span className="px-2 py-0.5 rounded bg-zinc-950/85 border border-white/10 text-[10px] font-bold uppercase tracking-wider text-white">
              {team.chassis} Live Studio
            </span>
            <span
              className="px-1.5 py-0.5 rounded text-[10px] font-bold text-black"
              style={{ backgroundColor: compound.color }}
            >
              {compound.badgeText}
            </span>
          </div>
          <button
            onClick={() => onNavigate('garage')}
            className="absolute top-2.5 right-3 z-10 px-2 py-0.5 rounded bg-zinc-950/85 hover:bg-[#ff2a2a] border border-white/15 text-[10px] font-semibold text-zinc-200 hover:text-white transition-colors cursor-pointer"
          >
            Inspect in Garage →
          </button>

          <Canvas
            dpr={graphics.dpr}
            camera={{ position: [3.6, 1.55, 3.8], fov: 36 }}
            gl={{ antialias: true }}
          >
            <color attach="background" args={['#090c12']} />
            <StudioEnvironment intensity={0.85} />
            <ambientLight intensity={0.45} />
            <directionalLight position={[4, 6, 4]} intensity={1.8} />
            <directionalLight position={[-4, 3, -3]} intensity={0.9} color="#38bdf8" />
            <TurntableCar
              setup={setup}
              speedKmh={speedKmh}
              isBraking={brake > 10}
              liveryPrimary={team.primaryColor}
              liveryAccent={team.accentColor}
              reducedMotion={reducedMotion}
            />
            <ContactShadows position={[0, 0.005, 0]} opacity={0.65} scale={9} blur={1.8} far={3} frames={1} resolution={256} />
            <OrbitControls enableZoom={false} enablePan={false} maxPolarAngle={Math.PI / 2 - 0.08} />
          </Canvas>
        </div>

        {/* Live Telemetry, Tyres & Sectors */}
        <div className="xl:col-span-4 flex flex-col gap-2.5">
          {/* Speed / RPM / Throttle / Brake */}
          <div className="telemetry-card rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400">
              <span className="flex items-center gap-1 font-semibold">
                <Gauge className="w-3.5 h-3.5 text-[#ff2a2a]" /> Live Telemetry
              </span>
              <span className="font-mono-tech text-[#00e5ff]">
                GEAR {gear} • {Math.round(rpm).toLocaleString()} RPM
              </span>
            </div>
            <div className="flex items-baseline justify-between">
              <div className="font-mono-tech text-2xl font-bold text-white">
                {Math.round(speedKmh)}{' '}
                <span className="text-xs font-normal text-zinc-400">km/h</span>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-zinc-400">Predicted Lap</div>
                <div className="font-mono-tech text-sm font-bold text-emerald-400">
                  {formatLapTime(perf.lapTimeSec)}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-[10px]">
              <div>
                <div className="flex justify-between text-zinc-400 mb-0.5">
                  <span>THR</span>
                  <span className="font-mono-tech text-emerald-400">{Math.round(throttle)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-100"
                    style={{ width: `${Math.min(100, throttle)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="flex justify-between text-zinc-400 mb-0.5">
                  <span>BRK</span>
                  <span className="font-mono-tech text-[#ff2a2a]">{Math.round(brake)}%</span>
                </div>
                <div className="h-1.5 rounded-full bg-zinc-900 overflow-hidden">
                  <div
                    className="h-full bg-[#ff2a2a] transition-all duration-100"
                    style={{ width: `${Math.min(100, brake)}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Tyre Temps & Degradation */}
          <div className="telemetry-card rounded-xl p-3 space-y-2 flex-1">
            <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400">
              <span className="flex items-center gap-1 font-semibold">
                <Thermometer className="w-3.5 h-3.5 text-[#00e5ff]" /> Tyre Thermal & Deg
              </span>
              <span className="font-mono-tech text-zinc-200">{tireWear.toFixed(1)}% Life</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 text-center font-mono-tech text-xs">
              {(
                [
                  ['FL', temps.fl],
                  ['FR', temps.fr],
                  ['RL', temps.rl],
                  ['RR', temps.rr],
                ] as const
              ).map(([label, val]) => (
                <div key={label} className={`rounded-lg border px-1.5 py-1 ${getTempColor(val)}`}>
                  <div className="text-[9px] opacity-80">{label}</div>
                  <div className="font-bold">{Math.round(val)}°</div>
                </div>
              ))}
            </div>
            {/* Sector Timings */}
            <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px] font-mono-tech">
              {[
                ['S1', telemetry?.sector1Sec],
                ['S2', telemetry?.sector2Sec],
                ['S3', telemetry?.sector3Sec],
              ].map(([sec, val]) => (
                <div
                  key={String(sec)}
                  className="bg-zinc-950/80 border border-white/10 rounded px-2 py-1 flex justify-between"
                >
                  <span className="text-zinc-500">{sec}</span>
                  <span className="text-zinc-200 font-semibold">
                    {typeof val === 'number' ? `${val.toFixed(2)}s` : '--.--'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Circuit Visualization */}
        <div className="xl:col-span-3 telemetry-card rounded-xl p-2.5 flex flex-col justify-between min-h-[210px]">
          <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400 px-1">
            <span className="font-semibold text-zinc-200">{circuit.country} • {circuit.lengthKm} km</span>
            <button
              onClick={() => onNavigate('circuit')}
              className="text-[#00e5ff] hover:underline cursor-pointer font-semibold"
            >
              Drive →
            </button>
          </div>
          <div className="flex-1 min-h-[145px] flex items-center justify-center">
            {(() => {
              const pts = circuit.waypoints;
              const d =
                pts
                  .map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x} ${y}`)
                  .join(' ') + ' Z';
              const idx = Math.floor((((trackProgress % 1) + 1) % 1) * pts.length) % pts.length;
              const [cx, cy] = pts[idx] ?? [0, 0];
              return (
                <svg viewBox="-115 -105 230 210" className="w-full h-full max-h-[175px]">
                  <path
                    d={d}
                    fill="none"
                    stroke="rgba(255,255,255,0.12)"
                    strokeWidth="9"
                    strokeLinejoin="round"
                  />
                  <path
                    d={d}
                    fill="none"
                    stroke="#00e5ff"
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <circle cx={cx} cy={cy} r="6.5" fill="#ff2a2a" stroke="#ffffff" strokeWidth="2" />
                </svg>
              );
            })()}
          </div>
        </div>
      </div>

      {/* AI Race Engineer Insights */}
      <div className="telemetry-card rounded-xl px-3.5 py-2.5">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[#00e5ff] mb-1.5">
          <Sparkles className="w-3.5 h-3.5" /> AI Race Engineer Insights
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
          {engineerInsights.map((note, idx) => (
            <div
              key={idx}
              className={`rounded-lg px-2.5 py-1.5 text-[11px] border ${
                note.level === 'warn'
                  ? 'bg-[#ff2a2a]/10 border-[#ff2a2a]/35 text-red-200'
                  : note.level === 'good'
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
                  : 'bg-[#00e5ff]/10 border-[#00e5ff]/30 text-cyan-100'
              }`}
            >
              {note.text}
            </div>
          ))}
        </div>
      </div>

      {/* Module Launch Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {modules.map(({ id, title, desc, tag, icon: Icon }) => (
          <button
            key={id}
            onClick={() => onNavigate(id)}
            className="text-left telemetry-card hover:border-[#ff2a2a]/60 rounded-xl p-3 flex flex-col justify-between group cursor-pointer"
          >
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <div className="w-7 h-7 rounded-lg bg-zinc-950 border border-white/10 flex items-center justify-center group-hover:border-[#ff2a2a]/50">
                  <Icon className="w-3.5 h-3.5 text-[#ff2a2a]" />
                </div>
                <span className="px-2 py-0.5 rounded bg-zinc-950 border border-white/10 text-[10px] font-medium text-[#00e5ff]">
                  {tag}
                </span>
              </div>
              <h3 className="text-sm font-bold text-white font-display tracking-tight">
                {title}
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5 leading-relaxed">{desc}</p>
            </div>
            <div className="mt-2 flex items-center gap-1 text-[11px] font-semibold text-[#00e5ff] group-hover:translate-x-0.5 transition-transform">
              <Activity className="w-3 h-3" /> Open Module →
            </div>
          </button>
        ))}
      </div>

      {/* Provenance Footer */}
      <div className="flex items-center justify-between text-[11px] text-zinc-500 border-t border-white/10 pt-2">
        <span className="flex items-center gap-1.5">
          <Cpu className="w-3.5 h-3.5 text-[#00e5ff]" />
          Live telemetry & physics engine active. Open History for imported races; F1 Lab uses representative comparisons.
        </span>
      </div>
    </div>
  );
};
