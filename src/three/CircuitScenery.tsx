import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

/**
 * Custom GLSL atmospheric sky dome with sun disc, horizon haze,
 * soft cloud wisps, and dynamic overcast shift for wet weather.
 */
export const AtmosphericSkyDome: React.FC<{ wetness: number }> = ({ wetness }) => {
  const matRef = useRef<THREE.ShaderMaterial>(null);
  const wNorm = Math.min(1, Math.max(0, wetness / 100));

  const uniforms = useMemo(
    () => ({
      uTopColor: { value: new THREE.Color('#1d4b8f') },
      uMidColor: { value: new THREE.Color('#5a86b8') },
      uHorizonColor: { value: new THREE.Color('#cbd8e8') },
      uSunDir: { value: new THREE.Vector3(0.42, 0.28, -0.86).normalize() },
      uWetness: { value: 0 },
      uTime: { value: 0 },
    }),
    []
  );

  useFrame((_, delta) => {
    const m = matRef.current;
    if (!m) return;
    m.uniforms.uTime.value += Math.min(delta, 0.05);
    m.uniforms.uWetness.value = THREE.MathUtils.lerp(m.uniforms.uWetness.value, wNorm, 0.05);
  });

  return (
    <mesh scale={1900} frustumCulled={false}>
      <sphereGeometry args={[1, 32, 20]} />
      <shaderMaterial
        ref={matRef}
        side={THREE.BackSide}
        depthWrite={false}
        uniforms={uniforms}
        vertexShader={`
          varying vec3 vWorldDir;
          void main() {
            vWorldDir = normalize(position);
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `}
        fragmentShader={`
          uniform vec3 uTopColor;
          uniform vec3 uMidColor;
          uniform vec3 uHorizonColor;
          uniform vec3 uSunDir;
          uniform float uWetness;
          uniform float uTime;
          varying vec3 vWorldDir;

          float hash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float noise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            float a = hash(i);
            float b = hash(i + vec2(1.0, 0.0));
            float c = hash(i + vec2(0.0, 1.0));
            float d = hash(i + vec2(1.0, 1.0));
            return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
          }

          void main() {
            float h = clamp(vWorldDir.y, 0.0, 1.0);
            vec3 drySky = mix(uHorizonColor, uMidColor, smoothstep(0.0, 0.28, h));
            drySky = mix(drySky, uTopColor, smoothstep(0.22, 0.9, h));

            vec3 wetSky = mix(vec3(0.42, 0.47, 0.54), vec3(0.16, 0.20, 0.27), smoothstep(0.0, 0.65, h));
            vec3 col = mix(drySky, wetSky, uWetness * 0.88);

            // Subtle cloud layer
            if (h > 0.04) {
              vec2 cuv = vWorldDir.xz / (h + 0.28) * 2.4 + vec2(uTime * 0.006, 0.0);
              float cl = noise(cuv) * 0.6 + noise(cuv * 2.3 + 4.1) * 0.4;
              float cloudMask = smoothstep(0.48 - uWetness * 0.16, 0.82, cl) * smoothstep(0.04, 0.22, h);
              vec3 cloudCol = mix(vec3(0.95, 0.96, 0.98), vec3(0.32, 0.36, 0.42), uWetness);
              col = mix(col, cloudCol, cloudMask * (0.42 + uWetness * 0.38));
            }

            // Warm sun disc & subtle atmospheric halo
            float sunAmt = max(dot(normalize(vWorldDir), uSunDir), 0.0);
            float halo = pow(sunAmt, 14.0) * 0.35 * (1.0 - uWetness * 0.85);
            float disc = pow(sunAmt, 600.0) * 1.4 * (1.0 - uWetness * 0.95);
            col += vec3(1.0, 0.88, 0.68) * halo + vec3(1.0, 0.96, 0.88) * disc;

            gl_FragColor = vec4(col, 1.0);
          }
        `}
      />
    </mesh>
  );
};

/**
 * Distant low-frequency mountain horizon ring so the circuit never floats in an empty void.
 */
export const DistantMountains: React.FC = () => {
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(860, 920, 120, 72, 1, true);
    const pos = g.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      if (y > 0) {
        const angle = Math.atan2(pos.getZ(i), pos.getX(i));
        const ridge =
          Math.sin(angle * 7) * 26 +
          Math.cos(angle * 13 + 1.2) * 14 +
          Math.sin(angle * 23) * 7 +
          20;
        pos.setY(i, ridge);
      } else {
        pos.setY(i, -25);
      }
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }, []);

  return (
    <mesh geometry={geo}>
      <meshStandardMaterial color="#3c4c56" roughness={1.0} metalness={0.0} side={THREE.BackSide} />
    </mesh>
  );
};

/**
 * Multi-tier instanced realistic trees (brown trunk + layered rounded canopy crowns).
 */
export const RealisticTrees: React.FC<{ matrices: THREE.Matrix4[] }> = ({ matrices }) => {
  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const lowCrownRef = useRef<THREE.InstancedMesh>(null);
  const topCrownRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const trunk = trunkRef.current;
    const low = lowCrownRef.current;
    const top = topCrownRef.current;
    if (!trunk || !low || !top) return;

    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    const m = new THREE.Matrix4();

    matrices.forEach((base, i) => {
      base.decompose(pos, quat, scale);

      m.compose(
        new THREE.Vector3(pos.x, pos.y + 1.8 * scale.y, pos.z),
        quat,
        new THREE.Vector3(scale.x, scale.y, scale.z)
      );
      trunk.setMatrixAt(i, m);

      m.compose(
        new THREE.Vector3(pos.x, pos.y + 4.4 * scale.y, pos.z),
        quat,
        new THREE.Vector3(scale.x * 1.15, scale.y * 0.92, scale.z * 1.15)
      );
      low.setMatrixAt(i, m);

      m.compose(
        new THREE.Vector3(pos.x + 0.35 * scale.x, pos.y + 6.3 * scale.y, pos.z - 0.25 * scale.z),
        quat,
        new THREE.Vector3(scale.x * 0.85, scale.y * 0.78, scale.z * 0.85)
      );
      top.setMatrixAt(i, m);
    });

    trunk.instanceMatrix.needsUpdate = true;
    low.instanceMatrix.needsUpdate = true;
    top.instanceMatrix.needsUpdate = true;
  }, [matrices]);

  return (
    <group>
      <instancedMesh ref={trunkRef} args={[undefined, undefined, matrices.length]}>
        <cylinderGeometry args={[0.26, 0.42, 3.6, 6]} />
        <meshStandardMaterial color="#4a3728" roughness={0.96} />
      </instancedMesh>
      <instancedMesh ref={lowCrownRef} args={[undefined, undefined, matrices.length]}>
        <dodecahedronGeometry args={[2.5, 1]} />
        <meshStandardMaterial color="#1f3d23" roughness={0.92} />
      </instancedMesh>
      <instancedMesh ref={topCrownRef} args={[undefined, undefined, matrices.length]}>
        <dodecahedronGeometry args={[2.0, 1]} />
        <meshStandardMaterial color="#2f572d" roughness={0.9} />
      </instancedMesh>
    </group>
  );
};

/**
 * Tiered racing grandstand with concrete seating decks, canopy roof, steel columns & crowd accents.
 */
export const GrandstandStructure: React.FC<{
  position: [number, number, number];
  yaw: number;
}> = ({ position, yaw }) => {
  return (
    <group position={position} rotation={[0, yaw, 0]}>
      {/* Base concrete plinth */}
      <mesh position={[0, 0.6, 0]} castShadow receiveShadow>
        <boxGeometry args={[7.8, 1.2, 26]} />
        <meshStandardMaterial color="#2b303b" roughness={0.9} />
      </mesh>
      {/* Tiered seating steps */}
      {[0, 1, 2, 3].map((tier) => (
        <mesh
          key={tier}
          position={[1.4 - tier * 1.1, 1.5 + tier * 0.95, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1.6, 0.85, 25.4]} />
          <meshStandardMaterial
            color={tier % 2 === 0 ? '#991b1b' : '#d4d4d8'}
            roughness={0.85}
          />
        </mesh>
      ))}
      {/* Back wall */}
      <mesh position={[-3.5, 3.4, 0]}>
        <boxGeometry args={[0.45, 5.6, 26]} />
        <meshStandardMaterial color="#1e2430" roughness={0.65} metalness={0.35} />
      </mesh>
      {/* Cantilevered canopy roof */}
      <mesh position={[0.2, 6.45, 0]} rotation={[0, 0, -0.08]} castShadow>
        <boxGeometry args={[8.8, 0.32, 26.8]} />
        <meshStandardMaterial color="#e5e7eb" roughness={0.42} metalness={0.55} />
      </mesh>
      {/* Roof accent stripe */}
      <mesh position={[4.45, 6.1, 0]}>
        <boxGeometry args={[0.22, 0.55, 26.8]} />
        <meshStandardMaterial color="#dc2626" emissive="#7f1d1d" emissiveIntensity={0.35} />
      </mesh>
      {/* Steel support columns */}
      {[-11, -3.5, 3.5, 11].map((z) => (
        <mesh key={z} position={[-2.9, 3.6, z]}>
          <boxGeometry args={[0.32, 5.2, 0.32]} />
          <meshStandardMaterial color="#475569" metalness={0.75} roughness={0.35} />
        </mesh>
      ))}
    </group>
  );
};

/**
 * Instanced trackside LED floodlight towers.
 */
export const TrackLightPoles: React.FC<{
  poles: { pos: [number, number, number]; yaw: number }[];
}> = ({ poles }) => {
  const poleRef = useRef<THREE.InstancedMesh>(null);
  const headRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const pMesh = poleRef.current;
    const hMesh = headRef.current;
    if (!pMesh || !hMesh) return;
    const dummy = new THREE.Object3D();

    poles.forEach((p, i) => {
      dummy.position.set(p.pos[0], p.pos[1] + 5.5, p.pos[2]);
      dummy.rotation.set(0, p.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.pos[0], p.pos[1] + 11.1, p.pos[2]);
      dummy.updateMatrix();
      hMesh.setMatrixAt(i, dummy.matrix);
    });
    pMesh.instanceMatrix.needsUpdate = true;
    hMesh.instanceMatrix.needsUpdate = true;
  }, [poles]);

  return (
    <group>
      <instancedMesh ref={poleRef} args={[undefined, undefined, poles.length]}>
        <cylinderGeometry args={[0.14, 0.22, 11, 6]} />
        <meshStandardMaterial color="#64748b" metalness={0.8} roughness={0.35} />
      </instancedMesh>
      <instancedMesh ref={headRef} args={[undefined, undefined, poles.length]}>
        <boxGeometry args={[2.2, 0.35, 0.55]} />
        <meshStandardMaterial color="#f8fafc" emissive="#fef9c3" emissiveIntensity={1.35} />
      </instancedMesh>
    </group>
  );
};

/**
 * Titanium plank skid sparks ejected from beneath the car at high speed / heavy braking.
 */
export const TitaniumSparks: React.FC<{
  carPosRef: React.MutableRefObject<THREE.Vector3>;
  carTanRef: React.MutableRefObject<THREE.Vector3>;
  activeRef: React.MutableRefObject<boolean>;
}> = ({ carPosRef, carTanRef, activeRef }) => {
  const count = 42;
  const meshRef = useRef<THREE.Points>(null);
  const ages = useRef(new Float32Array(count));
  const vels = useRef(new Float32Array(count * 3));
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
      if (ages.current[i] > 0.28) {
        if (activeRef.current && Math.random() < 0.72) {
          ages.current[i] = 0;
          arr[i3] = carPosRef.current.x - carTanRef.current.x * 2.4 + (Math.random() - 0.5) * 0.65;
          arr[i3 + 1] = carPosRef.current.y + 0.14;
          arr[i3 + 2] = carPosRef.current.z - carTanRef.current.z * 2.4 + (Math.random() - 0.5) * 0.65;
          vels.current[i3] = -carTanRef.current.x * (12 + Math.random() * 14) + (Math.random() - 0.5) * 4;
          vels.current[i3 + 1] = 1.6 + Math.random() * 2.8;
          vels.current[i3 + 2] = -carTanRef.current.z * (12 + Math.random() * 14) + (Math.random() - 0.5) * 4;
        } else {
          arr[i3 + 1] = -999;
        }
      } else if (arr[i3 + 1] > -500) {
        vels.current[i3 + 1] -= 9.8 * dt;
        arr[i3] += vels.current[i3] * dt;
        arr[i3 + 1] += vels.current[i3 + 1] * dt;
        arr[i3 + 2] += vels.current[i3 + 2] * dt;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={meshRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.42}
        color="#ffae34"
        transparent
        opacity={0.92}
        blending={THREE.AdditiveBlending}
        depthWrite={false}
      />
    </points>
  );
};

/**
 * Wet-weather rooster-tail spray mist behind the car when trackWetness > 20%.
 */
export const WetTireSpray: React.FC<{
  carPosRef: React.MutableRefObject<THREE.Vector3>;
  carTanRef: React.MutableRefObject<THREE.Vector3>;
  wetness: number;
}> = ({ carPosRef, carTanRef, wetness }) => {
  const count = 60;
  const meshRef = useRef<THREE.Points>(null);
  const ages = useRef(new Float32Array(count));
  const positions = useMemo(() => new Float32Array(count * 3), []);

  useFrame((_, delta) => {
    const pts = meshRef.current;
    if (!pts || wetness <= 20) return;
    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < count; i++) {
      ages.current[i] += dt;
      const i3 = i * 3;
      if (ages.current[i] > 0.65) {
        ages.current[i] = 0;
        const side = i % 2 === 0 ? 1 : -1;
        arr[i3] = carPosRef.current.x - carTanRef.current.x * 2.8 + (Math.random() - 0.5) * 1.1 * side;
        arr[i3 + 1] = carPosRef.current.y + 0.35 + Math.random() * 0.4;
        arr[i3 + 2] = carPosRef.current.z - carTanRef.current.z * 2.8 + (Math.random() - 0.5) * 1.1;
      } else {
        arr[i3 + 1] += dt * (2.2 + (wetness / 100) * 1.8);
      }
    }
    attr.needsUpdate = true;
  });

  if (wetness <= 20) return null;

  return (
    <points ref={meshRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={2.1}
        color="#cbd5e1"
        transparent
        opacity={0.22 + (wetness / 100) * 0.18}
        depthWrite={false}
      />
    </points>
  );
};

/**
 * High-speed atmospheric wind/dust particles flying past the car & camera above 180 km/h.
 */
export const SpeedStreaks: React.FC<{
  carPosRef: React.MutableRefObject<THREE.Vector3>;
  carTanRef: React.MutableRefObject<THREE.Vector3>;
  speedMsRef: React.MutableRefObject<number>;
}> = ({ carPosRef, carTanRef, speedMsRef }) => {
  const count = 48;
  const meshRef = useRef<THREE.Points>(null);
  const ages = useRef(new Float32Array(count));
  const positions = useMemo(() => new Float32Array(count * 3), []);

  useFrame((_, delta) => {
    const pts = meshRef.current;
    if (!pts) return;
    const mat = pts.material as THREE.PointsMaterial;
    const speedNorm = THREE.MathUtils.clamp((speedMsRef.current - 50) / 48, 0, 1);
    mat.opacity = speedNorm * 0.36;
    if (speedNorm <= 0.02) return;

    const attr = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = attr.array as Float32Array;
    const dt = Math.min(delta, 0.05);

    for (let i = 0; i < count; i++) {
      ages.current[i] += dt;
      const i3 = i * 3;
      if (ages.current[i] > 0.38 || arr[i3 + 1] < -500) {
        ages.current[i] = 0;
        const spreadX = (Math.random() - 0.5) * 26;
        const spreadY = 1.4 + Math.random() * 6.5;
        const ahead = 22 + Math.random() * 34;
        arr[i3] = carPosRef.current.x + carTanRef.current.x * ahead + spreadX;
        arr[i3 + 1] = carPosRef.current.y + spreadY;
        arr[i3 + 2] = carPosRef.current.z + carTanRef.current.z * ahead + spreadX * 0.3;
      } else {
        arr[i3] -= carTanRef.current.x * speedMsRef.current * 1.15 * dt;
        arr[i3 + 2] -= carTanRef.current.z * speedMsRef.current * 1.15 * dt;
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={meshRef} frustumCulled={false}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.34}
        color="#e2e8f0"
        transparent
        opacity={0}
        depthWrite={false}
      />
    </points>
  );
};
