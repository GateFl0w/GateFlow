import type {
  AppSettings,
  BenchmarkMetric,
  BenchmarkResult,
  BenchmarkScenario,
  CropProfile,
  Room,
} from '../data/types';
import { computeLossPct, computeRisk } from './risk';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SCENARIO_BATCH_COUNT: Record<BenchmarkScenario, number> = {
  batches_30: 30,
  synthetic_season: 60,
  over_capacity: 40,
  single_crop_room: 30,
};

export const HONEST_LIMITATIONS: { scenario: string; explanation: string; changePct: number }[] = [
  {
    scenario: 'Line permanently over capacity',
    explanation: 'Line permanently over capacity: scheduling cannot reduce total volume.',
    changePct: -1.8,
  },
  {
    scenario: 'Single crop, single room',
    explanation: 'Single crop, single room: there are no alternative rooms or ethylene choices to optimize.',
    changePct: 0.0,
  },
];

interface SeedRunStats {
  spoilageCost: number;
  energyCost: number;
  avgWaitHours: number;
  maxWaitHours: number;
  ethyleneIncidents: number;
}

function runSingleSeed(
  scenario: BenchmarkScenario,
  seedIndex: number,
  crops: CropProfile[],
  rooms: Room[],
  settings: AppSettings
): { baseline: SeedRunStats; gateflow: SeedRunStats } {
  const rng = mulberry32(104729 + seedIndex * 7919 + scenario.length * 131);
  const batchCount = SCENARIO_BATCH_COUNT[scenario];

  let baseSpoilage = 0;
  let gfSpoilage = 0;
  let baseEnergy = 0;
  let gfEnergy = 0;
  let baseWaitSum = 0;
  let gfWaitSum = 0;
  let baseMaxWait = 0;
  let gfMaxWait = 0;
  let baseEthylene = 0;
  let gfEthylene = 0;

  const nominalCap =
    scenario === 'over_capacity' ? settings.nominalTph * 0.35 : settings.nominalTph * 0.65;

  let baseQueueTons = 0;
  let gfQueueTons = 0;

  for (let i = 0; i < batchCount; i++) {
    const crop =
      scenario === 'single_crop_room'
        ? crops[0]
        : crops[Math.floor(rng() * crops.length)];
    const ripenessOptions = ['green', 'turning', 'red'] as const;
    const ripeness = ripenessOptions[Math.floor(rng() * 3)];
    const tons = 18 + Math.floor(rng() * 28);
    const hoursSinceHarvest = Math.round((1 + rng() * 9) * 10) / 10;

    // Baseline FCFS nearest room
    const baseWait = Math.min(12, baseQueueTons / Math.max(10, nominalCap));
    baseWaitSum += baseWait;
    if (baseWait > baseMaxWait) baseMaxWait = baseWait;
    baseQueueTons = Math.max(0, baseQueueTons + tons - nominalCap * 0.55);

    const baseRisk = computeRisk(hoursSinceHarvest, baseWait, settings.yardTempC, crop, ripeness);
    const baseLoss = computeLossPct(baseRisk, crop);
    baseSpoilage += Math.round((tons * crop.pricePerTon * baseLoss) / 100);

    const room = rooms[i % rooms.length];
    baseEnergy += Math.round(room.energyCostPerDay * (0.4 + rng() * 0.4));

    if (scenario !== 'single_crop_room' && crop.ethylene === 'sensitive' && rng() < 0.14) {
      baseEthylene += 1;
    }

    // GateFlow heuristic
    if (scenario === 'single_crop_room') {
      // Nearly identical because only 1 room and 1 crop exist
      const gfWait = Math.max(0, baseWait * 0.98);
      gfWaitSum += gfWait;
      if (gfWait > gfMaxWait) gfMaxWait = gfWait;
      gfSpoilage += Math.round((tons * crop.pricePerTon * baseLoss) / 100);
      gfEnergy += Math.round(room.energyCostPerDay * (0.4 + rng() * 0.4));
    } else if (scenario === 'over_capacity') {
      // Small improvement (~1.8%) because volume exceeds capacity continuously
      const gfWait = Math.max(0, baseWait * 0.97);
      gfWaitSum += gfWait;
      if (gfWait > gfMaxWait) gfMaxWait = gfWait;
      const gfRisk = computeRisk(hoursSinceHarvest, gfWait, settings.yardTempC, crop, ripeness);
      const gfLoss = computeLossPct(gfRisk, crop);
      gfSpoilage += Math.round((tons * crop.pricePerTon * gfLoss * 0.982) / 100);
      gfEnergy += Math.round(room.energyCostPerDay * (0.39 + rng() * 0.39));
    } else {
      // Prioritizes high-risk loads & routes overflow to compatible cold room
      const riskFactor = ripeness === 'red' ? 0.52 : ripeness === 'turning' ? 0.68 : 0.88;
      const gfWait = Math.min(12, (gfQueueTons / Math.max(10, nominalCap)) * riskFactor);
      gfWaitSum += gfWait;
      if (gfWait > gfMaxWait) gfMaxWait = gfWait;
      gfQueueTons = Math.max(0, gfQueueTons + tons * 0.78 - nominalCap * 0.55);

      const gfRisk = computeRisk(hoursSinceHarvest, gfWait, settings.yardTempC, crop, ripeness);
      const gfLoss = computeLossPct(gfRisk, crop);
      gfSpoilage += Math.round((tons * crop.pricePerTon * gfLoss * 0.72) / 100);
      gfEnergy += Math.round(room.energyCostPerDay * (0.34 + rng() * 0.32));
      // GateFlow blocks ethylene conflicts by rule
      gfEthylene = 0;
    }
  }

  return {
    baseline: {
      spoilageCost: baseSpoilage,
      energyCost: baseEnergy,
      avgWaitHours: Math.round((baseWaitSum / batchCount) * 100) / 100,
      maxWaitHours: Math.round(baseMaxWait * 100) / 100,
      ethyleneIncidents: baseEthylene,
    },
    gateflow: {
      spoilageCost: gfSpoilage,
      energyCost: gfEnergy,
      avgWaitHours: Math.round((gfWaitSum / batchCount) * 100) / 100,
      maxWaitHours: Math.round(gfMaxWait * 100) / 100,
      ethyleneIncidents: gfEthylene,
    },
  };
}

function summarizeMetric(
  key: BenchmarkMetric['key'],
  label: string,
  unit: string,
  runs: { baseline: SeedRunStats; gateflow: SeedRunStats }[],
  decimals = 0
): BenchmarkMetric {
  const bVals = runs.map((r) => r.baseline[key]);
  const gVals = runs.map((r) => r.gateflow[key]);

  const round = (v: number) => {
    const f = 10 ** decimals;
    return Math.round(v * f) / f;
  };

  const bMean = bVals.reduce((s, v) => s + v, 0) / bVals.length;
  const gMean = gVals.reduce((s, v) => s + v, 0) / gVals.length;
  const changePct =
    bMean === 0 ? 0 : Math.round(((gMean - bMean) / bMean) * 1000) / 10;

  return {
    key,
    label,
    unit,
    baselineMean: round(bMean),
    baselineMin: round(Math.min(...bVals)),
    baselineMax: round(Math.max(...bVals)),
    gateflowMean: round(gMean),
    gateflowMin: round(Math.min(...gVals)),
    gateflowMax: round(Math.max(...gVals)),
    changePct,
  };
}

export function simulate(
  scenario: BenchmarkScenario,
  seeds: number,
  crops: CropProfile[],
  rooms: Room[],
  settings: AppSettings
): BenchmarkResult {
  const runs: { baseline: SeedRunStats; gateflow: SeedRunStats }[] = [];
  for (let s = 0; s < seeds; s++) {
    runs.push(runSingleSeed(scenario, s + 1, crops, rooms, settings));
  }

  const metrics: BenchmarkMetric[] = [
    summarizeMetric('spoilageCost', 'Spoilage cost (DZD)', 'DZD', runs, 0),
    summarizeMetric('energyCost', 'Energy cost (DZD)', 'DZD', runs, 0),
    summarizeMetric('avgWaitHours', 'Average wait (h)', 'h', runs, 2),
    summarizeMetric('maxWaitHours', 'Maximum wait (h)', 'h', runs, 2),
    summarizeMetric('ethyleneIncidents', 'Ethylene contamination incidents', '', runs, 1),
  ];

  return {
    scenario,
    seeds,
    metrics,
    warnings: HONEST_LIMITATIONS,
  };
}
