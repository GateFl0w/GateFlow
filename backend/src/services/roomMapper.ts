import { Prisma, PrismaClient } from '@prisma/client';
import { deriveRoomPosition } from '../engine/compat';
import { RoomInput, RoomPosition } from '../engine/types';

export type ColdRoomWithRelations = Prisma.ColdRoomGetPayload<{
  include: {
    site: true;
    allocations: {
      where: { status: 'ACTIVE' };
      include: { batch: { include: { crop: true } } };
    };
  };
}>;

// Map a Prisma ColdRoom (with site and active allocations) into an engine RoomInput.
export function mapColdRoomToEngine(
  room: ColdRoomWithRelations,
  transportCostPerTonDzd: number
): RoomInput {
  const freeTons = Math.max(0, room.capacityTons - room.usedTons);
  return {
    id: room.id,
    code: room.code,
    name: room.name,
    siteId: room.siteId,
    siteName: room.site.name,
    regionId: room.site.regionId,
    isRented: room.isRented,
    capacityTons: room.capacityTons,
    usedTons: room.usedTons,
    freeTons,
    tempC: room.lastLoggedTempC ?? room.targetTempC,
    humidityPct: room.lastLoggedHumidityPct ?? room.targetHumidityPct,
    rentPerTonDayDzd: room.rentPerTonDayDzd,
    energyCostPerTonDayDzd: room.energyCostPerTonDayDzd,
    transportCostPerTonDzd,
    status: room.status,
    contents: room.allocations.map((alloc) => ({
      batchId: alloc.batchId,
      cropName: alloc.batch.crop.name,
      ethyleneClass: alloc.batch.crop.ethyleneClass,
      tonsAllocated: alloc.tonsAllocated,
      enteredAtIso: alloc.enteredAt.toISOString(),
      plannedExitAtIso: alloc.plannedExitAt.toISOString(),
      shelfLifeCeilingAtIso: alloc.shelfLifeCeilingAt.toISOString(),
    })),
  };
}

// Load all cold rooms with active contents and compute transport cost from originSiteId.
export async function loadRoomsForEngine(
  prisma: PrismaClient,
  originSiteId: string | null,
  defaultTransportPerTonDzd: number
): Promise<{ rooms: RoomInput[]; rawRooms: ColdRoomWithRelations[] }> {
  const [rawRooms, routes] = await Promise.all([
    prisma.coldRoom.findMany({
      include: {
        site: true,
        allocations: {
          where: { status: 'ACTIVE' },
          include: { batch: { include: { crop: true } } },
        },
      },
      orderBy: { code: 'asc' },
    }),
    originSiteId
      ? prisma.transportRoute.findMany({ where: { fromSiteId: originSiteId } })
      : Promise.resolve([]),
  ]);

  const routeCostByDestSite = new Map<string, number>();
  for (const route of routes) {
    routeCostByDestSite.set(route.toSiteId, route.costPerTonDzd);
  }

  const rooms = rawRooms.map((room) => {
    const transportCost =
      originSiteId && room.siteId === originSiteId
        ? 0
        : (routeCostByDestSite.get(room.siteId) ?? defaultTransportPerTonDzd);
    return mapColdRoomToEngine(room, transportCost);
  });

  return { rooms, rawRooms };
}

// Compute derived FIFO/FEFO room positions for every active allocation in a room.
export function annotateRoomAllocationsWithPosition(room: ColdRoomWithRelations): Array<{
  allocationId: string;
  batchId: string;
  batchCode: string;
  cropName: string;
  tonsAllocated: number;
  enteredAt: Date;
  plannedExitAt: Date;
  shelfLifeCeilingAt: Date;
  ethyleneConflictFlag: boolean;
  roomPosition: RoomPosition;
}> {
  const exitIsos = room.allocations.map((a) => a.plannedExitAt.toISOString());
  return room.allocations.map((a) => ({
    allocationId: a.id,
    batchId: a.batchId,
    batchCode: a.batch.batchCode,
    cropName: a.batch.crop.name,
    tonsAllocated: a.tonsAllocated,
    enteredAt: a.enteredAt,
    plannedExitAt: a.plannedExitAt,
    shelfLifeCeilingAt: a.shelfLifeCeilingAt,
    ethyleneConflictFlag: a.ethyleneConflictFlag,
    roomPosition: deriveRoomPosition(a.plannedExitAt.toISOString(), exitIsos),
  }));
}
