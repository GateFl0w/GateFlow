export type Ripeness = 'green' | 'turning' | 'red';
export type EthyleneClass = 'emitter' | 'sensitive' | 'neutral';

export interface CropProfile {
  id: string;
  name: string;
  shelfLifeHours: Record<Ripeness, number>; // at 25 C
  heatSensitivity: number;
  heatFactor: [tempC: number, factor: number][]; // linear interpolation
  lossTable: [risk: number, lossPct: number][]; // linear interpolation
  tempMin: number;
  tempMax: number;
  humidityMin: number;
  humidityMax: number;
  ethylene: EthyleneClass;
  pricePerTon: number;
}

export interface RoomContent {
  crop: string;
  tons: number;
  entryDate: string;
  plannedExit: string;
}

export interface Room {
  id: string;
  name: string;
  region: string;
  regionCode?: string;
  rented: boolean;
  capacityTons: number;
  freeTons: number;
  tempC: number;
  humidity: number;
  energyCostPerDay: number;
  rentPerTonDay: number;
  transportPerTon: number;
  contents: RoomContent[];
}

export interface Load {
  id: string;
  crop: string;
  tons: number;
  originWilaya: string;
  ripeness: Ripeness;
  hoursSinceHarvest: number;
  status: 'unloading' | 'queued' | 'at_farm' | 'approved';
  arrivalOrder: number;
  expectedArrivalHours?: number;
  trucks?: number;
  travelHours?: number;
}

export interface Region {
  name: string;
  capacityTons: number;
  predicted: { week: string; tons: number }[];
}

export type DecisionAction = 'PROCESS' | 'COLD_ROOM' | 'DELAY' | 'DIVERT';

export interface Decision {
  id: string;
  loadId: string;
  action: DecisionAction;
  roomId?: string;
  costs: Record<string, number | null>;
  infeasibleReasons?: Record<string, string>;
  reason: string;
  status: 'pending' | 'approved' | 'changed';
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
}

export interface Passport {
  id: string;
  loadId: string;
  crop: string;
  tons: number;
  origin: string;
  entryTime: string;
  shelfLifeCeiling: string;
  plannedExit: string;
  roomId?: string;
  decidedBy?: string;
  synthetic: true;
}

export type GateStep = 'arrived' | 'weighed' | 'unloading' | 'finished';

export interface GateLogEntry {
  loadId: string;
  step: GateStep;
  actualTons?: number;
  rejectedTons?: number;
  history: { step: GateStep; timestamp: string; detail?: string }[];
}

export type UserRole = 'receiving_manager' | 'gate_operator' | 'storage_manager';
export type Language = 'en' | 'fr' | 'ar';
export type SiteId = 'demo_cannery' | 'oran_r1' | 'batna_r1';

export interface AppSettings {
  yardTempC: number;
  nominalTph: number;
  transportPerTonKm: number;
  divertFactor: number;
  coldRoomHoldDays: number;
  yardCapacityTrucks: number;
}

export interface DispatchDecisionRecord {
  loadId: string;
  mode: 'approve' | 'change';
  departAtHour: number;
  arrivalAtHour: number;
  riskAtArrival: number;
  costDzd: number;
  note?: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface HoldDecisionRecord {
  untilHour: number;
  reason: string;
  decidedBy?: string;
  decidedAt?: string;
}

export interface NotificationItem {
  id: string;
  message: string;
  timestamp: string;
  kind: 'deficit' | 'decision' | 'passport';
}

export interface RadarBooking {
  id: string;
  region: string;
  week: string;
  tons: number;
  targetName: string;
  kind: 'booked' | 'routed';
}

export interface AllocatorBatch {
  crop: string;
  tons: number;
  originWilaya: string;
  ripeness: Ripeness;
  durationDays: number;
  arrivalDate: string;
}

export interface AllocatorRoomResult {
  room: Room;
  rank: number;
  fit: 'compatible' | 'tolerance';
  fitNote: string;
  transportCost: number;
  energyCost: number;
  decayLossCost: number;
  totalCost: number;
  shelfLifeImpactDays: number;
  reason: string;
}

export interface AllocatorRejectedRoom {
  room: Room;
  reason: string;
}

export interface ConsolidationMove {
  id: string;
  fromRoomId: string;
  toRoomId: string;
  crop: string;
  tons: number;
  estimatedSavingDzd: number;
  reason: string;
  batchId?: string;
}

export type BenchmarkScenario =
  | 'batches_30'
  | 'synthetic_season'
  | 'over_capacity'
  | 'single_crop_room';

export interface BenchmarkMetric {
  key: 'spoilageCost' | 'energyCost' | 'avgWaitHours' | 'maxWaitHours' | 'ethyleneIncidents';
  label: string;
  unit: string;
  baselineMean: number;
  baselineMin: number;
  baselineMax: number;
  gateflowMean: number;
  gateflowMin: number;
  gateflowMax: number;
  changePct: number;
}

export interface BenchmarkResult {
  scenario: BenchmarkScenario;
  seeds: number;
  metrics: BenchmarkMetric[];
  warnings: { scenario: string; explanation: string; changePct: number }[];
}
