import {
  AllocationStatus,
  ApprovalStatus,
  BatchStatus,
  DecisionAction,
  DecisionLevel,
  Prisma,
  PrismaClient,
  RoomStatus,
} from '@prisma/client';
import { checkCompatibility, deriveRoomPosition } from '../engine/compat';
import { generatePassportPdf, PASSPORT_LEGAL_NOTE } from '../engine/passport';
import {
  classifyRiskBand,
  computeRisk,
  effectiveCapacityTph,
  getShelfLifeHours,
  lossFraction,
  waitHours,
} from '../engine/risk';
import { RoomPosition } from '../engine/types';
import { AppError } from '../utils/errors';
import { ApproveDecisionInput } from '../validators/decisions';
import { loadAssumptions } from './assumptions';
import { mapCropProfileToEngine } from './cropProfileMapper';
import { mapColdRoomToEngine } from './roomMapper';

// Approve or override a receiving decision, update batch/room state, and issue a passport.
export async function approveDecision(prisma: PrismaClient, input: ApproveDecisionInput) {
  const assumptions = await loadAssumptions(prisma);

  return prisma.$transaction(async (tx) => {
    const batch = await tx.batch.findUnique({
      where: { id: input.loadId },
      include: {
        crop: true,
        destinationSite: {
          include: { lineEvents: { where: { endedAt: null } } },
        },
        decisions: {
          where: { status: ApprovalStatus.PENDING },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!batch) {
      throw new AppError(404, 'LOAD_NOT_FOUND', `Load "${input.loadId}" not found`);
    }

    const crop = mapCropProfileToEngine(batch.crop);
    const pendingDecision = batch.decisions[0] ?? null;

    if (input.option === 'DELAY' && batch.status !== BatchStatus.EN_ROUTE_FARM) {
      throw new AppError(
        400,
        'DELAY_UNAVAILABLE',
        'DELAY is only allowed for loads that have not left the farm yet'
      );
    }

    // Compute wait/risk metrics from current factory & queue state if no pending decision exists.
    const aheadBatches = await tx.batch.findMany({
      where: {
        destinationSiteId: batch.destinationSiteId,
        status: { in: [BatchStatus.IN_QUEUE, BatchStatus.EN_ROUTE_FARM] },
        queuePosition: { lt: batch.queuePosition ?? 9999 },
      },
      select: { tonnage: true },
    });
    const tonsAhead = aheadBatches.reduce((sum, b) => sum + b.tonnage, 0);
    const effCap = effectiveCapacityTph({
      siteId: batch.destinationSite.id,
      siteName: batch.destinationSite.name,
      nominalTonsPerHour: batch.destinationSite.nominalTonsPerHour,
      fractionOfHourDown: batch.destinationSite.fractionOfHourDown,
      activeBreakdowns: batch.destinationSite.lineEvents.map((e) => ({
        fractionDown: e.fractionDown,
        startedAtIso: e.startedAt.toISOString(),
        endedAtIso: e.endedAt ? e.endedAt.toISOString() : null,
      })),
    });

    const computedWait = pendingDecision?.computedWaitHours ?? waitHours(tonsAhead, effCap);
    const shelfLifeHrs =
      batch.remainingShelfLifeHours > 0
        ? batch.remainingShelfLifeHours
        : getShelfLifeHours(crop, batch.ripeness);
    const computedRiskVal =
      pendingDecision?.computedRisk ??
      computeRisk(computedWait, crop.heatSensitivity, shelfLifeHrs);
    const riskBand = pendingDecision?.riskBand ?? classifyRiskBand(computedRiskVal, assumptions);

    let chosenRoomId: string | null = null;
    let roomCode: string | null = null;
    let roomPosition: RoomPosition | null = null;

    const now = new Date();
    const plannedDays = Math.max(1, batch.targetStorageDays ?? 2);
    const plannedExitAt = new Date(now.getTime() + plannedDays * 24 * 3600 * 1000);
    const shelfLifeCeilingAt = new Date(now.getTime() + shelfLifeHrs * 3600 * 1000);

    if (input.option === 'COLD_ROOM') {
      const targetRoomId = input.roomId ?? pendingDecision?.recommendedRoomId;
      if (!targetRoomId) {
        throw new AppError(400, 'ROOM_REQUIRED', 'roomId is required when choosing COLD_ROOM');
      }

      const roomRow = await tx.coldRoom.findUnique({
        where: { id: targetRoomId },
        include: {
          site: true,
          allocations: {
            where: { status: AllocationStatus.ACTIVE },
            include: { batch: { include: { crop: true } } },
          },
        },
      });
      if (!roomRow) {
        throw new AppError(404, 'ROOM_NOT_FOUND', `ColdRoom "${targetRoomId}" not found`);
      }

      const roomEngine = mapColdRoomToEngine(roomRow, assumptions.defaultTransportPerTonDzd);
      const compat = checkCompatibility(crop, roomEngine);
      if (!compat.compatible) {
        throw new AppError(409, 'ROOM_INCOMPATIBLE', compat.reasons.join('; '));
      }
      if (roomEngine.freeTons < batch.tonnage) {
        throw new AppError(
          409,
          'ROOM_CAPACITY_EXCEEDED',
          `Room ${roomRow.code} only has ${roomEngine.freeTons}t free; batch needs ${batch.tonnage}t`
        );
      }

      chosenRoomId = roomRow.id;
      roomCode = roomRow.code;

      const newUsed = roomRow.usedTons + batch.tonnage;
      await tx.coldRoom.update({
        where: { id: roomRow.id },
        data: {
          usedTons: newUsed,
          status: newUsed >= roomRow.capacityTons ? RoomStatus.FULL : RoomStatus.AVAILABLE,
        },
      });

      const existingExitIsos = roomRow.allocations.map((a) => a.plannedExitAt.toISOString());
      roomPosition = deriveRoomPosition(plannedExitAt.toISOString(), existingExitIsos);
    }

    const recommendedAction = pendingDecision?.recommendedAction ?? (input.option as DecisionAction);
    const approvalStatus =
      pendingDecision && pendingDecision.recommendedAction !== input.option
        ? ApprovalStatus.CHANGED
        : ApprovalStatus.APPROVED;

    const estimatedSpoilageLoss =
      input.actuals?.actualSpoilageLossDzd ??
      Math.round(lossFraction(computedRiskVal, crop.lossTable) * crop.pricePerTonDzd * batch.tonnage);

    const outcomeJson: Prisma.InputJsonValue = {
      predictedWaitHours: computedWait,
      actualWaitHours: input.actuals?.actualWaitHours ?? computedWait,
      notes: input.actuals?.notes ?? null,
    };

    const decision = pendingDecision
      ? await tx.decision.update({
          where: { id: pendingDecision.id },
          data: {
            status: approvalStatus,
            chosenAction: input.option as DecisionAction,
            chosenRoomId,
            overrideReason: input.overrideReason ?? null,
            decidedByName: input.approvedBy,
            decidedByRole: input.role,
            decidedAt: now,
            actualOutcomeJson: outcomeJson,
            actualSpoilageLossDzd: estimatedSpoilageLoss,
          },
        })
      : await tx.decision.create({
          data: {
            level: DecisionLevel.RECEIVE,
            batchId: batch.id,
            siteId: batch.destinationSiteId,
            regionId: batch.originRegionId,
            computedWaitHours: computedWait,
            computedRisk: computedRiskVal,
            riskBand,
            recommendedAction,
            recommendedRoomId: chosenRoomId,
            status: approvalStatus,
            chosenAction: input.option as DecisionAction,
            chosenRoomId,
            overrideReason: input.overrideReason ?? null,
            decidedByName: input.approvedBy,
            decidedByRole: input.role,
            decidedAt: now,
            actualOutcomeJson: outcomeJson,
            actualSpoilageLossDzd: estimatedSpoilageLoss,
            isAssumedDzd: true,
          },
        });

    const nextBatchStatus: Record<ApproveDecisionInput['option'], BatchStatus> = {
      PROCESS: BatchStatus.PROCESSING,
      COLD_ROOM: BatchStatus.IN_COLD_ROOM,
      DELAY: BatchStatus.EN_ROUTE_FARM,
      DIVERT: BatchStatus.DIVERTED,
    };

    await tx.batch.update({
      where: { id: batch.id },
      data: { status: nextBatchStatus[input.option] },
    });

    if (input.option === 'COLD_ROOM' && chosenRoomId) {
      await tx.roomAllocation.create({
        data: {
          batchId: batch.id,
          roomId: chosenRoomId,
          decisionId: decision.id,
          tonsAllocated: batch.tonnage,
          enteredAt: now,
          shelfLifeCeilingAt,
          plannedExitAt,
          ethyleneConflictFlag: false,
          status: AllocationStatus.ACTIVE,
        },
      });
    }

    const passportNumber = `SF-PASS-${now.getUTCFullYear()}-${decision.id.slice(-6).toUpperCase()}`;
    const passport = await tx.passport.create({
      data: {
        passportNumber,
        batchId: batch.id,
        decisionId: decision.id,
        roomId: chosenRoomId,
        originLabel: batch.originLabel,
        cropName: crop.name,
        tonnage: batch.tonnage,
        entryTime: now,
        shelfLifeCeiling: shelfLifeCeilingAt,
        plannedExitDate: plannedExitAt,
        isTraceabilityOnly: true,
      },
    });

    return {
      decision,
      passport,
      roomCode,
      roomPosition,
      legalNote: PASSPORT_LEGAL_NOTE,
      assumption: true,
    };
  });
}

// Fetch decision history and compute aggregate wait, lost tons, and DZD metrics.
export async function getDecisionsWithMetrics(prisma: PrismaClient) {
  const decisions = await prisma.decision.findMany({
    include: {
      batch: { include: { crop: true } },
      chosenRoom: true,
      recommendedRoom: true,
      passport: true,
      options: { orderBy: { rank: 'asc' } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const waits = decisions
    .map((d) => d.computedWaitHours)
    .filter((w): w is number => w !== null && w !== undefined);
  const avgWaitHours =
    waits.length > 0 ? round2(waits.reduce((a, b) => a + b, 0) / waits.length) : 0;
  const maxWaitHours = waits.length > 0 ? round2(Math.max(...waits)) : 0;

  let totalCostDzd = 0;
  let totalLostTons = 0;
  const predictedVsActualWait: Array<{
    decisionId: string;
    batchCode: string | null;
    predictedWaitHours: number | null;
    actualWaitHours: number | null;
  }> = [];

  for (const d of decisions) {
    const chosenOpt = d.options.find((o) => o.action === (d.chosenAction ?? d.recommendedAction));
    const cost = d.actualSpoilageLossDzd ?? chosenOpt?.totalCostDzd ?? 0;
    totalCostDzd += cost;

    if (d.batch && d.batch.crop.pricePerTonDzd > 0 && d.actualSpoilageLossDzd) {
      totalLostTons += d.actualSpoilageLossDzd / d.batch.crop.pricePerTonDzd;
    }

    const actualJson = d.actualOutcomeJson as { actualWaitHours?: number } | null;
    predictedVsActualWait.push({
      decisionId: d.id,
      batchCode: d.batch?.batchCode ?? null,
      predictedWaitHours: d.computedWaitHours,
      actualWaitHours: actualJson?.actualWaitHours ?? null,
    });
  }

  return {
    metrics: {
      totalDecisions: decisions.length,
      avgWaitHours,
      maxWaitHours,
      lostTons: round2(totalLostTons),
      totalCostDzd: round2(totalCostDzd),
      predictedVsActualWait,
    },
    decisions,
    assumption: true,
  };
}

// Look up a Passport by id or passportNumber and render its PDF buffer.
export async function getPassportPdfBuffer(
  prisma: PrismaClient,
  idOrNumber: string
): Promise<{ filename: string; buffer: Buffer }> {
  const passport = await prisma.passport.findFirst({
    where: { OR: [{ id: idOrNumber }, { passportNumber: idOrNumber }] },
    include: {
      decision: true,
      room: {
        include: {
          allocations: { where: { status: AllocationStatus.ACTIVE } },
        },
      },
    },
  });

  if (!passport) {
    throw new AppError(404, 'PASSPORT_NOT_FOUND', `Passport "${idOrNumber}" not found`);
  }

  let roomPosition: string | null = null;
  if (passport.room) {
    const exits = passport.room.allocations.map((a) => a.plannedExitAt.toISOString());
    roomPosition = deriveRoomPosition(passport.plannedExitDate.toISOString(), exits);
  }

  const buffer = await generatePassportPdf({
    passportNumber: passport.passportNumber,
    decisionId: passport.decisionId,
    cropName: passport.cropName,
    tonnage: passport.tonnage,
    originLabel: passport.originLabel,
    entryTimestampIso: passport.entryTime.toISOString(),
    shelfLifeCeilingIso: passport.shelfLifeCeiling.toISOString(),
    plannedExitDateIso: passport.plannedExitDate.toISOString(),
    chosenOption: passport.decision.chosenAction ?? passport.decision.recommendedAction,
    roomCode: passport.room?.code ?? null,
    roomPosition,
    decidedBy: passport.decision.decidedByName ?? null,
  });

  return { filename: `${passport.passportNumber}.pdf`, buffer };
}

// Round numeric outputs to two decimal places.
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
