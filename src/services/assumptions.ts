import { PrismaClient } from '@prisma/client';
import { AssumptionValues } from '../engine/types';
import { AppError } from '../utils/errors';

export const REQUIRED_ASSUMPTION_KEYS = {
  DEFAULT_RENT: 'default_rent_per_ton_day_dzd',
  DEFAULT_ENERGY: 'default_energy_per_ton_day_dzd',
  DEFAULT_TRANSPORT: 'default_transport_per_ton_dzd',
  QUALITY_CUTOFF_RISK: 'quality_cutoff_risk_threshold',
  LINE_STARVATION_COST: 'line_starvation_cost_per_ton_dzd',
  DIVERT_LOSS_FRACTION: 'divert_loss_fraction',
  UNPLACED_PENALTY: 'unplaced_penalty_per_ton_dzd',
  MEDIUM_RISK_THRESHOLD: 'medium_risk_threshold',
  HIGH_RISK_THRESHOLD: 'high_risk_threshold',
  CRITICAL_RISK_THRESHOLD: 'critical_risk_threshold',
} as const;

// Read a required numeric assumption from the loaded config map.
function requireNumber(map: Map<string, number>, key: string): number {
  const val = map.get(key);
  if (val === undefined || !Number.isFinite(val)) {
    throw new AppError(
      500,
      'ASSUMPTION_MISSING',
      `Missing numeric AssumptionConfig entry for key "${key}". Run database seed.`
    );
  }
  return val;
}

// Load all DZD rates and decision thresholds from AssumptionConfig without hard-coding.
export async function loadAssumptions(prisma: PrismaClient): Promise<AssumptionValues> {
  const rows = await prisma.assumptionConfig.findMany();
  const numericMap = new Map<string, number>();

  for (const row of rows) {
    if (row.valueNumber !== null && row.valueNumber !== undefined) {
      numericMap.set(row.key, row.valueNumber);
    }
  }

  return {
    defaultRentPerTonDayDzd: requireNumber(numericMap, REQUIRED_ASSUMPTION_KEYS.DEFAULT_RENT),
    defaultEnergyPerTonDayDzd: requireNumber(numericMap, REQUIRED_ASSUMPTION_KEYS.DEFAULT_ENERGY),
    defaultTransportPerTonDzd: requireNumber(numericMap, REQUIRED_ASSUMPTION_KEYS.DEFAULT_TRANSPORT),
    qualityCutoffRiskThreshold: requireNumber(
      numericMap,
      REQUIRED_ASSUMPTION_KEYS.QUALITY_CUTOFF_RISK
    ),
    lineStarvationCostPerTonDzd: requireNumber(
      numericMap,
      REQUIRED_ASSUMPTION_KEYS.LINE_STARVATION_COST
    ),
    divertLossFraction: requireNumber(numericMap, REQUIRED_ASSUMPTION_KEYS.DIVERT_LOSS_FRACTION),
    unplacedPenaltyPerTonDzd: requireNumber(
      numericMap,
      REQUIRED_ASSUMPTION_KEYS.UNPLACED_PENALTY
    ),
    mediumRiskThreshold: requireNumber(
      numericMap,
      REQUIRED_ASSUMPTION_KEYS.MEDIUM_RISK_THRESHOLD
    ),
    highRiskThreshold: requireNumber(numericMap, REQUIRED_ASSUMPTION_KEYS.HIGH_RISK_THRESHOLD),
    criticalRiskThreshold: requireNumber(
      numericMap,
      REQUIRED_ASSUMPTION_KEYS.CRITICAL_RISK_THRESHOLD
    ),
  };
}
