import * as THREE from 'three';

export interface TrackSample {
  t: number; // 0..1
  position: THREE.Vector3;
  tangent: THREE.Vector3;
  right: THREE.Vector3;
  curvature: number; // 1/R in meters^-1
  signedCurvature: number; // positive toward the track's right vector
  sector: 1 | 2 | 3;
}

export interface GeoJsonCircuitFeature {
  type: 'Feature';
  properties: {
    id: string;
    Location: string;
    Name: string;
    opened?: number;
    firstgp?: number;
    length: number;
    altitude?: number;
  };
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
}

export const TRACK_SAMPLES_COUNT = 1440;
const SCENE_METERS_PER_UNIT = 4.85; // 1 scene unit = 4.85m so 5km track fits ~1030 units cleanly

// Default fallback control points before GeoJSON loads
const FALLBACK_CONTROL_POINTS: [number, number, number][] = [
  [0, 0, 95],
  [70, 0.2, 95],
  [120, 0.8, 82],
  [132, 1.8, 36],
  [92, 2.4, 6],
  [112, 3.0, -35],
  [78, 2.2, -78],
  [38, 1.4, -85],
  [18, 0.8, -42],
  [-38, 0.3, -62],
  [-105, 0.5, -55],
  [-128, 1.2, -10],
  [-104, 1.0, 38],
  [-68, 0.4, 48],
  [-60, 0.1, 86],
];

let activeTrackLengthMeters = 4850;
let activeTrackName = 'Apex Valley (Fallback)';
let activeTrackId = 'fallback';
let activeSamples: TrackSample[] = buildSamplesFromPoints(
  FALLBACK_CONTROL_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  4850
);

function buildSamplesFromPoints(points: THREE.Vector3[], lengthMeters: number): TrackSample[] {
  const curve = new THREE.CatmullRomCurve3(points, true, 'catmullrom', 0.4);
  const samples: TrackSample[] = [];
  const up = new THREE.Vector3(0, 1, 0);

  for (let i = 0; i < TRACK_SAMPLES_COUNT; i++) {
    const t = i / TRACK_SAMPLES_COUNT;
    const position = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, up).normalize();

    const dt = 0.008;
    const tPrev = (t - dt + 1) % 1;
    const tNext = (t + dt) % 1;
    const tanPrev = curve.getTangentAt(tPrev).normalize();
    const tanNext = curve.getTangentAt(tNext).normalize();
    const dTan = tanNext.clone().sub(tanPrev);
    const arcMeters = 2 * dt * lengthMeters;
    const curvature = dTan.length() / Math.max(1, arcMeters);

    const sector: 1 | 2 | 3 = t < 0.34 ? 1 : t < 0.68 ? 2 : 3;
    samples.push({ t, position, tangent, right, curvature,
      signedCurvature: dTan.dot(right) / Math.max(1, arcMeters), sector });
  }

  // Smooth curvature with a 7-point circular filter to prevent GeoJSON vertex jitter in corners
  const rawCurv = samples.map((s) => s.curvature);
  const rawSigned = samples.map((s) => s.signedCurvature);
  for (let i = 0; i < TRACK_SAMPLES_COUNT; i++) {
    let sum = 0;
    let signed = 0;
    for (let k = -3; k <= 3; k++) {
      sum += rawCurv[(i + k + TRACK_SAMPLES_COUNT) % TRACK_SAMPLES_COUNT];
      signed += rawSigned[(i + k + TRACK_SAMPLES_COUNT) % TRACK_SAMPLES_COUNT];
    }
    samples[i].curvature = sum / 7;
    samples[i].signedCurvature = signed / 7;
  }

  return samples;
}

export function setActiveTrackFromGeoJson(feature: GeoJsonCircuitFeature): TrackSample[] {
  const coords = feature.geometry?.coordinates ?? [];
  if (coords.length < 4) return activeSamples;

  // Equirectangular projection centered on circuit centroid
  let sumLng = 0;
  let sumLat = 0;
  for (const [lng, lat] of coords) {
    sumLng += lng;
    sumLat += lat;
  }
  const lng0 = sumLng / coords.length;
  const lat0 = sumLat / coords.length;
  const cosLat = Math.cos((lat0 * Math.PI) / 180);
  const metersPerDegLat = 111320;
  const metersPerDegLng = 111320 * cosLat;

  // Downsample dense GeoJSON slightly if > 160 pts so CatmullRom stays smooth
  const step = Math.max(1, Math.floor(coords.length / 120));
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < coords.length; i += step) {
    const [lng, lat] = coords[i];
    const xMeters = (lng - lng0) * metersPerDegLng;
    const zMeters = -(lat - lat0) * metersPerDegLat;
    pts.push(new THREE.Vector3(xMeters / SCENE_METERS_PER_UNIT, 0, zMeters / SCENE_METERS_PER_UNIT));
  }

  const lengthMeters = Math.max(2000, Number(feature.properties?.length || 5000));
  activeTrackLengthMeters = lengthMeters;
  activeTrackName = feature.properties?.Name || feature.properties?.Location || feature.properties?.id;
  activeTrackId = feature.properties?.id || 'custom';
  activeSamples = buildSamplesFromPoints(pts, lengthMeters);
  return activeSamples;
}

export function getActiveTrackLengthMeters(): number {
  return activeTrackLengthMeters;
}

export function getActiveTrackMeta(): { id: string; name: string; lengthMeters: number } {
  return { id: activeTrackId, name: activeTrackName, lengthMeters: activeTrackLengthMeters };
}

export function getActiveTrackSamples(): TrackSample[] {
  return activeSamples;
}

export function sampleTrackAt(progress: number): TrackSample {
  const norm = ((progress % 1) + 1) % 1;
  const idx = Math.floor(norm * TRACK_SAMPLES_COUNT) % TRACK_SAMPLES_COUNT;
  return activeSamples[idx];
}

export function interpolateTrackPosition(
  progress: number,
  outPos: THREE.Vector3,
  outTangent: THREE.Vector3
): void {
  const norm = ((progress % 1) + 1) % 1;
  const exact = norm * TRACK_SAMPLES_COUNT;
  const i0 = Math.floor(exact) % TRACK_SAMPLES_COUNT;
  const i1 = (i0 + 1) % TRACK_SAMPLES_COUNT;
  const alpha = exact - Math.floor(exact);

  outPos.lerpVectors(activeSamples[i0].position, activeSamples[i1].position, alpha);
  outTangent.lerpVectors(activeSamples[i0].tangent, activeSamples[i1].tangent, alpha).normalize();
}
