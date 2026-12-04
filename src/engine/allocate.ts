import highsLoader, { Highs } from 'highs';
import { checkCompatibility, deriveRoomPosition } from './compat';
import { getShelfLifeHours, lossFraction } from './risk';
import {
  AssumptionValues,
  BatchLoadInput,
  CropProfileInput,
  RoomInput,
  RoomPosition,
} from './types';

export interface RoomCostBreakdown {
  roomId: string;
  roomCode: string;
  roomName: string;
  isRented: boolean;
  freeTons: number;
  compatible: boolean;
  incompatibilityReasons: string[];
  transportCostDzd: number;
  rentCostDzd: number;
  energyCostDzd: number;
  decayLossDzd: number;
  totalCostDzd: number;
  shelfLifeImpactHours: number;
  roomPosition: RoomPosition;
}

export interface AllocatedPlacement {
  loadId: string;
  batchCode: string;
  roomId: string;
  roomCode: string;
  tonsPlaced: number;
  roomPosition: RoomPosition;
  shelfLifeImpactHours: number;
  costBreakdown: {
    transportCostDzd: number;
    rentCostDzd: number;
    energyCostDzd: number;
    decayLossDzd: number;
    totalCostDzd: number;
  };
}

export interface UnplacedLoad {
  loadId: string;
  batchCode: string;
  unplacedTons: number;
  reason: string;
}

export interface ConsolidationSuggestion {
  fromRoomId: string;
  fromRoomCode: string;
  toRoomId: string;
  toRoomCode: string;
  batchId: string;
  cropName: string;
  tonsMoved: number;
  freesWholeRoom: boolean;
  estimatedEnergySavedPerDayDzd: number;
  estimatedRentSavedPerDayDzd: number;
  estimatedTotalSavedPerDayDzd: number;
}

export interface AllocationPlanResult {
  method: 'MILP (HiGHS optimization)';
  placements: AllocatedPlacement[];
  unplaced: UnplacedLoad[];
  rankedRoomsPerLoad: Record<string, RoomCostBreakdown[]>;
  consolidationSuggestions: ConsolidationSuggestion[];
  objectiveValueDzd: number;
  limitations: string[];
  assumption: true;
}

let cachedHighsPromise: Promise<Highs> | null = null;

// Lazily load and cache the HiGHS WebAssembly solver instance.
async function getHighs(): Promise<Highs> {
  if (!cachedHighsPromise) {
    cachedHighsPromise = highsLoader();
  }
  return cachedHighsPromise;
}

// Compute cold-storage cost per ton and total cost breakdown for placing a load in a room.
export function evaluateRoomForLoad(
  load: BatchLoadInput,
  room: RoomInput,
  plannedExitAtIso: string
): RoomCostBreakdown {
  const compat = checkCompatibility(load.crop, room);
  const days = Math.max(1, load.targetStorageDays);
  const shelfLifeHrs = getShelfLifeHours(load.crop, load.ripeness);

  // Cold storage slows thermal degradation to ~25% of ambient gate rate.
  const coldHoursConsumed = days * 24 * 0.25;
  const risk = Math.min(1, coldHoursConsumed / Math.max(load.remainingShelfLifeHours || shelfLifeHrs, 1));
  const decayFrac = lossFraction(risk, load.crop.lossTable);

  const transportCostDzd = round2(room.transportCostPerTonDzd * load.tonnage);
  const rentCostDzd = round2(room.rentPerTonDayDzd * days * load.tonnage);
  const energyCostDzd = round2(room.energyCostPerTonDayDzd * days * load.tonnage);
  const decayLossDzd = round2(decayFrac * load.crop.pricePerTonDzd * load.tonnage);
  const totalCostDzd = round2(transportCostDzd + rentCostDzd + energyCostDzd + decayLossDzd);

  const existingExits = room.contents.map((c) => c.plannedExitAtIso);
  const roomPosition = deriveRoomPosition(plannedExitAtIso, existingExits);

  return {
    roomId: room.id,
    roomCode: room.code,
    roomName: room.name,
    isRented: room.isRented,
    freeTons: room.freeTons,
    compatible: compat.compatible && room.freeTons > 0,
    incompatibilityReasons:
      room.freeTons <= 0
        ? [...compat.reasons, `Room ${room.code} has 0 free tons`]
        : compat.reasons,
    transportCostDzd,
    rentCostDzd,
    energyCostDzd,
    decayLossDzd,
    totalCostDzd,
    shelfLifeImpactHours: round2(-coldHoursConsumed),
    roomPosition,
  };
}

// Suggest moves of compatible partial lots that free one whole cold room.
export function suggestConsolidation(
  rooms: RoomInput[],
  cropsByName: Record<string, CropProfileInput>
): ConsolidationSuggestion[] {
  const suggestions: ConsolidationSuggestion[] = [];
  const remainingFree = new Map<string, number>(rooms.map((r) => [r.id, r.freeTons]));
  const claimedAsTarget = new Set<string>();
  const claimedAsSource = new Set<string>();

  const candidatesFrom = [...rooms]
    .filter((r) => r.usedTons > 0 && r.contents.length === 1 && r.status === 'AVAILABLE')
    .sort((a, b) => {
      const rateDiff =
        b.rentPerTonDayDzd +
        b.energyCostPerTonDayDzd -
        (a.rentPerTonDayDzd + a.energyCostPerTonDayDzd);
      return rateDiff !== 0 ? rateDiff : a.usedTons - b.usedTons;
    });

  for (const fromRoom of candidatesFrom) {
    if (claimedAsTarget.has(fromRoom.id)) continue;
    const lot = fromRoom.contents[0];
    const crop = cropsByName[lot.cropName];
    if (!crop) continue;

    const target = rooms
      .filter(
        (toRoom) =>
          toRoom.id !== fromRoom.id &&
          !claimedAsSource.has(toRoom.id) &&
          toRoom.status === 'AVAILABLE' &&
          (remainingFree.get(toRoom.id) ?? 0) >= lot.tonsAllocated &&
          checkCompatibility(crop, toRoom).compatible
      )
      .sort(
        (a, b) =>
          a.rentPerTonDayDzd +
          a.energyCostPerTonDayDzd -
          (b.rentPerTonDayDzd + b.energyCostPerTonDayDzd)
      )[0];

    if (target) {
      claimedAsSource.add(fromRoom.id);
      claimedAsTarget.add(target.id);
      remainingFree.set(target.id, (remainingFree.get(target.id) ?? 0) - lot.tonsAllocated);

      const energySaved = round2(fromRoom.energyCostPerTonDayDzd * lot.tonsAllocated);
      const rentSaved = round2(fromRoom.rentPerTonDayDzd * lot.tonsAllocated);
      suggestions.push({
        fromRoomId: fromRoom.id,
        fromRoomCode: fromRoom.code,
        toRoomId: target.id,
        toRoomCode: target.code,
        batchId: lot.batchId,
        cropName: lot.cropName,
        tonsMoved: lot.tonsAllocated,
        freesWholeRoom: true,
        estimatedEnergySavedPerDayDzd: energySaved,
        estimatedRentSavedPerDayDzd: rentSaved,
        estimatedTotalSavedPerDayDzd: round2(energySaved + rentSaved),
      });
    }
  }

  return suggestions;
}

// Solve multi-load room allocation with HiGHS MILP minimizing transport + energy + rent + decay.
export async function allocateBatches(
  loads: BatchLoadInput[],
  rooms: RoomInput[],
  assumptions: AssumptionValues,
  cropsByName: Record<string, CropProfileInput>,
  plannedExitAtByLoadId: Record<string, string>
): Promise<AllocationPlanResult> {
  const rankedRoomsPerLoad: Record<string, RoomCostBreakdown[]> = {};
  const eligiblePairs: Array<{
    varName: string;
    loadIdx: number;
    roomIdx: number;
    costPerTon: number;
    evalItem: RoomCostBreakdown;
  }> = [];

  for (let i = 0; i < loads.length; i++) {
    const load = loads[i];
    const exitIso = plannedExitAtByLoadId[load.id];
    const evals = rooms.map((r) => evaluateRoomForLoad(load, r, exitIso));
    evals.sort((a, b) => {
      if (a.compatible !== b.compatible) return a.compatible ? -1 : 1;
      return a.totalCostDzd - b.totalCostDzd;
    });
    rankedRoomsPerLoad[load.id] = evals;

    for (let j = 0; j < rooms.length; j++) {
      const room = rooms[j];
      const ev = evals.find((e) => e.roomId === room.id)!;
      if (ev.compatible && room.freeTons > 0) {
        const costPerTon = ev.totalCostDzd / Math.max(load.tonnage, 1e-6);
        eligiblePairs.push({
          varName: `x_${i}_${j}`,
          loadIdx: i,
          roomIdx: j,
          costPerTon,
          evalItem: ev,
        });
      }
    }
  }

  const placements: AllocatedPlacement[] = [];
  const unplaced: UnplacedLoad[] = [];
  let objectiveValueDzd = 0;

  if (loads.length > 0) {
    const lpText = buildAllocationMilpLp(loads, rooms, eligiblePairs, assumptions);
    const highs = await getHighs();
    const solution = highs.solve(lpText, { output_flag: false, log_to_console: false });

    if (solution.Status !== 'Optimal' && solution.Status !== 'Target for objective reached') {
      throw new Error(`HiGHS MILP failed with status: ${solution.Status}`);
    }

    objectiveValueDzd = round2(solution.ObjectiveValue);

    for (const pair of eligiblePairs) {
      const col = solution.Columns[pair.varName];
      const tonsPlaced = col ? round2(col.Primal) : 0;
      if (tonsPlaced > 0.001) {
        const load = loads[pair.loadIdx];
        const room = rooms[pair.roomIdx];
        const share = tonsPlaced / Math.max(load.tonnage, 1e-6);
        placements.push({
          loadId: load.id,
          batchCode: load.batchCode,
          roomId: room.id,
          roomCode: room.code,
          tonsPlaced,
          roomPosition: pair.evalItem.roomPosition,
          shelfLifeImpactHours: pair.evalItem.shelfLifeImpactHours,
          costBreakdown: {
            transportCostDzd: round2(pair.evalItem.transportCostDzd * share),
            rentCostDzd: round2(pair.evalItem.rentCostDzd * share),
            energyCostDzd: round2(pair.evalItem.energyCostDzd * share),
            decayLossDzd: round2(pair.evalItem.decayLossDzd * share),
            totalCostDzd: round2(pair.evalItem.totalCostDzd * share),
          },
        });
      }
    }

    for (let i = 0; i < loads.length; i++) {
      const col = solution.Columns[`u_${i}`];
      const unplacedTons = col ? round2(col.Primal) : 0;
      if (unplacedTons > 0.001) {
        const load = loads[i];
        unplaced.push({
          loadId: load.id,
          batchCode: load.batchCode,
          unplacedTons,
          reason: `Insufficient compatible free cold-room capacity for ${load.crop.displayName}`,
        });
      }
    }
  }

  return {
    method: 'MILP (HiGHS optimization)',
    placements,
    unplaced,
    rankedRoomsPerLoad,
    consolidationSuggestions: suggestConsolidation(rooms, cropsByName),
    objectiveValueDzd,
    limitations: [
      'When solving multiple new loads together, the MILP checks compatibility against existing room contents and does not prevent two mutually incompatible new loads from sharing a previously empty room without manual review.',
      'All DZD transport, rent, energy, and crop value parameters come from AssumptionConfig and require site calibration.',
    ],
    assumption: true,
  };
}

// Construct a CPLEX LP format MILP string for HiGHS with binary room-use indicators.
function buildAllocationMilpLp(
  loads: BatchLoadInput[],
  rooms: RoomInput[],
  pairs: Array<{ varName: string; loadIdx: number; roomIdx: number; costPerTon: number }>,
  assumptions: AssumptionValues
): string {
  const objTerms: string[] = [];
  for (const p of pairs) {
    objTerms.push(`${p.costPerTon.toFixed(4)} ${p.varName}`);
  }
  for (let i = 0; i < loads.length; i++) {
    objTerms.push(`${assumptions.unplacedPenaltyPerTonDzd.toFixed(4)} u_${i}`);
  }

  const constraints: string[] = [];
  for (let i = 0; i < loads.length; i++) {
    const loadPairs = pairs.filter((p) => p.loadIdx === i).map((p) => p.varName);
    const lhs = [...loadPairs, `u_${i}`].join(' + ');
    constraints.push(` load_${i}: ${lhs} = ${loads[i].tonnage.toFixed(4)}`);
  }

  const usedRoomIndices = new Set(pairs.map((p) => p.roomIdx));
  for (const j of usedRoomIndices) {
    const roomPairs = pairs.filter((p) => p.roomIdx === j).map((p) => p.varName);
    const cap = rooms[j].freeTons.toFixed(4);
    constraints.push(` room_${j}: ${roomPairs.join(' + ')} - ${cap} y_${j} <= 0`);
  }

  const bounds: string[] = [];
  for (const p of pairs) {
    const maxCap = Math.min(loads[p.loadIdx].tonnage, rooms[p.roomIdx].freeTons);
    bounds.push(` 0 <= ${p.varName} <= ${maxCap.toFixed(4)}`);
  }
  for (let i = 0; i < loads.length; i++) {
    bounds.push(` 0 <= u_${i} <= ${loads[i].tonnage.toFixed(4)}`);
  }

  const binaries = Array.from(usedRoomIndices).map((j) => ` y_${j}`);

  return [
    'Minimize',
    ` obj: ${objTerms.join(' + ')}`,
    'Subject To',
    ...constraints,
    'Bounds',
    ...bounds,
    ...(binaries.length > 0 ? ['Binaries', ...binaries] : []),
    'End',
  ].join('\n');
}

// Round a number to 2 decimal places for clean DZD and tonnage outputs.
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
