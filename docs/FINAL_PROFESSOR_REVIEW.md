# Final "professor panel" review — internal, strict, evidence-based

> **Internal assessment written 28 Nov 2026.** These scores are not official hackathon scores and not a prediction of the result. Each one cites evidence in this repository.

| Reviewer | Internal score /100 | One-line verdict |
|---|---|---|
| 1. Computer science | **78** | Clean, deterministic simulation; the model itself is small and hand-tuned |
| 2. Software engineering | **82** | Strict types, modular, well tested; AI-generated breadth means many files for one person to defend |
| 3. DevOps and cloud | **62** | The problem is real, but the infrastructure is a five-node toy with no real telemetry |
| 4. Research and statistics | **70** | Exemplary procedure; the conclusion is largely implied by the model's assumptions |
| 5. Cybersecurity | **85** | Disciplined secret handling and environment isolation; dev-only vulnerabilities remain |
| 6. UI/UX | **78** | Coherent, accessible, responsive; dense for a first-time judge |
| 7. Hackathon judge | **74** | A strong Track 01 story told honestly; "real" here means a real *experiment* on *simulated* outcomes |
| **Overall (unweighted mean)** | **≈76** | A credible, honest entry whose ceiling is limited by its synthetic world |

---

## 1. Computer science — 78
- **Impressive**
  - A real discrete-event simulator. `VirtualClock` in [src/sim/engine.ts](../src/sim/engine.ts) keeps a time-ordered queue with FIFO tie-breaking.
  - **Common random numbers.** `generateScenario` in [src/sim/scenarios.ts](../src/sim/scenarios.ts) pre-samples every random draw per (service, attempt), so the two algorithms face identical luck.
  - Graph handling: cycle validation, and dependency levels by memoised depth (`recoveryLevels` in [src/sim/graph.ts](../src/sim/graph.ts)).
  - Seeded mulberry32 with FNV-1a seed hashing ([src/sim/rng.ts](../src/sim/rng.ts)), so runs are reproducible bit-for-bit.
- **Ordinary**
  - The queue is a sorted array with O(n) insertion. That's fine at this size, but not a heap.
  - Five services and four scenario families.
- **Weak**
  - The mechanisms are hand-written rules with invented parameter ranges ([src/sim/config.ts](../src/sim/config.ts)). For example, the premature-start crash probability equals a sampled "fragility".
  - Nothing is fitted to data.
- **Likely misunderstanding to avoid:** "deterministic" here means *reproducible given the seed*. It does not mean the outcomes are realistic.
- **Expert criticism:** the model can only discover consequences of rules its author wrote.

## 2. Software engineering — 82
- **Impressive**
  - TypeScript strict mode with `noUncheckedIndexedAccess`.
  - Clear module boundaries: `src/sim` (pure), `src/experiment` (SDK-agnostic runner), and the UI.
  - 59 Vitest tests, including audit regressions, plus a 66-check real-browser QA suite run against the live site in Chrome.
  - Idempotency ledger, input clamping, resume support, and SDK log capture.
- **Ordinary:** React + Vite + Tailwind, and hash routing with no router library.
- **Weak**
  - Many scripts and documents. The breadth comes from AI assistance, so the developer must study it to defend it.
  - On 28 Nov a UI test was found to rely on a loading-state race. It was fixed to wait on deterministic data.
  - Dev-tooling vulnerabilities in Vite 5 and Vitest 2.
- **What would block a win:** none on engineering grounds. The risk is the developer being unable to explain the code.

## 3. DevOps and cloud — 62
- **Impressive**
  - The trade-off is genuine and familiar to SREs.
  - Feature flags are used to switch *behaviour*, which is their real operational purpose.
  - Production and Development environments are isolated, with guards in code (`resolveCohort` in [scripts/lib/cohort.ts](../scripts/lib/cohort.ts)).
- **Weak**
  - "Restart", "validate" and "health check" are random draws, not orchestration of real processes.
  - No circuit breakers, no load shedding, no partial traffic and no autoscaling.
  - Recovery objectives are a single 120 s threshold.
  - The deployment is a static site, and there is no backend to operate.
- **Expert criticism:** "Real incident response is about detection, blast radius and communication as much as restart order."
- **What would block a win:** judges who prize real-world operability over methodology.

## 4. Research and statistics — 70
- **Impressive**
  - A pre-registered plan, git-tagged (`zh001-prereg`) and enforced by the runner.
  - Randomisation by Flagsmith, not by the app.
  - The scenario is generated before assignment.
  - Exact reconciliation (exposures 251/249 and conversions 192/233 match).
  - Bayesian and frequentist intervals are kept clearly apart.
  - A sensitivity analysis and a sample-ratio check.
- **Weak**
  1. **Structural bias.** The model encodes "starting a service before its dependencies are ready may crash it". That rule is the main source of conservative's advantage. In the sensitivity sweep the gap ranges from +1.3 pp (fragility halved) to +21.1 pp, and conservative led in all 11 variants ([SENSITIVITY.md](SENSITIVITY.md)).
  2. **The winner was foreseeable.** A paired sanity sweep before the experiment showed the same direction (90.6% vs 78.5%). We disclose this, but it means the experiment *confirmed the model* rather than discovering anything.
  3. **Intervals omit model uncertainty.** The credible and confidence intervals cover *sampling* uncertainty only, not uncertainty in the assumptions.
  4. **Synthetic units.** Independent by construction (separate seeded draws), but not a sample of real incidents.
  5. **Arbitrary threshold.** 120 s is a reasoned but arbitrary objective.
  6. **Selection effect.** "Median time when successful" compares different subsets: aggressive's successes lean toward easier incidents. The exploratory check below shows aggressive is still faster within every incident type, and still faster with failures counted as "never recovered" (38.0 s vs 47.5 s).
- **Verdict:** high *internal* validity, low *external* validity, and it is presented honestly.

## 5. Cybersecurity — 85
- **Impressive**
  - Only the public Development client key ships in the bundle (checked on the live JS).
  - No server keys in history (all revisions scanned).
  - Admin access goes through the CLI keychain session only.
  - `.vercelignore` blocks `.env*`.
  - Visitor trials are off by default.
  - Runner guards refuse to run if the public key is the Production key.
- **Weak**
  - Vite 5 and Vitest 2 have dev-server and test-UI vulnerabilities. They are not shipped, but they exist.
  - Vercel's 2FA recommendation is not yet acted on.
- **No blocking findings.**

## 6. UI/UX — 78
- **Impressive**
  - Consistent dark design and a validated colour-blind-safe chart palette.
  - Skip link and keyboard focus.
  - Reduced-motion support.
  - No overflow at 390 px.
  - Honest labelling (official / diagnostic / local).
- **Weak**
  - Information-dense; a first-time judge needs the "How ZeroHour works" strip.
  - The sidebar shows "Flagsmith idle" on pages that don't connect, which can look like a problem.
  - Charts need reading.

## 7. Hackathon judge — 74
- **Impressive**
  - "One experiment done well": a hypothesis, a flag, real events, explainable results, and contamination control.
  - Flagsmith is genuinely essential.
  - Unusually honest limitations.
- **Weak**
  - Track 01 says "run a real A/B test". Ours is a real A/B test, but the *outcomes* come from a simulator. A strict judge may value an app with real user conversions more.
  - The demo narration is synthetic.
  - The video shows Flagsmith's results through the app's official-results panel (API data), not the Flagsmith dashboard itself.
- **What could prevent a win**
  - A judge discounting simulated outcomes.
  - A competitor with real traffic and an equally clean experiment.
  - A weak live Q&A if the developer cannot explain the code.

---

## Exploratory check: is "aggressive is faster" just selection bias? (not pre-registered)
Data: the official run's local records.

| | Aggressive | Conservative |
|---|---|---|
| Successful recoveries (any time) | 195 | 248 |
| …of which database outages | 34 | 72 |
| Median successful duration: gateway failure | 19.8 s | 25.9 s |
| Median successful duration: database outage | 53.5 s | 92.6 s |
| Median successful duration: auth failure | 34.0 s | 47.7 s |
| Median successful duration: payment failure | 33.6 s | 42.0 s |
| Median time to *safe* recovery over **all** units (failure = never) | 38.0 s | 47.5 s |

**Conclusion.** There is a selection effect, but aggressive's speed advantage holds within every incident type, and also when failures count against it.
