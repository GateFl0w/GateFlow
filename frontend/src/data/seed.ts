import cropsData from './crops.json';
import roomsData from './rooms.json';
import loadsData from './loads.json';
import regionsData from './regions.json';
import type {
  AppSettings,
  CropProfile,
  GateLogEntry,
  Load,
  NotificationItem,
  Passport,
  RadarBooking,
  Region,
  Room,
} from './types';

export const DEFAULT_SETTINGS: AppSettings = {
  yardTempC: 36,
  nominalTph: 100,
  transportPerTonKm: 35,
  divertFactor: 0.5,
  coldRoomHoldDays: 0.5,
  yardCapacityTrucks: 4,
};

export interface SeedState {
  crops: CropProfile[];
  rooms: Room[];
  loads: Load[];
  regions: Region[];
  passports: Passport[];
  gateLogs: GateLogEntry[];
  notifications: NotificationItem[];
  radarBookings: RadarBooking[];
  settings: AppSettings;
  fractionDown: number;
  lineStoppedHours: number | null;
  passportCounter: number;
  loadCounter: number;
}

export function createSeedState(): SeedState {
  const crops: CropProfile[] = structuredClone(cropsData) as CropProfile[];
  const rooms: Room[] = structuredClone(roomsData) as Room[];
  const loads: Load[] = structuredClone(loadsData) as Load[];
  const regions: Region[] = structuredClone(regionsData) as Region[];

  const gateLogs: GateLogEntry[] = loads
    .filter((l) => l.status !== 'at_farm')
    .map((l) => {
      if (l.status === 'unloading') {
        return {
          loadId: l.id,
          step: 'unloading',
          actualTons: l.tons,
          rejectedTons: 0,
          history: [
            { step: 'arrived', timestamp: '06:40' },
            { step: 'weighed', timestamp: '06:52', detail: `${l.tons} t · 0 t rejected` },
            { step: 'unloading', timestamp: '07:05' },
          ],
        };
      }
      return {
        loadId: l.id,
        step: 'arrived',
        history: [{ step: 'arrived', timestamp: `07:${10 + l.arrivalOrder * 5}` }],
      };
    });

  const notifications: NotificationItem[] = [
    {
      id: 'notif-1',
      message: 'Batna · W+2 · +50 t over capacity flagged',
      timestamp: '07:45',
      kind: 'deficit',
    },
    {
      id: 'notif-2',
      message: 'El Oued · W+3 · +180 t over capacity flagged',
      timestamp: '07:45',
      kind: 'deficit',
    },
    {
      id: 'notif-3',
      message: 'Demo Cannery capacity reduced to 60 t/h (breakdown)',
      timestamp: '07:30',
      kind: 'decision',
    },
  ];

  return {
    crops,
    rooms,
    loads,
    regions,
    passports: [],
    gateLogs,
    notifications,
    radarBookings: [],
    settings: { ...DEFAULT_SETTINGS },
    fractionDown: 0.4,
    lineStoppedHours: null,
    passportCounter: 0,
    loadCounter: 111,
  };
}
