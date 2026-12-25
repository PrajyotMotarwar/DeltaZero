import React, { Suspense, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei';
import { Columns2, Info, Maximize2, Minimize2, Rotate3d } from 'lucide-react';
import { CAR_PARTS_INFO, CarModel3D } from './CarModel3D';
import { GlbCarMesh } from './GlbCarMesh';
import { useCarAssets } from '../data/carAssets';
import type { CarPartId, CarSetup } from '../types/sim';

interface GarageViewProps {
  setup: CarSetup;
  teamLabel?: string;
  liveryPrimary?: string;
  liveryAccent?: string;
}

const PART_LIST: CarPartId[] = [
  'frontWing',
  'rearWing',
  'floor',
  'sidepods',
  'suspension',
  'brakes',
  'tires',
];

class MeshErrorBoundary extends React.Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export const GarageView: React.FC<GarageViewProps> = ({
  setup,
  teamLabel = 'DeltaZero VX-26',
  liveryPrimary,
  liveryAccent,
}) => {
  const [selectedPart, setSelectedPart] = useState<CarPartId>('frontWing');
  const carAssets = useCarAssets();
  const [selectedCarId, setSelectedCarId] = useState<string>('2026-rb22');
  const [compareCarId, setCompareCarId] = useState<string>('2026-mclaren-mcl40');
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const info = CAR_PARTS_INFO[selectedPart];
  const activeCar = carAssets.find((c) => c.id === selectedCarId) ?? carAssets[0];
  const compareCar = carAssets.find((c) => c.id === compareCarId) ?? carAssets[1] ?? carAssets[0];

  const toggleFullscreen = () => {
    if (!containerRef.current) return;
    if (!document.fullscreenElement) {
      containerRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full bg-[#0b0d10] rounded-xl overflow-hidden border border-zinc-800/80"
    >
      {/* Top overlay bar */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 bg-zinc-900/90 backdrop-blur-md border border-zinc-800 px-3 py-1.5 rounded-lg">
          <Rotate3d className="w-4 h-4 text-red-500" />
          <span className="text-xs font-semibold tracking-wide text-zinc-200 uppercase">
            {teamLabel} • 3D Vehicle Lab
          </span>
          <select
            aria-label="Primary 3D Car Model"
            value={selectedCarId}
            onChange={(e) => setSelectedCarId(e.target.value)}
            className="bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-[11px] text-zinc-100 cursor-pointer max-w-[230px]"
          >
            {carAssets.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setCompareMode((v) => !v)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
              compareMode
                ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-300'
                : 'bg-zinc-950 border-zinc-700 text-zinc-300 hover:text-white'
            }`}
          >
            <Columns2 className="w-3 h-3" />
            Compare
          </button>

          {compareMode && (
            <select
              aria-label="Comparison 3D Car Model"
              value={compareCarId}
              onChange={(e) => setCompareCarId(e.target.value)}
              className="bg-zinc-950 border border-zinc-700 rounded px-2 py-0.5 text-[11px] text-cyan-200 cursor-pointer max-w-[230px]"
            >
              {carAssets.filter((c) => c.url).map((c) => (
                <option key={c.id} value={c.id}>
                  vs {c.name}
                </option>
              ))}
            </select>
          )}

          <button
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className="p-1 rounded bg-zinc-950 border border-zinc-700 text-zinc-300 hover:text-white cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Part quick-select chips when in procedural mode */}
        {!activeCar.url && (
          <div className="pointer-events-auto flex flex-wrap gap-1 bg-zinc-900/85 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            {PART_LIST.map((partId) => {
              const active = selectedPart === partId;
              return (
                <button
                  key={partId}
                  onClick={() => setSelectedPart(partId)}
                  className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-red-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                  }`}
                >
                  {CAR_PARTS_INFO[partId].name.split(' ')[0]}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 3D Canvas */}
      <Canvas
        shadows
        dpr={[1, 2]}
        camera={{ position: compareMode ? [6.2, 3.0, 6.2] : [4.4, 2.2, 4.6], fov: 38 }}
        gl={{ antialias: true }}
      >
        <color attach="background" args={['#0b0d10']} />
        <fog attach="fog" args={['#0b0d10', 12, 28]} />

        <ambientLight intensity={0.75} />
        <directionalLight position={[5, 8, 5]} intensity={1.9} castShadow />
        <directionalLight position={[-5, 4, -4]} intensity={1.0} color="#93c5fd" />
        <spotLight position={[0, 7, 0]} intensity={1.2} angle={0.6} penumbra={0.8} />

        {activeCar.url ? (
          <MeshErrorBoundary
            fallback={
              <CarModel3D
                setup={setup}
                selectedPart={selectedPart}
                onSelectPart={setSelectedPart}
                interactive
                liveryPrimary={liveryPrimary}
                liveryAccent={liveryAccent}
              />
            }
          >
            <Suspense
              fallback={
                <CarModel3D
                  setup={setup}
                  selectedPart={selectedPart}
                  onSelectPart={setSelectedPart}
                  interactive={false}
                  liveryPrimary={liveryPrimary}
                  liveryAccent={liveryAccent}
                />
              }
            >
              <GlbCarMesh
                url={activeCar.url}
                position={compareMode ? [-1.5, 0, 0] : [0, 0, 0]}
              />
              {compareMode && compareCar.url && (
                <GlbCarMesh url={compareCar.url} position={[1.5, 0, 0]} />
              )}
            </Suspense>
          </MeshErrorBoundary>
        ) : (
          <CarModel3D
            setup={setup}
            selectedPart={selectedPart}
            onSelectPart={setSelectedPart}
            interactive
            liveryPrimary={liveryPrimary}
            liveryAccent={liveryAccent}
          />
        )}

        <ContactShadows position={[0, 0.005, 0]} opacity={0.65} scale={12} blur={1.8} far={4} />
        <Grid
          args={[18, 18]}
          cellSize={0.5}
          cellThickness={0.5}
          cellColor="#1e2430"
          sectionSize={2}
          sectionThickness={1}
          sectionColor="#2d3548"
          fadeDistance={14}
          fadeStrength={1}
          position={[0, 0.001, 0]}
        />
        <OrbitControls
          enablePan={false}
          minDistance={2.8}
          maxDistance={11}
          minPolarAngle={0.2}
          maxPolarAngle={Math.PI / 2 - 0.04}
        />
      </Canvas>

      {/* Bottom info card */}
      <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-md z-10 bg-zinc-900/92 backdrop-blur-md border border-zinc-800 rounded-xl p-3.5 shadow-2xl">
        <div className="flex items-start gap-2.5">
          <div className="p-1.5 rounded-lg bg-red-600/15 text-red-400 shrink-0 mt-0.5">
            <Info className="w-4 h-4" />
          </div>
          {activeCar.url ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{activeCar.name}</h3>
                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {activeCar.license}
                </span>
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                Visual 3D mesh ({activeCar.attribution}). Drag to rotate, scroll to zoom.
              </p>
              <p className="text-[11px] text-cyan-300/90 mt-1.5">
                Physics: Uses configurable DeltaZero setup profile (2026 baseline 768 kg dry mass + fuel).
              </p>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white">{info.name}</h3>
                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {info.tagline}
                </span>
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">{info.explanation}</p>
              <p className="text-[11px] text-emerald-400/90 mt-1.5 font-medium">
                Tip: {info.setupTip}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
