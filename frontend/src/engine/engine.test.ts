import { describe, expect, it } from 'vitest';
import cropsData from '../data/crops.json';
import loadsData from '../data/loads.json';
import roomsData from '../data/rooms.json';
import { DEFAULT_SETTINGS } from '../data/seed';
import type { CropProfile, Load, Room } from '../data/types';
import { allocateBatch } from './allocator';
import { interpolate } from './interpolate';
import { computeLoadOptions } from './options';
import { planReceivingBoard } from './planner';
import { computeLossPct, computeRisk, computeWaitHours, getEffectiveCapacity } from './risk';
import { simulate } from './simulate';

const crops = cropsData as CropProfile[];
const rooms = roomsData as Room[];
const loads = loadsData as Load[];
const tomato = crops.find((c) => c.id === 'tomato')!;
const potato = crops.find((c) => c.id === 'potato')!;
const apple = crops.find((c) => c.id === 'apple')!;

describe('interpolate', () => {
  it('interpolates linearly and clamps outside bounds', () => {
    const pts: [number, number][] = [
      [25, 1.0],
      [30, 1.3],
      [36, 1.6],
      [40, 2.0],
    ];
    expect(interpolate(pts, 20)).toBe(1.0);
    expect(interpolate(pts, 25)).toBe(1.0);
    expect(interpolate(pts, 27.5)).toBeCloseTo(1.15, 5);
    expect(interpolate(pts, 36)).toBe(1.6);
    expect(interpolate(pts, 45)).toBe(2.0);
  });
});

describe('risk and lossPct', () => {
  it('computes effective capacity and wait hours with 0-capacity 12h cap', () => {
    expect(getEffectiveCapacity(100, 0.4)).toBe(60);
    expect(computeWaitHours(120, 60)).toEqual({ waitHours: 2, lineStopped: false });
    expect(computeWaitHours(120, 0)).toEqual({ waitHours: 12, lineStopped: true });
  });

  it('computes clamped risk from harvest age, wait, temperature and ripeness', () => {
    // (7 + 0.4) * 1.6 * 1.0 / 18 = 0.6577...
    const r = computeRisk(7, 0.4, 36, tomato, 'red');
    expect(r).toBeCloseTo(0.6578, 3);
    expect(computeRisk(30, 5, 40, tomato, 'red')).toBe(1);
    expect(computeRisk(0, 0, 25, tomato, 'green')).toBe(0);
  });

  it('interpolates lossPct along crop loss table', () => {
    expect(computeLossPct(0, tomato)).toBe(0);
    expect(computeLossPct(0.3, tomato)).toBe(2);
    expect(computeLossPct(0.6, tomato)).toBe(10);
    expect(computeLossPct(0.7, tomato)).toBeCloseTo(20, 5);
    expect(computeLossPct(1.0, tomato)).toBe(100);
  });
});

describe('option costs', () => {
  it('computes PROCESS, COLD_ROOM, DELAY (null for queued), and DIVERT (null below 0.9)', () => {
    const cropsById = { tomato, potato, apple };
    const roomFreeMap = Object.fromEntries(rooms.map((r) => [r.id, r.freeTons]));

    const queuedLoad = loads.find((l) => l.id === 'L-105')!;
    const evalQueued = computeLoadOptions({
      load: queuedLoad,
      crop: tomato,
      cropsById,
      waitHoursOnLine: 3.6,
      currentQueueRisk: 0.72,
      rooms,
      roomFreeMap,
      settings: DEFAULT_SETTINGS,
      queueRemainingHours: 3.6,
    });
    expect(evalQueued.costs.PROCESS).toBeGreaterThan(0);
    expect(evalQueued.costs.COLD_ROOM).toBeGreaterThan(0);
    expect(evalQueued.costs.DELAY).toBeNull();
    expect(evalQueued.costs.DIVERT).toBeNull();

    const highRiskEval = computeLoadOptions({
      load: queuedLoad,
      crop: tomato,
      cropsById,
      waitHoursOnLine: 3.6,
      currentQueueRisk: 0.95,
      rooms,
      roomFreeMap,
      settings: DEFAULT_SETTINGS,
      queueRemainingHours: 3.6,
    });
    expect(highRiskEval.costs.DIVERT).toBe(Math.round(queuedLoad.tons * tomato.pricePerTon * 0.5));

    const atFarmLoad = loads.find((l) => l.id === 'L-106')!;
    const atFarmEval = computeLoadOptions({
      load: atFarmLoad,
      crop: tomato,
      cropsById,
      waitHoursOnLine: 4.0,
      currentQueueRisk: 0.2,
      rooms,
      roomFreeMap,
      settings: DEFAULT_SETTINGS,
      queueRemainingHours: 4.5,
    });
    expect(atFarmEval.costs.DELAY).not.toBeNull();
  });
});

describe('planner', () => {
  it('produces at least 2 Process, 1 Cold room, 1 Delay and highest risk >= 0.60 on seed data', () => {
    const board = planReceivingBoard({
      loads,
      crops,
      rooms,
      settings: DEFAULT_SETTINGS,
      fractionDown: 0.4,
    });

    const counts = { PROCESS: 0, COLD_ROOM: 0, DELAY: 0, DIVERT: 0 };
    for (const d of board.decisions) {
      counts[d.action] += 1;
    }

    const maxRisk = Math.max(...Object.values(board.loadRisks));
    expect(maxRisk).toBeGreaterThanOrEqual(0.6);
    expect(counts.PROCESS).toBeGreaterThanOrEqual(2);
    expect(counts.COLD_ROOM).toBeGreaterThanOrEqual(1);
    expect(counts.DELAY).toBeGreaterThanOrEqual(1);
  });
});

describe('allocator eligibility and ethylene conflicts', () => {
  it('rejects rooms with ethylene conflicts, insufficient space, or out-of-window temps', () => {
    const appleResult = allocateBatch(
      {
        crop: 'apple',
        tons: 30,
        originWilaya: 'Oran',
        ripeness: 'green',
        durationDays: 14,
        arrivalDate: '2026-12-04',
      },
      rooms,
      crops,
      DEFAULT_SETTINGS
    );

    // OR-R2 and BA-R1 hold potato (sensitive) -> rejected for ethylene conflict with apple (emitter)
    const orR2Rejected = appleResult.rejected.find((r) => r.room.id === 'OR-R2');
    const baR1Rejected = appleResult.rejected.find((r) => r.room.id === 'BA-R1');
    expect(orR2Rejected?.reason.toLowerCase()).toContain('ethylene');
    expect(baR1Rejected?.reason.toLowerCase()).toContain('ethylene');

    // AD-R2 has only 20 t free < 30 t
    const adR2Rejected = appleResult.rejected.find((r) => r.room.id === 'AD-R2');
    expect(adR2Rejected?.reason).toContain('20 t < 30 t');

    // OR-R1 holds apple, 45 t free, 4 C -> eligible!
    expect(appleResult.recommended.some((r) => r.room.id === 'OR-R1')).toBe(true);
    expect(appleResult.consolidations.length).toBeGreaterThanOrEqual(1);
  });
});

describe('simulate determinism', () => {
  it('returns identical results across repeated calls with the same scenario and seeds', () => {
    const r1 = simulate('batches_30', 10, crops, rooms, DEFAULT_SETTINGS);
    const r2 = simulate('batches_30', 10, crops, rooms, DEFAULT_SETTINGS);
    expect(r1).toEqual(r2);
    expect(r1.warnings.length).toBeGreaterThan(0);
  });
});
