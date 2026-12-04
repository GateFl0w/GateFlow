// Pure TypeScript types for the SiloFlow engine (completely decoupled from Prisma).

export type EthyleneClass = 'EMITTER' | 'SENSITIVE' | 'NEUTRAL';
export type RipenessStage = 'GREEN' | 'TURNING' | 'RED';
export type RoomPosition = 'DOOR' | 'MIDDLE' | 'BACK';
export type ReceivingAction = 'PROCESS' | 'COLD_ROOM' | 'DELAY' | 'DIVERT';
export type RiskBand = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ShelfLifeByRipeness {
  green: number;
  turning: number;
  red: number;
}

export type LossTablePoint = [number, number];

export interface CropProfileInput {
  id: string;
  name: string;
  displayName: string;
  shelfLifeByRipeness: ShelfLifeByRipeness;
  heatSensitivity: number;
  lossTable: LossTablePoint[];
  tempMin: number;
  tempMax: number;
  humidityMin: number;
  humidityMax: number;
  ethyleneClass: EthyleneClass;
  pricePerTonDzd: number;
  isAssumed: boolean;
}

export interface RoomContentItem {
  batchId: string;
  cropName: string;
  ethyleneClass: EthyleneClass;
  tonsAllocated: number;
  enteredAtIso: string;
  plannedExitAtIso: string;
  shelfLifeCeilingAtIso: string;
}

export interface RoomInput {
  id: string;
  code: string;
  name: string;
  siteId: string;
  siteName: string;
  regionId: string;
  isRented: boolean;
  capacityTons: number;
  usedTons: number;
  freeTons: number;
  tempC: number;
  humidityPct: number;
  rentPerTonDayDzd: number;
  energyCostPerTonDayDzd: number;
  transportCostPerTonDzd: number;
  status: 'AVAILABLE' | 'FULL' | 'MAINTENANCE' | 'OFFLINE';
  contents: RoomContentItem[];
}

export interface LineBreakdownInput {
  fractionDown: number;
  startedAtIso: string;
  endedAtIso: string | null;
}

export interface FactoryCapacityInput {
  siteId: string;
  siteName: string;
  nominalTonsPerHour: number;
  fractionOfHourDown: number;
  activeBreakdowns: LineBreakdownInput[];
}

export interface BatchLoadInput {
  id: string;
  batchCode: string;
  originLabel: string;
  originRegionId: string;
  destinationSiteId: string;
  crop: CropProfileInput;
  tonnage: number;
  ripeness: RipenessStage;
  remainingShelfLifeHours: number;
  ambientTempC: number | null;
  targetStorageDays: number;
  isDispatched: boolean;
  queuePosition: number | null;
}

export interface AssumptionValues {
  defaultRentPerTonDayDzd: number;
  defaultEnergyPerTonDayDzd: number;
  defaultTransportPerTonDzd: number;
  qualityCutoffRiskThreshold: number;
  lineStarvationCostPerTonDzd: number;
  divertLossFraction: number;
  unplacedPenaltyPerTonDzd: number;
  highRiskThreshold: number;
  criticalRiskThreshold: number;
  mediumRiskThreshold: number;
}
