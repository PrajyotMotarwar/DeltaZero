import React, { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { GraphicsConfig } from '../types/sim';

interface StudioEnvironmentProps {
  intensity?: number;
}

/**
 * Generates an HDRI-like PMREM studio environment using Three.js RoomEnvironment
 * with zero external network dependencies.
 */
export const StudioEnvironment: React.FC<StudioEnvironmentProps> = ({ intensity = 0.72 }) => {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    pmrem.compileEquirectangularShader();
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    const prevEnv = scene.environment;
    const prevIntensity = scene.environmentIntensity;

    scene.environment = envTarget.texture;
    scene.environmentIntensity = intensity;

    return () => {
      scene.environment = prevEnv;
      scene.environmentIntensity = prevIntensity;
      envTarget.dispose();
      roomEnv.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, intensity]);

  return null;
};

interface PostProcessingPipelineProps {
  graphics: GraphicsConfig;
  exposure?: number;
}

/**
 * ACES Filmic tone mapping + subtle selective UnrealBloomPass for High/Ultra presets.
 * High luminance threshold (1.28) prevents blinding white glare on clearcoat GLB cars.
 */
export const PostProcessingPipeline: React.FC<PostProcessingPipelineProps> = ({
  graphics,
  exposure = 1.0,
}) => {
  const { gl, scene, camera, size } = useThree();

  useEffect(() => {
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = exposure;
  }, [gl, exposure]);

  const composer = useMemo(() => {
    if (!graphics.postProcessing || size.width <= 0 || size.height <= 0) return null;
    const comp = new EffectComposer(gl);
    const renderPass = new RenderPass(scene, camera);
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(size.width, size.height),
      Math.min(0.18, graphics.bloomIntensity),
      0.32,
      1.28 // Only true emissive lights/brake glow bloom; never car paint or wind tunnel glass
    );
    const outputPass = new OutputPass();
    comp.addPass(renderPass);
    comp.addPass(bloomPass);
    comp.addPass(outputPass);
    return comp;
    // Recreate only when enabling/disabling postProcessing or scene/camera changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera, graphics.postProcessing, graphics.bloomIntensity]);

  useEffect(() => {
    if (!composer || size.width <= 0 || size.height <= 0) return;
    composer.setSize(size.width, size.height);
  }, [composer, size.width, size.height]);

  useEffect(() => {
    return () => {
      if (composer) {
        composer.dispose();
      }
    };
  }, [composer]);

  useFrame(() => {
    if (composer) {
      composer.render();
    } else {
      gl.render(scene, camera);
    }
  }, 1);

  return null;
};
