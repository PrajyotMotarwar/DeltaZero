import React, { useEffect, useMemo, useState } from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity, Filter, GitCompare, Globe, Info, Map, Zap } from 'lucide-react';
import type { GeoJsonCircuitFeature } from '../sim/track';
import {
  F1_CIRCUITS,
  F1_TEAMS,
  generateQualifyingComparison,
  generateTyreDegradationData,
  type F1Circuit,
  type F1Team,
} from '../data/f1Catalog';

type LabTab = 'circuit-map' | 'tyre-deg' | 'telemetry-cmp' | 'all-tracks';

function buildGeoJsonSvgPaths(coords: [number, number][], size = 120, pad = 10) {
  if (!coords || coords.length < 4) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [lng, lat] of coords) {
    if (lng < minX) minX = lng;
    if (lng > maxX) maxX = lng;
    if (lat < minY) minY = lat;
    if (lat > maxY) maxY = lat;
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  const inner = size - pad * 2;
  const scale = Math.min(inner / spanX, inner / spanY);
  const offX = pad + (inner - spanX * scale) / 2;
  const offY = pad + (inner - spanY * scale) / 2;
  const pts: [number, number][] = coords.map(([lng, lat]) => [
    offX + (lng - minX) * scale,
    offY + (maxY - lat) * scale,
  ]);
  const n = pts.length;
  const s1 = Math.floor(n * 0.34);
  const s2 = Math.floor(n * 0.68);
  const toPath = (arr: [number, number][]) =>
    arr.map((p, i) => `${i === 0 ? 'M' : 'L'}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
  return {
    s1: toPath(pts.slice(0, s1 + 1)),
    s2: toPath(pts.slice(s1, s2 + 1)),
    s3: toPath([...pts.slice(s2), pts[0]]),
    start: pts[0],
  };
}

interface F1DataLabViewProps {
  selectedCircuitId: F1Circuit['id'];
  selectedTeamId: string;
  selectedDriverCode: string;
  onSelectCircuit: (id: F1Circuit['id']) => void;
  onSelectTeamDriver: (teamId: string, driverCode: string) => void;
}

function speedToColor(speed: number, minSpd: number, maxSpd: number): string {
  const t = Math.max(0, Math.min(1, (speed - minSpd) / Math.max(1, maxSpd - minSpd)));
  if (t < 0.33) {
    // Blue -> Cyan
    const k = t / 0.33;
    const r = Math.round(56 * (1 - k) + 34 * k);
    const g = Math.round(130 * (1 - k) + 211 * k);
    const b = Math.round(246 * (1 - k) + 238 * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  if (t < 0.68) {
    // Cyan -> Amber
    const k = (t - 0.33) / 0.35;
    const r = Math.round(34 * (1 - k) + 245 * k);
    const g = Math.round(211 * (1 - k) + 158 * k);
    const b = Math.round(238 * (1 - k) + 11 * k);
    return `rgb(${r}, ${g}, ${b})`;
  }
  // Amber -> Red
  const k = (t - 0.68) / 0.32;
  const r = Math.round(245 * (1 - k) + 239 * k);
  const g = Math.round(158 * (1 - k) + 68 * k);
  const b = Math.round(11 * (1 - k) + 68 * k);
  return `rgb(${r}, ${g}, ${b})`;
}

export const F1DataLabView: React.FC<F1DataLabViewProps> = ({
  selectedCircuitId,
  selectedTeamId,
  selectedDriverCode,
  onSelectCircuit,
  onSelectTeamDriver,
}) => {
  const [activeTab, setActiveTab] = useState<LabTab>('circuit-map');
  const [excludeOutliers, setExcludeOutliers] = useState(true);
  const [driverBTeamId, setDriverBTeamId] = useState(
    selectedDriverCode === 'LEC' ? 'redbull' : 'ferrari'
  );
  const [driverBCode, setDriverBCode] = useState(
    selectedDriverCode === 'LEC' ? 'VER' : 'LEC'
  );
  const [hoveredMarker, setHoveredMarker] = useState<string | null>(null);
  const [geoTracks, setGeoTracks] = useState<GeoJsonCircuitFeature[]>([]);
  const [trackFilter, setTrackFilter] = useState('');

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        let res = await fetch('/api/v1/history/tracks');
        if (!res.ok) res = await fetch('/assets/tracks/tracks.json');
        if (!res.ok) return;
        const list = (await res.json()) as GeoJsonCircuitFeature[];
        if (mounted && Array.isArray(list)) {
          setGeoTracks([...list].sort((a, b) => (a.properties?.Name || '').localeCompare(b.properties?.Name || '')));
        }
      } catch {
        // ignore
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  const filteredGeoTracks = useMemo(() => {
    const q = trackFilter.trim().toLowerCase();
    if (!q) return geoTracks;
    return geoTracks.filter(
      (t) =>
        t.properties?.Name?.toLowerCase().includes(q) ||
        t.properties?.Location?.toLowerCase().includes(q) ||
        t.properties?.id?.toLowerCase().includes(q)
    );
  }, [geoTracks, trackFilter]);

  const circuit = useMemo(
    () => F1_CIRCUITS.find((c) => c.id === selectedCircuitId) ?? F1_CIRCUITS[0],
    [selectedCircuitId]
  );

  const teamA: F1Team = useMemo(
    () => F1_TEAMS.find((t) => t.id === selectedTeamId) ?? F1_TEAMS[0],
    [selectedTeamId]
  );

  const teamB: F1Team = useMemo(
    () => F1_TEAMS.find((t) => t.id === driverBTeamId) ?? F1_TEAMS[1],
    [driverBTeamId]
  );

  const lapSamples = useMemo(
    () =>
      generateQualifyingComparison(
        circuit,
        teamA,
        selectedDriverCode,
        teamB,
        driverBCode
      ),
    [circuit, teamA, selectedDriverCode, teamB, driverBCode]
  );

  const stintLaps = useMemo(
    () => generateTyreDegradationData(circuit, teamA, selectedDriverCode),
    [circuit, teamA, selectedDriverCode]
  );

  const filteredStintLaps = useMemo(
    () => (excludeOutliers ? stintLaps.filter((l) => !l.isOutlier) : stintLaps),
    [stintLaps, excludeOutliers]
  );

  const softPoints = useMemo(
    () => filteredStintLaps.filter((l) => l.compound === 'soft'),
    [filteredStintLaps]
  );
  const mediumPoints = useMemo(
    () => filteredStintLaps.filter((l) => l.compound === 'medium'),
    [filteredStintLaps]
  );
  const hardPoints = useMemo(
    () => filteredStintLaps.filter((l) => l.compound === 'hard'),
    [filteredStintLaps]
  );

  const speeds = lapSamples.map((s) => s.speedA);
  const maxSpeed = Math.max(...speeds);
  const minSpeed = Math.min(...speeds);
  const fullThrottlePct = Math.round(
    (lapSamples.filter((s) => s.throttleA >= 95).length / lapSamples.length) * 100
  );
  const finalDelta = lapSamples[lapSamples.length - 1]?.deltaSec ?? 0;

  return (
    <div className="flex flex-col h-full bg-[#0e1015] border border-zinc-800/90 rounded-xl p-3 overflow-y-auto space-y-2.5">
      {/* Top Controls: Circuit, Driver A, Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/85 border border-zinc-800 rounded-xl p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* Circuit Selector */}
          <select
            aria-label="Select F1 Circuit"
            value={circuit.id}
            onChange={(e) => onSelectCircuit(e.target.value as F1Circuit['id'])}
            className="bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-100 outline-none cursor-pointer"
          >
            {F1_CIRCUITS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.lengthKm} km)
              </option>
            ))}
          </select>

          {/* Driver A Selector */}
          <select
            aria-label="Select Primary Driver"
            value={`${teamA.id}:${selectedDriverCode}`}
            onChange={(e) => {
              const [tId, dCode] = e.target.value.split(':');
              onSelectTeamDriver(tId, dCode);
            }}
            className="bg-zinc-900 border border-zinc-700 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-zinc-100 outline-none cursor-pointer"
          >
            {F1_TEAMS.map((t) =>
              t.drivers.map((d) => (
                <option key={`${t.id}:${d.code}`} value={`${t.id}:${d.code}`}>
                  {d.code} — {d.name} ({t.shortName} {t.chassis})
                </option>
              ))
            )}
          </select>

          <span className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] text-zinc-400">
            Demo · synthetic telemetry
          </span>
        </div>

        {/* 3 Project Sub-Tabs */}
        <div className="flex items-center gap-1 bg-zinc-900 border border-zinc-800 p-1 rounded-lg">
          {(
            [
              ['circuit-map', '1. Circuit & Speed', Map],
              ['tyre-deg', '2. Tyre Degradation', Activity],
              ['telemetry-cmp', '3. Telemetry Compare', GitCompare],
              ['all-tracks', `4. All F1 Tracks (${geoTracks.length || 40})`, Globe],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              onClick={() => setActiveTab(id)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                activeTab === id
                  ? 'bg-red-600 text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: CIRCUIT MAPPING & SPEED VISUALISATION */}
      {activeTab === 'circuit-map' && (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-2.5 min-h-[280px]">
          <div className="relative bg-zinc-950/90 border border-zinc-800 rounded-xl p-3 flex flex-col">
            <div className="flex items-center justify-between mb-1">
              <div>
                <h3 className="text-xs font-bold text-white">
                  {circuit.name} — Speed Trace Map ({selectedDriverCode})
                </h3>
                <p className="text-[11px] text-zinc-400">
                  Color-coded qualifying lap coordinates • Slow corners (blue) to Vmax straights (red)
                </p>
              </div>
              <div className="flex items-center gap-3 text-[10px] text-zinc-300">
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" /> High Speed
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 border border-white inline-block" /> Braking Zone
                </span>
              </div>
            </div>

            <div className="flex-1 flex items-center justify-center min-h-[210px]">
              <svg viewBox="-125 -95 265 190" className="w-full h-full max-h-[280px]">
                {/* Color-coded speed segments */}
                {lapSamples.map((pt, idx) => {
                  const next = lapSamples[(idx + 1) % lapSamples.length];
                  const col = speedToColor(pt.speedA, minSpeed, maxSpeed);
                  return (
                    <line
                      key={idx}
                      x1={pt.x}
                      y1={pt.y}
                      x2={next.x}
                      y2={next.y}
                      stroke={col}
                      strokeWidth={4.5}
                      strokeLinecap="round"
                    />
                  );
                })}

                {/* Start/Finish Line */}
                <circle
                  cx={lapSamples[0].x}
                  cy={lapSamples[0].y}
                  r={3.5}
                  fill="#ffffff"
                  stroke="#09090b"
                  strokeWidth={1.2}
                />

                {/* High-Speed & Braking Zone Markers */}
                {circuit.markers.map((m, idx) => {
                  const sIdx = Math.floor(m.progress * lapSamples.length) % lapSamples.length;
                  const pt = lapSamples[sIdx];
                  const isBrake = m.type === 'braking';
                  return (
                    <g
                      key={idx}
                      className="cursor-pointer"
                      onMouseEnter={() => setHoveredMarker(`${m.label} (${pt.speedA} km/h)`)}
                      onMouseLeave={() => setHoveredMarker(null)}
                    >
                      <circle
                        cx={pt.x}
                        cy={pt.y}
                        r={4.2}
                        fill={isBrake ? '#ef4444' : '#10b981'}
                        stroke="#ffffff"
                        strokeWidth={1.2}
                      />
                      <text
                        x={pt.x + 5.5}
                        y={pt.y - 3}
                        fill="#e4e4e7"
                        fontSize="5.2"
                        fontWeight="600"
                      >
                        {m.label.split('(')[0].trim()}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>

            {hoveredMarker && (
              <div className="absolute bottom-3 left-3 bg-zinc-900/95 border border-zinc-700 rounded-lg px-2.5 py-1 text-xs text-white">
                {hoveredMarker}
              </div>
            )}
          </div>

          {/* Right Summary Card */}
          <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-3 space-y-2.5 flex flex-col justify-between">
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Lap Speed Profile
              </div>
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg p-2.5">
                <span className="text-[10px] text-zinc-400 block">Top Speed (Vmax)</span>
                <span className="font-mono-tech text-lg font-bold text-red-400">
                  {maxSpeed} km/h
                </span>
              </div>
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg p-2.5">
                <span className="text-[10px] text-zinc-400 block">Min Corner Speed</span>
                <span className="font-mono-tech text-lg font-bold text-sky-400">
                  {minSpeed} km/h
                </span>
              </div>
              <div className="bg-zinc-900/80 border border-zinc-800 rounded-lg p-2.5">
                <span className="text-[10px] text-zinc-400 block">Full Throttle</span>
                <span className="font-mono-tech text-lg font-bold text-emerald-400">
                  {fullThrottlePct}% of lap
                </span>
              </div>
            </div>

            <div className="bg-zinc-900/70 border border-zinc-800 rounded-lg p-2.5 text-[11px] text-zinc-300 leading-snug">
              <span className="font-semibold text-white block mb-0.5">
                {teamA.shortName} {teamA.chassis}
              </span>
              {circuit.id === 'monza'
                ? 'Monza rewards low-drag wings—over 70% of the lap is flat-out.'
                : 'High-speed sweepers and heavy braking zones demand balanced aero.'}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: TYRE DEGRADATION ANALYSIS */}
      {activeTab === 'tyre-deg' && (
        <div className="flex-1 flex flex-col gap-2.5 min-h-[280px]">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3 py-2">
            <div className="flex items-center gap-2 text-xs">
              <Info className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-zinc-300">
                Slower laps don’t always mean tyre wear—pit in/out laps, Lap 1 traffic, and fuel load also skew pace.
              </span>
            </div>
            <button
              onClick={() => setExcludeOutliers((v) => !v)}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                excludeOutliers
                  ? 'bg-emerald-950/50 border-emerald-600/70 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-700 text-zinc-300'
              }`}
            >
              <Filter className="w-3.5 h-3.5" />
              {excludeOutliers ? 'Outliers Cleaned (Pit/Traffic Hidden)' : 'Showing Raw Uncleaned Laps'}
            </button>
          </div>

          <div className="flex-1 grid grid-cols-1 lg:grid-cols-[1fr_230px] gap-2.5 min-h-[220px]">
            <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-3 flex flex-col">
              <span className="text-xs font-semibold text-zinc-200 mb-1">
                Lap Time (s) vs. Tyre Age (Laps on Set) — {selectedDriverCode} at {circuit.name}
              </span>
              <div className="flex-1 min-h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ScatterChart margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
                    <XAxis
                      type="number"
                      dataKey="tyreAge"
                      name="Tyre Age"
                      unit=" L"
                      tick={{ fontSize: 10, fill: '#71717a' }}
                    />
                    <YAxis
                      type="number"
                      dataKey="lapTimeSec"
                      name="Lap Time"
                      unit="s"
                      domain={['auto', 'auto']}
                      tick={{ fontSize: 10, fill: '#71717a' }}
                    />
                    <Tooltip
                      cursor={{ strokeDasharray: '3 3' }}
                      contentStyle={{
                        backgroundColor: '#09090b',
                        border: '1px solid #27272a',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '11px' }} />
                    <Scatter name="Soft" data={softPoints} fill="#ef4444" isAnimationActive={false} />
                    <Scatter name="Medium" data={mediumPoints} fill="#eab308" isAnimationActive={false} />
                    <Scatter name="Hard" data={hardPoints} fill="#e4e4e7" isAnimationActive={false} />
                  </ScatterChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Compound Degradation Summary */}
            <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-3 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Stint Degradation Rates
              </div>
              {[
                { name: 'Soft (Stint 1)', rate: '+0.115 s/lap', color: 'text-red-400', desc: 'Fastest peak grip, steepest drop-off.' },
                { name: 'Medium (Stint 2)', rate: '+0.068 s/lap', color: 'text-amber-400', desc: 'Balanced pace & thermal stability.' },
                { name: 'Hard (Stint 3)', rate: '+0.038 s/lap', color: 'text-zinc-200', desc: 'Slowest initial grip, minimal wear.' },
              ].map((c) => (
                <div key={c.name} className="bg-zinc-900/80 border border-zinc-800 rounded-lg p-2">
                  <div className="flex justify-between text-xs font-semibold">
                    <span className="text-zinc-200">{c.name}</span>
                    <span className={`font-mono-tech ${c.color}`}>{c.rate}</span>
                  </div>
                  <p className="text-[10px] text-zinc-400 mt-0.5">{c.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: TELEMETRY COMPARISON (DRIVER A vs DRIVER B) */}
      {activeTab === 'telemetry-cmp' && (
        <div className="flex-1 flex flex-col gap-2.5 min-h-[280px]">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/90 border border-zinc-800 rounded-xl px-3 py-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-red-400">
                Driver A: {selectedDriverCode} ({teamA.shortName})
              </span>
              <span className="text-zinc-500">vs.</span>
              <select
                aria-label="Select Comparison Driver B"
                value={`${teamB.id}:${driverBCode}`}
                onChange={(e) => {
                  const [tId, dCode] = e.target.value.split(':');
                  setDriverBTeamId(tId);
                  setDriverBCode(dCode);
                }}
                className="bg-zinc-900 border border-zinc-700 rounded-lg px-2 py-1 text-xs font-semibold text-sky-400 outline-none cursor-pointer"
              >
                {F1_TEAMS.map((t) =>
                  t.drivers.map((d) => (
                    <option key={`${t.id}:${d.code}`} value={`${t.id}:${d.code}`}>
                      Driver B: {d.code} ({t.shortName} {t.chassis})
                    </option>
                  ))
                )}
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-xs font-mono-tech">
              <Zap className="w-3.5 h-3.5 text-red-400" />
              <span className="text-zinc-400">Lap Delta:</span>
              <span
                className={`font-bold ${
                  finalDelta > 0 ? 'text-emerald-400' : finalDelta < 0 ? 'text-sky-400' : 'text-zinc-200'
                }`}
              >
                {finalDelta > 0
                  ? `${selectedDriverCode} faster by ${finalDelta.toFixed(3)}s`
                  : finalDelta < 0
                    ? `${driverBCode} faster by ${Math.abs(finalDelta).toFixed(3)}s`
                    : 'Dead even'}
              </span>
            </div>
          </div>

          <div className="flex-1 grid grid-cols-1 lg:grid-cols-2 gap-2.5 min-h-[220px]">
            {/* Speed vs Distance */}
            <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-2.5 flex flex-col">
              <span className="text-[11px] font-semibold text-zinc-300 mb-1">
                Speed vs. Distance (km/h)
              </span>
              <div className="flex-1 min-h-[160px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={lapSamples} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
                    <XAxis
                      dataKey="distanceM"
                      tick={{ fontSize: 10, fill: '#71717a' }}
                      tickFormatter={(v) => `${(v / 1000).toFixed(1)}k`}
                    />
                    <YAxis domain={[60, 355]} tick={{ fontSize: 10, fill: '#71717a' }} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#09090b',
                        border: '1px solid #27272a',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '10px' }} />
                    <Line
                      type="monotone"
                      dataKey="speedA"
                      name={`${selectedDriverCode} (km/h)`}
                      stroke="#ef4444"
                      strokeWidth={1.8}
                      dot={false}
                      isAnimationActive={false}
                    />
                    <Line
                      type="monotone"
                      dataKey="speedB"
                      name={`${driverBCode} (km/h)`}
                      stroke="#38bdf8"
                      strokeWidth={1.8}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Time Delta vs Distance */}
            <div className="bg-zinc-950/90 border border-zinc-800 rounded-xl p-2.5 flex flex-col">
              <span className="text-[11px] font-semibold text-zinc-300 mb-1">
                Cumulative Time Delta (+s = {selectedDriverCode} ahead of {driverBCode})
              </span>
              <div className="flex-1 min-h-[160px]">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={lapSamples} margin={{ top: 4, right: 8, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#22252e" />
                    <XAxis
                      dataKey="distanceM"
                      tick={{ fontSize: 10, fill: '#71717a' }}
                      tickFormatter={(v) => `${(v / 1000).toFixed(1)}k`}
                    />
                    <YAxis tick={{ fontSize: 10, fill: '#71717a' }} />
                    <ReferenceLine y={0} stroke="#52525b" strokeDasharray="3 3" />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#09090b',
                        border: '1px solid #27272a',
                        borderRadius: '8px',
                        fontSize: '11px',
                      }}
                    />
                    <Line
                      type="monotone"
                      dataKey="deltaSec"
                      name="Delta (s)"
                      stroke="#22c55e"
                      strokeWidth={2}
                      dot={false}
                      isAnimationActive={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: ALL 40 REAL F1 CIRCUITS FROM f1-circuits-master */}
      {activeTab === 'all-tracks' && (
        <div className="flex-1 flex flex-col gap-3 min-h-0">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-zinc-950/85 border border-zinc-800 rounded-xl p-2.5">
            <div>
              <h3 className="text-xs font-bold text-white">
                Official F1 GeoJSON Circuits ({filteredGeoTracks.length} / {geoTracks.length})
              </h3>
              <p className="text-[11px] text-zinc-400">
                Source: F1/f1-circuits-master.zip • Sector 1 (Red), Sector 2 (Cyan), Sector 3 (Amber)
              </p>
            </div>
            <input
              type="text"
              value={trackFilter}
              onChange={(e) => setTrackFilter(e.target.value)}
              placeholder="Search circuit or country..."
              className="bg-zinc-900 border border-zinc-700 rounded-lg px-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-[#00D9FF] w-56"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 overflow-y-auto pr-1">
            {filteredGeoTracks.map((t) => {
              const paths = buildGeoJsonSvgPaths(t.geometry.coordinates, 120, 10);
              return (
                <div
                  key={t.properties.id}
                  className="bg-zinc-950/90 border border-zinc-800 hover:border-zinc-600 rounded-xl p-3 flex flex-col justify-between gap-2 transition-colors"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold text-white truncate" title={t.properties.Name}>
                        {t.properties.Name}
                      </h4>
                      <p className="text-[11px] text-zinc-400 truncate">{t.properties.Location}</p>
                    </div>
                    <span className="text-[10px] font-mono-tech px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[#00D9FF] shrink-0">
                      {(t.properties.length / 1000).toFixed(2)} km
                    </span>
                  </div>

                  {paths && (
                    <div className="flex items-center justify-center bg-zinc-900/50 rounded-lg py-1">
                      <svg width={120} height={120} viewBox="0 0 120 120">
                        <path d={paths.s1} fill="none" stroke="#FF3030" strokeWidth={2.8} strokeLinecap="round" />
                        <path d={paths.s2} fill="none" stroke="#00D9FF" strokeWidth={2.8} strokeLinecap="round" />
                        <path d={paths.s3} fill="none" stroke="#F59E0B" strokeWidth={2.8} strokeLinecap="round" />
                        <circle cx={paths.start[0]} cy={paths.start[1]} r={3} fill="#22c55e" />
                      </svg>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-[10px] text-zinc-500 font-mono-tech">
                    <span>First GP: {t.properties.firstgp ?? 'N/A'}</span>
                    <span>Alt: {t.properties.altitude ?? 0} m</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
