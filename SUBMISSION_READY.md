# ZeroHour — submission form answers (ready to paste)

**Nothing has been submitted on your behalf.** The official form is behind the WeMakeDevs sign-in, so its exact fields and character limits could not be inspected (checked 28 Nov 2026). The schedule says only: *"Send in your repo, README and demo video before this."* Use whichever answers below match the fields you see. Each one has a short and a long version where it helps.

## Links (all verified without login on 28 Nov 2026)

| Field | Value |
|---|---|
| Project name | ZeroHour — Experimental Incident Recovery Intelligence |
| Tagline | Recover faster. Prove it's safer. |
| Track | **Track 01 — Test Something Real** |
| GitHub repository | https://github.com/loga224/ZeroHour |
| Live application | https://zerohour-ochre.vercel.app |
| Demo video (YouTube, Unlisted, 2:37) | https://youtu.be/uEYACNhGpag |
| Official experiment | Flagsmith experiment #1017 (Production environment) |
| Deadline | **29 Nov 2026, 8:00 PM IST** ("Late submissions are not accepted") |

---

## Short description (1–2 sentences)
ZeroHour uses Flagsmith Experimentation to A/B test two incident-recovery strategies, aggressive parallel restarts and conservative dependency-aware recovery, on reproducible simulated outages. In 500 pre-registered trials, conservative recovery was safe within 120 seconds far more often (93.6% vs 76.5%), at the cost of speed.

## Standard description (~200 words)
When production breaks, on-call engineers must choose between restarting everything at once, which is fast but can cascade, and recovering in dependency order, which is safer but slower. Teams usually decide by instinct, because you cannot run a controlled experiment during a real outage.

ZeroHour is an incident-recovery lab where you can run one. A discrete-event simulator models five dependent services and four incident types. Two genuinely different recovery algorithms sit behind one Flagsmith multivariate flag, `recovery_strategy`. Flagsmith assigns each incident a strategy (50/50) and records the exposure. It receives a `recovery_success_under_120s` conversion only when every service is restored, health checks pass, nothing is left broken, and recovery takes 120 simulated seconds or less.

We pre-registered and ran 500 trials (experiment #1017):
- Conservative reached 93.6% safe recovery vs 76.5% for aggressive: +17.1 points, or a +22.3% relative lift (Flagsmith 95% credible interval +13.0% to +31.6%).
- Secondary failures fell from 53.8% to 19.3%.
- Aggressive stayed faster when it succeeded (median 31.6 s vs 47.4 s).
- Flagsmith's counts matched our local records exactly.

The incidents are simulated, so the result describes the model, not real servers. We publish a sensitivity analysis showing which assumptions drive it.

## Detailed description (~500 words)
**The problem.** Incident response forces a trade-off between speed and safety. Aggressive recovery restarts every affected service in parallel and attaches traffic as soon as possible. Conservative recovery analyses the dependency graph, restores foundations first, and validates each step. Which is better depends on conditions, and teams rarely have controlled evidence.

**The solution.** ZeroHour turns that choice into a randomized experiment.
- **Simulator.** A deterministic discrete-event simulator (virtual clock, priority queue) models a gateway, authentication, payments, a database and a cache as a dependency graph.
- **Incidents.** Four incident families (gateway, database, auth and payment failures) at three severities are generated from a seed and an index *before* any variant is known. Every random draw is pre-sampled, so both algorithms face identical luck.
- **Strategies.** The aggressive strategy risks premature activation, where a service started before its dependencies crash. The conservative strategy pays analysis and validation time, and services left waiting can decay. Neither strategy is given a success probability; outcomes emerge from simulated actions.

**Flagsmith is the experiment.**
- **The flag.** The multivariate flag `recovery_strategy` decides which algorithm runs: the control value is `aggressive`, and the keyed variation is `conservative`.
- **Events.** Each synthetic incident is a unique identity. `getExperimentFlag` records the exposure at the moment the strategy is used. `trackEvent` sends the primary conversion only for a safe recovery, plus a guardrail event and an audit event.
- **Analysis.** Flagsmith's warehouse and Bayesian engine produce the official result.
- **Isolation.** The public website and smoke tests use a separate Development environment, so they can never contaminate the Production experiment.
- **Without Flagsmith,** ZeroHour cannot assign, expose or analyse anything.

**Method.**
- **Pre-registration.** The plan was frozen and git-tagged before any data: 500 units, seed 20261127, a 50/50 split, the outcome definition, the exclusion rules and the analysis plan.
- **Enforced in code.** The runner refuses a different sample size or seed, a second cohort, or uncommitted code. Each run records its git commit.

**Results (Flagsmith #1017).**

| Metric | Aggressive (control) | Conservative |
|---|---|---|
| Safe recoveries | 192/251 (76.5%) | 233/249 (93.6%) |
| Secondary failures | 53.8% | 19.3% |
| Median recovery time when successful | 31.6 s | 47.4 s |

- **Flagsmith (Bayesian):** relative lift +22.3%, 95% credible interval +13.0% to +31.6%, chance to beat control 99.9999%.
- **App-side (frequentist):** +17.1 percentage points (95% CI +11.0 to +23.2).
- **Delivery:** all 1,608 events arrived, and Flagsmith's exposures and conversions match our local trial records exactly.

**Counterfactual replay.** You can rerun any incident with the other algorithm and see the same outage succeed or fail. Replays are diagnostic only and are never sent to Flagsmith.

**Honest limitations.**
- The incidents are synthetic. The result describes the model, not real infrastructure.
- Our sensitivity analysis shows the model's main assumption drives the direction of the result. That assumption is that services started too early may crash. Halving that risk nearly closes the gap.
- The next step is to calibrate the scenarios against real incident traces and to test in staging.

## Why Flagsmith? (how it is used)
- **The flag is the experiment.** Flagsmith's deterministic per-identity bucketing decides each incident's strategy, so ZeroHour has no randomisation of its own.
- **Exposure at the point of use.** `getExperimentFlag(flag, identity)` records the exposure.
- **Conversions.** `trackEvent` sends `recovery_success_under_120s` with the same identifier, and only on a safe recovery. A failure is an exposure with no conversion.
- **Analysis.** Flagsmith's warehouse and Bayesian engine produce the official lift, credible interval and chance to beat control.
- **Setup.** The flag, the keyed variation, the metric and two experiments (demo #973 and official #1017) were created with Flagsmith CLI v2 and the documented API.
- **Isolation.** Development (website and smoke tests) and Production (official cohort only) are separate environments.

## What makes ZeroHour innovative
- **A/B testing incident-response playbooks,** not UI copy.
- **Common random numbers.** Both strategies see identical incidents and identical random draws, which makes counterfactual replay a fair, controlled comparison.
- **Pre-registration enforced in code,** with git provenance in every run record.
- **Exact reconciliation:** Flagsmith's counts and the local trial records agree to the last unit.
- **Honest science:** a published sensitivity analysis and a selection-bias check on the speed metric.

## Challenges we ran into (all genuine)
- **The CLI hung on Windows.** The Flagsmith CLI's npm shim hung inside scripted PowerShell, so we call the native binary directly.
- **A copied example value broke the control arm.** The guide's example `feature_state_value: "control"` would have broken every control trial. We caught it in an audit and used `aggressive`.
- **The SDK's flush never reports failures.** We capture the SDK's log output to detect dropped event batches.
- **Keeping the data clean.** Smoke tests and website visitors had to be kept out of the official cohort, so we used two environments plus guards in the runner.
- **Warehouse status.** The Flagsmith warehouse still reports `pending_connection` even though it received and analysed every event. This is still unexplained, and we disclose it.

## What we learned
- **Experiment design:** pre-registration, defining exposure and conversion, sample-ratio checks, and the difference between a Bayesian credible interval and a frequentist confidence interval.
- **Validity:** a randomized test can be perfectly *internally* valid while its *external* validity depends entirely on the model.
- **SDK behaviour:** event delivery must be verified, not assumed.

## Future scope (not built yet)
- Calibrate scenario parameters from real incident postmortems and monitoring traces.
- Run controlled experiments in staging environments.
- Add more strategies (circuit-breaker-first, canary restarts) as extra flag variations.
- Set service-specific recovery objectives.

## Tech stack
React 18, TypeScript (strict), Vite, Tailwind CSS, Recharts · Flagsmith Node SDK 9.5, JavaScript SDK 12.6 and CLI 2.0 · Vitest (59 tests) · Playwright with Google Chrome (66/66 browser checks on the live site) · Vercel · GitHub.

## AI-assisted development disclosure
ZeroHour was developed by Loganathan R using AI-assisted software engineering tools for implementation, testing, debugging and documentation. The hackathon rules allow this.
- **Loganathan R** chose the idea and track, set up and authorized the Flagsmith, GitHub and Vercel accounts, approved the experiment plan, reviewed the results, and published the video.
- **The AI tools** produced most of the code, tests and documentation.
- **The video narration** is a synthetic text-to-speech voice, and the video says so.

## Limitations (keep this in)
- All incidents are simulated. The result holds for the frozen model and does not prove real-world superiority.
- The dependency assumptions favour careful recovery. Sensitivity analysis shows the gap ranges from +1.3 to +21.1 points depending on the crash-risk assumption, though the direction never reversed in the variations tested.
- The guardrail is analysed app-side, because Flagsmith's API value for "lower is better" metrics is undocumented.

---

## Your remaining steps
1. **Sign in at https://www.wemakedevs.org/hackathons/flagsmith** and confirm you are **registered** (every team member must register).
2. Open the submission form, select **Track 01**, and paste the answers above.
3. Use the three links in the table at the top.
4. Before pressing submit, check the form preview and that each link opens in a private window.
5. Submit before **29 Nov, 8:00 PM IST**, then save the confirmation (screenshot or email).
