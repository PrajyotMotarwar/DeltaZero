import React, { useEffect, useMemo, useRef } from 'react';
import * as maplibre from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import type { SimulationEngine } from '../sim/engine';
import type { GeoJsonCircuitFeature } from '../sim/track';
import type { CarSetup } from '../types/sim';

interface CircuitMap2DProps {
  feature: GeoJsonCircuitFeature | undefined;
  engine: SimulationEngine;
  mode: 'mini' | 'full';
  setup?: CarSetup;
  paused?: boolean;
  simSpeed?: 1 | 2 | 4;
  onTelemetryTick?: () => void;
}

function interpolateLngLat(coords: [number, number][], progress: number): [number, number] {
  if (!coords.length) return [0, 0];
  const n = coords.length;
  const norm = ((progress % 1) + 1) % 1;
  const exact = norm * (n - 1);
  const i0 = Math.floor(exact);
  const i1 = Math.min(n - 1, i0 + 1);
  const alpha = exact - i0;
  return [
    coords[i0][0] + (coords[i1][0] - coords[i0][0]) * alpha,
    coords[i0][1] + (coords[i1][1] - coords[i0][1]) * alpha,
  ];
}

export const CircuitMap2D: React.FC<CircuitMap2DProps> = ({
  feature,
  engine,
  mode,
  setup,
  paused = false,
  simSpeed = 1,
  onTelemetryTick,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const hudRef = useRef<HTMLDivElement>(null);

  const coords = feature?.geometry?.coordinates ?? [];

  // Precompute normalized SVG paths for mini mode (and fallback)
  const svgData = useMemo(() => {
    if (coords.length < 4) return null;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const [lng, lat] of coords) {
      if (lng < minX) minX = lng;
      if (lng > maxX) maxX = lng;
      if (lat < minY) minY = lat;
      if (lat > maxY) maxY = lat;
    }
    const spanX = Math.max(1e-6, maxX - minX);
    const spanY = Math.max(1e-6, maxY - minY);
    const pad = 14;
    const size = 180 - pad * 2;
    const scale = Math.min(size / spanX, size / spanY);
    const offsetX = pad + (size - spanX * scale) / 2;
    const offsetY = pad + (size - spanY * scale) / 2;

    const toSvg = (lng: number, lat: number): [number, number] => [
      offsetX + (lng - minX) * scale,
      offsetY + (maxY - lat) * scale,
    ];

    const pts = coords.map(([lng, lat]) => toSvg(lng, lat));
    const n = pts.length;
    const s1End = Math.floor(n * 0.34);
    const s2End = Math.floor(n * 0.68);
    const toPath = (slice: [number, number][]) =>
      slice.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');

    return {
      pts,
      s1Path: toPath(pts.slice(0, s1End + 1)),
      s2Path: toPath(pts.slice(s1End, s2End + 1)),
      s3Path: toPath([...pts.slice(s2End), pts[0]]),
      startPt: pts[0],
    };
  }, [coords]);

  // Animate SVG minimap dot at 60fps without React re-renders
  useEffect(() => {
    if (mode !== 'mini' || !svgData) return;
    let raf = 0;
    const tick = () => {
      if (dotRef.current) {
        const pts = svgData.pts;
        const norm = ((engine.progress % 1) + 1) % 1;
        const exact = norm * (pts.length - 1);
        const i0 = Math.floor(exact);
        const i1 = Math.min(pts.length - 1, i0 + 1);
        const a = exact - i0;
        const x = pts[i0][0] + (pts[i1][0] - pts[i0][0]) * a;
        const y = pts[i0][1] + (pts[i1][1] - pts[i0][1]) * a;
        dotRef.current.setAttribute('cx', x.toFixed(1));
        dotRef.current.setAttribute('cy', y.toFixed(1));
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [mode, svgData, engine]);

  // Full MapLibre GL real-world circuit map with live animated car dot
  useEffect(() => {
    if (mode !== 'full' || !mapContainerRef.current || coords.length < 4) return;
    const bounds = new maplibre.LngLatBounds();
    coords.forEach((p) => bounds.extend(p));

    const map = new maplibre.Map({
      container: mapContainerRef.current,
      style: import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/liberty',
      bounds,
      fitBoundsOptions: { padding: 60 },
    });
    map.addControl(new maplibre.NavigationControl(), 'bottom-right');

    let raf = 0;
    map.on('load', () => {
      const n = coords.length;
      const s1End = Math.floor(n * 0.34);
      const s2End = Math.floor(n * 0.68);

      map.addSource('sector-1', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.slice(0, s1End + 1) } },
      });
      map.addSource('sector-2', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords.slice(s1End, s2End + 1) } },
      });
      map.addSource('sector-3', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [...coords.slice(s2End), coords[0]] } },
      });

      map.addLayer({ id: 'track-casing', source: 'sector-1', type: 'line', paint: { 'line-width': 8, 'line-color': '#09090b' } });
      map.addLayer({ id: 's1-line', source: 'sector-1', type: 'line', paint: { 'line-width': 5, 'line-color': '#FF3030' } });
      map.addLayer({ id: 's2-line', source: 'sector-2', type: 'line', paint: { 'line-width': 5, 'line-color': '#00D9FF' } });
      map.addLayer({ id: 's3-line', source: 'sector-3', type: 'line', paint: { 'line-width': 5, 'line-color': '#F59E0B' } });

      const initPos = interpolateLngLat(coords, engine.progress);
      map.addSource('live-car', {
        type: 'geojson',
        data: { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: initPos } },
      });
      map.addLayer({
        id: 'live-car-dot',
        source: 'live-car',
        type: 'circle',
        paint: {
          'circle-radius': 8,
          'circle-color': '#ffffff',
          'circle-stroke-width': 3,
          'circle-stroke-color': '#FF3030',
        },
      });

      let lastTime = performance.now();
      let uiTimer = 0;
      const tick = (now: number) => {
        const dt = Math.max(0, Math.min(0.05, (now - lastTime) / 1000));
        lastTime = now;
        if (!paused && setup && dt > 0) {
          engine.step(dt * simSpeed, setup);
          uiTimer += dt;
          if (uiTimer >= 0.25 && onTelemetryTick) {
            uiTimer = 0;
            onTelemetryTick();
          }
        }
        const pos = interpolateLngLat(coords, engine.progress);
        const src = map.getSource('live-car') as maplibre.GeoJSONSource | undefined;
        if (src) {
          src.setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: pos } });
        }
        if (hudRef.current) {
          hudRef.current.textContent = `${Math.round(engine.speedMs * 3.6)} km/h • G${engine.gear} • S${engine.currentSector} • Lap ${engine.currentLap}`;
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    });

    return () => {
      cancelAnimationFrame(raf);
      map.remove();
    };
  }, [mode, coords, engine, paused, simSpeed, setup, onTelemetryTick]);

  if (mode === 'full') {
    return (
      <div className="relative w-full h-full">
        <div ref={mapContainerRef} className="w-full h-full" />
        <div className="absolute bottom-3 left-3 z-10 bg-zinc-950/90 backdrop-blur-md border border-zinc-800 rounded-lg px-3 py-2 text-xs space-y-1">
          <div className="font-semibold text-white">
            {feature?.properties?.Name} ({feature?.properties?.Location})
          </div>
          <div ref={hudRef} className="font-mono-tech text-[#00D9FF]">
            {Math.round(engine.speedMs * 3.6)} km/h • G{engine.gear} • S{engine.currentSector} • Lap {engine.currentLap}
          </div>
          <div className="flex items-center gap-3 text-[10px] text-zinc-400">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#FF3030]" />S1</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#00D9FF]" />S2</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-[#F59E0B]" />S3</span>
            <span>f1-circuits-master • OpenFreeMap</span>
          </div>
        </div>
      </div>
    );
  }

  if (!svgData) return null;

  return (
    <div className="absolute bottom-3 left-3 z-10 bg-zinc-950/88 backdrop-blur-md border border-zinc-800 rounded-xl p-2 shadow-xl pointer-events-none">
      <div className="text-[10px] font-semibold text-zinc-300 uppercase tracking-wider mb-1 px-1">
        {feature?.properties?.Location || 'Circuit'} Map
      </div>
      <svg width={180} height={180} viewBox="0 0 180 180" className="block">
        <path d={svgData.s1Path} fill="none" stroke="#FF3030" strokeWidth={3.5} strokeLinecap="round" />
        <path d={svgData.s2Path} fill="none" stroke="#00D9FF" strokeWidth={3.5} strokeLinecap="round" />
        <path d={svgData.s3Path} fill="none" stroke="#F59E0B" strokeWidth={3.5} strokeLinecap="round" />
        <circle cx={svgData.startPt[0]} cy={svgData.startPt[1]} r={3.5} fill="#22c55e" />
        <circle ref={dotRef} cx={svgData.startPt[0]} cy={svgData.startPt[1]} r={5} fill="#ffffff" stroke="#FF3030" strokeWidth={2.5} />
      </svg>
    </div>
  );
};
