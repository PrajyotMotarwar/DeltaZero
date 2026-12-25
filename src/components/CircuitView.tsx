import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Camera, Map as MapIcon, MapPin, Pause, Play, RotateCcw } from 'lucide-react';
import { CarModel3D } from './CarModel3D';
import { CircuitMap2D } from './CircuitMap2D';
import { SimulationEngine } from '../sim/engine';
import {
  TRACK_SAMPLES_COUNT,
  getActiveTrackSamples,
  interpolateTrackPosition,
  sampleTrackAt,
  setActiveTrackFromGeoJson,
  type GeoJsonCircuitFeature,
  type TrackSample,
} from '../sim/track';
import type { CameraMode, CarSetup } from '../types/sim';

interface CircuitViewProps {
  setup: CarSetup;
  engine: SimulationEngine;
  paused: boolean;
  simSpeed: 1 | 2 | 4;
  cameraMode: CameraMode;
  liveryPrimary?: string;
  liveryAccent?: string;
  onTogglePause: () => void;
  onRestart: () => void;
  onChangeSpeed: (s: 1 | 2 | 4) => void;
  onChangeCamera: (c: CameraMode) => void;
  onTelemetryTick: () => void;
}

function buildTrackGeometry(samples: TrackSample[], halfWidth: number, yOffset: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  const n = TRACK_SAMPLES_COUNT;

  for (let i = 0; i <= n; i++) {
    const sample = samples[i % n];
    const left = sample.position
      .clone()
      .addScaledVector(sample.right, -halfWidth);
    const right = sample.position
      .clone()
      .addScaledVector(sample.right, halfWidth);

    positions.push(left.x, left.y + yOffset, left.z);
    positions.push(right.x, right.y + yOffset, right.z);

    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

interface CircuitSceneProps {
  setup: CarSetup;
  engine: SimulationEngine;
  paused: boolean;
  simSpeed: 1 | 2 | 4;
  cameraMode: CameraMode;
  trackRevision: number;
  liveryPrimary?: string;
  liveryAccent?: string;
  onTelemetryTick: () => void;
}

const CircuitScene: React.FC<CircuitSceneProps> = ({
  setup,
  engine,
  paused,
  simSpeed,
  cameraMode,
  trackRevision,
  liveryPrimary,
  liveryAccent,
  onTelemetryTick,
}) => {
  const carGroupRef = useRef<THREE.Group>(null);
  const carYawRef = useRef<number | null>(null);
  const wheelSpinRef = useRef(0);
  const brakingRef = useRef(false);
  const uiTimerRef = useRef(0);
  const { camera } = useThree();

  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const tempTan = useMemo(() => new THREE.Vector3(), []);
  const tempTarget = useMemo(() => new THREE.Vector3(), []);
  const tempCamPos = useMemo(() => new THREE.Vector3(), []);

  const samples = useMemo(() => getActiveTrackSamples(), [trackRevision]);
  const roadGeo = useMemo(() => buildTrackGeometry(samples, 5.2, 0.02), [samples]);
  const kerbGeo = useMemo(() => buildTrackGeometry(samples, 6.1, 0.005), [samples]);

  const startSample = samples[0];
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);

  // Trackside trees / light poles placed outside the track
  const sceneryItems = useMemo(() => {
    const items: { pos: [number, number, number]; scale: number }[] = [];
    for (let i = 0; i < TRACK_SAMPLES_COUNT; i += 24) {
      const s = samples[i];
      const side = i % 48 === 0 ? 1 : -1;
      const offset = 13 + (i % 7);
      const p = s.position.clone().addScaledVector(s.right, side * offset);
      items.push({ pos: [p.x, p.y, p.z], scale: 0.8 + (i % 5) * 0.25 });
    }
    return items;
  }, [samples]);

  useFrame((_, delta) => {
    const clampedDelta = Math.min(delta, 0.05);
    if (!paused) {
      engine.step(clampedDelta * simSpeed, setup);
      uiTimerRef.current += clampedDelta;
      if (uiTimerRef.current >= 0.25) {
        uiTimerRef.current = 0;
        onTelemetryTick();
      }
    }

    wheelSpinRef.current = engine.wheelRotationRad;
    brakingRef.current = engine.brake > 10;

    interpolateTrackPosition(engine.progress, tempPos, tempTan);

    const smooth = 1 - Math.exp(-10 * clampedDelta);

    if (carGroupRef.current) {
      carGroupRef.current.position.copy(tempPos);
      const targetYaw = Math.atan2(tempTan.x, tempTan.z);
      if (carYawRef.current === null) {
        carYawRef.current = targetYaw;
      } else {
        // Shortest-angle wrap for smooth cornering rotation
        let diff = targetYaw - carYawRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        carYawRef.current += diff * Math.min(1, 1 - Math.exp(-14 * clampedDelta));
      }
      carGroupRef.current.rotation.set(0, carYawRef.current, 0);
    }

    // Update camera (frame-rate independent damping, zero per-frame allocations)
    if (cameraMode === 'chase') {
      tempCamPos.copy(tempPos).addScaledVector(tempTan, -10.5);
      tempCamPos.y += 4.2;
      camera.position.lerp(tempCamPos, smooth);
      tempTarget.copy(tempPos).addScaledVector(tempTan, 6);
      tempTarget.y += 0.9;
      camera.lookAt(tempTarget);
    } else if (cameraMode === 'onboard') {
      tempCamPos.copy(tempPos).addScaledVector(tempTan, 0.15);
      tempCamPos.y += 1.55;
      camera.position.copy(tempCamPos);
      tempTarget.copy(tempPos).addScaledVector(tempTan, 24);
      tempTarget.y += 0.8;
      camera.lookAt(tempTarget);
    } else if (cameraMode === 'helicopter') {
      tempCamPos.set(tempPos.x - 28, tempPos.y + 52, tempPos.z + 34);
      camera.position.lerp(tempCamPos, 1 - Math.exp(-5 * clampedDelta));
      camera.lookAt(tempPos);
    } else if (cameraMode === 'trackside') {
      const ahead = sampleTrackAt((engine.progress + 0.04) % 1);
      tempCamPos.copy(ahead.position).addScaledVector(ahead.right, 14);
      tempCamPos.y += 5.5;
      camera.position.lerp(tempCamPos, 1 - Math.exp(-4 * clampedDelta));
      camera.lookAt(tempPos);
    }
  });

  const isWet = setup.trackWetness > 20;

  return (
    <>
      <color attach="background" args={[isWet ? '#0f131a' : '#0b0e14']} />
      <fog attach="fog" args={[isWet ? '#0f131a' : '#0b0e14', 260, 950]} />

      <ambientLight intensity={0.95} />
      <directionalLight position={[60, 90, 40]} intensity={1.8} />
      <directionalLight position={[-50, 40, -60]} intensity={0.8} color="#93c5fd" />

      {/* Ground terrain */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.1, 0]} receiveShadow>
        <planeGeometry args={[2400, 2400]} />
        <meshStandardMaterial color="#11161c" roughness={0.95} />
      </mesh>

      {/* Kerbs / Track borders */}
      <mesh geometry={kerbGeo} receiveShadow>
        <meshStandardMaterial color="#dc2626" roughness={0.75} side={THREE.DoubleSide} />
      </mesh>

      {/* Asphalt Track Surface */}
      <mesh geometry={roadGeo} receiveShadow>
        <meshStandardMaterial
          color={isWet ? '#1f2633' : '#2d333f'}
          roughness={isWet ? 0.22 : 0.72}
          metalness={isWet ? 0.35 : 0.08}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Start / Finish Gantry */}
      <group
        position={[startSample.position.x, startSample.position.y, startSample.position.z]}
        rotation={[0, startYaw, 0]}
      >
        <mesh position={[-6.4, 3.2, 0]}>
          <boxGeometry args={[0.6, 6.4, 0.6]} />
          <meshStandardMaterial color="#27272a" />
        </mesh>
        <mesh position={[6.4, 3.2, 0]}>
          <boxGeometry args={[0.6, 6.4, 0.6]} />
          <meshStandardMaterial color="#27272a" />
        </mesh>
        <mesh position={[0, 6.1, 0]}>
          <boxGeometry args={[13.6, 1.1, 0.8]} />
          <meshStandardMaterial color="#dc2626" emissive="#7f1d1d" emissiveIntensity={0.4} />
        </mesh>
        {/* Checkered finish strip */}
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10.2, 1.4]} />
          <meshStandardMaterial color="#f4f4f5" />
        </mesh>
      </group>

      {/* Trackside stylized trees / grandstands */}
      {sceneryItems.map((item, idx) => (
        <group key={idx} position={item.pos} scale={item.scale}>
          <mesh position={[0, 2.2, 0]}>
            <coneGeometry args={[1.6, 4.4, 6]} />
            <meshStandardMaterial color="#1a2e22" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <cylinderGeometry args={[0.25, 0.3, 1.2, 6]} />
            <meshStandardMaterial color="#3f2e21" />
          </mesh>
        </group>
      ))}

      {/* The VX-26 Race Car (scaled 1.5x for track readability) */}
      <group ref={carGroupRef} scale={1.55}>
        <CarModel3D
          setup={setup}
          wheelSpinRef={wheelSpinRef}
          isBraking={brakingRef.current}
          liveryPrimary={liveryPrimary}
          liveryAccent={liveryAccent}
        />
      </group>
    </>
  );
};

export const CircuitView: React.FC<CircuitViewProps> = React.memo(({
  setup,
  engine,
  paused,
  simSpeed,
  cameraMode,
  liveryPrimary,
  liveryAccent,
  onTogglePause,
  onRestart,
  onChangeSpeed,
  onChangeCamera,
  onTelemetryTick,
}) => {
  const [circuits, setCircuits] = useState<GeoJsonCircuitFeature[]>([]);
  const [selectedId, setSelectedId] = useState<string>('it-1922');
  const [trackRevision, setTrackRevision] = useState(0);
  const [viewMode, setViewMode] = useState<'3d' | 'map'>('3d');

  useEffect(() => {
    let mounted = true;
    const loadTracks = async () => {
      try {
        let res = await fetch('/api/v1/history/tracks');
        if (!res.ok) res = await fetch('/assets/tracks/tracks.json');
        if (!res.ok) return;
        const list = (await res.json()) as GeoJsonCircuitFeature[];
        if (!mounted || !Array.isArray(list) || list.length === 0) return;
        const sorted = [...list].sort((a, b) =>
          (a.properties?.Name || '').localeCompare(b.properties?.Name || '')
        );
        setCircuits(sorted);
        const initial = sorted.find((c) => c.properties?.id === 'it-1922') ?? sorted[0];
        if (initial) {
          setSelectedId(initial.properties.id);
          setActiveTrackFromGeoJson(initial);
          engine.reset(setup);
          setTrackRevision((r) => r + 1);
        }
      } catch {
        // keep fallback track
      }
    };
    loadTracks();
    return () => {
      mounted = false;
    };
  }, [engine]);

  const handleSelectCircuit = (id: string) => {
    setSelectedId(id);
    const feat = circuits.find((c) => c.properties?.id === id);
    if (feat) {
      setActiveTrackFromGeoJson(feat);
      engine.reset(setup);
      setTrackRevision((r) => r + 1);
      onTelemetryTick();
    }
  };

  const activeFeature = circuits.find((c) => c.properties?.id === selectedId);
  const trackKm = activeFeature ? (activeFeature.properties.length / 1000).toFixed(2) : '4.85';

  return (
    <div className="relative w-full h-full bg-[#0b0e14] rounded-xl overflow-hidden border border-zinc-800/80">
      {/* Top Overlay Controls */}
      <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
        <div className="pointer-events-auto flex items-center gap-2 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 px-3 py-1.5 rounded-lg">
          <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
          <MapPin className="w-3.5 h-3.5 text-[#00D9FF]" />
          {circuits.length > 0 ? (
            <select
              aria-label="Select Real F1 Circuit"
              value={selectedId}
              onChange={(e) => handleSelectCircuit(e.target.value)}
              className="bg-zinc-900 border border-zinc-700 rounded px-2 py-0.5 text-xs font-semibold text-zinc-100 outline-none cursor-pointer max-w-[260px]"
            >
              {circuits.map((c) => (
                <option key={c.properties.id} value={c.properties.id}>
                  {c.properties.Name} ({c.properties.Location}) • {(c.properties.length / 1000).toFixed(2)} km
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-semibold tracking-wide text-zinc-100 uppercase">
              Apex Valley International • {trackKm} km
            </span>
          )}
        </div>

        {/* Playback & Camera Controls */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
          <div className="flex items-center gap-1 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            <button
              onClick={onTogglePause}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium bg-red-600 hover:bg-red-500 text-white transition-colors cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button
              onClick={onRestart}
              title="Restart session"
              className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-zinc-300 hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Restart
            </button>
          </div>

          {/* Speed Selector */}
          <div className="flex items-center gap-0.5 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            {([1, 2, 4] as const).map((spd) => (
              <button
                key={spd}
                onClick={() => onChangeSpeed(spd)}
                className={`px-2 py-1 rounded text-xs font-mono-tech font-semibold transition-colors cursor-pointer ${
                  simSpeed === spd
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          {/* 3D vs Live Circuit Map Toggle */}
          <div className="flex items-center gap-0.5 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            <button
              onClick={() => setViewMode('3d')}
              className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                viewMode === '3d' ? 'bg-red-600 text-white' : 'text-zinc-400 hover:text-white'
              }`}
            >
              3D Sim
            </button>
            <button
              onClick={() => setViewMode('map')}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                viewMode === 'map' ? 'bg-[#00D9FF] text-zinc-950 font-semibold' : 'text-zinc-400 hover:text-white'
              }`}
            >
              <MapIcon className="w-3.5 h-3.5" />
              Circuit Map
            </button>
          </div>

          {/* Camera Selector */}
          <div className="flex items-center gap-1 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 p-1 rounded-lg">
            <Camera className="w-3.5 h-3.5 text-zinc-400 ml-1" />
            {(
              [
                ['chase', 'Chase'],
                ['onboard', 'T-Cam'],
                ['helicopter', 'Heli'],
                ['trackside', 'TV'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                onClick={() => onChangeCamera(mode)}
                className={`px-2 py-1 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                  cameraMode === mode
                    ? 'bg-red-600 text-white'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {viewMode === 'map' ? (
        <CircuitMap2D
          feature={activeFeature}
          engine={engine}
          mode="full"
          setup={setup}
          paused={paused}
          simSpeed={simSpeed}
          onTelemetryTick={onTelemetryTick}
        />
      ) : (
        <>
          <Canvas dpr={[1, 1.5]} camera={{ position: [0, 12, 115], fov: 50, near: 0.5, far: 2500 }}>
            <CircuitScene
              setup={setup}
              engine={engine}
              paused={paused}
              simSpeed={simSpeed}
              cameraMode={cameraMode}
              trackRevision={trackRevision}
              liveryPrimary={liveryPrimary}
              liveryAccent={liveryAccent}
              onTelemetryTick={onTelemetryTick}
            />
          </Canvas>
          <CircuitMap2D feature={activeFeature} engine={engine} mode="mini" />
        </>
      )}
    </div>
  );
});
