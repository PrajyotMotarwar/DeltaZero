export type TireCompound = 'soft' | 'medium' | 'hard' | 'intermediate' | 'wet';

export type VehicleClass = 'F1' | 'F2';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface GraphicsConfig {
  quality: GraphicsQuality;
  dpr: [number, number];
  shadows: boolean;
  shadowMapSize: number;
  postProcessing: boolean;
  bloomIntensity: number;
  reflections: boolean;
  particleScale: number;
  reducedMotion: boolean;
}

export function getGraphicsConfig(quality: GraphicsQuality, reducedMotion = false): GraphicsConfig {
  switch (quality) {
    case 'low':
      return {
        quality,
        dpr: [1, 1],
        shadows: false,
        shadowMapSize: 512,
        postProcessing: false,
        bloomIntensity: 0,
        reflections: false,
        particleScale: 0.35,
        reducedMotion,
      };
    case 'medium':
      return {
        quality,
        dpr: [1, 1.5],
        shadows: true,
        shadowMapSize: 1024,
        postProcessing: false,
        bloomIntensity: 0,
        reflections: false,
        particleScale: 0.65,
        reducedMotion,
      };
    case 'high':
      return {
        quality,
        dpr: [1, 2],
        shadows: true,
        shadowMapSize: 2048,
        postProcessing: true,
        bloomIntensity: 0.12,
        reflections: true,
        particleScale: 1.0,
        reducedMotion,
      };
    case 'ultra':
      return {
        quality,
        dpr: [1.5, 2],
        shadows: true,
        shadowMapSize: 2048,
        postProcessing: true,
        bloomIntensity: 0.18,
        reflections: true,
        particleScale: 1.35,
        reducedMotion,
      };
  }
}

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

export type FlagStatus = 'green' | 'yellow' | 'sc';

export interface OpponentSnapshot {
  id: string;
  code: string;
  teamColor: string;
  position: number;
  trackProgress: number;
  lap: number;
  gapSec: number;
  compound: TireCompound;
  speedKmh: number;
}

export interface TelemetrySnapshot {
  speedKmh: number;
  rpm: number;
  gear: number;
  throttle: number; // 0 - 100
  brake: number; // 0 - 100
  steeringDeg: number; // -28..+28
  accelG: number; // longitudinal G
  lateralG: number;
  slipAngleDeg: number;
  tireTemps: TireTemps;
  tireWear: number; // % remaining: 100 down to 0
  fuelKg: number; // 110 down to 0
  ersChargePct: number; // 0 - 100
  ersDeployKw: number; // 0 - 120
  drsActive: boolean;
  flagStatus: FlagStatus;
  pitLimiter: boolean;
  trackLimitsWarning: boolean;
  racePosition: number;
  totalCars: number;
  deltaToBestSec: number | null;
  opponents: OpponentSnapshot[];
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

export type CameraMode = 'chase' | 'cockpit' | 'onboard' | 'helicopter' | 'trackside';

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
