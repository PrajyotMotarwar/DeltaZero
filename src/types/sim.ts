export type TireCompound = 'soft' | 'medium' | 'hard' | 'intermediate' | 'wet';

export type ViewMode =
  | 'operations'
  | 'history'
  | 'command'
  | 'garage'
  | 'circuit'
  | 'wind-tunnel'
  | 'strategy'
  | 'f1-lab'
  | 'ai-studio';

export type CarPartId =
  | 'frontWing'
  | 'rearWing'
  | 'floor'
  | 'sidepods'
  | 'suspension'
  | 'brakes'
  | 'tires';

export interface CarSetup {
  frontWing: number; // degrees: 0 - 45
  rearWing: number; // degrees: 0 - 45
  suspensionStiffness: number; // 1 - 10 (soft to stiff)
  brakeBalance: number; // % front: 45 - 70
  tirePressure: number; // PSI: 18 - 26
  tireCompound: TireCompound;
  trackWetness: number; // %: 0 - 100
}

export const BASELINE_SETUP: CarSetup = {
  frontWing: 22,
  rearWing: 24,
  suspensionStiffness: 6,
  brakeBalance: 56,
  tirePressure: 22.0,
  tireCompound: 'medium',
  trackWetness: 0,
};

export interface TireTemps {
  fl: number;
  fr: number;
  rl: number;
  rr: number;
}

export interface TelemetrySnapshot {
  speedKmh: number;
  rpm: number;
  gear: number;
  throttle: number; // 0 - 100
  brake: number; // 0 - 100
  accelG: number; // longitudinal G
  lateralG: number;
  tireTemps: TireTemps;
  tireWear: number; // % remaining: 100 down to 0
  fuelKg: number; // 110 down to 0
  lapTimeSec: number;
  lastLapTimeSec: number | null;
  bestLapTimeSec: number | null;
  currentLap: number;
  currentSector: 1 | 2 | 3;
  sector1Sec: number | null;
  sector2Sec: number | null;
  sector3Sec: number | null;
  trackProgress: number; // 0 - 1
  frontLockup: boolean;
  downforceN: number;
  dragN: number;
  aeroBalancePct: number; // % front downforce
}

export interface TelemetryPoint {
  t: number; // elapsed sim seconds
  speed: number;
  throttle: number;
  brake: number;
  tireTempFL: number;
  tireTempRL: number;
}

export type CameraMode = 'chase' | 'onboard' | 'helicopter' | 'trackside';

export type WindTunnelCamera = 'side' | 'front34' | 'top' | 'rear';

export interface StrategyStint {
  compound: TireCompound;
  endLap: number; // inclusive; final stint ends at raceLaps
}

export interface StrategyPlan {
  id: string;
  name: string;
  color: string;
  stints: StrategyStint[]; // 1, 2, or 3 stints (0, 1, or 2 stops)
}

export type WeatherScenario = 'dry' | 'light-rain' | 'heavy-rain' | 'mid-race-shower';

export interface StrategyLapPoint {
  lap: number;
  wetness: number;
  [strategyId: string]: number; // cumulative time or gap
}

export interface StrategyResult {
  planId: string;
  totalTimeSec: number;
  pitStops: number;
  avgLapSec: number;
  isFastest: boolean;
  lapTimes: number[];
  cumulativeTimes: number[];
}
