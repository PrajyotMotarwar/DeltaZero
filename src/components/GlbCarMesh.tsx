import React, { useMemo } from 'react';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

interface GlbCarMeshProps {
  url: string;
  position?: [number, number, number];
}

export const GlbCarMesh: React.FC<GlbCarMeshProps> = ({ url, position = [0, 0, 0] }) => {
  const { scene } = useGLTF(url);

  const normalized = useMemo(() => {
    const clone = scene.clone(true);
    const box = new THREE.Box3().setFromObject(clone);
    const size = new THREE.Vector3();
    const center = new THREE.Vector3();
    box.getSize(size);
    box.getCenter(center);

    const maxDim = Math.max(size.x, size.y, size.z, 0.001);
    const scale = 5.2 / maxDim; // Normalize F1 car length to ~5.2m
    clone.scale.setScalar(scale);

    // Recompute bounds after scaling and seat wheels on y=0
    const scaledBox = new THREE.Box3().setFromObject(clone);
    const scaledCenter = new THREE.Vector3();
    scaledBox.getCenter(scaledCenter);
    clone.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

    clone.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
    return clone;
  }, [scene]);

  return <primitive object={normalized} position={position} />;
};
