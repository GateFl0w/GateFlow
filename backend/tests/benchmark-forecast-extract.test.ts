import { describe, expect, it } from 'vitest';
import { runBenchmark } from '../src/engine/benchmark';
import { extractLoadDraft } from '../src/engine/extract';
import { generateRegionalForecasts } from '../src/engine/forecast';
import { AssumptionValues, CropProfileInput } from '../src/engine/types';

const crops: CropProfileInput[] = [
  {
    id: 'c-tom',
    name: 'tomato',
    displayName: 'Tomato',
    shelfLifeByRipeness: { green: 168, turning: 96, red: 36 },
    heatSensitivity: 1.35,
    lossTable: [
      [0.0, 0.0],
      [0.3, 0.08],
      [0.6, 0.25],
      [0.8, 0.55],
      [1.0, 0.95],
    ],
    tempMin: 12,
    tempMax: 15,
    humidityMin: 85,
    humidityMax: 95,
    ethyleneClass: 'EMITTER',
    pricePerTonDzd: 65000,
    isAssumed: true,
  },
  {
    id: 'c-pot',
    name: 'potato',
    displayName: 'Potato',
    shelfLifeByRipeness: { green: 720, turning: 480, red: 240 },
    heatSensitivity: 0.45,
    lossTable: [
      [0.0, 0.0],
      [0.3, 0.03],
      [0.6, 0.12],
      [0.8, 0.3],
      [1.0, 0.7],
    ],
    tempMin: 4,
    tempMax: 8,
    humidityMin: 90,
    humidityMax: 95,
    ethyleneClass: 'SENSITIVE',
    pricePerTonDzd: 55000,
    isAssumed: true,
  },
  {
    id: 'c-app',
    name: 'apple',
    displayName: 'Apple',
    shelfLifeByRipeness: { green: 1440, turning: 960, red: 480 },
    heatSensitivity: 0.6,
    lossTable: [
      [0.0, 0.0],
      [0.3, 0.04],
      [0.6, 0.15],
      [0.8, 0.38],
      [1.0, 0.8],
    ],
    tempMin: 0,
    tempMax: 4,
    humidityMin: 90,
    humidityMax: 95,
    ethyleneClass: 'EMITTER',
    pricePerTonDzd: 140000,
    isAssumed: true,
  },
];

const assumptions: AssumptionValues = {
  defaultRentPerTonDayDzd: 950,
  defaultEnergyPerTonDayDzd: 500,
  defaultTransportPerTonDzd: 2500,
  qualityCutoffRiskThreshold: 0.85,
  lineStarvationCostPerTonDzd: 4500,
  divertLossFraction: 0.9,
  unplacedPenaltyPerTonDzd: 500000,
  mediumRiskThreshold: 0.25,
  highRiskThreshold: 0.55,
  criticalRiskThreshold: 0.8,
};

describe('benchmark, forecast, and extraction engines', () => {
  it('benchmark is reproducible with the same seed', async () => {
    const runA = await runBenchmark(crops, assumptions, 5, 12345);
    const runB = await runBenchmark(crops, assumptions, 5, 12345);

    expect(runA).toEqual(runB);
    expect(runA.seeds).toBe(5);
    expect(runA.storage.engineContaminationIncidents.mean).toBe(0);
    expect(runA.isSynthetic).toBe(true);
    expect(runA.assumption).toBe(true);
  });

  it('forecast compares regression MAE vs naive baseline and flags capacity deficits', () => {
    const report = generateRegionalForecasts(
      [
        {
          regionId: 'r1',
          regionCode: 'DZ-44',
          regionName: 'Ain Defla',
          availableColdCapacityTons: 150,
          primaryCropName: 'tomato',
        },
      ],
      999
    );

    expect(report.isSynthetic).toBe(true);
    expect(report.assumption).toBe(true);
    expect(report.regions).toHaveLength(1);
    expect(report.regions[0].modelMae).toBeGreaterThanOrEqual(0);
    expect(report.regions[0].baselineMae).toBeGreaterThanOrEqual(0);
    expect(report.regions[0].hasDeficit).toBe(report.regions[0].deficitTons > 0);
  });

  it('extracts Darija/French load drafts and compares against keyword baseline', () => {
    const res = extractLoadDraft(
      'Salam 22t tomate turning jayin a 14:30 camion 44-902',
      ['tomato', 'potato', 'apple']
    );

    expect(res.structured.crop).toBe('tomato');
    expect(res.structured.tons).toBe(22);
    expect(res.structured.timeText).toBe('14:30');
    expect(res.structured.truckId).toBe('44-902');
    expect(res.structured.needsHumanConfirm).toBe(true);
    expect(res.keywordBaseline.crop).toBeNull();
  });
});
