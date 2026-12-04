# GateFlow

GateFlow helps a receiving manager at an Algerian produce processor decide what to do with an incoming lot when the intake line falls behind. It estimates queue pressure and the cost of feasible actions, then records the manager’s decision and generates a traceability passport.

**Kodikos 3.0 · Agronomy & Cold-Chain Operations.** The demo uses synthetic lots, crops, sites, and forecast inputs. DZD values are modeled assumptions. The payer role in the project brief is the operations director or owner, with raw-material loss and cold-room spending as the budget lines. The named buyer, measured baseline, and target are **[NEEDS INPUT]** from the signed Problem Gate evidence.

## Submission links

| Item | Link |
| --- | --- |
| Technical Document | [PDF](docs/technical-document.pdf) · [Markdown](docs/technical-document.md) |
| Technical evidence | [Reproduction results and forecast comparison](docs/evidence/technical-results.md) |
| Live walkthrough and recording instructions | [Demo script](docs/demo.md) |
| Demo recording | **[NEEDS INPUT]** public Drive link |
| Figma user flow and clickable prototype | **[NEEDS INPUT]** public Figma link |
| Pitch deck | **[NEEDS INPUT]** public link |
| Business Document and Marketing Document | **[NEEDS INPUT]** public links |
| Product Summary & Evidence Pack | **[NEEDS INPUT]** public link to the combined pack |

## Run locally

Use Node.js and npm with a writable PostgreSQL database. Start with a new local database named `gateflow_demo`, using a PostgreSQL role that owns it. For example, with local PostgreSQL running and your current user configured as a database role, run `createdb gateflow_demo`. Use the connection URI for that database in both variables below. **The seed deletes existing app records in the selected database.**

From the repository root, start the API.

~~~bash
cd backend
npm ci
export DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/gateflow_demo'
export DIRECT_URL="$DATABASE_URL"
npm run prisma:generate -- --schema prisma/schema.prisma
npx prisma db push --schema prisma/schema.prisma --skip-generate
test -s data/crops.json && npm run db:seed && PORT=3001 npm run dev
~~~

Confirm the seed succeeded before starting the browser app. In a second terminal from the repository root, run:

~~~bash
cd frontend
npm ci
VITE_API_MODE=backend VITE_API_URL='' npm run dev -- --host 127.0.0.1
~~~

Open [Receiving Board](http://127.0.0.1:5173/receiving). Vite proxies the API to port 3001. Use the terminal’s printed URL if port 5173 is occupied. First-time installs may need network access for npm packages and Prisma engines.

### 30-second judge check

1. Open **Receiving** as **Receiving manager**. Pick a queued lot and inspect its recommendation and option costs.
2. Click **Approve** on a feasible recommendation. **Change** opens the alternative-action dialog.
3. Open **View passport** and download the PDF. Reload the detail page to check the stored record.

For a browser-only rehearsal, launch the frontend with `VITE_API_MODE=mock` and label it **local simulation**. It runs a separate client-side engine with local state. Use forced backend mode to demonstrate API and database persistence. The default `auto` mode can silently fall back after a failed health/profile probe.

## What runs

| Workflow | Implementation |
| --- | --- |
| Receive | Express reads the queue, site capacity, and cold rooms. TypeScript rules and assumed costs rank feasible actions. The manager can approve or change a decision. |
| Store and trace | PostgreSQL stores decisions, lot state, and allocations. The passport is an unsigned record. Room edits and manual temperature readings are recorded through the API. |
| Support | HiGHS/WASM ranks candidate allocations. Radar computes a synthetic regional forecast in the API. The cold-room map groups rooms at approximate GeoAlgeria wilaya points on OpenStreetMap. |

The **forecast** is a linear regression on generated weekly data. Its comparison with a previous-season baseline is available through `GET /api/forecast`. Radar’s current evaluation display uses preset figures. The **message importer** uses rules to prepare a draft for review. The [technical evidence](docs/evidence/technical-results.md) documents the limits of the receiving simulator’s cost and wait figures.

## Verify and navigate

~~~bash
npm test --prefix backend
npm test --prefix frontend
npm run build --prefix backend
npm run build --prefix frontend

curl -fsS http://127.0.0.1:3001/api/health
curl -fsS http://127.0.0.1:3001/api/forecast
curl -fsS 'http://127.0.0.1:3001/api/benchmark?seeds=50&seed=20260601'
~~~

| Path | Responsibility |
| --- | --- |
| [frontend/](frontend/) | React, Vite, Tailwind, UI routes, API adapter, local simulation, localization |
| [backend/src/](backend/src/) | Express routes, Zod validation, services, TypeScript decision engines |
| [backend/prisma/](backend/prisma/) | PostgreSQL schema and synthetic seed |
| `backend/data/crops.json` | Assumed crop profiles required by the seed |
| [docs/](docs/) | Technical Document, evidence and demo instructions |

The prototype uses a role switcher for demo navigation and records the acting role. Run it on a trusted local machine with synthetic inputs. The prototype has no production authentication or tenant isolation. Operators remain responsible for every decision. The app records temperatures and generates unsigned PDFs for traceability.

## Disclosures

- **AI development tools.** Antigravity assisted frontend scaffolding, UI, TypeScript engine work, localization, and tests. Codex assisted the wilaya map integration, verification, and technical documentation. **[NEEDS INPUT]** Team confirmation of any other tools and usages.
- **Pre-existing code.** Runtime dependencies and exact resolved versions are in the npm manifests and lockfiles. The documentation uses the [reference server’s README format](https://github.com/GateFl0w/server/blob/826c658/README.md). **[NEEDS INPUT]** Team confirmation of any copied or adapted code, pre-sprint boilerplate, and the core workflow’s build timing before submission.
