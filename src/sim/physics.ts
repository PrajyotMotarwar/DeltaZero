import { BASELINE_SETUP, type CarSetup, type TireCompound } from '../types/sim';

export interface CompoundSpec {
  label: string;
  color: string;
  badgeText: string;
  baseGrip: number; // multiplier around 1.0
  wearPerLap: number; // % wear per lap at baseline load
  optTempMin: number; // °C
  optTempMax: number; // °C
  heatRate: number; // how fast it builds heat
  wetPeak: number; // wetness % where it performs best (0 for slicks)
  wetTolerance: number; // how gracefully it handles wetness
}

export const COMPOUND_SPECS: Record<TireCompound, CompoundSpec> = {
  soft: {
    label: 'Soft',
    color: '#ef4444',
    badgeText: 'S',
    baseGrip: 1.09,
    wearPerLap: 3.4,
    optTempMin: 90,
    optTempMax: 112,
    heatRate: 1.18,
    wetPeak: 0,
    wetTolerance: 14,
  },
  medium: {
    label: 'Medium',
    color: '#eab308',
    badgeText: 'M',
    baseGrip: 1.0,
    wearPerLap: 2.1,
    optTempMin: 85,
    optTempMax: 105,
    heatRate: 1.0,
    wetPeak: 0,
    wetTolerance: 14,
  },
  hard: {
    label: 'Hard',
    color: '#e4e4e7',
    badgeText: 'H',
    baseGrip: 0.93,
    wearPerLap: 1.35,
    optTempMin: 80,
    optTempMax: 100,
    heatRate: 0.85,
    wetPeak: 0,
    wetTolerance: 14,
  },
  intermediate: {
    label: 'Inter',
    color: '#22c55e',
    badgeText: 'I',
    baseGrip: 0.91,
    wearPerLap: 2.2,
    optTempMin: 55,
    optTempMax: 82,
    heatRate: 0.9,
    wetPeak: 42,
    wetTolerance: 36,
  },
  wet: {
    label: 'Wet',
    color: '#3b82f6',
    badgeText: 'W',
    baseGrip: 0.84,
    wearPerLap: 2.0,
    optTempMin: 40,
    optTempMax: 68,
    heatRate: 0.82,
    wetPeak: 82,
    wetTolerance: 42,
  },
};

export const BASE_CAR_MASS_KG = 798; // dry car + driver
export const AIR_DENSITY = 1.225; // kg/m^3
export const MAX_ENGINE_POWER_W = 735_000; // ~985 hp simplified hybrid power
export const MAX_ERS_DEPLOY_W = 120_000; // 120 kW MGU-K deployment limit
export const MAX_ERS_HARVEST_J_PER_LAP = 2_000_000; // 2 MJ/lap harvest
export const MAX_ERS_DEPLOY_J_PER_LAP = 4_000_000; // 4 MJ/lap deploy
export const CG_HEIGHT_M = 0.28;
export const WHEELBASE_M = 3.6;
export const TRACK_WIDTH_M = 1.6;

/**
 * Pacejka Magic Formula (simplified normalized lateral/longitudinal force curve).
 * B = stiffness factor, C = shape factor, D = peak factor, E = curvature factor.
 */
export function pacejkaMagicFormula(
  slip: number,
  B = 10.5,
  C = 1.55,
  D = 1.0,
  E = -0.35
): number {
  const bx = B * slip;
  return D * Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
}

/**
 * Longitudinal & lateral weight transfer (Newtons) from chassis accelerations.
 */
export function computeWeightTransfer(
  massKg: number,
  longAccelG: number,
  latAccelG: number
): { frontLoadDeltaN: number; outerLoadDeltaN: number } {
  const g = 9.81;
  const frontLoadDeltaN = -(massKg * longAccelG * g * CG_HEIGHT_M) / WHEELBASE_M;
  const outerLoadDeltaN = (massKg * Math.abs(latAccelG) * g * CG_HEIGHT_M) / TRACK_WIDTH_M;
  return { frontLoadDeltaN, outerLoadDeltaN };
}

export interface AeroForces {
  downforceN: number;
  frontDownforceN: number;
  rearDownforceN: number;
  dragN: number;
  aeroBalancePct: number; // % front
  clA: number;
  cdA: number;
  cpFront: number; // qualitative pressure coefficient estimate
  cpFloor: number;
  cpRear: number;
}

/**
 * Rule 1 & 2:
 * More wing adds downforce and drag (corners faster, straights slower).
 * Downforce and drag grow with the square of speed (0.5 * rho * v^2 * C * A).
 * Optional rideHeightMm and drsOpen modulate ground-effect suction and rear wing drag.
 */
export function computeAeroForces(
  setup: CarSetup,
  speedMs: number,
  options?: { drsOpen?: boolean; rideHeightMm?: number }
): AeroForces {
  const drsOpen = options?.drsOpen ?? false;
  const rideHeightMm = options?.rideHeightMm ?? 40;
  const fwNorm = setup.frontWing / 45; // 0..1
  const rwNorm = setup.rearWing / 45; // 0..1

  // Underbody Venturi floor provides strong baseline downforce with low drag
  // Ground effect peaks around 32–45mm ride height
  const rhFactor = Math.max(0.72, Math.min(1.12, 1.12 - Math.abs(rideHeightMm - 36) * 0.006));
  const floorClA = 1.95 * rhFactor;
  const frontClA = 0.55 + fwNorm * 1.15;
  const rearWingClA = 0.70 + rwNorm * 1.35;
  const rearClA = drsOpen ? rearWingClA * 0.42 : rearWingClA;
  const clA = floorClA + frontClA + rearClA;

  // Induced + parasitic drag rises sharply with wing angle; DRS sheds ~28-35% of rear wing drag
  const baseCdA = 0.68;
  const fwDrag = 0.14 * fwNorm;
  const rwDrag = 0.36 * rwNorm + 0.12 * rwNorm * rwNorm;
  const wingDrag = fwDrag + (drsOpen ? rwDrag * 0.32 : rwDrag);
  const cdA = baseCdA + wingDrag;

  const q = 0.5 * AIR_DENSITY * speedMs * speedMs;
  const frontDownforceN = q * (frontClA + floorClA * 0.44);
  const rearDownforceN = q * (rearClA + floorClA * 0.56);
  const downforceN = frontDownforceN + rearDownforceN;
  const dragN = q * cdA;
  const aeroBalancePct = downforceN > 1 ? (frontDownforceN / downforceN) * 100 : 45;

  return {
    downforceN,
    frontDownforceN,
    rearDownforceN,
    dragN,
    aeroBalancePct,
    clA,
    cdA,
    cpFront: Number((0.45 + fwNorm * 0.55).toFixed(2)),
    cpFloor: Number((-1.35 * rhFactor).toFixed(2)),
    cpRear: Number(((drsOpen ? 0.25 : 0.72) + rwNorm * 0.45).toFixed(2)),
  };
}

export interface GripBreakdown {
  totalGrip: number;
  compoundGrip: number;
  tempMultiplier: number;
  wearMultiplier: number;
  wetMultiplier: number;
  suspensionMultiplier: number;
  pressureMultiplier: number;
  frontLockRisk: number; // 0..1
  isLocking: boolean;
}

/**
 * Rules 3, 4, 6, 7:
 * - Softer tires have more grip and wear faster.
 * - Tires lose grip outside their temperature window.
 * - Too much front brake balance locks front tires.
 * - Rain reduces grip, most of all on slick tires.
 */
export function computeGripFactor(
  setup: CarSetup,
  tireTempAvg: number,
  tireWearRemainingPct: number
): GripBreakdown {
  const spec = COMPOUND_SPECS[setup.tireCompound];

  // Rule 4: Temperature window penalty
  let tempMultiplier = 1.0;
  if (tireTempAvg < spec.optTempMin) {
    const deficit = spec.optTempMin - tireTempAvg;
    tempMultiplier = Math.max(0.74, 1.0 - deficit * 0.0055);
  } else if (tireTempAvg > spec.optTempMax) {
    const excess = tireTempAvg - spec.optTempMax;
    tempMultiplier = Math.max(0.76, 1.0 - excess * 0.0075);
  }

  // Rule 3: Tire wear cliff below 25% remaining
  const usedFraction = Math.max(0, 1 - tireWearRemainingPct / 100);
  const wearMultiplier =
    tireWearRemainingPct > 25
      ? 1.0 - usedFraction * 0.09
      : 0.93 - ((25 - tireWearRemainingPct) / 25) * 0.22;

  // Rule 7: Rain reduces grip, most of all on slick tires
  const w = setup.trackWetness;
  let wetMultiplier = 1.0;
  if (spec.wetPeak === 0) {
    // Slicks: slight drop in damp, severe drop in standing water
    wetMultiplier = Math.max(0.42, 1.0 - Math.pow(w / 100, 1.35) * 0.62);
  } else {
    // Inter / Wet: optimal near wetPeak; overheating/grainy on bone-dry track
    const dist = Math.abs(w - spec.wetPeak);
    if (w < spec.wetPeak) {
      wetMultiplier = Math.max(0.76, 1.0 - (dist / spec.wetTolerance) * 0.16);
    } else {
      wetMultiplier = Math.max(0.68, 1.0 - (dist / spec.wetTolerance) * 0.2);
    }
    // Overall wet track still has less peak grip than a dry slick track
    wetMultiplier *= 0.96 - (w / 100) * 0.14;
  }

  // Suspension stiffness: balanced (5-7) is best; too stiff on wet track hurts mechanical grip
  const idealStiff = w > 30 ? 4.0 : 6.5;
  const stiffDiff = Math.abs(setup.suspensionStiffness - idealStiff);
  const suspensionMultiplier = 1.0 - stiffDiff * 0.007;

  // Tire pressure: optimal around 22.0 PSI
  const pressDiff = Math.abs(setup.tirePressure - 22.0);
  const pressureMultiplier = 1.0 - pressDiff * 0.008;

  // Rule 6: Too much front brake balance (>61%) risks front lockups
  const lockThreshold = 61 - (w / 100) * 3;
  const frontLockRisk = Math.max(0, Math.min(1, (setup.brakeBalance - lockThreshold) / 9));
  const isLocking = setup.brakeBalance > lockThreshold + 1.5;

  const totalGrip =
    spec.baseGrip *
    tempMultiplier *
    wearMultiplier *
    wetMultiplier *
    suspensionMultiplier *
    pressureMultiplier;

  return {
    totalGrip,
    compoundGrip: spec.baseGrip,
    tempMultiplier,
    wearMultiplier,
    wetMultiplier,
    suspensionMultiplier,
    pressureMultiplier,
    frontLockRisk,
    isLocking,
  };
}

export interface PredictedPerformance {
  lapTimeSec: number;
  baselineLapTimeSec: number;
  deltaSec: number;
  topSpeedKmh: number;
  cornerSpeedKmh: number;
  downforceAt250N: number;
  dragAt250N: number;
  aeroBalancePct: number;
  optimalTempAvg: number;
}

/**
 * Predicts a representative lap time on Apex Valley International (4,850 m)
 * using the exact same physics rules as the real-time loop.
 */
export function predictLapTime(
  setup: CarSetup,
  fuelKg = 45,
  tireWearRemainingPct = 88
): PredictedPerformance {
  const mass = BASE_CAR_MASS_KG + fuelKg; // Rule 5: More fuel = heavier = slower
  const spec = COMPOUND_SPECS[setup.tireCompound];
  const nominalTemp = (spec.optTempMin + spec.optTempMax) * 0.5;
  // Wet track cools tires; high pressure increases core temp slightly
  const estTemp =
    nominalTemp - (setup.trackWetness / 100) * 14 + (setup.tirePressure - 22) * 1.4;

  const grip = computeGripFactor(setup, estTemp, tireWearRemainingPct);

  // Top speed at end of main straight: P = F_drag * v => v = (P / (0.5*rho*cdA))^(1/3)
  const aeroRef = computeAeroForces(setup, 250 / 3.6);
  const vMaxMs = Math.cbrt((MAX_ENGINE_POWER_W * 0.92) / (0.5 * AIR_DENSITY * aeroRef.cdA));
  // Heavy fuel slightly slows acceleration out of corners onto the straight
  const massPenaltySpeed = 1 - ((mass - BASE_CAR_MASS_KG) / 1000) * 0.08;
  const topSpeedKmh = Math.min(358, vMaxMs * 3.6 * massPenaltySpeed);

  // Medium-high speed cornering reference (R = 115m)
  // v^2 / R = mu * (g + downforce / m)
  const cornerRadius = 115;
  let vCorner = 48; // m/s initial guess
  for (let i = 0; i < 4; i++) {
    const aeroC = computeAeroForces(setup, vCorner);
    const normalForce = mass * 9.81 + aeroC.downforceN;
    const latAccel = grip.totalGrip * 1.52 * (normalForce / mass);
    vCorner = Math.sqrt(Math.max(100, latAccel * cornerRadius));
  }
  const cornerSpeedKmh = vCorner * 3.6;

  // Braking penalty if front lockup occurs (Rule 6)
  const lockupTimePenalty = grip.frontLockRisk * 1.15;

  // Lap composition: ~42% straights/acceleration, ~58% cornering/braking
  const straightDist = 2050;
  const cornerDist = 2800;
  const avgStraightSpeedMs = (topSpeedKmh / 3.6) * 0.84;
  const avgCornerSpeedMs = (cornerSpeedKmh / 3.6) * 0.82;

  const rawLapSec =
    straightDist / avgStraightSpeedMs +
    cornerDist / avgCornerSpeedMs +
    lockupTimePenalty +
    (mass - BASE_CAR_MASS_KG) * 0.028;

  const baseline = setup === BASELINE_SETUP ? rawLapSec : predictBaselineLapTime();

  return {
    lapTimeSec: rawLapSec,
    baselineLapTimeSec: baseline,
    deltaSec: rawLapSec - baseline,
    topSpeedKmh,
    cornerSpeedKmh,
    downforceAt250N: aeroRef.downforceN,
    dragAt250N: aeroRef.dragN,
    aeroBalancePct: aeroRef.aeroBalancePct,
    optimalTempAvg: estTemp,
  };
}

let cachedBaselineLapTime: number | null = null;
function predictBaselineLapTime(): number {
  if (cachedBaselineLapTime !== null) return cachedBaselineLapTime;
  const mass = BASE_CAR_MASS_KG + 45;
  const spec = COMPOUND_SPECS[BASELINE_SETUP.tireCompound];
  const nominalTemp = (spec.optTempMin + spec.optTempMax) * 0.5;
  const grip = computeGripFactor(BASELINE_SETUP, nominalTemp, 88);
  const aeroRef = computeAeroForces(BASELINE_SETUP, 250 / 3.6);
  const vMaxMs = Math.cbrt((MAX_ENGINE_POWER_W * 0.92) / (0.5 * AIR_DENSITY * aeroRef.cdA));
  const topSpeedKmh = Math.min(358, vMaxMs * 3.6 * (1 - ((mass - BASE_CAR_MASS_KG) / 1000) * 0.08));
  let vCorner = 48;
  for (let i = 0; i < 4; i++) {
    const aeroC = computeAeroForces(BASELINE_SETUP, vCorner);
    const normalForce = mass * 9.81 + aeroC.downforceN;
    const latAccel = grip.totalGrip * 1.52 * (normalForce / mass);
    vCorner = Math.sqrt(Math.max(100, latAccel * 115));
  }
  const avgStraightSpeedMs = (topSpeedKmh / 3.6) * 0.84;
  const avgCornerSpeedMs = vCorner * 0.82;
  cachedBaselineLapTime =
    2050 / avgStraightSpeedMs +
    2800 / avgCornerSpeedMs +
    grip.frontLockRisk * 1.15 +
    (mass - BASE_CAR_MASS_KG) * 0.028;
  return cachedBaselineLapTime;
}

export interface SetupImpactNote {
  label: string;
  effect: string;
  tone: 'positive' | 'warning' | 'neutral';
}

export function getSetupImpactNotes(setup: CarSetup): SetupImpactNote[] {
  const notes: SetupImpactNote[] = [];
  const totalWing = setup.frontWing + setup.rearWing;

  if (totalWing >= 64) {
    notes.push({
      label: 'High-Downforce Trim',
      effect: 'High cornering grip, but extra drag trims straight-line top speed.',
      tone: 'neutral',
    });
  } else if (totalWing <= 28) {
    notes.push({
      label: 'Low-Drag Trim',
      effect: 'Blistering straight-line speed, but reduced downforce in fast corners.',
      tone: 'neutral',
    });
  }

  if (setup.brakeBalance > 61) {
    notes.push({
      label: 'Front Lockup Risk',
      effect: 'Front brake bias is too high — front tires will lock under heavy braking.',
      tone: 'warning',
    });
  }

  const isSlick =
    setup.tireCompound === 'soft' ||
    setup.tireCompound === 'medium' ||
    setup.tireCompound === 'hard';

  if (setup.trackWetness >= 30 && isSlick) {
    notes.push({
      label: 'Wrong Tire for Rain',
      effect: 'Slick tires lose grip rapidly on a wet track. Switch to Inter or Wet.',
      tone: 'warning',
    });
  } else if (setup.trackWetness < 15 && !isSlick) {
    notes.push({
      label: 'Wet Tire on Dry Track',
      effect: 'Treaded rain tires overheat and lose pace on dry asphalt.',
      tone: 'warning',
    });
  } else if (setup.tireCompound === 'soft') {
    notes.push({
      label: 'Soft Compound',
      effect: 'Maximum peak grip for qualifying pace, but wears quickly over long stints.',
      tone: 'positive',
    });
  }

  if (notes.length === 0) {
    notes.push({
      label: 'Balanced Baseline',
      effect: 'Well-rounded aero, brake bias, and mechanical grip for all-around pace.',
      tone: 'positive',
    });
  }

  return notes;
}

export function formatLapTime(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '--:--.---';
  const mins = Math.floor(sec / 60);
  const rem = sec - mins * 60;
  const whole = Math.floor(rem);
  const ms = Math.round((rem - whole) * 1000);
  const wholeStr = String(whole).padStart(2, '0');
  const msStr = String(ms).padStart(3, '0');
  return `${mins}:${wholeStr}.${msStr}`;
}
