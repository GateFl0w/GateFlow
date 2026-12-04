# GateFlow judge walkthrough

**Runtime** · 4 minutes. Use the [README setup](../README.md#run-locally), a freshly seeded PostgreSQL database, and `VITE_API_MODE=backend`. Open Receiving and a second tab with `http://127.0.0.1:3001/api/forecast`. Keep the app’s synthetic badge visible. Use the board at nominal capacity until the [breakdown calculation](evidence/technical-results.md#one-synthetic-lot-through-the-live-path) has been corrected and retested.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:35 | Receiving Board and a queued lot | “A receiving manager must choose what to do with each lot when the queue builds. GateFlow evaluates that decision for one lot at a time. These are synthetic loads and assumed costs.” Insert the field baseline and target only after the gate evidence supports them. |
| 0:35–1:40 | Select a queued card and inspect **Options** | “Here are the estimated wait, risk and feasible actions for this lot. The cheapest feasible action is a recommendation. The manager can confirm it or choose another allowed action.” |
| 1:40–2:35 | Click **Approve**. If a diversion needs a separate confirmation, use a different seeded lot for the main path. Open **View passport**, download the PDF, and reopen the detail URL. | “The operator approves the action. GateFlow stores the decision and generates an unsigned traceability record with lot details and planning times.” |
| 2:35–3:30 | Refresh the live forecast API tab. Point to `baselineMae` and `modelMae` for the four seeded regions and show the evidence table. | “On 32 synthetic held-out region-weeks, average error was 33.42 tonnes for last season and 13.14 tonnes for NDVI regression. The synthetic generator links tonnage to NDVI. This demonstrates the comparison and is a reason to test on field data.” |
| 3:30–4:00 | Return to the passport and point to the setup or evidence link. | “At a pilot, the operator still owns every decision. We need the buyer’s measured baseline and site data to validate a business result.” |

Use the [30-second judge check](../README.md#30-second-judge-check) for a reproduction after setup. The forecast errors are the model’s measured result on synthetic labels. The buying metric belongs to the signed Problem Gate.

## Fallback recording checklist

- [ ] Use a trusted local machine, a fresh test database, and synthetic identifiers. Capture Receiving through the PDF before showing the forecast API.
- [ ] Record one continuous run with legible audio and the synthetic badge visible. Show the actual results and avoid customer claims without consent-cleared evidence.
- [ ] Export a local MP4. Play it offline on the presenter’s machine and open the generated PDF. Keep the recording and PDF available beside the live app.
- [ ] Upload the recording to Drive. Give it anonymous viewer access, test it signed out, and add the link to the README and submission form.
- [ ] Rehearse offline. The core loop uses local services and has no dependency on remote maps. Keep the live route open before the pitch.

**Recording link [NEEDS INPUT].** The team must record and publish the current GateFlow app. The reference server’s terminal recording documents that project.
