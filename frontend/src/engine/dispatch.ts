import type { AppSettings, CropProfile, Load } from '../data/types';
import { computeDelayCost } from './options';
import { computeRisk, computeWaitHours, getEffectiveCapacity } from './risk';

export const ARRIVALS_HORIZON_HOURS = 12;
export const RECOMMENDED_RISK_THRESHOLD = 0.6;
export const DEFAULT_YARD_CAPACITY_TRUCKS = 4;

export interface ArrivalsEngineParams {
  loads: Load[];
  crops: CropProfile[];
  settings: AppSettings;
  fractionDown: number;
}

export interface YardPoint {
  hour: number;
  trucks: number;
  capacity: number;
  overCapacity: boolean;
}

export interface DepartureOption {
  departureHour: number;
  arrivalHour: number;
  riskAtArrival: number;
  costDzd: number;
  feasible: boolean;
  reason: string;
}

export interface DepartureRecommendation {
  loadId: string;
  status: 'recommended' | 'no_feasible' | 'line_stopped';
  departureHour: number | null;
  arrivalHour: number | null;
  riskAtArrival: number | null;
  costDzd: number | null;
  feasible: boolean;
  highRisk: boolean;
  reason: string;
  options: DepartureOption[];
}

export interface ArrivalLoadResult extends DepartureRecommendation {
  load: Load;
  trucks: number;
  travelHours: number;
}

export interface HoldRecommendation {
  untilHour: number;
  reason: string;
}

export interface ArrivalsPlan {
  effectiveCapacity: number;
  lineStopped: boolean;
  capacityTrucks: number;
  trucksOnSiteNow: number;
  peakOccupancy: number;
  peakHour: number;
  loadsWaiting: number;
  occupancy: YardPoint[];
  hold: HoldRecommendation | null;
  arrivals: ArrivalLoadResult[];
}

interface QueueTimeline {
  effectiveCapacity: number;
  lineStopped: boolean;
  onSiteLoads: Load[];
  finishHoursByLoadId: Record<string, number>;
}

function getTrucks(load: Load): number {
  const raw = load.trucks ?? 1;
  return Number.isFinite(raw) ? Math.max(1, Math.floor(raw)) : 1;
}

export function getYardCapacity(settings: AppSettings): number {
  const raw = settings.yardCapacityTrucks ?? DEFAULT_YARD_CAPACITY_TRUCKS;
  return Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : DEFAULT_YARD_CAPACITY_TRUCKS;
}

function buildQueueTimeline(params: ArrivalsEngineParams): QueueTimeline {
  const { loads, settings, fractionDown } = params;
  const effectiveCapacity = getEffectiveCapacity(settings.nominalTph, fractionDown);
  const lineStopped = effectiveCapacity <= 0;

  const onSiteLoads = loads
    .filter((l) => l.status === 'unloading' || l.status === 'queued')
    .sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  const finishHoursByLoadId: Record<string, number> = {};
  let cumulativeTons = 0;
  for (const load of onSiteLoads) {
    cumulativeTons += Math.max(0, load.tons);
    finishHoursByLoadId[load.id] = lineStopped
      ? Number.POSITIVE_INFINITY
      : cumulativeTons / effectiveCapacity;
  }

  return {
    effectiveCapacity,
    lineStopped,
    onSiteLoads,
    finishHoursByLoadId,
  };
}

function occupancyAt(timeline: QueueTimeline, hour: number): number {
  if (hour < 0) return 0;
  let trucks = 0;
  for (const load of timeline.onSiteLoads) {
    const finishHour = timeline.finishHoursByLoadId[load.id] ?? 0;
    if (hour < finishHour - 1e-9) {
      trucks += getTrucks(load);
    }
  }
  return trucks;
}

/**
 * Trucks physically on site at a given hour, from the current gate queue and
 * the effective line capacity. Trucks still at the farm are not included until
 * a departure is actually scheduled.
 */
export function yardOccupancy(params: ArrivalsEngineParams, hour: number): number {
  return occupancyAt(buildQueueTimeline(params), hour);
}

function remainingQueueTonsAt(timeline: QueueTimeline, hour: number): number {
  if (timeline.lineStopped) return Number.POSITIVE_INFINITY;
  let remaining = 0;
  for (const load of timeline.onSiteLoads) {
    const finishHour = timeline.finishHoursByLoadId[load.id] ?? 0;
    if (hour < finishHour - 1e-9) {
      remaining += Math.max(0, load.tons);
    }
  }
  return remaining;
}

function arrivalFeasibility(params: {
  timeline: QueueTimeline;
  load: Load;
  arrivalHour: number;
  capacityTrucks: number;
}): { feasible: boolean; reason: string } {
  const { timeline, load, arrivalHour, capacityTrucks } = params;
  const trucks = getTrucks(load);

  if (timeline.lineStopped) {
    return { feasible: false, reason: 'Line stopped' };
  }
  if (capacityTrucks <= 0) {
    return { feasible: false, reason: 'Line stopped: yard capacity is 0 trucks' };
  }
  if (trucks > capacityTrucks) {
    return {
      feasible: false,
      reason: `Needs ${trucks} trucks but yard capacity is ${capacityTrucks}`,
    };
  }

  const processHours = Math.max(0, load.tons) / timeline.effectiveCapacity;
  const lastOccupiedHour = Math.ceil(arrivalHour + processHours);
  for (let hour = Math.max(0, arrivalHour); hour < lastOccupiedHour; hour += 1) {
    const next = occupancyAt(timeline, hour) + trucks;
    if (next > capacityTrucks) {
      return {
        feasible: false,
        reason: `Yard would hold ${next}/${capacityTrucks} trucks at +${hour} h`,
      };
    }
  }

  return { feasible: true, reason: 'Yard stays within capacity' };
}

export function recommendDeparture(
  params: ArrivalsEngineParams,
  load: Load
): DepartureRecommendation {
  const timeline = buildQueueTimeline(params);
  const capacityTrucks = getYardCapacity(params.settings);
  const crop = params.crops.find((c) => c.id === load.crop) ?? params.crops[0];
  const travelHours = Math.max(0, load.travelHours ?? 0);

  const options: DepartureOption[] = [];
  for (let departureHour = 0; departureHour <= ARRIVALS_HORIZON_HOURS; departureHour += 1) {
    const arrivalHour = Math.ceil(departureHour + travelHours);
    const feasibility = arrivalFeasibility({
      timeline,
      load,
      arrivalHour,
      capacityTrucks,
    });
    const remainingTons = remainingQueueTonsAt(timeline, arrivalHour);
    const waitAtArrival = computeWaitHours(
      Number.isFinite(remainingTons) ? remainingTons : 0,
      timeline.effectiveCapacity
    ).waitHours;
    const riskAtArrival = crop
      ? computeRisk(
          load.hoursSinceHarvest + departureHour + travelHours,
          waitAtArrival,
          params.settings.yardTempC,
          crop,
          load.ripeness
        )
      : 1;
    const costDzd = crop
      ? computeDelayCost({
          load,
          crop,
          arrivalHours: arrivalHour,
          queueRemainingHours: waitAtArrival,
        })
      : 0;

    options.push({
      departureHour,
      arrivalHour,
      riskAtArrival,
      costDzd,
      feasible: feasibility.feasible,
      reason: feasibility.reason,
    });
  }

  if (timeline.lineStopped || capacityTrucks <= 0) {
    return {
      loadId: load.id,
      status: 'line_stopped',
      departureHour: null,
      arrivalHour: null,
      riskAtArrival: null,
      costDzd: null,
      feasible: false,
      highRisk: false,
      reason:
        capacityTrucks <= 0
          ? 'Line stopped: yard capacity is 0 trucks. No departure within 12 h.'
          : 'Line stopped. No departure within 12 h; wait is capped at 12 h.',
      options,
    };
  }

  const feasibleOptions = options.filter((o) => o.feasible);
  if (feasibleOptions.length === 0) {
    return {
      loadId: load.id,
      status: 'no_feasible',
      departureHour: null,
      arrivalHour: null,
      riskAtArrival: null,
      costDzd: null,
      feasible: false,
      highRisk: false,
      reason: 'No feasible departure within 12 h',
      options,
    };
  }

  const lowRisk = feasibleOptions.filter(
    (o) => o.riskAtArrival < RECOMMENDED_RISK_THRESHOLD
  );

  if (lowRisk.length > 0) {
    const best = lowRisk[0];
    return {
      loadId: load.id,
      status: 'recommended',
      departureHour: best.departureHour,
      arrivalHour: best.arrivalHour,
      riskAtArrival: best.riskAtArrival,
      costDzd: best.costDzd,
      feasible: true,
      highRisk: false,
      reason: `Leave at +${best.departureHour} h; arrival risk ${best.riskAtArrival.toFixed(
        2
      )} is below 0.60 and the yard stays within ${capacityTrucks} trucks.`,
      options,
    };
  }

  const best = feasibleOptions.reduce((lowest, option) =>
    option.riskAtArrival < lowest.riskAtArrival ? option : lowest
  );
  return {
    loadId: load.id,
    status: 'recommended',
    departureHour: best.departureHour,
    arrivalHour: best.arrivalHour,
    riskAtArrival: best.riskAtArrival,
    costDzd: best.costDzd,
    feasible: true,
    highRisk: true,
    reason: `All feasible departures leave risk at or above 0.60; +${
      best.departureHour
    } h has the lowest at ${best.riskAtArrival.toFixed(2)}.`,
    options,
  };
}

function recommendHoldFromTimeline(
  timeline: QueueTimeline,
  capacityTrucks: number
): HoldRecommendation | null {
  if (timeline.lineStopped || capacityTrucks <= 0) return null;

  const occupancy = Array.from({ length: ARRIVALS_HORIZON_HOURS + 1 }, (_, hour) =>
    occupancyAt(timeline, hour)
  );
  const peak = Math.max(...occupancy);
  if (peak <= capacityTrucks) return null;

  for (let hour = 0; hour <= ARRIVALS_HORIZON_HOURS; hour += 1) {
    if (occupancy[hour] <= capacityTrucks - 1) {
      return {
        untilHour: hour,
        reason: `Yard is at ${occupancy[0]}/${capacityTrucks} trucks now. Room for one more truck from +${hour} h.`,
      };
    }
  }

  return null;
}

export function recommendHold(params: ArrivalsEngineParams): HoldRecommendation | null {
  return recommendHoldFromTimeline(
    buildQueueTimeline(params),
    getYardCapacity(params.settings)
  );
}

export function planArrivals(params: ArrivalsEngineParams): ArrivalsPlan {
  const timeline = buildQueueTimeline(params);
  const capacityTrucks = getYardCapacity(params.settings);
  const lineStopped = timeline.lineStopped || capacityTrucks <= 0;
  const occupancy: YardPoint[] = Array.from(
    { length: ARRIVALS_HORIZON_HOURS + 1 },
    (_, hour) => {
      const trucks = occupancyAt(timeline, hour);
      return {
        hour,
        trucks,
        capacity: capacityTrucks,
        overCapacity: trucks > capacityTrucks,
      };
    }
  );

  const peakOccupancy = Math.max(...occupancy.map((p) => p.trucks));
  const peakHour = occupancy.find((p) => p.trucks === peakOccupancy)?.hour ?? 0;
  const atFarmLoads = params.loads
    .filter((l) => l.status === 'at_farm')
    .sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  const arrivals: ArrivalLoadResult[] = atFarmLoads.map((load) => ({
    ...recommendDeparture(params, load),
    load,
    trucks: getTrucks(load),
    travelHours: Math.max(0, load.travelHours ?? 0),
  }));

  return {
    effectiveCapacity: timeline.effectiveCapacity,
    lineStopped,
    capacityTrucks,
    trucksOnSiteNow: occupancy[0]?.trucks ?? 0,
    peakOccupancy,
    peakHour,
    loadsWaiting: atFarmLoads.length,
    occupancy,
    hold: recommendHoldFromTimeline(timeline, capacityTrucks),
    arrivals,
  };
}
