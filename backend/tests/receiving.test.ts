import { describe, expect, it } from 'vitest';
import { planReceiving } from '../src/engine/receiving';
import {
  AssumptionValues,
  BatchLoadInput,
  CropProfileInput,
  FactoryCapacityInput,
  RoomInput,
} from '../src/engine/types';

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

const factory: FactoryCapacityInput = {
  siteId: 's1',
  siteName: 'Test Factory',
  nominalTonsPerHour: 10,
  fractionOfHourDown: 0,
  activeBreakdowns: [],
};

describe('receiving heuristic planner', () => {
  it('never exceeds cold room capacity across multiple queued loads', () => {
    const rooms: RoomInput[] = [
      {
        id: 'r1',
        code: 'R1',
        name: 'Small Warm Room',
        siteId: 's1',
        siteName: 'Hub',
        regionId: 'reg1',
        isRented: true,
        capacityTons: 25,
        usedTons: 0,
        freeTons: 25,
        tempC: 13.5,
        humidityPct: 90,
        rentPerTonDayDzd: 900,
        energyCostPerTonDayDzd: 450,
        transportCostPerTonDzd: 500,
        status: 'AVAILABLE',
        contents: [],
      },
    ];

    const queue: BatchLoadInput[] = [
      {
        id: 'l1',
        batchCode: 'Q1',
        originLabel: 'Farm A',
        originRegionId: 'reg1',
        destinationSiteId: 's1',
        crop: tomato,
        tonnage: 20,
        ripeness: 'GREEN',
        remainingShelfLifeHours: 168,
        ambientTempC: 35,
        targetStorageDays: 1,
        isDispatched: true,
        queuePosition: 1,
      },
      {
        id: 'l2',
        batchCode: 'Q2',
        originLabel: 'Farm B',
        originRegionId: 'reg1',
        destinationSiteId: 's1',
        crop: tomato,
        tonnage: 20,
        ripeness: 'RED',
        remainingShelfLifeHours: 20,
        ambientTempC: 36,
        targetStorageDays: 1,
        isDispatched: true,
        queuePosition: 2,
      },
      {
        id: 'l3',
        batchCode: 'Q3',
        originLabel: 'Farm C',
        originRegionId: 'reg1',
        destinationSiteId: 's1',
        crop: tomato,
        tonnage: 20,
        ripeness: 'RED',
        remainingShelfLifeHours: 20,
        ambientTempC: 36,
        targetStorageDays: 1,
        isDispatched: true,
        queuePosition: 3,
      },
    ];

    const plan = planReceiving(queue, rooms, factory, assumptions, '2026-06-01T08:00:00Z');
    const coldRoomAssignedTons = plan.decisionCards
      .filter((c) => c.recommendation === 'COLD_ROOM')
      .reduce((sum, c) => sum + c.tonnage, 0);

    expect(coldRoomAssignedTons).toBeLessThanOrEqual(25);
    expect(plan.method).toContain('Heuristic');
  });

  it('disallows DELAY for dispatched loads and flags DIVERT as needsSignoff', () => {
    const queue: BatchLoadInput[] = [
      {
        id: 'l-front',
        batchCode: 'Q-FRONT',
        originLabel: 'Farm Front',
        originRegionId: 'reg1',
        destinationSiteId: 's1',
        crop: tomato,
        tonnage: 100,
        ripeness: 'GREEN',
        remainingShelfLifeHours: 168,
        ambientTempC: 32,
        targetStorageDays: 1,
        isDispatched: true,
        queuePosition: 1,
      },
      {
        id: 'l-dispatched-critical',
        batchCode: 'Q-CRIT',
        originLabel: 'Farm Late',
        originRegionId: 'reg1',
        destinationSiteId: 's1',
        crop: tomato,
        tonnage: 15,
        ripeness: 'RED',
        remainingShelfLifeHours: 12,
        ambientTempC: 38,
        targetStorageDays: 1,
        isDispatched: true,
        queuePosition: 2,
      },
      {
        id: 'l-farm',
        batchCode: 'Q-FARM',
        originLabel: 'Farm Not Dispatched',
        originRegionId: 'reg1',
        destinationSiteId: 's1',
        crop: tomato,
        tonnage: 15,
        ripeness: 'RED',
        remainingShelfLifeHours: 12,
        ambientTempC: 38,
        targetStorageDays: 1,
        isDispatched: false,
        queuePosition: 3,
      },
    ];

    const plan = planReceiving(queue, [], factory, assumptions, '2026-06-01T08:00:00Z');

    const dispatchedCard = plan.decisionCards.find((c) => c.loadId === 'l-dispatched-critical')!;
    const delayOptDispatched = dispatchedCard.options.find((o) => o.action === 'DELAY')!;
    const divertOptDispatched = dispatchedCard.options.find((o) => o.action === 'DIVERT')!;
    expect(delayOptDispatched.isFeasible).toBe(false);
    expect(divertOptDispatched.isFeasible).toBe(true);
    expect(divertOptDispatched.needsSignoff).toBe(true);

    const farmCard = plan.decisionCards.find((c) => c.loadId === 'l-farm')!;
    const delayOptFarm = farmCard.options.find((o) => o.action === 'DELAY')!;
    expect(delayOptFarm.isFeasible).toBe(true);
  });
});
