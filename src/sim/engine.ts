import { LapRecorder, sampleLapAt } from './lapTiming';
import {
  BASE_CAR_MASS_KG,
  COMPOUND_SPECS,
  MAX_ENGINE_POWER_W,
  MAX_ERS_DEPLOY_W,
  computeAeroForces,
  computeGripFactor,
  computeWeightTransfer,
  pacejkaMagicFormula,
} from './physics';
import { getActiveTrackLengthMeters, sampleTrackAt } from './track';
import type {
  CarSetup,
  FlagStatus,
  OpponentSnapshot,
  TelemetryPoint,
  TelemetrySnapshot,
  TireCompound,
} from '../types/sim';

const MAX_HISTORY_POINTS = 100; // 10 seconds at 10Hz
const FIXED_PHYSICS_HZ = 120;
const FIXED_DT = 1 / FIXED_PHYSICS_HZ;
const MAX_FRAME_DT = 0.08;

interface AiCarState {
  id: string;
  code: string;
  teamColor: string;
  progress: number;
  lap: number;
  speedMs: number;
  paceFactor: number;
  compound: TireCompound;
  lateralOffset: number;
}

const INITIAL_AI_GRID: Omit<AiCarState, 'speedMs' | 'lateralOffset'>[] = [
  { id: 'ai-nor', code: 'NOR', teamColor: '#ff8000', progress: 0.032, lap: 1, paceFactor: 0.992, compound: 'medium' },
  { id: 'ai-lec', code: 'LEC', teamColor: '#dc0000', progress: 0.022, lap: 1, paceFactor: 0.985, compound: 'soft' },
  { id: 'ai-rus', code: 'RUS', teamColor: '#00d2be', progress: 0.002, lap: 1, paceFactor: 0.978, compound: 'hard' },
];

export class SimulationEngine {
  // Fixed-timestep accumulator for frame-rate independent 120 Hz physics
  private accumulator = 0;

  // Mutable physics state (outside React)
  progress = 0; // 0..1 around track
  speedMs = 65; // ~234 km/h rolling start
  rpm = 10800;
  gear = 6;
  throttle = 100;
  brake = 0;
  steeringDeg = 0;
  accelG = 0.4;
  lateralG = 0;
  slipAngleDeg = 0;
  tireTemps = { fl: 92, fr: 92, rl: 90, rr: 90 };
  tireWear = 100; // % remaining
  fuelKg = 55;
  ersChargePct = 78; // 0..100%
  ersDeployKw = 0; // 0..120 kW
  drsActive = false;
  flagStatus: FlagStatus = 'green';
  pitLimiter = false;
  trackLimitsWarning = false;
  lapTimeSec = 0;
  lastLapTimeSec: number | null = null;
  bestLapTimeSec: number | null = null;
  deltaToBestSec: number | null = null;
  currentLap = 1;
  currentSector: 1 | 2 | 3 = 1;
  sectorStartSec = 0;
  sector1Sec: number | null = null;
  sector2Sec: number | null = null;
  sector3Sec: number | null = null;
  frontLockup = false;
  downforceN = 0;
  dragN = 0;
  aeroBalancePct = 45;
  elapsedSimSec = 0;
  wheelRotationRad = 0;

  readonly lapRecorder = new LapRecorder();
  private bestTrace: import('./lapTiming').LapTrace | null = null;

  // AI race field
  aiCars: AiCarState[] = [];
  racePosition = 3;

  history: TelemetryPoint[] = [];
  private historyTimer = 0;

  constructor() {
    this.seedAiGrid();
    this.seedHistory();
    this.lapRecorder.record({ progress: 0, time: 0, speed: this.speedMs * 3.6,
      throttle: this.throttle, brake: this.brake, gear: this.gear }, 1);
  }

  private seedAiGrid(): void {
    this.aiCars = INITIAL_AI_GRID.map((c, idx) => ({
      ...c,
      speedMs: 64 - idx * 1.5,
      lateralOffset: idx % 2 === 0 ? -1.45 : 1.45,
    }));
  }

  private seedHistory(): void {
    this.history = [];
    for (let i = 0; i < 20; i++) {
      this.history.push({
        t: Number((i * 0.1).toFixed(1)),
        speed: 220 + i * 2,
        throttle: 95,
        brake: 0,
        tireTempFL: 90,
        tireTempRL: 88,
      });
    }
  }

  reset(setup: CarSetup): void {
    const spec = COMPOUND_SPECS[setup.tireCompound];
    const startTemp = (spec.optTempMin + spec.optTempMax) * 0.5 - 6;
    this.accumulator = 0;
    this.progress = 0;
    this.speedMs = 62;
    this.rpm = 10500;
    this.gear = 5;
    this.throttle = 100;
    this.brake = 0;
    this.steeringDeg = 0;
    this.accelG = 0.5;
    this.lateralG = 0;
    this.slipAngleDeg = 0;
    this.tireTemps = {
      fl: startTemp,
      fr: startTemp,
      rl: startTemp - 2,
      rr: startTemp - 2,
    };
    this.tireWear = 100;
    this.fuelKg = 55;
    this.ersChargePct = 78;
    this.ersDeployKw = 0;
    this.drsActive = false;
    this.flagStatus = 'green';
    this.pitLimiter = false;
    this.trackLimitsWarning = false;
    this.lapTimeSec = 0;
    this.lastLapTimeSec = null;
    this.bestLapTimeSec = null;
    this.deltaToBestSec = null;
    this.lapRecorder.reset();
    this.bestTrace = null;
    this.lapRecorder.record({ progress: 0, time: 0, speed: this.speedMs * 3.6,
      throttle: this.throttle, brake: this.brake, gear: this.gear }, 1);
    this.currentLap = 1;
    this.currentSector = 1;
    this.sectorStartSec = 0;
    this.sector1Sec = null;
    this.sector2Sec = null;
    this.sector3Sec = null;
    this.frontLockup = false;
    this.elapsedSimSec = 0;
    this.historyTimer = 0;
    this.seedAiGrid();
    this.seedHistory();
  }

  /**
   * Decoupled 120 Hz fixed-timestep step.
   * Ensures identical vehicle dynamics at 30, 60, 120, or 144+ render FPS.
   */
  step(dtRaw: number, setup: CarSetup): void {
    if (dtRaw <= 0) return;
    this.accumulator += Math.min(dtRaw, MAX_FRAME_DT * 4);
    let steps = 0;
    const maxSteps = 24;
    while (this.accumulator >= FIXED_DT && steps < maxSteps) {
      this.stepSingle(FIXED_DT, setup);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === maxSteps) {
      this.accumulator = 0;
    }
  }

  private stepSingle(dt: number, setup: CarSetup): void {
    const trackLen = getActiveTrackLengthMeters();
    const mass = BASE_CAR_MASS_KG + this.fuelKg;
    const avgTemp =
      (this.tireTemps.fl + this.tireTemps.fr + this.tireTemps.rl + this.tireTemps.rr) * 0.25;
    const grip = computeGripFactor(setup, avgTemp, this.tireWear);

    // Current track sample & curvature
    const currentSample = sampleTrackAt(this.progress);
    const isStraight = currentSample.curvature < 0.0011;

    // DRS opens on fast low-curvature straights in dry/damp conditions
    this.drsActive =
      isStraight &&
      this.throttle > 85 &&
      this.speedMs > 58 &&
      setup.trackWetness < 25 &&
      this.flagStatus === 'green';

    // Dynamic ride height drops with aero downforce
    const estAeroQuick = computeAeroForces(setup, this.speedMs, { drsOpen: this.drsActive });
    const rideHeightMm = Math.max(
      20,
      54 - (estAeroQuick.downforceN / 22000) * (12 / Math.max(3, setup.suspensionStiffness)) * 18
    );

    const aero = computeAeroForces(setup, this.speedMs, {
      drsOpen: this.drsActive,
      rideHeightMm,
    });
    this.downforceN = aero.downforceN;
    this.dragN = aero.dragN;
    this.aeroBalancePct = aero.aeroBalancePct;

    // Longitudinal & lateral weight transfer (used for front/rear grip circle)
    const wt = computeWeightTransfer(mass, this.accelG, this.lateralG);

    // Slip angle estimate from lateral acceleration & corner stiffness
    const normLatLoad = Math.min(1.2, Math.abs(this.lateralG) / 4.2);
    const slipRad = normLatLoad * 0.13 * (1.15 - Math.min(0.4, grip.totalGrip * 0.25));
    const pacejkaLat = pacejkaMagicFormula(slipRad, 10.2, 1.52, 1.02, -0.32);
    this.slipAngleDeg = Number((slipRad * (180 / Math.PI)).toFixed(2));

    // Steering angle estimate from curvature & wheelbase (L = 3.6m)
    const ackermannRad = Math.atan(3.6 * currentSample.curvature);
    const signedCurv = Math.sign(currentSample.signedCurvature);
    this.steeringDeg = Math.max(-28, Math.min(28, (ackermannRad * 180) / Math.PI * 1.45 * signedCurv));

    // Look ahead along the track to determine braking & corner speed limits
    const maxBrakingDecel = (grip.isLocking ? 26 : 36.5) * grip.totalGrip; // m/s^2
    let targetSpeedMs = 104; // ~374 km/h theoretical ceiling

    // Subtle simulated yellow flag caution zone around turn 3 every ~45s
    const flagCycle = this.elapsedSimSec % 65;
    this.flagStatus = flagCycle > 48 && flagCycle < 55 ? 'yellow' : 'green';
    if (this.flagStatus === 'yellow' && this.progress > 0.22 && this.progress < 0.34) {
      targetSpeedMs = Math.min(targetSpeedMs, 58);
    }

    // Pit lane entry check (demonstration limiter right after finish line on every 5th lap)
    this.pitLimiter = this.currentLap % 5 === 0 && this.progress < 0.035;
    if (this.pitLimiter) {
      targetSpeedMs = 22.2; // 80 km/h F1 pit limiter
    }

    const estAero = computeAeroForces(setup, Math.min(this.speedMs, 75));
    const normalF = mass * 9.81 + estAero.downforceN + wt.outerLoadDeltaN * 0.12;
    const maxLatAccel = grip.totalGrip * Math.max(0.85, pacejkaLat) * 1.46 * (normalF / mass);

    for (let i = 0; i < 10; i++) {
      const lookDistM = i * 24;
      const lookProgress = this.progress + lookDistM / trackLen;
      const sample = sampleTrackAt(lookProgress);

      if (sample.curvature > 0.0008) {
        const radiusM = 1 / sample.curvature;
        const cornerLimitMs = Math.sqrt(maxLatAccel * radiusM);

        const entryLimitMs =
          lookDistM <= 1
            ? cornerLimitMs
            : Math.sqrt(cornerLimitMs * cornerLimitMs + 2 * maxBrakingDecel * lookDistM);

        if (entryLimitMs < targetSpeedMs) {
          targetSpeedMs = entryLimitMs;
        }
      }
    }

    // Current track curvature for lateral G
    const currentLatAccel = this.speedMs * this.speedMs * currentSample.curvature;
    this.lateralG = Math.min(5.9, currentLatAccel / 9.81);
    this.trackLimitsWarning = this.lateralG > 4.65 && this.speedMs > 56;

    // Longitudinal control: accelerate (with MGU-K ERS deployment) or brake (with ERS harvest)
    let netAccelMs2 = 0;
    if (this.speedMs > targetSpeedMs + 0.6) {
      const excess = Math.min(1, (this.speedMs - targetSpeedMs) / 14);
      this.brake = Math.round(35 + excess * 65);
      this.throttle = 0;
      this.ersDeployKw = 0;
      // Harvest MGU-K energy under braking
      this.ersChargePct = Math.min(100, this.ersChargePct + (this.brake / 100) * 6.5 * dt);

      this.frontLockup = grip.isLocking && this.brake > 62;
      const lockPenalty = this.frontLockup ? 0.78 : 1.0;
      const aeroBrakeDrag = aero.dragN / mass;
      const engineBraking = 3.2; // m/s^2 ICE + MGU-K regen braking
      netAccelMs2 = -(
        maxBrakingDecel * (0.45 + 0.55 * excess) * lockPenalty +
        aeroBrakeDrag +
        engineBraking
      );
    } else {
      const headroom = targetSpeedMs - this.speedMs;
      const throttleFrac = Math.max(0.25, Math.min(1, headroom / 8));
      this.throttle = Math.round(throttleFrac * 100);
      this.brake = 0;
      this.frontLockup = false;

      // Deploy MGU-K ERS on full throttle above 130 km/h when battery > 12%
      const canDeploy =
        this.throttle > 88 && this.speedMs > 36 && this.ersChargePct > 12 && !this.pitLimiter;
      const ersWatts = canDeploy ? MAX_ERS_DEPLOY_W * throttleFrac : 0;
      this.ersDeployKw = Math.round(ersWatts / 1000);
      if (canDeploy) {
        this.ersChargePct = Math.max(0, this.ersChargePct - 3.6 * dt);
      } else {
        // Gentle MGU-H exhaust recovery on straights
        this.ersChargePct = Math.min(100, this.ersChargePct + 0.9 * dt);
      }

      const totalPowerW = MAX_ENGINE_POWER_W + ersWatts;
      const engineForce =
        Math.min(15200, totalPowerW / Math.max(18, this.speedMs)) * throttleFrac;
      const rollingRes = 180 + (setup.tirePressure < 20 ? 60 : 0);
      const netForce = engineForce - aero.dragN - rollingRes;
      netAccelMs2 = netForce / mass;
    }

    const prevSpeed = this.speedMs;
    this.speedMs = Math.max(18, Math.min(101, this.speedMs + netAccelMs2 * dt));
    this.accelG = (this.speedMs - prevSpeed) / Math.max(0.0005, dt) / 9.81;

    // Update wheel spin visual
    this.wheelRotationRad += (this.speedMs / 0.33) * dt;

    // Gearbox (8-speed) & RPM
    const speedKmh = this.speedMs * 3.6;
    const gearThresholds = [0, 95, 138, 178, 218, 256, 290, 322];
    let g = 1;
    for (let i = gearThresholds.length - 1; i >= 0; i--) {
      if (speedKmh >= gearThresholds[i]) {
        g = i + 1;
        break;
      }
    }
    this.gear = g;
    const low = gearThresholds[g - 1];
    const high = g < 8 ? gearThresholds[g] : 368;
    const gearFrac = Math.max(0, Math.min(1, (speedKmh - low) / Math.max(15, high - low)));
    this.rpm = Math.round(8400 + gearFrac * 4250 + (this.throttle > 50 ? 250 : -300));

    // Tire temperatures (Rule 4 & 6)
    const spec = COMPOUND_SPECS[setup.tireCompound];
    const ambientCool = 26 + (100 - setup.trackWetness) * 0.14;
    const wetCoolFactor = 1 + (setup.trackWetness / 100) * 1.4;
    const loadHeat =
      (this.lateralG * 14 + (this.brake / 100) * 18 + (this.speedMs / 90) * 16) *
      spec.heatRate *
      (1 + (setup.tirePressure - 22) * 0.03);
    const frontLockHeat = this.frontLockup ? 26 : 0;

    const targetFront = ambientCool + (loadHeat + frontLockHeat) / wetCoolFactor + 28;
    const targetRear = ambientCool + (loadHeat + (this.throttle / 100) * 10) / wetCoolFactor + 25;

    const thermRate = 0.28 * dt;
    this.tireTemps.fl += (targetFront - this.tireTemps.fl) * thermRate;
    this.tireTemps.fr += (targetFront * 0.99 - this.tireTemps.fr) * thermRate;
    this.tireTemps.rl += (targetRear - this.tireTemps.rl) * thermRate;
    this.tireTemps.rr += (targetRear * 0.99 - this.tireTemps.rr) * thermRate;

    // Advance track progress
    const dProgress = (this.speedMs * dt) / trackLen;
    const prevProgress = this.progress;
    this.progress = (this.progress + dProgress) % 1;

    // Update AI opponents
    this.stepAiCars(dt, trackLen, targetSpeedMs);

    // Tire wear & fuel burn (Rule 3 & 5)
    const stressMultiplier =
      1 + this.lateralG * 0.18 + (this.frontLockup ? 0.65 : 0) + (setup.suspensionStiffness - 5) * 0.02;
    this.tireWear = Math.max(0, this.tireWear - spec.wearPerLap * dProgress * stressMultiplier);
    this.fuelKg = Math.max(1.5, this.fuelKg - 1.75 * dProgress);

    // Timing, sectors & live delta vs best lap
    this.lapTimeSec += dt;
    this.elapsedSimSec += dt;

    this.lapRecorder.record({
      progress: this.progress, time: this.lapTimeSec, speed: this.speedMs * 3.6,
      throttle: this.throttle, brake: this.brake, gear: this.gear,
    }, this.currentLap);
    const reference = this.bestTrace && sampleLapAt(this.bestTrace.samples, this.progress);
    this.deltaToBestSec = reference && this.progress >= prevProgress
      ? Number((this.lapTimeSec - reference.time).toFixed(3)) : null;

    const newSample = sampleTrackAt(this.progress);
    if (newSample.sector !== this.currentSector) {
      if (this.currentSector === 1 && newSample.sector === 2) {
        this.sector1Sec = this.lapTimeSec - this.sectorStartSec;
        this.sectorStartSec = this.lapTimeSec;
      } else if (this.currentSector === 2 && newSample.sector === 3) {
        this.sector2Sec = this.lapTimeSec - this.sectorStartSec;
        this.sectorStartSec = this.lapTimeSec;
      }
      this.currentSector = newSample.sector;
    }

    // Lap completed
    if (this.progress < prevProgress && this.lapTimeSec > 10) {
      const completed = this.lapRecorder.laps.at(-1);
      const finishTime = completed?.lap === this.currentLap
        ? completed.samples.at(-1)!.time : this.lapTimeSec;
      this.sector3Sec = finishTime - this.sectorStartSec;
      this.lastLapTimeSec = finishTime;
      if (this.bestLapTimeSec === null || finishTime < this.bestLapTimeSec) {
        this.bestLapTimeSec = finishTime;
        if (completed?.lap === this.currentLap) this.bestTrace = completed;
      }
      this.lapTimeSec = Math.max(0, this.lapTimeSec - finishTime);
      this.sectorStartSec = 0;
      this.currentLap += 1;
      this.currentSector = 1;
    }

    // Sample chart history at 10Hz
    this.historyTimer += dt;
    if (this.historyTimer >= 0.1) {
      this.historyTimer -= 0.1;
      this.history.push({
        t: Number(this.elapsedSimSec.toFixed(1)),
        speed: Math.round(this.speedMs * 3.6),
        throttle: this.throttle,
        brake: this.brake,
        tireTempFL: Number(this.tireTemps.fl.toFixed(1)),
        tireTempRL: Number(this.tireTemps.rl.toFixed(1)),
      });
      if (this.history.length > MAX_HISTORY_POINTS) {
        this.history.shift();
      }
    }
  }

  private stepAiCars(dt: number, trackLen: number, playerTargetSpeed: number): void {
    for (const ai of this.aiCars) {
      const target = Math.max(20, Math.min(97, playerTargetSpeed * ai.paceFactor));
      ai.speedMs += (target - ai.speedMs) * Math.min(1, dt * 2.8);
      const prev = ai.progress;
      ai.progress = (ai.progress + (ai.speedMs * dt) / trackLen) % 1;
      if (ai.progress < prev) ai.lap += 1;

      // Simple defensive/overtaking lateral offset when close to the player
      const dist = Math.abs(ai.progress - this.progress);
      const desiredOffset = dist < 0.015 ? (ai.code === 'NOR' ? 1.85 : -1.85) : 0;
      ai.lateralOffset += (desiredOffset - ai.lateralOffset) * Math.min(1, dt * 2.2);
    }

    const playerScore = this.currentLap + this.progress;
    let ahead = 0;
    for (const ai of this.aiCars) {
      if (ai.lap + ai.progress > playerScore) ahead += 1;
    }
    this.racePosition = ahead + 1;
  }

  getSnapshot(): TelemetrySnapshot {
    const trackLen = getActiveTrackLengthMeters();
    const playerScore = this.currentLap + this.progress;

    const allEntries = [
      { id: 'player', score: playerScore },
      ...this.aiCars.map((ai) => ({ id: ai.id, score: ai.lap + ai.progress })),
    ].sort((a, b) => b.score - a.score);

    const posMap = new Map<string, number>();
    allEntries.forEach((e, idx) => posMap.set(e.id, idx + 1));

    const opponents: OpponentSnapshot[] = this.aiCars
      .map((ai) => {
        const scoreDiff = ai.lap + ai.progress - playerScore;
        const gapSec = (scoreDiff * trackLen) / Math.max(25, this.speedMs);
        return {
          id: ai.id,
          code: ai.code,
          teamColor: ai.teamColor,
          position: posMap.get(ai.id) ?? 2,
          trackProgress: ai.progress,
          lap: ai.lap,
          gapSec: Number(gapSec.toFixed(2)),
          compound: ai.compound,
          speedKmh: Math.round(ai.speedMs * 3.6),
        };
      })
      .sort((a, b) => a.position - b.position);

    return {
      speedKmh: Math.round(this.speedMs * 3.6),
      rpm: this.rpm,
      gear: this.gear,
      throttle: this.throttle,
      brake: this.brake,
      steeringDeg: Number(this.steeringDeg.toFixed(1)),
      accelG: Number(this.accelG.toFixed(2)),
      lateralG: Number(this.lateralG.toFixed(2)),
      slipAngleDeg: this.slipAngleDeg,
      tireTemps: {
        fl: Number(this.tireTemps.fl.toFixed(1)),
        fr: Number(this.tireTemps.fr.toFixed(1)),
        rl: Number(this.tireTemps.rl.toFixed(1)),
        rr: Number(this.tireTemps.rr.toFixed(1)),
      },
      tireWear: Number(this.tireWear.toFixed(1)),
      fuelKg: Number(this.fuelKg.toFixed(1)),
      ersChargePct: Math.round(this.ersChargePct),
      ersDeployKw: this.ersDeployKw,
      drsActive: this.drsActive,
      flagStatus: this.flagStatus,
      pitLimiter: this.pitLimiter,
      trackLimitsWarning: this.trackLimitsWarning,
      racePosition: posMap.get('player') ?? this.racePosition,
      totalCars: this.aiCars.length + 1,
      deltaToBestSec: this.deltaToBestSec,
      opponents,
      lapTimeSec: this.lapTimeSec,
      lastLapTimeSec: this.lastLapTimeSec,
      bestLapTimeSec: this.bestLapTimeSec,
      currentLap: this.currentLap,
      currentSector: this.currentSector,
      sector1Sec: this.sector1Sec,
      sector2Sec: this.sector2Sec,
      sector3Sec: this.sector3Sec,
      trackProgress: this.progress,
      frontLockup: this.frontLockup,
      downforceN: Math.round(this.downforceN),
      dragN: Math.round(this.dragN),
      aeroBalancePct: Number(this.aeroBalancePct.toFixed(1)),
    };
  }
}
