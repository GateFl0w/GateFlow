import type { AppSettings, CropProfile, Load, Room } from '../data/types';
import { clamp, coldRoomHeatFactor } from './interpolate';
import { computeLossPct, computeRisk } from './risk';

export interface OptionEvaluation {
  costs: {
    PROCESS: number | null;
    COLD_ROOM: number | null;
    DELAY: number | null;
    DIVERT: number | null;
  };
  infeasibleReasons: Record<string, string>;
  bestRoomId?: string;
  processLossDzd: number;
  coldRoomRentTransportDzd?: number;
}

export function isRoomCompatibleForReceiving(
  room: Room,
  loadTons: number,
  crop: CropProfile,
  cropsById: Record<string, CropProfile>
): { eligible: boolean; reason?: string } {
  if (room.freeTons < loadTons) {
    return { eligible: false, reason: `Free space ${room.freeTons} t < ${loadTons} t` };
  }
  if (room.tempC < crop.tempMin - 1 || room.tempC > crop.tempMax + 1) {
    return {
      eligible: false,
      reason: `Room temp ${room.tempC}°C outside ${crop.tempMin}–${crop.tempMax}°C window`,
    };
  }
  if (room.humidity < crop.humidityMin || room.humidity > crop.humidityMax) {
    return {
      eligible: false,
      reason: `Room humidity ${room.humidity}% outside ${crop.humidityMin}–${crop.humidityMax}% window`,
    };
  }
  for (const item of room.contents) {
    const existing = cropsById[item.crop];
    if (!existing) continue;
    if (
      (crop.ethylene === 'emitter' && existing.ethylene === 'sensitive') ||
      (crop.ethylene === 'sensitive' && existing.ethylene === 'emitter')
    ) {
      return {
        eligible: false,
        reason: `Ethylene conflict with ${existing.name.toLowerCase()} in ${room.id}`,
      };
    }
  }
  return { eligible: true };
}

/**
 * Existing DELAY cost for a load that is still at the farm, evaluated at a
 * candidate arrival hour. Shared by the Receiving Board planner and the
 * Arrivals dispatch engine so both screens price DELAY identically.
 */
export function computeDelayCost(params: {
  load: Load;
  crop: CropProfile;
  arrivalHours: number;
  queueRemainingHours: number;
}): number {
  const { load, crop, arrivalHours, queueRemainingHours } = params;
  const starvationPenalty = queueRemainingHours - arrivalHours >= 1 ? 0 : 20000;
  // Holding at shaded farm (25 C) avoids 36 C yard heating
  const projectedHours = load.hoursSinceHarvest + Math.max(arrivalHours, queueRemainingHours);
  const projectedRisk = computeRisk(projectedHours, 0, 25, crop, load.ripeness);
  const projectedLoss = computeLossPct(projectedRisk, crop);
  return Math.round((load.tons * crop.pricePerTon * projectedLoss) / 100 + starvationPenalty);
}

export function computeLoadOptions(params: {
  load: Load;
  crop: CropProfile;
  cropsById: Record<string, CropProfile>;
  waitHoursOnLine: number;
  currentQueueRisk: number;
  rooms: Room[];
  roomFreeMap: Record<string, number>;
  settings: AppSettings;
  queueRemainingHours: number;
}): OptionEvaluation {
  const {
    load,
    crop,
    cropsById,
    waitHoursOnLine,
    currentQueueRisk,
    rooms,
    roomFreeMap,
    settings,
    queueRemainingHours,
  } = params;

  const infeasibleReasons: Record<string, string> = {};

  // 1. PROCESS
  const effectiveWaitForProcess =
    load.status === 'at_farm'
      ? Math.max(load.expectedArrivalHours ?? 3, queueRemainingHours)
      : waitHoursOnLine;
  const riskAtUnloading = computeRisk(
    load.hoursSinceHarvest,
    effectiveWaitForProcess,
    settings.yardTempC,
    crop,
    load.ripeness
  );
  const processLossPct = computeLossPct(riskAtUnloading, crop);
  const costProcess = Math.round((load.tons * crop.pricePerTon * processLossPct) / 100);

  // 2. COLD_ROOM
  let costColdRoom: number | null = null;
  let bestRoomId: string | undefined;
  let bestColdRentTransport: number | undefined;

  const plannedDays = Math.max(0.25, settings.coldRoomHoldDays);
  const hoursInRoom = plannedDays * 24;
  let coldRoomRejectReason = 'All cold rooms are full or incompatible';

  for (const room of rooms) {
    const virtualRoom: Room = {
      ...room,
      freeTons: roomFreeMap[room.id] ?? room.freeTons,
    };
    const check = isRoomCompatibleForReceiving(virtualRoom, load.tons, crop, cropsById);
    if (!check.eligible) {
      coldRoomRejectReason = check.reason ?? coldRoomRejectReason;
      continue;
    }

    const riskAfterMove = computeRisk(
      load.hoursSinceHarvest,
      0,
      settings.yardTempC,
      crop,
      load.ripeness
    );
    const roomHeat = coldRoomHeatFactor(room.tempC, crop);
    const shelfLife = Math.max(1, crop.shelfLifeHours[load.ripeness] ?? 24);
    const roomRisk = clamp(
      riskAfterMove + (hoursInRoom * roomHeat * crop.heatSensitivity) / shelfLife,
      0,
      1
    );
    const roomLossPct = computeLossPct(roomRisk, crop);
    const rentAndTransport = Math.round(
      room.transportPerTon * load.tons + room.rentPerTonDay * load.tons * plannedDays
    );
    const totalColdCost = Math.round(
      rentAndTransport + (load.tons * crop.pricePerTon * roomLossPct) / 100
    );

    if (costColdRoom === null || totalColdCost < costColdRoom) {
      costColdRoom = totalColdCost;
      bestRoomId = room.id;
      bestColdRentTransport = rentAndTransport;
    }
  }

  if (costColdRoom === null) {
    infeasibleReasons.COLD_ROOM = coldRoomRejectReason;
  }

  // 3. DELAY (only valid for at_farm)
  let costDelay: number | null = null;
  if (load.status !== 'at_farm') {
    infeasibleReasons.DELAY = 'Already at factory; cannot delay at farm';
  } else {
    const expectedIn = load.expectedArrivalHours ?? 3;
    costDelay = computeDelayCost({
      load,
      crop,
      arrivalHours: expectedIn,
      queueRemainingHours,
    });
  }

  // 4. DIVERT (only allowed when risk >= 0.90)
  let costDivert: number | null = null;
  if (currentQueueRisk < 0.9) {
    infeasibleReasons.DIVERT = 'Only allowed when risk >= 0.90';
  } else {
    costDivert = Math.round(load.tons * crop.pricePerTon * settings.divertFactor);
  }

  return {
    costs: {
      PROCESS: costProcess,
      COLD_ROOM: costColdRoom,
      DELAY: costDelay,
      DIVERT: costDivert,
    },
    infeasibleReasons,
    bestRoomId,
    processLossDzd: costProcess,
    coldRoomRentTransportDzd: bestColdRentTransport,
  };
}
