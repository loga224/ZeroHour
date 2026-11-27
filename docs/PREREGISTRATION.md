# ZH-001 Pre-registration

This plan was fixed **before any official data was collected**. It is committed and tagged in git as `zh001-prereg`. The official runner ([scripts/run-experiment.ts](../scripts/run-experiment.ts)) enforces it: any deviation needs a written `--deviation "<reason>"`, which is stored in the run record.

| Item | Pre-registered value |
|---|---|
| Model version | `zh-sim-1.0.0` ([src/sim/config.ts](../src/sim/config.ts)) |
| Code | git tag `zh001-prereg`. Each run file also records its exact `gitCommit` and whether the tree was dirty (official runs refuse a dirty tree). |
| Flag / arms | `recovery_strategy`. Control = the flag value `aggressive`; treatment = the variation with key `conservative`. |
| Allocation | 100% rollout, 50/50 split, assigned by Flagsmith. |
| Environment | The official Flagsmith environment (e.g. *Production*) is used **only** by the official runner. The website and smoke tests use the separate *demo* environment (e.g. *Development*). |
| Unit | One synthetic identity `zh001-<runId>-<index>` = one incident = one outcome. |
| Sample size | **500** units, run once. There is no early stopping and no top-up based on interim results. |
| Seed | **20261127**. Scenario `i` = `generateScenario(20261127, i)`, generated before the variant is fetched. |
| Scenario distribution | Uniform over the 4 families. Severity: low 35%, medium 40%, high 25%. Independent of the variant. |
| Primary outcome | `recovery_success_under_120s`. All of these must hold: affected services restored, health checks passed, no unresolved secondary failure, and virtual duration ≤ 120 s (exact time; inclusive). |
| Guardrail (app-side) | Share of units with ≥1 secondary failure. The treatment fails the guardrail if the 95% Newcombe interval of (conservative − aggressive) lies entirely above +5 pp. This is **not** configured as a Flagsmith metric, because the API spelling for "lower is better" directions is undocumented. |
| Exclusions | Recorded with a reason and never silently dropped: `not_in_experiment` (no exposure recorded), `flag_disabled`, `flag_default_handler`, invalid or mismatched variant, `assignment_failed` (after 3 attempts). |
| Missing outcomes | Every enrolled unit gets a simulated outcome; there is no outcome filtering. If the SDK logs event-delivery errors, the run is marked `failed` with delivery "unconfirmed" and reconciled against Flagsmith's exposure and conversion counts before interpretation. An interrupted run is completed with `--resume <runId>`, using the same identities for the remaining indices only. |
| Primary analysis | The official Flagsmith Bayesian analysis (chance to beat control and 95% credible interval). Interpretation follows Flagsmith's own thresholds: >95% is winning, <5% is losing, anything else is inconclusive. If the credible interval includes 0, the result is reported as inconclusive. |
| Secondary analysis | App-side descriptive statistics only: Wilson 95% CIs per arm, the Newcombe 95% CI for the difference, mean/median/p90 TTR, and an exploratory per-scenario breakdown. |
| Sample-ratio check | Flagsmith's SRM warning. App-side check: \|z\| > 3.29 with n ≥ 100. |

## Why 500 units

- **Flagsmith minimum.** Flagsmith reports "collecting data" until each arm has ≥ 50 identities and ≥ 5 conversions. 500 units gives about 250 per arm.
- **Expected precision.** The paired model sweep ([METHODOLOGY.md](METHODOLOGY.md) §6), which informed expectations, suggested a gap of roughly 10 pp around a ~80–90% success rate. With 250 per arm, the standard error of the difference is ≈ 3.2 pp, enough to estimate a gap of that size with a confidence interval well clear of zero. A much smaller true gap would still give an honest, wide interval.
- **Quota and time.** About 500 flag evaluations plus ~1,000 events is far inside Flagsmith's free-tier request volume. At 6 requests/second the run takes about 2 minutes.

## Why 120 seconds

120 s is a round, plausible "two-minute" recovery objective for a small service graph. It also sits between the two strategies' typical recovery times, so it measures the speed/safety trade-off rather than something either strategy always or never meets. It was fixed before any data was collected and will not be changed after seeing results.

## What the result can and cannot establish

- **Can:** a randomized, correctly instrumented comparison of the two algorithms **under the frozen simulation model**. Flagsmith provides the assignment, exposure records and analysis.
- **Cannot:** evidence about real infrastructure. The sensitivity sweep ([SENSITIVITY.md](SENSITIVITY.md)) shows that the direction of the safety gap follows from the modeled mechanisms, chiefly the crash risk of starting a service before its dependencies are ready.
