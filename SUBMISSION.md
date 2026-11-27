# ZeroHour — Hackathon Submission

**Project:** ZeroHour — Experimental Incident Recovery Intelligence
**Hackathon:** WeMakeDevs × Flagsmith "Toggle Wars"
**Track:** 01 — Test Something Real
**Repository:** https://github.com/loga224/ZeroHour
**Live demo:** https://zerohour-ochre.vercel.app
**Demo video:** _add the upload link (local file: `submission-assets/ZeroHour_Demo_Final.mp4`, 2:37)_

## Short description

ZeroHour runs a real Flagsmith A/B experiment on incident-recovery algorithms. Simulated outages hit a five-service dependency graph, and Flagsmith assigns each incident either an *aggressive* or a *conservative* recovery algorithm. Exposures and outcomes flow into Flagsmith Experimentation, which tells us which strategy recovers safely within a 120-second objective more often.

## Problem

When production breaks, engineers have to choose between rapid parallel recovery and cautious dependency-aware recovery. The fast option can cascade; the safe option can blow the recovery objective. Most teams make this choice on intuition, because running a controlled experiment during a real outage isn't an option.

## Solution

ZeroHour is a laboratory for that decision:
- reproducible incident scenarios on a virtual dependency graph, run in a discrete-event simulator
- two genuinely different recovery algorithms
- randomized assignment, exposure tracking and outcome events, all through Flagsmith Experimentation
- an analysis that refuses to declare a winner without evidence

## Integrity (why the result can be trusted as an experiment)

- **Pre-registered and enforced in code.** N = 500, seed 20261127, outcome, exclusions and analysis are all fixed in advance ([docs/PREREGISTRATION.md](docs/PREREGISTRATION.md)).
- **Contamination isolation.** The official cohort runs in its own Flagsmith environment. The public site and smoke tests use a demo environment.
- **Honest about the model.** The sensitivity analysis ([docs/SENSITIVITY.md](docs/SENSITIVITY.md)) shows that the modeled crash-on-early-start mechanism largely sets the direction of the result. We present the experiment as an evaluation of the model, not of real infrastructure.

## Innovation

- **Common random numbers.** Both algorithms consume identical pre-sampled random draws, so a **counterfactual replay** of any incident isolates the effect of the algorithm. It is shown in the UI and never sent to Flagsmith.
- **Pre-registered integrity.** The scenario is generated before assignment, the model is frozen and versioned, there is an idempotency ledger, and exclusions are recorded with reasons. A paired sanity sweep was published before data collection.
- **Visitors are real units.** Every browser identity can contribute exactly one official trial. The scenario comes from the identity, never from the variant.

## Why Flagsmith is essential (not optional)

The `recovery_strategy` multivariate flag *is* the experiment.
- Flagsmith's deterministic bucketing decides which algorithm each unit runs. ZeroHour has no assignment logic of its own.
- `getExperimentFlag` records the exposure at the moment the strategy is used.
- `trackEvent` sends the conversion, `recovery_success_under_120s`, and the guardrail event.
- Flagsmith's warehouse and Bayesian engine produce the official result.

Remove Flagsmith and ZeroHour can only run local diagnostics. It cannot produce an experimental result.

## Experiment design

- **Hypothesis.** H₀: no difference in the safe-recovery rate. H₁: the rates differ.
- **Variants.** `aggressive` (control, the flag value) vs `conservative` (variation key), 50/50, 100% rollout.
- **Primary metric.** `recovery_success_under_120s`, an occurrence metric.
- **Guardrail.** Secondary-failure rate (event `secondary_failure_occurred`), with a +5 pp rule fixed in advance. It is analysed app-side, because the Flagsmith API value for a "decrease" metric is undocumented.
- **Unit.** One anonymous identity = one incident. The synthetic cohort comes from `npm run experiment`.

See [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Actual experiment results

Pre-registered official cohort: 500 units, seed 20261127, Flagsmith Production experiment #1017, run `r20261127064411-20261127`, no deviations or exclusions.

| Variation | Exposed | Safe ≤120 s | Rate |
|---|---|---|---|
| aggressive (control) | 251 | 192 | 76.5% |
| conservative | 249 | 233 | 93.6% |

- **Flagsmith:** relative lift +22.3% (95% credible interval +13.0% to +31.6%); chance to beat control 99.9999%.
- **App-side:** +17.1 pp (Newcombe 95% CI +11.0 to +23.2 pp).
- **Guardrail not breached.** Secondary failures were 53.8% vs 19.3%.
- **Aggressive is faster when it works:** median 31.6 s vs 47.4 s.
- **Reconciled exactly.** Flagsmith's counts and lift match the local trial records, and the warehouse received all 1,608 events sent.

**Interpretation.** Within the frozen model, conservative recovery is safer, at the cost of speed. This is a randomized evaluation of the model, not proof about real infrastructure. The sensitivity analysis shows the direction depends mainly on the modeled early-start crash risk. Full write-up: [docs/RESULTS.md](docs/RESULTS.md).

## Technical architecture

- **Frontend.** React 18, Vite, TypeScript (strict), Tailwind and Recharts, deployed as a static site on Vercel.
- **Simulation.** A pure TypeScript engine shared between the browser and the Node runner.
- **Flagsmith.** `@flagsmith/nodejs` 9.5 (runner), `@flagsmith/flagsmith` 12.6 (browser) and the official Flagsmith CLI v2 (setup and results).
- **Persistence.** Committed JSON run records, so there's no database and no cost.
- **Tests.** 55 Vitest tests, plus a real-browser QA suite (65 checks, 3 viewports, screenshots).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Limitations

- Results depend on the simulation model and do not prove real-world effectiveness.
- The parameter ranges are plausible but synthetic.
- Per-scenario findings are exploratory.

## Future potential

- Calibrate scenarios from real postmortems.
- Add more strategies as flag variations.
- Use segment-targeted experiments by service tier.
- Promote the winning strategy into a runbook through the same flag.
