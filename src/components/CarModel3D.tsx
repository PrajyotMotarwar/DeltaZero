import React, { useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPOUND_SPECS } from '../sim/physics';
import {
  getBrushedMetalTextures,
  getCarbonFiberTextures,
  getTireRubberTextures,
} from '../three/pbrTextures';
import type { CarPartId, CarSetup, VehicleClass } from '../types/sim';

export interface CarPartInfo {
  id: CarPartId;
  name: string;
  tagline: string;
  explanation: string;
  setupTip: string;
}

export const CAR_PARTS_INFO: Record<CarPartId, CarPartInfo> = {
  frontWing: {
    id: 'frontWing',
    name: 'Front Wing',
    tagline: 'Sets front-end grip & directs airflow',
    explanation:
      'The front wing is the first part of the car to meet clean air. Multi-element angled flaps push the nose down onto the asphalt so the front tires grip in corners, while endplates guide air cleanly around the front wheels.',
    setupTip:
      'Increasing Front Wing angle adds front downforce for sharper turn-in, at the cost of a little drag.',
  },
  rearWing: {
    id: 'rearWing',
    name: 'Rear Wing',
    tagline: 'Balances cornering stability vs. top speed',
    explanation:
      'The rear wing acts like an upside-down airplane wing, pressing the rear tires into the track so the car stays planted under power and through fast sweepers. More angle creates more downforce — and more air resistance (drag).',
    setupTip:
      'Raise Rear Wing for twisty circuits; lower it for long straights where top speed wins.',
  },
  floor: {
    id: 'floor',
    name: 'Venturi Floor & Diffuser',
    tagline: 'Generates "free" underbody downforce',
    explanation:
      'Shaped tunnels underneath the car speed up airflow, creating low pressure that sucks the car toward the road. Unlike big wings, the floor produces huge downforce with very little drag.',
    setupTip:
      'A stiffer suspension keeps the floor at a steady ride height so underbody suction stays consistent.',
  },
  sidepods: {
    id: 'sidepods',
    name: 'Sidepods & Cooling Intakes',
    tagline: 'Cools the power unit & shapes wake flow',
    explanation:
      'Sidepods house radiators that cool the hybrid engine and batteries. Their sculpted undercut channels smooth airflow backward toward the rear wing and diffuser.',
    setupTip:
      'Clean airflow along the sidepods maximizes rear wing efficiency without extra drag.',
  },
  suspension: {
    id: 'suspension',
    name: 'Pushrod Suspension',
    tagline: 'Controls ride height & tire contact',
    explanation:
      'Carbon-fiber wishbones and springs connect the wheels to the chassis. They absorb bumps and keep all four tire contact patches flat against the road during hard cornering and braking.',
    setupTip:
      'Stiffer suspension sharpens response on smooth dry tracks; softer settings help find grip in the rain.',
  },
  brakes: {
    id: 'brakes',
    name: 'Carbon-Carbon Brakes',
    tagline: 'Stops the car from 330+ km/h',
    explanation:
      'Carbon brake discs and multi-piston calipers convert kinetic energy into heat at up to 1,000°C. Brake balance decides how much stopping force goes to the front vs. rear wheels.',
    setupTip:
      'Too much front brake bias (>61%) can lock the front tires, flattening them and lengthening stopping distances.',
  },
  tires: {
    id: 'tires',
    name: 'Racing Tires',
    tagline: 'The only four patches touching the track',
    explanation:
      'Every bit of acceleration, braking, and cornering goes through four rubber contact patches. Softer rubber grips harder but wears out sooner; treaded Inter and Wet tires clear water in the rain.',
    setupTip:
      'Keep tires inside their target temperature window and match the compound to track wetness.',
  },
};

export type LiveryFinish = 'gloss' | 'metallic' | 'matte';

interface CarModel3DProps {
  setup: CarSetup;
  selectedPart?: CarPartId | null;
  onSelectPart?: (part: CarPartId) => void;
  interactive?: boolean;
  wheelSpinRef?: React.MutableRefObject<number>;
  steerAngleRef?: React.MutableRefObject<number>;
  brakeHeatRef?: React.MutableRefObject<number>;
  isBraking?: boolean;
  liveryPrimary?: string;
  liveryAccent?: string;
  liveryFinish?: LiveryFinish;
  vehicleClass?: VehicleClass;
  explodedFactor?: number; // 0..1
  pressureHeatmap?: boolean;
}

export const CarModel3D: React.FC<CarModel3DProps> = ({
  setup,
  selectedPart = null,
  onSelectPart,
  interactive = false,
  wheelSpinRef,
  steerAngleRef,
  brakeHeatRef,
  isBraking = false,
  liveryPrimary = '#181b24',
  liveryAccent = '#ff2a2a',
  liveryFinish = 'gloss',
  vehicleClass = 'F1',
  explodedFactor = 0,
  pressureHeatmap = false,
}) => {
  const [hoveredPart, setHoveredPart] = useState<CarPartId | null>(null);
  const wheelSpinGroups = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const frontSteerGroups = useRef<(THREE.Group | null)[]>([null, null]);
  const brakeDiscMats = useRef<(THREE.MeshStandardMaterial | null)[]>([null, null, null, null]);

  // Exploded-view animated group refs
  const frontWingGroupRef = useRef<THREE.Group>(null);
  const rearWingGroupRef = useRef<THREE.Group>(null);
  const floorGroupRef = useRef<THREE.Group>(null);
  const leftSidepodRef = useRef<THREE.Group>(null);
  const rightSidepodRef = useRef<THREE.Group>(null);
  const wheelAssemblyRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const currentExplodeRef = useRef(0);

  const carbonTex = useMemo(() => getCarbonFiberTextures(), []);
  const tireTex = useMemo(() => getTireRubberTextures(), []);
  const metalTex = useMemo(() => getBrushedMetalTextures(), []);

  const isF2 = vehicleClass === 'F2';
  const compoundColor = COMPOUND_SPECS[setup.tireCompound].color;
  const isTreaded = setup.tireCompound === 'intermediate' || setup.tireCompound === 'wet';
  const frontWingRad = THREE.MathUtils.degToRad(setup.frontWing * 0.55);
  const rearWingRad = THREE.MathUtils.degToRad(setup.rearWing * 0.65);

  const paintProps = useMemo(() => {
    if (pressureHeatmap) {
      return {
        color: '#0ea5e9',
        metalness: 0.25,
        roughness: 0.35,
        clearcoat: 0.4,
        clearcoatRoughness: 0.2,
      };
    }
    if (liveryFinish === 'matte') {
      return {
        color: liveryPrimary,
        metalness: 0.22,
        roughness: 0.68,
        clearcoat: 0.08,
        clearcoatRoughness: 0.7,
      };
    }
    if (liveryFinish === 'metallic') {
      return {
        color: liveryPrimary,
        metalness: 0.82,
        roughness: 0.22,
        clearcoat: 0.95,
        clearcoatRoughness: 0.08,
      };
    }
    return {
      color: liveryPrimary,
      metalness: 0.45,
      roughness: 0.24,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    };
  }, [liveryPrimary, liveryFinish, pressureHeatmap]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);

    // Wheel spin
    if (wheelSpinRef) {
      const rot = wheelSpinRef.current;
      for (const w of wheelSpinGroups.current) {
        if (w) w.rotation.x = rot;
      }
    }

    // Front wheel steering
    if (steerAngleRef) {
      const steer = steerAngleRef.current;
      for (const sg of frontSteerGroups.current) {
        if (sg) sg.rotation.y = steer;
      }
    }

    // Dynamic brake disc thermal glow
    const targetHeat = brakeHeatRef ? brakeHeatRef.current : isBraking ? 0.95 : 0.08;
    for (const mat of brakeDiscMats.current) {
      if (mat) {
        mat.emissiveIntensity = THREE.MathUtils.lerp(
          mat.emissiveIntensity,
          targetHeat * 2.6,
          dt * 8
        );
      }
    }

    // Smooth exploded-view interpolation
    currentExplodeRef.current = THREE.MathUtils.lerp(
      currentExplodeRef.current,
      explodedFactor,
      dt * 7
    );
    const e = currentExplodeRef.current;
    if (frontWingGroupRef.current) {
      frontWingGroupRef.current.position.set(0, 0.14 + e * 0.12, (isF2 ? 2.18 : 2.42) + e * 1.15);
    }
    if (rearWingGroupRef.current) {
      rearWingGroupRef.current.position.set(0, 0.78 + e * 0.45, (isF2 ? -2.02 : -2.2) - e * 1.1);
    }
    if (floorGroupRef.current) {
      floorGroupRef.current.position.set(0, 0.06 - e * 0.42, 0);
    }
    if (leftSidepodRef.current) {
      leftSidepodRef.current.position.set(-e * 0.55, e * 0.14, 0);
    }
    if (rightSidepodRef.current) {
      rightSidepodRef.current.position.set(e * 0.55, e * 0.14, 0);
    }
    const baseWheels = isF2 ? f2WheelPositions : f1WheelPositions;
    for (let i = 0; i < 4; i++) {
      const wg = wheelAssemblyRefs.current[i];
      if (wg) {
        const [bx, by, bz] = baseWheels[i];
        const signX = bx < 0 ? -1 : 1;
        wg.position.set(bx + signX * e * 0.65, by + e * 0.05, bz);
      }
    }
  });

  const handleClick = (part: CarPartId) => (e: ThreeEvent<MouseEvent>) => {
    if (!interactive || !onSelectPart) return;
    e.stopPropagation();
    onSelectPart(part);
  };

  const handleOver = (part: CarPartId) => (e: ThreeEvent<PointerEvent>) => {
    if (!interactive) return;
    e.stopPropagation();
    setHoveredPart(part);
    document.body.style.cursor = 'pointer';
  };

  const handleOut = () => {
    if (!interactive) return;
    setHoveredPart(null);
    document.body.style.cursor = 'auto';
  };

  const getEmissive = (part: CarPartId) => {
    if (selectedPart === part) return '#ff2a2a';
    if (hoveredPart === part) return '#ff6b6b';
    return '#000000';
  };

  const getEmissiveIntensity = (part: CarPartId) => {
    if (selectedPart === part) return 0.45;
    if (hoveredPart === part) return 0.25;
    return 0;
  };

  // F1 vs F2 proportions (Car faces +Z)
  const f1WheelPositions: [number, number, number][] = [
    [-0.86, 0.34, 1.62],
    [0.86, 0.34, 1.62],
    [-0.88, 0.35, -1.56],
    [0.88, 0.35, -1.56],
  ];
  const f2WheelPositions: [number, number, number][] = [
    [-0.78, 0.33, 1.44],
    [0.78, 0.33, 1.44],
    [-0.80, 0.34, -1.40],
    [0.80, 0.34, -1.40],
  ];
  const wheelPositions = isF2 ? f2WheelPositions : f1WheelPositions;

  const frontWingWidth = isF2 ? 1.72 : 1.98;
  const rearWingWidth = isF2 ? 1.02 : 1.12;
  const bodyScaleZ = isF2 ? 0.91 : 1.0;

  return (
    <group>
      {/* MAIN MONOCOQUE CHASSIS & NOSE */}
      <group scale={[isF2 ? 0.94 : 1, 1, bodyScaleZ]}>
        {/* Survival cell / tub */}
        <mesh position={[0, 0.42, 0.2]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.34, 2.32]} />
          <meshPhysicalMaterial {...paintProps} />
        </mesh>

        {/* Sculpted nose cone */}
        <mesh position={[0, 0.33, 1.84]} rotation={[0.1, 0, 0]} castShadow>
          <boxGeometry args={[isF2 ? 0.32 : 0.36, 0.19, 1.32]} />
          <meshPhysicalMaterial {...paintProps} />
        </mesh>
        <mesh position={[0, 0.26, 2.44]} rotation={[0.15, 0, 0]} castShadow>
          <boxGeometry args={[0.22, 0.11, 0.35]} />
          <meshPhysicalMaterial
            color={pressureHeatmap ? '#ef4444' : liveryAccent}
            metalness={0.4}
            roughness={0.28}
            clearcoat={0.9}
          />
        </mesh>

        {/* Livery racing stripe */}
        <mesh position={[0, 0.595, 0.55]}>
          <boxGeometry args={[0.13, 0.018, 2.75]} />
          <meshPhysicalMaterial
            color={pressureHeatmap ? '#f59e0b' : liveryAccent}
            metalness={0.45}
            roughness={0.25}
            clearcoat={0.9}
          />
        </mesh>

        {/* Engine cover & shark fin */}
        <mesh position={[0, 0.65, -0.76]} castShadow>
          <boxGeometry args={[isF2 ? 0.38 : 0.42, isF2 ? 0.30 : 0.34, 1.65]} />
          <meshPhysicalMaterial {...paintProps} />
        </mesh>
        <mesh position={[0, 0.91, -1.06]} castShadow>
          <boxGeometry args={[0.035, isF2 ? 0.26 : 0.32, 1.02]} />
          <meshPhysicalMaterial
            color={pressureHeatmap ? '#38bdf8' : liveryAccent}
            metalness={0.4}
            roughness={0.3}
            clearcoat={0.85}
          />
        </mesh>

        {/* Airbox intake (F2 has rounded/distinct scoop) */}
        <mesh position={[0, 0.87, -0.08]} castShadow>
          <boxGeometry args={[isF2 ? 0.24 : 0.28, isF2 ? 0.22 : 0.19, 0.38]} />
          <meshStandardMaterial
            map={carbonTex.map}
            normalMap={carbonTex.normalMap}
            roughnessMap={carbonTex.roughnessMap}
            color="#20242c"
            metalness={0.45}
            roughness={0.45}
          />
        </mesh>

        {/* T-Cam pod (F1) */}
        {!isF2 && (
          <mesh position={[0, 1.02, -0.08]} castShadow>
            <boxGeometry args={[0.22, 0.03, 0.09]} />
            <meshStandardMaterial color="#111318" metalness={0.6} roughness={0.3} />
          </mesh>
        )}

        {/* Driver helmet & Halo */}
        <mesh position={[0, 0.65, 0.28]} castShadow>
          <sphereGeometry args={[0.145, 22, 22]} />
          <meshPhysicalMaterial
            color="#f4f4f5"
            metalness={0.65}
            roughness={0.18}
            clearcoat={1.0}
          />
        </mesh>
        <mesh position={[0, 0.77, 0.42]} rotation={[0.28, 0, 0]}>
          <torusGeometry args={[0.21, 0.026, 10, 24, Math.PI]} />
          <meshStandardMaterial
            map={carbonTex.map}
            normalMap={carbonTex.normalMap}
            color="#252830"
            metalness={0.75}
            roughness={0.28}
          />
        </mesh>
        <mesh position={[0, 0.70, 0.62]} rotation={[0.55, 0, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.28, 10]} />
          <meshStandardMaterial color="#252830" metalness={0.75} roughness={0.28} />
        </mesh>

        {/* Rear rain / braking light */}
        <mesh position={[0, 0.35, -2.26]}>
          <boxGeometry args={[0.08, 0.12, 0.04]} />
          <meshStandardMaterial
            color="#ff2a2a"
            emissive="#ff2a2a"
            emissiveIntensity={isBraking ? 2.8 : 0.7}
          />
        </mesh>
      </group>

      {/* 1. FRONT WING (clickable & animates with setup + explode) */}
      <group
        ref={frontWingGroupRef}
        position={[0, 0.14, isF2 ? 2.18 : 2.42]}
        onClick={handleClick('frontWing')}
        onPointerOver={handleOver('frontWing')}
        onPointerOut={handleOut}
      >
        <mesh castShadow receiveShadow>
          <boxGeometry args={[frontWingWidth, 0.038, 0.36]} />
          <meshStandardMaterial
            map={carbonTex.map}
            normalMap={carbonTex.normalMap}
            roughnessMap={carbonTex.roughnessMap}
            color={pressureHeatmap ? '#ef4444' : '#262a34'}
            metalness={0.45}
            roughness={0.38}
            emissive={getEmissive('frontWing')}
            emissiveIntensity={getEmissiveIntensity('frontWing')}
          />
        </mesh>
        {/* Adjustable upper flaps */}
        <mesh position={[0, 0.055, -0.05]} rotation={[-frontWingRad, 0, 0]} castShadow>
          <boxGeometry args={[frontWingWidth - 0.08, 0.028, 0.20]} />
          <meshPhysicalMaterial
            color={pressureHeatmap ? '#f97316' : liveryAccent}
            metalness={0.4}
            roughness={0.28}
            clearcoat={0.8}
            emissive={getEmissive('frontWing')}
            emissiveIntensity={getEmissiveIntensity('frontWing')}
          />
        </mesh>
        {/* F1 extra third cascade element */}
        {!isF2 && (
          <mesh position={[0, 0.09, -0.11]} rotation={[-frontWingRad * 1.25, 0, 0]} castShadow>
            <boxGeometry args={[frontWingWidth - 0.24, 0.022, 0.12]} />
            <meshStandardMaterial
              map={carbonTex.map}
              color="#1f232c"
              metalness={0.45}
              roughness={0.35}
            />
          </mesh>
        )}
        {/* Endplates */}
        {[-frontWingWidth * 0.5, frontWingWidth * 0.5].map((x, idx) => (
          <mesh key={idx} position={[x, 0.1, 0]} castShadow>
            <boxGeometry args={[0.035, isF2 ? 0.2 : 0.25, 0.44]} />
            <meshStandardMaterial
              map={carbonTex.map}
              normalMap={carbonTex.normalMap}
              color="#1a1d24"
              metalness={0.45}
              roughness={0.4}
              emissive={getEmissive('frontWing')}
              emissiveIntensity={getEmissiveIntensity('frontWing')}
            />
          </mesh>
        ))}
      </group>

      {/* 2. REAR WING (clickable & animates with setup + explode) */}
      <group
        ref={rearWingGroupRef}
        position={[0, 0.78, isF2 ? -2.02 : -2.2]}
        onClick={handleClick('rearWing')}
        onPointerOver={handleOver('rearWing')}
        onPointerOut={handleOut}
      >
        {/* Main plane */}
        <mesh castShadow>
          <boxGeometry args={[rearWingWidth, 0.04, 0.30]} />
          <meshStandardMaterial
            map={carbonTex.map}
            normalMap={carbonTex.normalMap}
            color={pressureHeatmap ? '#ef4444' : '#242832'}
            metalness={0.5}
            roughness={0.36}
            emissive={getEmissive('rearWing')}
            emissiveIntensity={getEmissiveIntensity('rearWing')}
          />
        </mesh>
        {/* DRS / Upper flap */}
        <mesh position={[0, 0.11, -0.07]} rotation={[rearWingRad, 0, 0]} castShadow>
          <boxGeometry args={[rearWingWidth - 0.04, 0.03, 0.21]} />
          <meshPhysicalMaterial
            color={pressureHeatmap ? '#f59e0b' : liveryAccent}
            metalness={0.42}
            roughness={0.28}
            clearcoat={0.85}
            emissive={getEmissive('rearWing')}
            emissiveIntensity={getEmissiveIntensity('rearWing')}
          />
        </mesh>
        {/* Endplates */}
        {[-rearWingWidth * 0.5, rearWingWidth * 0.5].map((x, idx) => (
          <mesh key={idx} position={[x, -0.1, 0]} castShadow>
            <boxGeometry args={[0.035, 0.52, 0.44]} />
            <meshStandardMaterial
              map={carbonTex.map}
              normalMap={carbonTex.normalMap}
              color="#191c24"
              metalness={0.5}
              roughness={0.4}
              emissive={getEmissive('rearWing')}
              emissiveIntensity={getEmissiveIntensity('rearWing')}
            />
          </mesh>
        ))}
        {/* Support pillars (twin swan-neck for F2, central DRS pod for F1) */}
        {isF2 ? (
          [-0.18, 0.18].map((x, idx) => (
            <mesh key={idx} position={[x, -0.22, 0.08]} rotation={[0.15, 0, 0]}>
              <boxGeometry args={[0.03, 0.44, 0.12]} />
              <meshStandardMaterial color="#181b22" metalness={0.6} roughness={0.35} />
            </mesh>
          ))
        ) : (
          <mesh position={[0, -0.22, 0.1]}>
            <boxGeometry args={[0.06, 0.44, 0.16]} />
            <meshStandardMaterial color="#181b22" metalness={0.6} roughness={0.35} />
          </mesh>
        )}
      </group>

      {/* 3. VENTURI FLOOR & DIFFUSER */}
      <group
        ref={floorGroupRef}
        position={[0, 0.06, 0]}
        onClick={handleClick('floor')}
        onPointerOver={handleOver('floor')}
        onPointerOut={handleOut}
      >
        <mesh position={[0, 0, -0.05]} receiveShadow castShadow>
          <boxGeometry args={[isF2 ? 1.48 : 1.72, 0.04, isF2 ? 2.95 : 3.35]} />
          <meshStandardMaterial
            map={carbonTex.map}
            normalMap={carbonTex.normalMap}
            roughnessMap={carbonTex.roughnessMap}
            color={pressureHeatmap ? '#06b6d4' : '#222630'}
            metalness={0.4}
            roughness={0.48}
            emissive={getEmissive('floor')}
            emissiveIntensity={getEmissiveIntensity('floor')}
          />
        </mesh>
        {/* Floor edge wings (F1) */}
        {!isF2 &&
          [-0.87, 0.87].map((x, idx) => (
            <mesh key={idx} position={[x, 0.025, 0.15]} castShadow>
              <boxGeometry args={[0.04, 0.05, 1.85]} />
              <meshStandardMaterial color={liveryAccent} metalness={0.4} roughness={0.35} />
            </mesh>
          ))}
        {/* Rear diffuser strakes */}
        {[-0.36, -0.18, 0, 0.18, 0.36].map((x, idx) => (
          <mesh key={idx} position={[x, 0.09, -1.85]} rotation={[-0.28, 0, 0]}>
            <boxGeometry args={[0.025, 0.18, 0.56]} />
            <meshStandardMaterial
              map={carbonTex.map}
              color="#262a34"
              metalness={0.5}
              roughness={0.4}
              emissive={getEmissive('floor')}
              emissiveIntensity={getEmissiveIntensity('floor')}
            />
          </mesh>
        ))}
      </group>

      {/* 4. SIDEPODS & RADIATOR INTAKES */}
      <group
        onClick={handleClick('sidepods')}
        onPointerOver={handleOver('sidepods')}
        onPointerOut={handleOut}
      >
        <group ref={leftSidepodRef}>
          <mesh position={[-0.46, 0.35, -0.18]} castShadow receiveShadow>
            <boxGeometry args={[isF2 ? 0.34 : 0.42, 0.28, isF2 ? 1.55 : 1.78]} />
            <meshPhysicalMaterial
              {...paintProps}
              emissive={getEmissive('sidepods')}
              emissiveIntensity={getEmissiveIntensity('sidepods')}
            />
          </mesh>
          <mesh position={[-0.46, 0.36, 0.72]}>
            <boxGeometry args={[0.34, 0.2, 0.05]} />
            <meshStandardMaterial color="#090b0f" metalness={0.3} roughness={0.8} />
          </mesh>
        </group>

        <group ref={rightSidepodRef}>
          <mesh position={[0.46, 0.35, -0.18]} castShadow receiveShadow>
            <boxGeometry args={[isF2 ? 0.34 : 0.42, 0.28, isF2 ? 1.55 : 1.78]} />
            <meshPhysicalMaterial
              {...paintProps}
              emissive={getEmissive('sidepods')}
              emissiveIntensity={getEmissiveIntensity('sidepods')}
            />
          </mesh>
          <mesh position={[0.46, 0.36, 0.72]}>
            <boxGeometry args={[0.34, 0.2, 0.05]} />
            <meshStandardMaterial color="#090b0f" metalness={0.3} roughness={0.8} />
          </mesh>
        </group>
      </group>

      {/* 5. PUSHROD DOUBLE-WISHBONE SUSPENSION */}
      <group
        onClick={handleClick('suspension')}
        onPointerOver={handleOver('suspension')}
        onPointerOut={handleOut}
      >
        {wheelPositions.map(([wx, wy, wz], idx) => {
          const sign = wx < 0 ? -1 : 1;
          return (
            <group key={idx}>
              <mesh position={[sign * 0.46, wy + 0.05, wz + 0.07]} rotation={[0, 0, sign * 0.08]}>
                <boxGeometry args={[0.62, 0.025, 0.04]} />
                <meshStandardMaterial
                  map={carbonTex.map}
                  color="#2a2e39"
                  metalness={0.65}
                  roughness={0.3}
                  emissive={getEmissive('suspension')}
                  emissiveIntensity={getEmissiveIntensity('suspension')}
                />
              </mesh>
              <mesh position={[sign * 0.46, wy - 0.06, wz - 0.07]} rotation={[0, 0, -sign * 0.06]}>
                <boxGeometry args={[0.62, 0.025, 0.04]} />
                <meshStandardMaterial
                  map={carbonTex.map}
                  color="#2a2e39"
                  metalness={0.65}
                  roughness={0.3}
                  emissive={getEmissive('suspension')}
                  emissiveIntensity={getEmissiveIntensity('suspension')}
                />
              </mesh>
              {/* Pushrod diagonal */}
              <mesh position={[sign * 0.44, wy + 0.08, wz]} rotation={[0, 0, sign * 0.42]}>
                <cylinderGeometry args={[0.012, 0.012, 0.56, 8]} />
                <meshStandardMaterial color="#525866" metalness={0.8} roughness={0.25} />
              </mesh>
            </group>
          );
        })}
      </group>

      {/* 6 & 7. WHEELS, TIRES, & CARBON-CARBON BRAKES */}
      {wheelPositions.map(([wx, wy, wz], idx) => {
        const isRear = idx >= 2;
        const isFront = idx < 2;
        const width = isRear ? (isF2 ? 0.36 : 0.41) : isF2 ? 0.28 : 0.33;
        const radius = isRear ? 0.35 : 0.34;
        const sign = wx < 0 ? -1 : 1;

        return (
          <group
            key={idx}
            ref={(el) => {
              wheelAssemblyRefs.current[idx] = el;
            }}
            position={[wx, wy, wz]}
          >
            {/* Front steering knuckle */}
            <group
              ref={(el) => {
                if (isFront) frontSteerGroups.current[idx] = el;
              }}
            >
              {/* Brake Disc & Caliper */}
              <group
                position={[-sign * 0.14, 0, 0]}
                onClick={handleClick('brakes')}
                onPointerOver={handleOver('brakes')}
                onPointerOut={handleOut}
              >
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.175, 0.175, 0.04, 24]} />
                  <meshStandardMaterial
                    ref={(el) => {
                      brakeDiscMats.current[idx] = el;
                    }}
                    normalMap={metalTex.normalMap}
                    roughnessMap={metalTex.roughnessMap}
                    color="#3b3f4a"
                    metalness={0.85}
                    roughness={0.3}
                    emissive="#ff4d00"
                    emissiveIntensity={isBraking ? 2.4 : 0.1}
                  />
                </mesh>
                {/* 6-piston caliper */}
                <mesh position={[0, -0.09, 0.08]}>
                  <boxGeometry args={[0.065, 0.11, 0.13]} />
                  <meshStandardMaterial color="#dc2626" metalness={0.7} roughness={0.25} />
                </mesh>
              </group>

              {/* Spinning Tire + Rim */}
              <group
                ref={(el) => {
                  wheelSpinGroups.current[idx] = el;
                }}
                onClick={handleClick('tires')}
                onPointerOver={handleOver('tires')}
                onPointerOut={handleOut}
              >
                {/* Tire rubber */}
                <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
                  <cylinderGeometry args={[radius, radius, width, 32]} />
                  <meshStandardMaterial
                    map={tireTex.map}
                    normalMap={tireTex.normalMap}
                    roughnessMap={tireTex.roughnessMap}
                    color="#1a1c21"
                    metalness={0.08}
                    roughness={isTreaded ? 0.85 : 0.72}
                    emissive={getEmissive('tires')}
                    emissiveIntensity={getEmissiveIntensity('tires')}
                  />
                </mesh>
                {/* Rain tread bands when Inter/Wet */}
                {isTreaded &&
                  [-0.08, 0, 0.08].map((offset, tIdx) => (
                    <mesh key={tIdx} position={[offset, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                      <cylinderGeometry args={[radius + 0.003, radius + 0.003, 0.018, 28]} />
                      <meshStandardMaterial color="#0b0d10" roughness={0.9} />
                    </mesh>
                  ))}
                {/* Compound sidewall ring */}
                <mesh position={[sign * (width * 0.505), 0, 0]} rotation={[0, Math.PI / 2, 0]}>
                  <ringGeometry args={[0.20, 0.245, 32]} />
                  <meshBasicMaterial color={compoundColor} side={THREE.DoubleSide} />
                </mesh>
                {/* Wheel rim / F1 aero cover vs F2 exposed spokes */}
                <mesh rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.20, 0.20, width + 0.01, 24]} />
                  <meshStandardMaterial
                    color={isF2 ? '#2b303a' : '#12141a'}
                    metalness={0.85}
                    roughness={0.22}
                  />
                </mesh>
                {/* Center lock nut */}
                <mesh position={[sign * (width * 0.52), 0, 0]} rotation={[0, 0, Math.PI / 2]}>
                  <cylinderGeometry args={[0.045, 0.045, 0.03, 12]} />
                  <meshStandardMaterial
                    color={sign < 0 ? '#ef4444' : '#3b82f6'}
                    metalness={0.85}
                    roughness={0.2}
                  />
                </mesh>
              </group>
            </group>
          </group>
        );
      })}
    </group>
  );
};
