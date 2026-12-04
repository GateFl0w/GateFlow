import {
  AssumptionValues,
  CropProfileInput,
  FactoryCapacityInput,
  LossTablePoint,
  RipenessStage,
  RiskBand,
} from './types';

// Clamp a numeric value within [min, max].
export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

// Compute effective factory capacity (t/h), reduced by hour downtime and active breakdowns.
export function effectiveCapacityTph(factory: FactoryCapacityInput): number {
  const baseFactor = 1 - clamp(factory.fractionOfHourDown, 0, 1);
  const breakdownFactor = factory.activeBreakdowns
    .filter((b) => b.endedAtIso === null && b.fractionDown > 0)
    .reduce((acc, b) => acc * (1 - clamp(b.fractionDown, 0, 1)), 1);
  return Math.max(0, factory.nominalTonsPerHour * baseFactor * breakdownFactor);
}

// Compute queue wait hours from tons ahead and effective line capacity.
export function waitHours(tonsAhead: number, effectiveCapTph: number): number {
  if (tonsAhead <= 0) return 0;
  if (effectiveCapTph <= 0) return 999;
  return tonsAhead / effectiveCapTph;
}

// Compute clamped spoilage risk in [0, 1] from wait hours, heat sensitivity, and shelf life.
export function computeRisk(
  waitHrs: number,
  heatSensitivity: number,
  shelfLifeHours: number
): number {
  if (waitHrs <= 0) return 0;
  if (shelfLifeHours <= 0) return 1;
  return clamp((waitHrs * heatSensitivity) / shelfLifeHours, 0, 1);
}

// Linearly interpolate expected loss fraction in [0, 1] from a crop's sorted loss table.
export function lossFraction(risk: number, lossTable: LossTablePoint[]): number {
  if (lossTable.length === 0) return 0;
  const r = clamp(risk, 0, 1);
  if (r <= lossTable[0][0]) return lossTable[0][1];

  for (let i = 1; i < lossTable.length; i++) {
    const [x1, y1] = lossTable[i - 1];
    const [x2, y2] = lossTable[i];
    if (r <= x2) {
      if (x2 === x1) return y2;
      const t = (r - x1) / (x2 - x1);
      return clamp(y1 + t * (y2 - y1), 0, 1);
    }
  }

  return lossTable[lossTable.length - 1][1];
}

// Look up shelf life in hours from a crop profile for the given ripeness stage.
export function getShelfLifeHours(crop: CropProfileInput, ripeness: RipenessStage): number {
  const key = ripeness.toLowerCase() as keyof typeof crop.shelfLifeByRipeness;
  return crop.shelfLifeByRipeness[key];
}

// Map a numeric risk score to a RiskBand label using AssumptionConfig thresholds.
export function classifyRiskBand(risk: number, assumptions: AssumptionValues): RiskBand {
  if (risk >= assumptions.criticalRiskThreshold) return 'CRITICAL';
  if (risk >= assumptions.highRiskThreshold) return 'HIGH';
  if (risk >= assumptions.mediumRiskThreshold) return 'MEDIUM';
  return 'LOW';
}
