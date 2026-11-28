# 100 judge questions, with honest answers

How to read the table columns:
- **Say:** the simple spoken answer.
- **Detail:** the technical depth, if they ask for more.
- **Source:** where it lives in the repo.
- **Follow-up:** the likely next question.
- **Avoid:** the common mistake.

All numbers are from official experiment #1017 ([RESULTS.md](RESULTS.md)).

## A. Beginner (20)

| # | Question | Say | Detail | Source | Follow-up | Avoid |
|---|---|---|---|---|---|---|
| 1 | What is ZeroHour? | A lab that tests two ways of recovering from outages using a Flagsmith A/B test. | A simulator plus Flagsmith experiment #1017; 500 units. | README | Is it real infra? (No) | Saying it controls real servers |
| 2 | What problem does it solve? | Teams choose recovery speed vs safety by gut feel; this gives evidence. | It measures a safe-recovery rate within 120 s per strategy. | README "The problem" | Why can't teams test in real outages? | Overclaiming production impact |
| 3 | Who would use it? | SRE and on-call teams evaluating a runbook change. | Also SRE training and policy evaluation. | SUBMISSION_READY | Would they trust synthetic data? | "Everyone" |
| 4 | What is a service? | One program with one job, like login or payments. | Five modelled: gateway, auth, payment, database, cache. | `src/sim/graph.ts` | How do they connect? | Confusing a service with a server |
| 5 | What is a dependency? | A service that needs another to work. | `DEPENDENCIES`: gateway→auth, payment; auth→database, cache; payment→database. | `graph.ts` | What if there's a cycle? (Rejected by `validateGraph`) | — |
| 6 | What is an incident? | Something breaks and users are affected. | Four types × three severities. | `scenarios.ts` | How are they chosen? | — |
| 7 | What is a cascading failure? | One failure causing others. | Early-started services crash; waiting services decay. | `aggressive.ts`, `engine.ts` | Is that realistic? | — |
| 8 | What is aggressive recovery? | Restart everything at once. | Parallel restarts, contention, replica failover, one final health check. | `aggressive.ts` | Why is it risky? | Calling it "wrong" |
| 9 | What is conservative recovery? | Fix foundations first, check each step. | Graph levels, reconnect degraded services, per-service validation. | `conservative.ts` | What's its cost? | Calling it always better |
| 10 | Which is better? | In our model, conservative is safer and aggressive faster. | 93.6% vs 76.5% safe; 31.6 s vs 47.4 s median when successful. | RESULTS | In reality? (Unknown) | A universal claim |
| 11 | What does "safe recovery" mean? | Everything fixed, checks pass, nothing left broken, within 120 s. | `evaluateOutcome`, inclusive at 120.0 s. | `outcome.ts` | Why 120? | Ignoring the health-check condition |
| 12 | Is any of this real? | The experiment machinery is real; the outages are simulated. | Real Flagsmith assignment, events and analysis. | README warning | Then what's real? | Hiding the simulation |
| 13 | What is Flagsmith? | A feature-flag and experimentation service. | We use its flags, identities, events, warehouse and Bayesian results. | — | Why not your own coin flip? | — |
| 14 | What is a feature flag? | A switch controlled outside the code. | Ours chooses the recovery algorithm. | — | Multivariate? | — |
| 15 | How many trials? | 500. | 251 aggressive / 249 conservative. | RESULTS | Why 500? | — |
| 16 | What's the main result? | Conservative is safe 93.6% of the time vs 76.5%. | +17.1 pp; lift +22.3%. | RESULTS | Is that significant? | Mixing up pp and % |
| 17 | What's the trade-off? | Aggressive is faster when it works but fails more. | Secondary failures 53.8% vs 19.3%. | RESULTS | — | — |
| 18 | Where can I try it? | https://zerohour-ochre.vercel.app | Incident Lab → Explore. | — | Does trying it affect results? (No) | — |
| 19 | What's counterfactual replay? | Replaying the same outage with the other strategy. | Same scenario object and same random draws. | `IncidentLab.tsx` `replayOther` | Is it counted? (No) | Treating it as evidence |
| 20 | What would you improve? | Calibrate with real incident data and test in staging. | Fit durations and failure rates from postmortems; add fault injection. | README Future work | How long would that take? | Promising it's done |

## B. Application and architecture (20)

| # | Question | Say | Detail | Source | Follow-up | Avoid |
|---|---|---|---|---|---|---|
| 21 | Tech stack? | React, TypeScript, Vite, Tailwind, Flagsmith SDKs. | Node SDK 9.5, JS SDK 12.6, CLI 2.0; Vitest; Playwright with Chrome. | package.json | Why React? | — |
| 22 | Why TypeScript? | Types catch mistakes early. | Strict mode plus `noUncheckedIndexedAccess`. | tsconfig.app.json | Any `any`? | — |
| 23 | What does Vite do? | Dev server and production bundler. | `npm run build` → `dist/`, deployed by Vercel. | vite.config.ts | — | — |
| 24 | Folder structure? | sim, experiment, pages, components, scripts. | `src/sim` is pure; `src/experiment` holds Flagsmith logic. | COMPLETE_TECHNICAL_GUIDE L3 | Why separate them? | — |
| 25 | What is the virtual clock? | A time-sorted to-do list that jumps between events. | `VirtualClock.schedule` / `step`; no real waiting. | `engine.ts` | Complexity? (O(n) insert) | Saying it uses setTimeout |
| 26 | Why discrete-event simulation? | It's fast and exact; one incident takes under 1 ms. | Events at times; state only changes at events. | `engine.ts` | Concurrency? | — |
| 27 | How is concurrency modelled? | Parallel restarts slow each other down. | Duration × (1 + k·(n−1)), contention k. | `RecoveryRun.restartDuration` | Is k realistic? | — |
| 28 | How is randomness handled? | Seeded and reproducible. | `hashSeed` + mulberry32 `Rng`. | `rng.ts` | Is it cryptographic? (No; it doesn't need to be) | — |
| 29 | What are common random numbers? | Both strategies get the same dice. | Draws are pre-sampled per (service, attempt) in `sampleFate`. | `scenarios.ts` | Why does it matter? | — |
| 30 | How is recovery order computed? | By dependency depth. | `recoveryLevels` (memoised). | `graph.ts` | Cycles? | — |
| 31 | What's a secondary failure? | A new failure caused by the recovery. | Early-start crash, decay, replica inconsistency, failed health check. | strategies | Counted how? | — |
| 32 | How is a trial run end to end? | Make the incident, ask Flagsmith, simulate, send events. | `executeTrial`. | `runner.ts` | Retries? | — |
| 33 | How are results stored? | As JSON files in the repo. | `data/runs/*.json` and `.csv`; no database. | data/ | Why no database? | — |
| 34 | How does the site show results? | It loads the committed files. | `import.meta.glob` in `officialData.ts`. | src/data | Live? (Snapshot) | Claiming real-time |
| 35 | What does each page do? | See the guide. | Overview, Lab, Experiment Center, Results, Diagnostics, Methodology. | COMPLETE_TECHNICAL_GUIDE L2 | — | — |
| 36 | How is the UI tested? | 59 automated tests plus 66 browser checks in Chrome. | Vitest/RTL; `scripts/browser-qa.ts` against the live site. | tests/, docs/BROWSER_QA_LIVE.md | Any flaky tests? (One fixed on 28 Nov) | Inventing counts |
| 37 | What's the local diagnostic batch? | A model check in a Web Worker. | Paired runs of both strategies; never sent to Flagsmith. | `batch.worker.ts` | Why a worker? (Keeps the UI responsive) | — |
| 38 | How is playback done? | Precomputed results animated over time. | `usePlayback`, `statesAt`. | `playback.ts` | Reduced motion? | — |
| 39 | Accessibility? | Skip link, keyboard focus, reduced motion, colour-blind-safe palette. | ARIA labels on the map. | App.tsx, index.css | — | — |
| 40 | How is it deployed? | Vercel static hosting. | `vercel.json` with security headers. | vercel.json | Backend? (None) | — |

## C. Flagsmith (20)

| # | Question | Say | Detail | Source | Follow-up | Avoid |
|---|---|---|---|---|---|---|
| 41 | Why Flagsmith? | It assigns, records and analyses the experiment. | Experimentation with a warehouse and a Bayesian engine. | README | Could you swap it out? | — |
| 42 | What's a multivariate flag? | A flag with several values. | `recovery_strategy`: `aggressive` (control value) / `conservative` (keyed variation). | setup-flagsmith.ts | Why keyed? (Unkeyed variations record no exposures) | — |
| 43 | How does assignment work? | Flagsmith hashes the identity into a bucket. | Deterministic per identity; 50/50 split; 100% rollout. | Flagsmith docs | Same identity twice? (Same arm) | Saying we randomise |
| 44 | What's an identity? | Who is asking for the flag. | `zh001-<runId>-<index>`; visitors `zh-web-<uuid>`. | runner.ts, identity.ts | Personal data? (None) | — |
| 45 | What's an exposure? | Proof a unit actually used a variant. | Recorded by `getExperimentFlag`. | runner.ts | Only once? (Flagsmith dedupes per identity) | — |
| 46 | What's a conversion? | Proof the goal happened. | `trackEvent('recovery_success_under_120s')`, only on a safe recovery. | runner.ts | Failures? (No event) | Sending a failure event |
| 47 | Other events? | A completion audit event and a guardrail event. | `incident_completed`, `secondary_failure_occurred`. | constants.ts | Are they metrics? (Guardrail is app-side) | — |
| 48 | How did you set it up? | With the Flagsmith CLI and documented API. | Feature, variation `--key`, metric, experiments #973 and #1017. | setup-flagsmith.ts | Any bug? (Control value, see #49) | — |
| 49 | What setup mistake did you catch? | A copied example value would have broken the control arm. | `feature_state_value: "control"` → `aggressive`. | FINAL_AUDIT_REPORT D1 | How was it found? (Audit) | — |
| 50 | How are events flushed? | `close()` at the end of the run. | The SDK never throws on flush, so we capture its logs. | run-experiment.ts | What if events drop? (Run marked failed) | — |
| 51 | Proof events arrived? | The warehouse counted 1,608, equal to what we sent. | The results API matched 251/249 and 192/233. | RESULTS, audit-official.ts | Re-checked? (Yes, 28 Nov, read-only) | — |
| 52 | Why two environments? | So demos can't pollute the real experiment. | Development = website + smoke; Production = runner only. | cohort.ts | What stops mistakes? (`resolveCohort` guards) | — |
| 53 | Can visitors affect #1017? | No. | The website only has the Development key; Production received no events after the run. | audit-official.ts | Live trials? (Off; demo env only) | — |
| 54 | What if Flagsmith is down? | The trial is excluded, never guessed. | Three retries, then `integration_failed`; no events. | runner.ts | Browser? (8 s timeout, honest status) | Fallback randomisation |
| 55 | Invalid variant value? | Excluded with a reason. | `parseAssignment` rejects default, disabled, unknown or mismatched values. | variant.ts | — | — |
| 56 | How does Flagsmith compute results? | Bayesian analysis of conversions per variation. | Lift, credible interval, chance to beat control. Its exact priors aren't documented. | RESULTS | Prior? (Not stated) | Inventing the formula |
| 57 | What does 99.9999% mean? | Flagsmith's belief that conservative beats control, given the data. | Within this model. | RESULTS | Significance? | "Chance to win the hackathon" |
| 58 | Why is the experiment still running? | Ending it is irreversible and unnecessary. | No more traffic is sent. | — | Will results change? (No new data) | — |
| 59 | `pending_connection`? | Unknown. Events were received and analysed anyway. | API status field unchanged; counts correct. | FINAL_AUDIT_REPORT §16 | Did you ask Flagsmith? (Not yet) | Inventing a cause |
| 60 | What does the browser SDK do? | Shows the visitor's live assignment. | `getAllFlags()` (no exposure); live trials off. | flagsmithBrowser.ts | Why no exposure? | — |

## D. Research and statistics (20)

| # | Question | Say | Detail | Source | Follow-up | Avoid |
|---|---|---|---|---|---|---|
| 61 | Hypothesis? | No difference vs a difference in safe-recovery rate. | H₀ / H₁ pre-registered. | PREREGISTRATION | One- or two-sided? (Difference) | — |
| 62 | Primary metric? | Safe recovery within 120 s. | Restored, checks pass, no unresolved failure, ≤120 s. | outcome.ts | Inclusive? (Yes) | — |
| 63 | Why 500? | Enough per arm, fixed in advance. | Above 50 per arm; SE ≈ 3 pp. | PREREGISTRATION | Power? (Very high for a ~10 pp gap) | — |
| 64 | Why 120 s? | A two-minute objective between the strategies' typical times. | Fixed before data. | PREREGISTRATION | Change it? (Not after data) | Calling it non-arbitrary |
| 65 | What is pre-registration? | Writing the plan before seeing data. | Tag `zh001-prereg`; the runner enforces it. | PREREGISTRATION | What does it prevent? (p-hacking) | Saying it removes model bias |
| 66 | Reproducible seed? | The same seed gives the same incidents. | 20261127; `generateScenario`. | scenarios.ts | Same arms too? (Same identities → same buckets) | — |
| 67 | Percentage points vs %? | Points subtract; % divides. | +17.1 pp; +22.3% lift. | RESULTS | Which is bigger? | Mixing them up |
| 68 | Confidence interval? | A method that covers the truth 95% of the time. | Newcombe +11.0 to +23.2 pp. | analytics.ts | Why Newcombe? (Good small-sample coverage) | — |
| 69 | Credible interval? | 95% belief range given data and prior. | Flagsmith lift +13.0% to +31.6%. | RESULTS | Difference from a CI? | Treating them as the same |
| 70 | Sample-ratio mismatch? | The split looked fair. | 251/249, z = 0.09. | RESULTS | Threshold? (\|z\| > 3.29) | — |
| 71 | Units independent? | Yes, by construction. | Separate seeded draws per index; no interaction. | scenarios.ts | Real-world? | — |
| 72 | Exclusions? | None. | 0 excluded, 0 integration failures, 0 cancelled. | RESULTS | What if there were? (Recorded with reasons) | — |
| 73 | Statistically vs practically significant? | Clear and large in the model; practical value unknown in reality. | The interval excludes 0; external validity is low. | — | — | Equating them |
| 74 | Internal vs external validity? | A fair comparison inside the model; unproven outside. | Randomised and reconciled vs synthetic world. | FINAL_PROFESSOR_REVIEW | Fix? (Calibration) | — |
| 75 | Sensitivity analysis? | Changing assumptions; does the result hold? | 11 variants, gap +1.3 to +21.1 pp. | SENSITIVITY | What drives it? (Fragility) | Claiming it removes bias |
| 76 | Could it reverse? | Not in what we tested, but untested assumptions could. | Halving fragility nearly ties them. | SENSITIVITY | — | Claiming robustness |
| 77 | Median of successes, biased? | Partly; aggressive's successes lean easier. | Still faster per incident type, and with failures counted (38.0 vs 47.5 s). | FINAL_PROFESSOR_REVIEW | Pre-registered? (No; exploratory) | — |
| 78 | Scenario breakdown? | Exploratory only. | DB outage 47.0% vs 80.6% (n = 66/72). | RESULTS | Multiple comparisons? | Over-interpreting |
| 79 | Does the uncertainty include model uncertainty? | No, only sampling noise. | The sensitivity table partly covers it. | FINAL_JUDGE_REVIEW #11 | — | — |
| 80 | Was the winner known beforehand? | The pre-check suggested it (90.6% vs 78.5%). | Disclosed; used to choose N. | METHODOLOGY §6 | So why run it? | Hiding the pre-check |

## E. Cybersecurity (10)

| # | Question | Say | Detail | Source | Follow-up | Avoid |
|---|---|---|---|---|---|---|
| 81 | Any secrets in the repo? | No. | All revisions scanned; `.env` ignored and 404 on GitHub. | FINAL_SUBMISSION_REPORT | How scanned? | — |
| 82 | Is the key in the website a problem? | No, it's a public client key by design. | Development key only; no Production or server keys. | live JS scan | Could it be abused? (Only demo reads) | — |
| 83 | Server-side keys? | Not used at all. | Client keys + CLI keychain login for admin work. | .env.example | — | — |
| 84 | Admin credentials? | Stored in the OS keychain by the Flagsmith CLI. | Never in files. | cli.ts | — | — |
| 85 | Contamination attack? | The website can't reach Production. | Only the Development key ships; runner guards. | cohort.ts | Replay identities? | — |
| 86 | XSS? | React escapes text; no raw HTML. | Logs are sanitized. | integrationLog.ts | — | — |
| 87 | CSV formula injection? | Neutralized. | Cells starting `=+-@` are prefixed. | `trialsToCsv` | Tested? (Yes) | — |
| 88 | Dependency vulnerabilities? | Dev-only (Vite 5 / Vitest 2). | Not shipped; production deps 0. | FINAL_AUDIT_REPORT | Upgrade? (Risky pre-deadline) | Saying there are none |
| 89 | Security headers? | Yes. | nosniff, frame DENY, referrer, permissions. | vercel.json | CSP? (Not set) | — |
| 90 | Privacy? | No personal data. | Anonymous random identities. | identity.ts | — | — |

## F. Adversarial (10)

| # | Question | Say | Detail | Source | Follow-up | Avoid |
|---|---|---|---|---|---|---|
| 91 | Isn't this just a dashboard? | No. Flagsmith decides which code runs, and the results come from its analysis. | `executeTrial`. | runner.ts | Without Flagsmith? | — |
| 92 | Did you rig it for conservative? | No rates were assigned, but our crash rule favours it, and we show how much. | Sensitivity +1.3 to +21.1 pp. | SENSITIVITY | Why keep the rule? (It's a real SRE risk) | Denying any bias |
| 93 | Is synthetic data "Test Something Real"? | The test is real; the outcomes come from a model. Simulated traffic is explicitly allowed. | Honest framing throughout. | FINAL_COMPETITION_COMPLIANCE | Real users? | Pretending it's real infra |
| 94 | How much did AI write? | Most of the code and docs. I directed it, made the decisions and checked the results. | Disclosure in README. | README | Can you explain X? | Claiming I wrote it all |
| 95 | Explain one function without notes. | `executeTrial`: make incident → ask Flagsmith → simulate → send events once. | runner.ts | — | Why that order? | Reading it out |
| 96 | Why should this win? | It's a careful, honest, real Flagsmith experiment with exact reconciliation. | Contamination control, pre-registration, replay. | FINAL_JUDGE_REVIEW | What's weakest? | Guaranteeing a win |
| 97 | What's the biggest weakness? | The result is mostly implied by the model. | Disclosed. | FINAL_PROFESSOR_REVIEW | Fixable? (With real data) | Deflecting |
| 98 | Why trust your reconciliation? | Flagsmith's own API returned the same numbers. | Read-only re-check, 28 Nov. | audit-official.ts | Could you have edited files? (The API is independent) | — |
| 99 | Is the video honest? | Yes. Real screen recordings, synthetic voice disclosed. | Captions burned in. | Video_Recording_Plan | Why a synthetic voice? | — |
| 100 | What did you learn? | Experiments must be designed before data, and delivery must be verified. | Pre-registration, reconciliation, validity. | SUBMISSION_READY | — | Generic answers |
