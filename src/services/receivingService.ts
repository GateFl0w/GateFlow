import { BatchStatus, LineEventType, PrismaClient, SiteType } from '@prisma/client';
import { planReceiving, ReceivingPlanResult } from '../engine/receiving';
import { getShelfLifeHours } from '../engine/risk';
import { BatchLoadInput, CropProfileInput, FactoryCapacityInput } from '../engine/types';
import { AppError } from '../utils/errors';
import { ReceivingPlanRequestInput } from '../validators/receiving';
import { loadAssumptions } from './assumptions';
import { mapCropProfileToEngine } from './cropProfileMapper';
import { loadRoomsForEngine } from './roomMapper';

// Load queued batches, factory capacity + active breakdowns, and rooms to run receiving plan.
export async function runReceivingPlan(
  prisma: PrismaClient,
  input: ReceivingPlanRequestInput
): Promise<ReceivingPlanResult> {
  const [assumptions, cropRows] = await Promise.all([
    loadAssumptions(prisma),
    prisma.cropProfile.findMany(),
  ]);

  const cropsByName: Record<string, CropProfileInput> = {};
  for (const row of cropRows) {
    const mapped = mapCropProfileToEngine(row);
    cropsByName[mapped.name.toLowerCase()] = mapped;
  }

  const factorySite = await prisma.site.findFirst({
    where: input.siteId
      ? { id: input.siteId }
      : input.factory?.siteId
        ? { id: input.factory.siteId }
        : { type: SiteType.FACTORY },
    include: {
      lineEvents: {
        where: { endedAt: null, eventType: LineEventType.BREAKDOWN },
        orderBy: { startedAt: 'desc' },
      },
    },
  });

  if (!factorySite && !input.factory) {
    throw new AppError(404, 'FACTORY_NOT_FOUND', 'No factory site found in database');
  }

  const factory: FactoryCapacityInput = {
    siteId: factorySite?.id ?? input.factory?.siteId ?? 'ad-hoc-factory',
    siteName: factorySite?.name ?? 'Ad-hoc Factory',
    nominalTonsPerHour: input.factory?.nominalTonsPerHour ?? factorySite?.nominalTonsPerHour ?? 0,
    fractionOfHourDown: input.factory?.fractionOfHourDown ?? factorySite?.fractionOfHourDown ?? 0,
    activeBreakdowns: (factorySite?.lineEvents ?? []).map((ev) => ({
      fractionDown: ev.fractionDown,
      startedAtIso: ev.startedAt.toISOString(),
      endedAtIso: ev.endedAt ? ev.endedAt.toISOString() : null,
    })),
  };

  let queueLoads: BatchLoadInput[];
  if (input.queue && input.queue.length > 0) {
    queueLoads = input.queue.map((item, idx) => {
      const crop = cropsByName[item.crop.toLowerCase()];
      if (!crop) {
        throw new AppError(404, 'CROP_NOT_FOUND', `Crop profile "${item.crop}" not found`);
      }
      return {
        id: item.id ?? `ad-hoc-${idx + 1}`,
        batchCode: item.batchCode ?? `ADHOC-${idx + 1}`,
        originLabel: 'Ad-hoc Request',
        originRegionId: factorySite?.regionId ?? '',
        destinationSiteId: factory.siteId,
        crop,
        tonnage: item.tonnage,
        ripeness: item.ripeness,
        remainingShelfLifeHours:
          item.remainingShelfLifeHours ?? getShelfLifeHours(crop, item.ripeness),
        ambientTempC: factorySite?.ambientTempC ?? null,
        targetStorageDays: item.targetStorageDays,
        isDispatched: item.isDispatched,
        queuePosition: item.queuePosition ?? idx + 1,
      };
    });
  } else {
    const dbBatches = await prisma.batch.findMany({
      where: {
        status: { in: [BatchStatus.IN_QUEUE, BatchStatus.EN_ROUTE_FARM] },
        ...(factorySite ? { destinationSiteId: factorySite.id } : {}),
      },
      include: { crop: true },
      orderBy: [{ queuePosition: 'asc' }, { arrivedAt: 'asc' }],
    });

    queueLoads = dbBatches.map((b, idx) => {
      const crop = mapCropProfileToEngine(b.crop);
      return {
        id: b.id,
        batchCode: b.batchCode,
        originLabel: b.originLabel,
        originRegionId: b.originRegionId,
        destinationSiteId: b.destinationSiteId,
        crop,
        tonnage: b.tonnage,
        ripeness: b.ripeness,
        remainingShelfLifeHours: b.remainingShelfLifeHours,
        ambientTempC: b.ambientTempC,
        targetStorageDays: b.targetStorageDays ?? 2,
        isDispatched: b.status !== BatchStatus.EN_ROUTE_FARM,
        queuePosition: b.queuePosition ?? idx + 1,
      };
    });
  }

  const { rooms } = await loadRoomsForEngine(
    prisma,
    factorySite?.id ?? null,
    assumptions.defaultTransportPerTonDzd
  );

  return planReceiving(queueLoads, rooms, factory, assumptions, new Date().toISOString());
}
