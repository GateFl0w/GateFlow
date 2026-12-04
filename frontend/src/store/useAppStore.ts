import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { createSeedState, DEFAULT_SETTINGS, type SeedState } from '../data/seed';
import type {
  AppSettings,
  CropProfile,
  Decision,
  DispatchDecisionRecord,
  GateLogEntry,
  HoldDecisionRecord,
  Language,
  Load,
  NotificationItem,
  Passport,
  RadarBooking,
  Region,
  Room,
  SiteId,
  UserRole,
} from '../data/types';
import { planReceivingBoard } from '../engine/planner';

export interface ToastMessage {
  id: string;
  message: string;
  actionLabel?: string;
  actionHref?: string;
}

export interface AppStoreState extends SeedState {
  site: SiteId;
  role: UserRole;
  language: Language;
  decisions: Decision[];
  dispatchDecisions: DispatchDecisionRecord[];
  holdDecision: HoldDecisionRecord | null;
  toasts: ToastMessage[];
  settingsDrawerOpen: boolean;
  addLoadModalOpen: boolean;

  setSite: (site: SiteId) => void;
  setRole: (role: UserRole) => void;
  setLanguage: (lang: Language) => void;
  setSettingsDrawerOpen: (open: boolean) => void;
  setAddLoadModalOpen: (open: boolean) => void;

  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;
  addNotification: (item: Omit<NotificationItem, 'id' | 'timestamp'>) => void;

  recomputeBoard: () => void;
  setStateFromApi: (partial: Partial<AppStoreState>) => void;
  resetDemoState: () => void;
}

function buildInitialBoardDecisions(seed: SeedState): Decision[] {
  return planReceivingBoard({
    loads: seed.loads,
    crops: seed.crops,
    rooms: seed.rooms,
    settings: seed.settings,
    fractionDown: seed.fractionDown,
  }).decisions;
}

const initialSeed = createSeedState();

// Data the user enters (rooms, loads, crops, passports, decisions…) is persisted
// to localStorage so it survives reloads when the app runs without the backend.
// Derived fields (decisions, toasts, notifications) are never persisted.
export const useAppStore = create<AppStoreState>()(
  persist(
    (set, get) => ({
  ...initialSeed,
  site: 'demo_cannery',
  role: 'receiving_manager',
  language: 'en',
  decisions: buildInitialBoardDecisions(initialSeed),
  dispatchDecisions: [],
  holdDecision: null,
  toasts: [],
  settingsDrawerOpen: false,
  addLoadModalOpen: false,

  setSite: (site) => set({ site }),
  setRole: (role) => set({ role }),
  setLanguage: (language) => set({ language }),
  setSettingsDrawerOpen: (settingsDrawerOpen) => set({ settingsDrawerOpen }),
  setAddLoadModalOpen: (addLoadModalOpen) => set({ addLoadModalOpen }),

  pushToast: (toast) => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    set((state) => ({ toasts: [...state.toasts, { ...toast, id }] }));
  },

  dismissToast: (id) => {
    set((state) => ({ toasts: state.toasts.filter((t) => t.id !== id) }));
  },

  addNotification: (item) => {
    const now = new Date();
    const timestamp = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;
    const newItem: NotificationItem = {
      ...item,
      id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      timestamp,
    };
    set((state) => ({
      notifications: [newItem, ...state.notifications].slice(0, 5),
    }));
  },

  recomputeBoard: () => {
    const s = get();
    const planned = planReceivingBoard({
      loads: s.loads,
      crops: s.crops,
      rooms: s.rooms,
      settings: s.settings,
      fractionDown: s.fractionDown,
      existingDecisions: s.decisions,
    });
    set({ decisions: planned.decisions });
  },

  setStateFromApi: (partial) => set(partial),

  resetDemoState: () => {
    const fresh = createSeedState();
    set({
      ...fresh,
      settings: { ...DEFAULT_SETTINGS },
      decisions: buildInitialBoardDecisions(fresh),
      dispatchDecisions: [],
      holdDecision: null,
      toasts: [],
    });
  },
    }),
    {
      name: 'gateflow-app-state-v1',
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s) => ({
        crops: s.crops,
        rooms: s.rooms,
        loads: s.loads,
        regions: s.regions,
        passports: s.passports,
        gateLogs: s.gateLogs,
        radarBookings: s.radarBookings,
        settings: s.settings,
        fractionDown: s.fractionDown,
        lineStoppedHours: s.lineStoppedHours,
        passportCounter: s.passportCounter,
        loadCounter: s.loadCounter,
      }),
      onRehydrateStorage: () => (state) => {
        // The receiving board is derived from user data — rebuild it after restore.
        state?.recomputeBoard();
      },
    }
  )
);

export type {
  AppSettings,
  CropProfile,
  Decision,
  DispatchDecisionRecord,
  GateLogEntry,
  HoldDecisionRecord,
  Load,
  Passport,
  RadarBooking,
  Region,
  Room,
};
