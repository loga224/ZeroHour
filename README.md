# ZeroHour — Experimental Incident Recovery Intelligence

> **Recover faster. Prove it's safer.**

ZeroHour is an incident-recovery laboratory. It runs a **real Flagsmith Experimentation A/B test** to compare two recovery algorithms, *aggressive* and *conservative*, on reproducible, simulated service failures. The goal is evidence about which one is safer *before* you trust either in production.

Built for **WeMakeDevs × Flagsmith "Toggle Wars"**, Track 01: *Test Something Real*.

> ⚠️ ZeroHour is a **simulation and decision-support tool**. It never touches real infrastructure, and its results depend on the simulation model.

---

## Contents
- [The problem](#the-problem)
- [What ZeroHour does](#what-zerohour-does)
- [Architecture](#architecture)
- [How Flagsmith is used](#how-flagsmith-is-used)
- [The experiment (ZH-001)](#the-experiment-zh-001)
- [Simulation methodology](#simulation-methodology)
- [Setup](#setup)
- [Running the experiment](#running-the-experiment)
- [Testing](#testing)
- [Deployment (Vercel)](#deployment-vercel)
- [Results](#results)
- [Limitations](#limitations) · [Future work](#future-work)

## The problem

When a critical service fails, on-call engineers face a trade-off:

- **Aggressive recovery** restarts everything at once. Downtime is shorter, but services can come up before their dependencies and cascade.
- **Conservative recovery** recovers in dependency order and validates each step. It is steadier, but validation and sequencing cost time.

Teams usually choose by intuition. ZeroHour replaces that with a controlled, randomized, reproducible experiment.

## What ZeroHour does

| Page | What you get |
|---|---|
| **Overview** | System summary, experiment status, live dependency map, recent trials |
| **Incident Lab** | Your Flagsmith-assigned variant; one *official* trial per visitor; *Explore* mode; animated recovery in virtual time; timeline; **counterfactual replay** |
| **Experiment Center** | Hypothesis, metric definition, allocation, official run history, a local Web-Worker model diagnostic |
| **Results & Intelligence** | Variant comparison, Wilson/Newcombe intervals, guardrail, duration distribution, scenario breakdown, the official Flagsmith snapshot, CSV/JSON export |
| **Activity & Diagnostics** | Exposure/event delivery, dedupe counts, exclusions with reasons, configuration checks, session log |
| **Methodology** | Model, algorithms, metrics, assumptions, limitations |

## Architecture

```mermaid
flowchart LR
  subgraph Local["Developer machine (CLI only)"]
    R["scripts/run-experiment.ts<br/>bounded concurrency · rate limit · retries · cancel"]
    S["scripts/setup-flagsmith.ts<br/>(official Flagsmith CLI)"]
    F["scripts/fetch-results.ts"]
  end
  subgraph Core["src/sim — pure TypeScript"]
    G["generateScenario(seed, index)"] --> E["Discrete-event engine<br/>virtual clock"]
    E --> A["AggressiveRun"]
    E --> C["ConservativeRun"]
  end
  FS[("Flagsmith Cloud<br/>flag · exposures · events<br/>warehouse · Bayesian results")]
  R -- "getExperimentFlag(identity)" --> FS
  R -- "trackEvent (≤1 per identity/event)" --> FS
  R --> Core
  S --> FS
  F --> FS
  R --> D[("data/runs/*.json<br/>trial-level records (committed)")]
  F --> D2[("data/flagsmith-results.json")]
  D --> UI["React SPA (Vite) on Vercel"]
  D2 --> UI
  UI -- "visitor trial: getExperimentFlag + trackEvent" --> FS
  UI --> Core
```

- **Zero-cost persistence.** Official run records are JSON files committed to the repo and bundled into the static site. There is no database and no serverless write path.
- **No secrets in the browser.** The bundle contains only the *client-side* environment key, which is public by design. Batch runs and admin actions are CLI-only.

More detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## How Flagsmith is used

Flagsmith decides which algorithm every experimental unit runs. Without it there is no assignment, no exposure record and no result.

| Step | Code | Flagsmith API |
|---|---|---|
| Flag | `recovery_strategy`: value `aggressive` = **control**, variation key `conservative` = **treatment** | `flagsmith feature create` / `feature variant add --key` |
| Metrics | `recovery_success_under_120s` (primary, occurrence ↑), `secondary_failure_occurred` (guardrail ↓) | `experiment-metrics` API |
| Experiment | 100% rollout, 50/50 split | `experiments` API + `/start/` |
| Assignment + exposure | [`src/experiment/runner.ts`](src/experiment/runner.ts) | `@flagsmith/nodejs` `getExperimentFlag(flag, identity)` |
| Outcomes | success only on safe recovery; ≤1 per identity | `trackEvent(name, { identifier, value, metadata })` |
| Flush | end of run | `close()` |
| Visitor trial | [`src/experiment/flagsmithBrowser.ts`](src/experiment/flagsmithBrowser.ts) | `@flagsmith/flagsmith` `getAllFlags()` (no exposure), then `getExperimentFlag()` + `trackEvent` + `flushEvents()` |
| Analysis | [`scripts/fetch-results.ts`](scripts/fetch-results.ts) | `results/refresh/` + `results/` |

This follows Flagsmith's [*Set up with a coding agent*](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent) guide.

## The experiment (ZH-001)

- **Question.** Which recovery strategy achieves the highest *safe recovery rate* within a 120-second simulated recovery objective?
- **H₀.** There is no meaningful difference in the primary success rate between the two strategies under the modeled incident distribution.
- **H₁.** The strategies produce different primary success rates under the modeled incident distribution.
- **Unit.** One anonymous identity = one incident = one outcome.
- **Primary metric `recovery_success_under_120s`.** A unit converts only if all of these hold:
  - all affected services are restored
  - health checks pass
  - no unresolved secondary failures remain
  - virtual duration ≤ 120 s (inclusive)

  Failures send no success event. The denominator is exposures.
- **Guardrail `secondary_failure_occurred`.** This was pre-registered. The treatment fails the guardrail if its secondary-failure rate is higher than control's and the 95% CI of the difference lies entirely above +5 pp.
- **Secondary metrics (app-side).** Mean, median and p90 TTR; overall success; retries; scenario breakdown.

Full write-up: [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Simulation methodology

- **Services.** Five services in a directed dependency graph: Gateway → {Auth, Payment}, Auth → {Database, Cache}, Payment → Database.
- **Scenarios.** Four families:
  - A: gateway failure
  - B: database outage
  - C: auth failure
  - D: payment failure

  Each is drawn from `(seed, index)` only, *before* assignment. The variant is never an input.
- **Common random numbers.** Every random draw (durations, restart failures, premature-activation crashes, health checks) is pre-sampled per (service, attempt). Both algorithms consume the same draws, so a counterfactual replay isolates the algorithm.
- **Engine.** A discrete-event priority queue on a **virtual clock**. A trial runs in under a millisecond, and the UI plays it back at 5–40×.
- **Frozen model.** The parameters are frozen as `zh-sim-1.0.0` in [`src/sim/config.ts`](src/sim/config.ts) before data collection.

## Setup

Requirements: Node 20+ (tested on Node 24) and npm. The project runs fine on a 4 GB laptop.

```bash
git clone <this repo> && cd zerohour
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev               # http://localhost:5173
```

The app works without Flagsmith in **local simulation mode**. Explore runs are clearly labelled and excluded from results.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_FLAGSMITH_ENVIRONMENT_KEY` | browser + Vercel | Client-side environment key (public) |
| `VITE_FLAGSMITH_EXPERIMENT_URL` | browser (optional) | Link to the experiment in the Flagsmith dashboard |
| `VITE_GITHUB_URL` | browser (optional) | Repo link on the Methodology page |
| `FLAGSMITH_SERVER_KEY` | local only | Server-side key for the runner (`ser.…`) |
| `FLAGSMITH_ENVIRONMENT_KEY` | local only | Client key; the CLI and admin API address environments by it |
| `FLAGSMITH_EXPERIMENT_ID` | local only | Printed by `setup:flagsmith` |

Admin calls use your `npx flagsmith login` session. No admin token is stored in the repo.

## Running the experiment

```bash
npx flagsmith login                 # browser sign-in (one-time)
npx flagsmith init                  # choose project + environment
# In Flagsmith: Environment Settings → Warehouse → Flagsmith → Enable
npm run setup:flagsmith -- --start  # flag, variation, metrics, experiment; then start
npm run verify:flagsmith            # 10-trial smoke run: prints assigned variants
npm run experiment -- --n 500 --seed 20261127 --yes
npm run results:fetch               # snapshot official results (refresh ≤ 1 / 5 min)
git add data/ && git commit -m "ZH-001 results" && git push   # redeploys the site
```

Allowed sample sizes are 10, 50, 100, 250, 500 and 1000. Batches over 100 require `--yes`. Ctrl-C cancels safely: in-flight trials finish, events flush and a partial run file is written.

## Testing

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run calibrate   # paired model sanity sweep (diagnostic only, no Flagsmith calls)
```

There are 45 Vitest tests. They cover:
- deterministic scenarios
- virtual-clock ordering
- concurrent vs dependency-aware scheduling
- the 120 s inclusive boundary
- unresolved secondary failures
- escalation after retry exhaustion
- variant parsing (invalid / default / mismatched)
- identity persistence
- dedupe of duplicate submissions
- network retry and failure
- batch cancellation and flush failure
- Wilson and Newcombe intervals against published values
- empty and insufficient data
- CSV formula-injection safety
- UI smoke tests for all six pages, including an Explore run and a counterfactual replay

## Deployment (Vercel)

1. Push the repo to GitHub (public).
2. On vercel.com → **Add New Project** → import the repo. The framework is detected as Vite; [`vercel.json`](vercel.json) sets the build, SPA rewrites and security headers.
3. Add the environment variable `VITE_FLAGSMITH_ENVIRONMENT_KEY` (and optionally `VITE_FLAGSMITH_EXPERIMENT_URL` and `VITE_GITHUB_URL`).
4. Deploy. Every `git push` (for example, new run files) redeploys automatically.

## Results

**Status: no official runs have been collected yet.** This section will be filled in from `data/runs/*.json` and `data/flagsmith-results.json` once the experiment has run. It will not contain any invented numbers.

## Limitations

- All incidents are synthetic. Conclusions depend on the model's structure and parameter ranges and do **not** prove real-world effectiveness.
- The model was sanity-checked with a paired sweep before freezing (see METHODOLOGY). Other plausible parameters could change the answer.
- Five services and four scenario families simplify real systems. Per-scenario cells are exploratory and not separately powered.
- Visitor trials (one per browser identity) add real units, but they are a small fraction of the synthetic cohort.

## Future work

- Plug in real incident postmortems to fit scenario parameters.
- More strategies (canary restart, circuit-breaker-first) as extra flag variations.
- Segment-targeted experiments by severity.
- Export a recovery playbook from the winning variant.

## License

MIT. See [LICENSE](LICENSE).
