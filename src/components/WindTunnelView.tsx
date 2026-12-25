import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { ArrowDown, Camera, Eye, Wind } from 'lucide-react';
import { CarModel3D } from './CarModel3D';
import { GlbCarMesh } from './GlbCarMesh';
import { useCarAssets } from '../data/carAssets';
import { computeAeroForces } from '../sim/physics';
import type { CarSetup, WindTunnelCamera } from '../types/sim';

interface WindTunnelViewProps {
  setup: CarSetup;
  liveryPrimary?: string;
  liveryAccent?: string;
}

const PARTICLE_COUNT = 850;

interface AirflowParticlesProps {
  windSpeedKmh: number;
  mode: 'streamlines' | 'smoke';
  setup: CarSetup;
}

const AirflowParticles: React.FC<AirflowParticlesProps> = ({
  windSpeedKmh,
  mode,
  setup,
}) => {
  const pointsRef = useRef<THREE.Points>(null);

  const { positions, colors, seeds } = useMemo(() => {
    const pos = new Float32Array(PARTICLE_COUNT * 3);
    const col = new Float32Array(PARTICLE_COUNT * 3);
    const s = new Float32Array(PARTICLE_COUNT * 3); // x0, y0, phase

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      const laneX =
        mode === 'smoke'
          ? (Math.random() - 0.5) * 0.45
          : (Math.random() - 0.5) * 2.4;
      const laneY = 0.1 + Math.random() * 1.45;
      const z = -5 + Math.random() * 10;

      pos[i3] = laneX;
      pos[i3 + 1] = laneY;
      pos[i3 + 2] = z;

      s[i3] = laneX;
      s[i3 + 1] = laneY;
      s[i3 + 2] = Math.random();

      col[i3] = 0.2;
      col[i3 + 1] = 0.7;
      col[i3 + 2] = 1.0;
    }
    return { positions: pos, colors: col, seeds: s };
  }, [mode]);

  useFrame((_, delta) => {
    const pts = pointsRef.current;
    if (!pts) return;
    const posAttr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const colAttr = pts.geometry.getAttribute('color') as THREE.BufferAttribute;
    const pArr = posAttr.array as Float32Array;
    const cArr = colAttr.array as Float32Array;

    const baseSpeed = (windSpeedKmh / 3.6) * 0.22; // scene units/sec
    const rwLift = (setup.rearWing / 45) * 0.55;
    const fwDeflect = (setup.frontWing / 45) * 0.22;
    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const i3 = i * 3;
      let x = pArr[i3];
      let y = pArr[i3 + 1];
      let z = pArr[i3 + 2];

      // Air flows from front (+Z = +5) to rear (-Z = -5)
      let localSpeedMult = 1.0;

      // Deflect around nose, halo, sidepods, and rear wing
      if (z < 2.6 && z > -2.5 && Math.abs(x) < 1.1) {
        if (z > 1.2 && y < 0.7) {
          // Front wing upwash
          y += (0.25 + fwDeflect) * dt * 3.2;
          localSpeedMult = 1.18;
        } else if (z > -0.8 && z <= 1.2 && y < 0.95) {
          // Sidepod / cockpit acceleration over body
          y += 0.22 * dt * 2.5;
          x += Math.sign(x || 0.1) * 0.18 * dt * 2.0;
          localSpeedMult = 1.32;
        } else if (z <= -1.4 && z > -2.6 && y > 0.35 && y < 1.35) {
          // Rear wing upwash + wake turbulence
          y += rwLift * dt * 3.8;
          localSpeedMult = 0.72 + (1 - setup.rearWing / 45) * 0.25;
        } else if (y < 0.22) {
          // Venturi underbody acceleration
          localSpeedMult = 1.48;
        }
      }

      // Wake behind rear wing
      if (z < -2.2 && Math.abs(x) < 0.95) {
        y += Math.sin(z * 5 + seeds[i3 + 2] * 12) * 0.025;
        localSpeedMult *= 0.8;
      }

      z -= baseSpeed * localSpeedMult * dt;

      if (z < -5.2) {
        z = 5.0;
        x = seeds[i3];
        y = seeds[i3 + 1];
      }

      pArr[i3] = x;
      pArr[i3 + 1] = y;
      pArr[i3 + 2] = z;

      // Color by local airspeed: slow (blue) -> medium (cyan/green) -> fast (amber/red)
      const speedNorm = Math.min(1, Math.max(0, (localSpeedMult - 0.7) / 0.8));
      if (speedNorm < 0.5) {
        const t = speedNorm * 2;
        cArr[i3] = 0.1 + t * 0.1;
        cArr[i3 + 1] = 0.45 + t * 0.5;
        cArr[i3 + 2] = 1.0 - t * 0.4;
      } else {
        const t = (speedNorm - 0.5) * 2;
        cArr[i3] = 0.2 + t * 0.8;
        cArr[i3 + 1] = 0.95 - t * 0.65;
        cArr[i3 + 2] = 0.6 - t * 0.55;
      }
    }

    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          args={[positions, 3]}
        />
        <bufferAttribute
          attach="attributes-color"
          args={[colors, 3]}
        />
      </bufferGeometry>
      <pointsMaterial
        size={mode === 'smoke' ? 0.095 : 0.065}
        vertexColors
        transparent
        opacity={mode === 'smoke' ? 0.85 : 0.75}
        depthWrite={false}
      />
    </points>
  );
};

interface ForceArrowProps {
  position: [number, number, number];
  direction: 'down' | 'back';
  length: number;
  color: string;
}

const ForceArrow: React.FC<ForceArrowProps> = ({ position, direction, length, color }) => {
  const clampedLen = Math.max(0.4, Math.min(2.4, length));
  if (direction === 'down') {
    return (
      <group position={position}>
        <mesh position={[0, clampedLen * 0.5, 0]}>
          <cylinderGeometry args={[0.035, 0.035, clampedLen, 12]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
        </mesh>
        <mesh position={[0, 0.08, 0]} rotation={[Math.PI, 0, 0]}>
          <coneGeometry args={[0.1, 0.24, 14]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
        </mesh>
      </group>
    );
  }

  return (
    <group position={position}>
      <mesh position={[0, 0, -clampedLen * 0.5]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.035, 0.035, clampedLen, 12]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
      </mesh>
      <mesh position={[0, 0, -clampedLen - 0.1]} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.1, 0.24, 14]} />
        <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.6} />
      </mesh>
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

  return (
    <OrbitControls
      enablePan={false}
      minDistance={3}
      maxDistance={10}
      target={[0, 0.5, 0]}
    />
  );
};

export const WindTunnelView: React.FC<WindTunnelViewProps> = ({
  setup,
  liveryPrimary,
  liveryAccent,
}) => {
  const [windSpeedKmh, setWindSpeedKmh] = useState(250);
  const [flowMode, setFlowMode] = useState<'streamlines' | 'smoke'>('streamlines');
  const [showArrows, setShowArrows] = useState(true);
  const [camPreset, setCamPreset] = useState<WindTunnelCamera>('side');
  const carAssets = useCarAssets();
  const [selectedCarId, setSelectedCarId] = useState<string>('2026-rb22');
  const activeCar = carAssets.find((c) => c.id === selectedCarId) ?? carAssets[0];

  const [custom, override] = useState(false);
  const [inputs, adjust] = useState({density:1.225, area:1.5, drag:0.65, lift:3, yaw:0, height:40});
  const aero = useMemo(
    () => {
      const original = computeAeroForces(setup,windSpeedKmh/3.6);
      if(!custom)return original;
      const axial=windSpeedKmh/3.6*Math.cos(inputs.yaw*Math.PI/180);
      const pressureArea=.5*inputs.density*axial**2*inputs.area;
      const downforceN=pressureArea*inputs.lift;
      const frontDownforceN=downforceN*original.aeroBalancePct/100;
      return {...original,dragN:pressureArea*inputs.drag,downforceN,frontDownforceN,rearDownforceN:downforceN-frontDownforceN};
    },
    [setup, windSpeedKmh, custom, inputs]
  );

  const ldRatio = aero.dragN > 1 ? (aero.downforceN / aero.dragN).toFixed(2) : '0.00';

  return (
    <div className="relative w-full h-full bg-[#090b0f] rounded-xl overflow-hidden border border-zinc-800/80">
      {/* Top Controls Bar */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 px-3 py-1.5 rounded-lg">
          <Wind className="w-4 h-4 text-sky-400" />
          <span className="text-xs font-semibold tracking-wide text-zinc-100 uppercase">
            Wind Tunnel
          </span>
          <select
            aria-label="Wind Tunnel 3D Car Model"
            value={selectedCarId}
            onChange={(e) => setSelectedCarId(e.target.value)}
            className="bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-[11px] text-zinc-100 cursor-pointer max-w-[220px]"
          >
            {carAssets.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          {/* Streamlines vs Smoke */}
          <div className="flex items-center gap-0.5 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            {(['streamlines', 'smoke'] as const).map((m) => (
              <button
                key={m}
                onClick={() => setFlowMode(m)}
                className={`px-2.5 py-1 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                  flowMode === m
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          {/* Force Arrows Toggle */}
          <button
            onClick={() => setShowArrows((v) => !v)}
            className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
              showArrows
                ? 'bg-zinc-800 border-red-500/70 text-white'
                : 'bg-zinc-950/90 border-zinc-800 text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            Force Arrows
          </button>

          {/* Camera Angles */}
          <div className="flex items-center gap-0.5 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            <Camera className="w-3.5 h-3.5 text-zinc-400 ml-1 mr-0.5" />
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
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  camPreset === preset
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3D Wind Tunnel Chamber */}
      <Canvas shadows dpr={[1, 2]} camera={{ position: [6.2, 1.35, 0.1], fov: 40 }}>
        <color attach="background" args={['#090b0f']} />
        <ambientLight intensity={0.65} />
        <directionalLight position={[5, 8, 5]} intensity={1.5} />
        <directionalLight position={[-4, 3, -5]} intensity={0.8} color="#38bdf8" />

        {/* Rolling road floor */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]} receiveShadow>
          <planeGeometry args={[16, 22]} />
          <meshStandardMaterial color="#101319" roughness={0.6} metalness={0.2} />
        </mesh>
        <gridHelper args={[16, 32, '#1f2937', '#171b22']} position={[0, 0.005, 0]} />

        {activeCar?.url ? (
          <Suspense
            fallback={
              <CarModel3D
                setup={setup}
                liveryPrimary={liveryPrimary}
                liveryAccent={liveryAccent}
              />
            }
          >
            <GlbCarMesh url={activeCar.url} />
          </Suspense>
        ) : (
          <CarModel3D
            setup={setup}
            liveryPrimary={liveryPrimary}
            liveryAccent={liveryAccent}
          />
        )}
        <AirflowParticles windSpeedKmh={windSpeedKmh} mode={flowMode} setup={setup} />

        {showArrows && (
          <>
            {/* Front Downforce */}
            <ForceArrow
              position={[0, 0.45, 2.25]}
              direction="down"
              length={aero.frontDownforceN / 4200}
              color="#38bdf8"
            />
            {/* Rear Downforce */}
            <ForceArrow
              position={[0, 1.12, -2.0]}
              direction="down"
              length={aero.rearDownforceN / 4200}
              color="#22c55e"
            />
            {/* Drag Force */}
            <ForceArrow
              position={[0, 0.72, -2.35]}
              direction="back"
              length={aero.dragN / 2200}
              color="#ef4444"
            />
          </>
        )}

        <CameraRig preset={camPreset} />
      </Canvas>

      <details className="absolute top-28 left-3 z-20 max-h-[45%] overflow-y-auto rounded-lg bg-zinc-950/95 border border-zinc-700 p-3 text-xs">
        <summary className="cursor-pointer">Force settings</summary>
        <label><input type="checkbox" checked={custom} onChange={e=>override(e.target.checked)}/> Override wing-derived coefficients</label>
        {Object.entries(inputs).map(([key,v],i)=><label key={key} className="block mt-2">
          {['Density kg/m³','Area m²','Cd','Downward Cl','Yaw °','Ride height mm (reference only)'][i]} · {v}
          <input className="block" disabled={!custom} type="range" min={[.7,.5,.1,0,-60,10][i]} max={[1.5,3,2,6,60,100][i]} step={i<4?.01:1} value={v} onChange={e=>adjust({...inputs,[key]:+e.target.value})}/>
        </label>)}
        <p className="max-w-56 mt-2">Axial velocity only. Ride height is recorded for reference and has no calibrated force model. Particle paths are illustrative.</p>
      </details>
      {/* Bottom Wind Speed & Live Aero Telemetry Bar */}
      <div className="absolute bottom-3 left-3 right-3 z-10 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 rounded-xl p-3">
        {/* Wind Speed Slider */}
        <div className="flex-1 min-w-[210px] space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="text-zinc-300 font-medium flex items-center gap-1.5">
              <Wind className="w-3.5 h-3.5 text-sky-400" />
              Tunnel Wind Speed
            </span>
            <span className="font-mono-tech font-bold text-white">{windSpeedKmh} km/h</span>
          </div>
          <input
            type="range"
            min={50}
            max={320}
            step={5}
            value={windSpeedKmh}
            onChange={(e) => setWindSpeedKmh(Number(e.target.value))}
            className="apex-slider"
          />
          <div className="flex items-center justify-between text-[10px] text-zinc-500">
            <span>Slow (blue) → Fast (red)</span>
            <span>Forces scale with v²</span>
          </div>
        </div>

        {/* Aero Readouts */}
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 flex items-center gap-1">
              <ArrowDown className="w-3 h-3 text-sky-400" /> Downforce
            </span>
            <span className="font-mono-tech text-sm font-bold text-white">
              {Math.round(aero.downforceN).toLocaleString()} N
            </span>
          </div>

          <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 block">Drag</span>
            <span className="font-mono-tech text-sm font-bold text-red-400">
              {Math.round(aero.dragN).toLocaleString()} N
            </span>
          </div>

          <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 block">Aero Balance</span>
            <span className="font-mono-tech text-sm font-bold text-emerald-400">
              {aero.aeroBalancePct.toFixed(1)}% F
            </span>
          </div>

          <div className="bg-zinc-900/90 border border-zinc-800 rounded-lg px-2.5 py-1.5">
            <span className="text-[10px] text-zinc-400 block">Efficiency (L/D)</span>
            <span className="font-mono-tech text-sm font-bold text-zinc-100">{ldRatio}</span>
          </div>
        </div>
      </div>
    </div>
  );
};
