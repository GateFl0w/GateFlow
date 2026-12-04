import cropsDefault from '../data/crops.json';
import { DEFAULT_SETTINGS } from '../data/seed';
import { getWilaya } from '../data/wilayas';
import type {
  AllocatorBatch,
  AllocatorRoomResult,
  AppSettings,
  BenchmarkResult,
  BenchmarkScenario,
  ConsolidationMove,
  CropProfile,
  Decision,
  DecisionAction,
  DispatchDecisionRecord,
  GateLogEntry,
  GateStep,
  HoldDecisionRecord,
  Load,
  Passport,
  Ripeness,
  Room,
} from '../data/types';
import { allocateBatch, type AllocationOutput } from '../engine/allocator';
import { planArrivals } from '../engine/dispatch';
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
import {
  mapBackendAllocateResult,
  mapBackendAssumptions,
  mapBackendBenchmark,
  mapBackendCrop,
  mapBackendForecastToRadar,
  mapBackendLoad,
  mapBackendPassport,
  mapBackendReceivingDecision,
  mapBackendRoom,
} from './backendMapper';

// Toggleable simulated failure rate (disabled by default per Section 5.5)
export const API_CONFIG = {
  randomFailureRate: 0,
};

const API_BASE_URL = (import.meta.env.VITE_API_URL as string | undefined) || '';
const API_MODE = (import.meta.env.VITE_API_MODE as string | undefined) || 'auto';

let resolvedBackendStatus: 'unknown' | 'backend' | 'mock' =
  API_MODE === 'mock' ? 'mock' : API_MODE === 'backend' ? 'backend' : 'unknown';

export function getApiConnectionStatus(): 'backend' | 'mock' {
  return resolvedBackendStatus === 'backend' ? 'backend' : 'mock';
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}/api${path}`, {
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
    ...init,
  });
  if (!res.ok) {
    const errBody = (await res.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(errBody?.error?.message || `API request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

async function useBackend(): Promise<boolean> {
  if (resolvedBackendStatus === 'backend') return true;
  if (resolvedBackendStatus === 'mock') return false;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 900);
    // Probe both /api/health and /api/profiles so we confirm Express AND PostgreSQL DB readiness
    const health = await fetch(`${API_BASE_URL}/api/health`, { signal: controller.signal });
    if (!health.ok) {
      clearTimeout(timer);
      resolvedBackendStatus = 'mock';
      return false;
    }
    const profiles = await fetch(`${API_BASE_URL}/api/profiles`, { signal: controller.signal });
    clearTimeout(timer);
    resolvedBackendStatus = profiles.ok ? 'backend' : 'mock';
  } catch {
    resolvedBackendStatus = 'mock';
  }
  return resolvedBackendStatus === 'backend';
}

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

function roleBackendEnum(role: string): string {
  if (role === 'gate_operator') return 'GATE_OPERATOR';
  if (role === 'storage_manager') return 'STORAGE_MANAGER';
  return 'RECEIVING_MANAGER';
}

/* eslint-disable @typescript-eslint/no-explicit-any */

async function fetchBackendFactorySite() {
  const res = await apiFetch<{ sites: any[] }>('/sites');
  return res.sites.find((s) => s.type === 'FACTORY') ?? res.sites[0];
}

export async function getHome() {
  if (await useBackend()) {
    const [sitesRes, planRes, roomsRes, forecastRes, loadsRes] = await Promise.all([
      apiFetch<{ sites: any[] }>('/sites'),
      apiFetch<any>('/receiving/plan', { method: 'POST', body: '{}' }),
      apiFetch<{ rooms: any[] }>('/rooms'),
      apiFetch<any>('/forecast'),
      apiFetch<{ loads: any[] }>('/loads'),
    ]);

    const factory = sitesRes.sites.find((s) => s.type === 'FACTORY') ?? sitesRes.sites[0];
    const rooms = roomsRes.rooms.map(mapBackendRoom);
    const loads = loadsRes.loads.map(mapBackendLoad);
    const loadsById = Object.fromEntries(loads.map((l) => [l.id, l]));

    const decisions: Decision[] = (planRes.decisionCards ?? []).map(mapBackendReceivingDecision);
    const loadRisks: Record<string, number> = {};
    for (const c of planRes.decisionCards ?? []) {
      loadRisks[String(c.loadId)] = Number(c.risk ?? 0);
    }

    const totalCap = rooms.reduce((a, r) => a + r.capacityTons, 0);
    const totalFree = rooms.reduce((a, r) => a + r.freeTons, 0);
    const s = useAppStore.getState();
    const radar = mapBackendForecastToRadar(forecastRes, rooms, 'all', 'all', 21, s.radarBookings);

    const estimatedSavingDzd = (planRes.decisionCards ?? []).reduce((sum: number, c: any) => {
      const proc = c.options?.find((o: any) => o.action === 'PROCESS')?.totalCostDzd ?? 0;
      const chosen = Number(c.estimatedCostDzd ?? proc);
      return sum + Math.max(0, proc - chosen);
    }, 0);

    return {
      effectiveCapacity: Number(planRes.factory?.effectiveCapacityTph ?? 60),
      nominalTph: Number(planRes.factory?.nominalTonsPerHour ?? factory?.nominalTonsPerHour ?? 100),
      fractionDown: Number(factory?.fractionOfHourDown ?? 0),
      atRiskCount: Object.values(loadRisks).filter((r) => r >= 0.6).length,
      freeSpacePct: totalCap > 0 ? Math.round((totalFree / totalCap) * 100) : 0,
      estimatedSavingDzd: Math.round(estimatedSavingDzd),
      pendingDecisions: decisions.slice(0, 3),
      loadsById,
      loadRisks,
      deficits: radar.deficits.filter((d) => d.status === 'open').slice(0, 3),
      rooms,
    };
  }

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
  if (await useBackend()) {
    const [forecastRes, roomsRes] = await Promise.all([
      apiFetch<any>('/forecast'),
      apiFetch<{ rooms: any[] }>('/rooms'),
    ]);
    const rooms = roomsRes.rooms.map(mapBackendRoom);
    const s = useAppStore.getState();
    return mapBackendForecastToRadar(forecastRes, rooms, crop, regionFilter, horizon, s.radarBookings);
  }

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
  if (await useBackend()) {
    await apiFetch('/forecast/action', {
      method: 'POST',
      body: JSON.stringify({
        regionId,
        action: 'PRE_BOOK_ROOM',
        tons,
        targetName: roomName,
        week,
      }),
    });
  } else {
    await waitFakeLatency();
  }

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
  if (await useBackend()) {
    await apiFetch('/forecast/action', {
      method: 'POST',
      body: JSON.stringify({
        regionId,
        action: 'ROUTE_PROCESSING',
        tons,
        targetName: plantName,
        week,
      }),
    });
  } else {
    await waitFakeLatency();
  }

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
  if (await useBackend()) {
    const [allocRes, roomsRes] = await Promise.all([
      apiFetch<any>('/allocate', {
        method: 'POST',
        body: JSON.stringify({
          crop: batch.crop,
          tons: batch.tons,
          originWilaya: batch.originWilaya,
          plannedDays: batch.durationDays,
          ripeness: batch.ripeness.toUpperCase(),
        }),
      }),
      apiFetch<{ rooms: any[] }>('/rooms'),
    ]);
    const rooms = roomsRes.rooms.map(mapBackendRoom);
    const roomsById = Object.fromEntries(rooms.map((r) => [r.id, r]));
    return mapBackendAllocateResult(allocRes, roomsById);
  }

  await waitFakeLatency(250, 400);
  const s = useAppStore.getState();
  return allocateBatch(batch, s.rooms, s.crops, s.settings);
}

export async function approveAllocation(batch: AllocatorBatch, result: AllocatorRoomResult) {
  if (await useBackend()) {
    const s = useAppStore.getState();
    const createdLoad = await apiFetch<{ load: any }>('/loads', {
      method: 'POST',
      body: JSON.stringify({
        originLabel: `${batch.originWilaya} Allocator`,
        originWilaya: batch.originWilaya,
        crop: batch.crop,
        tonnage: batch.tons,
        ripeness: batch.ripeness.toUpperCase(),
        targetStorageDays: batch.durationDays,
        isDispatched: true,
      }),
    });

    const approved = await apiFetch<{ passport: any; decision: any }>('/decisions/approve', {
      method: 'POST',
      body: JSON.stringify({
        loadId: createdLoad.load.id,
        option: 'COLD_ROOM',
        roomId: result.room.id,
        approvedBy: roleDisplayName(s.role),
        role: roleBackendEnum(s.role),
      }),
    });

    const mappedPassport = mapBackendPassport(approved.passport);
    useAppStore.setState({
      passports: [mappedPassport, ...s.passports],
    });
    s.addNotification({
      message: `Passport ${mappedPassport.id} created for ${batch.tons} t in ${result.room.name}`,
      kind: 'passport',
    });
    return mappedPassport;
  }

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
  if (await useBackend()) {
    if (move.batchId) {
      await apiFetch('/consolidations/apply', {
        method: 'POST',
        body: JSON.stringify({
          fromRoomId: move.fromRoomId,
          toRoomId: move.toRoomId,
          batchId: move.batchId,
        }),
      });
    }
    const roomsRes = await apiFetch<{ rooms: any[] }>('/rooms');
    return roomsRes.rooms.map(mapBackendRoom);
  }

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
    gateLogs: GateLogEntry[];
    passports: Passport[];
  }
> {
  if (await useBackend()) {
    const [sitesRes, loadsRes, planRes, roomsRes, profilesRes, decisionsRes, assumptionsRes] =
      await Promise.all([
        apiFetch<{ sites: any[] }>('/sites'),
        apiFetch<{ loads: any[] }>('/loads'),
        apiFetch<any>('/receiving/plan', { method: 'POST', body: '{}' }),
        apiFetch<{ rooms: any[] }>('/rooms'),
        apiFetch<{ profiles: any[] }>('/profiles'),
        apiFetch<{ decisions: any[] }>('/decisions'),
        apiFetch<{ values: Record<string, number> }>('/assumptions'),
      ]);

    const factory = sitesRes.sites.find((s) => s.type === 'FACTORY') ?? sitesRes.sites[0];
    const crops = profilesRes.profiles.map(mapBackendCrop);
    const rooms = roomsRes.rooms.map(mapBackendRoom);
    const loads = loadsRes.loads.map(mapBackendLoad);
    const settings: AppSettings = {
      ...mapBackendAssumptions(assumptionsRes.values, factory),
      // The backend has no yard-size column yet; keep the locally saved value.
      yardCapacityTrucks: useAppStore.getState().settings.yardCapacityTrucks,
    };

    const pendingDecisions = (planRes.decisionCards ?? []).map(mapBackendReceivingDecision);
    const pastDecisions = (decisionsRes.decisions ?? [])
      .filter((d: any) => d.status !== 'PENDING' && d.batchId)
      .map((d: any) => ({
        id: String(d.id),
        loadId: String(d.batchId),
        action: (d.chosenAction ?? d.recommendedAction) as DecisionAction,
        roomId: d.chosenRoomId ?? undefined,
        costs: { PROCESS: 0, COLD_ROOM: null, DELAY: null, DIVERT: null },
        reason: d.overrideReason ?? 'Approved',
        status: d.status === 'CHANGED' ? ('changed' as const) : ('approved' as const),
        decidedBy: d.decidedByName ?? 'Manager',
        decidedAt: String(d.decidedAt ?? '').slice(11, 16) || nowTimeStr(),
        note: d.overrideReason ?? undefined,
      }));

    const loadRisks: Record<string, number> = {};
    const loadWaitHours: Record<string, number> = {};
    const loadLineStopped: Record<string, boolean> = {};
    const queueTonsAhead: Record<string, number> = {};

    const effCap = Number(planRes.factory?.effectiveCapacityTph ?? 60);
    let cumTons = 0;
    for (const l of loads.filter((x) => x.status === 'queued' || x.status === 'unloading')) {
      queueTonsAhead[l.id] = cumTons;
      cumTons += l.tons;
    }

    for (const c of planRes.decisionCards ?? []) {
      loadRisks[String(c.loadId)] = Number(c.risk ?? 0);
      loadWaitHours[String(c.loadId)] = Math.min(12, Number(c.waitHours ?? 0));
      loadLineStopped[String(c.loadId)] = effCap <= 0;
    }

    const passports = (decisionsRes.decisions ?? [])
      .filter((d: any) => d.passport)
      .map((d: any) => mapBackendPassport({ ...d.passport, decision: d, room: d.chosenRoom }));

    const gateLogs: GateLogEntry[] = loads
      .filter((l) => l.status !== 'at_farm')
      .map((l) => ({
        loadId: l.id,
        step:
          l.status === 'approved'
            ? ('finished' as const)
            : l.status === 'unloading'
              ? ('unloading' as const)
              : ('arrived' as const),
        history: [{ step: 'arrived' as const, timestamp: nowTimeStr() }],
      }));

    const estimatedSavingDzd = (planRes.decisionCards ?? []).reduce((sum: number, c: any) => {
      const proc = c.options?.find((o: any) => o.action === 'PROCESS')?.totalCostDzd ?? 0;
      const chosen = Number(c.estimatedCostDzd ?? proc);
      return sum + Math.max(0, proc - chosen);
    }, 0);

    const activeBreakdown = factory?.lineEvents?.find((e: any) => !e.endedAt);
    const fractionDown = activeBreakdown
      ? Number(activeBreakdown.fractionDown)
      : Number(factory?.fractionOfHourDown ?? 0);

    const allDecisions = [...pendingDecisions, ...pastDecisions];
    useAppStore.setState({
      loads,
      rooms,
      crops,
      settings,
      decisions: allDecisions,
      passports,
      fractionDown,
    });

    return {
      effectiveCapacity: effCap,
      lineStopped: effCap <= 0,
      decisions: allDecisions,
      loadRisks,
      loadWaitHours,
      loadLineStopped,
      queueTonsAhead,
      estimatedSavingDzd: Math.round(estimatedSavingDzd),
      baselineTotalCostDzd: 0,
      recommendedTotalCostDzd: 0,
      loads,
      rooms,
      crops,
      settings,
      fractionDown,
      lineStoppedHours: null,
      gateLogs,
      passports,
    };
  }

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

export type ArrivalsData = ReturnType<typeof planArrivals> & {
  loads: Load[];
  crops: CropProfile[];
  settings: AppSettings;
  fractionDown: number;
};

function currentArrivalsPlan() {
  const s = useAppStore.getState();
  return planArrivals({
    loads: s.loads,
    crops: s.crops,
    settings: s.settings,
    fractionDown: s.fractionDown,
  });
}

export async function getArrivals(): Promise<ArrivalsData> {
  if (await useBackend()) {
    // Hydrate the local store from the live API before running the shared engine.
    await getBoard();
  }
  await waitFakeLatency(80, 180);
  const s = useAppStore.getState();
  return {
    ...currentArrivalsPlan(),
    loads: s.loads,
    crops: s.crops,
    settings: s.settings,
    fractionDown: s.fractionDown,
  };
}

export async function decideDispatch(
  loadId: string,
  mode: 'approve' | 'change',
  payload: { departAtHour?: number; note?: string } = {}
) {
  await waitFakeLatency(120, 240);
  const s = useAppStore.getState();
  const plan = currentArrivalsPlan();
  const recommendation = plan.arrivals.find((a) => a.load.id === loadId);
  if (!recommendation) throw new Error(`Load ${loadId} is not waiting at the farm`);

  const hour = payload.departAtHour ?? recommendation.departureHour;
  if (hour === null) {
    throw new Error(recommendation.reason || 'No feasible departure within 12 h');
  }

  const option = recommendation.options.find((o) => o.departureHour === hour);
  if (!option) throw new Error(`Departure +${hour} h is outside the 12 h window`);
  if (!option.feasible) throw new Error(option.reason);

  const record: DispatchDecisionRecord = {
    loadId,
    mode,
    departAtHour: option.departureHour,
    arrivalAtHour: option.arrivalHour,
    riskAtArrival: option.riskAtArrival,
    costDzd: option.costDzd,
    note: payload.note?.trim() || undefined,
    decidedBy: roleDisplayName(s.role),
    decidedAt: nowTimeStr(),
  };

  useAppStore.setState({
    dispatchDecisions: [record, ...s.dispatchDecisions.filter((r) => r.loadId !== loadId)],
  });
  s.addNotification({
    message: `Departure ${mode === 'approve' ? 'approved' : 'changed'} for ${loadId} at +${hour} h (recorded only)`,
    kind: 'decision',
  });

  return { record, plan };
}

export async function approveHold(untilHour: number) {
  await waitFakeLatency(120, 220);
  const s = useAppStore.getState();
  const plan = currentArrivalsPlan();
  const hour = Math.max(0, Math.min(12, Math.floor(untilHour)));
  const record: HoldDecisionRecord = {
    untilHour: hour,
    reason: plan.hold?.reason ?? `Hold recorded until +${hour} h`,
    decidedBy: roleDisplayName(s.role),
    decidedAt: nowTimeStr(),
  };

  useAppStore.setState({ holdDecision: record });
  s.addNotification({
    message: `Hold approved until +${hour} h (recorded only)`,
    kind: 'decision',
  });

  return { record, plan };
}

export async function setCapacity(fractionDown: number, lineStoppedHours: number | null = null) {
  if (await useBackend()) {
    const factory = await fetchBackendFactorySite();
    await apiFetch(`/sites/${factory.id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        fractionOfHourDown: fractionDown,
        note: lineStoppedHours ? `Line stopped for ${lineStoppedHours} h` : undefined,
      }),
    });
    return getBoard();
  }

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
  if (await useBackend()) {
    const factory = await fetchBackendFactorySite();
    await apiFetch(`/sites/${factory.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ ambientTempC: tempC }),
    });
    return getBoard();
  }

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
  if (await useBackend()) {
    const s = useAppStore.getState();
    const target = s.decisions.find((d) => d.id === decisionId);
    const loadId = target?.loadId ?? decisionId.replace(/^dec-/, '');
    const option = mode === 'change' && payload?.action ? payload.action : target?.action ?? 'PROCESS';
    const roomId =
      option === 'COLD_ROOM' ? payload?.roomId ?? target?.roomId : undefined;

    const res = await apiFetch<{ passport: any }>('/decisions/approve', {
      method: 'POST',
      body: JSON.stringify({
        loadId,
        option,
        roomId,
        approvedBy: roleDisplayName(s.role),
        role: roleBackendEnum(s.role),
        overrideReason: payload?.note,
      }),
    });

    const passport = mapBackendPassport(res.passport);
    const board = await getBoard();
    return { passport, board };
  }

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
  if (await useBackend()) {
    const isAtFarm = (draft.expectedArrivalHours ?? 0) > 0;
    const res = await apiFetch<{ load: any }>('/loads', {
      method: 'POST',
      body: JSON.stringify({
        batchCode: draft.id?.trim() || undefined,
        originLabel: `${draft.originWilaya} intake`,
        originWilaya: draft.originWilaya,
        crop: draft.crop,
        tonnage: draft.tons,
        ripeness: draft.ripeness.toUpperCase(),
        isDispatched: !isAtFarm,
      }),
    });
    const mappedLoad = mapBackendLoad(res.load, 99);
    const board = await getBoard();
    return { load: mappedLoad, board };
  }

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
  if (await useBackend()) {
    const res = await apiFetch<{ structured: any }>('/extract', {
      method: 'POST',
      body: JSON.stringify({ text: normalizeArabicDigits(text) }),
    });
    const st = res.structured;
    const normalized = normalizeArabicDigits(text).toLowerCase();
    const ripeness: Ripeness = /(red|ripe|rouge|m[uû]r|أحمر)/i.test(normalized)
      ? 'red'
      : /(green|vert|أخضر)/i.test(normalized)
        ? 'green'
        : 'turning';
    let originWilaya = 'Ain Defla';
    if (/batna|باتنة/i.test(normalized)) originWilaya = 'Batna';
    else if (/oran|وهران/i.test(normalized)) originWilaya = 'Oran';
    else if (/el\s*oued|الوادي/i.test(normalized)) originWilaya = 'El Oued';

    return {
      crop: st.crop ?? 'tomato',
      tons: Math.max(1, Math.round(st.tons ?? 22)),
      ripeness,
      expectedArrivalHours: st.timeText ? 2 : 0,
      originWilaya,
      readyPhrase: st.timeText ? `Scheduled ${st.timeText}` : 'Ready now / at gate',
    };
  }

  await waitFakeLatency(150, 280);
  const normalized = normalizeArabicDigits(text).toLowerCase();

  const tonsMatch = normalized.match(/(\d+(?:\.\d+)?)\s*(?:t\b|tons?|tonnes?|طن)/i);
  const numberFallback = normalized.match(/\b(\d+(?:\.\d+)?)\b/);
  const tons = tonsMatch
    ? Math.max(1, Math.round(Number(tonsMatch[1])))
    : numberFallback
      ? Math.max(1, Math.round(Number(numberFallback[1])))
      : 22;

  let crop = 'tomato';
  if (/(potato|pomme\s*de\s*terre|بطاطا)/i.test(normalized)) {
    crop = 'potato';
  } else if (/(apple|pomme|تفاح)/i.test(normalized)) {
    crop = 'apple';
  }

  let ripeness: Ripeness = 'turning';
  if (/(red|ripe|rouge|m[uû]r|أحمر|ناضج)/i.test(normalized)) {
    ripeness = 'red';
  } else if (/(green|vert|أخضر)/i.test(normalized)) {
    ripeness = 'green';
  }

  const hourMatch = normalized.match(
    /(?:in|dans|بعد)?\s*(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hours?|heures?|ساع[ةت])/i
  );
  const expectedArrivalHours = hourMatch ? Math.max(0, Number(hourMatch[1])) : 0;
  const readyPhrase =
    expectedArrivalHours > 0 ? `Expected in ${expectedArrivalHours} h` : 'Ready now / at gate';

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
  if (await useBackend()) {
    await apiFetch(`/loads/${loadId}/gate`, {
      method: 'POST',
      body: JSON.stringify({
        step: event,
        actualTons: data?.actualTons,
        rejectedTons: data?.rejectedTons,
      }),
    });
    const board = await getBoard();
    return board.gateLogs;
  }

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
  if (await useBackend()) {
    const [roomsRes, profilesRes] = await Promise.all([
      apiFetch<{ rooms: any[] }>('/rooms'),
      apiFetch<{ profiles: any[] }>('/profiles'),
    ]);
    return {
      rooms: roomsRes.rooms.map(mapBackendRoom),
      crops: profilesRes.profiles.map(mapBackendCrop),
    };
  }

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
  const wilaya = getWilaya(roomInput.region);
  if (!wilaya) throw new Error('Enter a valid wilaya name or code.');

  if (await useBackend()) {
    const suffix = crypto.getRandomValues(new Uint32Array(2)).join('-');
    const code = `CR-${wilaya.code}-${suffix}`;
    const res = await apiFetch<{ room: any }>('/rooms', {
      method: 'POST',
      body: JSON.stringify({
        code,
        name: roomInput.name,
        wilayaCode: wilaya.code,
        isRented: roomInput.rented,
        capacityTons: roomInput.capacityTons,
        targetTempC: roomInput.tempC,
        targetHumidityPct: roomInput.humidity,
        rentPerTonDayDzd: roomInput.rented ? roomInput.rentPerTonDay : 0,
        energyCostPerTonDayDzd: Math.round(
          roomInput.energyCostPerDay / Math.max(1, roomInput.capacityTons)
        ),
      }),
    });
    return mapBackendRoom(res.room);
  }

  await waitFakeLatency();
  const s = useAppStore.getState();
  const prefix = wilaya.name.slice(0, 2).toUpperCase();
  const id = `${prefix}-R${s.rooms.length + 1}`;
  const newRoom: Room = {
    id,
    name: roomInput.name,
    region: wilaya.name,
    regionCode: `DZ-${String(wilaya.code).padStart(2, '0')}`,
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
  if (await useBackend()) {
    const role = roleBackendEnum(useAppStore.getState().role);
    const res = await apiFetch<{ room: any }>(`/rooms/${roomId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        logReading: {
          tempC,
          humidityPct: humidity,
          recordedByRole: role,
        },
      }),
    });
    return mapBackendRoom(res.room);
  }

  await waitFakeLatency(150, 260);
  const s = useAppStore.getState();
  const updatedRooms = s.rooms.map((r) =>
    r.id === roomId ? { ...r, tempC, humidity } : r
  );
  useAppStore.setState({ rooms: updatedRooms });
  s.recomputeBoard();
  return updatedRooms.find((r) => r.id === roomId);
}

export interface RoomEditInput {
  name?: string;
  region?: string;
  rented?: boolean;
  capacityTons?: number;
  tempC?: number;
  humidity?: number;
  energyCostPerDay?: number;
  rentPerTonDay?: number;
  transportPerTon?: number;
}

export async function updateRoom(roomId: string, input: RoomEditInput) {
  const wilaya = input.region === undefined ? undefined : getWilaya(input.region);
  if (input.region !== undefined && !wilaya) {
    throw new Error('Enter a valid wilaya name or code.');
  }

  if (await useBackend()) {
    const res = await apiFetch<{ room: any }>(`/rooms/${roomId}`, {
      method: 'PATCH',
      body: JSON.stringify({
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(wilaya ? { wilayaCode: wilaya.code } : {}),
        ...(input.rented !== undefined ? { isRented: input.rented } : {}),
        ...(input.capacityTons !== undefined ? { capacityTons: input.capacityTons } : {}),
        ...(input.tempC !== undefined ? { targetTempC: input.tempC } : {}),
        ...(input.humidity !== undefined ? { targetHumidityPct: input.humidity } : {}),
        ...(input.rentPerTonDay !== undefined ? { rentPerTonDayDzd: input.rentPerTonDay } : {}),
        ...(input.energyCostPerDay !== undefined && input.capacityTons
          ? {
              energyCostPerTonDayDzd: Math.round(
                input.energyCostPerDay / Math.max(1, input.capacityTons)
              ),
            }
          : {}),
      }),
    });
    return mapBackendRoom(res.room);
  }

  await waitFakeLatency();
  const s = useAppStore.getState();
  const usedTons = (() => {
    const room = s.rooms.find((r) => r.id === roomId);
    if (!room) return 0;
    return Math.max(0, room.capacityTons - room.freeTons);
  })();
  const updatedRooms = s.rooms.map((r) => {
    if (r.id !== roomId) return r;
    const newCapacity = input.capacityTons ?? r.capacityTons;
    return {
      ...r,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(wilaya
        ? { region: wilaya.name, regionCode: `DZ-${String(wilaya.code).padStart(2, '0')}` }
        : {}),
      ...(input.rented !== undefined ? { rented: input.rented } : {}),
      ...(input.capacityTons !== undefined
        ? { capacityTons: newCapacity, freeTons: Math.max(0, newCapacity - usedTons) }
        : {}),
      ...(input.tempC !== undefined ? { tempC: input.tempC } : {}),
      ...(input.humidity !== undefined ? { humidity: input.humidity } : {}),
      ...(input.energyCostPerDay !== undefined
        ? { energyCostPerDay: input.energyCostPerDay }
        : {}),
      ...(input.rentPerTonDay !== undefined ? { rentPerTonDay: input.rentPerTonDay } : {}),
      ...(input.transportPerTon !== undefined
        ? { transportPerTon: input.transportPerTon }
        : {}),
    };
  });
  useAppStore.setState({ rooms: updatedRooms });
  s.recomputeBoard();
  return updatedRooms.find((r) => r.id === roomId);
}

export async function deleteRoom(roomId: string) {
  if (await useBackend()) {
    await apiFetch(`/rooms/${roomId}`, { method: 'DELETE' });
    return;
  }

  await waitFakeLatency(120, 220);
  const s = useAppStore.getState();
  const room = s.rooms.find((r) => r.id === roomId);
  useAppStore.setState({ rooms: s.rooms.filter((r) => r.id !== roomId) });
  s.recomputeBoard();
  s.addNotification({
    message: `Deleted cold room ${room?.name ?? roomId}`,
    kind: 'decision',
  });
}

export async function getPassports() {
  if (await useBackend()) {
    const res = await apiFetch<{ passports: any[] }>('/passports');
    return res.passports.map(mapBackendPassport);
  }

  await waitFakeLatency();
  return useAppStore.getState().passports;
}

export async function runBenchmark(
  scenario: BenchmarkScenario,
  seeds: number
): Promise<BenchmarkResult> {
  if (await useBackend()) {
    const raw = await apiFetch<any>(`/benchmark?seeds=${seeds}&seed=20260601`);
    return mapBackendBenchmark(raw, scenario);
  }

  await waitFakeLatency(150, 250);
  const s = useAppStore.getState();
  return simulate(scenario, seeds, s.crops, s.rooms, s.settings);
}

export async function getSettings() {
  if (await useBackend()) {
    const [profilesRes, assumptionsRes, factory] = await Promise.all([
      apiFetch<{ profiles: any[] }>('/profiles'),
      apiFetch<{ values: Record<string, number> }>('/assumptions'),
      fetchBackendFactorySite(),
    ]);
    return {
      crops: profilesRes.profiles.map(mapBackendCrop),
      settings: mapBackendAssumptions(assumptionsRes.values, factory),
    };
  }

  await waitFakeLatency(150, 220);
  const s = useAppStore.getState();
  return { crops: s.crops, settings: s.settings };
}

export async function saveSettings(crops: CropProfile[], settings: AppSettings) {
  if (await useBackend()) {
    const factory = await fetchBackendFactorySite();
    await Promise.all([
      ...crops.map((c) =>
        apiFetch(`/profiles/${c.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            shelfLifeByRipeness: c.shelfLifeHours,
            heatSensitivity: c.heatSensitivity,
            lossTable: c.lossTable.map(([r, pct]) => [r, Math.min(1, Math.max(0, pct / 100))]),
            tempMin: c.tempMin,
            tempMax: c.tempMax,
            humidityMin: c.humidityMin,
            humidityMax: c.humidityMax,
            ethyleneClass: c.ethylene.toUpperCase(),
            pricePerTonDzd: c.pricePerTon,
          }),
        })
      ),
      apiFetch('/assumptions', {
        method: 'PATCH',
        body: JSON.stringify({
          updates: {
            divert_loss_fraction: settings.divertFactor,
          },
        }),
      }),
      apiFetch(`/sites/${factory.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          ambientTempC: settings.yardTempC,
          nominalTonsPerHour: settings.nominalTph,
        }),
      }),
    ]);
    useAppStore.setState({ crops, settings });
    return { crops, settings };
  }

  await waitFakeLatency(150, 250);
  useAppStore.setState({ crops, settings });
  useAppStore.getState().recomputeBoard();
  return { crops, settings };
}

export async function resetDefaultProfiles() {
  await waitFakeLatency(150, 220);
  const defaultCrops = structuredClone(cropsDefault) as CropProfile[];
  if (await useBackend()) {
    return saveSettings(defaultCrops, { ...DEFAULT_SETTINGS });
  }
  useAppStore.setState({ crops: defaultCrops, settings: { ...DEFAULT_SETTINGS } });
  useAppStore.getState().recomputeBoard();
  return { crops: defaultCrops, settings: { ...DEFAULT_SETTINGS } };
}

export async function resetDemo() {
  await waitFakeLatency(150, 250);
  useAppStore.getState().resetDemoState();
}
