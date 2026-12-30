import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';

export interface AssetLoadState {
  url: string;
  progress: number; // 0..100 (real byte progress)
  loadedBytes: number;
  totalBytes: number;
  status: 'idle' | 'loading' | 'ready' | 'error';
  error?: string;
}

type Listener = (state: AssetLoadState) => void;

const manager = new THREE.LoadingManager();
const loader = new GLTFLoader(manager);

const gltfCache = new Map<string, GLTF>();
const normalizedCache = new Map<string, THREE.Group>();
const inflight = new Map<string, Promise<GLTF>>();
const stateMap = new Map<string, AssetLoadState>();
const listeners = new Set<Listener>();

function emit(state: AssetLoadState): void {
  stateMap.set(state.url, state);
  listeners.forEach((cb) => cb(state));
}

export function subscribeAssetProgress(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getAssetState(url: string): AssetLoadState {
  return (
    stateMap.get(url) ?? {
      url,
      progress: gltfCache.has(url) ? 100 : 0,
      loadedBytes: 0,
      totalBytes: 0,
      status: gltfCache.has(url) ? 'ready' : 'idle',
    }
  );
}

/**
 * Loads a GLB asset once with real byte-level progress tracking,
 * deduplicates concurrent requests, and caches the parsed GLTF.
 */
export function loadGlbAsset(url: string): Promise<GLTF> {
  const cached = gltfCache.get(url);
  if (cached) {
    return Promise.resolve(cached);
  }
  const existing = inflight.get(url);
  if (existing) {
    return existing;
  }

  emit({
    url,
    progress: 0,
    loadedBytes: 0,
    totalBytes: 0,
    status: 'loading',
  });

  const promise = new Promise<GLTF>((resolve, reject) => {
    loader.load(
      url,
      (gltf) => {
        gltfCache.set(url, gltf);
        inflight.delete(url);
        emit({
          url,
          progress: 100,
          loadedBytes: 0,
          totalBytes: 0,
          status: 'ready',
        });
        resolve(gltf);
      },
      (event) => {
        const total = event.total || 0;
        const loaded = event.loaded || 0;
        const pct = total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50;
        emit({
          url,
          progress: pct,
          loadedBytes: loaded,
          totalBytes: total,
          status: 'loading',
        });
      },
      (err) => {
        inflight.delete(url);
        const msg = err instanceof Error ? err.message : String(err);
        emit({
          url,
          progress: 0,
          loadedBytes: 0,
          totalBytes: 0,
          status: 'error',
          error: msg,
        });
        reject(err);
      }
    );
  });

  inflight.set(url, promise);
  return promise;
}

/**
 * Returns a cached normalized Group (scaled to targetLength meters, seated at y=0).
 * Avoids recomputing Box3 traversals over 100k+ triangles on every tab switch.
 */
export function getNormalizedGlbGroup(
  url: string,
  gltf: GLTF,
  targetLength: number,
  castShadow: boolean
): THREE.Group {
  const key = `${url}|${targetLength}|${castShadow ? 1 : 0}`;
  const cached = normalizedCache.get(key);
  if (cached) {
    return cached.clone(false);
  }

  const root = gltf.scene.clone(true);
  const box = new THREE.Box3().setFromObject(root);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  const scale = targetLength / maxDim;
  root.scale.setScalar(scale);

  // Recompute bounds after scaling and seat tires cleanly on y=0
  const scaledBox = new THREE.Box3().setFromObject(root);
  const scaledCenter = new THREE.Vector3();
  scaledBox.getCenter(scaledCenter);
  root.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

  root.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) {
      child.castShadow = castShadow;
      child.receiveShadow = true;
      child.frustumCulled = true;
    }
  });

  normalizedCache.set(key, root);
  return root.clone(false);
}

/**
 * Background preload without blocking the UI thread on initial render.
 */
export function preloadGlbAsset(url: string): void {
  if (gltfCache.has(url) || inflight.has(url)) return;
  loadGlbAsset(url).catch(() => {});
}

export function getCachedAssetsSummary(): { cachedCount: number; urls: string[] } {
  return { cachedCount: gltfCache.size, urls: Array.from(gltfCache.keys()) };
}
