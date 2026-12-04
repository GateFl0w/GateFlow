import cropsDefault from '../data/crops.json';
import { DEFAULT_SETTINGS } from '../data/seed';
import type {
  AllocatorBatch,
  AllocatorRoomResult,
  AppSettings,
  BenchmarkResult,
  BenchmarkScenario,
  ConsolidationMove,
  CropProfile,
  DecisionAction,
  GateStep,
  Load,
  Passport,
  Ripeness,
  Room,
} from '../data/types';
import { allocateBatch, type AllocationOutput } from '../engine/allocator';
import {
  buildRadarData,
  FORECAST_EVAL_SERIES,
  ML_MEAN_ERROR_PCT,
  MOCK_PLANTS,
  NAIVE_MEAN_ERROR_PCT,
} from '../engine/forecast';
import { planReceivingBoard, type PlannedBoard } from '../engine/planner';
import { simulate } from '../engine/simulate';
import { useAppStore } from '../store/useAppStore';

// Toggleable simulated failure rate (disabled by default per Section 5.5)
export const API_CONFIG = {
  randomFailureRate: 0,
};

function waitFakeLatency(minMs = 150, maxMs = 400): Promise<void> {
  const delay = Math.floor(minMs + Math.random() * (maxMs - minMs));
  return new Promise((resolve, reject) => {
    setTimeout(() => {
      if (API_CONFIG.randomFailureRate > 0 && Math.random() < API_CONFIG.randomFailureRate) {
        reject(new Error('Simulated network error. Please retry.'));
      } else {
        resolve();
      }
    }, delay);
  });
}

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function nextPassportId(counter: number): { id: string; nextCounter: number } {
  const next = counter + 1;
  return {
    id: `P-2026-${String(next).padStart(4, '0')}`,
    nextCounter: next,
  };
}

function addHoursFormatted(hours: number): string {
  const d = new Date(Date.now() + hours * 3600 * 1000);
  return `${d.toISOString().slice(0, 10)} ${String(d.getHours()).padStart(2, '0')}:${String(
    d.getMinutes()
  ).padStart(2, '0')}`;
}

function roleDisplayName(role: string): string {
  if (role === 'gate_operator') return 'Gate operator';
  if (role === 'storage_manager') return 'Storage manager';
  return 'Receiving manager';
}

export async function getHome() {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const board = planReceivingBoard({
    loads: s.loads,
    crops: s.crops,
    rooms: s.rooms,
    settings: s.settings,
    fractionDown: s.fractionDown,
    existingDecisions: s.decisions,
  });

  const pendingDecisions = board.decisions
    .filter((d) => d.status === 'pending')
    .sort((a, b) => (board.loadRisks[b.loadId] ?? 0) - (board.loadRisks[a.loadId] ?? 0));

  const atRiskCount = s.loads.filter(
    (l) => l.status !== 'approved' && (board.loadRisks[l.id] ?? 0) >= 0.6
  ).length;

  const totalCapacity = s.rooms.reduce((acc, r) => acc + r.capacityTons, 0);
  const totalFree = s.rooms.reduce((acc, r) => acc + r.freeTons, 0);
  const freePct = totalCapacity > 0 ? Math.round((totalFree / totalCapacity) * 100) : 0;

  const radar = buildRadarData({
    regions: s.regions,
    crop: 'all',
    regionFilter: 'all',
    horizonDays: 21,
    bookings: s.radarBookings,
  });

  return {
    effectiveCapacity: board.effectiveCapacity,
    nominalTph: s.settings.nominalTph,
    fractionDown: s.fractionDown,
    atRiskCount,
    freeSpacePct: freePct,
    estimatedSavingDzd: board.estimatedSavingDzd,
    pendingDecisions: pendingDecisions.slice(0, 3),
    loadsById: Object.fromEntries(s.loads.map((l) => [l.id, l])),
    loadRisks: board.loadRisks,
    deficits: radar.deficits.filter((d) => d.status === 'open').slice(0, 3),
    rooms: s.rooms,
  };
}

export async function getRadar(crop: string, horizon: 7 | 14 | 21, regionFilter = 'all') {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const data = buildRadarData({
    regions: s.regions,
    crop,
    regionFilter,
    horizonDays: horizon,
    bookings: s.radarBookings,
  });
  return {
    ...data,
    regions: s.regions,
    rooms: s.rooms,
    plants: MOCK_PLANTS,
    evalSeries: FORECAST_EVAL_SERIES,
    mlMeanErrorPct: ML_MEAN_ERROR_PCT,
    naiveMeanErrorPct: NAIVE_MEAN_ERROR_PCT,
  };
}

export async function bookRooms(regionId: string, week: string, tons: number, roomName: string) {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const booking = {
    id: `book-${Date.now()}`,
    region: regionId,
    week,
    tons,
    targetName: roomName,
    kind: 'booked' as const,
  };
  useAppStore.setState({
    radarBookings: [...s.radarBookings, booking],
  });
  s.addNotification({
    message: `Booked ${tons} t in ${roomName} (${regionId} · ${week})`,
    kind: 'deficit',
  });
  return booking;
}

export async function routeToPlant(regionId: string, week: string, tons: number, plantName: string) {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const booking = {
    id: `route-${Date.now()}`,
    region: regionId,
    week,
    tons,
    targetName: plantName,
    kind: 'routed' as const,
  };
  useAppStore.setState({
    radarBookings: [...s.radarBookings, booking],
  });
  s.addNotification({
    message: `Routed ${tons} t from ${regionId} (${week}) to ${plantName}`,
    kind: 'deficit',
  });
  return booking;
}

export async function allocate(batch: AllocatorBatch): Promise<AllocationOutput> {
  await waitFakeLatency(250, 400);
  const s = useAppStore.getState();
  return allocateBatch(batch, s.rooms, s.crops, s.settings);
}

export async function approveAllocation(batch: AllocatorBatch, result: AllocatorRoomResult) {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const crop = s.crops.find((c) => c.id === batch.crop) ?? s.crops[0];
  const { id: passportId, nextCounter } = nextPassportId(s.passportCounter);
  const newLoadId = `B-${nextCounter + 200}`;

  const updatedRooms = s.rooms.map((r) => {
    if (r.id !== result.room.id) return r;
    const exitDate = new Date(new Date(batch.arrivalDate).getTime() + batch.durationDays * 86400000)
      .toISOString()
      .slice(0, 10);
    return {
      ...r,
      freeTons: Math.max(0, r.freeTons - batch.tons),
      contents: [
        ...r.contents,
        {
          crop: batch.crop,
          tons: batch.tons,
          entryDate: batch.arrivalDate,
          plannedExit: exitDate,
        },
      ],
    };
  });

  const shelfHours = crop.shelfLifeHours[batch.ripeness] ?? 72;
  const passport: Passport = {
    id: passportId,
    loadId: newLoadId,
    crop: crop.name,
    tons: batch.tons,
    origin: batch.originWilaya,
    entryTime: `${batch.arrivalDate} ${nowTimeStr()}`,
    shelfLifeCeiling: addHoursFormatted(shelfHours),
    plannedExit: new Date(new Date(batch.arrivalDate).getTime() + batch.durationDays * 86400000)
      .toISOString()
      .slice(0, 10),
    roomId: result.room.id,
    decidedBy: roleDisplayName(s.role),
    synthetic: true,
  };

  useAppStore.setState({
    rooms: updatedRooms,
    passports: [passport, ...s.passports],
    passportCounter: nextCounter,
  });

  s.addNotification({
    message: `Passport ${passport.id} created for ${batch.tons} t in ${result.room.name}`,
    kind: 'passport',
  });

  return passport;
}

export async function applyConsolidation(move: ConsolidationMove) {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const updatedRooms = s.rooms.map((r) => {
    if (r.id === move.fromRoomId) {
      return {
        ...r,
        freeTons: r.capacityTons,
        contents: [],
      };
    }
    if (r.id === move.toRoomId) {
      const fromRoom = s.rooms.find((x) => x.id === move.fromRoomId);
      const lot = fromRoom?.contents[0];
      return {
        ...r,
        freeTons: Math.max(0, r.freeTons - move.tons),
        contents: lot ? [...r.contents, { ...lot }] : r.contents,
      };
    }
    return r;
  });

  useAppStore.setState({ rooms: updatedRooms });
  s.addNotification({
    message: `Consolidated ${move.tons} t from ${move.fromRoomId} to ${move.toRoomId}`,
    kind: 'decision',
  });
  return updatedRooms;
}

export async function getBoard(): Promise<
  PlannedBoard & {
    loads: Load[];
    rooms: Room[];
    crops: CropProfile[];
    settings: AppSettings;
    fractionDown: number;
    lineStoppedHours: number | null;
    gateLogs: ReturnType<typeof useAppStore.getState>['gateLogs'];
    passports: Passport[];
  }
> {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const planned = planReceivingBoard({
    loads: s.loads,
    crops: s.crops,
    rooms: s.rooms,
    settings: s.settings,
    fractionDown: s.fractionDown,
    existingDecisions: s.decisions,
  });
  useAppStore.setState({ decisions: planned.decisions });

  return {
    ...planned,
    loads: s.loads,
    rooms: s.rooms,
    crops: s.crops,
    settings: s.settings,
    fractionDown: s.fractionDown,
    lineStoppedHours: s.lineStoppedHours,
    gateLogs: s.gateLogs,
    passports: s.passports,
  };
}

export async function setCapacity(fractionDown: number, lineStoppedHours: number | null = null) {
  await waitFakeLatency(150, 250);
  const s = useAppStore.getState();
  const planned = planReceivingBoard({
    loads: s.loads,
    crops: s.crops,
    rooms: s.rooms,
    settings: s.settings,
    fractionDown,
    existingDecisions: s.decisions,
  });
  useAppStore.setState({
    fractionDown,
    lineStoppedHours,
    decisions: planned.decisions,
  });
  return planned;
}

export async function setYardTemp(tempC: number) {
  await waitFakeLatency(150, 250);
  const s = useAppStore.getState();
  const nextSettings = { ...s.settings, yardTempC: tempC };
  const planned = planReceivingBoard({
    loads: s.loads,
    crops: s.crops,
    rooms: s.rooms,
    settings: nextSettings,
    fractionDown: s.fractionDown,
    existingDecisions: s.decisions,
  });
  useAppStore.setState({
    settings: nextSettings,
    decisions: planned.decisions,
  });
  return planned;
}

export async function decide(
  decisionId: string,
  mode: 'approve' | 'change',
  payload?: { action?: DecisionAction; roomId?: string; note?: string }
) {
  await waitFakeLatency(180, 320);
  const s = useAppStore.getState();
  const target = s.decisions.find((d) => d.id === decisionId);
  if (!target) throw new Error('Decision not found');

  const load = s.loads.find((l) => l.id === target.loadId);
  if (!load) throw new Error('Load not found');

  const finalAction = mode === 'change' && payload?.action ? payload.action : target.action;
  const finalRoomId =
    finalAction === 'COLD_ROOM'
      ? payload?.roomId ?? target.roomId ?? s.rooms.find((r) => r.freeTons >= load.tons)?.id
      : undefined;

  const decidedBy = roleDisplayName(s.role);
  const decidedAt = nowTimeStr();

  const updatedDecisions = s.decisions.map((d) => {
    if (d.id !== decisionId) return d;
    return {
      ...d,
      action: finalAction,
      roomId: finalRoomId,
      status: mode === 'approve' ? ('approved' as const) : ('changed' as const),
      decidedBy,
      decidedAt,
      note: payload?.note,
    };
  });

  const updatedLoads = s.loads.map((l) =>
    l.id === load.id ? { ...l, status: 'approved' as const } : l
  );

  let updatedRooms = s.rooms;
  if (finalAction === 'COLD_ROOM' && finalRoomId) {
    updatedRooms = s.rooms.map((r) =>
      r.id === finalRoomId
        ? {
            ...r,
            freeTons: Math.max(0, r.freeTons - load.tons),
            contents: [
              ...r.contents,
              {
                crop: load.crop,
                tons: load.tons,
                entryDate: new Date().toISOString().slice(0, 10),
                plannedExit: addHoursFormatted(24).slice(0, 10),
              },
            ],
          }
        : r
    );
  }

  const crop = s.crops.find((c) => c.id === load.crop) ?? s.crops[0];
  const { id: passportId, nextCounter } = nextPassportId(s.passportCounter);
  const shelfHours = crop.shelfLifeHours[load.ripeness] ?? 30;
  const passport: Passport = {
    id: passportId,
    loadId: load.id,
    crop: crop.name,
    tons: load.tons,
    origin: load.originWilaya,
    entryTime: `${new Date().toISOString().slice(0, 10)} ${decidedAt}`,
    shelfLifeCeiling: addHoursFormatted(Math.max(2, shelfHours - load.hoursSinceHarvest)),
    plannedExit:
      finalAction === 'COLD_ROOM'
        ? addHoursFormatted(24)
        : finalAction === 'DELAY'
          ? addHoursFormatted(4)
          : addHoursFormatted(2),
    roomId: finalRoomId,
    decidedBy,
    synthetic: true,
  };

  const planned = planReceivingBoard({
    loads: updatedLoads,
    crops: s.crops,
    rooms: updatedRooms,
    settings: s.settings,
    fractionDown: s.fractionDown,
    existingDecisions: updatedDecisions,
  });

  useAppStore.setState({
    loads: updatedLoads,
    rooms: updatedRooms,
    decisions: planned.decisions,
    passports: [passport, ...s.passports],
    passportCounter: nextCounter,
  });

  s.addNotification({
    message: `Decision ${mode === 'approve' ? 'approved' : 'changed'} for ${load.id} (${finalAction})`,
    kind: 'decision',
  });
  s.addNotification({
    message: `Passport ${passport.id} generated for ${load.id}`,
    kind: 'passport',
  });

  return { passport, board: planned };
}

export async function addLoad(draft: {
  id?: string;
  crop: string;
  tons: number;
  originWilaya: string;
  ripeness: Ripeness;
  hoursSinceHarvest: number;
  expectedArrivalHours?: number;
}) {
  await waitFakeLatency();
  const s = useAppStore.getState();

  const candidateId = draft.id?.trim() || `L-${s.loadCounter + 1}`;
  if (s.loads.some((l) => l.id.toLowerCase() === candidateId.toLowerCase())) {
    throw new Error(`Duplicate load ID "${candidateId}". Please choose a unique ID.`);
  }

  const maxOrder = s.loads.reduce((m, l) => Math.max(m, l.arrivalOrder), 0);
  const isAtFarm = (draft.expectedArrivalHours ?? 0) > 0;

  const newLoad: Load = {
    id: candidateId,
    crop: draft.crop,
    tons: draft.tons,
    originWilaya: draft.originWilaya,
    ripeness: draft.ripeness,
    hoursSinceHarvest: draft.hoursSinceHarvest,
    status: isAtFarm ? 'at_farm' : 'queued',
    arrivalOrder: maxOrder + 1,
    expectedArrivalHours: isAtFarm ? draft.expectedArrivalHours : undefined,
  };

  const updatedLoads = [...s.loads, newLoad];
  const updatedGateLogs = isAtFarm
    ? s.gateLogs
    : [
        ...s.gateLogs,
        {
          loadId: newLoad.id,
          step: 'arrived' as const,
          history: [{ step: 'arrived' as const, timestamp: nowTimeStr() }],
        },
      ];

  const planned = planReceivingBoard({
    loads: updatedLoads,
    crops: s.crops,
    rooms: s.rooms,
    settings: s.settings,
    fractionDown: s.fractionDown,
    existingDecisions: s.decisions,
  });

  useAppStore.setState({
    loads: updatedLoads,
    gateLogs: updatedGateLogs,
    decisions: planned.decisions,
    loadCounter: s.loadCounter + 1,
  });

  return { load: newLoad, board: planned };
}

function normalizeArabicDigits(input: string): string {
  const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
  return input.replace(/[٠-٩]/g, (ch) => String(arabicDigits.indexOf(ch)));
}

export async function parseWhatsApp(text: string): Promise<{
  crop: string;
  tons: number;
  ripeness: Ripeness;
  expectedArrivalHours: number;
  originWilaya: string;
  readyPhrase: string;
}> {
  await waitFakeLatency(150, 280);
  const normalized = normalizeArabicDigits(text).toLowerCase();

  // Tons regex
  const tonsMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:t\b|tons?|tonnes?|طن)/i);
  const numberFallback = normalized.match(/\b(\d+(?:\.\d+)?)\b/);
  const tons = tonsMatch
    ? Math.max(1, Math.round(Number(tonsMatch[1])))
    : numberFallback
      ? Math.max(1, Math.round(Number(numberFallback[1])))
      : 22;

  // Crop detection (EN / FR / AR)
  let crop = 'tomato';
  if (/(potato|pomme\s*de\s*terre|بطاطا)/i.test(normalized)) {
    crop = 'potato';
  } else if (/(apple|pomme|تفاح)/i.test(normalized)) {
    crop = 'apple';
  }

  // Ripeness detection
  let ripeness: Ripeness = 'turning';
  if (/(red|ripe|rouge|m[uû]r|أحمر|ناضج)/i.test(normalized)) {
    ripeness = 'red';
  } else if (/(green|vert|أخضر)/i.test(normalized)) {
    ripeness = 'green';
  }

  // Time phrase detection
  const hourMatch = normalized.match(/(?:in|dans|بعد)?\s*(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?|heures?|ساع[ةت])/i);
  const expectedArrivalHours = hourMatch ? Math.max(0, Number(hourMatch[1])) : 0;
  const readyPhrase =
    expectedArrivalHours > 0 ? `Expected in ${expectedArrivalHours} h` : 'Ready now / at gate';

  // Origin detection
  let originWilaya = 'Ain Defla';
  if (/batna|باتنة/i.test(normalized)) originWilaya = 'Batna';
  else if (/oran|وهران/i.test(normalized)) originWilaya = 'Oran';
  else if (/el\s*oued|الوادي/i.test(normalized)) originWilaya = 'El Oued';

  return {
    crop,
    tons,
    ripeness,
    expectedArrivalHours,
    originWilaya,
    readyPhrase,
  };
}

export async function markGateEvent(
  loadId: string,
  event: GateStep,
  data?: { actualTons?: number; rejectedTons?: number }
) {
  await waitFakeLatency(150, 260);
  const s = useAppStore.getState();
  const time = nowTimeStr();

  const updatedLogs = s.gateLogs.map((entry) => {
    if (entry.loadId !== loadId) return entry;
    const detail =
      event === 'weighed' && data
        ? `${data.actualTons ?? 0} t actual · ${data.rejectedTons ?? 0} t rejected`
        : undefined;
    return {
      ...entry,
      step: event,
      actualTons: data?.actualTons ?? entry.actualTons,
      rejectedTons: data?.rejectedTons ?? entry.rejectedTons,
      history: [...entry.history, { step: event, timestamp: time, detail }],
    };
  });

  // Update load tons if weighed
  let updatedLoads = s.loads;
  if (event === 'weighed' && data?.actualTons && data.actualTons > 0) {
    updatedLoads = s.loads.map((l) =>
      l.id === loadId ? { ...l, tons: Math.max(1, data.actualTons! - (data.rejectedTons ?? 0)) } : l
    );
  } else if (event === 'unloading') {
    updatedLoads = s.loads.map((l) => (l.id === loadId ? { ...l, status: 'unloading' } : l));
  } else if (event === 'finished') {
    updatedLoads = s.loads.map((l) => (l.id === loadId ? { ...l, status: 'approved' } : l));
  }

  useAppStore.setState({
    gateLogs: updatedLogs,
    loads: updatedLoads,
  });
  s.recomputeBoard();
  return updatedLogs;
}

export async function getRooms() {
  await waitFakeLatency();
  const s = useAppStore.getState();
  return { rooms: s.rooms, crops: s.crops };
}

export async function saveRoom(roomInput: {
  name: string;
  region: string;
  rented: boolean;
  capacityTons: number;
  tempC: number;
  humidity: number;
  energyCostPerDay: number;
  rentPerTonDay: number;
  transportPerTon: number;
}) {
  await waitFakeLatency();
  const s = useAppStore.getState();
  const prefix = roomInput.region.slice(0, 2).toUpperCase();
  const id = `${prefix}-R${s.rooms.length + 1}`;
  const newRoom: Room = {
    id,
    name: roomInput.name,
    region: roomInput.region,
    rented: roomInput.rented,
    capacityTons: roomInput.capacityTons,
    freeTons: roomInput.capacityTons,
    tempC: roomInput.tempC,
    humidity: roomInput.humidity,
    energyCostPerDay: roomInput.energyCostPerDay,
    rentPerTonDay: roomInput.rented ? roomInput.rentPerTonDay : 0,
    transportPerTon: roomInput.transportPerTon,
    contents: [],
  };
  useAppStore.setState({ rooms: [...s.rooms, newRoom] });
  s.recomputeBoard();
  return newRoom;
}

export async function logRoomTemp(roomId: string, tempC: number, humidity: number) {
  await waitFakeLatency(150, 260);
  const s = useAppStore.getState();
  const updatedRooms = s.rooms.map((r) =>
    r.id === roomId ? { ...r, tempC, humidity } : r
  );
  useAppStore.setState({ rooms: updatedRooms });
  s.recomputeBoard();
  return updatedRooms.find((r) => r.id === roomId);
}

export async function getPassports() {
  await waitFakeLatency();
  return useAppStore.getState().passports;
}

export async function runBenchmark(
  scenario: BenchmarkScenario,
  seeds: number
): Promise<BenchmarkResult> {
  await waitFakeLatency(150, 250);
  const s = useAppStore.getState();
  return simulate(scenario, seeds, s.crops, s.rooms, s.settings);
}

export async function getSettings() {
  await waitFakeLatency(150, 220);
  const s = useAppStore.getState();
  return { crops: s.crops, settings: s.settings };
}

export async function saveSettings(crops: CropProfile[], settings: AppSettings) {
  await waitFakeLatency(150, 250);
  useAppStore.setState({ crops, settings });
  useAppStore.getState().recomputeBoard();
  return { crops, settings };
}

export async function resetDefaultProfiles() {
  await waitFakeLatency(150, 220);
  const defaultCrops = structuredClone(cropsDefault) as CropProfile[];
  useAppStore.setState({ crops: defaultCrops, settings: { ...DEFAULT_SETTINGS } });
  useAppStore.getState().recomputeBoard();
  return { crops: defaultCrops, settings: { ...DEFAULT_SETTINGS } };
}

export async function resetDemo() {
  await waitFakeLatency(150, 250);
  useAppStore.getState().resetDemoState();
}
