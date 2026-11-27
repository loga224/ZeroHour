# Competition compliance — Flagsmith Toggle Wars, Track 01

**Sources** (read 2026-11-27):
- https://www.wemakedevs.org/hackathons/flagsmith
- [/rules](https://www.wemakedevs.org/hackathons/flagsmith/rules)
- [how-to-win blog](https://www.wemakedevs.org/blogs/how-to-win-toggle-wars)
- Flagsmith docs: [coding-agent setup](https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent), [run an experiment](https://docs.flagsmith.com/experimentation/run-an-experiment)

**Statuses:** VERIFIED · IMPLEMENTED BUT NOT VERIFIED · BLOCKED BY EXTERNAL CONFIGURATION · NOT IMPLEMENTED

| # | Requirement (source) | Evidence in ZeroHour | Status | Corrective action |
|---|---|---|---|---|
| 1 | Track 01: "Build an app and run a real A/B test on it with Flagsmith Experimentation" | App plus experiment ZH-001 on the multivariate flag `recovery_strategy` ([src/experiment/runner.ts](../src/experiment/runner.ts)) | IMPLEMENTED BUT NOT VERIFIED | Create a Flagsmith account and run setup, the smoke test and the official cohort |
| 2 | "You don't need real users: simulated traffic is fine" / "Script the visits and events" | Synthetic runner ([scripts/run-experiment.ts](../scripts/run-experiment.ts)) | IMPLEMENTED BUT NOT VERIFIED | Run it with credentials |
| 3 | Track 01 judges: "A clear hypothesis to test" | H₀/H₁ in [PREREGISTRATION.md](PREREGISTRATION.md) and in the UI (Experiment Center) | VERIFIED (documented and shown in the UI) | — |
| 4 | "Versions behind a flag" | `parseAssignment()` maps the flag to the algorithm that actually runs. With no valid assignment the trial is excluded; there is no fallback randomization ([src/experiment/variant.ts](../src/experiment/variant.ts)) | VERIFIED in tests, not yet against live Flagsmith | Live smoke test |
| 5 | "A metric from real events" | `trackEvent('recovery_success_under_120s')` is sent only on a safe recovery | IMPLEMENTED BUT NOT VERIFIED | Smoke test, then check the dashboard |
| 6 | "Results you can explain" | Pre-registration, sensitivity analysis, judge Q&A, official results snapshot pipeline | Docs VERIFIED; results BLOCKED BY EXTERNAL CONFIGURATION | Collect the cohort, then `npm run results:fetch` |
| 7 | "One experiment done well beats many features" | Single experiment, pre-registered, contamination-isolated | VERIFIED (design) | — |
| 8 | Public GitHub repository (rules) | Local git repo with commits; no secrets in history (scanned) | BLOCKED BY EXTERNAL CONFIGURATION | Create a public repo and push |
| 9 | README with setup steps and "how you used Flagsmith" (rules) | [README.md](../README.md) has environment variables, commands, a Flagsmith table and what success looks like | VERIFIED | — |
| 10 | Short demo video of the working project (rules); "two or three minutes"; not recorded in the last hour (blog) | [DEMO_SCRIPT.md](../DEMO_SCRIPT.md) with a shot plan | NOT IMPLEMENTED | Record it after the official results exist, well before 8 PM IST on 29 Nov |
| 11 | "Flagsmith has to be a core part of your project" (rules); "delete Flagsmith … if it behaves identically you have not scored" (blog) | Without Flagsmith: official runs fail (exit 2), live trials are disabled, and Results stays empty. Only labelled local exploration works. | VERIFIED (tests and browser QA in the no-key state) | — |
| 12 | AI assistants allowed; "You have to understand the code you submit and be able to explain it" | [BEGINNER_EXPLANATION.md](BEGINNER_EXPLANATION.md), [JUDGE_QA.md](JUDGE_QA.md) | Docs VERIFIED; understanding depends on the developer | The developer must study both and be able to explain them unaided |
| 13 | Hacking window 26 Nov 08:00 – 29 Nov 20:00 IST; "Late submissions are not accepted" | Repo created 2026-11-27 (git history) | VERIFIED (timing) | Submit early |
| 14 | Teams of 1–4; every member registers | Not checkable from the code | BLOCKED BY EXTERNAL CONFIGURATION | Register on WeMakeDevs |
| 15 | Keys do not belong in the repo (blog) | `.env` git-ignored; history and dist scanned clean; admin access via CLI login only | VERIFIED | — |
| 16 | Stable identifier (blog mistake #1) | Synthetic ids are deterministic per (run, index); visitor id is persisted in localStorage | VERIFIED (unit and UI tests) | — |
| 17 | Exposures on both sides (blog mistake #2) | Exposure is recorded by `getExperimentFlag` for whichever arm is assigned | IMPLEMENTED BUT NOT VERIFIED | Smoke test: check that both arms show exposures |
| 18 | Conversions fire "at the moment the thing actually happens" with the same identifier (blog mistake #3) | The event is sent right after the simulated outcome, using the same `identifier` | IMPLEMENTED BUT NOT VERIFIED | Smoke test |
| 19 | Start multivariate (blog mistake #4) | The flag is created multivariate with a keyed variation from the start | IMPLEMENTED BUT NOT VERIFIED | Setup script |
| 20 | Decide traffic needed before starting; no stopping on a favourable reading (blog) | N = 500, enforced by the runner | VERIFIED (guard code and tests of the cohort guards) | — |
| 21 | SDK minimums: JS ≥ 12.4.0, Node ≥ 9.1.0 (docs) | Installed `@flagsmith/flagsmith` 12.6.0 and `@flagsmith/nodejs` 9.5.0 (`npm ls`) | VERIFIED | — |
| 22 | Warehouse must be connected or events are rejected (docs) | The setup script stops with instructions if there is no warehouse connection | BLOCKED BY EXTERNAL CONFIGURATION | Enable the warehouse in **both** environments |
| 23 | Flush before exit (docs) | Node `close(30000)`; browser `flushEvents()` | IMPLEMENTED BUT NOT VERIFIED | Smoke test |
| 24 | Every variation needs a key (docs) | `feature variant add --key conservative`; the setup script verifies the key | IMPLEMENTED BUT NOT VERIFIED | Setup script |

## Update after live execution (2026-11-27)

These rows are now **VERIFIED** with live evidence ([RESULTS.md](RESULTS.md), [FINAL_AUDIT_REPORT.md](../FINAL_AUDIT_REPORT.md) §15):
- **#1–2:** a real A/B test with simulated traffic. Experiment #1017, 500 units.
- **#4–5:** versions behind the flag; a metric from real events.
- **#6:** results you can explain.
- **#17–19:** both arms exposed (251/249); conversions attributed with the same identifier; multivariate from the start.
- **#22–24:** warehouse ingestion (1,608 = 1,608); flush; keyed variation.

Still open:
- **#8:** public repo.
- **#10:** demo video.
- **#14:** registration.
