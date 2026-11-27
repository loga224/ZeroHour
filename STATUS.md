# Development Status

_Last updated: 2026-11-27_

| Area | Status | Notes |
|---|---|---|
| Simulation engine, scenarios, both strategies | **VERIFIED** | Unit tests; paired sweep `zh-sim-1.0.0` |
| Primary metric / outcome evaluation | **VERIFIED** | Boundary tests incl. exactly 120 s |
| Analytics (Wilson, Newcombe, SRM, scenarios) | **VERIFIED** | Checked against published values |
| Runner logic (retries, dedupe, cancel, flush failure) | **VERIFIED** | Tested with a fake SDK client |
| Frontend (6 pages), playback, counterfactual, worker diagnostic | **VERIFIED (automated smoke)** | RTL smoke tests; a manual visual check in the browser is still recommended |
| Production build | **VERIFIED** | `npm run build` |
| Flagsmith Node runner (`getExperimentFlag`, `trackEvent`, `close`) | **IMPLEMENTED BUT NOT VERIFIED** | Uses the documented SDK methods; needs credentials |
| Browser visitor trial | **IMPLEMENTED BUT NOT VERIFIED** | Needs `VITE_FLAGSMITH_ENVIRONMENT_KEY` + a running experiment |
| Flagsmith setup via CLI (flag, variation, metrics, experiment) | **BLOCKED BY EXTERNAL CONFIGURATION** | Needs a Flagsmith account, `flagsmith login`, and the warehouse enabled |
| Official experiment data | **BLOCKED BY EXTERNAL CONFIGURATION** | Depends on the row above |
| Official results snapshot | **BLOCKED BY EXTERNAL CONFIGURATION** | `npm run results:fetch` |
| GitHub repo / Vercel deployment | **BLOCKED BY EXTERNAL CONFIGURATION** | Needs the developer's accounts |
| Demo video | **NOT IMPLEMENTED** | Developer records it using DEMO_SCRIPT.md |

## Unresolved questions

- Flagsmith docs don't say whether the managed warehouse is available on the free plan. Check this when enabling it.
- The API spelling of `expected_direction` for the guardrail ("decrease") is not documented. The setup script falls back to the primary metric only, and the guardrail is then computed app-side.
