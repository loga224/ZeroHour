# Mock judging scorecard — INTERNAL assessment

> **Re-scored after live execution (2026-11-27, internal, not a prediction):** Use of Flagsmith **20** (+6: live experiment #1017 run, exact reconciliation, isolated environments), Impact **15** (unchanged: still a synthetic model), Creativity **18**, Demo video **0** (still not recorded). **Total 53/100.** The video is now by far the highest-value remaining item. The original pre-execution assessment follows.

> This is an internal, critical self-assessment written on 2026-11-27, before any live Flagsmith data or demo video existed. It is **not** a prediction of official judging. Scores reflect the current state of the repo, not its potential.

| Criterion | Score /25 | Main reason |
|---|---|---|
| Use of Flagsmith | **14** | Deep, correct integration design, but there is no live verification or results yet |
| Impact | **15** | Real decision problem, but it runs on a synthetic model only |
| Creativity | **18** | Uncommon domain for A/B testing; counterfactual replay; pre-registration enforced in code |
| Demo video | **0** | Not recorded |
| **Total** | **47 / 100** | Rises substantially once the experiment runs and the video exists |

## Use of Flagsmith — 14/25
- **Evidence:**
  - The flag value decides the algorithm (`parseAssignment` → `simulate`).
  - `getExperimentFlag` / `trackEvent` / `close` in the runner; `getAllFlags` / `getExperimentFlag` / `trackEvent` / `flushEvents` in the browser.
  - Setup uses the official CLI and the documented API payloads.
- **Strengths:**
  - The "delete Flagsmith" test fails properly: nothing official works without it.
  - Correct conversion semantics (no success event for a failure).
  - Dedupe and cohort isolation.
- **Weaknesses:**
  - Nothing is verified against a live Flagsmith instance yet.
  - The guardrail is not configured as a Flagsmith metric.
- **Deductions:** −8 for no live evidence; −3 for the unverified setup script (CLI JSON field names are unknown until it runs).
- **Highest-value improvement:** run the setup, smoke test and official cohort; show the Flagsmith dashboard in the video.

## Impact — 15/25
- **Evidence:** the speed-vs-safety recovery trade-off is a genuine SRE decision; the README explains it.
- **Strengths:** clear audience (SRE/on-call teams); outputs are exportable.
- **Weaknesses:**
  - A synthetic model whose result direction is largely set by its assumptions ([SENSITIVITY.md](SENSITIVITY.md)).
  - No path to real data yet.
- **Deductions:** −7 synthetic-only; −3 no demonstrated user workflow beyond the lab.
- **Highest-value improvement:** in the video, frame it as "how you'd test a runbook change" and show the sensitivity table honestly.

## Creativity — 18/25
- **Strengths:**
  - Incident recovery as an experiment is unusual next to signup-form tests.
  - Common-random-number counterfactual replay.
  - Pre-registration guards in the runner.
- **Weaknesses:** a simulation dashboard aesthetic is familiar.
- **Deductions:** −7 for the familiar presentation and the model-driven result.
- **Highest-value improvement:** lead the demo with the counterfactual replay (same incident, two algorithms, different fates).

## Demo video — 0/25
- Not recorded. [DEMO_SCRIPT.md](../DEMO_SCRIPT.md) provides a shot plan.
- **Highest-value improvement:** record a 2–3 min video after the official results exist, with most of the time on the working app and the Flagsmith dashboard. Don't leave it to the last hour.

## Track 01 checklist
| Track 01 ask | Status |
|---|---|
| Clear hypothesis | ✅ pre-registered |
| Versions behind a flag | ✅ implemented, ⏳ live verification |
| Metric from real events | ⏳ implemented, needs a live run |
| Results you can explain | ⏳ explanation ready; results pending |
| One experiment done well | ✅ single, isolated, pre-registered |

**Projected after the developer's actions** (still an internal estimate, not a prediction): live results plus a good video could plausibly bring Use of Flagsmith to ~21, Impact to ~17 and the Demo to ~18–21.
