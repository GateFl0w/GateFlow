# GateFlow frontend

The React/Vite app uses Tailwind for layout, Zustand for local state, i18next for English, French, and Arabic, and Leaflet for the wilaya-level cold-room map.

Follow the [root README](../README.md#run-locally) for the demo and its PostgreSQL-backed setup. From this directory, use `npm test` for the frontend unit suite and `npm run build` for the TypeScript and Vite production build.

| API mode | Behavior |
| --- | --- |
| `backend` | Uses the Express API and reports API errors. Use for the judge demo. |
| `mock` | Runs the client-side simulation and stores demo state locally. |
| `auto` | Probes health and crop profiles, then selects backend or mock for the session. |

The Vite dev proxy forwards `/api` to port 3001. Set `VITE_API_URL` for a different origin. Antigravity assisted with frontend scaffolding, the TypeScript engine, UI, localization, and tests. See [project disclosures](../README.md#disclosures).
