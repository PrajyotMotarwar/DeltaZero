import React, { useEffect, useState } from 'react';
import type * as THREE from 'three';
import { getNormalizedGlbGroup, loadGlbAsset } from '../three/assetLoader';

interface GlbCarMeshProps {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  castShadow?: boolean;
  targetLength?: number;
  fallback?: React.ReactNode;
}

/**
 * Non-blocking cached GLB car renderer.
 * Uses real byte-level progress via assetLoader (no Suspense blanking),
 * caches normalized Box3 bounds across tab switches, and shows fallback immediately.
 */
export const GlbCarMesh: React.FC<GlbCarMeshProps> = ({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  castShadow = true,
  targetLength = 5.2,
  fallback = null,
}) => {
  const [group, setGroup] = useState<THREE.Group | null>(null);

  useEffect(() => {
    let cancelled = false;
    setGroup(null);

    loadGlbAsset(url)
      .then((gltf) => {
        if (cancelled) return;
        const normalized = getNormalizedGlbGroup(url, gltf, targetLength, castShadow);
        setGroup(normalized);
      })
      .catch(() => {
        if (!cancelled) setGroup(null);
      });

    return () => {
      cancelled = true;
    };
  }, [url, targetLength, castShadow]);

  if (!group) {
    return <>{fallback}</>;
  }

  return <primitive object={group} position={position} rotation={rotation} />;
};
