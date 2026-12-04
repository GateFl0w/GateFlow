import { describe, expect, it } from 'vitest';
import cropsData from '../data/crops.json';
import loadsData from '../data/loads.json';
import { DEFAULT_SETTINGS } from '../data/seed';
import type { CropProfile, Load } from '../data/types';
import {
  planArrivals,
  recommendDeparture,
  recommendHold,
  yardOccupancy,
} from './dispatch';

const crops = cropsData as CropProfile[];
const seededLoads = loadsData as Load[];
const tomato = crops.find((c) => c.id === 'tomato')!;

const seedParams = {
  loads: seededLoads,
  crops,
  settings: { ...DEFAULT_SETTINGS, yardCapacityTrucks: 4 },
  fractionDown: 0.4,
};

function makeLoad(overrides: Partial<Load>): Load {
  return {
    id: 'L-TEST',
    crop: 'tomato',
    tons: 10,
    originWilaya: 'Ain Defla',
    ripeness: 'green',
    hoursSinceHarvest: 0,
    status: 'at_farm',
    arrivalOrder: 1,
    trucks: 1,
    travelHours: 0,
    ...overrides,
  };
}

describe('dispatch yard occupancy', () => {
  it('counts on-site trucks and releases them as the queue clears', () => {
    expect(yardOccupancy(seedParams, 0)).toBe(6);
    expect(yardOccupancy(seedParams, 1)).toBe(5);
    expect(yardOccupancy(seedParams, 3)).toBe(3);
    expect(yardOccupancy(seedParams, 5)).toBe(0);
  });

  it('does not count trucks still at the farm before they depart', () => {
    const plan = planArrivals(seedParams);
    expect(plan.loadsWaiting).toBe(3);
    expect(plan.trucksOnSiteNow).toBe(6);
    expect(plan.peakOccupancy).toBe(6);
  });
});

describe('dispatch departure recommendations', () => {
  it('recommends the earliest feasible departure below the risk threshold', () => {
    const params = {
      loads: [
        makeLoad({
          id: 'L-QUEUE',
          status: 'queued',
          tons: 10,
          arrivalOrder: 1,
        }),
      ],
      crops,
      settings: { ...DEFAULT_SETTINGS, nominalTph: 10, yardCapacityTrucks: 3 },
      fractionDown: 0,
    };
    const load = makeLoad({ id: 'L-FARM', tons: 10, travelHours: 0 });
    params.loads = [...params.loads, load];

    const rec = recommendDeparture(params, load);
    expect(rec.status).toBe('recommended');
    expect(rec.departureHour).toBe(0);
    expect(rec.feasible).toBe(true);
    expect(rec.highRisk).toBe(false);
    expect(rec.riskAtArrival!).toBeLessThan(0.6);
  });

  it('returns no feasible departure when every slot overloads the yard', () => {
    const load = makeLoad({ id: 'L-BIG', trucks: 2, travelHours: 0 });
    const params = {
      loads: [load],
      crops,
      settings: { ...DEFAULT_SETTINGS, nominalTph: 10, yardCapacityTrucks: 1 },
      fractionDown: 0,
    };

    const rec = recommendDeparture(params, load);
    expect(rec.status).toBe('no_feasible');
    expect(rec.departureHour).toBeNull();
    expect(rec.reason).toBe('No feasible departure within 12 h');
    expect(rec.options.every((o) => !o.feasible)).toBe(true);
  });

  it('marks a feasible departure as high risk when no slot is below 0.60', () => {
    const load = makeLoad({ id: 'L-OLD', hoursSinceHarvest: 100, travelHours: 0 });
    const params = {
      loads: [load],
      crops,
      settings: { ...DEFAULT_SETTINGS, nominalTph: 10, yardCapacityTrucks: 5 },
      fractionDown: 0,
    };

    const rec = recommendDeparture(params, load);
    expect(rec.status).toBe('recommended');
    expect(rec.highRisk).toBe(true);
    expect(rec.riskAtArrival!).toBeGreaterThanOrEqual(0.6);
    expect(rec.reason).toContain('at or above 0.60');
  });

  it('treats a zero-truck yard as line stopped with no departure', () => {
    const load = makeLoad({ id: 'L-NO-YARD', trucks: 1 });
    const params = {
      loads: [load],
      crops,
      settings: { ...DEFAULT_SETTINGS, nominalTph: 10, yardCapacityTrucks: 0 },
      fractionDown: 0,
    };

    const rec = recommendDeparture(params, load);
    expect(rec.status).toBe('line_stopped');
    expect(rec.departureHour).toBeNull();
    expect(rec.reason).toContain('yard capacity is 0');

    const plan = planArrivals(params);
    expect(plan.lineStopped).toBe(true);
    expect(plan.hold).toBeNull();
  });

  it('returns a 12 h capped, line-stopped result when capacity is 0', () => {
    const load = makeLoad({ id: 'L-STOPPED' });
    const params = {
      loads: [makeLoad({ id: 'L-QUEUE', status: 'queued' }), load],
      crops,
      settings: { ...DEFAULT_SETTINGS, nominalTph: 10 },
      fractionDown: 1,
    };

    const rec = recommendDeparture(params, load);
    expect(rec.status).toBe('line_stopped');
    expect(rec.departureHour).toBeNull();
    expect(rec.reason).toContain('Line stopped');

    const plan = planArrivals(params);
    expect(plan.lineStopped).toBe(true);
    expect(plan.occupancy.every((p) => p.trucks === 1)).toBe(true);
    expect(plan.hold).toBeNull();
  });
});

describe('dispatch hold recommendation', () => {
  it('recommends the first hour with room for one more truck', () => {
    const hold = recommendHold(seedParams);
    expect(hold).not.toBeNull();
    expect(hold!.untilHour).toBe(3);

    const plan = planArrivals(seedParams);
    expect(plan.hold?.untilHour).toBe(3);
    expect(plan.occupancy.some((p) => p.overCapacity)).toBe(true);
  });

  it('returns null when the yard never exceeds capacity', () => {
    const params = {
      loads: [makeLoad({ id: 'L-QUEUE', status: 'unloading', tons: 5 })],
      crops,
      settings: { ...DEFAULT_SETTINGS, nominalTph: 10, yardCapacityTrucks: 4 },
      fractionDown: 0,
    };
    expect(recommendHold(params)).toBeNull();
  });
});

describe('dispatch seed and determinism', () => {
  it('shows a later departure and a hold on the default seed', () => {
    const plan = planArrivals(seedParams);
    const later = plan.arrivals.find((a) => a.load.id === 'L-110');
    expect(later?.departureHour).toBeGreaterThan(0);
    expect(plan.hold).not.toBeNull();
  });

  it('is deterministic for the same inputs', () => {
    expect(planArrivals(seedParams)).toEqual(planArrivals(seedParams));
  });
});

describe('dispatch DELAY cost', () => {
  it('prices the recommended departure with the shared DELAY cost', () => {
    const load = seededLoads.find((l) => l.id === 'L-110')!;
    const rec = recommendDeparture(seedParams, load);
    const option = rec.options.find((o) => o.departureHour === rec.departureHour)!;
    expect(rec.costDzd).toBe(option.costDzd);
    expect(rec.costDzd).toBeGreaterThanOrEqual(0);
  });
});
