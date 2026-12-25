import React, { useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { COMPOUND_SPECS } from '../sim/physics';
import type { CarPartId, CarSetup } from '../types/sim';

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
      'The front wing is the first part of the car to meet clean air. Angled flaps push the nose down onto the asphalt so the front tires grip in corners, while endplates guide air cleanly around the front wheels.',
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

interface CarModel3DProps {
  setup: CarSetup;
  selectedPart?: CarPartId | null;
  onSelectPart?: (part: CarPartId) => void;
  interactive?: boolean;
  wheelSpinRef?: React.MutableRefObject<number>;
  isBraking?: boolean;
  liveryPrimary?: string;
  liveryAccent?: string;
}

export const CarModel3D: React.FC<CarModel3DProps> = ({
  setup,
  selectedPart = null,
  onSelectPart,
  interactive = false,
  wheelSpinRef,
  isBraking = false,
  liveryPrimary = '#181a20',
  liveryAccent = '#ef4444',
}) => {
  const [hoveredPart, setHoveredPart] = useState<CarPartId | null>(null);
  const wheelRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);

  const compoundColor = COMPOUND_SPECS[setup.tireCompound].color;
  const frontWingRad = THREE.MathUtils.degToRad(setup.frontWing * 0.55);
  const rearWingRad = THREE.MathUtils.degToRad(setup.rearWing * 0.65);

  useFrame(() => {
    if (wheelSpinRef) {
      const rot = wheelSpinRef.current;
      for (const w of wheelRefs.current) {
        if (w) w.rotation.x = rot;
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
    if (selectedPart === part) return '#ef4444';
    if (hoveredPart === part) return '#f87171';
    return '#000000';
  };

  const getEmissiveIntensity = (part: CarPartId) => {
    if (selectedPart === part) return 0.45;
    if (hoveredPart === part) return 0.25;
    return 0;
  };

  // Car faces +Z (front is +Z, rear is -Z)
  const wheelPositions: [number, number, number][] = [
    [-0.86, 0.34, 1.58],  // FL
    [0.86, 0.34, 1.58],   // FR
    [-0.88, 0.35, -1.52], // RL
    [0.88, 0.35, -1.52],  // RR
  ];

  return (
    <group>
      {/* MAIN MONOCOQUE CHASSIS & NOSE */}
      <group>
        {/* Survival cell / tub */}
        <mesh position={[0, 0.42, 0.2]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.36, 2.3]} />
          <meshStandardMaterial color={liveryPrimary} metalness={0.55} roughness={0.35} />
        </mesh>

        {/* Sculpted nose cone */}
        <mesh position={[0, 0.34, 1.85]} rotation={[0.1, 0, 0]} castShadow>
          <boxGeometry args={[0.36, 0.2, 1.3]} />
          <meshStandardMaterial color={liveryPrimary} metalness={0.55} roughness={0.35} />
        </mesh>
        <mesh position={[0, 0.28, 2.45]} rotation={[0.15, 0, 0]} castShadow>
          <boxGeometry args={[0.24, 0.12, 0.35]} />
          <meshStandardMaterial color={liveryAccent} metalness={0.4} roughness={0.3} />
        </mesh>

        {/* Livery stripe along chassis */}
        <mesh position={[0, 0.605, 0.55]}>
          <boxGeometry args={[0.14, 0.02, 2.8]} />
          <meshStandardMaterial color={liveryAccent} metalness={0.4} roughness={0.3} />
        </mesh>

        {/* Engine cover & shark fin */}
        <mesh position={[0, 0.66, -0.75]} castShadow>
          <boxGeometry args={[0.42, 0.34, 1.65]} />
          <meshStandardMaterial color={liveryPrimary} metalness={0.5} roughness={0.38} />
        </mesh>
        <mesh position={[0, 0.92, -1.05]} castShadow>
          <boxGeometry args={[0.04, 0.32, 1.05]} />
          <meshStandardMaterial color={liveryAccent} metalness={0.45} roughness={0.3} />
        </mesh>

        {/* Airbox intake above driver */}
        <mesh position={[0, 0.88, -0.08]} castShadow>
          <boxGeometry args={[0.28, 0.2, 0.38]} />
          <meshStandardMaterial color="#111318" metalness={0.6} roughness={0.4} />
        </mesh>

        {/* Driver helmet & Halo */}
        <mesh position={[0, 0.66, 0.28]} castShadow>
          <sphereGeometry args={[0.15, 20, 20]} />
          <meshStandardMaterial color="#f4f4f5" metalness={0.7} roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.78, 0.42]} rotation={[0.28, 0, 0]}>
          <torusGeometry args={[0.21, 0.028, 10, 24, Math.PI]} />
          <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.25} />
        </mesh>
        <mesh position={[0, 0.71, 0.62]} rotation={[0.55, 0, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 0.28, 10]} />
          <meshStandardMaterial color="#27272a" metalness={0.8} roughness={0.25} />
        </mesh>

        {/* Rear rain / braking light */}
        <mesh position={[0, 0.36, -2.28]}>
          <boxGeometry args={[0.08, 0.12, 0.04]} />
          <meshStandardMaterial
            color="#ef4444"
            emissive="#ef4444"
            emissiveIntensity={isBraking ? 2.5 : 0.6}
          />
        </mesh>
      </group>

      {/* 1. FRONT WING (clickable) */}
      <group
        position={[0, 0.15, 2.38]}
        onClick={handleClick('frontWing')}
        onPointerOver={handleOver('frontWing')}
        onPointerOut={handleOut}
      >
        {/* Main plane */}
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.95, 0.04, 0.38]} />
          <meshStandardMaterial
            color="#1e2028"
            metalness={0.5}
            roughness={0.35}
            emissive={getEmissive('frontWing')}
            emissiveIntensity={getEmissiveIntensity('frontWing')}
          />
        </mesh>
        {/* Adjustable upper flaps (tilt with frontWing angle) */}
        <mesh position={[0, 0.06, -0.06]} rotation={[-frontWingRad, 0, 0]} castShadow>
          <boxGeometry args={[1.88, 0.03, 0.22]} />
          <meshStandardMaterial
            color="#ef4444"
            metalness={0.4}
            roughness={0.35}
            emissive={getEmissive('frontWing')}
            emissiveIntensity={getEmissiveIntensity('frontWing')}
          />
        </mesh>
        {/* Endplates */}
        {[-0.98, 0.98].map((x, idx) => (
          <mesh key={idx} position={[x, 0.1, 0]} castShadow>
            <boxGeometry args={[0.04, 0.24, 0.44]} />
            <meshStandardMaterial
              color="#14161b"
              metalness={0.5}
              roughness={0.4}
              emissive={getEmissive('frontWing')}
              emissiveIntensity={getEmissiveIntensity('frontWing')}
            />
          </mesh>
        ))}
      </group>

      {/* 2. REAR WING (clickable) */}
      <group
        position={[0, 0.96, -2.02]}
        onClick={handleClick('rearWing')}
        onPointerOver={handleOver('rearWing')}
        onPointerOut={handleOut}
      >
        {/* Pylon */}
        <mesh position={[0, -0.26, 0.05]} castShadow>
          <boxGeometry args={[0.05, 0.46, 0.18]} />
          <meshStandardMaterial color="#14161b" metalness={0.6} roughness={0.4} />
        </mesh>
        {/* Lower beam */}
        <mesh position={[0, -0.06, 0.02]} castShadow>
          <boxGeometry args={[1.1, 0.04, 0.26]} />
          <meshStandardMaterial
            color="#1e2028"
            metalness={0.5}
            roughness={0.35}
            emissive={getEmissive('rearWing')}
            emissiveIntensity={getEmissiveIntensity('rearWing')}
          />
        </mesh>
        {/* Main upper flap (tilts with rearWing angle) */}
        <mesh position={[0, 0.06, -0.04]} rotation={[-rearWingRad, 0, 0]} castShadow>
          <boxGeometry args={[1.1, 0.04, 0.28]} />
          <meshStandardMaterial
            color="#ef4444"
            metalness={0.45}
            roughness={0.3}
            emissive={getEmissive('rearWing')}
            emissiveIntensity={getEmissiveIntensity('rearWing')}
          />
        </mesh>
        {/* Endplates */}
        {[-0.56, 0.56].map((x, idx) => (
          <mesh key={idx} position={[x, -0.05, 0]} castShadow>
            <boxGeometry args={[0.04, 0.42, 0.4]} />
            <meshStandardMaterial
              color="#14161b"
              metalness={0.5}
              roughness={0.4}
              emissive={getEmissive('rearWing')}
              emissiveIntensity={getEmissiveIntensity('rearWing')}
            />
          </mesh>
        ))}
      </group>

      {/* 3. VENTURI FLOOR & DIFFUSER (clickable) */}
      <group
        onClick={handleClick('floor')}
        onPointerOver={handleOver('floor')}
        onPointerOut={handleOut}
      >
        <mesh position={[0, 0.09, -0.15]} castShadow receiveShadow>
          <boxGeometry args={[1.54, 0.05, 3.05]} />
          <meshStandardMaterial
            color="#101216"
            metalness={0.4}
            roughness={0.6}
            emissive={getEmissive('floor')}
            emissiveIntensity={getEmissiveIntensity('floor')}
          />
        </mesh>
        {/* Rear diffuser */}
        <mesh position={[0, 0.16, -1.95]} rotation={[-0.22, 0, 0]} castShadow>
          <boxGeometry args={[1.15, 0.06, 0.58]} />
          <meshStandardMaterial
            color="#181a20"
            metalness={0.5}
            roughness={0.5}
            emissive={getEmissive('floor')}
            emissiveIntensity={getEmissiveIntensity('floor')}
          />
        </mesh>
      </group>

      {/* 4. SIDEPODS (clickable) */}
      <group
        onClick={handleClick('sidepods')}
        onPointerOver={handleOver('sidepods')}
        onPointerOut={handleOut}
      >
        {[-0.46, 0.46].map((x, idx) => (
          <group key={idx}>
            <mesh position={[x, 0.36, -0.12]} castShadow receiveShadow>
              <boxGeometry args={[0.42, 0.32, 1.55]} />
              <meshStandardMaterial
                color="#20242c"
                metalness={0.55}
                roughness={0.32}
                emissive={getEmissive('sidepods')}
                emissiveIntensity={getEmissiveIntensity('sidepods')}
              />
            </mesh>
            {/* Red intake lip */}
            <mesh position={[x, 0.38, 0.66]}>
              <boxGeometry args={[0.38, 0.24, 0.06]} />
              <meshStandardMaterial
                color="#e11d48"
                metalness={0.4}
                roughness={0.35}
                emissive={getEmissive('sidepods')}
                emissiveIntensity={getEmissiveIntensity('sidepods')}
              />
            </mesh>
          </group>
        ))}
      </group>

      {/* 5. SUSPENSION WISHBONES (clickable) */}
      <group
        onClick={handleClick('suspension')}
        onPointerOver={handleOver('suspension')}
        onPointerOut={handleOut}
      >
        {/* Front & Rear wishbone pairs */}
        {[1.58, -1.52].map((z, zIdx) =>
          [-1, 1].map((side, sIdx) => (
            <group key={`${zIdx}-${sIdx}`}>
              <mesh
                position={[side * 0.54, 0.38, z]}
                rotation={[0, 0, side * 0.08]}
                castShadow
              >
                <boxGeometry args={[0.58, 0.03, 0.06]} />
                <meshStandardMaterial
                  color="#71717a"
                  metalness={0.85}
                  roughness={0.25}
                  emissive={getEmissive('suspension')}
                  emissiveIntensity={getEmissiveIntensity('suspension')}
                />
              </mesh>
              <mesh
                position={[side * 0.54, 0.24, z]}
                rotation={[0, 0, -side * 0.06]}
                castShadow
              >
                <boxGeometry args={[0.58, 0.03, 0.06]} />
                <meshStandardMaterial
                  color="#52525b"
                  metalness={0.85}
                  roughness={0.25}
                  emissive={getEmissive('suspension')}
                  emissiveIntensity={getEmissiveIntensity('suspension')}
                />
              </mesh>
            </group>
          ))
        )}
      </group>

      {/* 6. BRAKES & 7. TIRES (4 corners) */}
      {wheelPositions.map((pos, idx) => {
        const isRear = idx >= 2;
        const tireWidth = isRear ? 0.38 : 0.31;
        const tireRadius = isRear ? 0.35 : 0.335;

        return (
          <group key={idx} position={pos}>
            {/* Brake disc & caliper (clickable) */}
            <group
              onClick={handleClick('brakes')}
              onPointerOver={handleOver('brakes')}
              onPointerOut={handleOut}
            >
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.17, 0.17, 0.05, 20]} />
                <meshStandardMaterial
                  color={isBraking ? '#fb923c' : '#52525b'}
                  metalness={0.7}
                  roughness={0.35}
                  emissive={isBraking ? '#ea580c' : getEmissive('brakes')}
                  emissiveIntensity={isBraking ? 1.4 : getEmissiveIntensity('brakes')}
                />
              </mesh>
            </group>

            {/* Spinning Wheel & Tire (clickable) */}
            <group
              ref={(el) => {
                wheelRefs.current[idx] = el;
              }}
              onClick={handleClick('tires')}
              onPointerOver={handleOver('tires')}
              onPointerOut={handleOut}
            >
              {/* Rubber tire */}
              <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
                <cylinderGeometry args={[tireRadius, tireRadius, tireWidth, 28]} />
                <meshStandardMaterial
                  color="#18181b"
                  roughness={0.85}
                  metalness={0.1}
                  emissive={getEmissive('tires')}
                  emissiveIntensity={getEmissiveIntensity('tires')}
                />
              </mesh>

              {/* Compound color sidewall ring */}
              <mesh
                position={[pos[0] < 0 ? -tireWidth * 0.51 : tireWidth * 0.51, 0, 0]}
                rotation={[0, Math.PI / 2, 0]}
              >
                <ringGeometry args={[0.21, 0.25, 28]} />
                <meshStandardMaterial
                  color={compoundColor}
                  side={THREE.DoubleSide}
                  emissive={compoundColor}
                  emissiveIntensity={0.25}
                />
              </mesh>

              {/* Metallic wheel rim */}
              <mesh rotation={[0, 0, Math.PI / 2]}>
                <cylinderGeometry args={[0.2, 0.2, tireWidth * 1.01, 14]} />
                <meshStandardMaterial color="#3f3f46" metalness={0.85} roughness={0.25} />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
};
