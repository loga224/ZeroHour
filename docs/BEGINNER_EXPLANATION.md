# ZeroHour explained simply

> For the full six-level course (basics → application → architecture → Flagsmith → statistics → security) see [COMPLETE_TECHNICAL_GUIDE.md](COMPLETE_TECHNICAL_GUIDE.md); for judge preparation see [JUDGE_QUICK_REVISION.md](JUDGE_QUICK_REVISION.md), [FINAL_JUDGE_QA.md](FINAL_JUDGE_QA.md) and [MOCK_INTERVIEW.md](MOCK_INTERVIEW.md).

## What ZeroHour does
When computer systems break, engineers must fix them. One way is to restart everything at once (fast, but risky). Another is to fix things in the right order and check each step (safer, but slower).

ZeroHour builds a **pretend** computer system, breaks it on purpose, and lets each fixing method try to repair it. **Flagsmith** decides which method each pretend incident gets, like flipping a fair coin, and then counts which method succeeds more often.

## The big picture

```
  You run:  npm run experiment
        │
        ▼
  scripts/run-experiment.ts ── for each of 500 incidents ─────────────────┐
        │ 1. make a broken system      (src/sim/scenarios.ts)             │
        │ 2. ask Flagsmith: which method?  ──► Flagsmith decides 50/50    │
        │ 3. run that method           (src/sim/strategies/*.ts)          │
        │ 4. tell Flagsmith if it was a safe success  ──► Flagsmith counts│
        ▼                                                                 │
  data/runs/<id>.json  (every result saved)  ◄────────────────────────────┘
        │
        ▼
  The website (src/pages/*.tsx) shows the results and lets you watch incidents.
```

## Folder map
| Folder / file | What it is |
|---|---|
| `src/sim/` | The pretend computer system and the two fixing methods |
| `src/experiment/` | Talking to Flagsmith, counting, and statistics |
| `src/pages/` | The six website pages |
| `scripts/` | Commands you run in the terminal (setup, experiment, results) |
| `data/runs/` | Saved experiment results (one file per run) |
| `tests/` | Automatic checks (55 tests) |
| `docs/` | Explanations like this one |

## Flagsmith words
- **Feature flag:** a switch you control from the Flagsmith website instead of changing code.
- **Multivariate flag:** a switch with more than two positions. Ours, `recovery_strategy`, can be `aggressive` (the normal value, called the **control**) or `conservative` (the **variation**, with key `conservative`).
- **Variant assignment:** Flagsmith looks at a user's id (for us, an incident's id like `zh001-r2026…-0042`) and puts it in one group, 50/50. The same id always lands in the same group.
- **Exposure:** a note saying "this id actually used variant X". It is recorded automatically when we call `getExperimentFlag` ([src/experiment/runner.ts](../src/experiment/runner.ts), function `executeTrial`).
- **Conversion:** a note saying "this id achieved the goal". We send `recovery_success_under_120s` with `trackEvent` **only** if the recovery was safe and took ≤ 120 seconds.
- **Warehouse:** where Flagsmith stores these notes to calculate results. You switch it on in the Flagsmith settings.
- **Environment:** a separate space inside a Flagsmith project. We use one for the official experiment (Production) and one for demos and tests (Development), so they never mix.

## How the simulation works
- **Services.** There are five pretend services: Gateway, Authentication, Payment, Database and Cache. Some depend on others; Payment needs the Database, for example ([src/sim/graph.ts](../src/sim/graph.ts)).
- **Scenarios.** `generateScenario(seed, index)` ([src/sim/scenarios.ts](../src/sim/scenarios.ts)) picks what breaks and how badly. It also rolls all the "dice" in advance: how long each restart takes, whether it fails, and whether starting too early crashes it.
- **Virtual clock.** `VirtualClock` ([src/sim/engine.ts](../src/sim/engine.ts)) is a to-do list sorted by time. It jumps from one event to the next instead of really waiting, so an incident takes less than a millisecond to compute.
- **Same dice for both methods.** Both methods use the same pre-rolled dice. That is why the "counterfactual replay" button is fair.

## The two methods
- **Aggressive** ([src/sim/strategies/aggressive.ts](../src/sim/strategies/aggressive.ts)) restarts every broken service at the same time.
  - Restarts slow each other down (contention).
  - A service that comes up before what it depends on may crash: a *secondary failure*.
  - Finally it checks everything once.
- **Conservative** ([src/sim/strategies/conservative.ts](../src/sim/strategies/conservative.ts)) first works out the right order (`recoveryLevels`).
  - It fixes the database first, then the services that need it, then the gateway.
  - It checks each one. This is safer, but waiting and checking take time.
  - Services left waiting too long can also break.
- **Retries.** Each service gets at most 3 restarts. After that the incident is "escalated" (failed).

## How success is measured
- **Rule** (`evaluateOutcome` in [src/sim/outcome.ts](../src/sim/outcome.ts)): success means everything is fixed, the checks pass, nothing is left broken, **and** time ≤ 120 s.
- **Safe recovery rate** = successes ÷ incidents in that group.
- **Confidence intervals** ([src/experiment/analytics.ts](../src/experiment/analytics.ts)) show how unsure we are. If the interval for the difference includes 0, we say "no reliable difference".
- **Flagsmith's own result** gives a *chance to beat control* and a *credible interval*. That is the official answer.

## How to run it
```bash
npm ci                 # install
npm run dev            # website at http://localhost:5173
npm test               # 55 automatic checks
npm run build          # production website in dist/
```
To run the real experiment, follow "Running the experiment" in the README.

## Most important files
| File | Key function | Why it matters |
|---|---|---|
| `src/sim/scenarios.ts` | `generateScenario` | Creates each incident before Flagsmith is asked |
| `src/sim/engine.ts` | `VirtualClock`, `RecoveryRun.execute` | The simulation core |
| `src/sim/strategies/aggressive.ts` / `conservative.ts` | `start`, `restart`, `validate` | The two methods |
| `src/sim/outcome.ts` | `evaluateOutcome` | The success rule |
| `src/experiment/variant.ts` | `parseAssignment` | Turns Flagsmith's answer into a method, or rejects bad answers |
| `src/experiment/runner.ts` | `executeTrial`, `runBatch` | One experiment unit / a whole batch |
| `src/experiment/ledger.ts` | `EventLedger.claim` | Stops duplicate events |
| `scripts/run-experiment.ts` | — | The command that runs the official experiment |
| `src/experiment/flagsmithBrowser.ts` | `connect`, `runOfficialVisitorTrial` | Website ↔ Flagsmith |

## 15 practice questions
1. **What does the flag `recovery_strategy` do?** It decides which fixing method an incident uses: `aggressive` (control) or `conservative` (variation).
2. **Who decides the 50/50 split?** Flagsmith. Our code never flips its own coin.
3. **When is an exposure recorded?** When `getExperimentFlag` is called for an identity that is in the experiment.
4. **When do we send the success event?** Only when the recovery was safe and ≤ 120 s. Failures send nothing.
5. **Why is the scenario created before asking Flagsmith?** So the difficulty of the incident can't depend on the method it gets.
6. **What is a secondary failure?** Something new that breaks during recovery, like a service crashing because it started too early.
7. **Why are there two Flagsmith environments?** So demos, smoke tests and website visitors can't mix into the official 500 incidents.
8. **What stops the same incident being counted twice?** Each incident has its own id, and `EventLedger` refuses to send the same event twice for an id.
9. **What happens if Flagsmith doesn't answer?** We retry 3 times, then mark the incident `integration_failed` and send nothing.
10. **Why doesn't the simulation take real time?** The virtual clock jumps straight to the next event.
11. **What is counterfactual replay?** Running the same incident (same dice) with the other method to compare. It is never sent to Flagsmith.
12. **Why 500 incidents?** Enough per group for a clear answer, above Flagsmith's minimum, and decided before starting.
13. **Does the model favour one method?** Its rules (early starts can crash) tend to favour conservative on safety. Our sensitivity analysis shows how much this depends on that assumption.
14. **What does "chance to beat control" mean?** Flagsmith's belief that the variation is better than the control *given the data*. It is not a guarantee or a significance test.
15. **Is any of this real infrastructure?** No. Everything is a simulation; the experiment process is what's real.
