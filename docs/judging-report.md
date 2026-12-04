# Final report and implementation plan

**GateFlow · Kodikos 3.0 · Agronomy & Cold-Chain Operations**

## Verdict

GateFlow has a working decision and traceability path. In a fresh export, both installs and builds passed, 39 tests passed, and Chromium exercised approval against PostgreSQL and reopened the saved passport. The strongest walkthrough follows one receiving lot through a human decision and PDF. The biggest remaining scoring risks are an incorrect breakdown calculation, missing public artifacts, and absent field evidence for the buying metric. [Technical evidence](evidence/technical-results.md)

**Estimated before the documentation fixes:** **12.5/25 Product & Engineering** and **about 4.6 Feasibility points**. **Realistic with the priority fixes and public artifacts:** **18.8–20.3/25** and **about 6.9 Feasibility points**. These estimates use equal weights of 6.25 for each Product & Engineering line and 55 ÷ 6 for each Business line as a planning proxy. The published PDF gives the block totals and five scoring bands. Per-line weights and the full judges’ guide are **[NEEDS INPUT]**. A missing required artifact caps its line at 50%. [Hackathon Problematic, printed pp. 5–7]

| Line | Current band and proxy points | What evidence gets it closer to Strong |
| --- | ---: | --- |
| **P1 Working Prototype** | Partial · 3.13/6.25 | Live seeded Receiving → approval → saved passport PDF. Have a judge follow the new README from a fresh database. Fix double downtime or run at nominal capacity. Public fallback recording is still needed. |
| **P2 Code Quality & Stack** | Partial · 3.13/6.25 | Publish the accurate README and placeholder-only env template to public main. Use the existing modular API, engine and UI. Explain the role switcher, synthetic-only deployment and two API modes. Attach the check results. |
| **P3 UX & Userflow** | Partial · 3.13/6.25 | Link a Figma flow for the receiving manager that matches **select lot → inspect options → Approve or Change → View passport**. A Mermaid diagram is ready for handoff. |
| **P4 UI & Responsiveness** | Partial · 3.13/6.25 | Link the clickable Figma flow from queue to passport and show the same journey at desktop and phone widths. Chromium’s 390 px check covers the board, approval control and page width. Add a tap-through of the modal and PDF in the recording. |
| **Feasibility: Lean + Legal** | Partial · ~4.6/9.17 | Transfer the stack and one-page legal map from the Technical Document into the Evidence Pack. Identify the demo host/region and the controller responsible for field validation. Keep the pilot local and synthetic until access and data-handling review is complete. |

### AI and scalability

- **AI proof is partial.** The actual backend regression scored 13.14 t MAE against 33.42 t for a previous-season baseline over 32 labeled synthetic holdouts. The generator builds tonnage partly from NDVI. The comparison demonstrates the model and evaluation path. Evidence of necessity on independent data remains limited. Use the API output and disclose the limitation. Treat the live Receiving workflow as rule-based decision support and keep the WhatsApp parser described as rules. [Evaluation](evidence/technical-results.md#forecast-model-vs-previous-season-baseline) · Hackathon Problematic, printed p. 8.
- **Scalability is a design argument.** The capacity, compatibility, costs, and decision logic are portable. Wilayas, languages, DZD, and compliance are local. The current system is single-operator. Show this separation in the Technical Document and defer payments, multi-tenancy, and country-specific production deployment. Hackathon Problematic, printed p. 9.
- **Product risk.** Receipt of a human decision and generation of a PDF give the prototype a concrete action. A WhatsApp draft parser has no live LLM, and the Radar display and benchmark have limits that must be visible in a live pitch. Removed claims include preset forecast percentages, inferred lost tonnes, and simulated wait/ROI as field outcomes. [Technical limits](technical-document.md#11-limitations-and-risks) · Hackathon Problematic, printed pp. 7 and 12.

## Priority gaps

Estimates concern overlapping lines. Use the cheapest route that produces verifiable evidence.

| Priority | Gap | Points at risk | Exact fix | Effort | Owner |
| --- | --- | --- | --- | --- | --- |
| P0 | Database credential previously committed | Release integrity | Replace the committed example with the sanitized working copy. Have the database owner revoke or rotate the earlier credential and test locally with a dedicated database. | 5–10 min | DB owner + me |
| P0 | Buyer/metric evidence absent from the available files | Business Evidence and integrity, exact weight unknown | Add the signed gate form, one measured baseline and target, and at least 3 real, consent-cleared conversations. Keep personally identifying contact data in the approved evidence channel. Remove unsupported field claims. | 10–20 min if evidence exists | Business teammate |
| P0 | Required crop fixture deleted in the working tree | P1 reproducibility | Keep the tracked `backend/data/crops.json` in main. If the deletion was accidental, restore it from `HEAD`. Check the file before running the destructive seed command. | 2 min | Me |
| P0 | Core demo and public repo artifacts | Up to ~3.1 each on P1 and P2 from the current band | Publish the new README and replay the tested Receiving → PDF flow in forced backend mode. Record and link the fallback. | 25–40 min | Me + demo presenter |
| P1 | One breakdown counted twice | P1, overlaps the preceding row | Use one downtime source in the live calculations. Until the check passes, demo at nominal capacity. | 20–35 min | Me |
| P1 | Missing Figma flow and clickable prototype | Up to ~3.1 each on P3 and P4 | Sync the existing Figma with the actual Receiving → approval → passport flow. Link it and show the mobile approval path. | 20–30 min | Design teammate |
| P1 | Legal map missing from the formal pack | Up to ~4.6 Feasibility | Add the one-page stack/legal section, verify hosting with the owner, and record the real-data pilot conditions. | 10–15 min | Me + business teammate |
| P1 | Radar evidence panel uses preset figures | AI proof and credibility, no separately published point weight | Show computed API MAE and the evidence table. If time permits, hide the preset panel in the judge path and link the evidence. | 5–15 min | Me |
| P2 | Repo clutter and provenance | P2 and integrity | Keep explicit schema commands and stage the small set of submission files. Confirm old code and tool disclosures. | 10–15 min | Me + code authors |

### Cut list

- Cut Radar’s preset percentages, benchmark wait/loss/contamination claims, and any field savings or uncited regulatory claim from slides and narration.
- Cut optional OCR/LLM integration, billing, custom authentication, sensor/control features, and a full simulation rewrite from the sprint plan.
- Cut secondary map, Radar, and Allocator navigation from the timed demo. Keep those working features available for Q&A. The forecast evidence segment uses the live API and the generated table.
- Keep the root README as the only setup walkthrough. Shorten or remove duplicate instructions, old FastAPI/SQLite plans, and speculative AI claims. The checked-out README now reflects that change.

## How to implement before the freeze

The formal freeze is **Saturday 5 December 2026, 08:00 Algeria time**. This plan allocates roughly two hours of technical work and uses parallel teammate handoffs.

| Elapsed | Files, commands and changes | Done when |
| --- | --- | --- |
| **0–10 min** | Ask the database owner to rotate/revoke the old credential. Check `backend/.env.example` for placeholders and stage that file explicitly with the documentation. Run `git status --short` and `test -s backend/data/crops.json`. Restore the tracked fixture if its deletion was accidental. Hand the measured KPI, Figma, and recording link requests to their owners. | The owner confirms rotation, the staged example contains safe values, and each missing link has an owner. |
| **10–35 min** | Follow [README](../README.md#run-locally) in a clean copy with a dedicated PostgreSQL database. Use `VITE_API_MODE=backend`. Run `curl -fsS http://127.0.0.1:3001/api/health`. Approve one queue card at nominal capacity, reopen its passport, and check the PDF. Test the 390 px path. | A second person can launch and repeat the core path. The approval is persisted, and the PDF opens from the live route. Portal or layout failures are recorded. |
| **35–60 min** | If room remains before recording, fix `backend/src/services/receivingService.ts` and `backend/src/services/decisionService.ts` to use a single live downtime factor. The site column already represents the downtime event recorded by `updateSite`. Retain the events for history, and retain independent factors in the synthetic simulator. Run backend tests and replay the button and recovery against a fresh seed. | One Report line breakdown on the 14 t/h seed line yields 8.4 t/h at 40%, and Line restored yields 14 t/h. If that check is pending, keep the nominal-capacity script. |
| **60–75 min** | Re-run `curl -fsS http://127.0.0.1:3001/api/forecast` on a fresh seed. Compare `baselineMae` and `modelMae` for four regions and check [the evidence table](evidence/technical-results.md). Remove preset numbers from slides. For the optional UI cut, omit the preset evaluation panel in `frontend/src/features/radar/RadarPage.tsx` and link the evidence. | The table reads 32 synthetic holdouts, 33.42 t baseline, 13.14 t regression, with MAE units and generator limitation. The pitch shows no percent-based placeholder score. |
| **75–100 min** | Design teammate syncs Figma using the [sequence diagram](technical-document.md#5-end-to-end-walkthrough). Record [the 4-minute script](demo.md) and upload the MP4. Add Figma, demo, deck, and pack links to `README.md` and the submission form. Transfer the verified technical and legal sections to the pack. | Figma goes from queue to passport, the MP4 plays offline, and each public link works in a signed-out window. |
| **100–120 min** | Confirm legal/AI provenance with owners, fill **[NEEDS INPUT]** from evidence, and run `git diff --check`. Stage `README.md`, `backend/README.md`, `backend/.env.example`, `frontend/README.md`, `docs/technical-document.md`, `docs/technical-document.pdf`, `docs/demo.md` and `docs/evidence/technical-results.md`. Inspect `git diff --cached --stat` and `git diff --cached --name-only`. Stage any verified runtime fix separately. | A reviewed commit is on public main before the cutoff. The reference clone, local env files, and incidental reports are absent from the staged file list. |

### Freeze checklist

- [ ] Confirm a signed-out judge can open the repository on main and find setup, demo recording, Figma, pitch deck, Technical Document and evidence.
- [ ] Confirm the formal one-page-per-line Product Summary & Evidence Pack, Business Document, and two-page Marketing Document are linked in the submission. Keep consent-cleared evidence accessible to judges through the approved channel.
- [ ] Run the demo from the exact main revision being submitted. Save its commit SHA and keep the local MP4 and PDF ready.
- [ ] Publish main and finalize the Figma artifact before **08:00 Algeria time**. After the freeze use a separate branch or design copy for improvements. The formal rules allow pitch deck edits after the cutoff. Hackathon Problematic, printed pp. 3 and 14.

## Reference repo and recommended layout

| Reuse as a format | Add for this project | Ignore or remove |
| --- | --- | --- |
| Quick start, sequence diagram, evidence commands, generated result table, legal map, and short disclosures. | Browser setup plus forced backend mode, local simulation distinction, 390 px check, OpenStreetMap data boundary, current forecast limitations, Figma and Drive placeholders. | The reference’s routes, commit history, schema migrations, workspace split, ranking policy numbers and terminal recording. Its tests, loss figures and extraction scores belong to the separate backend. |
| One source link per claim and explicit reproducibility inputs. | Show the complete intake decision and passport from current PostgreSQL state. Include a real legal owner, a benchmark caveat, and the active schema path. | The old FastAPI plan, SQLite docs and speculative LLM/OCR text. Keep `backend/prisma/schema.prisma` as the documented schema. Remove the duplicate root backend schema and tracked sample PDF only after verifying their consumers, or defer both. |

[Reference README](https://github.com/GateFl0w/server/blob/826c658/README.md) · [Reference legal map](https://github.com/GateFl0w/server/blob/826c658/docs/legal-map.md) · [Reference evidence format](https://github.com/GateFl0w/server/blob/826c658/docs/evidence/extraction-eval.md)

~~~text
README.md
frontend/
  src/{app,api,features,components,engine,data,i18n}/
backend/
  src/{routes,controllers,services,engine,validators}/
  prisma/{schema.prisma,seed.ts}
  data/
  tests/
docs/
  technical-document.{md,pdf}
  demo.md
  evidence/technical-results.md
~~~

Keep `reference-server/` and the local source PDFs outside the staged submission. Use the reference as a documentation template. A comparison found zero identical full source files. Confirmation of adapted snippets, boilerplate, and timing of earlier core code remains required. The Code and Logistics rules require disclosure of prior code and coding assistants. [Hackathon Problematic, printed p. 12]

## Submission reconciliation and items still needed

| Item | Where required | Status and owner |
| --- | --- | --- |
| Public main + meaningful README | PDF and Discord | README ready locally. **[NEEDS INPUT]** Release owner to publish and verify anonymous access. |
| Figma journey + clickable prototype + brand materials | PDF and Discord | **[NEEDS INPUT]** Design teammate to publish, verify and freeze. |
| Five-minute pitch deck | PDF and Discord | **[NEEDS INPUT]** Pitch owner to link and use the verified demo and evidence. |
| Product Summary & Evidence Pack | PDF | **[NEEDS INPUT]** Business teammate to combine signed Problem Form/log, offer/pricing, market/alternatives, GTM evidence, business model, lean/legal, positioning/audience test, AI results, mentor log and promo links. |
| Business and two-page Marketing Documents | Discord | **[NEEDS INPUT]** Respective teammates to supply and link. Include the PDF’s combined pack separately. |
| Technical Document | Discord | [PDF ready](technical-document.pdf) and [Markdown source](technical-document.md). Publish as a public GitHub or Drive link. |
| Live demo and recorded backup | PDF P1 and fallback, Discord Drive/README | Live path exercised locally. **[NEEDS INPUT]** Presenter to record, upload and verify public playback. |
| Named buyer/payer, measured cost and one baseline → target | PDF gate and evidence | **[NEEDS INPUT]** Business teammate to share signed evidence with permission. The tomato processing study provides industry context. Use the named buyer’s records or consent-cleared conversations for customer validation. |
| Hosting, ANPDP review, tools, provenance and credential rotation | PDF legal and rules | **[NEEDS INPUT]** DB owner to confirm rotation/hosting, business owner to confirm deployment review, and code authors to confirm full AI tool and reuse disclosures. |

Evidence penalties include loss of evidence points plus five points for unverifiable or exaggerated claims, zero Problem & Customer Evidence plus fifteen points for invented material, and disqualification for deliberate or repeated fraud. Use the pool’s example only for the form’s structure. [Hackathon Problematic, printed pp. 8, 12 and 14] · [Pools & Problem Form, PDF pp. 4 and 7]

## Top three actions now

1. Confirm credential rotation, keep the crop fixture on main, and publish the technical README and document before the freeze.
2. Record the verified Receiving → approval → passport loop, then show the generated forecast MAE from the live API.
3. Get the Figma, recorded demo, and signed buyer evidence links into the README and submission form.
