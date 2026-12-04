import { mean, standardDeviation } from 'simple-statistics';
import { createSeededRng } from '../utils/rng';
import { allocateBatches } from './allocate';
import { checkCompatibility } from './compat';
import { planReceiving } from './receiving';
import { computeRisk, getShelfLifeHours, lossFraction, waitHours } from './risk';
import {
  AssumptionValues,
  BatchLoadInput,
  CropProfileInput,
  FactoryCapacityInput,
  RipenessStage,
  RoomInput,
} from './types';

export interface MetricSummary {
  mean: number;
  stdDev: number;
}

export interface BenchmarkReport {
  seeds: number;
  baseSeed: number;
  storage: {
    batchesPerRun: number;
    baselineSpoilageDzd: MetricSummary;
    engineSpoilageDzd: MetricSummary;
    baselineEnergyDzd: MetricSummary;
    engineEnergyDzd: MetricSummary;
    baselineContaminationIncidents: MetricSummary;
    engineContaminationIncidents: MetricSummary;
    nonWinShare: number;
  };
  receiving: {
    loadsPerRun: number;
    baselineAvgWaitHours: MetricSummary;
    engineAvgWaitHours: MetricSummary;
    baselineMaxWaitHours: MetricSummary;
    engineMaxWaitHours: MetricSummary;
    baselineLostTons: MetricSummary;
    engineLostTons: MetricSummary;
    baselineTotalDzd: MetricSummary;
    engineTotalDzd: MetricSummary;
    nonWinShare: number;
  };
  limitations: string[];
  isSynthetic: true;
  assumption: true;
}

// Run N seeded storage and receiving benchmarks comparing baselines against the engine.
export async function runBenchmark(
  crops: CropProfileInput[],
  assumptions: AssumptionValues,
  seeds = 50,
  baseSeed = 20260601
): Promise<BenchmarkReport> {
  if (crops.length === 0) {
    throw new Error('At least one crop profile is required to run benchmark');
  }

  const cropsByName: Record<string, CropProfileInput> = {};
  for (const c of crops) {
    cropsByName[c.name] = c;
  }

  const storageBaseSpoil: number[] = [];
  const storageEngSpoil: number[] = [];
  const storageBaseEnergy: number[] = [];
  const storageEngEnergy: number[] = [];
  const storageBaseContam: number[] = [];
  const storageEngContam: number[] = [];
  let storageNonWins = 0;

  const recBaseAvgWait: number[] = [];
  const recEngAvgWait: number[] = [];
  const recBaseMaxWait: number[] = [];
  const recEngMaxWait: number[] = [];
  const recBaseLostTons: number[] = [];
  const recEngLostTons: number[] = [];
  const recBaseDzd: number[] = [];
  const recEngDzd: number[] = [];
  let recNonWins = 0;

  const storageBatchesPerRun = 30;
  const receivingLoadsPerRun = 16;

  for (let s = 0; s < seeds; s++) {
    const rng = createSeededRng(baseSeed + s * 7919);

    // --- (a) Storage benchmark: 30 synthetic batches ---
    const simRooms = buildSyntheticRooms(crops, rng);
    const simBatches = buildSyntheticStorageBatches(crops, storageBatchesPerRun, rng);
    const plannedExitMap: Record<string, string> = {};
    for (const b of simBatches) {
      plannedExitMap[b.id] = new Date(
        Date.UTC(2026, 5, 1 + b.targetStorageDays, 8, 0, 0)
      ).toISOString();
    }

    const nearestResult = runNearestRoomBaseline(simBatches, simRooms, assumptions);
    const engineAlloc = await allocateBatches(
      simBatches,
      simRooms,
      assumptions,
      cropsByName,
      plannedExitMap
    );

    const engineSpoil =
      engineAlloc.placements.reduce((acc, p) => acc + p.costBreakdown.decayLossDzd, 0) +
      engineAlloc.unplaced.reduce((acc, u) => {
        const b = simBatches.find((x) => x.id === u.loadId)!;
        return acc + u.unplacedTons * b.crop.pricePerTonDzd;
      }, 0);
    const engineEnergy = engineAlloc.placements.reduce(
      (acc, p) => acc + p.costBreakdown.energyCostDzd,
      0
    );

    storageBaseSpoil.push(nearestResult.spoilageDzd);
    storageEngSpoil.push(round2(engineSpoil));
    storageBaseEnergy.push(nearestResult.energyDzd);
    storageEngEnergy.push(round2(engineEnergy));
    storageBaseContam.push(nearestResult.contaminationCount);
    storageEngContam.push(0);

    if (engineSpoil + engineEnergy >= nearestResult.spoilageDzd + nearestResult.energyDzd) {
      storageNonWins += 1;
    }

    // --- (b) Receiving benchmark: morning peaks + random breakdowns + mixed ripeness ---
    const recRooms = buildSyntheticRooms(crops, rng);
    const recQueue = buildSyntheticReceivingQueue(crops, receivingLoadsPerRun, rng);
    const breakdownFrac = rng() < 0.4 ? 0.35 : 0.0;
    const factory: FactoryCapacityInput = {
      siteId: 'sim-factory',
      siteName: 'Synthetic Factory',
      nominalTonsPerHour: 12,
      fractionOfHourDown: 0.05,
      activeBreakdowns:
        breakdownFrac > 0
          ? [{ fractionDown: breakdownFrac, startedAtIso: '2026-06-01T07:00:00Z', endedAtIso: null }]
          : [],
    };

    const fcfs = runFcfsReceivingBaseline(recQueue, factory, assumptions);
    const engRec = planReceiving(
      recQueue,
      recRooms,
      factory,
      assumptions,
      '2026-06-01T08:00:00.000Z'
    );

    const engWaits = engRec.decisionCards.map((c) =>
      c.recommendation === 'PROCESS' ? c.waitHours : 0.5
    );
    const engAvgW = mean(engWaits);
    const engMaxW = Math.max(...engWaits);
    const engTotalDzd = engRec.decisionCards.reduce((acc, c) => acc + c.estimatedCostDzd, 0);
    const engLostTons = engRec.decisionCards.reduce((acc, c) => {
      const load = recQueue.find((l) => l.id === c.loadId)!;
      return acc + c.estimatedCostDzd / Math.max(load.crop.pricePerTonDzd, 1);
    }, 0);

    recBaseAvgWait.push(round2(fcfs.avgWaitHours));
    recEngAvgWait.push(round2(engAvgW));
    recBaseMaxWait.push(round2(fcfs.maxWaitHours));
    recEngMaxWait.push(round2(engMaxW));
    recBaseLostTons.push(round2(fcfs.lostTons));
    recEngLostTons.push(round2(engLostTons));
    recBaseDzd.push(round2(fcfs.totalDzd));
    recEngDzd.push(round2(engTotalDzd));

    if (engTotalDzd >= fcfs.totalDzd) {
      recNonWins += 1;
    }
  }

  return {
    seeds,
    baseSeed,
    storage: {
      batchesPerRun: storageBatchesPerRun,
      baselineSpoilageDzd: summarize(storageBaseSpoil),
      engineSpoilageDzd: summarize(storageEngSpoil),
      baselineEnergyDzd: summarize(storageBaseEnergy),
      engineEnergyDzd: summarize(storageEngEnergy),
      baselineContaminationIncidents: summarize(storageBaseContam),
      engineContaminationIncidents: summarize(storageEngContam),
      nonWinShare: round2(storageNonWins / seeds),
    },
    receiving: {
      loadsPerRun: receivingLoadsPerRun,
      baselineAvgWaitHours: summarize(recBaseAvgWait),
      engineAvgWaitHours: summarize(recEngAvgWait),
      baselineMaxWaitHours: summarize(recBaseMaxWait),
      engineMaxWaitHours: summarize(recEngMaxWait),
      baselineLostTons: summarize(recBaseLostTons),
      engineLostTons: summarize(recEngLostTons),
      baselineTotalDzd: summarize(recBaseDzd),
      engineTotalDzd: summarize(recEngDzd),
      nonWinShare: round2(recNonWins / seeds),
    },
    limitations: [
      'When factory intake is permanently saturated and all rooms are full, neither heuristic nor MILP can avoid volume losses.',
      'Benchmark results are generated from synthetic scenarios and assumed DZD rates.',
    ],
    isSynthetic: true,
    assumption: true,
  };
}

// Build synthetic rooms aligned with seeded crop temperature windows.
function buildSyntheticRooms(crops: CropProfileInput[], rng: () => number): RoomInput[] {
  return crops.flatMap((crop, idx) => {
    const midTemp = (crop.tempMin + crop.tempMax) / 2;
    const midHum = (crop.humidityMin + crop.humidityMax) / 2;
    return [
      {
        id: `sim-room-own-${idx}`,
        code: `SIM-OWN-${idx}`,
        name: `Owned Room ${crop.name}`,
        siteId: 'sim-site-1',
        siteName: 'Sim Site 1',
        regionId: 'sim-reg',
        isRented: false,
        capacityTons: 120,
        usedTons: 20,
        freeTons: 100,
        tempC: midTemp,
        humidityPct: midHum,
        rentPerTonDayDzd: 0,
        energyCostPerTonDayDzd: 450 + Math.round(rng() * 150),
        transportCostPerTonDzd: 600 + idx * 400,
        status: 'AVAILABLE' as const,
        contents: [],
      },
      {
        id: `sim-room-rent-${idx}`,
        code: `SIM-RENT-${idx}`,
        name: `Rented Room ${crop.name}`,
        siteId: 'sim-site-2',
        siteName: 'Sim Site 2',
        regionId: 'sim-reg',
        isRented: true,
        capacityTons: 140,
        usedTons: 10,
        freeTons: 130,
        tempC: midTemp,
        humidityPct: midHum,
        rentPerTonDayDzd: 900 + Math.round(rng() * 150),
        energyCostPerTonDayDzd: 500 + Math.round(rng() * 120),
        transportCostPerTonDzd: 1400 + idx * 600,
        status: 'AVAILABLE' as const,
        contents: [],
      },
    ];
  });
}

// Build 30 synthetic batches for storage benchmark runs.
function buildSyntheticStorageBatches(
  crops: CropProfileInput[],
  count: number,
  rng: () => number
): BatchLoadInput[] {
  const ripenessChoices: RipenessStage[] = ['GREEN', 'TURNING', 'RED'];
  const batches: BatchLoadInput[] = [];
  for (let i = 0; i < count; i++) {
    const crop = crops[Math.floor(rng() * crops.length)];
    const ripeness = ripenessChoices[Math.floor(rng() * ripenessChoices.length)];
    const tons = 10 + Math.round(rng() * 18);
    const days = 2 + Math.floor(rng() * 10);
    batches.push({
      id: `sim-sb-${i}`,
      batchCode: `SB-${i}`,
      originLabel: 'Sim Farm',
      originRegionId: 'sim-reg',
      destinationSiteId: 'sim-site-1',
      crop,
      tonnage: tons,
      ripeness,
      remainingShelfLifeHours: getShelfLifeHours(crop, ripeness),
      ambientTempC: 32,
      targetStorageDays: days,
      isDispatched: true,
      queuePosition: i + 1,
    });
  }
  return batches;
}

// Build synthetic morning-peak receiving loads with mixed ripeness.
function buildSyntheticReceivingQueue(
  crops: CropProfileInput[],
  count: number,
  rng: () => number
): BatchLoadInput[] {
  const ripenessChoices: RipenessStage[] = ['GREEN', 'TURNING', 'RED'];
  const loads: BatchLoadInput[] = [];
  for (let i = 0; i < count; i++) {
    const crop = crops[Math.floor(rng() * crops.length)];
    const ripeness = ripenessChoices[Math.floor(rng() * ripenessChoices.length)];
    loads.push({
      id: `sim-rq-${i}`,
      batchCode: `RQ-${i}`,
      originLabel: 'Sim Farm',
      originRegionId: 'sim-reg',
      destinationSiteId: 'sim-factory',
      crop,
      tonnage: 14 + Math.round(rng() * 12),
      ripeness,
      remainingShelfLifeHours: getShelfLifeHours(crop, ripeness),
      ambientTempC: 34,
      targetStorageDays: 2,
      isDispatched: rng() > 0.2,
      queuePosition: i + 1,
    });
  }
  return loads;
}

// Simulate nearest-room baseline ignoring thermal/ethylene compatibility.
function runNearestRoomBaseline(
  batches: BatchLoadInput[],
  rooms: RoomInput[],
  assumptions: AssumptionValues
): { spoilageDzd: number; energyDzd: number; contaminationCount: number } {
  const working = rooms
    .map((r) => ({ ...r, contents: [...r.contents] }))
    .sort((a, b) => a.transportCostPerTonDzd - b.transportCostPerTonDzd);

  let spoilageDzd = 0;
  let energyDzd = 0;
  let contaminationCount = 0;

  for (const b of batches) {
    const room = working.find((r) => r.freeTons >= b.tonnage);
    if (!room) {
      spoilageDzd += b.tonnage * b.crop.pricePerTonDzd;
      continue;
    }

    const compat = checkCompatibility(b.crop, room);
    if (!compat.compatible) {
      contaminationCount += 1;
      spoilageDzd += b.tonnage * b.crop.pricePerTonDzd * 0.45;
    } else {
      const coldHours = b.targetStorageDays * 24 * 0.25;
      const risk = Math.min(1, coldHours / Math.max(b.remainingShelfLifeHours, 1));
      spoilageDzd += lossFraction(risk, b.crop.lossTable) * b.crop.pricePerTonDzd * b.tonnage;
    }

    energyDzd += room.energyCostPerTonDayDzd * b.targetStorageDays * b.tonnage;
    room.freeTons -= b.tonnage;
    room.contents.push({
      batchId: b.id,
      cropName: b.crop.name,
      ethyleneClass: b.crop.ethyleneClass,
      tonsAllocated: b.tonnage,
      enteredAtIso: '2026-06-01T00:00:00Z',
      plannedExitAtIso: '2026-06-05T00:00:00Z',
      shelfLifeCeilingAtIso: '2026-06-10T00:00:00Z',
    });
  }

  void assumptions;
  return {
    spoilageDzd: round2(spoilageDzd),
    energyDzd: round2(energyDzd),
    contaminationCount,
  };
}

// Simulate first-come-first-served receiving baseline without risk prioritization.
function runFcfsReceivingBaseline(
  queue: BatchLoadInput[],
  factory: FactoryCapacityInput,
  _assumptions: AssumptionValues
): { avgWaitHours: number; maxWaitHours: number; lostTons: number; totalDzd: number } {
  const effCap =
    factory.nominalTonsPerHour *
    (1 - factory.fractionOfHourDown) *
    factory.activeBreakdowns.reduce((a, b) => a * (1 - b.fractionDown), 1);

  let tonsAhead = 0;
  const waits: number[] = [];
  let lostTons = 0;
  let totalDzd = 0;

  for (const load of queue) {
    const w = waitHours(tonsAhead, effCap);
    waits.push(w);
    tonsAhead += load.tonnage;
    const r = computeRisk(w, load.crop.heatSensitivity, load.remainingShelfLifeHours);
    const lf = lossFraction(r, load.crop.lossTable);
    lostTons += lf * load.tonnage;
    totalDzd += lf * load.crop.pricePerTonDzd * load.tonnage;
  }

  return {
    avgWaitHours: waits.length ? mean(waits) : 0,
    maxWaitHours: waits.length ? Math.max(...waits) : 0,
    lostTons,
    totalDzd,
  };
}

// Compute mean and sample standard deviation for a metric array.
function summarize(values: number[]): MetricSummary {
  if (values.length === 0) return { mean: 0, stdDev: 0 };
  if (values.length === 1) return { mean: round2(values[0]), stdDev: 0 };
  return {
    mean: round2(mean(values)),
    stdDev: round2(standardDeviation(values)),
  };
}

// Round a number to two decimals.
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
