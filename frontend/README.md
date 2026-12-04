# GateFlow Frontend Prototype

B2B web application for produce cold-chain decision support across three operational levels: **Plan** (21-day Radar), **Allocate** (room selection), and **Receive** (hour-by-hour factory queue triage).

> **Synthetic prototype notice:** All crops, rooms, truck queues, forecast series, and DZD costs are synthetic assumptions for demonstration. Every decision requires human approval.

## Setup

```bash
npm install
npm run dev
```

Run engine unit tests:

```bash
npm test
```

Production build check:

```bash
npm run build
```

## Folder Map

```text
src/
  app/            router.tsx, AppShell.tsx, providers.tsx
  components/
    ui/           Button, Badge, Card, Modal, Drawer, Toast, Tabs, Select,
                  Input, Stat, RiskBadge, RiskBar, EmptyState, Skeleton, Stepper
    charts/       RadarChart, BenchmarkBars
  features/       home/ radar/ allocator/ receiving/ rooms/ passports/ benchmark/ settings/
  engine/         Pure TypeScript decision logic (no React imports):
                  interpolate.ts, risk.ts, options.ts, planner.ts,
                  allocator.ts, forecast.ts, simulate.ts, engine.test.ts
  data/           crops.json, rooms.json, loads.json, regions.json, types.ts, seed.ts
  api/            client.ts (async seam with 150-400 ms latency)
  store/          useAppStore.ts (Zustand in-memory store, no browser storage)
  i18n/           en.json, fr.json, ar.json (RTL support)
  styles/         tokens.css, motion.css
```

## Swapping `src/api/client.ts` for a FastAPI Backend

All pages and components read and mutate state exclusively through the async functions exported by `src/api/client.ts` (`getHome`, `getRadar`, `bookRooms`, `routeToPlant`, `allocate`, `approveAllocation`, `getBoard`, `setCapacity`, `setYardTemp`, `decide`, `addLoad`, `parseWhatsApp`, `markGateEvent`, `getRooms`, `saveRoom`, `logRoomTemp`, `getPassports`, `runBenchmark`, `getSettings`, `saveSettings`, `resetDemo`).

To connect a FastAPI server:
1. Replace the in-memory `useAppStore` + `engine/` calls inside each `src/api/client.ts` function with `fetch(\`${BASE_URL}/...\`)` calls using the same TypeScript request/response shapes from `src/data/types.ts`.
2. Move `src/engine/` logic to FastAPI Python services (or keep `src/engine/` for client-side optimistic previews).
3. Remove `waitFakeLatency()` once real network requests are active.

## AI Tools Used

- Built with Antigravity (Google DeepMind) coding assistant for scaffolding, TypeScript engine implementation, UI components, i18n setup, and unit tests.
