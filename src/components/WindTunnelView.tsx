import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArrowDown, Camera, Eye, Flame, Sliders, Wind } from 'lucide-react';
import { CarModel3D } from './CarModel3D';
import { GlbCarMesh } from './GlbCarMesh';
import { useCarAssets } from '../data/carAssets';
import { computeAeroForces } from '../sim/physics';
import { PostProcessingPipeline, StudioEnvironment } from '../three/PostProcessingPipeline';
import {
  getGraphicsConfig,
  type CarSetup,
  type GraphicsQuality,
  type VehicleClass,
  type WindTunnelCamera,
} from '../types/sim';

interface WindTunnelViewProps {
  setup: CarSetup;
  liveryPrimary?: string;
  liveryAccent?: string;
  graphicsQuality?: GraphicsQuality;
  reducedMotion?: boolean;
}

interface AirflowParticlesProps {
  windSpeedKmh: number;
  mode: 'streamlines' | 'smoke' | 'vortex';
  setup: CarSetup;
  drsOpen: boolean;
  yawDeg: number;
  particleCount: number;
}

const AirflowParticles: React.FC<AirflowParticlesProps> = ({
  windSpeedKmh,
  mode,
  setup,
  drsOpen,
  yawDeg,
  particleCount,
}) => {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, colors, seeds } = useMemo(() => {
    const pos = new Float32Array(particleCount * 3);
    const col = new Float32Array(particleCount * 3);
    const s = new Float32Array(particleCount * 3);

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      let laneX = (Math.random() - 0.5) * 2.5;
      let laneY = 0.08 + Math.random() * 1.45;
      if (mode === 'smoke') {
        laneX = (Math.random() - 0.5) * 0.42;
      } else if (mode === 'vortex') {
        // Focus on wingtip & floor-edge vortex cores
        const side = i % 2 === 0 ? 1 : -1;
        laneX = side * (0.55 + Math.random() * 0.45);
        laneY = 0.14 + Math.random() * 0.72;
      }
      const z = -5.5 + Math.random() * 11;

      pos[i3] = laneX;
      pos[i3 + 1] = laneY;
      pos[i3 + 2] = z;

      s[i3] = laneX;
      s[i3 + 1] = laneY;
      s[i3 + 2] = Math.random();

      col[i3] = 0.15;
      col[i3 + 1] = 0.75;
      col[i3 + 2] = 1.0;
    }
    return { positions: pos, colors: col, seeds: s };
  }, [mode, particleCount]);

  useFrame((state, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = pts.geometry.getAttribute('color') as THREE.BufferAttribute;
    const pArr = posAttr.array as Float32Array;
    const cArr = colAttr.array as Float32Array;

    const baseSpeed = (windSpeedKmh / 3.6) * 0.24;
    const effectiveRearWing = drsOpen ? setup.rearWing * 0.32 : setup.rearWing;
    const rwLift = (effectiveRearWing / 45) * 0.58;
    const fwDeflect = (setup.frontWing / 45) * 0.24;
    const yawRad = THREE.MathUtils.degToRad(yawDeg);
    const dt = Math.min(delta, 0.05);
    const tClock = state.clock.elapsedTime;

    for (let i = 0; i < particleCount; i++) {
      const i3 = i * 3;
      let x = pArr[i3];
      let y = pArr[i3 + 1];
      let z = pArr[i3 + 2];
      let localSpeedMult = 1.0;

      // Crosswind yaw drift
      x += Math.sin(yawRad) * baseSpeed * dt * 0.45;

      // Deflect around nose, halo, sidepods, Venturi floor, and rear wing
      if (z < 2.65 && z > -2.6 && Math.abs(x) < 1.15) {
        if (z > 1.25 && y < 0.72) {
          // Front wing upwash
          y += (0.24 + fwDeflect) * dt * 3.2;
          localSpeedMult = 1.2;
        } else if (z > -0.85 && z <= 1.25 && y < 0.96) {
          // Sidepod & cockpit acceleration
          y += 0.2 * dt * 2.4;
          x += Math.sign(x || 0.1) * 0.18 * dt * 2.0;
          localSpeedMult = 1.34;
        } else if (z <= -1.4 && z > -2.65 && y > 0.34 && y < 1.4) {
          // Rear wing upwash + DRS effect
          y += rwLift * dt * 3.8;
          localSpeedMult = drsOpen ? 1.08 : 0.72 + (1 - effectiveRearWing / 45) * 0.25;
        } else if (y < 0.22) {
          // Venturi underbody acceleration
          localSpeedMult = 1.54;
        }
      }

      // Helical wingtip vortex & rear diffuser wake turbulence
      if (mode === 'vortex' && z < 2.2) {
        const swirl = 1.8 * dt;
        const sign = Math.sign(seeds[i3] || 1);
        const angle = tClock * 7 + z * 2.8 + seeds[i3 + 2] * 6.28;
        x += Math.cos(angle) * swirl * 0.32 * sign;
        y += Math.sin(angle) * swirl * 0.28;
      } else if (z < -2.2 && Math.abs(x) < 1.0) {
        y += Math.sin(z * 5.2 + seeds[i3 + 2] * 12) * 0.028;
        localSpeedMult *= 0.8;
      }

      z -= baseSpeed * localSpeedMult * dt;

      if (z < -5.5) {
        z = 5.5;
        x = seeds[i3];
        y = seeds[i3 + 1];
      }

      pArr[i3] = x;
      pArr[i3 + 1] = y;
      pArr[i3 + 2] = z;

      const speedNorm = Math.min(1, Math.max(0, (localSpeedMult - 0.7) / 0.85));
      if (speedNorm < 0.5) {
        const t = speedNorm * 2;
        cArr[i3] = 0.08 + t * 0.12;
        cArr[i3 + 1] = 0.5 + t * 0.45;
        cArr[i3 + 2] = 1.0 - t * 0.3;
      } else {
        const t = (speedNorm - 0.5) * 2;
        cArr[i3] = 0.2 + t * 0.8;
        cArr[i3 + 1] = 0.95 - t * 0.65;
        cArr[i3 + 2] = 0.7 - t * 0.65;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={mode === 'smoke' ? 0.095 : 0.065}
        vertexColors
        transparent
        opacity={mode === 'smoke' ? 0.85 : 0.78}
        depthWrite={false}
      />
    </points>
  );
};

const ForceArrow: React.FC<{
  position: [number, number, number];
  direction: 'down' | 'back';
  length: number;
  color: string;
}> = ({ position, direction, length, color }) => {
  const clampedLen = Math.max(0.4, Math.min(2.4, length));
  if (direction === 'down') {
    return (
      <group position={position}>
        <mesh position={[0, clampedLen * 0.5, 0]}>
          <cylinderGeometry args={[0.035, 0.035, clampedLen, 12]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} />
        </mesh>
        <mesh position={[0, 0.08, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.1, 0.24, 14]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={position}>
      <mesh position={[0, 0, -clampedLen * 0.5]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, clampedLen, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} />
      </mesh>
      <mesh position={[0, 0, -clampedLen - 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.1, 0.24, 14]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.75} />
      </mesh>
    </group>
  );
};

const WindTunnelChamber: React.FC = () => {
  return (
    <group>
      {/* Rolling road floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
        <planeGeometry args={[12, 16]} />
        <meshStandardMaterial color="#0f131b" roughness={0.45} metalness={0.35} />
      </mesh>
      {/* Rolling road steel belt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.004, 0]}>
        <planeGeometry args={[3.2, 11]} />
        <meshStandardMaterial color="#181e2a" roughness={0.28} metalness={0.6} />
      </mesh>
      <gridHelper args={[12, 24, '#1e293b', '#141923']} position={[0, 0.006, 0]} />

      {/* Transparent glass chamber side walls & ceiling ribs (lightweight, no transmission pass) */}
      {[-3.2, 3.2].map((x, idx) => (
        <mesh key={idx} position={[x, 1.8, 0]}>
          <boxGeometry args={[0.03, 3.6, 12]} />
          <meshStandardMaterial
            color="#38bdf8"
            transparent
            opacity={0.06}
            roughness={0.18}
            metalness={0.2}
            depthWrite={false}
          />
        </mesh>
      ))}
      {[-4.5, -1.5, 1.5, 4.5].map((z, idx) => (
        <group key={idx} position={[0, 0, z]}>
          <mesh position={[-3.2, 1.8, 0]}>
            <boxGeometry args={[0.08, 3.6, 0.08]} />
            <meshStandardMaterial color="#272e3d" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[3.2, 1.8, 0]}>
            <boxGeometry args={[0.08, 3.6, 0.08]} />
            <meshStandardMaterial color="#272e3d" metalness={0.8} roughness={0.3} />
          </mesh>
          <mesh position={[0, 3.6, 0]}>
            <boxGeometry args={[6.48, 0.08, 0.08]} />
            <meshStandardMaterial color="#272e3d" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

const CameraRig: React.FC<{ preset: WindTunnelCamera }> = ({ preset }) => {
  const { camera } = useThree();
  useEffect(() => {
    const map: Record<WindTunnelCamera, [number, number, number]> = {
      side: [6.2, 1.35, 0.1],
      front34: [4.2, 2.1, 4.5],
      top: [0.01, 7.2, 0.01],
      rear: [2.4, 1.4, -5.2],
    };
    const [x, y, z] = map[preset];
    camera.position.set(x, y, z);
    camera.lookAt(0, 0.5, 0);
  }, [preset, camera]);

  return <OrbitControls enablePan={false} minDistance={2.8} maxDistance={11} target={[0, 0.5, 0]} />;
};

export const WindTunnelView: React.FC<WindTunnelViewProps> = ({
  setup,
  liveryPrimary,
  liveryAccent,
  graphicsQuality = 'high',
  reducedMotion = false,
}) => {
  const [windSpeedKmh, setWindSpeedKmh] = useState(250);
  const [flowMode, setFlowMode] = useState<'streamlines' | 'smoke' | 'vortex'>('streamlines');
  const [showArrows, setShowArrows] = useState(true);
  const [pressureHeatmap, setPressureHeatmap] = useState(false);
  const [drsOpen, setDrsOpen] = useState(false);
  const [vehicleClass, setVehicleClass] = useState<VehicleClass>('F1');
  const [camPreset, setCamPreset] = useState<WindTunnelCamera>('side');
  const [localFrontWing, setLocalFrontWing] = useState<number>(setup.frontWing);
  const [localRearWing, setLocalRearWing] = useState<number>(setup.rearWing);

  const carAssets = useCarAssets();
  const [selectedCarId, setSelectedCarId] = useState<string>('procedural');
  const activeCar = carAssets.find((c) => c.id === selectedCarId) ?? carAssets[0];
  const graphics = getGraphicsConfig(graphicsQuality, reducedMotion);
  const particleCount = Math.round(1200 * graphics.particleScale);

  const [custom, override] = useState(false);
  const [inputs, adjust] = useState({
    density: 1.225,
    area: 1.5,
    drag: 0.65,
    lift: 3,
    yaw: 0,
    height: 40,
  });

  const effectiveSetup = useMemo(
    () => ({
      ...setup,
      frontWing: localFrontWing,
      rearWing: drsOpen ? Math.max(4, localRearWing * 0.35) : localRearWing,
    }),
    [setup, localFrontWing, localRearWing, drsOpen]
  );

  const aero = useMemo(() => {
    const original = computeAeroForces(effectiveSetup, windSpeedKmh / 3.6, {
      drsOpen,
      rideHeightMm: inputs.height,
    });
    if (!custom) return original;
    const axial = (windSpeedKmh / 3.6) * Math.cos((inputs.yaw * Math.PI) / 180);
    const pressureArea = 0.5 * inputs.density * axial ** 2 * inputs.area;
    const downforceN = pressureArea * inputs.lift;
    const frontDownforceN = (downforceN * original.aeroBalancePct) / 100;
    return {
      ...original,
      dragN: pressureArea * inputs.drag,
      downforceN,
      frontDownforceN,
      rearDownforceN: downforceN - frontDownforceN,
    };
  }, [effectiveSetup, windSpeedKmh, custom, inputs, drsOpen]);

  // DRS Open vs Closed A/B comparison at current speed & wing angles
  const drsComparison = useMemo(() => {
    const baseSetup = { ...setup, frontWing: localFrontWing, rearWing: localRearWing };
    const closed = computeAeroForces(baseSetup, windSpeedKmh / 3.6, {
      drsOpen: false,
      rideHeightMm: inputs.height,
    });
    const open = computeAeroForces(baseSetup, windSpeedKmh / 3.6, {
      drsOpen: true,
      rideHeightMm: inputs.height,
    });
    return {
      deltaDf: Math.round(open.downforceN - closed.downforceN),
      deltaDrag: Math.round(open.dragN - closed.dragN),
      deltaDragPct: closed.dragN > 1 ? (((open.dragN - closed.dragN) / closed.dragN) * 100).toFixed(1) : '0.0',
    };
  }, [setup, localFrontWing, localRearWing, windSpeedKmh, inputs.height]);

  const ldRatio = aero.dragN > 1 ? (aero.downforceN / aero.dragN).toFixed(2) : '0.00';
  const peakAirflowKmh = Math.round(windSpeedKmh * 1.54);

  const applyAeroPreset = (preset: 'high-df' | 'balanced' | 'low-drag') => {
    if (preset === 'high-df') {
      setLocalFrontWing(36);
      setLocalRearWing(38);
    } else if (preset === 'balanced') {
      setLocalFrontWing(22);
      setLocalRearWing(24);
    } else {
      setLocalFrontWing(10);
      setLocalRearWing(12);
    }
  };

  return (
    <div className="relative w-full h-full bg-[#07090d] rounded-xl overflow-hidden border border-white/10">
      {/* Top Controls Bar + Non-Overlapping Aero Drawer */}
      <div className="absolute top-3 left-3 right-3 z-20 flex flex-col gap-2 pointer-events-none">
        <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 glass-panel px-3 py-1.5 rounded-xl">
          <Wind className="w-4 h-4 text-[#00e5ff]" />
          <span className="text-xs font-semibold tracking-wide text-zinc-100 font-display uppercase">
            Aero Lab
          </span>
          <div className="flex items-center bg-zinc-950/90 border border-white/10 rounded-lg p-0.5">
            {(['F1', 'F2'] as VehicleClass[]).map((cls) => (
              <button
                key={cls}
                onClick={() => {
                  setVehicleClass(cls);
                  setSelectedCarId('procedural');
                }}
                className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                  vehicleClass === cls ? 'bg-[#ff2a2a] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {cls}
              </button>
            ))}
          </div>
          <select
            aria-label="Wind Tunnel 3D Car Model"
            value={selectedCarId}
            onChange={(e) => setSelectedCarId(e.target.value)}
            className="bg-zinc-950 border border-zinc-700/80 rounded-lg px-2 py-0.5 text-[11px] text-zinc-100 cursor-pointer max-w-[190px]"
          >
            {carAssets.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {/* Streamlines / Smoke / Vortex */}
          <div className="flex items-center gap-0.5 glass-panel p-1 rounded-xl">
            {(['streamlines', 'smoke', 'vortex'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setFlowMode(m)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  flowMode === m
                    ? 'bg-[#ff2a2a] text-white'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/10'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            onClick={() => setDrsOpen((v) => !v)}
            className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-bold transition-colors cursor-pointer ${
              drsOpen
                ? 'bg-[#00e5ff]/20 border-[#00e5ff] text-[#00e5ff]'
                : 'glass-panel text-zinc-300 hover:text-white'
            }`}
          >
            DRS {drsOpen ? 'OPEN' : 'CLOSED'}
          </button>

          <button
            onClick={() => setPressureHeatmap((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer ${
              pressureHeatmap
                ? 'bg-amber-500/20 border-amber-400 text-amber-300'
                : 'glass-panel text-zinc-300 hover:text-white'
            }`}
          >
            <Flame className="w-3.5 h-3.5" />
            Pressure Map
          </button>

          <button
            onClick={() => setShowArrows((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-medium transition-colors cursor-pointer ${
              showArrows
                ? 'bg-zinc-800 border-[#ff2a2a]/70 text-white'
                : 'glass-panel text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Vectors
          </button>

          {/* Camera Angles */}
          <div className="flex items-center gap-0.5 glass-panel p-1 rounded-xl">
            <Camera className="w-3.5 h-3.5 text-[#00e5ff] ml-1 mr-0.5" />
            {(
              [
                ['side', 'Side'],
                ['front34', 'Front 3/4'],
                ['top', 'Top'],
                ['rear', 'Diffuser'],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                onClick={() => setCamPreset(preset)}
                className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  camPreset === preset
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/10'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        </div>

        {/* Interactive Aero Parameters Drawer — stacked cleanly below top bar */}
        <details className="pointer-events-auto self-start max-h-[300px] overflow-y-auto rounded-xl glass-panel px-3 py-2 text-xs w-64">
          <summary className="cursor-pointer font-semibold text-zinc-200 flex items-center gap-1.5">
            <Sliders className="w-3.5 h-3.5 text-[#00e5ff]" />
            Aero & Tunnel Parameters
          </summary>
          <div className="mt-2.5 space-y-2">
            <div className="flex gap-1">
              {(
                [
                  ['high-df', 'High DF'],
                  ['balanced', 'Balanced'],
                  ['low-drag', 'Low Drag'],
                ] as const
              ).map(([p, label]) => (
                <button
                  key={p}
                  onClick={() => applyAeroPreset(p)}
                  className="flex-1 py-1 rounded bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-semibold text-zinc-200 cursor-pointer"
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="block">
              <span className="text-[11px] text-zinc-300">Front Wing: {localFrontWing}°</span>
              <input
                className="apex-slider mt-1"
                type="range"
                min={0}
                max={45}
                value={localFrontWing}
                onChange={(e) => setLocalFrontWing(Number(e.target.value))}
              />
            </label>

            <label className="block">
              <span className="text-[11px] text-zinc-300">Rear Wing: {localRearWing}°</span>
              <input
                className="apex-slider mt-1"
                type="range"
                min={0}
                max={45}
                value={localRearWing}
                onChange={(e) => setLocalRearWing(Number(e.target.value))}
              />
            </label>

            <label className="flex items-center gap-1.5 pt-1 text-[11px] text-zinc-300">
              <input
                type="checkbox"
                checked={custom}
                onChange={(e) => override(e.target.checked)}
              />
              Override wing-derived coefficients
            </label>

            {Object.entries(inputs).map(([key, v], i) => (
              <label key={key} className="block">
                <span className="text-[11px] text-zinc-400">
                  {
                    [
                      'Density kg/m³',
                      'Area m²',
                      'Cd',
                      'Downward Cl',
                      'Yaw °',
                      'Ride height mm',
                    ][i]
                  }{' '}
                  • <span className="text-zinc-200 font-mono-tech">{v}</span>
                </span>
                <input
                  className="apex-slider mt-1"
                  disabled={!custom && key !== 'yaw' && key !== 'height'}
                  type="range"
                  min={[0.7, 0.5, 0.1, 0, -18, 10][i]}
                  max={[1.5, 3, 2, 6, 18, 100][i]}
                  step={i < 4 ? 0.01 : 1}
                  value={v}
                  onChange={(e) => adjust({ ...inputs, [key]: +e.target.value })}
                />
              </label>
            ))}
            <p className="text-[10px] text-zinc-400 pt-1 border-t border-white/10">
              Qualitative particle visualization paired with analytical aero equations (not Navier-Stokes CFD).
            </p>
          </div>
        </details>
      </div>

      {/* 3D Wind Tunnel Chamber */}
      <Canvas
        shadows={graphics.shadows}
        dpr={graphics.dpr}
        camera={{ position: [6.2, 1.35, 0.1], fov: 40 }}
      >
        <color attach="background" args={['#07090d']} />
        <StudioEnvironment intensity={0.85} />
        <PostProcessingPipeline graphics={graphics} exposure={1.08} />
        <ambientLight intensity={0.55} />
        <directionalLight position={[5, 8, 5]} intensity={1.7} castShadow={graphics.shadows} />
        <directionalLight position={[-4, 3, -5]} intensity={0.9} color="#38bdf8" />

        <WindTunnelChamber />

        <group rotation={[0, THREE.MathUtils.degToRad(inputs.yaw), 0]}>
          {activeCar?.url ? (
            <Suspense
              fallback={
                <CarModel3D
                  setup={effectiveSetup}
                  liveryPrimary={liveryPrimary}
                  liveryAccent={liveryAccent}
                  vehicleClass={vehicleClass}
                  pressureHeatmap={pressureHeatmap}
                />
              }
            >
              <GlbCarMesh url={activeCar.url} />
            </Suspense>
          ) : (
            <CarModel3D
              setup={effectiveSetup}
              liveryPrimary={liveryPrimary}
              liveryAccent={liveryAccent}
              vehicleClass={vehicleClass}
              pressureHeatmap={pressureHeatmap}
            />
          )}
        </group>

        <AirflowParticles
          windSpeedKmh={windSpeedKmh}
          mode={flowMode}
          setup={effectiveSetup}
          drsOpen={drsOpen}
          yawDeg={inputs.yaw}
          particleCount={particleCount}
        />

        {showArrows && (
          <>
            <ForceArrow
              position={[0, 0.45, 2.25]}
              direction="down"
              length={aero.frontDownforceN / 4200}
              color="#00e5ff"
            />
            <ForceArrow
              position={[0, 1.12, -2.0]}
              direction="down"
              length={aero.rearDownforceN / 4200}
              color="#22c55e"
            />
            <ForceArrow
              position={[0, 0.72, -2.35]}
              direction="back"
              length={aero.dragN / 2200}
              color="#ff2a2a"
            />
          </>
        )}

        <CameraRig preset={camPreset} />
      </Canvas>

      {/* Bottom Wind Speed & Live Aero Telemetry Bar */}
      <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 glass-panel rounded-xl p-3">
        <div className="flex-1 min-w-[210px] space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-[#00e5ff]" />
              Tunnel Wind Speed
            </span>
            <span className="font-mono-tech font-bold text-white">{windSpeedKmh} km/h</span>
          </div>
          <input
            type="range"
            min={50}
            max={340}
            step={5}
            value={windSpeedKmh}
            onChange={(e) => setWindSpeedKmh(Number(e.target.value))}
            className="apex-slider"
          />
          <div className="flex items-center justify-between text-[10px] text-zinc-500">
            <span>Slow (blue) → Peak Venturi ({peakAirflowKmh} km/h, red)</span>
            <span>Qualitative Particles • Analytical q = ½ρv² (not CFD)</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] font-mono-tech">
            <span className="px-1.5 py-0.5 rounded bg-zinc-900/90 border border-white/10 text-zinc-300">
              DRS Δ Drag:{' '}
              <strong className="text-emerald-400">
                {drsComparison.deltaDrag} N ({drsComparison.deltaDragPct}%)
              </strong>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-900/90 border border-white/10 text-zinc-300">
              DRS Δ DF:{' '}
              <strong className="text-amber-300">{drsComparison.deltaDf} N</strong>
            </span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-900/90 border border-white/10 text-sky-300">
              Cp F:{aero.cpFront} · Floor:{aero.cpFloor} · R:{aero.cpRear}
            </span>
          </div>
        </div>

        {/* Aero Readouts */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          <div className="bg-zinc-950/80 border border-white/10 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 flex items-center gap-1">
              <ArrowDown className="w-3 h-3 text-[#00e5ff]" /> Downforce
            </span>
            <span className="font-mono-tech text-sm font-bold text-white">
              {Math.round(aero.downforceN).toLocaleString()} N
            </span>
          </div>

          <div className="bg-zinc-950/80 border border-white/10 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 block">Drag</span>
            <span className="font-mono-tech text-sm font-bold text-[#ff2a2a]">
              {Math.round(aero.dragN).toLocaleString()} N
            </span>
          </div>

          <div className="bg-zinc-950/80 border border-white/10 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 block">Aero Balance</span>
            <span className="font-mono-tech text-sm font-bold text-emerald-400">
              {aero.aeroBalancePct.toFixed(1)}% F
            </span>
          </div>

          <div className="bg-zinc-950/80 border border-white/10 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 block">Efficiency (L/D)</span>
            <span className="font-mono-tech text-sm font-bold text-zinc-100">{ldRatio}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
