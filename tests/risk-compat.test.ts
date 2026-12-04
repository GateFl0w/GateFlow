import { describe, expect, it } from 'vitest';
import { checkCompatibility, deriveRoomPosition, isCompatible } from '../src/engine/compat';
import {
  classifyRiskBand,
  computeRisk,
  effectiveCapacityTph,
  lossFraction,
  waitHours,
} from '../src/engine/risk';
import { AssumptionValues, CropProfileInput, RoomInput } from '../src/engine/types';

const tomatoCrop: CropProfileInput = {
  id: 'crop-tomato',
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

const potatoCrop: CropProfileInput = {
  id: 'crop-potato',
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

describe('risk and compat engine', () => {
  it('risk increases monotonically with wait time and interpolates lossTable', () => {
    const cap = effectiveCapacityTph({
      siteId: 's1',
      siteName: 'Factory',
      nominalTonsPerHour: 10,
      fractionOfHourDown: 0.2,
      activeBreakdowns: [{ fractionDown: 0.5, startedAtIso: '2026-01-01T00:00:00Z', endedAtIso: null }],
    });
    expect(cap).toBeCloseTo(4, 5);

    const wShort = waitHours(8, cap);
    const wLong = waitHours(32, cap);
    const rShort = computeRisk(wShort, tomatoCrop.heatSensitivity, 36);
    const rLong = computeRisk(wLong, tomatoCrop.heatSensitivity, 36);

    expect(rLong).toBeGreaterThan(rShort);
    expect(lossFraction(rLong, tomatoCrop.lossTable)).toBeGreaterThan(
      lossFraction(rShort, tomatoCrop.lossTable)
    );
    expect(classifyRiskBand(0.85, assumptions)).toBe('CRITICAL');
  });

  it('rejects a potato load from a room containing apples (ethylene conflict)', () => {
    const roomWithApples: RoomInput = {
      id: 'r1',
      code: 'R1',
      name: 'Room 1',
      siteId: 's1',
      siteName: 'Hub',
      regionId: 'reg1',
      isRented: false,
      capacityTons: 100,
      usedTons: 40,
      freeTons: 60,
      tempC: 6,
      humidityPct: 92,
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 500,
      transportCostPerTonDzd: 1000,
      status: 'AVAILABLE',
      contents: [
        {
          batchId: 'b-apple',
          cropName: 'apple',
          ethyleneClass: 'EMITTER',
          tonsAllocated: 40,
          enteredAtIso: '2026-01-01T00:00:00Z',
          plannedExitAtIso: '2026-01-20T00:00:00Z',
          shelfLifeCeilingAtIso: '2026-02-01T00:00:00Z',
        },
      ],
    };

    const res = checkCompatibility(potatoCrop, roomWithApples);
    expect(res.compatible).toBe(false);
    expect(res.reasons.some((r) => r.toLowerCase().includes('ethylene'))).toBe(true);
  });

  it('rejects a tomato load from a 2 C room (chilling injury)', () => {
    const coldRoom2C: RoomInput = {
      id: 'r2',
      code: 'R2',
      name: '2C Room',
      siteId: 's1',
      siteName: 'Hub',
      regionId: 'reg1',
      isRented: false,
      capacityTons: 100,
      usedTons: 0,
      freeTons: 100,
      tempC: 2,
      humidityPct: 92,
      rentPerTonDayDzd: 0,
      energyCostPerTonDayDzd: 600,
      transportCostPerTonDzd: 1000,
      status: 'AVAILABLE',
      contents: [],
    };

    expect(isCompatible(tomatoCrop, coldRoom2C)).toBe(false);
  });

  it('derives FIFO/FEFO room position from plannedExitAt', () => {
    const exits = [
      '2026-05-02T00:00:00Z',
      '2026-05-10T00:00:00Z',
      '2026-05-30T00:00:00Z',
    ];
    expect(deriveRoomPosition('2026-05-02T00:00:00Z', exits)).toBe('DOOR');
    expect(deriveRoomPosition('2026-05-10T00:00:00Z', exits)).toBe('MIDDLE');
    expect(deriveRoomPosition('2026-05-30T00:00:00Z', exits)).toBe('BACK');
  });
});
