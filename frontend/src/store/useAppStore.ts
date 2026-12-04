import { create } from 'zustand';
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

export const useAppStore = create<AppStoreState>((set, get) => ({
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
}));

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
