import type {
  AllocatorRejectedRoom,
  AllocatorRoomResult,
  AppSettings,
  BenchmarkMetric,
  BenchmarkResult,
  BenchmarkScenario,
  ConsolidationMove,
  CropProfile,
  Decision,
  DecisionAction,
  EthyleneClass,
  Load,
  Passport,
  RadarBooking,
  Region,
  Ripeness,
  Room,
} from '../data/types';
import {
  FORECAST_EVAL_SERIES,
  ML_MEAN_ERROR_PCT,
  MOCK_PLANTS,
  NAIVE_MEAN_ERROR_PCT,
  type RadarPoint,
} from '../engine/forecast';
import { HONEST_LIMITATIONS } from '../engine/simulate';

/* eslint-disable @typescript-eslint/no-explicit-any */

export function mapBackendCrop(p: any): CropProfile {
  const sens = Number(p.heatSensitivity ?? 1);
  return {
    id: String(p.name ?? p.id).toLowerCase(),
    name: String(p.displayName ?? p.name),
    shelfLifeHours: {
      green: Number(p.shelfLifeByRipeness?.green ?? 48),
      turning: Number(p.shelfLifeByRipeness?.turning ?? 30),
      red: Number(p.shelfLifeByRipeness?.red ?? 18),
    },
    heatSensitivity: sens,
    heatFactor: [
      [25, 1.0],
      [30, 1.3],
      [36, 1.6],
      [40, 2.0],
    ],
    lossTable: Array.isArray(p.lossTable)
      ? p.lossTable.map(([r, frac]: [number, number]) => [
          Number(r),
          frac <= 1 ? Math.round(frac * 1000) / 10 : Number(frac),
        ])
      : [
          [0, 0],
          [0.3, 2],
          [0.6, 10],
          [0.8, 30],
          [1, 100],
        ],
    tempMin: Number(p.tempMin ?? 10),
    tempMax: Number(p.tempMax ?? 12),
    humidityMin: Number(p.humidityMin ?? 85),
    humidityMax: Number(p.humidityMax ?? 90),
    ethylene: String(p.ethyleneClass ?? 'NEUTRAL').toLowerCase() as EthyleneClass,
    pricePerTon: Number(p.pricePerTonDzd ?? 16000),
  };
}

export function mapBackendRoom(r: any): Room {
  const cap = Number(r.capacityTons ?? 100);
  const free = Number(r.freeTons ?? Math.max(0, cap - Number(r.usedTons ?? 0)));
  return {
    id: String(r.id),
    name: String(r.name),
    region: String(r.regionName ?? r.site?.region?.name ?? ''),
    regionCode: r.regionCode ?? r.site?.region?.code,
    rented: Boolean(r.isRented),
    capacityTons: cap,
    freeTons: free,
    tempC: Number(r.effectiveTempC ?? r.lastLoggedTempC ?? r.targetTempC ?? 6),
    humidity: Number(r.effectiveHumidityPct ?? r.lastLoggedHumidityPct ?? r.targetHumidityPct ?? 88),
    energyCostPerDay: Math.round(Number(r.energyCostPerTonDayDzd ?? 450) * cap),
    rentPerTonDay: Number(r.rentPerTonDayDzd ?? 0),
    transportPerTon: 600,
    contents: Array.isArray(r.allocations)
      ? r.allocations.map((a: any) => ({
          crop: String(a.cropName ?? 'tomato').toLowerCase(),
          tons: Number(a.tonsAllocated ?? 0),
          entryDate: String(a.enteredAt ?? '').slice(0, 10),
          plannedExit: String(a.plannedExitAt ?? '').slice(0, 10),
        }))
      : [],
  };
}

export function mapBackendLoad(b: any, idx: number): Load {
  const arrivedMs = b.arrivedAt ? Date.parse(b.arrivedAt) : Date.now();
  const hoursSinceHarvest = Math.max(0, Math.round(((Date.now() - arrivedMs) / 3600000) * 10) / 10);

  let status: Load['status'] = 'queued';
  if (b.status === 'EN_ROUTE_FARM') status = 'at_farm';
  else if (b.status === 'PROCESSING') status = 'unloading';
  else if (
    b.status === 'COMPLETED' ||
    b.status === 'IN_COLD_ROOM' ||
    b.status === 'DIVERTED' ||
    b.status === 'REJECTED'
  ) {
    status = 'approved';
  }

  return {
    id: String(b.id),
    crop: String(b.crop?.name ?? 'tomato').toLowerCase(),
    tons: Number(b.tonnage ?? 20),
    originWilaya: String(b.originRegion?.name ?? b.originLabel ?? 'Ain Defla'),
    ripeness: String(b.ripeness ?? 'TURNING').toLowerCase() as Ripeness,
    hoursSinceHarvest,
    status,
    arrivalOrder: Number(b.queuePosition ?? idx + 1),
    expectedArrivalHours: b.status === 'EN_ROUTE_FARM' ? 3 : undefined,
    trucks: Math.max(1, Math.floor(Number(b.trucks ?? 1))),
    travelHours: Math.max(
      0,
      Number(b.travelHours ?? (b.status === 'EN_ROUTE_FARM' ? 3 : 0))
    ),
  };
}

export function mapBackendReceivingDecision(card: any): Decision {
  const costs: Record<string, number | null> = {
    PROCESS: null,
    COLD_ROOM: null,
    DELAY: null,
    DIVERT: null,
  };
  const infeasibleReasons: Record<string, string> = {};

  for (const opt of card.options ?? []) {
    if (opt.isFeasible && opt.totalCostDzd >= 0) {
      costs[opt.action] = Math.round(opt.totalCostDzd);
    } else {
      costs[opt.action] = null;
      if (opt.infeasibleReason) {
        infeasibleReasons[opt.action] = String(opt.infeasibleReason);
      }
    }
  }

  return {
    id: `dec-${card.loadId}`,
    loadId: String(card.loadId),
    action: card.recommendation as DecisionAction,
    roomId: card.recommendedRoomId ?? undefined,
    costs,
    infeasibleReasons,
    reason: String(card.oneLineReason ?? ''),
    status: 'pending',
  };
}

export function mapBackendPassport(p: any): Passport {
  return {
    id: String(p.passportNumber ?? p.id),
    loadId: String(p.batchId),
    crop: String(p.cropName),
    tons: Number(p.tonnage),
    origin: String(p.originLabel),
    entryTime: String(p.entryTime ?? '').replace('T', ' ').slice(0, 16),
    shelfLifeCeiling: String(p.shelfLifeCeiling ?? '').replace('T', ' ').slice(0, 16),
    plannedExit: String(p.plannedExitDate ?? '').slice(0, 10),
    roomId: p.room?.code ?? p.room?.name ?? undefined,
    decidedBy: p.decision?.decidedByName ?? 'Receiving manager',
    synthetic: true,
  };
}

export function mapBackendAllocateResult(
  raw: any,
  roomsById: Record<string, Room>
): {
  recommended: AllocatorRoomResult[];
  rejected: AllocatorRejectedRoom[];
  consolidations: ConsolidationMove[];
} {
  const ranked: any[] = raw.rankedRooms ?? [];
  const recommended: AllocatorRoomResult[] = [];
  const rejected: AllocatorRejectedRoom[] = [];

  for (const item of ranked) {
    const room =
      roomsById[item.roomId] ??
      ({
        id: item.roomId,
        name: item.roomName,
        region: 'Ain Defla',
        rented: Boolean(item.isRented),
        capacityTons: 100,
        freeTons: Number(item.freeTons ?? 0),
        tempC: 4,
        humidity: 90,
        energyCostPerDay: 5000,
        rentPerTonDay: 0,
        transportPerTon: 0,
        contents: [],
      } as Room);

    if (!item.compatible) {
      rejected.push({
        room,
        reason: (item.incompatibilityReasons ?? ['Incompatible']).join('; '),
      });
    } else {
      recommended.push({
        room,
        rank: recommended.length + 1,
        fit: 'compatible',
        fitNote: 'Compatible',
        transportCost: Math.round(item.transportCostDzd ?? 0),
        energyCost: Math.round((item.energyCostDzd ?? 0) + (item.rentCostDzd ?? 0)),
        decayLossCost: Math.round(item.decayLossDzd ?? 0),
        totalCost: Math.round(item.totalCostDzd ?? 0),
        shelfLifeImpactDays: Math.round((item.shelfLifeImpactHours ?? 0) / 24),
        reason: `HiGHS MILP rank #${recommended.length + 1} · Position ${item.roomPosition}`,
      });
    }
  }

  const consolidations: ConsolidationMove[] = (raw.consolidationSuggestions ?? []).map(
    (c: any, idx: number) => ({
      id: `cons-${idx}-${c.fromRoomId}`,
      fromRoomId: c.fromRoomId,
      toRoomId: c.toRoomId,
      crop: c.cropName,
      tons: Number(c.tonsMoved),
      estimatedSavingDzd: Math.round(c.estimatedTotalSavedPerDayDzd ?? 0),
      reason: `Move ${c.tonsMoved} t from ${c.fromRoomCode} to ${c.toRoomCode} to free ${c.fromRoomCode}`,
      batchId: c.batchId,
    })
  );

  return {
    recommended: recommended.slice(0, 5),
    rejected,
    consolidations,
  };
}

export function mapBackendForecastToRadar(
  raw: any,
  rooms: Room[],
  crop: string,
  regionFilter: string,
  horizon: 7 | 14 | 21,
  bookings: RadarBooking[]
) {
  const weeksAll = ['W+1', 'W+2', 'W+3'];
  const weeks = weeksAll.slice(0, horizon === 7 ? 1 : horizon === 14 ? 2 : 3);
  const cropScale = crop === 'all' ? 1 : crop === 'tomato' ? 0.45 : crop === 'potato' ? 0.35 : 0.2;

  const backendRegions: any[] = raw.regions ?? [];
  const regions: Region[] = backendRegions.map((r) => {
    const cap = Math.round(Number(r.availableColdCapacityTons ?? 500));
    const pred21 = Math.round(Number(r.predictedTonsModel ?? cap));
    return {
      name: String(r.regionName),
      capacityTons: cap,
      predicted: [
        { week: 'W+1', tons: Math.round(pred21 * 0.78) },
        { week: 'W+2', tons: Math.round(pred21 * 0.92) },
        { week: 'W+3', tons: pred21 },
      ],
    };
  });

  const filtered = regionFilter === 'all' ? regions : regions.filter((r) => r.name === regionFilter);
  const points: RadarPoint[] = [];
  const deficits: (RadarPoint & { recommendation: string; status: 'open' | 'booked' | 'routed' })[] = [];

  for (const reg of filtered) {
    for (const p of reg.predicted) {
      if (!weeks.includes(p.week)) continue;
      const matching = bookings.filter((b) => b.region === reg.name && b.week === p.week);
      const mitigated = matching.reduce((s, b) => s + b.tons, 0);
      const scaledPred = Math.round(p.tons * cropScale);
      const scaledCap = Math.round(reg.capacityTons * cropScale);
      const effectivePred = Math.max(0, scaledPred - mitigated);
      const diff = effectivePred - scaledCap;
      const pt: RadarPoint = {
        week: p.week,
        region: reg.name,
        predictedTons: effectivePred,
        capacityTons: scaledCap,
        differenceTons: diff,
        isDeficit: diff > 0,
        booked: matching.length > 0,
      };
      points.push(pt);
      const rawDiff = scaledPred - scaledCap;
      if (rawDiff > 0) {
        const latest = matching[matching.length - 1];
        deficits.push({
          ...pt,
          predictedTons: scaledPred,
          differenceTons: rawDiff,
          recommendation:
            rawDiff <= 100
              ? `Pre-book ${rawDiff} t overflow storage in ${reg.name}`
              : `Pre-book or route ${rawDiff} t to nearest processing plant`,
          status: latest ? latest.kind : 'open',
        });
      }
    }
  }

  return {
    points,
    deficits,
    weeks,
    regions,
    rooms,
    plants: MOCK_PLANTS,
    evalSeries: FORECAST_EVAL_SERIES,
    mlMeanErrorPct: ML_MEAN_ERROR_PCT,
    naiveMeanErrorPct: NAIVE_MEAN_ERROR_PCT,
  };
}

export function mapBackendBenchmark(raw: any, scenario: BenchmarkScenario): BenchmarkResult {
  const makeMetric = (
    key: BenchmarkMetric['key'],
    label: string,
    unit: string,
    base: { mean: number; stdDev: number },
    eng: { mean: number; stdDev: number },
    decimals = 0
  ): BenchmarkMetric => {
    const f = 10 ** decimals;
    const round = (v: number) => Math.round(v * f) / f;
    const bMean = round(base.mean);
    const gMean = round(eng.mean);
    const changePct =
      bMean === 0 ? 0 : Math.round(((gMean - bMean) / bMean) * 1000) / 10;

    return {
      key,
      label,
      unit,
      baselineMean: bMean,
      baselineMin: round(Math.max(0, base.mean - base.stdDev)),
      baselineMax: round(base.mean + base.stdDev),
      gateflowMean: gMean,
      gateflowMin: round(Math.max(0, eng.mean - eng.stdDev)),
      gateflowMax: round(eng.mean + eng.stdDev),
      changePct,
    };
  };

  return {
    scenario,
    seeds: Number(raw.seeds ?? 50),
    metrics: [
      makeMetric(
        'spoilageCost',
        'Spoilage cost (DZD)',
        'DZD',
        raw.storage.baselineSpoilageDzd,
        raw.storage.engineSpoilageDzd
      ),
      makeMetric(
        'energyCost',
        'Energy cost (DZD)',
        'DZD',
        raw.storage.baselineEnergyDzd,
        raw.storage.engineEnergyDzd
      ),
      makeMetric(
        'avgWaitHours',
        'Average wait (h)',
        'h',
        raw.receiving.baselineAvgWaitHours,
        raw.receiving.engineAvgWaitHours,
        2
      ),
      makeMetric(
        'maxWaitHours',
        'Maximum wait (h)',
        'h',
        raw.receiving.baselineMaxWaitHours,
        raw.receiving.engineMaxWaitHours,
        2
      ),
      makeMetric(
        'ethyleneIncidents',
        'Ethylene contamination incidents',
        '',
        raw.storage.baselineContaminationIncidents,
        raw.storage.engineContaminationIncidents,
        1
      ),
    ],
    warnings: HONEST_LIMITATIONS,
  };
}

export function mapBackendAssumptions(values: Record<string, number>, factorySite?: any): AppSettings {
  return {
    yardTempC: Number(factorySite?.ambientTempC ?? 36),
    nominalTph: Number(factorySite?.nominalTonsPerHour ?? 100),
    transportPerTonKm: 35,
    divertFactor: Number(values?.divertLossFraction ?? 0.5),
    coldRoomHoldDays: 0.5,
    yardCapacityTrucks: Math.max(
      1,
      Math.min(50, Math.floor(Number(values?.yard_capacity_trucks ?? 4)))
    ),
  };
}
