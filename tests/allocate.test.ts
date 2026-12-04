import { describe, expect, it } from 'vitest';
import { allocateBatches, suggestConsolidation } from '../src/engine/allocate';
import { AssumptionValues, BatchLoadInput, CropProfileInput, RoomInput } from '../src/engine/types';

const tomato: CropProfileInput = {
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
};

const potato: CropProfileInput = {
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
};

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

describe('HiGHS allocate engine', () => {
  it('never exceeds room freeTons and reports unplaced tons when demand exceeds capacity', async () => {
    const rooms: RoomInput[] = [
      {
        id: 'r1',
        code: 'R1',
        name: 'Warm Room 1',
        siteId: 's1',
        siteName: 'Site 1',
        regionId: 'reg1',
        isRented: false,
        capacityTons: 50,
        usedTons: 20,
        freeTons: 30,
        tempC: 13.5,
        humidityPct: 90,
        rentPerTonDayDzd: 0,
        energyCostPerTonDayDzd: 420,
        transportCostPerTonDzd: 500,
        status: 'AVAILABLE',
        contents: [],
      },
      {
        id: 'r2',
        code: 'R2',
        name: 'Potato 6C Room',
        siteId: 's1',
        siteName: 'Site 1',
        regionId: 'reg1',
        isRented: true,
        capacityTons: 100,
        usedTons: 0,
        freeTons: 100,
        tempC: 6,
        humidityPct: 92,
        rentPerTonDayDzd: 900,
        energyCostPerTonDzd: 500,
        transportCostPerTonDzd: 800,
        status: 'AVAILABLE',
        contents: [],
      },
    ];

    const load: BatchLoadInput = {
      id: 'l1',
      batchCode: 'B1',
      originLabel: 'Farm 1',
      originRegionId: 'reg1',
      destinationSiteId: 's1',
      crop: tomato,
      tonnage: 45,
      ripeness: 'TURNING',
      remainingShelfLifeHours: 96,
      ambientTempC: 34,
      targetStorageDays: 3,
      isDispatched: true,
      queuePosition: 1,
    };

    const result = await allocateBatches(
      [load],
      rooms,
      assumptions,
      { tomato, potato },
      { l1: '2026-06-05T00:00:00Z' }
    );

    expect(result.method).toContain('MILP');
    expect(result.placements).toHaveLength(1);
    expect(result.placements[0].roomId).toBe('r1');
    expect(result.placements[0].tonsPlaced).toBeCloseTo(30, 2);
    expect(result.unplaced).toHaveLength(1);
    expect(result.unplaced[0].unplacedTons).toBeCloseTo(15, 2);
  });

  it('suggests consolidation moves that free a whole room', () => {
    const rooms: RoomInput[] = [
      {
        id: 'r-small',
        code: 'R-SMALL',
        name: 'Rented Partial',
        siteId: 's1',
        siteName: 'Site 1',
        regionId: 'reg1',
        isRented: true,
        capacityTons: 100,
        usedTons: 15,
        freeTons: 85,
        tempC: 13,
        humidityPct: 90,
        rentPerTonDayDzd: 900,
        energyCostPerTonDayDzd: 500,
        transportCostPerTonDzd: 1000,
        status: 'AVAILABLE',
        contents: [
          {
            batchId: 'b1',
            cropName: 'tomato',
            ethyleneClass: 'EMITTER',
            tonsAllocated: 15,
            enteredAtIso: '2026-06-01T00:00:00Z',
            plannedExitAtIso: '2026-06-04T00:00:00Z',
            shelfLifeCeilingAtIso: '2026-06-07T00:00:00Z',
          },
        ],
      },
      {
        id: 'r-target',
        code: 'R-TARGET',
        name: 'Owned Buffer',
        siteId: 's1',
        siteName: 'Site 1',
        regionId: 'reg1',
        isRented: false,
        capacityTons: 80,
        usedTons: 20,
        freeTons: 60,
        tempC: 13.5,
        humidityPct: 89,
        rentPerTonDayDzd: 0,
        energyCostPerTonDayDzd: 420,
        transportCostPerTonDzd: 0,
        status: 'AVAILABLE',
        contents: [
          {
            batchId: 'b2',
            cropName: 'tomato',
            ethyleneClass: 'EMITTER',
            tonsAllocated: 20,
            enteredAtIso: '2026-06-01T00:00:00Z',
            plannedExitAtIso: '2026-06-05T00:00:00Z',
            shelfLifeCeilingAtIso: '2026-06-07T00:00:00Z',
          },
        ],
      },
    ];

    const moves = suggestConsolidation(rooms, { tomato, potato });
    expect(moves).toHaveLength(1);
    expect(moves[0].fromRoomId).toBe('r-small');
    expect(moves[0].toRoomId).toBe('r-target');
    expect(moves[0].freesWholeRoom).toBe(true);
    expect(moves[0].estimatedTotalSavedPerDayDzd).toBeGreaterThan(0);
  });
});
