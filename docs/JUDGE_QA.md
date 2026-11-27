# Judge Q&A — honest, short answers

Every answer points to real code. Where a question exposed a defect during the audit, the fix is noted.

**1. What real-world problem does ZeroHour solve?**
When a service fails, on-call engineers must choose between restarting everything fast (*aggressive*) and recovering in dependency order (*conservative*). ZeroHour lets a team compare those playbooks in a controlled, randomized way before trusting one in production.

**2. Why would an engineering team use it?**
To test a runbook change (e.g. "parallel restarts") against the current one on reproducible incidents, and get a number for the speed/safety trade-off instead of an opinion. Today it does this on a simulated five-service system. The method carries over to a team's own model.

**3. Why is Flagsmith essential?**
The flag `recovery_strategy` decides which algorithm each incident runs. `getExperimentFlag` records the exposure, `trackEvent` records the success, and Flagsmith's warehouse and Bayesian engine produce the result. ZeroHour itself never randomizes (`parseAssignment` in [src/experiment/variant.ts](../src/experiment/variant.ts)).

**4. What happens if Flagsmith is removed?**
- Official runs refuse to start (missing keys, exit 2).
- Live trials are disabled.
- Results stay empty.

Only clearly labelled local exploration still works, and it is never counted. Browser QA verified this state ([BROWSER_QA.md](BROWSER_QA.md)).

**5. Is the experiment genuine or just a simulation dashboard?**
The *incidents* are simulated. The *experiment* is real: real Flagsmith assignment per identity, real exposure and conversion events, and Flagsmith's official analysis. Track 01 explicitly allows simulated traffic.

**6. Why should judges trust the simulation?**
- It is open, deterministic, and covered by 55 tests.
- The parameters were frozen before data collection (`CONFIG_VERSION`), and both strategies share one model and identical random draws.
- We also publish a sensitivity sweep showing what drives the result.

Trust it as a model, not as a measurement of real servers.

**7. Did the developer program the expected winner into the model?**
- No success probability is assigned to either strategy. Outcomes come from simulated actions: restart durations, contention, dependency readiness, crashes, validation and decay.
- But the mechanisms do encode a belief: a service started before its dependencies may crash. Our own sensitivity sweep shows this "fragility" largely sets the direction. Conservative wins on safety in 11 of 11 perturbations, and the gap shrinks to +1.3 pp when fragility is halved ([SENSITIVITY.md](SENSITIVITY.md)).
- We state this openly. The experiment quantifies the trade-off *implied by these assumptions*.

**8. How were the scenarios generated?**
`generateScenario(seed, index)` in [src/sim/scenarios.ts](../src/sim/scenarios.ts):
- The scenario family is drawn uniformly, then the severity.
- The initial conditions follow, then per-service random draws for each restart attempt.
- The variant is not an input.

**9. How was treatment assignment randomized?**
Flagsmith's deterministic bucketing on the identity key, with a 50/50 split at 100% rollout. Each synthetic unit has a fresh identity `zh001-<runId>-<index>`.

**10. Why 120 seconds?**
It is a plausible two-minute recovery objective that sits between the two strategies' typical recovery times, so it measures the trade-off. It was fixed in advance ([PREREGISTRATION.md](PREREGISTRATION.md)). Exactly 120.0 s counts as success (tested).

**11. Why 500 units?**
- It is above Flagsmith's 50-per-arm minimum.
- It gives a standard error of about 3 pp on the difference, enough for a ~10 pp gap.
- It is far within the free-tier quota.
- It was fixed before data collection and is enforced by the runner.

**12. How are exposures and conversions recorded?**
- **Runner** ([src/experiment/runner.ts](../src/experiment/runner.ts), `executeTrial`): `getExperimentFlag(flag, identity)` records the exposure. After the simulation, `trackEvent(name, { identifier: identity, … })` sends the outcome. `close()` flushes.
- **Browser**: the same calls, using the identified visitor.

**13. How do you prevent duplicate conversions?**
- An idempotency ledger keyed by `identity:event` ([src/experiment/ledger.ts](../src/experiment/ledger.ts)) allows at most one event per unit.
- Duplicates are blocked and counted (tested).
- Flagsmith also counts each identity once.

**14. How do you prevent contamination?**
- **Separate environments.** The official cohort lives in its own Flagsmith environment. The website and smoke tests use a demo environment, and the runner refuses to run if the keys are mixed up (`resolveCohort`, tested). *(Audit fix: originally everything shared one environment.)*
- **Website is read-only by default.** Live trials are opt-in.
- **Nothing local is sent.** Explore runs, counterfactuals and the diagnostic batch never send events.
- **No accidental extra cohorts.** The official runner refuses a second cohort, a different N or seed, or a dirty git tree unless a written deviation is given.

**15. What does the primary outcome measure?**
The share of incidents that are *safely* recovered within 120 simulated seconds: everything restored, health checks passed, nothing left broken.

**16. What does the guardrail measure?**
The share of incidents with at least one secondary failure:
- a cascade crash
- a service decaying while it waits
- replica inconsistency
- a failed health check after premature activation

It is computed app-side, because Flagsmith's API spelling for a "lower is better" experiment metric is not documented. We did not guess it. *(Audit fix.)*

**17. What do the official results establish?**
Within the frozen model, conservative recovery has a higher safe-recovery rate than aggressive:
- **Rates:** 233/249 = 93.6% vs 192/251 = 76.5%.
- **Flagsmith:** relative lift +22.3%, 95% credible interval +13.0% to +31.6%, chance to beat control 99.9999% (experiment #1017).
- **Guardrail:** improved too, from 53.8% to 19.3% of units with a secondary failure.
- **Speed:** aggressive stays faster when it succeeds (median 31.6 s vs 47.4 s).
- **Reconciliation:** the counts match our local records exactly ([RESULTS.md](RESULTS.md)).

**18. What do they not establish?**
- That either strategy is better on real infrastructure.
- That the per-scenario differences are reliable (they are exploratory).
- That win probability is a significance test (it isn't).

**19. What happens when Flagsmith is unavailable?**
- **Runner:** it retries assignment 3 times, then records `integration_failed` and sends nothing. SDK event-delivery errors are captured, and the run is marked `failed` with delivery "unconfirmed" (the SDK's flush never throws; *audit fix*).
- **Browser:** it times out after 8 s and shows "unreachable". The status reads "connected" only if the flag was actually returned (*audit fix*).

**20. What is genuinely innovative?**
- **Common random numbers:** both algorithms face identical random draws, so a *counterfactual replay* isolates the algorithm.
- Pre-registration enforced in code.
- Contamination isolation through separate environments.
- Incident response treated as an A/B-testable product decision.

**21. How does it differ from an incident dashboard?**
Dashboards show what happened. ZeroHour runs controlled, randomized experiments on *how to respond*, with exposures, conversions and an analysis.

**22. How would it connect to real incident data?**
Fit the scenario parameters (durations, failure and crash rates) from postmortems and monitoring, or replay real incident timelines as scenarios. The experiment pipeline stays the same.

**23. Greatest limitations?**
- The data is synthetic, and the result direction is driven by the assumptions.
- Five services and four scenario families are a simplification.
- The guardrail is not configured in Flagsmith.
- The Flagsmith warehouse status label still says `pending_connection`, although events are ingested and analysed.

**24. How can another developer reproduce it?**
`npm ci`, then follow the "Run the experiment" steps in the README. The run files record the seed, model version and git commit; scenarios are deterministic. Flagsmith assignment is deterministic per identity, so the same run IDs reproduce the same arms.

**25. Can the developer explain the code without AI?**
That is the developer's responsibility. [BEGINNER_EXPLANATION.md](BEGINNER_EXPLANATION.md) walks through every key file, with 15 practice questions.
