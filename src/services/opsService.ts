import { AllocationStatus, BatchStatus, PrismaClient, RoomStatus } from '@prisma/client';
import { runBenchmark } from '../engine/benchmark';
import { extractLoadDraft } from '../engine/extract';
import { generateRegionalForecasts, RegionForecastInput } from '../engine/forecast';
import { getShelfLifeHours } from '../engine/risk';
import { AppError } from '../utils/errors';
import { CreateLoadInput, CreateRoomInput, UpdateRoomInput } from '../validators/crudTypes';
import { loadAssumptions } from './assumptions';
import { mapCropProfileToEngine } from './cropProfileMapper';
import { annotateRoomAllocationsWithPosition } from './roomMapper';

// List and zod-validate all crop profiles from the database.
export async function listProfiles(prisma: PrismaClient) {
  const rows = await prisma.cropProfile.findMany({ orderBy: { name: 'asc' } });
  return {
    profiles: rows.map(mapCropProfileToEngine),
    assumption: true,
  };
}

// List all regions with cold-room capacity totals.
export async function listRegions(prisma: PrismaClient) {
  const regions = await prisma.region.findMany({
    include: {
      sites: { include: { coldRooms: true } },
    },
    orderBy: { code: 'asc' },
  });

  return {
    regions: regions.map((r) => {
      const rooms = r.sites.flatMap((s) => s.coldRooms);
      const totalCapacityTons = rooms.reduce((sum, rm) => sum + rm.capacityTons, 0);
      const usedTons = rooms.reduce((sum, rm) => sum + rm.usedTons, 0);
      return {
        id: r.id,
        code: r.code,
        name: r.name,
        isSynthetic: r.isSynthetic,
        siteCount: r.sites.length,
        roomCount: rooms.length,
        totalCapacityTons,
        usedTons,
        freeTons: Math.max(0, totalCapacityTons - usedTons),
      };
    }),
  };
}

// List all cold rooms with derived FIFO/FEFO positions on active allocations.
export async function listRooms(prisma: PrismaClient) {
  const rooms = await prisma.coldRoom.findMany({
    include: {
      site: { include: { region: true } },
      allocations: {
        where: { status: AllocationStatus.ACTIVE },
        include: { batch: { include: { crop: true } } },
      },
    },
    orderBy: { code: 'asc' },
  });

  return {
    rooms: rooms.map((room) => ({
      id: room.id,
      code: room.code,
      name: room.name,
      siteId: room.siteId,
      siteName: room.site.name,
      regionName: room.site.region.name,
      isRented: room.isRented,
      capacityTons: room.capacityTons,
      usedTons: room.usedTons,
      freeTons: Math.max(0, room.capacityTons - room.usedTons),
      targetTempC: room.targetTempC,
      targetHumidityPct: room.targetHumidityPct,
      effectiveTempC: room.lastLoggedTempC ?? room.targetTempC,
      effectiveHumidityPct: room.lastLoggedHumidityPct ?? room.targetHumidityPct,
      lastLoggedAt: room.lastLoggedAt,
      rentPerTonDayDzd: room.rentPerTonDayDzd,
      energyCostPerTonDayDzd: room.energyCostPerTonDayDzd,
      status: room.status,
      isSynthetic: room.isSynthetic,
      allocations: annotateRoomAllocationsWithPosition(room),
    })),
    assumption: true,
  };
}

// Create a new cold room using AssumptionConfig defaults when rates are omitted.
export async function createRoom(prisma: PrismaClient, input: CreateRoomInput) {
  const [assumptions, site] = await Promise.all([
    loadAssumptions(prisma),
    prisma.site.findUnique({ where: { id: input.siteId } }),
  ]);

  if (!site) {
    throw new AppError(404, 'SITE_NOT_FOUND', `Site "${input.siteId}" not found`);
  }

  const room = await prisma.coldRoom.create({
    data: {
      code: input.code,
      name: input.name,
      siteId: input.siteId,
      isRented: input.isRented,
      capacityTons: input.capacityTons,
      usedTons: 0,
      targetTempC: input.targetTempC,
      targetHumidityPct: input.targetHumidityPct,
      rentPerTonDayDzd:
        input.rentPerTonDayDzd ?? (input.isRented ? assumptions.defaultRentPerTonDayDzd : 0),
      energyCostPerTonDayDzd: input.energyCostPerTonDayDzd ?? assumptions.defaultEnergyPerTonDayDzd,
      status: RoomStatus.AVAILABLE,
      isSynthetic: true,
    },
  });

  return { room, assumption: true };
}

// Update cold room properties or log a manual temperature/humidity reading.
export async function updateRoom(prisma: PrismaClient, roomId: string, input: UpdateRoomInput) {
  const existing = await prisma.coldRoom.findUnique({ where: { id: roomId } });
  if (!existing) {
    throw new AppError(404, 'ROOM_NOT_FOUND', `ColdRoom "${roomId}" not found`);
  }

  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    if (input.logReading) {
      await tx.roomReading.create({
        data: {
          roomId,
          tempC: input.logReading.tempC,
          humidityPct: input.logReading.humidityPct,
          recordedByRole: input.logReading.recordedByRole,
          recordedByName: input.logReading.recordedByName ?? null,
          note: input.logReading.note ?? null,
          recordedAt: now,
        },
      });
    }

    return tx.coldRoom.update({
      where: { id: roomId },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.capacityTons !== undefined ? { capacityTons: input.capacityTons } : {}),
        ...(input.targetTempC !== undefined ? { targetTempC: input.targetTempC } : {}),
        ...(input.targetHumidityPct !== undefined
          ? { targetHumidityPct: input.targetHumidityPct }
          : {}),
        ...(input.rentPerTonDayDzd !== undefined
          ? { rentPerTonDayDzd: input.rentPerTonDayDzd }
          : {}),
        ...(input.energyCostPerTonDayDzd !== undefined
          ? { energyCostPerTonDayDzd: input.energyCostPerTonDayDzd }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.logReading
          ? {
              lastLoggedTempC: input.logReading.tempC,
              lastLoggedHumidityPct: input.logReading.humidityPct,
              lastLoggedAt: now,
            }
          : {}),
      },
      include: {
        site: true,
        allocations: {
          where: { status: AllocationStatus.ACTIVE },
          include: { batch: { include: { crop: true } } },
        },
      },
    });
  });

  return {
    room: {
      ...updated,
      freeTons: Math.max(0, updated.capacityTons - updated.usedTons),
      allocations: annotateRoomAllocationsWithPosition(updated),
    },
    assumption: true,
  };
}

// List batches/loads ordered by queue position and arrival time.
export async function listLoads(prisma: PrismaClient) {
  const batches = await prisma.batch.findMany({
    include: {
      crop: true,
      originRegion: true,
      destinationSite: true,
    },
    orderBy: [{ queuePosition: 'asc' }, { createdAt: 'desc' }],
  });

  return {
    loads: batches.map((b) => ({
      ...b,
      crop: mapCropProfileToEngine(b.crop),
    })),
    assumption: true,
  };
}

// Create a new incoming or en-route load in the database.
export async function createLoad(prisma: PrismaClient, input: CreateLoadInput) {
  const [cropRow, region, site, lastQueued] = await Promise.all([
    prisma.cropProfile.findFirst({
      where: {
        OR: [{ id: input.crop }, { name: { equals: input.crop, mode: 'insensitive' } }],
      },
    }),
    prisma.region.findUnique({ where: { id: input.originRegionId } }),
    prisma.site.findUnique({ where: { id: input.destinationSiteId } }),
    prisma.batch.findFirst({ orderBy: { queuePosition: 'desc' }, select: { queuePosition: true } }),
  ]);

  if (!cropRow) {
    throw new AppError(404, 'CROP_NOT_FOUND', `Crop "${input.crop}" not found`);
  }
  if (!region) {
    throw new AppError(404, 'REGION_NOT_FOUND', `Region "${input.originRegionId}" not found`);
  }
  if (!site) {
    throw new AppError(404, 'SITE_NOT_FOUND', `Site "${input.destinationSiteId}" not found`);
  }

  const crop = mapCropProfileToEngine(cropRow);
  const shelfLifeHrs =
    input.remainingShelfLifeHours ?? getShelfLifeHours(crop, input.ripeness);
  const nextQueuePos = (lastQueued?.queuePosition ?? 0) + 1;
  const now = new Date();
  const batchCode = input.batchCode ?? `SF-LOAD-${now.getTime().toString().slice(-6)}`;

  const batch = await prisma.batch.create({
    data: {
      batchCode,
      originLabel: input.originLabel,
      originRegionId: region.id,
      destinationSiteId: site.id,
      cropId: crop.id,
      tonnage: input.tonnage,
      ripeness: input.ripeness,
      remainingShelfLifeHours: shelfLifeHrs,
      ambientTempC: input.ambientTempC ?? site.ambientTempC ?? null,
      targetStorageDays: input.targetStorageDays,
      intakeSource: input.intakeSource,
      rawIntakeText: input.rawIntakeText ?? null,
      intakeConfirmed: input.intakeConfirmed,
      status: input.isDispatched ? BatchStatus.IN_QUEUE : BatchStatus.EN_ROUTE_FARM,
      queuePosition: nextQueuePos,
      arrivedAt: input.isDispatched ? now : null,
      expectedArrivalAt: input.isDispatched ? null : new Date(now.getTime() + 3 * 3600 * 1000),
      isSynthetic: true,
    },
    include: { crop: true },
  });

  return { load: { ...batch, crop }, assumption: true };
}

// Compute synthetic 21-day regional harvest forecast & capacity deficits.
export async function getForecastReport(prisma: PrismaClient) {
  const [regions, crops] = await Promise.all([
    prisma.region.findMany({
      include: { sites: { include: { coldRooms: true } } },
      orderBy: { code: 'asc' },
    }),
    prisma.cropProfile.findMany({ orderBy: { name: 'asc' } }),
  ]);

  const primaryCrop = crops[0]?.name ?? 'tomato';
  const inputs: RegionForecastInput[] = regions.map((r, idx) => {
    const rooms = r.sites.flatMap((s) => s.coldRooms);
    const totalCap = rooms.reduce((sum, rm) => sum + rm.capacityTons, 0);
    return {
      regionId: r.id,
      regionCode: r.code,
      regionName: r.name,
      availableColdCapacityTons: totalCap,
      primaryCropName: crops[idx % Math.max(crops.length, 1)]?.name ?? primaryCrop,
    };
  });

  return generateRegionalForecasts(inputs);
}

// Run seeded storage and receiving benchmarks across N seeds.
export async function getBenchmarkReport(prisma: PrismaClient, seeds: number, baseSeed: number) {
  const [assumptions, cropRows] = await Promise.all([
    loadAssumptions(prisma),
    prisma.cropProfile.findMany({ orderBy: { name: 'asc' } }),
  ]);

  const crops = cropRows.map(mapCropProfileToEngine);
  return runBenchmark(crops, assumptions, seeds, baseSeed);
}

// Extract draft load fields from messy Arabic/French/Darija text with baseline comparison.
export async function extractDraftFromText(prisma: PrismaClient, text: string) {
  const cropRows = await prisma.cropProfile.findMany({ select: { name: true } });
  const cropNames = cropRows.map((c) => c.name);
  return extractLoadDraft(text, cropNames);
}
