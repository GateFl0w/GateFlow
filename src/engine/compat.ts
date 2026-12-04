import { CropProfileInput, EthyleneClass, RoomInput, RoomPosition } from './types';

export interface CompatibilityResult {
  compatible: boolean;
  reasons: string[];
}

// Return true when two ethylene classes cannot safely share cold-room air.
export function hasEthyleneConflict(a: EthyleneClass, b: EthyleneClass): boolean {
  return (a === 'EMITTER' && b === 'SENSITIVE') || (a === 'SENSITIVE' && b === 'EMITTER');
}

// Check temperature window, humidity window, operational status, and ethylene conflicts.
export function checkCompatibility(
  crop: CropProfileInput,
  room: RoomInput
): CompatibilityResult {
  const reasons: string[] = [];

  if (room.status === 'MAINTENANCE' || room.status === 'OFFLINE') {
    reasons.push(`Room ${room.code} is ${room.status}`);
  }

  if (room.tempC < crop.tempMin || room.tempC > crop.tempMax) {
    reasons.push(
      `Room temperature ${room.tempC}°C is outside ${crop.displayName} window (${crop.tempMin}-${crop.tempMax}°C)`
    );
  }

  if (room.humidityPct < crop.humidityMin || room.humidityPct > crop.humidityMax) {
    reasons.push(
      `Room humidity ${room.humidityPct}% is outside ${crop.displayName} window (${crop.humidityMin}-${crop.humidityMax}%)`
    );
  }

  for (const item of room.contents) {
    if (hasEthyleneConflict(crop.ethyleneClass, item.ethyleneClass)) {
      reasons.push(
        `Ethylene conflict: ${crop.name} (${crop.ethyleneClass}) cannot share room with ${item.cropName} (${item.ethyleneClass})`
      );
      break;
    }
  }

  return { compatible: reasons.length === 0, reasons };
}

// Convenience boolean check for room-crop compatibility.
export function isCompatible(crop: CropProfileInput, room: RoomInput): boolean {
  return checkCompatibility(crop, room).compatible;
}

// Derive FIFO/FEFO room position (DOOR, MIDDLE, BACK) from plannedExitAt timestamps.
export function deriveRoomPosition(
  plannedExitAtIso: string,
  allExitAtIsosInRoom: string[]
): RoomPosition {
  const targetMs = Date.parse(plannedExitAtIso);
  const sorted = [...allExitAtIsosInRoom.map((iso) => Date.parse(iso))];
  if (!sorted.includes(targetMs)) {
    sorted.push(targetMs);
  }
  sorted.sort((a, b) => a - b);

  if (sorted.length <= 1) return 'DOOR';
  const idx = sorted.indexOf(targetMs);
  const ratio = idx / (sorted.length - 1);

  if (ratio <= 0.34) return 'DOOR';
  if (ratio <= 0.67) return 'MIDDLE';
  return 'BACK';
}
