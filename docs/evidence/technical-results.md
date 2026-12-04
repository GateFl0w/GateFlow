# GateFlow technical evidence

**Scope.** Fresh dependency installs, seed data, and generated metrics from GateFlow source at `1141870` on 4 December 2026. The check used Node.js 26.13.1, PostgreSQL 18.7 and a dedicated local database. All operational data, scenario outcomes and DZD figures below are synthetic or assumed.

## Reproduction checks

| Check | Result |
| --- | --- |
| `npm ci` for backend and frontend | Passed in a fresh export |
| Prisma generate, schema push, seed | Passed against temporary PostgreSQL |
| API and frontend builds | Passed. Vite reported a large bundle warning. |
| Backend Vitest | 19 passed |
| Frontend Vitest | 20 passed |
| Receiving to passport browser flow | Passed in Chromium with forced backend mode |

Verification used a fresh export with the tracked crop fixture present. A later working-tree deletion of `backend/data/crops.json` would break both seeding and the crop validation test. Check the fixture before reseeding. [Setup](../../README.md#run-locally)

## One synthetic lot through the live path

A Chromium rehearsal approved a cold-room recommendation for `GF-QUE-107`, a 26 t synthetic tomato lot. The decision and passport persisted in PostgreSQL. Opening the passport directly by URL loaded the record. The PDF endpoint returned a valid PDF. At an emulated 390 px viewport the Receiving Board exposed the approval control and had no page-level horizontal overflow. This was one smoke test of the core route.

The rehearsal also found a defect. **Report line breakdown** submits 40% downtime. The site update stores 40% on the site and records a 40% active event. The live engine multiplies both factors, so the 14 t/h seed line displayed 5.04 t/h (14 × 0.6 × 0.6) for one reported outage. The expected single-factor result is 8.4 t/h. Use nominal capacity for the demo until this is fixed. The approval and PDF were verified independently of the accuracy of the wait estimate. [Site update](../../backend/src/services/opsService.ts) · [Capacity calculation](../../backend/src/engine/risk.ts)

## Forecast model vs previous-season baseline

After setup and a fresh seed, run:

~~~bash
curl -fsS http://127.0.0.1:3001/api/forecast
~~~

The response exposes `modelMae` and `baselineMae` for each seeded region. Seed `20260601` generates 24 weekly labels per region. The regression fits the first 16 and evaluates weeks 17–24. The baseline uses the previous-season tonnage for the same week. Tonnage is generated partly from NDVI, which favors this test of the NDVI relationship. The average is an equal-weight mean of the four reported regional MAEs.

| Region | Held-out weeks | Previous-season MAE, t | NDVI regression MAE, t |
| --- | ---: | ---: | ---: |
| Batna | 8 | 47.63 | 17.09 |
| Oran | 8 | 29.59 | 11.66 |
| El Oued | 8 | 34.74 | 9.66 |
| Ain Defla | 8 | 21.72 | 14.15 |
| Mean | 32 total | **33.42** | **13.14** |

Radar’s chart and percentages come from frontend constants even in backend mode. The API comparison above reports MAE in tonnes. Its result applies to the generated data and provides no measurement of field forecast accuracy. The text-draft extraction check in the unit suite is a rules-based smoke test. It cannot substantiate an LLM or language accuracy claim. [Forecast generator](../../backend/src/engine/forecast.ts) · [Radar mapper](../../frontend/src/api/backendMapper.ts)

## Receiving benchmark diagnostic

~~~bash
curl -fsS 'http://127.0.0.1:3001/api/benchmark?seeds=50&seed=20260601'
~~~

The engine ran 50 seeds, with 16 receiving loads and 30 storage batches per replication. The receiving output contains a 2% non-win share for the reported cost comparison. The FCFS side queues all generated loads, while GateFlow can recommend alternatives. GateFlow’s waiting-time metric assigns those alternatives 0.5 h, and its engine lost-tonnes value divides estimated mixed action costs by crop price. The storage engine’s contamination count is set to zero in the benchmark. Use these outputs to check reproducibility and diagnose the simulation. Exclude wait savings, tonnes saved, contamination and ROI claims from the pitch. [Benchmark calculation](../../backend/src/engine/benchmark.ts)
