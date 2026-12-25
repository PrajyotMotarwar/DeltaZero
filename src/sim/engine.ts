import {
  BASE_CAR_MASS_KG,
  COMPOUND_SPECS,
  MAX_ENGINE_POWER_W,
  computeAeroForces,
  computeGripFactor,
} from './physics';
import { getActiveTrackLengthMeters, sampleTrackAt } from './track';
import type { CarSetup, TelemetryPoint, TelemetrySnapshot } from '../types/sim';

const MAX_HISTORY_POINTS = 100; // 10 seconds at 10Hz

export class SimulationEngine {
  // Mutable physics state (outside React)
  progress = 0.01; // 0..1 around track
  speedMs = 65; // ~234 km/h rolling start
  rpm = 10800;
  gear = 6;
  throttle = 100;
  brake = 0;
  accelG = 0.4;
  lateralG = 0;
  tireTemps = { fl: 92, fr: 92, rl: 90, rr: 90 };
  tireWear = 100; // % remaining
  fuelKg = 55;
  lapTimeSec = 0;
  lastLapTimeSec: number | null = null;
  bestLapTimeSec: number | null = null;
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

  history: TelemetryPoint[] = [];
  private historyTimer = 0;

  constructor() {
    this.seedHistory();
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
    this.progress = 0.01;
    this.speedMs = 62;
    this.rpm = 10500;
    this.gear = 5;
    this.throttle = 100;
    this.brake = 0;
    this.accelG = 0.5;
    this.lateralG = 0;
    this.tireTemps = {
      fl: startTemp,
      fr: startTemp,
      rl: startTemp - 2,
      rr: startTemp - 2,
    };
    this.tireWear = 100;
    this.fuelKg = 55;
    this.lapTimeSec = 0;
    this.lastLapTimeSec = null;
    this.bestLapTimeSec = null;
    this.currentLap = 1;
    this.currentSector = 1;
    this.sectorStartSec = 0;
    this.sector1Sec = null;
    this.sector2Sec = null;
    this.sector3Sec = null;
    this.frontLockup = false;
    this.elapsedSimSec = 0;
    this.historyTimer = 0;
    this.seedHistory();
  }

  step(dtRaw: number, setup: CarSetup): void {
    if (dtRaw <= 0) return;
    // Sub-step if dt is large (e.g., 4x speed) for numerical stability
    const subSteps = dtRaw > 0.03 ? Math.ceil(dtRaw / 0.02) : 1;
    const dt = dtRaw / subSteps;

    for (let s = 0; s < subSteps; s++) {
      this.stepSingle(dt, setup);
    }
  }

  private stepSingle(dt: number, setup: CarSetup): void {
    const mass = BASE_CAR_MASS_KG + this.fuelKg;
    const avgTemp =
      (this.tireTemps.fl + this.tireTemps.fr + this.tireTemps.rl + this.tireTemps.rr) * 0.25;
    const grip = computeGripFactor(setup, avgTemp, this.tireWear);
    const aero = computeAeroForces(setup, this.speedMs);

    this.downforceN = aero.downforceN;
    this.dragN = aero.dragN;
    this.aeroBalancePct = aero.aeroBalancePct;

    // Look ahead along the track to determine braking & corner speed limits
    const maxBrakingDecel = (grip.isLocking ? 26 : 36) * grip.totalGrip; // m/s^2
    let targetSpeedMs = 102; // ~367 km/h theoretical ceiling

    // Check 14 lookahead horizons up to 240m ahead
    for (let i = 0; i < 14; i++) {
      const lookDistM = i * 17;
      const lookProgress = this.progress + lookDistM / getActiveTrackLengthMeters();
      const sample = sampleTrackAt(lookProgress);

      if (sample.curvature > 0.0008) {
        const radiusM = 1 / sample.curvature;
        // Estimate corner speed at that curvature with aero downforce
        const estAero = computeAeroForces(setup, Math.min(this.speedMs, 75));
        const normalF = mass * 9.81 + estAero.downforceN;
        const maxLatAccel = grip.totalGrip * 1.48 * (normalF / mass);
        const cornerLimitMs = Math.sqrt(maxLatAccel * radiusM);

        // Required entry speed to decelerate down to cornerLimitMs over lookDistM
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
    const currentSample = sampleTrackAt(this.progress);
    const currentLatAccel = this.speedMs * this.speedMs * currentSample.curvature;
    this.lateralG = Math.min(5.8, currentLatAccel / 9.81);

    // Longitudinal control: accelerate or brake
    let netAccelMs2 = 0;
    if (this.speedMs > targetSpeedMs + 0.6) {
      // Braking phase
      const excess = Math.min(1, (this.speedMs - targetSpeedMs) / 14);
      this.brake = Math.round(35 + excess * 65);
      this.throttle = 0;
      this.frontLockup = grip.isLocking && this.brake > 62;
      const lockPenalty = this.frontLockup ? 0.78 : 1.0;
      const aeroBrakeDrag = aero.dragN / mass;
      netAccelMs2 = -(maxBrakingDecel * (0.45 + 0.55 * excess) * lockPenalty + aeroBrakeDrag);
    } else {
      // Throttle / corner-hold phase
      const headroom = targetSpeedMs - this.speedMs;
      const throttleFrac = Math.max(0.25, Math.min(1, headroom / 8));
      this.throttle = Math.round(throttleFrac * 100);
      this.brake = 0;
      this.frontLockup = false;

      // Engine force limited by power/speed and traction
      const engineForce =
        Math.min(14500, MAX_ENGINE_POWER_W / Math.max(18, this.speedMs)) * throttleFrac;
      const rollingRes = 180 + (setup.tirePressure < 20 ? 60 : 0);
      const netForce = engineForce - aero.dragN - rollingRes;
      netAccelMs2 = netForce / mass;
    }

    const prevSpeed = this.speedMs;
    this.speedMs = Math.max(18, Math.min(99, this.speedMs + netAccelMs2 * dt));
    this.accelG = (this.speedMs - prevSpeed) / Math.max(0.001, dt) / 9.81;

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
    const high = g < 8 ? gearThresholds[g] : 365;
    const gearFrac = Math.max(0, Math.min(1, (speedKmh - low) / Math.max(15, high - low)));
    this.rpm = Math.round(8400 + gearFrac * 4200 + (this.throttle > 50 ? 250 : -300));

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
    const dProgress = (this.speedMs * dt) / getActiveTrackLengthMeters();
    const prevProgress = this.progress;
    this.progress = (this.progress + dProgress) % 1;

    // Tire wear & fuel burn (Rule 3 & 5)
    const stressMultiplier =
      1 + this.lateralG * 0.18 + (this.frontLockup ? 0.65 : 0) + (setup.suspensionStiffness - 5) * 0.02;
    this.tireWear = Math.max(0, this.tireWear - spec.wearPerLap * dProgress * stressMultiplier);
    this.fuelKg = Math.max(1.5, this.fuelKg - 1.75 * dProgress);

    // Timing & sectors
    this.lapTimeSec += dt;
    this.elapsedSimSec += dt;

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
      this.sector3Sec = this.lapTimeSec - this.sectorStartSec;
      this.lastLapTimeSec = this.lapTimeSec;
      if (this.bestLapTimeSec === null || this.lapTimeSec < this.bestLapTimeSec) {
        this.bestLapTimeSec = this.lapTimeSec;
      }
      this.lapTimeSec = 0;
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

  getSnapshot(): TelemetrySnapshot {
    return {
      speedKmh: Math.round(this.speedMs * 3.6),
      rpm: this.rpm,
      gear: this.gear,
      throttle: this.throttle,
      brake: this.brake,
      accelG: Number(this.accelG.toFixed(2)),
      lateralG: Number(this.lateralG.toFixed(2)),
      tireTemps: {
        fl: Number(this.tireTemps.fl.toFixed(1)),
        fr: Number(this.tireTemps.fr.toFixed(1)),
        rl: Number(this.tireTemps.rl.toFixed(1)),
        rr: Number(this.tireTemps.rr.toFixed(1)),
      },
      tireWear: Number(this.tireWear.toFixed(1)),
      fuelKg: Number(this.fuelKg.toFixed(1)),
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
