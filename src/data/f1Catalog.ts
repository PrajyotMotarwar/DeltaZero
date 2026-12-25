import type { TireCompound } from '../types/sim';

export interface F1Team {
  id: string;
  name: string;
  shortName: string;
  chassis: string;
  primaryColor: string;
  accentColor: string;
  powerBias: number; // straight-line speed factor
  aeroBias: number; // cornering speed factor
  drivers: { code: string; name: string; number: number; paceOffset: number }[];
}

export const F1_TEAMS: F1Team[] = [
  {
    id: 'redbull',
    name: 'Oracle Red Bull Racing',
    shortName: 'Red Bull',
    chassis: 'RB20',
    primaryColor: '#1e2b4d',
    accentColor: '#eab308',
    powerBias: 1.012,
    aeroBias: 1.014,
    drivers: [
      { code: 'VER', name: 'Max Verstappen', number: 1, paceOffset: -0.18 },
      { code: 'PER', name: 'Sergio Pérez', number: 11, paceOffset: 0.14 },
    ],
  },
  {
    id: 'ferrari',
    name: 'Scuderia Ferrari',
    shortName: 'Ferrari',
    chassis: 'SF-24',
    primaryColor: '#c80025',
    accentColor: '#facc15',
    powerBias: 1.015,
    aeroBias: 1.008,
    drivers: [
      { code: 'LEC', name: 'Charles Leclerc', number: 16, paceOffset: -0.14 },
      { code: 'SAI', name: 'Carlos Sainz', number: 55, paceOffset: -0.04 },
    ],
  },
  {
    id: 'mclaren',
    name: 'McLaren Formula 1 Team',
    shortName: 'McLaren',
    chassis: 'MCL38',
    primaryColor: '#f97316',
    accentColor: '#18181b',
    powerBias: 1.008,
    aeroBias: 1.016,
    drivers: [
      { code: 'NOR', name: 'Lando Norris', number: 4, paceOffset: -0.16 },
      { code: 'PIA', name: 'Oscar Piastri', number: 81, paceOffset: -0.05 },
    ],
  },
  {
    id: 'mercedes',
    name: 'Mercedes-AMG Petronas',
    shortName: 'Mercedes',
    chassis: 'W15',
    primaryColor: '#181b20',
    accentColor: '#2dd4bf',
    powerBias: 1.006,
    aeroBias: 1.009,
    drivers: [
      { code: 'HAM', name: 'Lewis Hamilton', number: 44, paceOffset: -0.11 },
      { code: 'RUS', name: 'George Russell', number: 63, paceOffset: -0.09 },
    ],
  },
  {
    id: 'aston',
    name: 'Aston Martin Aramco',
    shortName: 'Aston Martin',
    chassis: 'AMR24',
    primaryColor: '#0f4c3a',
    accentColor: '#bef264',
    powerBias: 0.996,
    aeroBias: 1.002,
    drivers: [
      { code: 'ALO', name: 'Fernando Alonso', number: 14, paceOffset: -0.06 },
      { code: 'STR', name: 'Lance Stroll', number: 18, paceOffset: 0.22 },
    ],
  },
];

export interface CircuitZoneMarker {
  progress: number; // 0..1
  label: string;
  type: 'high-speed' | 'braking';
}

export interface F1Circuit {
  id: 'monza' | 'spa' | 'silverstone' | 'suzuka';
  name: string;
  country: string;
  lengthKm: number;
  laps: number;
  baseLapSec: number;
  /** Normalized 2D track outline coordinates [x, y] in -100..100 */
  waypoints: [number, number][];
  markers: CircuitZoneMarker[];
}

export const F1_CIRCUITS: F1Circuit[] = [
  {
    id: 'monza',
    name: 'Autodromo Nazionale Monza',
    country: 'Italy',
    lengthKm: 5.793,
    laps: 53,
    baseLapSec: 79.8,
    waypoints: [
      [-65, 65],
      [45, 65],   // Main straight
      [62, 62],   // Turn 1-2 Rettifilo chicane
      [68, 52],
      [82, 18],   // Curva Grande
      [78, -12],  // Roggia chicane
      [62, -22],
      [56, -54],  // Lesmo 1
      [30, -68],  // Lesmo 2
      [-12, -52], // Serraglio
      [-32, -58], // Ascari chicane
      [-48, -44],
      [-76, -34], // Back straight to Parabolica
      [-88, 12],  // Parabolica entry
      [-82, 54],  // Parabolica exit
    ],
    markers: [
      { progress: 0.10, label: 'Main Straight (345+ km/h)', type: 'high-speed' },
      { progress: 0.17, label: 'Prima Variante (Heavy Braking)', type: 'braking' },
      { progress: 0.34, label: 'Variante della Roggia', type: 'braking' },
      { progress: 0.65, label: 'Variante Ascari', type: 'braking' },
      { progress: 0.78, label: 'Back Straight (338 km/h)', type: 'high-speed' },
      { progress: 0.87, label: 'Curva Alboreto (Parabolica)', type: 'braking' },
    ],
  },
  {
    id: 'spa',
    name: 'Circuit de Spa-Francorchamps',
    country: 'Belgium',
    lengthKm: 7.004,
    laps: 44,
    baseLapSec: 103.5,
    waypoints: [
      [-78, 42],
      [-92, 58],  // La Source hairpin
      [-68, 22],  // Eau Rouge / Raidillon
      [-15, -24], // Kemmel Straight
      [25, -52],  // Les Combes
      [48, -42],  // Malmedy
      [72, -62],  // Bruxelles
      [88, -28],  // Pouhon
      [64, 4],    // Fagnes
      [44, 24],   // Stavelot
      [-5, 36],   // Blanchimont
      [-52, 46],  // Bus Stop chicane
    ],
    markers: [
      { progress: 0.10, label: 'La Source Hairpin', type: 'braking' },
      { progress: 0.25, label: 'Kemmel Straight (335 km/h)', type: 'high-speed' },
      { progress: 0.34, label: 'Les Combes Braking', type: 'braking' },
      { progress: 0.60, label: 'Pouhon Double-Left', type: 'high-speed' },
      { progress: 0.82, label: 'Blanchimont Flat-Out', type: 'high-speed' },
      { progress: 0.91, label: 'Bus Stop Chicane', type: 'braking' },
    ],
  },
  {
    id: 'silverstone',
    name: 'Silverstone Circuit',
    country: 'United Kingdom',
    lengthKm: 5.891,
    laps: 52,
    baseLapSec: 86.2,
    waypoints: [
      [-52, 68],
      [-10, 74],  // Abbey
      [18, 56],   // Village / Loop
      [54, 42],   // Wellington Straight
      [82, 22],   // Brooklands / Luffield
      [62, -16],  // Copse
      [28, -42],  // Maggotts
      [4, -66],   // Becketts / Chapel
      [-48, -58], // Hangar Straight
      [-82, -28], // Stowe
      [-74, 18],  // Vale / Club
    ],
    markers: [
      { progress: 0.33, label: 'Wellington Straight', type: 'high-speed' },
      { progress: 0.42, label: 'Brooklands Braking', type: 'braking' },
      { progress: 0.57, label: 'Maggotts–Becketts', type: 'high-speed' },
      { progress: 0.74, label: 'Hangar Straight (326 km/h)', type: 'high-speed' },
      { progress: 0.81, label: 'Stowe Corner', type: 'braking' },
      { progress: 0.92, label: 'Vale & Club Chicane', type: 'braking' },
    ],
  },
  {
    id: 'suzuka',
    name: 'Suzuka International Racing Course',
    country: 'Japan',
    lengthKm: 5.807,
    laps: 53,
    baseLapSec: 88.4,
    waypoints: [
      [-64, 54],
      [18, 58],   // Main Straight -> Turn 1
      [56, 36],   // S Curves
      [34, 8],
      [54, -18],  // Dunlop
      [22, -46],  // Degner
      [-12, -32], // Hairpin
      [-52, -62], // Spoon Curve
      [-84, -22], // Back Straight -> 130R
      [-76, 24],  // Casio Triangle
    ],
    markers: [
      { progress: 0.12, label: 'Main Straight -> Turn 1', type: 'high-speed' },
      { progress: 0.22, label: 'Turn 1–2 Entry', type: 'braking' },
      { progress: 0.61, label: 'Hairpin (68 km/h)', type: 'braking' },
      { progress: 0.72, label: 'Spoon Curve', type: 'braking' },
      { progress: 0.83, label: '130R Flat-Out (315 km/h)', type: 'high-speed' },
      { progress: 0.92, label: 'Casio Triangle Chicane', type: 'braking' },
    ],
  },
];

export interface LapTelemetrySample {
  idx: number;
  distanceM: number;
  x: number;
  y: number;
  speedA: number;
  speedB: number;
  throttleA: number;
  throttleB: number;
  brakeA: number;
  brakeB: number;
  deltaSec: number; // + means Driver B is slower (Driver A ahead)
}

function interpolateClosedLoop(
  waypoints: [number, number][],
  t: number
): { x: number; y: number; curvature: number } {
  const n = waypoints.length;
  const scaled = (((t % 1) + 1) % 1) * n;
  const i1 = Math.floor(scaled) % n;
  const i0 = (i1 - 1 + n) % n;
  const i2 = (i1 + 1) % n;
  const i3 = (i1 + 2) % n;
  const u = scaled - Math.floor(scaled);

  // Catmull-Rom interpolation
  const cr = (p0: number, p1: number, p2: number, p3: number, s: number) => {
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      0.5 *
      (2 * p1 +
        (-p0 + p2) * s +
        (2 * p0 - 5 * p1 + 4 * p2 - p3) * s2 +
        (-p0 + 3 * p1 - 3 * p2 + p3) * s3)
    );
  };

  const x = cr(waypoints[i0][0], waypoints[i1][0], waypoints[i2][0], waypoints[i3][0], u);
  const y = cr(waypoints[i0][1], waypoints[i1][1], waypoints[i2][1], waypoints[i3][1], u);

  // Finite difference curvature estimate
  const du = 0.04;
  const xPrev = cr(waypoints[i0][0], waypoints[i1][0], waypoints[i2][0], waypoints[i3][0], u - du);
  const yPrev = cr(waypoints[i0][1], waypoints[i1][1], waypoints[i2][1], waypoints[i3][1], u - du);
  const xNext = cr(waypoints[i0][0], waypoints[i1][0], waypoints[i2][0], waypoints[i3][0], u + du);
  const yNext = cr(waypoints[i0][1], waypoints[i1][1], waypoints[i2][1], waypoints[i3][1], u + du);

  const dx1 = x - xPrev;
  const dy1 = y - yPrev;
  const dx2 = xNext - x;
  const dy2 = yNext - y;
  const a1 = Math.atan2(dy1, dx1);
  const a2 = Math.atan2(dy2, dx2);
  let dAngle = Math.abs(a2 - a1);
  if (dAngle > Math.PI) dAngle = 2 * Math.PI - dAngle;

  const segLen = Math.hypot(xNext - xPrev, yNext - yPrev) || 1;
  const curvature = Math.min(0.14, dAngle / segLen);

  return { x, y, curvature };
}

export function generateQualifyingComparison(
  circuit: F1Circuit,
  teamA: F1Team,
  driverACode: string,
  teamB: F1Team,
  driverBCode: string
): LapTelemetrySample[] {
  const N = 160;
  const driverA = teamA.drivers.find((d) => d.code === driverACode) ?? teamA.drivers[0];
  const driverB = teamB.drivers.find((d) => d.code === driverBCode) ?? teamB.drivers[0];

  const rawPoints = Array.from({ length: N }, (_, idx) => {
    const t = idx / N;
    return interpolateClosedLoop(circuit.waypoints, t);
  });

  // Smooth corner speeds with a simple forward/backward pass
  const computeSpeedProfile = (team: F1Team, paceOffset: number, phaseShift: number) => {
    const topSpeed = (circuit.id === 'monza' ? 344 : 326) * team.powerBias;
    const target = rawPoints.map((pt, i) => {
      const cornerFactor = Math.min(1, pt.curvature * 15);
      const minCorner = (78 + Math.sin(i * 0.25 + phaseShift) * 6) * team.aeroBias;
      return topSpeed - cornerFactor * (topSpeed - minCorner) - paceOffset * 12;
    });

    // Forward acceleration & backward braking smoothing
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 1; i < N; i++) {
        target[i] = Math.min(target[i], target[i - 1] + 22);
      }
      for (let i = N - 2; i >= 0; i--) {
        target[i] = Math.min(target[i], target[i + 1] + 34);
      }
    }
    return target;
  };

  const speedsA = computeSpeedProfile(teamA, driverA.paceOffset, 0.2);
  const sameDriver = teamA.id === teamB.id && driverA.code === driverB.code;
  const speedsB = computeSpeedProfile(teamB, driverB.paceOffset, sameDriver ? 0.2 : 0.9);

  let cumDelta = 0;
  const segDistM = (circuit.lengthKm * 1000) / N;

  return rawPoints.map((pt, i) => {
    const sA = Math.round(speedsA[i]);
    const sB = Math.round(speedsB[i]);
    const nextA = speedsA[(i + 1) % N];
    const nextB = speedsB[(i + 1) % N];

    const brakingA = nextA < sA - 4;
    const brakingB = nextB < sB - 4;

    const brakeA = brakingA ? Math.min(100, Math.round((sA - nextA) * 3.8)) : 0;
    const brakeB = brakingB ? Math.min(100, Math.round((sB - nextB) * 3.8)) : 0;

    const throttleA = brakingA ? 0 : Math.min(100, Math.round(74 + (sA / 345) * 32));
    const throttleB = brakingB ? 0 : Math.min(100, Math.round(74 + (sB / 345) * 32));

    const dtA = segDistM / Math.max(15, sA / 3.6);
    const dtB = segDistM / Math.max(15, sB / 3.6);
    cumDelta += dtB - dtA;

    return {
      idx: i,
      distanceM: Math.round(i * segDistM),
      x: Number(pt.x.toFixed(2)),
      y: Number(pt.y.toFixed(2)),
      speedA: sA,
      speedB: sB,
      throttleA,
      throttleB,
      brakeA,
      brakeB,
      deltaSec: Number(cumDelta.toFixed(3)),
    };
  });
}

export interface RaceStintLap {
  lap: number;
  tyreAge: number;
  compound: TireCompound;
  lapTimeSec: number;
  isOutlier: boolean; // traffic / pit in-out / VSC
  note?: string;
}

export function generateTyreDegradationData(
  circuit: F1Circuit,
  team: F1Team,
  driverCode: string
): RaceStintLap[] {
  const driver = team.drivers.find((d) => d.code === driverCode) ?? team.drivers[0];
  const baseRacePace = circuit.baseLapSec + 4.2 + driver.paceOffset;
  const totalLaps = Math.min(48, circuit.laps);
  const pit1 = Math.round(totalLaps * 0.32);
  const pit2 = Math.round(totalLaps * 0.68);

  const laps: RaceStintLap[] = [];
  for (let lap = 1; lap <= totalLaps; lap++) {
    let compound: TireCompound = 'soft';
    let tyreAge = lap;
    if (lap > pit1 && lap <= pit2) {
      compound = 'medium';
      tyreAge = lap - pit1;
    } else if (lap > pit2) {
      compound = 'hard';
      tyreAge = lap - pit2;
    }

    const degRate = compound === 'soft' ? 0.115 : compound === 'medium' ? 0.068 : 0.038;
    const compoundOffset = compound === 'soft' ? -0.75 : compound === 'medium' ? 0 : 0.55;
    const fuelGain = -lap * 0.045; // car gets lighter each lap
    const jitter = Math.sin(lap * 1.9 + driver.number) * 0.16;

    let isOutlier = false;
    let note: string | undefined;
    let outlierPenalty = 0;

    if (lap === 1) {
      isOutlier = true;
      outlierPenalty = 4.2;
      note = 'Standing start / Lap 1 traffic';
    } else if (lap === pit1 || lap === pit2) {
      isOutlier = true;
      outlierPenalty = 19.5;
      note = 'Pit in-lap';
    } else if (lap === pit1 + 1 || lap === pit2 + 1) {
      isOutlier = true;
      outlierPenalty = 3.1;
      note = 'Out-lap (cold tyres)';
    } else if (lap === Math.round(totalLaps * 0.52)) {
      isOutlier = true;
      outlierPenalty = 2.6;
      note = 'Dirty air / Blue flags';
    }

    const lapTimeSec = Number(
      (
        baseRacePace +
        compoundOffset +
        tyreAge * degRate +
        fuelGain +
        jitter +
        outlierPenalty
      ).toFixed(3)
    );

    laps.push({
      lap,
      tyreAge,
      compound,
      lapTimeSec,
      isOutlier,
      note,
    });
  }

  return laps;
}
