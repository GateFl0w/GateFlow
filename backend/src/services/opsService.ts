import {
  AllocationStatus,
  ApprovalStatus,
  BatchStatus,
  DecisionAction,
  DecisionLevel,
  LineEventType,
  OperatorRole,
  Prisma,
  PrismaClient,
  RoomStatus,
  SiteType,
} from '@prisma/client';
import wilayaData from 'geoalgeria/data/wilayas.json';
import { runBenchmark } from '../engine/benchmark';
import { extractLoadDraft } from '../engine/extract';
import { generateRegionalForecasts, RegionForecastInput } from '../engine/forecast';
import { getShelfLifeHours } from '../engine/risk';
import { AppError } from '../utils/errors';
import {
  ApplyConsolidationInput,
  CreateLoadInput,
  CreateRoomInput,
  ForecastActionInput,
  GateEventInput,
  UpdateAssumptionsInput,
  UpdateProfileInput,
  UpdateRoomInput,
  UpdateSiteInput,
} from '../validators/crudTypes';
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
      regionCode: room.site.region.code,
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

async function getOrCreateWilayaSite(
  tx: Prisma.TransactionClient,
  wilayaCode?: number,
  currentSite?: { id: string; region: { code: string } },
) {
  const wilaya = wilayaData.wilayas.find((entry) => entry.code === wilayaCode);
  if (!wilaya) {
    throw new AppError(404, 'WILAYA_NOT_FOUND', `Wilaya code "${wilayaCode}" not found`);
  }

  const code = `DZ-${String(wilaya.code).padStart(2, '0')}`;
  if (currentSite?.region.code === code) return currentSite.id;

  const existingSite = await tx.site.findFirst({
    where: { region: { code } },
    orderBy: { code: 'asc' },
    select: { id: true },
  });
  if (existingSite) return existingSite.id;

  await tx.region.createMany({ data: { code, name: wilaya.name_en }, skipDuplicates: true });
  const region = await tx.region.findUniqueOrThrow({ where: { code } });
  const siteCode = `CS-${code}`;
  await tx.site.createMany({
    data: {
      code: siteCode,
      name: `${region.name} Cold Storage`,
      type: SiteType.COLD_STORAGE,
      regionId: region.id,
    },
    skipDuplicates: true,
  });
  const site = await tx.site.findUniqueOrThrow({
    where: { code: siteCode, regionId: region.id },
    select: { id: true },
  });
  return site.id;
}

// Create a new cold room using AssumptionConfig defaults when rates are omitted.
export async function createRoom(prisma: PrismaClient, input: CreateRoomInput) {
  const assumptions = await loadAssumptions(prisma);
  const room = await prisma.$transaction(async (tx) => {
    if (input.siteId && !(await tx.site.findUnique({ where: { id: input.siteId } }))) {
      throw new AppError(404, 'SITE_NOT_FOUND', `Site "${input.siteId}" not found`);
    }

    const siteId = input.siteId ?? (await getOrCreateWilayaSite(tx, input.wilayaCode));
    return tx.coldRoom.create({
      data: {
        code: input.code,
        name: input.name,
        siteId,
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
      include: { site: { include: { region: true } } },
    });
  });

  return { room, assumption: true };
}

// Update cold room properties or log a manual temperature/humidity reading.
export async function updateRoom(prisma: PrismaClient, roomId: string, input: UpdateRoomInput) {
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.coldRoom.findUnique({
      where: { id: roomId },
      select: { site: { select: { id: true, region: { select: { code: true } } } } },
    });
    if (!existing) {
      throw new AppError(404, 'ROOM_NOT_FOUND', `ColdRoom "${roomId}" not found`);
    }
    const siteId = input.wilayaCode === undefined
      ? undefined
      : await getOrCreateWilayaSite(tx, input.wilayaCode, existing.site);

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
        ...(siteId !== undefined ? { siteId } : {}),
        ...(input.isRented !== undefined ? { isRented: input.isRented } : {}),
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
        site: { include: { region: true } },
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

// Delete a cold room. Refuses when the room still holds active batch
// allocations, or when other records (decisions, passports, moves) reference it.
export async function deleteRoom(prisma: PrismaClient, roomId: string) {
  const existing = await prisma.coldRoom.findUnique({
    where: { id: roomId },
    include: {
      allocations: { where: { status: AllocationStatus.ACTIVE } },
    },
  });
  if (!existing) {
    throw new AppError(404, 'ROOM_NOT_FOUND', `ColdRoom "${roomId}" not found`);
  }

  if (existing.allocations.length > 0) {
    throw new AppError(
      409,
      'ROOM_NOT_EMPTY',
      `Room "${existing.name}" still holds ${existing.allocations.length} active batch allocation(s) and cannot be deleted`
    );
  }

  try {
    await prisma.coldRoom.delete({ where: { id: roomId } });
  } catch (err) {
    if (
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === 'P2003'
    ) {
      throw new AppError(
        409,
        'ROOM_IN_USE',
        `Room "${existing.name}" is referenced by other records and cannot be deleted`
      );
    }
    throw err;
  }

  return { deleted: true, id: roomId };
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
    prisma.region.findFirst({
      where: input.originRegionId
        ? { id: input.originRegionId }
        : {
            OR: [
              { code: { equals: input.originWilaya ?? '', mode: 'insensitive' } },
              { name: { equals: input.originWilaya ?? '', mode: 'insensitive' } },
            ],
          },
    }),
    input.destinationSiteId
      ? prisma.site.findUnique({ where: { id: input.destinationSiteId } })
      : prisma.site.findFirst({ where: { type: SiteType.FACTORY }, orderBy: { code: 'asc' } }),
    prisma.batch.findFirst({ orderBy: { queuePosition: 'desc' }, select: { queuePosition: true } }),
  ]);

  if (!cropRow) {
    throw new AppError(404, 'CROP_NOT_FOUND', `Crop "${input.crop}" not found`);
  }
  if (!region) {
    throw new AppError(
      404,
      'REGION_NOT_FOUND',
      `Region "${input.originRegionId ?? input.originWilaya}" not found`
    );
  }
  if (!site) {
    throw new AppError(404, 'SITE_NOT_FOUND', `Site "${input.destinationSiteId ?? 'FACTORY'}" not found`);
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

// List all sites with active breakdown events.
export async function listSites(prisma: PrismaClient) {
  const sites = await prisma.site.findMany({
    include: {
      region: true,
      lineEvents: { where: { endedAt: null }, orderBy: { startedAt: 'desc' } },
    },
    orderBy: { code: 'asc' },
  });
  return { sites, assumption: true };
}

// Update factory capacity/breakdown or manual yard ambient temperature.
export async function updateSite(prisma: PrismaClient, siteId: string, input: UpdateSiteInput) {
  const existing = await prisma.site.findUnique({ where: { id: siteId } });
  if (!existing) {
    throw new AppError(404, 'SITE_NOT_FOUND', `Site "${siteId}" not found`);
  }

  const updated = await prisma.$transaction(async (tx) => {
    if (input.fractionOfHourDown !== undefined) {
      // Close any open breakdown events first
      await tx.lineEvent.updateMany({
        where: { siteId, endedAt: null },
        data: { endedAt: new Date() },
      });
      if (input.fractionOfHourDown > 0) {
        await tx.lineEvent.create({
          data: {
            siteId,
            eventType: LineEventType.BREAKDOWN,
            fractionDown: input.fractionOfHourDown,
            note: input.note ?? 'Reported from Receiving Board',
            reportedByRole: OperatorRole.RECEIVING_MANAGER,
          },
        });
      } else {
        await tx.lineEvent.create({
          data: {
            siteId,
            eventType: LineEventType.RECOVERY,
            fractionDown: 0,
            note: input.note ?? 'Line restored',
            reportedByRole: OperatorRole.RECEIVING_MANAGER,
            endedAt: new Date(),
          },
        });
      }
    }

    return tx.site.update({
      where: { id: siteId },
      data: {
        ...(input.nominalTonsPerHour !== undefined
          ? { nominalTonsPerHour: input.nominalTonsPerHour }
          : {}),
        ...(input.fractionOfHourDown !== undefined
          ? { fractionOfHourDown: input.fractionOfHourDown }
          : {}),
        ...(input.ambientTempC !== undefined ? { ambientTempC: input.ambientTempC } : {}),
      },
      include: {
        region: true,
        lineEvents: { where: { endedAt: null }, orderBy: { startedAt: 'desc' } },
      },
    });
  });

  return { site: updated, assumption: true };
}

// Update an editable crop profile from the Settings drawer.
export async function updateCropProfile(
  prisma: PrismaClient,
  profileId: string,
  input: UpdateProfileInput
) {
  const existing = await prisma.cropProfile.findFirst({
    where: { OR: [{ id: profileId }, { name: { equals: profileId, mode: 'insensitive' } }] },
  });
  if (!existing) {
    throw new AppError(404, 'CROP_NOT_FOUND', `CropProfile "${profileId}" not found`);
  }

  const updated = await prisma.cropProfile.update({
    where: { id: existing.id },
    data: {
      ...(input.shelfLifeByRipeness !== undefined
        ? { shelfLifeByRipeness: input.shelfLifeByRipeness }
        : {}),
      ...(input.heatSensitivity !== undefined ? { heatSensitivity: input.heatSensitivity } : {}),
      ...(input.lossTable !== undefined ? { lossTable: input.lossTable } : {}),
      ...(input.tempMin !== undefined ? { tempMin: input.tempMin } : {}),
      ...(input.tempMax !== undefined ? { tempMax: input.tempMax } : {}),
      ...(input.humidityMin !== undefined ? { humidityMin: input.humidityMin } : {}),
      ...(input.humidityMax !== undefined ? { humidityMax: input.humidityMax } : {}),
      ...(input.ethyleneClass !== undefined ? { ethyleneClass: input.ethyleneClass } : {}),
      ...(input.pricePerTonDzd !== undefined ? { pricePerTonDzd: input.pricePerTonDzd } : {}),
    },
  });

  return { profile: mapCropProfileToEngine(updated), assumption: true };
}

// List AssumptionConfig records.
export async function listAssumptions(prisma: PrismaClient) {
  const rows = await prisma.assumptionConfig.findMany({ orderBy: { key: 'asc' } });
  const values = await loadAssumptions(prisma);
  return { assumptions: rows, values, assumption: true };
}

// Update AssumptionConfig values by key.
export async function updateAssumptions(prisma: PrismaClient, input: UpdateAssumptionsInput) {
  await prisma.$transaction(
    Object.entries(input.updates).map(([key, valueNumber]) =>
      prisma.assumptionConfig.upsert({
        where: { key },
        update: { valueNumber },
        create: {
          key,
          label: key,
          valueNumber,
          unit: 'assumed',
          isAssumed: true,
        },
      })
    )
  );
  return listAssumptions(prisma);
}

// List all issued digital cold-chain passports.
export async function listPassports(prisma: PrismaClient) {
  const passports = await prisma.passport.findMany({
    include: {
      batch: true,
      room: true,
      decision: true,
    },
    orderBy: { issuedAt: 'desc' },
  });
  return { passports, assumption: true };
}

// Advance a batch through gate log steps (arrived -> weighed -> unloading -> finished).
export async function recordGateEvent(
  prisma: PrismaClient,
  loadId: string,
  input: GateEventInput
) {
  const batch = await prisma.batch.findUnique({ where: { id: loadId } });
  if (!batch) {
    throw new AppError(404, 'LOAD_NOT_FOUND', `Load "${loadId}" not found`);
  }

  const nextStatusMap: Record<GateEventInput['step'], BatchStatus> = {
    arrived: BatchStatus.IN_QUEUE,
    weighed: BatchStatus.IN_QUEUE,
    unloading: BatchStatus.PROCESSING,
    finished: BatchStatus.COMPLETED,
  };

  const nextTonnage =
    input.step === 'weighed' && input.actualTons !== undefined
      ? Math.max(1, input.actualTons - (input.rejectedTons ?? 0))
      : batch.tonnage;

  const updated = await prisma.batch.update({
    where: { id: loadId },
    data: {
      status: nextStatusMap[input.step],
      tonnage: nextTonnage,
      arrivedAt: batch.arrivedAt ?? new Date(),
    },
    include: { crop: true },
  });

  return { load: updated, step: input.step, assumption: true };
}

// Record a PLAN-level Radar pre-book or plant-routing decision.
export async function recordForecastAction(prisma: PrismaClient, input: ForecastActionInput) {
  const region = await prisma.region.findFirst({
    where: {
      OR: [
        { id: input.regionId },
        { code: { equals: input.regionId, mode: 'insensitive' } },
        { name: { equals: input.regionId, mode: 'insensitive' } },
      ],
    },
  });
  if (!region) {
    throw new AppError(404, 'REGION_NOT_FOUND', `Region "${input.regionId}" not found`);
  }

  const decision = await prisma.decision.create({
    data: {
      level: DecisionLevel.PLAN,
      regionId: region.id,
      recommendedAction: input.action as DecisionAction,
      chosenAction: input.action as DecisionAction,
      status: ApprovalStatus.APPROVED,
      overrideReason: `${input.tons} t -> ${input.targetName}${input.week ? ` (${input.week})` : ''}`,
      decidedByRole: OperatorRole.STORAGE_MANAGER,
      decidedByName: 'Storage manager',
      decidedAt: new Date(),
      isAssumedDzd: true,
    },
  });

  return { decision, assumption: true };
}

// Execute a consolidation move moving an active room allocation into another room.
export async function applyConsolidationMove(
  prisma: PrismaClient,
  input: ApplyConsolidationInput
) {
  return prisma.$transaction(async (tx) => {
    const [fromRoom, toRoom, allocation] = await Promise.all([
      tx.coldRoom.findUnique({ where: { id: input.fromRoomId } }),
      tx.coldRoom.findUnique({ where: { id: input.toRoomId } }),
      tx.roomAllocation.findFirst({
        where: {
          roomId: input.fromRoomId,
          batchId: input.batchId,
          status: AllocationStatus.ACTIVE,
        },
      }),
    ]);

    if (!fromRoom) {
      throw new AppError(404, 'ROOM_NOT_FOUND', `Source room "${input.fromRoomId}" not found`);
    }
    if (!toRoom) {
      throw new AppError(404, 'ROOM_NOT_FOUND', `Target room "${input.toRoomId}" not found`);
    }
    if (!allocation) {
      throw new AppError(404, 'ALLOCATION_NOT_FOUND', 'Active batch allocation not found in source room');
    }

    const freeTarget = Math.max(0, toRoom.capacityTons - toRoom.usedTons);
    if (freeTarget < allocation.tonsAllocated) {
      throw new AppError(
        409,
        'ROOM_CAPACITY_EXCEEDED',
        `Target room ${toRoom.code} only has ${freeTarget}t free`
      );
    }

    await tx.roomAllocation.update({
      where: { id: allocation.id },
      data: { roomId: toRoom.id },
    });

    await tx.coldRoom.update({
      where: { id: fromRoom.id },
      data: {
        usedTons: Math.max(0, fromRoom.usedTons - allocation.tonsAllocated),
        status: RoomStatus.AVAILABLE,
      },
    });

    const nextToUsed = toRoom.usedTons + allocation.tonsAllocated;
    await tx.coldRoom.update({
      where: { id: toRoom.id },
      data: {
        usedTons: nextToUsed,
        status: nextToUsed >= toRoom.capacityTons ? RoomStatus.FULL : RoomStatus.AVAILABLE,
      },
    });

    return { movedTons: allocation.tonsAllocated, fromRoomId: fromRoom.id, toRoomId: toRoom.id };
  });
}
