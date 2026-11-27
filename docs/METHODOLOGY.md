# ZH-001 Methodology (pre-registered)

> The binding plan, enforced in code, is in [PREREGISTRATION.md](PREREGISTRATION.md). The assumption sensitivity sweep is in [SENSITIVITY.md](SENSITIVITY.md).

This file was written **before** the official cohort was collected. The simulation parameters are frozen as `zh-sim-1.0.0` ([`src/sim/config.ts`](../src/sim/config.ts)). Any change to them requires a new `CONFIG_VERSION`, and analysis pools only one version at a time.

## 1. Design

| Item | Value |
|---|---|
| Experiment | ZH-001 — Incident Recovery Strategy Optimization |
| Flag | `recovery_strategy` (multivariate) |
| Control | flag value `aggressive` (Flagsmith reserves the key `control` for the flag's own value) |
| Treatment | variation key/value `conservative` |
| Rollout / split | 100% / 50:50 |
| Assignment | Flagsmith deterministic per-identity bucketing. ZeroHour never randomises assignment. |
| Unit | one anonymous identity = one incident = one outcome |

## 2. Hypotheses

- **Question.** Which strategy achieves the highest safe recovery rate within a 120-second simulated objective?
- **H₀.** There is no meaningful difference in the primary success rate under the modeled incident distribution.
- **H₁.** The primary success rates differ under the modeled incident distribution.

## 3. Metrics

**Primary — `recovery_success_under_120s`** (occurrence, higher is better). It is sent only when all of the following hold:
1. every affected service is restored
2. the required health checks pass
3. no secondary failure is left unresolved
4. virtual recovery duration ≤ 120 s (inclusive)

A failed trial sends no success event. The denominator is all exposed units. At most one success event is sent per identity.

**Guardrail — `secondary_failure_occurred`** (lower is better; **analysed app-side**). The event is sent to Flagsmith, but it is not configured as a Flagsmith experiment metric, because the API spelling for "decrease" directions is undocumented and we don't guess API values. A trial counts as one if any of these happened:
- a cascading crash
- a decayed degraded service
- replica inconsistency
- a failed post-activation health check

*Guardrail rule (fixed in advance):* the treatment fails the guardrail if its secondary-failure rate is higher than control's **and** the 95% Newcombe interval of the difference lies entirely above +5 percentage points.

**Audit — `incident_completed`** (value = virtual duration). This is sent for every completed trial so that completion can be checked.

**Secondary (app-side, descriptive):**
- mean, median and p90 time to recovery (successful recoveries)
- overall success (ignoring the 120 s limit)
- retries per trial
- per-scenario safe rates

## 4. Data generation and integrity

- **Scenario independence.** Scenario `i` of run seed `s` is `generateScenario(s, i)`, computed *before* calling `getExperimentFlag`. The variant is not a parameter of the generator. The four scenario families come from a uniform draw.
- **Identities.** Synthetic identities follow `zh001-<runId>-<index>`. They are unique per run, so repeated runs add new units instead of re-measuring old ones. Each web visitor contributes at most one official trial (`zh-web-<uuid>`, localStorage ledger).
- **Deduplication.** An idempotency ledger keyed by `identity:event` blocks duplicate events and counts them. Flagsmith also deduplicates exposures per identity.
- **Exclusions.** Exclusions are recorded, never silently dropped:
  - `not_in_experiment`: the SDK reports `inExperiment=false`, so no exposure is recorded
  - invalid or default variant values
  - assignment failures after 3 attempts with exponential backoff
- **No outcome filtering.** Every completed trial is kept, whatever its outcome.
- **Not in the experiment:** Explore runs, counterfactual replays and the local Web-Worker diagnostic. None of them sends anything to Flagsmith.
- **Environment isolation.** The official cohort uses its own Flagsmith environment. Smoke tests and the public website (including optional live visitor trials) use a separate demo environment. `resolveCohort` ([scripts/lib/cohort.ts](../scripts/lib/cohort.ts)) refuses mixed-up keys.
- **Outcome evaluation.** The 120 s rule is evaluated on the exact virtual time; records store it rounded to 0.01 s. The audit made this change and verified that it changed none of the 8,000 sweep outcomes, so the model version stays `zh-sim-1.0.0`.

## 5. Analysis plan

- **Official decision.** Flagsmith's Bayesian analysis: chance to beat control and a 95% credible interval. The app shows the raw results API snapshot with its timestamp.
- **App-side descriptive statistics:**
  - Wilson 95% score interval per arm
  - Newcombe hybrid score interval for the difference (conservative − aggressive)
  - relative lift, shown only when the control rate is above 0
- **Minimum sample.** The app makes no difference statement below 50 eligible units per arm, matching Flagsmith's own "collecting data" threshold.
- **Wording of the verdict:**
  - interval includes 0 → "no reliable difference"
  - interval excludes 0 → "descriptive difference, conditional on the model; confirm with Flagsmith"
- **Sample-ratio check.** A |z| > 3.29 warning (≈ p < 0.001) when the total is ≥ 100.
- **Sub-groups.** Per-scenario cells are exploratory.

## 6. Pre-freeze model sanity sweep (not experiment data)

Before freezing, `npm run calibrate -- --n 4000 --seed 7` ran **both** strategies on the same 4,000 scenarios, as a paired counterfactual with no Flagsmith involvement. The purpose was to make sure neither algorithm wins trivially in every case. The output on 2026-11-27 was:

| Paired sweep (diagnostic) | safe ≤120s | overall success | trials w/ secondary failure | median TTR |
|---|---|---|---|---|
| aggressive | 78.5% | 79.9% | 57.4% | 32.8 s |
| conservative | 90.6% | 98.9% | 19.7% | 48.3 s |

The model shows a real trade-off:
- Aggressive is faster when it works.
- Conservative is safer but slower.
- Gateway failures are close to a tie.
- High-severity database outages are hard for both.

**Transparency note.** This sweep informed our expectations, and the choice of N = 500, before the experiment. The follow-up sensitivity analysis ([SENSITIVITY.md](SENSITIVITY.md)) shows that the direction of the safety gap held in every perturbation we tried; fragility mattered most. The official experiment is therefore a **randomized evaluation of the frozen model**, not independent validation of real-world behaviour.

The experiment results will **not** be these numbers: the experiment observes each unit under a single, Flagsmith-assigned strategy. This sweep is reported for transparency, because it shows what the model predicts. The experiment's job is to confirm, with real assignment and event ingestion, what the Flagsmith analysis concludes.

## 7. Limitations

- All conclusions are **conditional on the simulation model.** They do not show that either strategy works better on real infrastructure.
- The parameter ranges are plausible but invented. A different calibration could reverse the conclusion.
- Flagsmith's analysis treats synthetic identities as independent users. That holds by construction here, because draws are independent per index.
