# Final judge review — the 22 most dangerous objections, answered from the evidence

**Severity scale:** 🔴 could sink the entry · 🟠 costs points · 🟢 easily answered.
Every answer cites a file. Nothing here was changed to "win" an argument.

| # | Objection | Severity | Fixable now? | Honest answer and evidence |
|---|---|---|---|---|
| 1 | "Is it an experimentation platform or just a dashboard?" | 🟢 | — | It runs a real randomized experiment. `executeTrial` ([src/experiment/runner.ts](../src/experiment/runner.ts)) gets the variant from Flagsmith, runs that algorithm, and sends events. The dashboard displays the results; it doesn't produce them. |
| 2 | "Is Flagsmith essential?" | 🟢 | — | Yes. Without it there is no assignment (we never randomise), no exposure record and no official analysis. The runner exits without keys; the UI shows only labelled local diagnostics. |
| 3 | "Could the experiment work without Flagsmith?" | 🟢 | — | You could rebuild it with another platform, but ZeroHour as built cannot. Assignment, exposure, warehouse and Bayesian analysis all come from Flagsmith. |
| 4 | "Does the simulation favour conservative?" | 🔴 | No; it's inherent | **Yes, structurally.** The rule "a service started before its dependencies may crash" (`onRestartDone` in [aggressive.ts](../src/sim/strategies/aggressive.ts)) is the main driver. Conservative's own costs are real too: analysis and validation time, and services decaying while they wait. Sensitivity: the gap is +1.3 to +21.1 pp, with conservative ahead in 11/11 variants ([SENSITIVITY.md](SENSITIVITY.md)). We state this up front. |
| 5 | "Did the preliminary sweep reveal the winner?" | 🟠 | No (disclosed) | Yes: 90.6% vs 78.5% before the experiment ([METHODOLOGY.md](METHODOLOGY.md) §6). It informed N = 500. The experiment then *confirmed* the model under real randomisation and event ingestion. |
| 6 | "Does pre-registration remove model bias?" | 🟠 | — | No. It prevents *analysis* bias (p-hacking, moving the metric, stopping early). It does nothing about *model* bias. We say so. |
| 7 | "Are synthetic outcomes meaningful?" | 🟠 | — | They are meaningful *as properties of the model*, and that is how we frame them. They are not measurements of real servers. |
| 8 | "Why 120 s?" | 🟢 | — | A round "two-minute" objective that sits between the strategies' typical times, so it measures the trade-off. It was fixed before data ([PREREGISTRATION.md](PREREGISTRATION.md)). It is arbitrary, as all objectives are. |
| 9 | "Why 500 units?" | 🟢 | — | Above Flagsmith's 50-per-arm minimum, with a standard error of about 3 pp for a ~10 pp expected gap, and well inside the free quota. It was fixed in advance and enforced by the runner. |
| 10 | "Are the units independent?" | 🟢 | — | Each unit has its own identity and its own seeded draws (`hashSeed(seed, index)`), and the units don't interact. Flagsmith buckets each identity independently. |
| 11 | "Does the uncertainty include model uncertainty?" | 🟠 | — | No. The credible and confidence intervals cover sampling noise only. The sensitivity table is our partial answer to assumption uncertainty. |
| 12 | "Could different assumptions reverse it?" | 🟠 | — | Not in the 11 variants we tried, but a fragility far below our range would shrink the gap toward zero, and other untested mechanisms could reverse it. We don't claim robustness beyond what we tested. |
| 13 | "Why is aggressive faster when it succeeds?" | 🟢 | — | It restarts everything in parallel and skips graph analysis and per-service validation. When nothing crashes, that saves time. |
| 14 | "Isn't 'median of successes' biased?" | 🟠 | ✅ analysed | Partly, because aggressive's successes lean easier. But it is faster within every incident type, and faster with failures counted as never recovered (38.0 vs 47.5 s). See the exploratory check in [FINAL_PROFESSOR_REVIEW.md](FINAL_PROFESSOR_REVIEW.md). |
| 15 | "Is counterfactual replay valid?" | 🟢 | — | Yes, as a diagnostic. Common random numbers mean the same incident and the same draws, so only the algorithm differs. It is never counted as experimental data. |
| 16 | "How was contamination prevented?" | 🟢 | — | Separate environments (website and smoke tests in Development; only the runner in Production). Guards refuse mixed keys. Unique identities per run, an idempotency ledger, and visitor trials off. The Production warehouse shows exactly 1,608 events and none after the run. |
| 17 | "Proof Flagsmith received events?" | 🟢 | — | The warehouse reports `total_events_received = 1608`, equal to the 1,608 the runner sent. Flagsmith's results API returns 251/249 exposures and 192/233 conversions, exactly our records ([RESULTS.md](RESULTS.md)). This was re-checked read-only on 28 Nov. |
| 18 | "Why does the warehouse still say pending_connection?" | 🟠 | Not by us | **Unknown.** Events are ingested and analysed regardless. We report it rather than guess. |
| 19 | "What would real validation need?" | 🟢 | — | Calibrate durations and failure rates from real postmortems and traces, then run the same flag-driven experiment in staging with fault injection. |
| 20 | "How much was AI-written?" | 🟠 | — | Most of the code and docs. The rules allow it. The developer directed the work, made and authorized the decisions and accounts, and must be able to explain it ([COMPLETE_TECHNICAL_GUIDE.md](COMPLETE_TECHNICAL_GUIDE.md)). |
| 21 | "Can the developer defend it?" | 🔴 | ✅ by studying | Only with preparation. Study plan: [JUDGE_QUICK_REVISION.md](JUDGE_QUICK_REVISION.md) and [MOCK_INTERVIEW.md](MOCK_INTERVIEW.md). |
| 22 | "Does it qualify for Track 01?" | 🟢/🟠 | — | It builds an app and runs a real A/B test with Flagsmith Experimentation, which matches "Build an app and run a real A/B test on it with Flagsmith Experimentation". "Simulated traffic is fine" is explicit. The uncertainty is whether simulated *outcomes*, not just simulated *traffic*, satisfy a strict reading. The rules don't say; see [FINAL_COMPETITION_COMPLIANCE.md](FINAL_COMPETITION_COMPLIANCE.md). |

## The distinction we never hide
ZeroHour **measures behaviour generated by a predefined simulation**. It does **not discover** real-world recovery behaviour. The randomisation, exposures, conversions and analysis are real; the incidents are not.

## Overall qualitative judgement (internal)
- **Deserves a shortlist:** plausibly, on methodology, Flagsmith depth and honesty.
- **Credible prize strengths:**
  - textbook Track 01 execution
  - exact reconciliation
  - contamination control
  - counterfactual replay
- **Biggest weakness:** the result is largely implied by the model.
- **Why a judge might reject it:** they want real users or real systems; or the live Q&A goes poorly.
- **Why a judge might recommend it:** it is the kind of experiment Flagsmith built Experimentation for, done carefully and explained candidly.
- We cannot estimate a probability of winning; the competitors and the judges' preferences are unknown.

**Three improvements still possible before the deadline**
1. Practise the Q&A, so you can explain objections 4–7 and 20 in your own words.
2. Add one genuine screenshot of the Flagsmith dashboard for #1017 to the README (manual; needs your login).
3. Optionally, re-voice the video yourself using the silent cut and the script.
