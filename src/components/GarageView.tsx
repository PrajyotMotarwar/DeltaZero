import React, { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Grid, Html, MeshReflectorMaterial, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  Camera,
  Columns2,
  Eye,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Palette,
  Rotate3d,
} from 'lucide-react';
import { CAR_PARTS_INFO, CarModel3D, type LiveryFinish } from './CarModel3D';
import { GlbCarMesh } from './GlbCarMesh';
import { AssetLoadBadge } from './AssetLoadBadge';
import { useCarAssets } from '../data/carAssets';
import { PostProcessingPipeline, StudioEnvironment } from '../three/PostProcessingPipeline';
import {
  getGraphicsConfig,
  type CarPartId,
  type CarSetup,
  type GraphicsQuality,
  type VehicleClass,
} from '../types/sim';

interface GarageViewProps {
  setup: CarSetup;
  teamLabel?: string;
  liveryPrimary?: string;
  liveryAccent?: string;
  graphicsQuality?: GraphicsQuality;
  reducedMotion?: boolean;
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

type CameraPresetId = 'hero' | 'frontWing' | 'sidepods' | 'rear' | 'cockpit' | 'top';

const CAMERA_PRESETS: Record<
  CameraPresetId,
  { label: string; pos: [number, number, number]; target: [number, number, number] }
> = {
  hero: { label: 'Hero 3/4', pos: [4.4, 2.0, 4.6], target: [0, 0.45, 0] },
  frontWing: { label: 'Front Wing', pos: [2.1, 0.9, 3.6], target: [0, 0.25, 2.1] },
  sidepods: { label: 'Sidepods & Floor', pos: [3.2, 1.0, 0.2], target: [0, 0.35, 0] },
  rear: { label: 'Rear Diffuser', pos: [-2.3, 1.2, -3.7], target: [0, 0.45, -1.7] },
  cockpit: { label: 'Cockpit Halo', pos: [1.3, 1.5, 1.1], target: [0, 0.65, 0.25] },
  top: { label: 'Top Plan', pos: [0.01, 6.2, 0.01], target: [0, 0, 0] },
};

const HOTSPOT_POSITIONS: Record<CarPartId, [number, number, number]> = {
  frontWing: [0, 0.38, 2.42],
  rearWing: [0, 1.08, -2.2],
  floor: [0.85, 0.14, 0.1],
  sidepods: [-0.68, 0.48, -0.1],
  suspension: [0.62, 0.46, 1.6],
  brakes: [-0.74, 0.35, 1.62],
  tires: [0.95, 0.55, -1.56],
};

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

const CameraRig: React.FC<{
  preset: CameraPresetId;
  compareMode: boolean;
  transitionTrigger: number;
}> = ({ preset, compareMode, transitionTrigger }) => {
  const { camera } = useThree();
  const controlsRef = useRef<any>(null);
  const animatingRef = useRef(false);
  const targetPos = useRef(new THREE.Vector3(4.4, 2.0, 4.6));
  const targetLook = useRef(new THREE.Vector3(0, 0.45, 0));

  useEffect(() => {
    const cfg = CAMERA_PRESETS[preset];
    if (compareMode && preset === 'hero') {
      targetPos.current.set(6.2, 2.8, 6.2);
      targetLook.current.set(0, 0.45, 0);
    } else {
      targetPos.current.set(...cfg.pos);
      targetLook.current.set(...cfg.target);
    }
    animatingRef.current = true;
  }, [preset, compareMode, transitionTrigger]);

  useFrame((_, delta) => {
    if (!animatingRef.current) return;
    const dt = Math.min(delta, 0.05);
    const speed = 6.5 * dt;
    camera.position.lerp(targetPos.current, speed);
    if (controlsRef.current) {
      controlsRef.current.target.lerp(targetLook.current, speed);
      controlsRef.current.update();
    }
    if (camera.position.distanceTo(targetPos.current) < 0.03) {
      animatingRef.current = false;
    }
  });

  return (
    <OrbitControls
      ref={controlsRef}
      enablePan={false}
      minDistance={2.2}
      maxDistance={12}
      minPolarAngle={0.12}
      maxPolarAngle={Math.PI / 2 - 0.04}
      onStart={() => {
        animatingRef.current = false;
      }}
    />
  );
};

export const GarageView: React.FC<GarageViewProps> = ({
  setup,
  teamLabel = 'DeltaZero VX-26',
  liveryPrimary = '#181b24',
  liveryAccent = '#ff2a2a',
  graphicsQuality = 'high',
  reducedMotion = false,
}) => {
  const [selectedPart, setSelectedPart] = useState<CarPartId>('frontWing');
  const carAssets = useCarAssets();
  const [selectedCarId, setSelectedCarId] = useState<string>('2026-rb22');
  const [compareCarId, setCompareCarId] = useState<string>('2026-mclaren-mcl40');
  const [compareMode, setCompareMode] = useState<boolean>(false);
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('F1');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('hero');
  const [camTrigger, setCamTrigger] = useState(0);
  const [exploded, setExploded] = useState(false);
  const [showHotspots, setShowHotspots] = useState(true);
  const [showLiveryPanel, setShowLiveryPanel] = useState(false);
  const [customPrimary, setCustomPrimary] = useState<string>(liveryPrimary);
  const [customAccent, setCustomAccent] = useState<string>(liveryAccent);
  const [liveryFinish, setLiveryFinish] = useState<LiveryFinish>('gloss');
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setCustomPrimary(liveryPrimary);
    setCustomAccent(liveryAccent);
  }, [liveryPrimary, liveryAccent]);

  const graphics = getGraphicsConfig(graphicsQuality, reducedMotion);
  const info = CAR_PARTS_INFO[selectedPart];
  const activeCar = carAssets.find((c) => c.id === selectedCarId) ?? carAssets[0];
  const compareCar = carAssets.find((c) => c.id === compareCarId) ?? carAssets[1] ?? carAssets[0];
  const isProceduralMode = !activeCar.url || vehicleClass === 'F2';

  const selectPreset = (p: CameraPresetId) => {
    setCameraPreset(p);
    setCamTrigger((n) => n + 1);
  };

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
      className="relative w-full h-full bg-[#07090d] rounded-xl overflow-hidden border border-white/10"
    >
      {/* Top overlay bar + non-overlapping livery drawer */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 glass-panel px-3 py-1.5 rounded-xl">
          <Rotate3d className="w-4 h-4 text-[#ff2a2a]" />
          <span className="text-xs font-semibold tracking-wide text-zinc-100 font-display uppercase">
            {teamLabel}
          </span>

          {/* F1 / F2 Class Selector */}
          <div className="flex items-center bg-zinc-950/90 border border-white/10 rounded-lg p-0.5">
            {(['F1', 'F2'] as VehicleClass[]).map((cls) => (
              <button
                key={cls}
                onClick={() => {
                  setVehicleClass(cls);
                  if (cls === 'F2') setSelectedCarId('procedural');
                }}
                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                  vehicleClass === cls
                    ? 'bg-[#ff2a2a] text-white'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {cls}
              </button>
            ))}
          </div>

          <select
            aria-label="Primary 3D Car Model"
            value={selectedCarId}
            onChange={(e) => {
              setSelectedCarId(e.target.value);
              if (e.target.value !== 'procedural') setVehicleClass('F1');
            }}
            className="bg-zinc-950 border border-zinc-700/80 rounded-lg px-2 py-0.5 text-[11px] text-zinc-100 cursor-pointer max-w-[200px]"
          >
            {carAssets.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <button
            onClick={() => setCompareMode((v) => !v)}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
              compareMode
                ? 'bg-[#00e5ff]/15 border-[#00e5ff]/50 text-[#00e5ff]'
                : 'bg-zinc-950 border-zinc-700/80 text-zinc-300 hover:text-white'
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
              className="bg-zinc-950 border border-zinc-700/80 rounded-lg px-2 py-0.5 text-[11px] text-[#00e5ff] cursor-pointer max-w-[180px]"
            >
              {carAssets
                .filter((c) => c.url)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    vs {c.name}
                  </option>
                ))}
            </select>
          )}

          {isProceduralMode && (
            <>
              <button
                onClick={() => setExploded((v) => !v)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  exploded
                    ? 'bg-[#ff2a2a]/20 border-[#ff2a2a]/60 text-red-300'
                    : 'bg-zinc-950 border-zinc-700/80 text-zinc-300 hover:text-white'
                }`}
              >
                <Layers className="w-3 h-3" />
                Explode
              </button>

              <button
                onClick={() => setShowHotspots((v) => !v)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  showHotspots
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                    : 'bg-zinc-950 border-zinc-700/80 text-zinc-300 hover:text-white'
                }`}
              >
                <Eye className="w-3 h-3" />
                Hotspots
              </button>

              <button
                onClick={() => setShowLiveryPanel((v) => !v)}
                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                  showLiveryPanel
                    ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                    : 'bg-zinc-950 border-zinc-700/80 text-zinc-300 hover:text-white'
                }`}
              >
                <Palette className="w-3 h-3" />
                Livery
              </button>
            </>
          )}

          <button
            onClick={toggleFullscreen}
            title="Toggle Fullscreen"
            className="p-1 rounded-lg bg-zinc-950 border border-zinc-700/80 text-zinc-300 hover:text-white cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Camera Presets */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1 glass-panel p-1 rounded-xl">
          <Camera className="w-3.5 h-3.5 text-[#00e5ff] ml-1.5 mr-0.5" />
          {(Object.keys(CAMERA_PRESETS) as CameraPresetId[]).map((id) => (
            <button
              key={id}
              onClick={() => selectPreset(id)}
              className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-colors cursor-pointer ${
                cameraPreset === id
                  ? 'bg-[#00e5ff]/20 text-[#00e5ff] border border-[#00e5ff]/40'
                  : 'text-zinc-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {CAMERA_PRESETS[id].label}
            </button>
          ))}
        </div>
        </div>

        {/* Livery Customizer Drawer — cleanly below camera presets */}
        {showLiveryPanel && isProceduralMode && (
          <div className="pointer-events-auto self-start glass-panel rounded-xl p-3 w-64 space-y-2.5">
            <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-200 flex items-center gap-1.5">
              <Palette className="w-3.5 h-3.5 text-[#ff2a2a]" />
              Livery & Clear-Coat
            </div>
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <label className="flex flex-col gap-1 text-zinc-400">
                Primary
                <input
                  type="color"
                  value={customPrimary}
                  onChange={(e) => setCustomPrimary(e.target.value)}
                  className="w-full h-7 rounded bg-zinc-900 border border-white/10 cursor-pointer"
                />
              </label>
              <label className="flex flex-col gap-1 text-zinc-400">
                Accent
                <input
                  type="color"
                  value={customAccent}
                  onChange={(e) => setCustomAccent(e.target.value)}
                  className="w-full h-7 rounded bg-zinc-900 border border-white/10 cursor-pointer"
                />
              </label>
            </div>
            <div className="flex gap-1">
              {(['gloss', 'metallic', 'matte'] as LiveryFinish[]).map((f) => (
                <button
                  key={f}
                  onClick={() => setLiveryFinish(f)}
                  className={`flex-1 py-1 rounded text-[10px] font-semibold uppercase cursor-pointer border ${
                    liveryFinish === f
                      ? 'bg-[#ff2a2a]/20 border-[#ff2a2a] text-white'
                      : 'bg-zinc-950 border-white/10 text-zinc-400'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* 3D Canvas */}
      <Canvas
        shadows={graphics.shadows}
        dpr={graphics.dpr}
        camera={{ position: [4.4, 2.0, 4.6], fov: 38 }}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <color attach="background" args={['#07090d']} />
        <fog attach="fog" args={['#07090d', 13, 30]} />

        <StudioEnvironment intensity={0.9} />
        <PostProcessingPipeline graphics={graphics} exposure={1.1} />

        <ambientLight intensity={0.45} />
        <directionalLight
          position={[5, 8, 5]}
          intensity={2.1}
          castShadow={graphics.shadows}
          shadow-mapSize={[graphics.shadowMapSize, graphics.shadowMapSize]}
        />
        <directionalLight position={[-6, 4, -4]} intensity={1.1} color="#7dd3fc" />
        <spotLight position={[0, 7.5, 1]} intensity={1.5} angle={0.55} penumbra={0.85} />

        {!isProceduralMode && activeCar.url ? (
          <MeshErrorBoundary
            fallback={
              <CarModel3D
                setup={setup}
                selectedPart={selectedPart}
                onSelectPart={setSelectedPart}
                interactive
                liveryPrimary={customPrimary}
                liveryAccent={customAccent}
                liveryFinish={liveryFinish}
                vehicleClass={vehicleClass}
                explodedFactor={exploded ? 1 : 0}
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
                  liveryPrimary={customPrimary}
                  liveryAccent={customAccent}
                  vehicleClass={vehicleClass}
                />
              }
            >
              <GlbCarMesh
                url={activeCar.url}
                position={compareMode ? [-1.5, 0, 0] : [0, 0, 0]}
                fallback={
                  <group position={compareMode ? [-1.5, 0, 0] : [0, 0, 0]}>
                    <CarModel3D
                      setup={setup}
                      interactive={false}
                      liveryPrimary={customPrimary}
                      liveryAccent={customAccent}
                      vehicleClass={vehicleClass}
                    />
                  </group>
                }
              />
              {compareMode && compareCar.url && (
                <GlbCarMesh url={compareCar.url} position={[1.5, 0, 0]} />
              )}
            </Suspense>
          </MeshErrorBoundary>
        ) : (
          <group>
            <group position={compareMode ? [-1.35, 0, 0] : [0, 0, 0]}>
              <CarModel3D
                setup={setup}
                selectedPart={selectedPart}
                onSelectPart={setSelectedPart}
                interactive
                liveryPrimary={customPrimary}
                liveryAccent={customAccent}
                liveryFinish={liveryFinish}
                vehicleClass={vehicleClass}
                explodedFactor={exploded ? 1 : 0}
              />
              {showHotspots &&
                !exploded &&
                PART_LIST.map((partId) => {
                  const [hx, hy, hz] = HOTSPOT_POSITIONS[partId];
                  const active = selectedPart === partId;
                  return (
                    <Html key={partId} position={[hx, hy, hz]} center zIndexRange={[1, 0]}>
                      <button
                        onClick={() => setSelectedPart(partId)}
                        className={`px-1.5 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border backdrop-blur-md transition-all cursor-pointer whitespace-nowrap leading-none ${
                          active
                            ? 'bg-[#ff2a2a] border-white text-white shadow-lg'
                            : 'bg-zinc-950/85 border-white/25 text-zinc-200 hover:border-[#00e5ff] hover:text-[#00e5ff]'
                        }`}
                      >
                        {CAR_PARTS_INFO[partId].name.split(' ')[0]}
                      </button>
                    </Html>
                  );
                })}
            </group>

            {/* In compareMode with F2/Procedural, show F1 vs F2 side-by-side */}
            {compareMode && (
              <group position={[1.35, 0, 0]}>
                <CarModel3D
                  setup={setup}
                  liveryPrimary="#141821"
                  liveryAccent="#00e5ff"
                  liveryFinish="metallic"
                  vehicleClass={vehicleClass === 'F1' ? 'F2' : 'F1'}
                />
              </group>
            )}
          </group>
        )}

        <ContactShadows position={[0, 0.008, 0]} opacity={0.65} scale={14} blur={1.8} far={4} frames={1} resolution={256} />

        {/* Planar reflective showroom floor on High/Ultra */}
        {graphics.reflections ? (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
            <planeGeometry args={[28, 28]} />
            <MeshReflectorMaterial
              blur={[300, 80]}
              resolution={512}
              mixBlur={0.85}
              mixStrength={28}
              roughness={0.42}
              depthScale={1.1}
              minDepthThreshold={0.4}
              maxDepthThreshold={1.4}
              color="#0b0e14"
              metalness={0.65}
              mirror={0.45}
            />
          </mesh>
        ) : (
          <Grid
            args={[20, 20]}
            cellSize={0.5}
            cellThickness={0.5}
            cellColor="#1e2430"
            sectionSize={2}
            sectionThickness={1}
            sectionColor="#2d3548"
            fadeDistance={15}
            fadeStrength={1}
            position={[0, 0.001, 0]}
          />
        )}

        <CameraRig preset={cameraPreset} compareMode={compareMode} transitionTrigger={camTrigger} />
      </Canvas>

      {/* Real-progress GLB loader badge */}
      {!isProceduralMode && activeCar.url && (
        <AssetLoadBadge
          urls={
            compareMode && compareCar.url
              ? [activeCar.url, compareCar.url]
              : [activeCar.url]
          }
          className="absolute bottom-3 right-3 z-20"
        />
      )}

      {/* Bottom info card */}
      <div className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-md z-10 glass-panel rounded-xl p-3.5">
        <div className="flex items-start gap-2.5">
          <div className="p-1.5 rounded-lg bg-[#ff2a2a]/15 text-[#ff2a2a] shrink-0 mt-0.5">
            <Info className="w-4 h-4" />
          </div>
          {!isProceduralMode && activeCar.url ? (
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-white font-display">{activeCar.name}</h3>
                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-300">
                  {activeCar.license}
                </span>
              </div>
              <p className="text-xs text-zinc-300 mt-1 leading-relaxed">
                {compareMode
                  ? `Side-by-side comparison: ${activeCar.name} vs ${compareCar.name}.`
                  : `Visual 3D mesh (${activeCar.attribution}). Switch to F2 or Interactive Rig for exploded-view, livery & hotspot inspection.`}
              </p>
            </div>
          ) : (
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-white font-display">
                  {vehicleClass} • {info.name}
                </h3>
                <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-zinc-800 text-[#00e5ff]">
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
