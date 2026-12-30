import React, { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface GlbCarMeshProps {
  url: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  castShadow?: boolean;
  targetLength?: number;
}

export const GlbCarMesh: React.FC<GlbCarMeshProps> = ({
  url,
  position = [0, 0, 0],
  rotation = [0, 0, 0],
  castShadow = true,
  targetLength = 5.2,
}) => {
  const { scene } = useGLTF(url);

  const normalized = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    box.getSize(size);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = targetLength / maxDim; // Normalize F1 car length to ~5.2m
    clone.scale.setScalar(scale);

    // Recompute bounds after scaling and seat wheels cleanly on y=0
    const scaledBox = new THREE.Box3().setFromObject(clone);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    clone.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = castShadow;
        child.receiveShadow = true;
      }
    });
    return clone;
  }, [scene, castShadow, targetLength]);

  return <primitive object={normalized} position={position} rotation={rotation} />;
};
