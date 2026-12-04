# GateFlow Technical Document

*Kodikos 3.0 · Agronomy & Cold-Chain Operations · Synthetic prototype*

## 1. Overview

An Algerian produce receiving manager needs to decide which lots to process, store, delay, or divert when the intake line falls behind. GateFlow estimates each lot’s wait, spoilage risk, and action costs, then records the manager’s choice and issues an unsigned traceability passport. The agreed business metric, measured baseline, and target are **[NEEDS INPUT]** from the signed Problem Gate form. The verified walkthrough records one synthetic approval and retrieves its passport.

The user is the receiving manager. The project brief identifies an operations director or owner as the payer role for raw-material loss and cold-room spending. Named buyer and confirmation of the budget line are **[NEEDS INPUT]**. Follow one lot in the walkthrough. [Pools & Problem Form, Agronomy & Cold-Chain Operations, PDF p. 4]

## 2. Architecture

~~~mermaid
flowchart LR
    Operator[Receiving manager] --> UI[React Receiving Board]
    UI -->|Read or confirm| API[Express and Zod]
    API --> Services[TypeScript services]
    Services -->|Load inputs and save decisions| DB[(PostgreSQL via Prisma)]
    Services --> Engines[Risk rules, allocation, forecast]
    Services --> PDF[PDFKit traceability passport]
    PDF --> UI
~~~

The browser calls the API through a Vite proxy during local development. Services map database rows into engine inputs and return computed recommendations. The browser also runs a separate simulation in mock mode. The two paths have separate engines and fixtures. The walkthrough uses forced backend mode.

## 3. Stack and build-vs-buy

| Tool | Purpose | Why and build-vs-buy |
| --- | --- | --- |
| React, Vite, Tailwind, Zustand, i18next | UI, build, local state, EN/FR/AR resources | Reuse UI infrastructure and implement the intake workflow. |
| Node.js, TypeScript, Express, Zod | API, contracts and domain logic | Reuse HTTP and validation tooling. Build the queue, feasibility and costing rules. |
| PostgreSQL and Prisma | Lot state, decisions, rooms, tags and seed | Reuse relational storage, migrations tooling and transactions. Define the domain schema. |
| HiGHS/WASM and simple-statistics | Room assignment and linear regression | Use existing numerical libraries. Build the cost/constraint definitions and synthetic evaluations. |
| PDFKit, jsPDF, Leaflet, GeoAlgeria | PDF record and approximate wilaya map | Use PDFKit via the live API, jsPDF as a client fallback, and existing map tools. |
| Vitest | Engine, API-contract and setup checks | Reuse the test runner. The browser/database walkthrough is independent of the unit suite. |

## 4. Main features

- **Intake.** The manager views the seeded queue or submits a synthetic manual load. The optional pasted-message form creates a draft for review.
- **Decide.** The Receiving Board calculates pending recommendations. It shows estimated wait, risk, feasible actions, and assumed costs. Manual capacity edits refresh the plan.
- **Confirm and trace.** **Approve** or **Change** submits the human choice. The backend writes the decision, batch status, any room allocation, and passport in a transaction. It rechecks climate, ethylene compatibility and free space for cold-room approval.
- **Support.** The Allocator ranks cold rooms, Radar shows a planning estimate, and Cold Rooms records manual readings and shows approximate wilaya markers. The demo follows Receiving to Passports. It uses no sensor feed, live logistics integration, or refrigeration control.

## 5. End-to-end walkthrough

~~~mermaid
sequenceDiagram
    actor Manager as Receiving manager
    participant Board as Receiving Board
    participant API as Express services
    participant DB as PostgreSQL
    Manager->>Board: Open queue and select a lot
    Board->>API: Request receiving plan
    API->>DB: Read queued lots, capacity and rooms
    API-->>Board: Return options, wait and cost estimates
    Manager->>Board: Approve or change the action
    Board->>API: Submit decision
    API->>DB: Save decision, lot state and passport
    Manager->>Board: Open passport and download PDF
~~~

For a fresh demo, open Receiving with the seed data, select a lot, and approve a feasible action. In the rehearsal, the 26 t synthetic tomato lot `GF-QUE-107` received a cold-room approval. Open the resulting passport and reload its URL. The PDF records the lot, origin, decision, and assumed storage times. A PDF produced at approval documents the decision. Physical unloading remains an operator action. [Timed walkthrough](demo.md)

The receiving engine derives effective capacity from nominal intake and downtime. It estimates queue wait from tonnage ahead, uses crop heat sensitivity and remaining shelf life to score risk, and interpolates an assumed loss curve. It evaluates **Process**, **Cold room**, **Delay** for eligible pre-dispatch lots, and **Divert** when the risk rule permits. It visits high-risk lots first and tracks available room capacity as it recommends actions. [Receiving engine](../backend/src/engine/receiving.ts)

## 6. AI and baseline

The backend forecast tests whether a fitted relationship between lagged vegetation index (NDVI) and weekly tonnage improves on reusing the previous season’s value. The estimate can support a human reviewing storage pressure. Each of the four seeded regions receives 24 synthetic weeks. The model fits the first 16 and the evaluator scores the last eight against both predictions. Lower mean absolute error (MAE) is better.

| Labeled synthetic test | Simple baseline MAE | NDVI regression MAE |
| --- | ---: | ---: |
| 32 held-out region-weeks, 8 per region | 33.42 t | 13.14 t |

The generator uses NDVI to construct target tonnage and adds noise to the prior-season series. The result establishes a synthetic comparison under those assumptions. Independent performance on unusual seasons, crop/calendar changes, or poor input data remains **[NEEDS INPUT]**. Radar currently displays preset evaluation figures. Use the computed API output for evidence. Reservations and routing decisions require an operator action. [Regional results and command](evidence/technical-results.md)

Message extraction runs multilingual synonyms and regular expressions. The frontend can fill missing drafts with defaults. Use manual intake in the walkthrough. The current checkout has no live LLM, OCR pipeline, or labeled extraction evaluation. HiGHS is an optimization solver, and receiving uses a heuristic.

## 7. Data and schema

The seed defines four wilayas, five sites, nine rooms, twelve queue or en-route loads, and seven stored batches. Crop profiles provide assumed climate ranges, ethylene classes, and loss parameters for tomato, potato, and apple. The benchmark creates batches with a reproducible seed. The app banner and API flags identify synthetic data and assumed rates.

| Data | Where it lives |
| --- | --- |
| Crop assumptions and example operations | `backend/data/crops.json` and [database seed](../backend/prisma/seed.ts) |
| Intake and decisions | `Batch`, `Site`, `LineEvent`, `Decision` |
| Storage and record | `Region`, `ColdRoom`, `RoomReading`, `RoomAllocation`, `Passport` |

[Prisma schema](../backend/prisma/schema.prisma)

## 8. Security, privacy and legal map

| Area | Demonstration | Before a real pilot |
| --- | --- | --- |
| Personal data and consent | Use synthetic origins, identifiers, people, and message text. The intake schema can accept free text. | Identify the controller, lawful basis, applicable ANPDP procedures, and retention. Minimize driver, supplier, and operator identifiers. Confirm review with the responsible party. |
| Hosting and transfers | Verified against local PostgreSQL. Map tiles can make external requests. The intended hosted demo region and provider are **[NEEDS INPUT]**. | Confirm app, database, logs, backups and providers. Review cross-border transfers with the controller before using real personal data. Keep local deployment as a pilot option. |
| Access and oversight | Demo roles control navigation. API callers can supply role values. Human approval records intent. | Add managed access controls, site isolation, retention, and safe retry/concurrency handling before real operations. |
| Passport and equipment | Unsigned traceability PDF. Manual readings and advisory recommendations. | Assess signing only if required by the buyer. The pilot scope excludes certification and control of refrigeration. |

Law 18-07 covers personal-data processing, including consent and exceptions (Art. 7), ANPDP procedures (Art. 12), and transfers (Arts. 44–45). Law 25-11 amends it. Law 15-04 sets rules for electronic signature and certification (Arts. 7–9). Deployment-specific applicability and filing status are **[NEEDS INPUT]**. The pool’s guardrails cover human oversight, synthetic data, and the limits on certification and equipment control. [JORADP No. 34 (2018), p. 10](https://www.joradp.dz/FTP/jo-francais/2018/F2018034.pdf) · [JORADP No. 48 (2025), p. 14](https://www.joradp.dz/FTP/jo-francais/2025/F2025048.pdf) · [JORADP No. 6 (2015), p. 6](https://www.joradp.dz/FTP/jo-francais/2015/F2015006.pdf) · [Pools & Problem Form, PDF p. 4]

## 9. Scalability

The portable workflow uses lot and room capacity, climate and compatibility constraints, a haul or holding cost, and a human decision. Algeria-specific behavior lives in the wilaya dataset, EN/FR/AR strings and local intake synonyms, DZD rates, and the legal review. An expansion path is to calibrate one processor, support additional sites for that buyer, then add regional profiles, currencies, languages and deployment checks. Billing, multi-tenancy, and cross-market validation remain future work.

## 10. Setup and reproduction

Create a dedicated PostgreSQL database and set `DATABASE_URL` and `DIRECT_URL` to its connection URI. The seed clears app data in that database. Run the API from `backend/` and the UI from `frontend/` in separate terminals. [Full setup and prerequisites](../README.md#run-locally)

~~~bash
# Terminal 1 · backend/
npm ci
npm run prisma:generate -- --schema prisma/schema.prisma
npx prisma db push --schema prisma/schema.prisma --skip-generate
test -s data/crops.json && npm run db:seed && PORT=3001 npm run dev

# Terminal 2 · frontend/
npm ci
VITE_API_MODE=backend VITE_API_URL='' npm run dev -- --host 127.0.0.1
~~~

Open `/receiving`, approve an action, and open the passport PDF. Call `GET /api/forecast` to reproduce the regression results. [Verification results](evidence/technical-results.md)

## 11. Limitations and risks

The simulation has no measured customer baseline. The reporting path can apply one line breakdown twice through the site’s downtime and its event, so use nominal capacity in the demo. The benchmark gives non-process actions a fixed wait and estimates lost tonnes from mixed costs. Use it to diagnose the simulator. Crop assumptions need calibration, and a saturated line and full rooms limit available options. Scope the release as a single-operator PoC. Exact hosting, Figma, recording, and signed field evidence remain **[NEEDS INPUT]**.

## 12. AI tools and pre-existing code

Antigravity is disclosed in the frontend README. Codex assisted the wilaya map integration, verification and documentation. This document uses the separate reference repo’s structure for the setup, walkthrough, evidence and legal map. Its code and numbers are separate. The checked-in source sets had zero identical full TypeScript, JavaScript, SQL or Prisma files. Adapted snippets, any other AI tools, and pre-sprint contributions still require team confirmation. [README disclosures](../README.md#disclosures)
