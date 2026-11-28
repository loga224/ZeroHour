# ZeroHour — one-page emergency revision sheet

**The project in one sentence.** ZeroHour uses a real Flagsmith A/B experiment to compare two ways of recovering from simulated outages: restart everything at once (*aggressive*) or recover in dependency order (*conservative*).

## The numbers (official experiment #1017, Production)

| | Aggressive (control) | Conservative (treatment) |
|---|---|---|
| Units (Flagsmith-assigned) | 251 | 249 |
| Safe recoveries ≤120 s | 192 → **76.5%** | 233 → **93.6%** |
| Had a secondary failure | 53.8% | 19.3% |
| Median time, successful only | **31.6 s** (faster) | 47.4 s |

- **500** units in total, **1,608** events, 0 exclusions, 0 failures, no deviations. Seed **20261127**, model **zh-sim-1.0.0**, tag **zh001-prereg**.
- **+17.1 percentage points** (app, frequentist 95% CI +11.0 to +23.2).
- **+22.3% relative lift** (Flagsmith, Bayesian 95% credible interval +13.0% to +31.6%).
- **99.9999% chance to beat control.** This is Flagsmith's belief *within this model*. It is not a significance test and not a chance of winning.

## The five things to get right
1. **The experiment is real; the incidents are simulated.** We measured the model, not real servers.
2. **Flagsmith decides the strategy:** flag `recovery_strategy`, value `aggressive` = control, variation key `conservative` = treatment. `getExperimentFlag` records the exposure, and `trackEvent('recovery_success_under_120s')` is sent only on a safe recovery.
3. **The model favours careful recovery.** Its rule is "a service started before its dependencies may crash". The sensitivity analysis gives a gap of +1.3 to +21.1 pp, and conservative led in 11/11 variants. The preliminary sweep had already shown this direction.
4. **Pre-registration stops analysis tricks, not model bias.**
5. **Contamination control.** The website and smoke tests use Development; only the runner uses Production. Production has exactly 1,608 events and none after the run.

## Key files

| What | Where |
|---|---|
| Incident generator | `src/sim/scenarios.ts` → `generateScenario(seed, index)` |
| Virtual clock and base run | `src/sim/engine.ts` → `VirtualClock`, `RecoveryRun.execute` |
| Aggressive strategy | `src/sim/strategies/aggressive.ts` → `onRestartDone` (premature crash) |
| Conservative strategy | `src/sim/strategies/conservative.ts` → `runLevel`, `validate` |
| Success rule | `src/sim/outcome.ts` → `evaluateOutcome` |
| One trial with Flagsmith | `src/experiment/runner.ts` → `executeTrial` |
| Flag → strategy | `src/experiment/variant.ts` → `parseAssignment` |
| Duplicate blocking | `src/experiment/ledger.ts` → `EventLedger.claim` |
| Statistics | `src/experiment/analytics.ts` → `wilson`, `newcombeDiff`, `compare` |
| Environment guard | `scripts/lib/cohort.ts` → `resolveCohort` |

**AI, said honestly.** "I built ZeroHour with AI-assisted engineering tools. I chose the problem, set up Flagsmith, GitHub and Vercel, approved the experiment plan and checked the results. The AI tools wrote most of the code. I've studied it so I can explain how it works and where its limits are."

**If you don't know an answer.** "I'm not certain. Here is what the code does, and here is where I'd look." Never guess numbers.
