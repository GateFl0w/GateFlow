# GateFlow
 
GateFlow helps a receiving manager at an Algerian produce processor decide what to do with an incoming lot when the intake line falls behind. It estimates queue pressure and the cost of feasible actions, then records the manager’s decision and generates a traceability passport.
 
**Kodikos 3.0 · Agronomy & Cold-Chain Operations.**
 
The demo uses synthetic lots, crops, sites, and forecast inputs. DZD values are modeled assumptions. The payer role in the project brief is the operations director or owner, with raw-material loss and cold-room spending as the budget lines. The named buyer, measured baseline, and target are **[NEEDS INPUT]** from signed Problem Gate evidence.
 
> **Evidence boundary:** GateFlow is a decision-support prototype. Its current forecasts, queue estimates, and cost figures must be interpreted according to the technical evidence document. They are not yet validated operational results from a live Algerian factory.
 
## Submission links
 
| Item | Link |
| --- | --- |
| Technical Document | [PDF](docs/technical-document.pdf) · [Markdown](docs/technical-document.md) |
| Technical evidence | [Reproduction results and forecast comparison](docs/evidence/technical-results.md) |
| Live walkthrough | [Demo script](docs/demo.md#gateflow-judge-walkthrough) |
| Marketing Document | [PDF](docs/GateFlow_Marketing_Document.pdf) |
| International evidence and benchmark report | **[NEEDS INPUT]** Add the reviewed report to `docs/` and link its PDF/Markdown versions here. |
| Business Document | [PDF](docs/Business_document.pdf) |
 
## Interface screenshots
 
The Receiving Board shows the queue, estimated costs, and the controls to approve or change each recommendation.
 
![Receiving Board with a ranked queue, decision controls, and estimated costs](resources/02.jpg)
 
| Cold rooms | Passports |
| --- | --- |
| [![Cold rooms grouped by wilaya on the map with capacity cards below](resources/03.jpg)](resources/03.jpg) | [![Passports list with controls to view and download a traceability record](resources/04.jpg)](resources/04.jpg) |
 
<details>
<summary>Benchmark screenshots</summary>
 
These screens show the synthetic simulator. Its wait, loss, and cost figures use the assumptions described in the technical evidence. They should not be presented as measured savings or field-validated performance.
 
[Benchmark methodology and limitations](docs/evidence/technical-results.md#receiving-benchmark-diagnostic)
 
![Benchmark scenario controls and synthetic results table](resources/05.jpg)
 
![Benchmark charts and scenarios where the simulator shows limited benefit](resources/01.jpg)
 
</details>
 
## Run locally
 
Use Node.js and npm with a writable PostgreSQL database. Start with a new local database named `gateflow_demo`, using a PostgreSQL role that owns it. For example, with local PostgreSQL running and your current user configured as a database role, run `createdb gateflow_demo`. Use the connection URI for that database in both variables below. **The seed deletes existing app records in the selected database.**
 
From the repository root, start the API.
 
```bash
cd backend
npm ci
export DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:5432/gateflow_demo'
export DIRECT_URL="$DATABASE_URL"
npm run prisma:generate -- --schema prisma/schema.prisma
npx prisma db push --schema prisma/schema.prisma --skip-generate
test -s data/crops.json && npm run db:seed && PORT=3001 npm run dev
```
 
Confirm the seed succeeded before starting the browser app. In a second terminal from the repository root, run:
 
```bash
cd frontend
npm ci
VITE_API_MODE=backend VITE_API_URL='' npm run dev -- --host 127.0.0.1
```
 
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
 
## Problem evidence and international context
 
GateFlow addresses a documented operational problem in perishable-produce supply chains: harvest arrivals can exceed a processor’s receiving or processing capacity, leaving raw material waiting in trucks while quality and commercial value may deteriorate.
 
### Algeria: industrial tomato receiving delays
 
The **Tomato Processing Study Algeria (July 2024)**, prepared by Francis Hoogerwerf of Green Works Consultancy for the Netherlands Enterprise Agency and the Dutch Ministry of Agriculture, Nature and Food Quality, is the project’s main sector reference. It covers the processing-tomato market in north-east Algeria. The study reports that peak-season factory waiting times can last several days and, in some reported cases, up to a week. It also describes open-truck transport and weight reduction while tomatoes wait in the heat.
 
A separate **Algérie360 report from 21 July 2016** describes truck queues at a tomato-processing unit in El-Fedjoudj, Guelma. The article reports drivers’ accounts of waits of two to three days in hot conditions and farmers’ concerns about deterioration and transport costs. This is a historical journalistic account of one location and season; it is not a current national statistic and does not quantify losses across Algeria.
 
### International evidence: the same problem family, different partial solutions
 
International research and industry cases show that harvest-to-factory coordination, receiving queues, perishability, logistics costs, and traceability are recognised operational concerns. They also show that some components related to GateFlow already exist elsewhere:
 
- **China — smart dispatching, 2026:** A Reuters Connect listing supplied by StringersHub describes a tomato-harvest dispatch system in Inner Mongolia intended to coordinate harvesters, trucks, and factory processing capacity. The listing reports truck bottlenecks during harvest. Reuters Connect states that the supplied material has not been verified or endorsed by it. This is an adjacent dispatch approach, not proof that GateFlow’s full workflow is novel.
- **Brazil — tomato supply-loss modelling, 2008:** Peer-reviewed research models losses in supplying industrial tomato plants and estimates potential improvements under its own assumptions. Its numerical savings are specific to the study and must not be transferred to Algeria or presented as GateFlow results.
- **Chile — harvest planning, 2017:** A research contribution models harvest-shift allocation for a tomato-processing company, aiming to smooth arrivals, reduce truck waiting, and limit deterioration. This is an adjacent planning approach.
- **Australia — tomato receiving and RFID, 2015:** An industry case describes weighbridge queues and RFID-based identification/traceability at Kagome Australia. It demonstrates that digital traceability and receiving-efficiency tools already exist in the industry.
 
### What this evidence means for GateFlow
 
The evidence supports the existence of the problem; it does **not** prove that GateFlow is the first or only product of its kind. The defensible product distinction to test is the integration of these functions into one receiving-manager workflow:
 
1. Estimate queue pressure and expected arrival/capacity mismatch.
2. Compare the cost and feasibility of available actions for an incoming lot.
3. Consider suitable cold-room allocation when real capacity and product compatibility are confirmed.
4. Let the manager approve or change the recommendation.
5. Record the decision and create a lot-linked traceability passport.
 
GateFlow should be presented as a **decision-support layer for receiving operations**, not as a replacement for factory staff, a guaranteed loss-prevention system, or a fully validated AI forecasting platform.
 
## Sources and data
 
### Algeria and local sector reporting
 
- **Tomato Processing Study Algeria (July 2024).** Francis Hoogerwerf, Green Works Consultancy, for the Netherlands Enterprise Agency and the Dutch Ministry of Agriculture, Nature and Food Quality. [PDF in this repository](resources/Tomato-Processing-Study-Algeria-2024.pdf) · [Netherlands Enterprise Agency publication](https://www.rvo.nl/sites/default/files/2024-08/Report-Tomato-Processing.pdf)
- **Algérie360 (21 July 2016).** “Livraison de la tomate industrielle à Guelma: quand les files d’attente durent plusieurs jours.” Historical reporting on queues at El-Fedjoudj. [Article](https://www.algerie360.com/livraison-de-la-tomate-industrielle-a-guelma-quand-les-files-dattente-durent-plusieurs-jours/)
- **TSA Algérie (2026).** Reporting on industrial tomato harvests and farmers’ concerns. [Article](https://www.tsa-algerie.com/tomate-industrielle-en-algerie-entre-recoltes-record-et-malaise-des-agriculteurs/)
- **Tomato News (2020).** Processing-industry context. [Article](https://tomatonews.com/algeria-national-processing-close-to-satisfying-domestic-demand/)
- [Earlier project source register](https://github.com/GateFl0w/server/blob/826c658/work.md#17-sources)
 
### International research and industry cases
 
- **China — Reuters Connect / StringersHub (20 October 2026).** Tomato harvest and transport dispatch in Inner Mongolia. [Listing](https://www.reutersconnect.com/item/china-tomato-harvest-transport-go-hi-tech-in-north-chinas-inner-mongolia/dGFnOnJldXRlcnMuY29tLDIwMjY6bmV3c21sX09XU0hCQzExOTc4MTE)
- **Brazil — Gestão & Produção (2008).** Research on modelling and managing losses in industrial tomato supply. [Article](https://www.scielo.br/j/gp/a/tNM5NG6grncsd97Y35fxGpz/?lang=pt)
- **Chile — Alarcón-Gerbier et al. (2017).** “Supporting Harvest Planning Decisions in the Tomato Industry.” [Research record](https://fis.tu-dresden.de/portal/en/publications/supporting-harvest-planning-decisions-in-the-tomato-industry%281ed6fdc6-395f-4ff2-8588-478816dfd66c%29.html) · [Paper](https://www.scitepress.org/PublishedPapers/2017/61932/)
- **Australia — Food Processing / SICK (24 September 2015).** RFID and tomato-harvesting/receiving traceability case. [Article](https://www.foodprocessing.com.au/content/materials-handling-storage-and-supply-chain/case-study/rfid-streamlines-automated-tomato-harvesting-223956709)
- **UNECE (2022).** *Code of Good Practice for Reducing Food Loss in Handling and Storage of Fresh Fruit and Vegetables*, 2nd edition. [PDF](https://unece.org/sites/default/files/2023-04/ECE_TRADE_470_E_web.pdf)
- **UNIDO (1989).** Background paper on investment considerations in fruit and vegetable processing. [PDF](https://downloads.unido.org/ot/48/20/4820236/15001-20000_17425.pdf)
 
### Prototype data
 
The crop profiles and seed define the synthetic lots, sites, and rooms used in the demo. DZD rates are assumptions. The map uses approximate wilaya coordinates from GeoAlgeria and tiles from OpenStreetMap.
 
- [Crop profiles](backend/data/crops.json)
- [Database seed](backend/prisma/seed.ts)
- [GeoAlgeria](https://geoalgeria.com)
- [OpenStreetMap copyright](https://www.openstreetmap.org/copyright)
 
## Validation still required
 
Before presenting quantified business impact or claiming product-market fit, the team must complete the Problem Gate with a real target customer and measured operational baseline.
 
Required evidence:
 
- **Named buyer:** target processor, interviewee, role, and confirmation that the operations director or owner controls the relevant budget.
- **Queue baseline:** truck arrivals, arrival timestamps, queue duration, tonnes per load, receiving throughput, and peak-season pattern.
- **Quality baseline:** rejected or downgraded quantities, inspection grades, and temperature/condition readings where available.
- **Cost baseline:** truck waiting/rental costs, handling costs, estimated raw-material value loss, and cold-room operating costs, with calculation methods.
- **Capacity baseline:** processing throughput, unloading capacity, shifts, usable cold-room capacity, and crop/temperature compatibility.
- **Pilot target:** a measurable target agreed with the customer after the baseline is collected.
 
Until this evidence is obtained, keep the buyer name, baseline, target, and customer-validated savings marked **[NEEDS INPUT]**.
 
## Verify and navigate
 
```bash
npm test --prefix backend
npm test --prefix frontend
npm run build --prefix backend
npm run build --prefix frontend
 
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS http://127.0.0.1:3001/api/forecast
curl -fsS 'http://127.0.0.1:3001/api/benchmark?seeds=50&seed=20260601'
```
 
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
- **Evidence and claims.** International cases and published studies are cited as context for the problem and adjacent approaches. Their figures are not GateFlow performance results. The prototype’s synthetic outputs and modeled DZD values are not customer-validated results.
 
