# SiloFlow / GateFlow Backend

Decision engine and REST API for produce receiving queues and cold-storage operations.

> **Prototype notice:** All seeded data, NDVI series, and DZD figures are **synthetic assumptions** (`assumption: true`, `isSynthetic: true`) until calibrated with a real factory or cold-store operator. Digital passports are traceability records, not legal certificates.

---

## Tech Stack

- **Runtime & Language:** Node.js, TypeScript, Express
- **Database & ORM:** PostgreSQL (Supabase-compatible) + Prisma (`prisma/schema.prisma`)
- **Optimization & Modeling:** `highs` (HiGHS MILP solver in WebAssembly), `simple-statistics` (regression & benchmark stats)
- **Validation & Docs:** `zod`, `pdfkit`, `vitest`, `cors`, `dotenv`

---

## Setup

Follow the [root README](../README.md#run-locally) for a dedicated PostgreSQL demo database, explicit schema setup, seeding and startup. The seed clears app records in the selected database.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start development API server (`tsx watch src/server.ts`) |
| `npm run build` | Compile TypeScript into `dist/` |
| `npm start` | Run compiled production server (`node dist/server.js`) |
| `npm test` | Run Vitest unit & smoke test suite (`vitest run`) |
| `npm run test:watch` | Run Vitest in watch mode |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run prisma:migrate` | Create and apply local development migrations (`prisma migrate dev`) |
| `npm run prisma:studio` | Open Prisma Studio |
| `npm run db:seed` | Seed synthetic regions, sites, rooms, crops, loads, and assumptions |

---

## API Endpoints (`/api`)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Liveness probe and synthetic-data flag |
| `GET` | `/api/profiles` | List zod-validated crop profiles (`tomato`, `potato`, `apple`) |
| `GET` | `/api/regions` | List regions with cold-room capacity totals |
| `GET` | `/api/rooms` | List cold rooms with derived FIFO/FEFO `roomPosition` (`DOOR`/`MIDDLE`/`BACK`) |
| `POST` | `/api/rooms` | Create a cold room by `siteId` or numeric `wilayaCode` (uses `AssumptionConfig` defaults if rates are omitted) |
| `PATCH` | `/api/rooms/:id` | Update room details, change its `wilayaCode`, or log a manual temperature/humidity reading |
| `GET` | `/api/loads` | List incoming and stored batches |
| `POST` | `/api/loads` | Add an incoming or en-route load |
| `GET` | `/api/forecast` | Synthetic 21-day NDVI/weather regression vs naive baseline + regional deficits |
| `POST` | `/api/allocate` | Run HiGHS MILP optimization (`{ crop, tons, originWilaya, plannedDays }`) |
| `POST` | `/api/receiving/plan` | Run highest-risk-first receiving heuristic (`{ queue?, factory? }`) |
| `POST` | `/api/decisions/approve` | Human approval/override (`{ loadId, option, approvedBy, ... }`), updates room capacity, issues passport |
| `GET` | `/api/decisions` | Decision history + wait/loss/DZD metrics |
| `GET` | `/api/passport/:id.pdf` | Download traceability passport PDF |
| `GET` | `/api/benchmark?seeds=50` | Run `N` seeded storage & receiving benchmark simulations |
| `POST` | `/api/extract` | Parse Arabic/French/Darija WhatsApp or ticket draft text with keyword baseline |

---

## Reproducing the Benchmark

Start the server after creating and seeding the demo database, then query:

```powershell
curl "http://localhost:3001/api/benchmark?seeds=50&seed=20260601"
```

Or run the unit test suite (`npm test`), which verifies benchmark seed reproducibility directly.

See the [technical evidence](../docs/evidence/technical-results.md) for the observed outputs and the limits of the comparison.
