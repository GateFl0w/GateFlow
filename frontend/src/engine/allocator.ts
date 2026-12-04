import type {
  AllocatorBatch,
  AllocatorRejectedRoom,
  AllocatorRoomResult,
  AppSettings,
  ConsolidationMove,
  CropProfile,
  Room,
} from '../data/types';
import { clamp, coldRoomHeatFactor } from './interpolate';
import { computeLossPct } from './risk';

const DISTANCE_KM: Record<string, Record<string, number>> = {
  Batna: { Batna: 20, 'Ain Defla': 480, Oran: 650, 'El Oued': 300 },
  'Ain Defla': { 'Ain Defla': 20, Batna: 480, Oran: 330, 'El Oued': 700 },
  Oran: { Oran: 20, Batna: 650, 'Ain Defla': 330, 'El Oued': 800 },
  'El Oued': { 'El Oued': 20, Batna: 300, 'Ain Defla': 700, Oran: 800 },
};

export function getDistanceKm(regionA: string, regionB: string): number {
  if (regionA === regionB) return 20;
  return DISTANCE_KM[regionA]?.[regionB] ?? 500;
}

export interface AllocationOutput {
  recommended: AllocatorRoomResult[];
  rejected: AllocatorRejectedRoom[];
  consolidations: ConsolidationMove[];
}

export function checkRoomEligibility(
  room: Room,
  batchTons: number,
  crop: CropProfile,
  cropsById: Record<string, CropProfile>
): { eligible: boolean; fit: 'compatible' | 'tolerance'; reason: string } {
  if (room.freeTons < batchTons) {
    return {
      eligible: false,
      fit: 'compatible',
      reason: `Free space ${room.freeTons} t < ${batchTons} t`,
    };
  }

  // Ethylene conflict check
  for (const item of room.contents) {
    const existing = cropsById[item.crop];
    if (!existing) continue;
    if (crop.ethylene === 'emitter' && existing.ethylene === 'sensitive') {
      return {
        eligible: false,
        fit: 'compatible',
        reason: `Contains ${existing.name.toLowerCase()}, which is sensitive to ethylene from ${crop.name.toLowerCase()}`,
      };
    }
    if (crop.ethylene === 'sensitive' && existing.ethylene === 'emitter') {
      return {
        eligible: false,
        fit: 'compatible',
        reason: `Contains ${existing.name.toLowerCase()} (ethylene emitter), incompatible with ${crop.name.toLowerCase()}`,
      };
    }
  }

  const strictTemp = room.tempC >= crop.tempMin && room.tempC <= crop.tempMax;
  const tolTemp = room.tempC >= crop.tempMin - 1 && room.tempC <= crop.tempMax + 1;
  if (!tolTemp) {
    return {
      eligible: false,
      fit: 'compatible',
      reason: `Temp ${room.tempC} °C outside ${crop.tempMin} to ${crop.tempMax} °C window (±1 °C tolerance)`,
    };
  }

  const strictHum = room.humidity >= crop.humidityMin && room.humidity <= crop.humidityMax;
  if (!strictHum) {
    return {
      eligible: false,
      fit: 'compatible',
      reason: `Humidity ${room.humidity}% outside ${crop.humidityMin} to ${crop.humidityMax}% window`,
    };
  }

  if (strictTemp && strictHum) {
    return {
      eligible: true,
      fit: 'compatible',
      reason: `Temp ${room.tempC} °C inside ${crop.tempMin} to ${crop.tempMax} °C window, no ethylene conflict`,
    };
  }

  return {
    eligible: true,
    fit: 'tolerance',
    reason: `Temp ${room.tempC} °C within 1 °C tolerance of ${crop.tempMin} to ${crop.tempMax} °C window, no ethylene conflict`,
  };
}

export function allocateBatch(
  batch: AllocatorBatch,
  rooms: Room[],
  crops: CropProfile[],
  settings: AppSettings
): AllocationOutput {
  const cropsById: Record<string, CropProfile> = {};
  for (const c of crops) {
    cropsById[c.id] = c;
  }

  const crop = cropsById[batch.crop] ?? crops[0];
  const recommended: AllocatorRoomResult[] = [];
  const rejected: AllocatorRejectedRoom[] = [];

  for (const room of rooms) {
    const check = checkRoomEligibility(room, batch.tons, crop, cropsById);
    if (!check.eligible) {
      rejected.push({ room, reason: check.reason });
      continue;
    }

    const distanceKm = getDistanceKm(batch.originWilaya, room.region);
    const transportCost = Math.round(distanceKm * settings.transportPerTonKm * batch.tons);
    const energyCost = Math.round(
      room.energyCostPerDay * batch.durationDays * (batch.tons / Math.max(1, room.capacityTons))
    );
    const rentCost = Math.round(room.rentPerTonDay * batch.tons * batch.durationDays);

    const roomHeat = coldRoomHeatFactor(room.tempC, crop);
    const shelfLife = Math.max(1, crop.shelfLifeHours[batch.ripeness] ?? 72);
    const decayRisk = clamp(
      (batch.durationDays * 24 * roomHeat * crop.heatSensitivity) / shelfLife,
      0,
      1
    );
    const decayLossCost = Math.round(
      (batch.tons * crop.pricePerTon * computeLossPct(decayRisk, crop)) / 100
    );

    const totalCost = transportCost + energyCost + rentCost + decayLossCost;
    const shelfLifeImpactDays =
      check.fit === 'compatible' ? 0 : -Math.max(1, Math.min(3, Math.round(batch.durationDays * 0.25)));

    recommended.push({
      room,
      rank: 0,
      fit: check.fit,
      fitNote: check.fit === 'compatible' ? 'Compatible' : 'Compatible with tolerance',
      transportCost,
      energyCost: energyCost + rentCost,
      decayLossCost,
      totalCost,
      shelfLifeImpactDays,
      reason: check.reason,
    });
  }

  recommended.sort((a, b) => a.totalCost - b.totalCost);
  const top5 = recommended.slice(0, 5).map((item, idx) => ({
    ...item,
    rank: idx + 1,
  }));

  const consolidations = findConsolidationMoves(rooms, cropsById, batch.arrivalDate);

  return {
    recommended: top5,
    rejected,
    consolidations,
  };
}

export function findConsolidationMoves(
  rooms: Room[],
  cropsById: Record<string, CropProfile>,
  referenceDate = '2026-12-04'
): ConsolidationMove[] {
  const moves: ConsolidationMove[] = [];
  const refTime = new Date(referenceDate).getTime();

  for (const fromRoom of rooms) {
    if (fromRoom.contents.length !== 1) continue;
    const lot = fromRoom.contents[0];
    if (lot.tons <= 0 || lot.tons > fromRoom.capacityTons * 0.5) continue;

    const crop = cropsById[lot.crop];
    if (!crop) continue;

    for (const toRoom of rooms) {
      if (toRoom.id === fromRoom.id) continue;
      const check = checkRoomEligibility(toRoom, lot.tons, crop, cropsById);
      if (!check.eligible) continue;

      const exitTime = new Date(lot.plannedExit).getTime();
      const remainingDays = Math.max(
        1,
        Math.round((exitTime - refTime) / (1000 * 60 * 60 * 24))
      );
      const saving = Math.round(fromRoom.energyCostPerDay * remainingDays);

      moves.push({
        id: `move-${fromRoom.id}-${toRoom.id}`,
        fromRoomId: fromRoom.id,
        toRoomId: toRoom.id,
        crop: crop.name,
        tons: lot.tons,
        estimatedSavingDzd: saving,
        reason: `Move ${lot.tons} t from ${fromRoom.id} to ${toRoom.id} to free ${fromRoom.id}`,
      });
      break;
    }
  }

  return moves;
}
