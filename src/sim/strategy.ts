import { COMPOUND_SPECS, predictLapTime } from './physics';
import type {
  CarSetup,
  StrategyLapPoint,
  StrategyPlan,
  StrategyResult,
  TireCompound,
  WeatherScenario,
} from '../types/sim';

export const PIT_STOP_LOSS_SEC = 22.5;
export const FUEL_BURN_PER_LAP_KG = 1.75;

export function getWeatherWetnessAtLap(
  scenario: WeatherScenario,
  lap: number,
  totalLaps: number
): number {
  switch (scenario) {
    case 'dry':
      return 0;
    case 'light-rain':
      return 42;
    case 'heavy-rain':
      return 84;
    case 'mid-race-shower': {
      const start = Math.round(totalLaps * 0.35);
      const peak = Math.round(totalLaps * 0.55);
      const end = Math.round(totalLaps * 0.78);
      if (lap < start || lap > end) return 0;
      if (lap <= peak) {
        return Math.round(((lap - start) / Math.max(1, peak - start)) * 65);
      }
      return Math.round(((end - lap) / Math.max(1, end - peak)) * 65);
    }
  }
}

export function simulateStrategy(
  plan: StrategyPlan,
  raceLaps: number,
  weather: WeatherScenario,
  baseSetup: CarSetup
): StrategyResult {
  const lapTimes: number[] = [];
  const cumulativeTimes: number[] = [];

  let cumulative = 0;
  let stintIdx = 0;
  let tireWearRemaining = 100;
  const startingFuel = raceLaps * FUEL_BURN_PER_LAP_KG + 2;

  for (let lap = 1; lap <= raceLaps; lap++) {
    // Check if we pit at the end of the previous lap (entering this stint)
    while (
      stintIdx < plan.stints.length - 1 &&
      lap > plan.stints[stintIdx].endLap
    ) {
      stintIdx++;
      tireWearRemaining = 100;
      cumulative += PIT_STOP_LOSS_SEC;
    }

    const compound = plan.stints[stintIdx].compound;
    const wetness = getWeatherWetnessAtLap(weather, lap, raceLaps);
    const fuelKg = Math.max(2, startingFuel - (lap - 1) * FUEL_BURN_PER_LAP_KG);

    const lapSetup: CarSetup = {
      ...baseSetup,
      tireCompound: compound,
      trackWetness: wetness,
    };

    const pred = predictLapTime(lapSetup, fuelKg, tireWearRemaining);
    // Out-lap / in-lap minor traffic/cold tire delta
    const lapTime = pred.lapTimeSec;
    lapTimes.push(Number(lapTime.toFixed(3)));
    cumulative += lapTime;
    cumulativeTimes.push(Number(cumulative.toFixed(3)));

    const spec = COMPOUND_SPECS[compound];
    // Wet tires wear faster on a dry track
    const dryPenalty =
      (compound === 'intermediate' || compound === 'wet') && wetness < 12 ? 1.7 : 1.0;
    tireWearRemaining = Math.max(5, tireWearRemaining - spec.wearPerLap * dryPenalty);
  }

  const pitStops = Math.max(0, plan.stints.length - 1);
  return {
    planId: plan.id,
    totalTimeSec: Number(cumulative.toFixed(2)),
    pitStops,
    avgLapSec: Number((cumulative / raceLaps).toFixed(3)),
    isFastest: false,
    lapTimes,
    cumulativeTimes,
  };
}

export function compareStrategies(
  plans: StrategyPlan[],
  raceLaps: number,
  weather: WeatherScenario,
  baseSetup: CarSetup
): { results: StrategyResult[]; chartData: StrategyLapPoint[] } {
  const results = plans.map((p) => simulateStrategy(p, raceLaps, weather, baseSetup));

  let fastestTime = Infinity;
  let fastestIdx = 0;
  results.forEach((r, idx) => {
    if (r.totalTimeSec < fastestTime) {
      fastestTime = r.totalTimeSec;
      fastestIdx = idx;
    }
  });
  if (results[fastestIdx]) {
    results[fastestIdx].isFastest = true;
  }

  // Gap chart relative to Strategy A (index 0)
  const chartData: StrategyLapPoint[] = [];
  for (let i = 0; i < raceLaps; i++) {
    const lap = i + 1;
    const baseCum = results[0]?.cumulativeTimes[i] ?? 0;
    const point: StrategyLapPoint = {
      lap,
      wetness: getWeatherWetnessAtLap(weather, lap, raceLaps),
    };
    results.forEach((r) => {
      point[r.planId] = Number((r.cumulativeTimes[i] - baseCum).toFixed(2));
    });
    chartData.push(point);
  }

  return { results, chartData };
}

export interface OptimizedPlans {
  oneStop: StrategyPlan;
  oneStopResult: StrategyResult;
  twoStop: StrategyPlan;
  twoStopResult: StrategyResult;
}

/**
 * Searches 1-stop and 2-stop compound & pit-lap combinations
 * to find the fastest race strategy under the given weather.
 */
export function optimizeStrategies(
  raceLaps: number,
  weather: WeatherScenario,
  baseSetup: CarSetup
): OptimizedPlans {
  const compounds: TireCompound[] =
    weather === 'dry'
      ? ['soft', 'medium', 'hard']
      : weather === 'heavy-rain'
        ? ['wet', 'intermediate']
        : ['soft', 'medium', 'hard', 'intermediate', 'wet'];

  let bestOne: StrategyPlan = {
    id: 'opt-1',
    name: 'Optimal 1-Stop',
    color: '#ef4444',
    stints: [
      { compound: 'medium', endLap: Math.round(raceLaps * 0.45) },
      { compound: 'hard', endLap: raceLaps },
    ],
  };
  let bestOneRes = simulateStrategy(bestOne, raceLaps, weather, baseSetup);

  // Coarse + fine search for 1-stop
  const step1 = Math.max(2, Math.floor(raceLaps / 10));
  for (const c1 of compounds) {
    for (const c2 of compounds) {
      for (let pit = Math.max(4, Math.floor(raceLaps * 0.25)); pit <= Math.floor(raceLaps * 0.78); pit += step1) {
        const candidate: StrategyPlan = {
          id: 'opt-1',
          name: 'Optimal 1-Stop',
          color: '#ef4444',
          stints: [
            { compound: c1, endLap: pit },
            { compound: c2, endLap: raceLaps },
          ],
        };
        const res = simulateStrategy(candidate, raceLaps, weather, baseSetup);
        if (res.totalTimeSec < bestOneRes.totalTimeSec) {
          bestOne = candidate;
          bestOneRes = res;
        }
      }
    }
  }

  let bestTwo: StrategyPlan = {
    id: 'opt-2',
    name: 'Optimal 2-Stop',
    color: '#22c55e',
    stints: [
      { compound: 'soft', endLap: Math.round(raceLaps * 0.3) },
      { compound: 'soft', endLap: Math.round(raceLaps * 0.65) },
      { compound: 'medium', endLap: raceLaps },
    ],
  };
  let bestTwoRes = simulateStrategy(bestTwo, raceLaps, weather, baseSetup);

  const step2 = Math.max(3, Math.floor(raceLaps / 7));
  for (const c1 of compounds) {
    for (const c2 of compounds) {
      for (const c3 of compounds) {
        for (let p1 = Math.max(4, Math.floor(raceLaps * 0.2)); p1 <= Math.floor(raceLaps * 0.48); p1 += step2) {
          for (let p2 = p1 + Math.max(4, Math.floor(raceLaps * 0.22)); p2 <= Math.floor(raceLaps * 0.82); p2 += step2) {
            const candidate: StrategyPlan = {
              id: 'opt-2',
              name: 'Optimal 2-Stop',
              color: '#22c55e',
              stints: [
                { compound: c1, endLap: p1 },
                { compound: c2, endLap: p2 },
                { compound: c3, endLap: raceLaps },
              ],
            };
            const res = simulateStrategy(candidate, raceLaps, weather, baseSetup);
            if (res.totalTimeSec < bestTwoRes.totalTimeSec) {
              bestTwo = candidate;
              bestTwoRes = res;
            }
          }
        }
      }
    }
  }

  return {
    oneStop: bestOne,
    oneStopResult: bestOneRes,
    twoStop: bestTwo,
    twoStopResult: bestTwoRes,
  };
}
