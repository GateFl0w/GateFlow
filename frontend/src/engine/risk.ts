import type { CropProfile, Ripeness } from '../data/types';
import { clamp, interpolate } from './interpolate';

export const MAX_STOPPED_WAIT_HOURS = 12;

export function getEffectiveCapacity(nominalTph: number, fractionDown: number): number {
  const safeNominal = Math.max(0, nominalTph);
  const safeFraction = clamp(fractionDown, 0, 1);
  return Math.round(safeNominal * (1 - safeFraction) * 100) / 100;
}

export function computeWaitHours(
  tonsAhead: number,
  effectiveCapacity: number
): { waitHours: number; lineStopped: boolean } {
  if (effectiveCapacity <= 0) {
    return { waitHours: MAX_STOPPED_WAIT_HOURS, lineStopped: true };
  }
  const rawWait = Math.max(0, tonsAhead) / effectiveCapacity;
  return {
    waitHours: Math.min(MAX_STOPPED_WAIT_HOURS, rawWait),
    lineStopped: false,
  };
}

export function computeRisk(
  hoursSinceHarvest: number,
  waitHours: number,
  yardTempC: number,
  crop: CropProfile,
  ripeness: Ripeness
): number {
  const heatFactor = interpolate(crop.heatFactor, yardTempC);
  const shelfLife = Math.max(1, crop.shelfLifeHours[ripeness] ?? 24);
  const totalEffectiveHours = (Math.max(0, hoursSinceHarvest) + Math.max(0, waitHours)) * heatFactor * crop.heatSensitivity;
  return clamp(totalEffectiveHours / shelfLife, 0, 1);
}

export function computeLossPct(risk: number, crop: CropProfile): number {
  return clamp(interpolate(crop.lossTable, clamp(risk, 0, 1)), 0, 100);
}

export type RiskLevel = 'low' | 'medium' | 'high';

export function getRiskLevel(risk: number): RiskLevel {
  if (risk < 0.3) return 'low';
  if (risk < 0.6) return 'medium';
  return 'high';
}
