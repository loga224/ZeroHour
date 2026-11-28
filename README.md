# ZeroHour — Experimental Incident Recovery Intelligence

> **Recover faster. Prove it's safer.**

**Project owner:** Loganathan R ([@loga224](https://github.com/loga224)) · WeMakeDevs × Flagsmith Toggle Wars 2026 · Track 01 — Test Something Real

| 🎬 Demo video (2:37) | 🌐 Live demo | 📦 Source | 📊 Official experiment |
|---|---|---|---|
| https://youtu.be/uEYACNhGpag | https://zerohour-ochre.vercel.app | https://github.com/loga224/ZeroHour | Flagsmith #1017 — [results](docs/RESULTS.md) |

[![ZeroHour demo video](https://img.youtube.com/vi/uEYACNhGpag/hqdefault.jpg)](https://youtu.be/uEYACNhGpag)

**The result in one line.** In 500 pre-registered, Flagsmith-assigned simulated incidents, the share recovered safely within 120 s was:
- **aggressive:** 192/251 = **76.5%**
- **conservative:** 233/249 = **93.6%**

Flagsmith reports a relative lift of +22.3% (95% credible interval +13.0% to +31.6%). Aggressive was still faster when it succeeded. This result holds **within the simulation model**, not for real servers.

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
| Metric | `recovery_success_under_120s` (primary, occurrence ↑). The guardrail event `secondary_failure_occurred` is sent too, but the guardrail is analysed app-side. | `experiment-metrics` API (documented payload only) |
| Experiment | 100% rollout, 50/50 split, in a separate **official** environment | `experiments` API + `/start/` |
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
- **Guardrail `secondary_failure_occurred`.** This was pre-registered and is computed app-side from trial records. The treatment fails the guardrail if its secondary-failure rate is higher than control's and the 95% CI of the difference lies entirely above +5 pp.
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

### Two Flagsmith environments (contamination control)

ZeroHour uses two environments of one Flagsmith project. New projects already have *Development* and *Production*.

| Environment | Used by | Purpose |
|---|---|---|
| **Demo** (Development) | the website + `verify:flagsmith` smoke tests | judges can play; never part of the official result |
| **Official** (Production) | **only** `npm run experiment` | the pre-registered 500-unit cohort |

The runner refuses to start if the two keys are identical, or if the public website key points at the official environment.

### Environment variables

| Variable | Where | Purpose |
|---|---|---|
| `VITE_FLAGSMITH_ENVIRONMENT_KEY` | browser + Vercel | **Demo** environment client-side key (public by design) |
| `VITE_ENABLE_VISITOR_TRIALS` | browser (optional) | `on` lets each visitor run one live trial in the demo experiment; off = read-only |
| `VITE_FLAGSMITH_EXPERIMENT_URL` / `VITE_GITHUB_URL` | browser (optional) | Links shown in the app |
| `FLAGSMITH_DEMO_ENVIRONMENT_KEY` / `FLAGSMITH_DEMO_SERVER_KEY` | local only | Demo environment keys (smoke tests) |
| `FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY` / `FLAGSMITH_OFFICIAL_SERVER_KEY` | local only | Official environment keys |
| `FLAGSMITH_*_EXPERIMENT_ID` | local only | Printed by `setup:flagsmith` |

Admin calls use your `npx flagsmith login` session. No admin token is stored in the repo.

## Running the experiment

```bash
npx flagsmith login                                   # browser sign-in (one-time)
# In Flagsmith, for BOTH environments: Environment Settings → Warehouse → Flagsmith → Enable
npm run setup:flagsmith -- --cohort demo --start      # flag, variation, metric, demo experiment
npm run verify:flagsmith                              # 10-trial smoke run in the DEMO environment
#   success looks like: both "aggressive (variant=control, inExperiment=true)" and
#   "conservative (variant=conservative, inExperiment=true)" lines, flush=flushed
npm run setup:flagsmith -- --cohort official --start  # official experiment
npm run experiment -- --yes                           # pre-registered: 500 units, seed 20261127
npm run results:fetch                                 # official snapshot (refresh ≤ 1 per 5 min)
git add data/ && git commit -m "ZH-001 results" && git push   # redeploys the site
```

- **Pre-registration guard.** The official run follows [docs/PREREGISTRATION.md](docs/PREREGISTRATION.md). It refuses a different N or seed, a second cohort, or uncommitted code unless you pass `--deviation "<reason>"`.
- **Interruptions.** Ctrl-C finishes in-flight trials, flushes events and saves a partial run. Finish it with `npm run experiment -- --resume <runId> --yes`.
- **Delivery check.** If the SDK logs any event-delivery error, the run is marked `failed`, with delivery "unconfirmed".
- **Shared flag.** If Flagsmith won't allow the flag in two active experiments at once, end the demo experiment in the dashboard after the smoke test passes. The website then shows assignment only.

## Testing

```bash
npm run typecheck && npm run lint && npm test && npm run build
npm run qa:browser   # real-browser QA (system Google Chrome): 3 viewports, all pages, workflows, screenshots
npm run calibrate    # paired model sanity sweep (diagnostic only, no Flagsmith calls)
npm run sensitivity  # assumption sensitivity sweep → docs/SENSITIVITY.md (diagnostic only)
```

Browser QA: 65/65 checks passing, with screenshots in [docs/BROWSER_QA.md](docs/BROWSER_QA.md).

There are 55 Vitest tests. They cover:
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
- audit regressions: disabled flag, NaN options, resume, SDK delivery errors, cohort-isolation guards, extreme seeds

## Deployment (Vercel)

1. Push the repo to GitHub (public).
2. On vercel.com → **Add New Project** → import the repo. The framework is detected as Vite; [`vercel.json`](vercel.json) sets the build, SPA rewrites and security headers.
3. Add the environment variable `VITE_FLAGSMITH_ENVIRONMENT_KEY` = the **demo** environment's client-side key. Optionally add `VITE_ENABLE_VISITOR_TRIALS=on`, `VITE_FLAGSMITH_EXPERIMENT_URL` and `VITE_GITHUB_URL`. **Never** put a server key or the official environment's key here.
4. Deploy. Every `git push` (for example, new run files) redeploys automatically.

## Results

**Official cohort collected 2026-11-27.** This was the pre-registered run `r20261127064411-20261127`: 500 units, seed 20261127, commit `347a8e8c`, with no deviation. It ran in Flagsmith Production as experiment #1017. Full details, with reconciliation, are in [docs/RESULTS.md](docs/RESULTS.md).

| Variation | Exposed | Safe recoveries ≤120 s | Rate |
|---|---|---|---|
| control = aggressive | 251 | 192 | 76.5% |
| conservative | 249 | 233 | 93.6% |

- **Flagsmith (official, Bayesian):** relative lift **+22.3%**, 95% credible interval **+13.0% to +31.6%**, chance to beat control **99.9999%**. The experiment is still open in Flagsmith (`is_final: false`), and no further traffic is planned.
- **App-side (frequentist, descriptive):** absolute difference **+17.1 pp** (Newcombe 95% CI +11.0 to +23.2 pp).
- **Guardrail not breached.** Units with a secondary failure: 53.8% aggressive vs 19.3% conservative.
- **Speed/safety trade-off.** Aggressive is faster when it succeeds: median time to recovery 31.6 s vs 47.4 s.
- **Reconciliation.** Flagsmith's exposures (251/249), conversions (192/233) and lift match the local trial records exactly. The Production warehouse received exactly the 1,608 events the runner sent.
- **Smoke test.** The Development smoke test (`s20261127064053-777`, 10 units) is kept separate and excluded from these results.

**How to read this:** the result holds **for the frozen simulation model**. The sensitivity analysis shows its direction is driven mainly by the modeled crash risk of starting services before their dependencies are ready. It is not evidence about real infrastructure.

## Limitations

- All incidents are synthetic. Conclusions depend on the model's structure and parameter ranges and do **not** prove real-world effectiveness.
- The modeled mechanisms largely set the *direction* of the result. In a diagnostic sweep ([docs/SENSITIVITY.md](docs/SENSITIVITY.md)), conservative had the higher safe rate in 11 of 11 perturbations, and the gap narrowed to +1.3 pp when early-start crash risk was halved. The experiment quantifies the trade-off these assumptions imply.
- The guardrail (secondary failures) is computed app-side. It is not configured in Flagsmith, because the API spelling for "lower is better" metrics is undocumented.
- Five services and four scenario families simplify real systems. Per-scenario cells are exploratory and not separately powered.
- Visitor trials (one per browser identity) add real units, but they are a small fraction of the synthetic cohort.

## Future work

- Plug in real incident postmortems to fit scenario parameters.
- More strategies (canary restart, circuit-breaker-first) as extra flag variations.
- Segment-targeted experiments by severity.
- Export a recovery playbook from the winning variant.

## Documentation

| Doc | Contents |
|---|---|
| [docs/PREREGISTRATION.md](docs/PREREGISTRATION.md) | Frozen plan: N, seed, outcome, exclusions, analysis |
| [docs/METHODOLOGY.md](docs/METHODOLOGY.md) | Model, metrics, integrity rules |
| [docs/SENSITIVITY.md](docs/SENSITIVITY.md) | What drives the result (diagnostic) |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | Code structure, trial lifecycle, security |
| [docs/BEGINNER_EXPLANATION.md](docs/BEGINNER_EXPLANATION.md) | Plain-English walkthrough + practice questions |
| [docs/JUDGE_QA.md](docs/JUDGE_QA.md) | 25 hard questions, honest answers |
| [docs/COMPETITION_COMPLIANCE.md](docs/COMPETITION_COMPLIANCE.md) | Rule-by-rule compliance |
| [docs/BROWSER_QA.md](docs/BROWSER_QA.md) | Real-browser QA report + screenshots |
| [FINAL_AUDIT_REPORT.md](FINAL_AUDIT_REPORT.md) | Audit findings, fixes, remaining actions |
| [FINAL_SUBMISSION_REPORT.md](FINAL_SUBMISSION_REPORT.md) | Final verified status of every deliverable |
| [docs/FINAL_PROFESSOR_REVIEW.md](docs/FINAL_PROFESSOR_REVIEW.md) · [docs/FINAL_JUDGE_REVIEW.md](docs/FINAL_JUDGE_REVIEW.md) | Strict internal critique and hardest objections |
| [docs/COMPLETE_TECHNICAL_GUIDE.md](docs/COMPLETE_TECHNICAL_GUIDE.md) | Six-level guide from basics to statistics and security |
| [docs/FINAL_JUDGE_QA.md](docs/FINAL_JUDGE_QA.md) · [docs/MOCK_INTERVIEW.md](docs/MOCK_INTERVIEW.md) · [docs/JUDGE_QUICK_REVISION.md](docs/JUDGE_QUICK_REVISION.md) | 100 judge questions, presentation scripts, one-page revision sheet |

## AI-assisted development disclosure

ZeroHour was developed by Loganathan R using AI-assisted software engineering tools for implementation, testing, debugging and documentation. The hackathon rules allow this: "AI coding assistants are allowed. You have to understand the code you submit and be able to explain it."
- **Loganathan R** chose the idea, track and hosting; set up and authorized the Flagsmith, GitHub and Vercel accounts; approved the pre-registered experiment plan; reviewed the outputs; and published the demo video.
- **The AI tools** produced most of the code, tests and documentation, and ran the experiment pipeline under his direction.
- **The demo narration** is a synthetic text-to-speech voice, and the video says so.

Study material the developer uses to explain the project:
- [docs/COMPLETE_TECHNICAL_GUIDE.md](docs/COMPLETE_TECHNICAL_GUIDE.md)
- [docs/FINAL_JUDGE_QA.md](docs/FINAL_JUDGE_QA.md)

## License

MIT. See [LICENSE](LICENSE).
