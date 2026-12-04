import { PrismaClient } from '@prisma/client';
import { allocateBatches, AllocationPlanResult } from '../engine/allocate';
import { getShelfLifeHours } from '../engine/risk';
import { BatchLoadInput, CropProfileInput } from '../engine/types';
import { AppError } from '../utils/errors';
import { AllocateRequestInput } from '../validators/allocate';
import { loadAssumptions } from './assumptions';
import { mapCropProfileToEngine } from './cropProfileMapper';
import { loadRoomsForEngine } from './roomMapper';

export interface AllocateResponse extends AllocationPlanResult {
  query: AllocateRequestInput;
  rankedRooms: AllocationPlanResult['rankedRoomsPerLoad'][string];
}

// Resolve crop, origin region, rooms, and assumptions from DB and run HiGHS allocation.
export async function runAllocationForRequest(
  prisma: PrismaClient,
  input: AllocateRequestInput
): Promise<AllocateResponse> {
  const [assumptions, allCrops, region] = await Promise.all([
    loadAssumptions(prisma),
    prisma.cropProfile.findMany(),
    prisma.region.findFirst({
      where: {
        OR: [
          { id: input.originWilaya },
          { code: { equals: input.originWilaya, mode: 'insensitive' } },
          { name: { equals: input.originWilaya, mode: 'insensitive' } },
        ],
      },
      include: { sites: true },
    }),
  ]);

  const cropsByName: Record<string, CropProfileInput> = {};
  for (const row of allCrops) {
    const mapped = mapCropProfileToEngine(row);
    cropsByName[mapped.name.toLowerCase()] = mapped;
  }

  const crop = cropsByName[input.crop.toLowerCase()];
  if (!crop) {
    throw new AppError(404, 'CROP_NOT_FOUND', `Crop profile "${input.crop}" not found`);
  }
  if (!region) {
    throw new AppError(404, 'REGION_NOT_FOUND', `Region/wilaya "${input.originWilaya}" not found`);
  }

  const originSiteId = region.sites[0]?.id ?? null;
  const { rooms } = await loadRoomsForEngine(
    prisma,
    originSiteId,
    assumptions.defaultTransportPerTonDzd
  );

  const syntheticLoadId = 'ad-hoc-allocate';
  const shelfLifeHours = getShelfLifeHours(crop, input.ripeness);
  const load: BatchLoadInput = {
    id: syntheticLoadId,
    batchCode: `ALLOC-${crop.name.toUpperCase()}`,
    originLabel: region.name,
    originRegionId: region.id,
    destinationSiteId: originSiteId ?? '',
    crop,
    tonnage: input.tons,
    ripeness: input.ripeness,
    remainingShelfLifeHours: shelfLifeHours,
    ambientTempC: null,
    targetStorageDays: input.plannedDays,
    isDispatched: true,
    queuePosition: null,
  };

  const plannedExitAtIso = new Date(
    Date.now() + input.plannedDays * 24 * 3600 * 1000
  ).toISOString();

  const plan = await allocateBatches(
    [load],
    rooms,
    assumptions,
    cropsByName,
    { [syntheticLoadId]: plannedExitAtIso }
  );

  return {
    ...plan,
    query: input,
    rankedRooms: plan.rankedRoomsPerLoad[syntheticLoadId] ?? [],
  };
}
