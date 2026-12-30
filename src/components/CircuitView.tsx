import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { Camera, Map as MapIcon, MapPin, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import { RacingAudioEngine } from '../audio/racingAudio';
import { CarModel3D } from './CarModel3D';
import { GlbCarMesh } from './GlbCarMesh';
import { AssetLoadBadge } from './AssetLoadBadge';
import { CircuitMap2D } from './CircuitMap2D';
import { LapComparison } from './LapComparison';
import { RaceAudioControl } from './RaceAudioControl';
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
import {
  AtmosphericSkyDome,
  DistantMountains,
  GrandstandStructure,
  RealisticTrees,
  SpeedStreaks,
  TitaniumSparks,
  TrackLightPoles,
  WetTireSpray,
} from '../three/CircuitScenery';
import { getAsphaltTextures, getGrassTexture, getKerbTexture } from '../three/pbrTextures';
import { PostProcessingPipeline, StudioEnvironment } from '../three/PostProcessingPipeline';
import {
  getGraphicsConfig,
  type CameraMode,
  type CarSetup,
  type GraphicsQuality,
} from '../types/sim';

const PLAYER_GLB_URL = '/assets/cars/2026_redbull_rb22.glb';
const AI_GLB_URLS: Record<string, string> = {
  'ai-nor': '/assets/cars/2026-mclaren-mcl40.glb',
  'ai-lec': '/assets/cars/2018-ferrari-sf71h.glb',
  'ai-rus': '/assets/cars/2026-audi-r26.glb',
};

interface CircuitViewProps {
  setup: CarSetup;
  engine: SimulationEngine;
  paused: boolean;
  simSpeed: 1 | 2 | 4;
  cameraMode: CameraMode;
  liveryPrimary?: string;
  liveryAccent?: string;
  graphicsQuality?: GraphicsQuality;
  reducedMotion?: boolean;
  onTogglePause: () => void;
  onRestart: () => void;
  onChangeSpeed: (s: 1 | 2 | 4) => void;
  onChangeCamera: (c: CameraMode) => void;
  onTelemetryTick: () => void;
}

function buildTrackGeometry(
  samples: TrackSample[],
  halfWidth: number,
  yOffset: number,
  camberFactor = 0.0
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const n = TRACK_SAMPLES_COUNT;

  for (let i = 0; i <= n; i++) {
    const sample = samples[i % n];
    const bank = Math.min(0.45, sample.curvature * 18) * camberFactor;
    const left = sample.position.clone().addScaledVector(sample.right, -halfWidth);
    const right = sample.position.clone().addScaledVector(sample.right, halfWidth);

    positions.push(left.x, left.y + yOffset - bank, left.z);
    positions.push(right.x, right.y + yOffset + bank, right.z);

    const v = i / n;
    uvs.push(0, v);
    uvs.push(1, v);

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
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds procedural displaced terrain that stays flat near the track corridor.
 */
function buildTerrainGeometry(samples: TrackSample[]): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(2400, 2400, 44, 44);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;

  // Subsample track for fast distance check
  const coarse: THREE.Vector3[] = [];
  for (let i = 0; i < TRACK_SAMPLES_COUNT; i += 24) {
    coarse.push(samples[i].position);
  }

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    let minDistSq = Infinity;
    for (let j = 0; j < coarse.length; j++) {
      const dx = x - coarse[j].x;
      const dz = z - coarse[j].z;
      const d2 = dx * dx + dz * dz;
      if (d2 < minDistSq) minDistSq = d2;
    }

    const dist = Math.sqrt(minDistSq);
    const blend = THREE.MathUtils.clamp((dist - 22) / 65, 0, 1);
    const hill =
      (Math.sin(x * 0.008) * Math.cos(z * 0.008) * 14 +
        Math.sin(x * 0.022 + z * 0.015) * 4.5 +
        8) *
      blend;
    pos.setY(i, -0.35 + hill);
  }

  pos.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

const RainParticles: React.FC<{
  carPosRef: React.MutableRefObject<THREE.Vector3>;
  wetness: number;
  particleScale: number;
}> = ({ carPosRef, wetness, particleScale }) => {
  const count = Math.round(480 * particleScale);
  const meshRef = useRef<THREE.Points>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 90;
      arr[i * 3 + 1] = Math.random() * 28;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    return arr;
  }, [count]);

  useFrame((_, delta) => {
    const pts = meshRef.current;
    if (!pts || wetness <= 20) return;
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.05);
    const fallSpeed = 28 + (wetness / 100) * 24;
    const cx = carPosRef.current.x;
    const cy = carPosRef.current.y;
    const cz = carPosRef.current.z;

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      arr[i3 + 1] -= fallSpeed * dt;
      if (arr[i3 + 1] < cy - 1) {
        arr[i3] = cx + (Math.random() - 0.5) * 85;
        arr[i3 + 1] = cy + 18 + Math.random() * 14;
        arr[i3 + 2] = cz + (Math.random() - 0.5) * 85;
      }
    }
    attr.needsUpdate = true;
  });

  if (wetness <= 20) return null;

  return (
    <points ref={meshRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.32}
        color="#bae6fd"
        transparent
        opacity={0.28 + (wetness / 100) * 0.32}
        depthWrite={false}
      />
    </points>
  );
};

const TireSmokeParticles: React.FC<{
  carPosRef: React.MutableRefObject<THREE.Vector3>;
  activeRef: React.MutableRefObject<boolean>;
}> = ({ carPosRef, activeRef }) => {
  const count = 48;
  const meshRef = useRef<THREE.Points>(null);
  const ages = useRef(new Float32Array(count));

  const positions = useMemo(() => new Float32Array(count * 3), []);

  useFrame((_, delta) => {
    const pts = meshRef.current;
    if (!pts) return;
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < count; i++) {
      ages.current[i] += dt;
      const i3 = i * 3;
      if (ages.current[i] > 0.85) {
        if (activeRef.current && Math.random() < 0.6) {
          ages.current[i] = 0;
          arr[i3] = carPosRef.current.x + (Math.random() - 0.5) * 1.4;
          arr[i3 + 1] = carPosRef.current.y + 0.25;
          arr[i3 + 2] = carPosRef.current.z + (Math.random() - 0.5) * 1.4;
        } else {
          arr[i3 + 1] = -999;
        }
      } else if (arr[i3 + 1] > -500) {
        arr[i3 + 1] += dt * 1.6;
        arr[i3] += (Math.random() - 0.5) * dt * 1.2;
        arr[i3 + 2] += (Math.random() - 0.5) * dt * 1.2;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={meshRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial size={1.1} color="#d4d4d8" transparent opacity={0.38} depthWrite={false} />
    </points>
  );
};

interface CircuitSceneProps {
  setup: CarSetup;
  engine: SimulationEngine;
  paused: boolean;
  simSpeed: 1 | 2 | 4;
  cameraMode: CameraMode;
  trackRevision: number;
  liveryPrimary?: string;
  liveryAccent?: string;
  graphicsQuality: GraphicsQuality;
  reducedMotion: boolean;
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
  graphicsQuality,
  reducedMotion,
  onTelemetryTick,
}) => {
  const carGroupRef = useRef<THREE.Group>(null);
  const chassisTiltRef = useRef<THREE.Group>(null);
  const aiGroupRefs = useRef<(THREE.Group | null)[]>([null, null, null]);
  const carYawRef = useRef<number | null>(null);
    const cameraVelocity = useRef(new THREE.Vector3());
    const previousCameraMode = useRef<CameraMode | null>(null);
  const wheelSpinRef = useRef(0);
  const steerAngleRef = useRef(0);
  const brakeHeatRef = useRef(0);
  const brakingRef = useRef(false);
  const lockupRef = useRef(false);
  const uiTimerRef = useRef(0);
  const carWorldPosRef = useRef(new THREE.Vector3());
  const carWorldTanRef = useRef(new THREE.Vector3(0, 0, 1));
  const speedMsRef = useRef(65);
  const sparkActiveRef = useRef(false);
  const { camera } = useThree();

  const tempPos = useMemo(() => new THREE.Vector3(), []);
  const tempTan = useMemo(() => new THREE.Vector3(), []);
  const tempTarget = useMemo(() => new THREE.Vector3(), []);
  const tempCamPos = useMemo(() => new THREE.Vector3(), []);
  const tempAiRight = useMemo(() => new THREE.Vector3(), []);
  const tempAiPos = useMemo(() => new THREE.Vector3(), []);
  const tempAiTan = useMemo(() => new THREE.Vector3(), []);
  const worldUp = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  const graphics = getGraphicsConfig(graphicsQuality, reducedMotion);
  const asphaltTex = useMemo(() => getAsphaltTextures(), []);
  const kerbTex = useMemo(() => getKerbTexture(), []);
  const grassTex = useMemo(() => getGrassTexture(), []);

  const samples = useMemo(() => getActiveTrackSamples(), [trackRevision]);
  const roadGeo = useMemo(() => buildTrackGeometry(samples, 5.4, 0.09, 0.25), [samples]);
  const kerbGeo = useMemo(() => buildTrackGeometry(samples, 6.45, 0.03, 0.25), [samples]);
  const barrierOuterGeo = useMemo(() => buildTrackGeometry(samples, 11.4, 0.45, 0), [samples]);
  const terrainGeo = useMemo(() => buildTerrainGeometry(samples), [samples]);

  const startSample = samples[0];
  const startYaw = Math.atan2(startSample.tangent.x, startSample.tangent.z);

  // Scenery: multi-tier trees, grandstands, gravel traps, ad boards, light poles
  const { treeMatrices, grandstands, gravelTraps, adBoards, lightPoles } = useMemo(() => {
    const matrices: THREE.Matrix4[] = [];
    const stands: { pos: [number, number, number]; yaw: number }[] = [];
    const gravel: { pos: [number, number, number]; yaw: number }[] = [];
    const boards: { pos: [number, number, number]; yaw: number; color: string }[] = [];
    const poles: { pos: [number, number, number]; yaw: number }[] = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < TRACK_SAMPLES_COUNT; i += 18) {
      const s = samples[i];
      const yaw = Math.atan2(s.tangent.x, s.tangent.z);

      // Instanced realistic trees on both sides of track
      const side = i % 36 === 0 ? 1 : -1;
      const offset = 18 + (i % 19);
      const tp = s.position.clone().addScaledVector(s.right, side * offset);
      dummy.position.set(tp.x, tp.y - 0.1, tp.z);
      dummy.scale.setScalar(0.85 + (i % 5) * 0.22);
      dummy.rotation.y = (i * 0.7) % Math.PI;
      dummy.updateMatrix();
      matrices.push(dummy.matrix.clone());

      // Second deeper tree line for parkland depth
      if (i % 36 === 0) {
        const tp2 = s.position.clone().addScaledVector(s.right, -side * (26 + (i % 14)));
        dummy.position.set(tp2.x, tp2.y - 0.1, tp2.z);
        dummy.scale.setScalar(1.0 + (i % 4) * 0.25);
        dummy.rotation.y = (i * 1.1) % Math.PI;
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
      }

      // Gravel traps at high-curvature corners
      if (s.curvature > 0.0075 && i % 54 === 0) {
        const gp = s.position.clone().addScaledVector(s.right, -side * 8.6);
        gravel.push({ pos: [gp.x, gp.y + 0.04, gp.z], yaw });
      }

      // Tiered grandstands near start/finish & major straights
      if (i % 198 === 0) {
        const sp = s.position.clone().addScaledVector(s.right, -17.5);
        stands.push({ pos: [sp.x, sp.y, sp.z], yaw });
      }

      // Trackside ad boards
      if (i % 90 === 0) {
        const bp = s.position.clone().addScaledVector(s.right, 9.6);
        boards.push({
          pos: [bp.x, bp.y + 0.9, bp.z],
          yaw: yaw + Math.PI / 2,
          color: i % 180 === 0 ? '#dc2626' : '#00e5ff',
        });
      }

      // Trackside LED floodlight towers
      if (i % 144 === 0) {
        const lp = s.position.clone().addScaledVector(s.right, 12.8);
        poles.push({ pos: [lp.x, lp.y, lp.z], yaw: yaw + Math.PI / 2 });
      }
    }
    return {
      treeMatrices: matrices,
      grandstands: stands,
      gravelTraps: gravel,
      adBoards: boards,
      lightPoles: poles,
    };
  }, [samples]);

  useFrame((_, delta) => {
    const clampedDelta = Math.min(delta, 0.05);
    if (!paused) {
      engine.step(clampedDelta * simSpeed, setup);
      uiTimerRef.current += clampedDelta;
      if (uiTimerRef.current >= 0.2) {
        uiTimerRef.current = 0;
        onTelemetryTick();
      }
    }

    wheelSpinRef.current = engine.wheelRotationRad;
    brakingRef.current = engine.brake > 10;
    lockupRef.current = engine.frontLockup;
    brakeHeatRef.current = THREE.MathUtils.lerp(
      brakeHeatRef.current,
      engine.brake > 15 ? Math.min(1, engine.brake / 85) : 0.06,
      clampedDelta * 6
    );

    interpolateTrackPosition(engine.progress, tempPos, tempTan);
    carWorldPosRef.current.copy(tempPos);
    carWorldTanRef.current.copy(tempTan);
    speedMsRef.current = engine.speedMs;
    sparkActiveRef.current = engine.speedMs > 78 || (engine.brake > 60 && engine.speedMs > 48);

    const sample = sampleTrackAt(engine.progress);
    const targetSteer = THREE.MathUtils.clamp(sample.signedCurvature * 14, -0.35, 0.35);
    steerAngleRef.current = THREE.MathUtils.lerp(steerAngleRef.current, targetSteer, clampedDelta * 10);

    if (carGroupRef.current) {
      carGroupRef.current.position.copy(tempPos);
      const targetYaw = Math.atan2(tempTan.x, tempTan.z);
      if (carYawRef.current === null) {
        carYawRef.current = targetYaw;
      } else {
        let diff = targetYaw - carYawRef.current;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        carYawRef.current += diff * Math.min(1, 1 - Math.exp(-14 * clampedDelta));
      }
      carGroupRef.current.rotation.set(0, carYawRef.current, 0);
    }

    // Update 3D AI opponent car positions & headings (zero per-frame allocations)
    for (let i = 0; i < engine.aiCars.length; i++) {
      const grp = aiGroupRefs.current[i];
      if (!grp) continue;
      const ai = engine.aiCars[i];
      interpolateTrackPosition(ai.progress, tempAiPos, tempAiTan);
      tempAiRight.crossVectors(tempAiTan, worldUp).normalize();
      tempAiPos.addScaledVector(tempAiRight, ai.lateralOffset);
      grp.position.copy(tempAiPos);
      grp.rotation.set(0, Math.atan2(tempAiTan.x, tempAiTan.z), 0);
    }

    // Chassis pitch, roll & suspension heave
    if (chassisTiltRef.current && !reducedMotion) {
      const targetPitch = THREE.MathUtils.clamp(-engine.accelG * 0.018, -0.045, 0.045);
      const targetRoll = THREE.MathUtils.clamp(engine.lateralG * 0.012, -0.04, 0.04);
      const heave = Math.sin(engine.elapsedSimSec * 18) * 0.004 * (engine.speedMs / 85);
      chassisTiltRef.current.rotation.x = THREE.MathUtils.lerp(
        chassisTiltRef.current.rotation.x,
        targetPitch,
        clampedDelta * 10
      );
      chassisTiltRef.current.rotation.z = THREE.MathUtils.lerp(
        chassisTiltRef.current.rotation.z,
        targetRoll,
        clampedDelta * 10
      );
      chassisTiltRef.current.position.y = heave;
    }

    // Speed-based FOV + spring-damped camera with look-ahead
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.isPerspectiveCamera) {
      const speedNorm = THREE.MathUtils.clamp(engine.speedMs / 95, 0, 1);
      const targetFov =
        cameraMode === 'cockpit'
          ? 64 + speedNorm * 12
          : cameraMode === 'onboard'
            ? 58 + speedNorm * 12
            : 48 + speedNorm * 14;
      if (Math.abs(persp.fov - targetFov) > 0.1) {
        persp.fov = THREE.MathUtils.lerp(persp.fov, targetFov, clampedDelta * 5);
        persp.updateProjectionMatrix();
      }
    }

    const lookAheadSample = sampleTrackAt((engine.progress + 0.012) % 1);

    if (cameraMode === 'chase') {
      tempCamPos.copy(tempPos).addScaledVector(tempTan, -10.8);
      tempCamPos.y += 4.1;
      if (previousCameraMode.current !== 'chase') cameraVelocity.current.set(0, 0, 0);
      // Critically damped spring, integrated analytically for variable frame times.
      const omega = 10;
      const decay = Math.exp(-omega * clampedDelta);
      for (const axis of ['x', 'y', 'z'] as const) {
        const offset = camera.position[axis] - tempCamPos[axis];
        const velocity = cameraVelocity.current[axis];
        const c = velocity + omega * offset;
        camera.position[axis] = tempCamPos[axis] + (offset + c * clampedDelta) * decay;
        cameraVelocity.current[axis] = (velocity - omega * c * clampedDelta) * decay;
      }
      camera.position.y = Math.max(camera.position.y, tempPos.y + 0.6);
      tempTarget.copy(tempPos).lerp(lookAheadSample.position, 0.35).addScaledVector(tempTan, 5);
      tempTarget.y += 0.9;
      camera.lookAt(tempTarget);
      if (!reducedMotion) {
        camera.rotation.z = THREE.MathUtils.lerp(
          camera.rotation.z,
          THREE.MathUtils.clamp(-engine.lateralG * 0.0085, -0.04, 0.04),
          clampedDelta * 6
        );
      }
    } else if (cameraMode === 'cockpit') {
      tempCamPos.copy(tempPos).addScaledVector(tempTan, 0.55);
      tempCamPos.y += 1.24;
      camera.position.copy(tempCamPos);
      tempTarget.copy(lookAheadSample.position).addScaledVector(tempTan, 24);
      tempTarget.y += 0.92;
      camera.lookAt(tempTarget);
    } else if (cameraMode === 'onboard') {
      tempCamPos.copy(tempPos).addScaledVector(tempTan, 0.12);
      tempCamPos.y += 1.62;
      camera.position.copy(tempCamPos);
      tempTarget.copy(lookAheadSample.position).addScaledVector(tempTan, 18);
      tempTarget.y += 0.78;
      camera.lookAt(tempTarget);
    } else if (cameraMode === 'helicopter') {
      tempCamPos.set(tempPos.x - 28, tempPos.y + 52, tempPos.z + 34);
      camera.position.lerp(tempCamPos, 1 - Math.exp(-5 * clampedDelta));
      camera.lookAt(tempPos);
    } else if (cameraMode === 'trackside') {
      const ahead = sampleTrackAt((engine.progress + 0.04) % 1);
      tempCamPos.copy(ahead.position).addScaledVector(ahead.right, 14.5);
      tempCamPos.y += 5.8;
      camera.position.lerp(tempCamPos, 1 - Math.exp(-4 * clampedDelta));
      camera.lookAt(tempPos);
    }
    previousCameraMode.current = cameraMode;
  });

  const isWet = setup.trackWetness > 20;
  const wetnessNorm = setup.trackWetness / 100;

  return (
    <>
      <color attach="background" args={[isWet ? '#475569' : '#6488b4']} />
      <fog attach="fog" args={[isWet ? '#526073' : '#9ab4cf', 220, 1080]} />

      <AtmosphericSkyDome wetness={setup.trackWetness} />
      <DistantMountains />

      <StudioEnvironment intensity={isWet ? 0.55 : 0.72} />
      <PostProcessingPipeline graphics={graphics} exposure={1.0} />

      <hemisphereLight args={['#dbeafe', '#263a28', isWet ? 0.65 : 0.95]} />
      <ambientLight intensity={0.26} />
      <directionalLight
        position={[120, 130, -80]}
        intensity={isWet ? 1.25 : 2.1}
        color={isWet ? '#cbd5e1' : '#fff5e4'}
        castShadow={graphics.shadows}
        shadow-mapSize={[graphics.shadowMapSize, graphics.shadowMapSize]}
      />
      <directionalLight position={[-80, 50, 80]} intensity={0.55} color="#93c5fd" />

      {/* Procedural Displaced Terrain with mottled grass texture */}
      <mesh geometry={terrainGeo} receiveShadow>
        <meshStandardMaterial map={grassTex} roughness={0.96} metalness={0.02} />
      </mesh>

      {/* Red-White FIA Kerbs */}
      <mesh geometry={kerbGeo} receiveShadow>
        <meshStandardMaterial
          map={kerbTex}
          roughness={0.75}
          side={THREE.DoubleSide}
          polygonOffset
          polygonOffsetFactor={1}
        />
      </mesh>

      {/* PBR Asphalt Track Surface with Wet Reflections */}
      <mesh geometry={roadGeo} receiveShadow>
        <meshStandardMaterial
          map={asphaltTex.map}
          normalMap={asphaltTex.normalMap}
          roughnessMap={asphaltTex.roughnessMap}
          color={isWet ? '#1f2937' : '#2a303a'}
          roughness={THREE.MathUtils.lerp(0.84, 0.22, wetnessNorm)}
          metalness={THREE.MathUtils.lerp(0.05, 0.45, wetnessNorm)}
          side={THREE.DoubleSide}
        />
      </mesh>

      {/* Outer Safety Barriers */}
      <mesh geometry={barrierOuterGeo}>
        <meshStandardMaterial color="#272c38" metalness={0.65} roughness={0.45} side={THREE.DoubleSide} />
      </mesh>

      {/* Start / Finish Gantry & Pit Building */}
      <group
        position={[startSample.position.x, startSample.position.y, startSample.position.z]}
        rotation={[0, startYaw, 0]}
      >
        <mesh position={[-6.8, 3.2, 0]}>
          <boxGeometry args={[0.65, 6.4, 0.65]} />
          <meshStandardMaterial color="#27272a" metalness={0.6} />
        </mesh>
        <mesh position={[6.8, 3.2, 0]}>
          <boxGeometry args={[0.65, 6.4, 0.65]} />
          <meshStandardMaterial color="#27272a" metalness={0.6} />
        </mesh>
        <mesh position={[0, 6.1, 0]}>
          <boxGeometry args={[14.4, 1.15, 0.85]} />
          <meshStandardMaterial color="#ff2a2a" emissive="#991b1b" emissiveIntensity={0.55} />
        </mesh>
        {/* Checkered finish strip */}
        <mesh position={[0, 0.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[10.4, 1.4]} />
          <meshStandardMaterial color="#f4f4f5" />
        </mesh>
        {/* Pit Lane Garage Complex */}
        <group position={[15, 2.2, 0]}>
          <mesh castShadow receiveShadow>
            <boxGeometry args={[7, 4.4, 38]} />
            <meshStandardMaterial color="#181c26" metalness={0.45} roughness={0.5} />
          </mesh>
          <mesh position={[-3.55, 1.6, 0]}>
            <boxGeometry args={[0.2, 0.35, 38]} />
            <meshStandardMaterial color="#00e5ff" emissive="#00e5ff" emissiveIntensity={0.7} />
          </mesh>
        </group>
      </group>

      {/* Gravel Traps at High-Curvature Corners */}
      {gravelTraps.map((g, idx) => (
        <mesh key={idx} position={g.pos} rotation={[-Math.PI / 2, 0, g.yaw]} receiveShadow>
          <planeGeometry args={[6.5, 16]} />
          <meshStandardMaterial color="#52483c" roughness={0.98} />
        </mesh>
      ))}

      {/* Tiered Grandstands with canopies */}
      {grandstands.map((s, idx) => (
        <GrandstandStructure key={idx} position={s.pos} yaw={s.yaw} />
      ))}

      {/* Trackside Advertising Boards */}
      {adBoards.map((b, idx) => (
        <mesh key={idx} position={b.pos} rotation={[0, b.yaw, 0]}>
          <boxGeometry args={[6.8, 1.35, 0.28]} />
          <meshStandardMaterial color="#0f172a" emissive={b.color} emissiveIntensity={0.38} />
        </mesh>
      ))}

      {/* Trackside LED Floodlight Towers */}
      <TrackLightPoles poles={lightPoles} />

      {/* Multi-Tier Realistic Instanced Trees */}
      <RealisticTrees matrices={treeMatrices} />

      {/* Tire Smoke on Front Lockup */}
      <TireSmokeParticles carPosRef={carWorldPosRef} activeRef={lockupRef} />

      {/* Titanium Plank Skid Sparks */}
      <TitaniumSparks
        carPosRef={carWorldPosRef}
        carTanRef={carWorldTanRef}
        activeRef={sparkActiveRef}
      />

      {/* Wet Weather Rooster-Tail Tire Spray */}
      <WetTireSpray
        carPosRef={carWorldPosRef}
        carTanRef={carWorldTanRef}
        wetness={setup.trackWetness}
      />

      {/* Dynamic Rain Streaks in Wet Conditions */}
      <RainParticles
        carPosRef={carWorldPosRef}
        wetness={setup.trackWetness}
        particleScale={graphics.particleScale}
      />

      {/* High-Speed Cinematic Wind / Dust Streaks */}
      <SpeedStreaks
        carPosRef={carWorldPosRef}
        carTanRef={carWorldTanRef}
        speedMsRef={speedMsRef}
      />

      {/* AI Opponent Race Cars — Real High-Poly 2026 F1 GLB Models with instant fallback */}
      {engine.aiCars.map((ai, idx) => (
        <group
          key={ai.id}
          ref={(el) => {
            aiGroupRefs.current[idx] = el;
          }}
          scale={1.45}
        >
          <Suspense
            fallback={
              <CarModel3D
                setup={{ ...setup, tireCompound: ai.compound }}
                liveryPrimary={ai.teamColor}
                liveryAccent="#e4e4e7"
              />
            }
          >
            <GlbCarMesh url={AI_GLB_URLS[ai.id] ?? PLAYER_GLB_URL} castShadow={false} />
          </Suspense>
        </group>
      ))}

      {/* Player Race Car — Real High-Poly 2026 Red Bull RB22 GLB with instant fallback */}
      <group ref={carGroupRef} scale={1.5}>
        <group ref={chassisTiltRef}>
          <Suspense
            fallback={
              <CarModel3D
                setup={setup}
                wheelSpinRef={wheelSpinRef}
                steerAngleRef={steerAngleRef}
                brakeHeatRef={brakeHeatRef}
                isBraking={brakingRef.current}
                liveryPrimary={liveryPrimary}
                liveryAccent={liveryAccent}
              />
            }
          >
            <GlbCarMesh url={PLAYER_GLB_URL} castShadow={graphics.shadows} />
          </Suspense>
        </group>
      </group>
    </>
  );
};

export const CircuitView: React.FC<CircuitViewProps> = React.memo(
  ({
    setup,
    engine,
    paused,
    simSpeed,
    cameraMode,
    liveryPrimary,
    liveryAccent,
    graphicsQuality = 'high',
    reducedMotion = false,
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
    const [analysisOpen, setAnalysisOpen] = useState(false);
    const [audioOn, setAudioOn] = useState(false);
    const audioRef = useRef<RacingAudioEngine | null>(null);
    const graphics = getGraphicsConfig(graphicsQuality, reducedMotion);

    useEffect(() => {
      const audio = new RacingAudioEngine();
      audioRef.current = audio;
      return () => {
        audio.stop();
        audioRef.current = null;
      };
    }, []);

    useEffect(() => {
      if (!audioOn) return;
      const id = window.setInterval(() => {
        audioRef.current?.update({
          rpm: engine.rpm,
          speedKmh: engine.speedMs * 3.6,
          throttle: engine.throttle,
          brake: engine.brake,
          gear: engine.gear,
          lateralG: engine.lateralG,
          wetness: setup.trackWetness,
          frontLockup: engine.frontLockup,
          ersDeployKw: engine.ersDeployKw,
          paused,
        });
      }, 60);
      return () => window.clearInterval(id);
    }, [audioOn, engine, paused, setup.trackWetness]);

    const toggleAudio = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (audioOn) {
        audio.stop();
        setAudioOn(false);
      } else {
        audio.start();
        setAudioOn(true);
      }
    };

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
      <div className="relative w-full h-full bg-[#07090d] rounded-xl overflow-hidden border border-white/10">
        {/* Top Overlay Controls */}
        <div className="absolute top-3 left-3 right-3 z-10 flex flex-wrap items-center justify-between gap-2 pointer-events-none">
          <div className="pointer-events-auto flex items-center gap-2 glass-panel px-3 py-1.5 rounded-xl">
            <span className="w-2 h-2 rounded-full bg-[#ff2a2a] animate-pulse" />
            <MapPin className="w-3.5 h-3.5 text-[#00e5ff]" />
            {circuits.length > 0 ? (
              <select
                aria-label="Select Real F1 Circuit"
                value={selectedId}
                onChange={(e) => handleSelectCircuit(e.target.value)}
                className="bg-zinc-950 border border-zinc-700/80 rounded-lg px-2 py-0.5 text-xs font-semibold text-zinc-100 outline-none cursor-pointer max-w-[260px]"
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
            <div className="flex items-center gap-1 glass-panel p-1 rounded-xl">
              <button
                onClick={onTogglePause}
                className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-[#ff2a2a] hover:bg-red-500 text-white transition-colors cursor-pointer"
              >
                {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
                {paused ? 'Resume' : 'Pause'}
              </button>
              <button
                onClick={onRestart}
                title="Restart session"
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-zinc-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restart
              </button>
            </div>

            {/* Audio Toggle & Speed Selector */}
            <button
              onClick={toggleAudio}
              title={audioOn ? 'Mute Engine Audio' : 'Enable Engine Audio (Web Audio Synth)'}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg glass-panel text-xs font-medium cursor-pointer transition-colors ${
                audioOn ? 'text-[#00e5ff] border-[#00e5ff]/50' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {audioOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <div className="flex items-center gap-0.5 glass-panel p-1 rounded-xl">
              {([1, 2, 4] as const).map((spd) => (
                <button
                  key={spd}
                  onClick={() => onChangeSpeed(spd)}
                  className={`px-2 py-1 rounded-lg text-xs font-mono-tech font-semibold transition-colors cursor-pointer ${
                    simSpeed === spd
                      ? 'bg-zinc-100 text-zinc-950'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/10'
                  }`}
                >
                  {spd}x
                </button>
              ))}
            </div>

            {/* 3D vs Live Circuit Map Toggle */}
            <div className="flex items-center gap-0.5 glass-panel p-1 rounded-xl">
              <button
                onClick={() => setViewMode('3d')}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === '3d' ? 'bg-[#ff2a2a] text-white' : 'text-zinc-400 hover:text-white'
                }`}
              >
                3D Sim
              </button>
              <button
                onClick={() => setViewMode('map')}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  viewMode === 'map'
                    ? 'bg-[#00e5ff] text-zinc-950 font-semibold'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                <MapIcon className="w-3.5 h-3.5" />
                Circuit Map
              </button>
            </div>

            {/* Camera Selector */}
            <div className="flex items-center gap-1 glass-panel p-1 rounded-xl">
              <Camera className="w-3.5 h-3.5 text-[#00e5ff] ml-1" />
              {(
                [
                  ['chase', 'Chase'],
                  ['cockpit', 'Cockpit'],
                  ['onboard', 'T-Cam'],
                  ['helicopter', 'Heli'],
                  ['trackside', 'TV'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  onClick={() => onChangeCamera(mode)}
                  className={`px-2 py-1 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    cameraMode === mode
                      ? 'bg-[#ff2a2a] text-white'
                      : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/10'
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
            <Canvas
              shadows={graphics.shadows}
              dpr={graphics.dpr}
              camera={{ position: [0, 12, 115], fov: 50, near: 0.5, far: 2500 }}
            >
              <CircuitScene
                setup={setup}
                engine={engine}
                paused={paused}
                simSpeed={simSpeed}
                cameraMode={cameraMode}
                trackRevision={trackRevision}
                liveryPrimary={liveryPrimary}
                liveryAccent={liveryAccent}
                graphicsQuality={graphicsQuality}
                reducedMotion={reducedMotion}
                onTelemetryTick={onTelemetryTick}
              />
            </Canvas>
            <CircuitMap2D feature={activeFeature} engine={engine} mode="mini" />
            <AssetLoadBadge
              urls={[PLAYER_GLB_URL, ...Object.values(AI_GLB_URLS)]}
              className="absolute bottom-14 left-3 z-20"
            />
            {/* Broadcast Status Strip */}
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 flex flex-wrap items-center gap-1.5">
              <div className="glass-panel px-2.5 py-1 rounded-lg flex items-center gap-1.5 text-[11px] font-mono-tech font-bold">
                <span className="text-zinc-400">POS</span>
                <span className="text-white">
                  P{engine.racePosition}/{engine.aiCars.length + 1}
                </span>
              </div>
              <div
                className={`px-2 py-1 rounded-lg border text-[10px] font-bold uppercase tracking-wider ${
                  engine.drsActive
                    ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                    : 'bg-zinc-950/80 border-white/10 text-zinc-500'
                }`}
              >
                DRS {engine.drsActive ? 'OPEN' : 'OFF'}
              </div>
              <div className="glass-panel px-2 py-1 rounded-lg text-[10px] font-mono-tech font-bold text-[#00e5ff]">
                ERS {Math.round(engine.ersChargePct)}%
              </div>
              {engine.flagStatus === 'yellow' && (
                <div className="px-2 py-1 rounded-lg bg-amber-500/25 border border-amber-400 text-amber-200 text-[10px] font-bold uppercase tracking-wider animate-pulse">
                  Yellow Flag
                </div>
              )}
              {engine.pitLimiter && (
                <div className="px-2 py-1 rounded-lg bg-sky-500/25 border border-sky-400 text-sky-200 text-[10px] font-bold uppercase tracking-wider">
                  Pit Limiter 80
                </div>
              )}
              {engine.trackLimitsWarning && (
                <div className="px-2 py-1 rounded-lg bg-red-500/25 border border-red-400 text-red-200 text-[10px] font-bold uppercase tracking-wider">
                  Track Limits
                </div>
              )}
            </div>
          </>
        )}
        <div className="absolute right-3 bottom-3 z-20 flex gap-2 items-center">
          <RaceAudioControl engine={engine} paused={paused} />
          <button className="glass-panel rounded-lg px-3 py-2 text-xs text-white" aria-expanded={analysisOpen}
            onClick={() => setAnalysisOpen(v => !v)}>Lap analysis</button>
        </div>
        {analysisOpen && <section className="absolute right-3 bottom-16 z-20 w-[min(600px,95%)] max-h-[70%] overflow-auto rounded-xl border border-zinc-700 bg-zinc-950 p-4 shadow-xl">
          <div className="mb-3 flex justify-between items-center"><h2 className="font-semibold text-white">Lap analysis</h2>
            <button className="text-xs text-zinc-400" onClick={() => setAnalysisOpen(false)}>Close</button></div>
          <LapComparison recorder={engine.lapRecorder} />
        </section>}
      </div>
    );
  }
);
