import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  Flag,
  LayoutDashboard,
  MapPin,
  Play,
  SlidersHorizontal,
  TrendingUp,
  Wind,
  Wrench,
} from 'lucide-react';
import { GuidedDemo } from './components/GuidedDemo';
import { SetupPanel } from './components/SetupPanel';
import { TelemetryCharts } from './components/TelemetryCharts';
import { TelemetryPanel } from './components/TelemetryPanel';
import { F1_TEAMS, type F1Circuit } from './data/f1Catalog';
import { SimulationEngine } from './sim/engine';
import { preloadGlbAsset } from './three/assetLoader';
import {
  BASELINE_SETUP,
  type CameraMode,
  type CarSetup,
  type GraphicsQuality,
  type TelemetryPoint,
  type TelemetrySnapshot,
  type ViewMode,
} from './types/sim';

const CommandCentreView = React.lazy(() =>
  import('./components/CommandCentreView').then((m) => ({ default: m.CommandCentreView }))
);
const GarageView = React.lazy(() =>
  import('./components/GarageView').then((m) => ({ default: m.GarageView }))
);
const CircuitView = React.lazy(() =>
  import('./components/CircuitView').then((m) => ({ default: m.CircuitView }))
);
const WindTunnelView = React.lazy(() =>
  import('./components/WindTunnelView').then((m) => ({ default: m.WindTunnelView }))
);
const StrategyView = React.lazy(() =>
  import('./components/StrategyView').then((m) => ({ default: m.StrategyView }))
);
const F1DataLabView = React.lazy(() =>
  import('./components/F1DataLabView').then((m) => ({ default: m.F1DataLabView }))
);
const AIStudioView = React.lazy(() =>
  import('./components/AIStudioView').then((m) => ({ default: m.AIStudioView }))
);

const ModuleLoader: React.FC<{ label?: string }> = ({ label = 'Initializing Telemetry & 3D Pipeline…' }) => (
  <div className="w-full h-full flex flex-col items-center justify-center bg-[#07090d] border border-white/10 rounded-xl gap-3">
    <div className="w-9 h-9 rounded-full border-2 border-[#ff2a2a] border-t-[#00e5ff] animate-spin" />
    <span className="text-xs font-mono-tech uppercase tracking-widest text-zinc-400">{label}</span>
  </div>
);

const VIEW_TABS: { id: ViewMode; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'command', label: 'Command', icon: LayoutDashboard },
  { id: 'operations', label: 'Operations', icon: BarChart3 },
  { id: 'history', label: 'History', icon: MapPin },
  { id: 'garage', label: 'Garage', icon: Wrench },
  { id: 'circuit', label: 'Circuit', icon: MapPin },
  { id: 'wind-tunnel', label: 'Wind Tunnel', icon: Wind },
  { id: 'strategy', label: 'Strategy', icon: TrendingUp },
  { id: 'f1-lab', label: 'F1 Data Lab', icon: BarChart3 },
  { id: 'ai-studio', label: 'AI & ML', icon: Bot },
];

import './operations.css';
const Operations = React.lazy(() => import('./components/Operations'));
const History = React.lazy(() => import('./components/History'));
export function App() {
  const [view, setView] = useState<ViewMode>('command');
  const [setup, setSetup] = useState<CarSetup>(BASELINE_SETUP);
  const [paused, setPaused] = useState(false);
  const [simSpeed, setSimSpeed] = useState<1 | 2 | 4>(1);
  const [cameraMode, setCameraMode] = useState<CameraMode>('chase');
  const [demoActive, setDemoActive] = useState(false);
  const [selectedCircuitId, setSelectedCircuitId] = useState<F1Circuit['id']>('monza');
  const [selectedTeamId, setSelectedTeamId] = useState('redbull');
  const [selectedDriverCode, setSelectedDriverCode] = useState('VER');
  const [backendOnline, setBackendOnline] = useState(false);
  const [graphicsQuality, setGraphicsQuality] = useState<GraphicsQuality>('medium');
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    fetch('/api/v1/health')
      .then((r) => setBackendOnline(r.ok))
      .catch(() => setBackendOnline(false));
    // Quietly preload the primary F1 GLB model in background after initial paint
    const timer = window.setTimeout(() => {
      preloadGlbAsset('/assets/cars/2026_redbull_rb22.glb');
    }, 1200);
    return () => window.clearTimeout(timer);
  }, []);

  const activeTeam = F1_TEAMS.find((t) => t.id === selectedTeamId) ?? F1_TEAMS[0];

  const engineRef = useRef<SimulationEngine>(new SimulationEngine());
  const setupRef = useRef<CarSetup>(setup);
  setupRef.current = setup;

  const [telemetry, setTelemetry] = useState<TelemetrySnapshot>(() =>
    engineRef.current.getSnapshot()
  );
  const [history, setHistory] = useState<TelemetryPoint[]>(() => [
    ...engineRef.current.history,
  ]);

  const syncTelemetry = useCallback(() => {
    setTelemetry(engineRef.current.getSnapshot());
    setHistory([...engineRef.current.history]);
  }, []);

  // Background physics loop when CircuitView is not mounted (10Hz UI sync)
  useEffect(() => {
    if (view === 'circuit' || view === 'operations' || view === 'history' || paused) return;

    let rafId = 0;
    let lastTime = performance.now();
    let uiTimer = 0;

    const tick = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
      lastTime = now;
      if (dt > 0) {
        engineRef.current.step(dt * simSpeed, setupRef.current);
      }
      uiTimer += dt;
      if (uiTimer >= 0.16) {
        uiTimer = 0;
        syncTelemetry();
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [view, paused, simSpeed, syncTelemetry]);

  const handleRestart = useCallback(() => {
    engineRef.current.reset(setupRef.current);
    syncTelemetry();
  }, [syncTelemetry]);

  const handleResetSetup = useCallback(() => {
    setSetup(BASELINE_SETUP);
  }, []);

  return (
    <div className="min-h-screen lg:h-screen flex flex-col bg-[#0d0f12] text-zinc-100 select-none">
      {/* Top Navigation Bar */}
      <header className="shrink-0 flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 bg-[#111318] border-b border-zinc-800/90">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-red-600 flex items-center justify-center shadow-lg shadow-red-950/50">
              <Flag className="w-4 h-4 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-wide text-white font-display leading-none uppercase">
                  Delta<span className="text-[#FF3030]">Zero</span>
                </h1>
                <select
                  aria-label="Select Team and Driver"
                  value={`${selectedTeamId}:${selectedDriverCode}`}
                  onChange={(e) => {
                    const [tId, dCode] = e.target.value.split(':');
                    setSelectedTeamId(tId);
                    setSelectedDriverCode(dCode);
                  }}
                  className="bg-zinc-900 border border-zinc-700 rounded px-1.5 py-0.5 text-[10px] font-medium text-zinc-200 outline-none cursor-pointer"
                >
                  {F1_TEAMS.map((t) =>
                    t.drivers.map((d) => (
                      <option key={`${t.id}:${d.code}`} value={`${t.id}:${d.code}`}>
                        {t.shortName} {t.chassis} • {d.code} #{d.number}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <p className="text-[11px] text-zinc-400 leading-tight mt-0.5">
                Every Millisecond Matters. • Motorsport Engineering & Race Intelligence
              </p>
            </div>
          </div>
        </div>

        {/* Center View Switcher */}
        <nav className="flex flex-wrap items-center gap-1 bg-zinc-950 border border-zinc-800 p-1 rounded-xl">
          {VIEW_TABS.map(({ id, label, icon: Icon }) => {
            const active = view === id;
            return (
              <button
                key={id}
                onClick={() => setView(id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            );
          })}
        </nav>

        {/* Right Controls: Graphics Preset & Guided Demo */}
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5 bg-zinc-950/90 border border-white/10 rounded-lg px-2 py-1 text-[11px]">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#00e5ff]" />
            <select
              aria-label="Graphics Quality Preset"
              value={graphicsQuality}
              onChange={(e) => setGraphicsQuality(e.target.value as GraphicsQuality)}
              className="bg-transparent text-zinc-200 font-semibold outline-none cursor-pointer uppercase text-[10px]"
            >
              <option value="low" className="bg-zinc-950">GFX: Low</option>
              <option value="medium" className="bg-zinc-950">GFX: Med</option>
              <option value="high" className="bg-zinc-950">GFX: High</option>
              <option value="ultra" className="bg-zinc-950">GFX: Ultra</option>
            </select>
          </div>

          <button
            onClick={() => setDemoActive((prev) => !prev)}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
              demoActive
                ? 'bg-red-950/70 border-red-500 text-red-200'
                : 'bg-zinc-900 hover:bg-zinc-800 border-zinc-700 text-zinc-100'
            }`}
          >
            <Play className="w-3.5 h-3.5 text-red-500 fill-current" />
            {demoActive ? 'Demo Running...' : 'Guided Demo'}
          </button>
        </div>
      </header>

      {view === 'operations' ? <React.Suspense fallback={<ModuleLoader label="Loading Operations…" />}><Operations /></React.Suspense> : view === 'history' ? <React.Suspense fallback={<ModuleLoader label="Loading Archive…" />}><History /></React.Suspense> : (
      <main className="flex-1 min-h-0 p-2.5 grid grid-cols-1 lg:grid-cols-[290px_1fr_290px] gap-2.5">
        {/* Left: Persistent Car Setup */}
        <div className="min-h-0 lg:h-full">
          <SetupPanel
            setup={setup}
            onChange={setSetup}
            onReset={handleResetSetup}
          />
        </div>

        {/* Center: Active View + Live Telemetry Graphs Below */}
        <div className="flex flex-col gap-2.5 min-h-0 lg:h-full">
          <div className="flex-1 min-h-[340px]">
            <Suspense fallback={<ModuleLoader />}>
              {view === 'command' && (
                <CommandCentreView
                  setup={setup}
                  telemetry={telemetry}
                  selectedCircuitId={selectedCircuitId}
                  selectedTeamId={selectedTeamId}
                  selectedDriverCode={selectedDriverCode}
                  backendOnline={backendOnline}
                  graphicsQuality={graphicsQuality}
                  reducedMotion={reducedMotion}
                  onNavigate={setView}
                />
              )}
              {view === 'garage' && (
                <GarageView
                  setup={setup}
                  teamLabel={`${activeTeam.shortName} ${activeTeam.chassis} (${selectedDriverCode})`}
                  liveryPrimary={activeTeam.primaryColor}
                  liveryAccent={activeTeam.accentColor}
                  graphicsQuality={graphicsQuality}
                  reducedMotion={reducedMotion}
                />
              )}
              {view === 'circuit' && (
                <CircuitView
                  setup={setup}
                  engine={engineRef.current}
                  paused={paused}
                  simSpeed={simSpeed}
                  cameraMode={cameraMode}
                  liveryPrimary={activeTeam.primaryColor}
                  liveryAccent={activeTeam.accentColor}
                  graphicsQuality={graphicsQuality}
                  reducedMotion={reducedMotion}
                  onTogglePause={() => setPaused((p) => !p)}
                  onRestart={handleRestart}
                  onChangeSpeed={setSimSpeed}
                  onChangeCamera={setCameraMode}
                  onTelemetryTick={syncTelemetry}
                />
              )}
              {view === 'wind-tunnel' && (
                <WindTunnelView
                  setup={setup}
                  liveryPrimary={activeTeam.primaryColor}
                  liveryAccent={activeTeam.accentColor}
                  graphicsQuality={graphicsQuality}
                  reducedMotion={reducedMotion}
                />
              )}
              {view === 'strategy' && <StrategyView setup={setup} />}
              {view === 'f1-lab' && (
                <F1DataLabView
                  selectedCircuitId={selectedCircuitId}
                  selectedTeamId={selectedTeamId}
                  selectedDriverCode={selectedDriverCode}
                  onSelectCircuit={setSelectedCircuitId}
                  onSelectTeamDriver={(tId, dCode) => {
                    setSelectedTeamId(tId);
                    setSelectedDriverCode(dCode);
                  }}
                />
              )}
              {view === 'ai-studio' && (
                <AIStudioView setup={setup} backendOnline={backendOnline} />
              )}
            </Suspense>
          </div>

          <div className="h-[155px] shrink-0">
            <TelemetryCharts history={history} />
          </div>
        </div>

        {/* Right: Persistent Live Telemetry */}
        <div className="min-h-0 lg:h-full">
          <TelemetryPanel telemetry={telemetry} setup={setup} />
        </div>
      </main>)}

      <GuidedDemo
        active={demoActive}
        onStop={() => setDemoActive(false)}
        onSetView={setView}
        onSetSetup={setSetup}
        onSetSimSpeed={setSimSpeed}
        onSetPaused={setPaused}
      />
    </div>
  );
}

export default App;
