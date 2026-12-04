import { evaluateRoomForLoad } from './allocate';
import {
  clamp,
  classifyRiskBand,
  computeRisk,
  effectiveCapacityTph,
  getShelfLifeHours,
  lossFraction,
  waitHours,
} from './risk';
import {
  AssumptionValues,
  BatchLoadInput,
  FactoryCapacityInput,
  ReceivingAction,
  RiskBand,
  RoomInput,
} from './types';

export interface ReceivingOptionCost {
  action: ReceivingAction;
  isFeasible: boolean;
  infeasibleReason: string | null;
  targetRoomId: string | null;
  targetRoomCode: string | null;
  waitLossDzd: number;
  rentCostDzd: number;
  transportCostDzd: number;
  energyCostDzd: number;
  decayLossDzd: number;
  totalCostDzd: number;
  needsSignoff: boolean;
}

export interface ReceivingDecisionCard {
  loadId: string;
  batchCode: string;
  cropName: string;
  tonnage: number;
  ripeness: BatchLoadInput['ripeness'];
  isDispatched: boolean;
  waitHours: number;
  risk: number;
  riskBand: RiskBand;
  recommendation: ReceivingAction;
  recommendedRoomId: string | null;
  recommendedRoomCode: string | null;
  estimatedCostDzd: number;
  needsSignoff: boolean;
  oneLineReason: string;
  options: ReceivingOptionCost[];
}

export interface ReceivingPlanResult {
  method: 'Heuristic (highest-risk-first greedy planner, not globally optimal)';
  factory: {
    siteId: string;
    siteName: string;
    nominalTonsPerHour: number;
    effectiveCapacityTph: number;
  };
  decisionCards: ReceivingDecisionCard[];
  assumption: true;
}

// Plan hourly receiving decisions for queued loads using a highest-risk-first heuristic.
export function planReceiving(
  queue: BatchLoadInput[],
  rooms: RoomInput[],
  factory: FactoryCapacityInput,
  assumptions: AssumptionValues,
  referenceTimeIso: string
): ReceivingPlanResult {
  const effCap = effectiveCapacityTph(factory);

  // Clone mutable room state so capacity and ethylene contents update as rooms are reserved.
  const workingRooms: RoomInput[] = rooms.map((r) => ({
    ...r,
    contents: [...r.contents],
  }));

  const orderedQueue = [...queue].sort(
    (a, b) => (a.queuePosition ?? 9999) - (b.queuePosition ?? 9999)
  );

  let cumulativeTonsAhead = 0;
  const scored = orderedQueue.map((load, idx) => {
    const waitHrs = waitHours(cumulativeTonsAhead, effCap);
    cumulativeTonsAhead += load.tonnage;
    const shelfLifeHrs =
      load.remainingShelfLifeHours > 0
        ? load.remainingShelfLifeHours
        : getShelfLifeHours(load.crop, load.ripeness);
    const risk = computeRisk(waitHrs, load.crop.heatSensitivity, shelfLifeHrs);
    return { load, idx, waitHrs, risk };
  });

  // Sort by highest spoilage risk first to protect fragile loads before rooms fill up.
  const prioritized = [...scored].sort((a, b) => b.risk - a.risk || a.idx - b.idx);
  const cards: ReceivingDecisionCard[] = [];

  for (const item of prioritized) {
    const { load, waitHrs, risk } = item;
    const riskBand = classifyRiskBand(risk, assumptions);
    const shelfLifeHrs =
      load.remainingShelfLifeHours > 0
        ? load.remainingShelfLifeHours
        : getShelfLifeHours(load.crop, load.ripeness);

    const processLoss = round2(
      lossFraction(risk, load.crop.lossTable) * load.crop.pricePerTonDzd * load.tonnage
    );
    const processOption: ReceivingOptionCost = {
      action: 'PROCESS',
      isFeasible: true,
      infeasibleReason: null,
      targetRoomId: null,
      targetRoomCode: null,
      waitLossDzd: processLoss,
      rentCostDzd: 0,
      transportCostDzd: 0,
      energyCostDzd: 0,
      decayLossDzd: 0,
      totalCostDzd: processLoss,
      needsSignoff: false,
    };

    const plannedExitIso = addHoursIso(referenceTimeIso, Math.max(1, load.targetStorageDays) * 24);
    const roomEvals = workingRooms
      .map((room) => ({
        room,
        evalResult: evaluateRoomForLoad(load, room, plannedExitIso),
      }))
      .filter(({ room, evalResult }) => evalResult.compatible && room.freeTons >= load.tonnage)
      .sort((a, b) => a.evalResult.totalCostDzd - b.evalResult.totalCostDzd);

    const bestRoom = roomEvals[0];
    const coldRoomOption: ReceivingOptionCost = bestRoom
      ? {
          action: 'COLD_ROOM',
          isFeasible: true,
          infeasibleReason: null,
          targetRoomId: bestRoom.room.id,
          targetRoomCode: bestRoom.room.code,
          waitLossDzd: 0,
          rentCostDzd: bestRoom.evalResult.rentCostDzd,
          transportCostDzd: bestRoom.evalResult.transportCostDzd,
          energyCostDzd: bestRoom.evalResult.energyCostDzd,
          decayLossDzd: bestRoom.evalResult.decayLossDzd,
          totalCostDzd: bestRoom.evalResult.totalCostDzd,
          needsSignoff: false,
        }
      : {
          action: 'COLD_ROOM',
          isFeasible: false,
          infeasibleReason: 'No compatible cold room with enough free capacity',
          targetRoomId: null,
          targetRoomCode: null,
          waitLossDzd: 0,
          rentCostDzd: 0,
          transportCostDzd: 0,
          energyCostDzd: 0,
          decayLossDzd: 0,
          totalCostDzd: Number.POSITIVE_INFINITY,
          needsSignoff: false,
        };

    // Delaying an undispatched load risks starving the line if queue wait is short.
    const starveFactor = clamp(1 - waitHrs / 4, 0.05, 1);
    const delayCost = round2(
      assumptions.lineStarvationCostPerTonDzd * load.tonnage * starveFactor
    );
    const delayOption: ReceivingOptionCost = !load.isDispatched
      ? {
          action: 'DELAY',
          isFeasible: true,
          infeasibleReason: null,
          targetRoomId: null,
          targetRoomCode: null,
          waitLossDzd: 0,
          rentCostDzd: 0,
          transportCostDzd: 0,
          energyCostDzd: 0,
          decayLossDzd: delayCost,
          totalCostDzd: delayCost,
          needsSignoff: false,
        }
      : {
          action: 'DELAY',
          isFeasible: false,
          infeasibleReason: 'Load is already dispatched from the farm',
          targetRoomId: null,
          targetRoomCode: null,
          waitLossDzd: 0,
          rentCostDzd: 0,
          transportCostDzd: 0,
          energyCostDzd: 0,
          decayLossDzd: 0,
          totalCostDzd: Number.POSITIVE_INFINITY,
          needsSignoff: false,
        };

    const divertAllowed = risk >= assumptions.qualityCutoffRiskThreshold;
    const divertCost = round2(
      assumptions.divertLossFraction * load.crop.pricePerTonDzd * load.tonnage
    );
    const divertOption: ReceivingOptionCost = divertAllowed
      ? {
          action: 'DIVERT',
          isFeasible: true,
          infeasibleReason: null,
          targetRoomId: null,
          targetRoomCode: null,
          waitLossDzd: 0,
          rentCostDzd: 0,
          transportCostDzd: 0,
          energyCostDzd: 0,
          decayLossDzd: divertCost,
          totalCostDzd: divertCost,
          needsSignoff: true,
        }
      : {
          action: 'DIVERT',
          isFeasible: false,
          infeasibleReason: `Risk ${round2(risk)} is below quality cutoff (${assumptions.qualityCutoffRiskThreshold})`,
          targetRoomId: null,
          targetRoomCode: null,
          waitLossDzd: 0,
          rentCostDzd: 0,
          transportCostDzd: 0,
          energyCostDzd: 0,
          decayLossDzd: 0,
          totalCostDzd: Number.POSITIVE_INFINITY,
          needsSignoff: true,
        };

    const allOptions = [processOption, coldRoomOption, delayOption, divertOption];
    const feasibleOptions = allOptions
      .filter((o) => o.isFeasible)
      .sort((a, b) => a.totalCostDzd - b.totalCostDzd);
    const chosen = feasibleOptions[0] ?? processOption;

    if (chosen.action === 'COLD_ROOM' && chosen.targetRoomId && bestRoom) {
      bestRoom.room.freeTons = Math.max(0, bestRoom.room.freeTons - load.tonnage);
      bestRoom.room.usedTons += load.tonnage;
      bestRoom.room.contents.push({
        batchId: load.id,
        cropName: load.crop.name,
        ethyleneClass: load.crop.ethyleneClass,
        tonsAllocated: load.tonnage,
        enteredAtIso: referenceTimeIso,
        plannedExitAtIso: plannedExitIso,
        shelfLifeCeilingAtIso: addHoursIso(referenceTimeIso, shelfLifeHrs),
      });
    }

    cards.push({
      loadId: load.id,
      batchCode: load.batchCode,
      cropName: load.crop.name,
      tonnage: load.tonnage,
      ripeness: load.ripeness,
      isDispatched: load.isDispatched,
      waitHours: round2(waitHrs),
      risk: round2(risk),
      riskBand,
      recommendation: chosen.action,
      recommendedRoomId: chosen.targetRoomId,
      recommendedRoomCode: chosen.targetRoomCode,
      estimatedCostDzd: chosen.totalCostDzd,
      needsSignoff: chosen.needsSignoff,
      oneLineReason: buildOneLineReason(chosen, waitHrs, risk, riskBand),
      options: allOptions.map((o) => ({
        ...o,
        totalCostDzd: Number.isFinite(o.totalCostDzd) ? o.totalCostDzd : -1,
      })),
    });
  }

  return {
    method: 'Heuristic (highest-risk-first greedy planner, not globally optimal)',
    factory: {
      siteId: factory.siteId,
      siteName: factory.siteName,
      nominalTonsPerHour: factory.nominalTonsPerHour,
      effectiveCapacityTph: round2(effCap),
    },
    decisionCards: cards,
    assumption: true,
  };
}

// Build a concise human-readable reason for the recommended receiving option.
function buildOneLineReason(
  chosen: ReceivingOptionCost,
  waitHrs: number,
  risk: number,
  riskBand: RiskBand
): string {
  if (chosen.action === 'COLD_ROOM') {
    return `Wait ${round2(waitHrs)}h gives ${riskBand} risk (${round2(risk)}); storing in ${chosen.targetRoomCode} is cheaper than waiting.`;
  }
  if (chosen.action === 'DELAY') {
    return `Load not yet dispatched while queue wait is ${round2(waitHrs)}h; delaying farm dispatch saves spoilage.`;
  }
  if (chosen.action === 'DIVERT') {
    return `${riskBand} risk (${round2(risk)}) exceeds quality cutoff; human sign-off required to divert.`;
  }
  return `Queue wait ${round2(waitHrs)}h keeps ${riskBand} risk (${round2(risk)}); direct processing is cheapest.`;
}

// Pure ISO timestamp helper without calling Date.now() inside the engine.
function addHoursIso(baseIso: string, hours: number): string {
  const ms = Date.parse(baseIso) + hours * 3600 * 1000;
  return new Date(ms).toISOString();
}

// Round a numeric value to two decimals.
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
