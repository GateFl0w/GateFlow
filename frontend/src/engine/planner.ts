import type { AppSettings, CropProfile, Decision, DecisionAction, Load, Room } from '../data/types';
import { computeLoadOptions } from './options';
import { computeLossPct, computeRisk, computeWaitHours, getEffectiveCapacity } from './risk';

export interface PlannedBoard {
  effectiveCapacity: number;
  lineStopped: boolean;
  decisions: Decision[];
  loadRisks: Record<string, number>;
  loadWaitHours: Record<string, number>;
  loadLineStopped: Record<string, boolean>;
  queueTonsAhead: Record<string, number>;
  estimatedSavingDzd: number;
  baselineTotalCostDzd: number;
  recommendedTotalCostDzd: number;
}

function formatDzd(val: number): string {
  return val.toLocaleString('en-US');
}

export function planReceivingBoard(params: {
  loads: Load[];
  crops: CropProfile[];
  rooms: Room[];
  settings: AppSettings;
  fractionDown: number;
  existingDecisions?: Decision[];
}): PlannedBoard {
  const { loads, crops, rooms, settings, fractionDown, existingDecisions = [] } = params;
  const cropsById: Record<string, CropProfile> = {};
  for (const c of crops) {
    cropsById[c.id] = c;
  }

  const effectiveCapacity = getEffectiveCapacity(settings.nominalTph, fractionDown);

  // Preserve already approved/changed decisions
  const fixedDecisionsByLoad: Record<string, Decision> = {};
  for (const d of existingDecisions) {
    if (d.status === 'approved' || d.status === 'changed') {
      fixedDecisionsByLoad[d.loadId] = d;
    }
  }

  // Sort loads by arrivalOrder to compute initial queue waits
  const ordered = [...loads].sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  const loadRisks: Record<string, number> = {};
  const loadWaitHours: Record<string, number> = {};
  const loadLineStopped: Record<string, boolean> = {};
  const queueTonsAhead: Record<string, number> = {};

  let cumulativeTons = 0;
  let baselineTotalCostDzd = 0;

  for (const load of ordered) {
    const crop = cropsById[load.crop] ?? crops[0];
    if (load.status === 'approved') {
      queueTonsAhead[load.id] = 0;
      loadWaitHours[load.id] = 0;
      loadLineStopped[load.id] = false;
      loadRisks[load.id] = computeRisk(
        load.hoursSinceHarvest,
        0,
        settings.yardTempC,
        crop,
        load.ripeness
      );
      continue;
    }

    if (load.status === 'unloading') {
      queueTonsAhead[load.id] = 0;
      loadWaitHours[load.id] = 0;
      loadLineStopped[load.id] = effectiveCapacity <= 0;
      loadRisks[load.id] = computeRisk(
        load.hoursSinceHarvest,
        0,
        settings.yardTempC,
        crop,
        load.ripeness
      );
      cumulativeTons += load.tons;
      continue;
    }

    if (load.status === 'at_farm') {
      const expected = load.expectedArrivalHours ?? 3;
      const { waitHours, lineStopped } = computeWaitHours(cumulativeTons, effectiveCapacity);
      const effectiveWait = Math.max(expected, waitHours);
      queueTonsAhead[load.id] = cumulativeTons;
      loadWaitHours[load.id] = Math.max(0, waitHours - expected);
      loadLineStopped[load.id] = lineStopped;
      loadRisks[load.id] = computeRisk(
        load.hoursSinceHarvest,
        effectiveWait,
        settings.yardTempC,
        crop,
        load.ripeness
      );
      const baseLoss = computeLossPct(loadRisks[load.id], crop);
      baselineTotalCostDzd += Math.round((load.tons * crop.pricePerTon * baseLoss) / 100);
      continue;
    }

    // queued
    queueTonsAhead[load.id] = cumulativeTons;
    const { waitHours, lineStopped } = computeWaitHours(cumulativeTons, effectiveCapacity);
    loadWaitHours[load.id] = waitHours;
    loadLineStopped[load.id] = lineStopped;
    loadRisks[load.id] = computeRisk(
      load.hoursSinceHarvest,
      waitHours,
      settings.yardTempC,
      crop,
      load.ripeness
    );
    const baseLoss = computeLossPct(loadRisks[load.id], crop);
    baselineTotalCostDzd += Math.round((load.tons * crop.pricePerTon * baseLoss) / 100);
    cumulativeTons += load.tons;
  }

  // Reserve capacity for fixed decisions first
  let reservedLineTons = ordered
    .filter((l) => l.status === 'unloading')
    .reduce((sum, l) => sum + l.tons, 0);

  const roomFreeMap: Record<string, number> = {};
  for (const r of rooms) {
    roomFreeMap[r.id] = r.freeTons;
  }

  const actionableLoads = ordered.filter(
    (l) => l.status === 'queued' || l.status === 'at_farm'
  );

  // Sort actionable loads: queued trucks (by risk descending) before at_farm loads,
  // because queued trucks are physically at the gate and determine the line buffer for at_farm dispatches.
  const byRiskDesc = [...actionableLoads].sort((a, b) => {
    if (a.status !== b.status) {
      return a.status === 'at_farm' ? 1 : -1;
    }
    const diff = (loadRisks[b.id] ?? 0) - (loadRisks[a.id] ?? 0);
    if (Math.abs(diff) > 1e-6) return diff;
    return a.arrivalOrder - b.arrivalOrder;
  });

  const decisions: Decision[] = [];
  let recommendedTotalCostDzd = 0;

  // Apply fixed decisions first so capacity reservations stay accurate
  for (const load of byRiskDesc) {
    const fixed = fixedDecisionsByLoad[load.id];
    if (fixed) {
      if (fixed.action === 'PROCESS') {
        reservedLineTons += load.tons;
      } else if (fixed.action === 'COLD_ROOM' && fixed.roomId && roomFreeMap[fixed.roomId] !== undefined) {
        roomFreeMap[fixed.roomId] = Math.max(0, roomFreeMap[fixed.roomId] - load.tons);
      }
    }
  }

  for (const load of byRiskDesc) {
    const existing = fixedDecisionsByLoad[load.id];
    if (existing) {
      const chosenCost = existing.costs[existing.action] ?? 0;
      recommendedTotalCostDzd += chosenCost;
      decisions.push(existing);
      continue;
    }

    const crop = cropsById[load.crop] ?? crops[0];
    const { waitHours: waitOnLine } = computeWaitHours(reservedLineTons, effectiveCapacity);
    const queueRemainingHours = waitOnLine;

    const evalResult = computeLoadOptions({
      load,
      crop,
      cropsById,
      waitHoursOnLine: waitOnLine,
      currentQueueRisk: loadRisks[load.id] ?? 0,
      rooms,
      roomFreeMap,
      settings,
      queueRemainingHours,
    });

    const candidates: DecisionAction[] = ['PROCESS', 'COLD_ROOM', 'DELAY', 'DIVERT'];
    let bestAction: DecisionAction = 'PROCESS';
    let bestCost = Number.POSITIVE_INFINITY;

    for (const action of candidates) {
      const c = evalResult.costs[action];
      if (c !== null && c < bestCost) {
        bestCost = c;
        bestAction = action;
      }
    }

    if (bestCost === Number.POSITIVE_INFINITY) {
      bestCost = evalResult.costs.PROCESS ?? 0;
      bestAction = 'PROCESS';
    }

    recommendedTotalCostDzd += bestCost;

    let chosenRoomId: string | undefined;
    if (bestAction === 'PROCESS') {
      reservedLineTons += load.tons;
    } else if (bestAction === 'COLD_ROOM' && evalResult.bestRoomId) {
      chosenRoomId = evalResult.bestRoomId;
      roomFreeMap[chosenRoomId] = Math.max(0, (roomFreeMap[chosenRoomId] ?? 0) - load.tons);
    }

    const riskVal = (loadRisks[load.id] ?? 0).toFixed(2);
    let reason = '';
    if (bestAction === 'PROCESS') {
      reason =
        effectiveCapacity <= 0
          ? `Risk ${riskVal} with line stopped: queue first on restart (${formatDzd(bestCost)} DZD est.).`
          : `Risk ${riskVal} and ${waitOnLine.toFixed(1)} h wait: process now.`;
    } else if (bestAction === 'COLD_ROOM') {
      const rentTransport = evalResult.coldRoomRentTransportDzd ?? bestCost;
      reason = `Rent + transport (${formatDzd(rentTransport)} DZD) is below waiting loss (${formatDzd(evalResult.processLossDzd)} DZD).`;
    } else if (bestAction === 'DELAY') {
      reason = `Queue covers ${queueRemainingHours.toFixed(1)} h (>= 1 h buffer): hold at farm to skip yard heat.`;
    } else {
      reason = `Risk ${riskVal} >= 0.90: divert batch to cap further spoilage loss.`;
    }

    decisions.push({
      id: `dec-${load.id}`,
      loadId: load.id,
      action: bestAction,
      roomId: chosenRoomId,
      costs: evalResult.costs,
      infeasibleReasons: evalResult.infeasibleReasons,
      reason,
      status: 'pending',
    });
  }

  // Include approved/changed decisions whose load status is already 'approved'
  for (const d of existingDecisions) {
    if (
      (d.status === 'approved' || d.status === 'changed') &&
      !decisions.some((x) => x.loadId === d.loadId)
    ) {
      decisions.push(d);
    }
  }

  const estimatedSavingDzd = Math.max(0, baselineTotalCostDzd - recommendedTotalCostDzd);

  return {
    effectiveCapacity,
    lineStopped: effectiveCapacity <= 0,
    decisions,
    loadRisks,
    loadWaitHours,
    loadLineStopped,
    queueTonsAhead,
    estimatedSavingDzd,
    baselineTotalCostDzd,
    recommendedTotalCostDzd,
  };
}
