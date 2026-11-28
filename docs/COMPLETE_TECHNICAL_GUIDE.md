# ZeroHour — the complete guide (Levels 1 to 6)

Written for a computer science graduate working in hospital IT. Each idea is tied to the actual files in this repository. Screenshots of the live app are in [screenshots-live/](screenshots-live/).

---

## Level 1 — The basics, using a hospital analogy

| Term | Plain meaning | Hospital analogy |
|---|---|---|
| **Server** | A computer that runs programs for other computers | The machine room running the HIS/EMR |
| **Software service** | One program with one job, reached over the network | Separate systems: patient registration, lab, pharmacy, billing |
| **Dependency** | Service A needs service B to work | Billing needs registration; lab results need the patient database |
| **Incident** | Something breaks and users are affected | The EMR database goes down at 3 a.m. |
| **Recovery** | Bringing services back to normal | Restarting the database, then the apps that use it |
| **Cascading failure** | One failure causes others | The database dies → registration and billing hang → the front desk can't admit patients |
| **Recovery order** | Which service you bring back first | Restart billing before its database is back and it errors again, so you start the database first |

ZeroHour simulates five services:
- **API Gateway** (the front door)
- **Authentication** (logins)
- **Payment**
- **Database**
- **Cache** (fast memory)

The dependencies are: Gateway needs Auth and Payment; Auth needs the Database and the Cache; Payment needs the Database. They are defined in `DEPENDENCIES` in [src/sim/graph.ts](../src/sim/graph.ts).

**The question ZeroHour asks.** When something breaks, is it better to:
- **restart everything at once** (*aggressive*: fast, but risks crashes from starting too early), or
- **restart in dependency order and check each step** (*conservative*: safer, but slower)?

**The method.** We don't argue about it. We run a fair, randomized experiment in which Flagsmith flips the coin.

---

## Level 2 — The application, page by page (https://zerohour-ochre.vercel.app)

| Page | What you see | What to say when demonstrating |
|---|---|---|
| **Overview** | Four "How it works" cards, headline stats (500 incidents, pooled rates), the dependency map, experiment status (251/249 units), recent trials | "This is the lab. The map shows which service depends on which. The experiment card shows Flagsmith split 500 incidents 251/249." |
| **Incident Lab** | "Your Flagsmith assignment" card (your live variant from the demo environment), an **Explore** tab (choose scenario, severity, seed, strategy), a **Live trial** tab (disabled on the public site), the animated map, the virtual timer, the timeline, and outcome plus **Counterfactual replay** | Pick *Database Outage · high · seed 1337 · aggressive* and press Inject. Watch Authentication crash ("⚠ 2nd") and the incident escalate at 75.8 s. Then press *Counterfactual replay*: conservative recovers in 105.9 s. "Same incident, same luck, only the algorithm changed." |
| **Experiment Center** | Hypotheses, primary metric definition, configuration, the official runner commands, run history (the official run plus the smoke run), and a *local diagnostic batch* (Web Worker) | "Official runs only happen from the command line. This button is only a local model check and never sends data." |
| **Results & Intelligence** | Variant cards, the difference panel, interval charts (safe rate and guardrail), the duration histogram, the scenario table, the **Official Flagsmith analysis** panel, and CSV/JSON export | Point at 76.5% vs 93.6%, then at the Flagsmith panel: 99.9999% and the credible interval 13.0–31.6%. "Flagsmith's numbers equal ours exactly." |
| **Activity & Diagnostics** | Exposures and events per run, duplicates, exclusions, connection status, configuration checks, session log | "No duplicates, no exclusions, no failed events, and it shows which Flagsmith environment the site uses." |
| **Methodology** | Model, algorithms, metrics, integrity safeguards, limitations, architecture | End here: "and these are the limits." |

---

## Level 3 — Technical architecture

**Stack**
- **React 18** builds the UI from components (functions that return HTML-like JSX).
- **TypeScript** is JavaScript with types, so the compiler catches mistakes; the project uses strict mode.
- **Vite** is the dev server and production bundler (`npm run build` → `dist/`).
- **Tailwind CSS** styles through utility classes such as `bg-card p-4`.

**Folders**
```
src/sim/          the simulator (pure TypeScript, no React, no Flagsmith)
src/experiment/   Flagsmith integration, runner, ledger, analytics
src/pages/        the six pages        src/components/  map, timeline, charts, UI parts
src/data/         loads committed results     src/workers/  Web Worker for local diagnostics
scripts/          command-line tools (setup, runner, results, QA, video)
data/runs/        committed trial records     docs/  documentation
tests/            59 automated tests
```

**State.** Each page holds its own React state (`useState`). Cross-page integration status lives in a tiny store (`integration` in [src/experiment/integrationLog.ts](../src/experiment/integrationLog.ts)). Routing uses the URL hash (`useRoute` in [src/lib/router.ts](../src/lib/router.ts)).

**Simulation engine**
- **Virtual clock.** `VirtualClock` in [src/sim/engine.ts](../src/sim/engine.ts) is a to-do list sorted by time. `schedule(delay, fn)` adds an event, and `step()` jumps straight to the next one. Nothing really waits, so one incident takes under a millisecond.
- **Shared base.** `RecoveryRun` ([engine.ts](../src/sim/engine.ts)) holds service states, attempts, the timeline and the actions. `execute()` runs to the end and returns a `TrialResult`.
- **Success rule.** `evaluateOutcome` ([src/sim/outcome.ts](../src/sim/outcome.ts)): all services restored AND health checks passed AND no unresolved secondary failure AND time ≤ 120 s.

**Dependency graph**
- `DEPENDENCIES`, `validateGraph` (rejects cycles) and `recoveryLevels` (database and cache first, then auth and payment, then the gateway).
- All in [src/sim/graph.ts](../src/sim/graph.ts).

**Recovery algorithms**
- **Aggressive** (`AggressiveRun`, [src/sim/strategies/aggressive.ts](../src/sim/strategies/aggressive.ts)):
  - `start` restarts all affected services at once. Running several restarts together slows each one (contention).
  - `failover` promotes a database replica, which may be inconsistent.
  - `onRestartDone`: if dependencies aren't ready, the service may crash (a *secondary failure*) or carry hidden damage.
  - `validate` runs one system-wide health check.
- **Conservative** (`ConservativeRun`, [src/sim/strategies/conservative.ts](../src/sim/strategies/conservative.ts)):
  - `start` analyses the graph.
  - `runLevel` recovers level by level.
  - `recover` reconnects degraded services instead of restarting them.
  - `validate` checks each service.
  - Cost: degraded services left waiting can "decay" into failure.

**Seeded random numbers**
- `hashSeed` and the `Rng` class (mulberry32) in [src/sim/rng.ts](../src/sim/rng.ts). The same seed always gives the same numbers.
- `generateScenario(seed, index)` ([src/sim/scenarios.ts](../src/sim/scenarios.ts)) pre-draws everything: durations, failure dice, crash dice. Both algorithms then read the same dice, which is called **common random numbers**.

**Counterfactual replay.** `replayOther` in [src/pages/IncidentLab.tsx](../src/pages/IncidentLab.tsx) calls `simulate(sameScenario, otherStrategy)`. Same incident, same dice, other algorithm. It is never sent to Flagsmith.

---

## Level 4 — Flagsmith

| Concept | Meaning | In ZeroHour |
|---|---|---|
| **Feature flag** | A switch controlled from the Flagsmith website, not from code | `recovery_strategy` |
| **Multivariate flag** | A switch with several values | Value `aggressive` (control); variation key `conservative` (treatment) |
| **Environment** | A separate copy of the flags and data within a project | **Development** = website + smoke tests (experiment #973); **Production** = the official cohort only (#1017) |
| **Identity** | Who is asking; the same ID always gets the same variant | Synthetic `zh001-<runId>-<index>`; visitors `zh-web-<uuid>` |
| **Variant assignment** | Flagsmith hashes the identity into a bucket (50/50) | Deterministic, so ZeroHour never flips its own coin |
| **Exposure** | A record that "this identity actually used variant X" | Recorded inside `getExperimentFlag` |
| **Conversion** | A record that "this identity achieved the goal" | `trackEvent('recovery_success_under_120s')`, only on a safe recovery |
| **Experiment events** | Exposures and custom events sent in batches | 1,608 in the official run: 500 exposures, 500 `incident_completed`, 425 successes, 183 guardrail |
| **Control / treatment** | The baseline and the thing being tested | aggressive / conservative |

**Exactly how ZeroHour talks to Flagsmith (the official run):**
```
scripts/run-experiment.ts
  new Flagsmith({ environmentKey, enableEvents: true, logger })     ← @flagsmith/nodejs
  runBatch() → executeTrial() for each index      (src/experiment/runner.ts)
     scenario = generateScenario(seed, index)     ← BEFORE asking Flagsmith
     flag = await sdk.getExperimentFlag('recovery_strategy', identity)   ← assignment + exposure
     parseAssignment(flag) → 'aggressive' | 'conservative' or excluded   (src/experiment/variant.ts)
     result = simulate(scenario, strategy)
     sdk.trackEvent('incident_completed', …); maybe 'secondary_failure_occurred'; maybe 'recovery_success_under_120s'
     (EventLedger.claim blocks duplicates — src/experiment/ledger.ts)
  sdk.close()  ← flush; SDK log errors captured → run marked failed if delivery problems
```
- **Setup:** `scripts/setup-flagsmith.ts` (Flagsmith CLI).
- **Results:** `scripts/fetch-results.ts`.
- **Reconciliation:** `scripts/reconcile.ts`.
- **Read-only audit:** `scripts/audit-official.ts`.
- **Browser:** `connect()` in [src/experiment/flagsmithBrowser.ts](../src/experiment/flagsmithBrowser.ts) identifies the visitor and reads the variant without recording an exposure.

---

## Level 5 — Statistics, using ZeroHour's numbers

| Term | Meaning | ZeroHour example |
|---|---|---|
| **Hypothesis** | The claim you test | H₀: no difference in safe-recovery rate; H₁: there is a difference |
| **Randomisation** | Chance decides the group, so groups are comparable | Flagsmith split 500 → 251/249 |
| **Sample size** | How many units | 500, fixed in advance |
| **Success rate** | successes ÷ units | 192/251 = 76.5%; 233/249 = 93.6% |
| **Percentage points (pp)** | The *difference* between two percentages | 93.6 − 76.5 = **+17.1 pp** |
| **Relative lift** | The difference ÷ the control rate | 17.1 / 76.5 ≈ **+22.3%** |
| **Confidence interval (frequentist)** | A range produced by a method that captures the true value 95% of the time | App: +11.0 to +23.2 pp (Newcombe) |
| **Credible interval (Bayesian)** | "Given the data and model, 95% belief the value is in here" | Flagsmith: lift +13.0% to +31.6% |
| **Win probability** | Bayesian belief that the treatment beats the control | 99.9999%. **Not** a significance test, and **not** the chance of winning the hackathon |
| **Bias** | Systematic distortion | The model's crash rule favours conservative |
| **Internal validity** | Is the comparison fair *inside* the study? | High: randomised, pre-registered, reconciled |
| **External validity** | Does it hold in the real world? | Low and unknown: simulated incidents |
| **Sensitivity analysis** | Change the assumptions and see if the result moves | Gap +1.3 to +21.1 pp across 11 variants ([SENSITIVITY.md](SENSITIVITY.md)) |

Remember that **pp ≠ %**. "+17.1 points" and "+22.3% lift" describe the same result in two ways.

---

## Level 6 — Deployment and security

- **Git** saves versions of the code (commits). The tag `zh001-prereg` marks the plan before any data existed.
- **GitHub** hosts the repository publicly: https://github.com/loga224/ZeroHour
- **Vercel** builds the site from the code and serves it: https://zerohour-ochre.vercel.app
- **Environment variables** are settings outside the code. `.env` is on your laptop only, and git ignores it.
- **Client-side key:** a public Flagsmith key, safe to put in a website (it's in the bundle by design). We ship only the **Development** one.
- **Server-side key:** secret. The project doesn't even use one; it uses client keys plus your CLI keychain login for admin work.
- **Secret scanning:** we searched every commit, the website bundle and the live JavaScript for keys and emails, and found none.
- **Isolation:** the website can only reach Development. `resolveCohort` ([scripts/lib/cohort.ts](../scripts/lib/cohort.ts)) refuses to run the official experiment if the keys are mixed up. Production received exactly 1,608 events and nothing after the run.
