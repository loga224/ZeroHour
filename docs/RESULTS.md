# ZH-001 Results (official cohort)

> Simulated incidents under the frozen model `zh-sim-1.0.0`. These numbers describe the **model**, not real infrastructure. See [SENSITIVITY.md](SENSITIVITY.md).

| Item | Value |
|---|---|
| Flagsmith experiment | #1017 "ZH-001 Incident Recovery Strategy Optimization" (Production environment) |
| Official run | `r20261127064411-20261127` · seed 20261127 · 500 requested · commit `347a8e8c` (clean: true) · deviation: none |
| Run status | completed · completed 500 · excluded 0 · integration failed 0 · cancelled 0 |
| Events | 1608 recorded locally, flush `flushed`, SDK delivery errors 0. The Production warehouse reported the same total received (checked with `scripts/check-warehouse.ts`). |
| Flagsmith results as of | 2026-11-27T06:46:53.695859Z (fetched 2026-11-27T06:46:54.188Z; `is_final: false`; experiment still running) |

## Official Flagsmith analysis (Bayesian)

| Variation | Exposed identities | Converted (safe ≤120 s) | Rate |
|---|---|---|---|
| control = aggressive | 251 | 192 | 76.5% |
| conservative | 249 | 233 | 93.6% |

- **Relative lift** of conservative vs control: **22.3%**, with a 95% credible interval of **13.0% to 31.6%**. This is a relative lift, not percentage points.
- **Chance to beat control:** **99.9999%**. That is above Flagsmith's 95% "winning" threshold, and the credible interval excludes 0.
- **Sample-ratio check:** Flagsmith returned `srm_p_value: null`. App-side, 251/249 gives z = 0.09, with no mismatch flagged.

## Reconciliation: Flagsmith vs local trial records

| Quantity | Flagsmith | Local records | Match |
|---|---|---|---|
| Exposed — control (aggressive) | 251 | 251 | ✅ |
| Exposed — conservative | 249 | 249 | ✅ |
| Exposure timeseries — control | 251 | 251 | ✅ |
| Exposure timeseries — conservative | 249 | 249 | ✅ |
| Converted — control | 192 | 192 | ✅ |
| Converted — conservative | 233 | 233 | ✅ |
| Relative lift | 0.223289 | 0.223289 | ✅ |

**Overall: all quantities match exactly.**

## App-side descriptive statistics (frequentist, secondary)

| Metric | Aggressive (control) | Conservative |
|---|---|---|
| Safe recovery ≤120 s | 76.5% (Wilson 95% CI 70.9%–81.3%) | 93.6% (89.8%–96.0%) |
| Overall recovery (any time) | 77.7% | 99.6% |
| Mean / median / p90 time to recovery (successful) | 40.3 s / 31.6 s / 84.2 s | 61.0 s / 47.4 s / 110.2 s |
| Units with a secondary failure (guardrail) | 53.8% (135) | 19.3% (48) |
| Mean retries per unit | 1.46 | 0.33 |

- **Absolute difference** (conservative − aggressive): **+17.1 pp**, Newcombe 95% CI +11.0 pp to +23.2 pp.
- **Guardrail difference:** -34.5 pp, 95% CI -42.0 pp to -26.3 pp. **Guardrail not breached**: the pre-registered rule breaches only if conservative's rate is higher and the CI lies entirely above +5 pp.
- **Verdict (app-side, descriptive):** The 95% interval for the difference excludes zero, favouring conservative. This is conditional on the simulation model; confirm with the official Flagsmith result.

### Scenario breakdown (exploratory, not separately powered)

| Scenario | Aggressive safe rate (n) | Conservative safe rate (n) |
|---|---|---|
| API Gateway Failure | 96.7% (61) | 100.0% (61) |
| Database Outage | 47.0% (66) | 80.6% (72) |
| Authentication Failure | 76.9% (65) | 98.1% (52) |
| Payment Service Failure | 88.1% (59) | 98.4% (64) |

## Interpretation

- **What the result establishes.** Under the frozen simulation model, with randomized Flagsmith assignment, conservative dependency-aware recovery achieved a higher safe-recovery rate within 120 s than aggressive parallel recovery. Flagsmith's chance to beat control is effectively 100%, and its credible interval excludes zero. Aggressive was faster when it succeeded (median 31.6 s vs 47.4 s), which is the speed/safety trade-off.
- **What it does not establish.** That conservative recovery is better on real infrastructure. The model's assumptions, especially the crash risk of starting a service before its dependencies are ready, largely determine the direction of this result ([SENSITIVITY.md](SENSITIVITY.md)). The scenario cells are exploratory.
- **Plan adherence.** N = 500 and seed 20261127, as pre-registered. One cohort, no early stopping, no exclusions.
