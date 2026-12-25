import { useEffect, useState } from 'react';

export interface CarAssetEntry {
  id: string;
  name: string;
  team: string;
  season: number | null;
  url: string | null;
  attribution: string;
  license: string;
  featured?: boolean;
}

export const PROCEDURAL_RIG_OPTION: CarAssetEntry = {
  id: 'procedural',
  name: 'Interactive Setup Rig (Procedural)',
  team: 'DeltaZero Lab',
  season: null,
  url: null,
  attribution: 'DeltaZero Procedural Three.js Rig',
  license: 'MIT',
};

const INITIAL_CAR_ASSETS: CarAssetEntry[] = [
  {
    id: '2026-rb22',
    name: '2026 Red Bull RB22',
    team: 'Red Bull Racing',
    season: 2026,
    url: '/assets/cars/2026_redbull_rb22.glb',
    attribution: 'F1/F1 cars collection',
    license: 'Unverified (check source page)',
    featured: true,
  },
  {
    id: '2026-mclaren-mcl40',
    name: '2026 Mclaren Mcl40',
    team: 'McLaren',
    season: 2026,
    url: '/assets/cars/2026-mclaren-mcl40.glb',
    attribution: 'Dave Love (Sketchfab: Tyler_Dave)',
    license: 'CC BY (Sketchfab)',
    featured: true,
  },
  {
    id: '2026-aston-martin-amr26',
    name: '2026 Aston Martin Amr26',
    team: 'Aston Martin',
    season: 2026,
    url: '/assets/cars/2026-aston-martin-amr26.glb',
    attribution: 'Dave Love (Sketchfab: Tyler_Dave)',
    license: 'CC BY (Sketchfab)',
    featured: true,
  },
  {
    id: '2026-audi-r26',
    name: '2026 Audi R26',
    team: 'Audi',
    season: 2026,
    url: '/assets/cars/2026-audi-r26.glb',
    attribution: 'Dave Love (Sketchfab: Tyler_Dave)',
    license: 'CC BY (Sketchfab)',
    featured: true,
  },
  PROCEDURAL_RIG_OPTION,
];

export function useCarAssets(): CarAssetEntry[] {
  const [assets, setAssets] = useState<CarAssetEntry[]>(INITIAL_CAR_ASSETS);

  useEffect(() => {
    let mounted = true;
    fetch('/assets/cars/registry.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((list: CarAssetEntry[] | null) => {
        if (mounted && Array.isArray(list) && list.length > 0) {
          setAssets([...list, PROCEDURAL_RIG_OPTION]);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return assets;
}
