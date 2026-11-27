# ZeroHour — Final Audit Report

_Independent audit of the existing repository, 2026-11-27. Statuses: VERIFIED · IMPLEMENTED BUT NOT VERIFIED · BLOCKED BY EXTERNAL CONFIGURATION · NOT IMPLEMENTED._

## 1. Executive summary

The audit set out to disprove the earlier completion report. It found **3 submission-blocking defects (P0)** and **10 important ones (P1)**, all now fixed. The worst was in the Flagsmith setup script: it copied the guide's `feature_state_value: "control"` literally. That would have given the control arm the value `"control"`, so every aggressive trial would have been excluded as an invalid variant. The audit also isolated the official cohort from smoke tests and website visitors, stopped claiming event delivery the SDK never confirms, and fixed a UI bug that showed the outcome before playback ended. The UI bug was found only by looking at real browser screenshots.

ZeroHour is now internally consistent, tested (55 unit tests plus 65 real-browser checks) and honestly documented. **It is not yet a valid Track 01 submission.** No Flagsmith account exists, so there are no live exposures, no experiment results, no public repo, no deployment and no demo video. Those steps need the developer (§13).

The scientific audit found that the model is fair in mechanics, but its assumptions largely determine the direction of the result. The sensitivity sweep shows conservative ahead on safety in 11 of 11 perturbations, from +1.3 to +21.1 pp. This is now stated openly everywhere instead of being left for a judge to discover.

## 2. Competition compliance
See [docs/COMPETITION_COMPLIANCE.md](docs/COMPETITION_COMPLIANCE.md): 24 requirements with evidence. Blocking gaps are all external: the account and live experiment, the public repo, the demo video, and registration.

## 3. Defects found and their status

| ID | Sev | Defect | Fix | Status |
|---|---|---|---|---|
| D1 | **P0** | `setup-flagsmith` sent `feature_state_value: "control"` (the guide's example value). The control arm would receive `"control"`, which `parseAssignment` rejects, so all control trials would be excluded. | Uses `CONTROL_VALUE` (`aggressive`). | Fixed; IMPLEMENTED BUT NOT VERIFIED live |
| D2 | **P0** | Smoke tests, website visitors and the official cohort shared one environment and experiment, so the measured cohort could be contaminated. Visitor trials were also the default mode. | Separate demo and official environments; `resolveCohort` guards (tested); visitor trials opt-in (`VITE_ENABLE_VISITOR_TRIALS`); Explore is the default. | Fixed / VERIFIED in code and tests |
| D3 | **P0** | The guardrail metric used undocumented API values (`direction: "down"`, `expected_direction: "decrease"`). | Removed. Only the documented primary-metric payload is used; the guardrail is analysed app-side and documented as such. | Fixed |
| D4 | P1 | The run record said `flushed` even though the SDK's `close()` never throws. Dropped batches and 401/403 refusals are only logged. | A pino logger captures SDK warnings and errors. Any event-delivery error → `flush_errors`, run `failed`, events `unconfirmed`. | Fixed / VERIFIED (test) |
| D5 | P1 | `--concurrency abc` / `--rate abc` → NaN → zero workers → a silent "completed" run with no trials. | `clampOption` plus strict CLI validation. | Fixed / VERIFIED (test) |
| D6 | P1 | Repeated `npm run experiment` silently added cohorts. N and seed weren't fixed and there was no code provenance. | Pre-registration guards: N=500, seed, a single cohort and a clean tree, unless a `--deviation` reason is given. `gitCommit` and `gitDirty` are recorded. | Fixed |
| D7 | P1 | An interrupted official run could not be completed without starting a new cohort. | `--resume <runId>` runs only the remaining indices with the same identities. | Fixed / VERIFIED (test) |
| D8 | P1 | The browser showed "connected" with an invalid key or missing flag, and had no timeout. | "Connected" only if the flag is returned; 8 s timeout; error state shown. | Fixed; not verified live |
| D9 | P1 | A disabled flag still ran a strategy. | `flag_disabled` exclusion. | Fixed / VERIFIED (test) |
| D10 | P1 | Outcome spoiler: a new incident briefly reported the previous run's "done" state, so the outcome appeared before playback. Found in the screenshot `lab-playback-midway`. | Playback state is bound to its result object. | Fixed / VERIFIED (browser QA checks ×8) |
| D11 | P1 | The outcome panel vanished during counterfactual playback. | The outcome is pinned once revealed. | Fixed / VERIFIED (browser) |
| D12 | P1 | The visitor-trial UI implied confirmed delivery and called demo trials "official". | Relabelled "Live trial · demo experiment"; delivery shown as "flush requested" / "flush failed". | Fixed |
| D13 | P1 | `npm run build` failed after adding the QA script (DOM types missing in the Node tsconfig). | Added the `DOM` library to `tsconfig.node.json`. | Fixed / VERIFIED |
| D14 | P2 | Diagnostics double-counted duplicates. | Counted once. | Fixed |
| D15 | P2 | Experiment Center overflowed by 138 px at 390 px width. | `min-w-0` on cards. | Fixed / VERIFIED (browser) |
| D16 | P2 | The Cache node was clipped in the dependency map. | Repositioned. | Fixed / VERIFIED (screenshot) |
| D17 | P2 | The 120 s rule was evaluated on the duration rounded to 0.01 s. | Evaluated on exact time. Outputs are identical across 8,000 trials, so the model version is unchanged. | Fixed / VERIFIED |
| D18 | P2 | Explore mode was locked to the assigned strategy. | Either strategy can be chosen (diagnostic). | Fixed |
| D19 | P2 | Overview pooled both arms without a label. | Labelled. | Fixed |
| D20 | P2 | Dev-only vulnerabilities in Vite 5 and Vitest 2 (dev server / Vitest UI). The upgrade to Vite 8 / Vitest 5 fails peer resolution. | Not used in production. Mitigation: don't expose the dev server; don't run the Vitest UI. | **Remaining** |
| D21 | P3 | The guardrail is not a Flagsmith metric. | Can be added in the dashboard if Flagsmith documents the value. | Remaining (documented) |
| D22 | P3 | The Recharts chunk is 527 kB (152 kB gzipped). | Already lazy-loaded on Results only. | Accepted |

**Unverified assumptions** (risks for the developer's first live run):
- (a) The JSON field names returned by `flagsmith feature get --json` (`id`, `key`). The setup script prints raw output if they don't match.
- (b) Whether Flagsmith allows one flag in active experiments in two environments at once. The fallback is documented: end the demo experiment after the smoke test.
- (c) Whether the managed warehouse is available on the free plan.

## 4. Scientific methodology assessment

| Check | Result |
|---|---|
| Same environmental model for both arms | VERIFIED: one `Scenario` object; the simulation never mutates it (test) |
| Scenario independent of variant | VERIFIED: generator signature; generated before assignment in `executeTrial` |
| Outcomes come from simulated actions | VERIFIED: no per-strategy success probability; outcomes emerge from durations, contention, dependency readiness, crashes, validation and decay |
| Arbitrary favourable probabilities? | None assigned directly. **However**, the premature-activation crash mechanism (fragility) is the main driver of the safety gap. Disclosed in [docs/SENSITIVITY.md](docs/SENSITIVITY.md). |
| Reproducible randomness | VERIFIED (determinism tests; extreme seeds) |
| Virtual time / concurrency | VERIFIED (clock ordering; parallel first wave; dependency-ready conservative actions) |
| Secondary failures from documented rules | VERIFIED (cascade, decay, split-brain, health-check failure; all logged with cause) |
| No selective exclusion | VERIFIED: all completed trials are kept; exclusions only for assignment problems, with reasons |
| 120.0 s counts as success | VERIFIED |
| Preliminary 4,000-incident sweep represented as official? | No. It is labelled diagnostic in METHODOLOGY §6 and was used only to set expectations and N. |
| Model changed after the audit? | No. Outputs are bit-identical, and `zh-sim-1.0.0` is preserved. |

Conclusion: the experiment is a **randomized evaluation of the frozen model**. It is not independent validation of real infrastructure.

## 5. Flagsmith integration evidence
- **SDK versions** (`npm ls`): `@flagsmith/flagsmith` 12.6.0 (≥ 12.4.0 required); `@flagsmith/nodejs` 9.5.0 (≥ 9.1.0); `@flagsmith/cli` 2.0.0 (v2 required). VERIFIED.
- **Methods match the installed type definitions:** `getExperimentFlag(feature, identifier)`, `trackEvent(event, {identifier, value, metadata})`, `close(timeoutMs)`, `flag.experiment.inExperiment`, `flag.variant`, `enableEvents`, `logger`. VERIFIED against `node_modules`.
- **Live calls:** none yet. **BLOCKED BY EXTERNAL CONFIGURATION.** No screenshots of Flagsmith exist, and none are claimed.

## 6. Browser testing evidence
`npm run qa:browser` ran the **production build** in Microsoft Edge (headless, via playwright-core). **65/65 checks passed:**
- all 6 pages at 1366×768, 1920×1080 and 390 px
- no horizontal overflow
- no console or page errors
- mobile menu
- skip link on the first Tab
- 4 scenarios × 2 strategies, each with no outcome shown before playback ends
- the virtual timer advances
- the service inspector
- counterfactual replay
- the live-trial button disabled without a key
- a diagnostic batch run and cancelled
- the honest empty state on Results
- the activity log

The report and 23 screenshots (3.1 MB) are in [docs/BROWSER_QA.md](docs/BROWSER_QA.md). I visually inspected the overview, playback, counterfactual, mobile Lab, mobile Experiment Center and Results screenshots.

**Not covered:**
- **Export file contents in the browser.** Exports are disabled with no records. CSV generation is unit-tested, including formula-injection escaping.
- **Live-trial success path.** It needs credentials.

## 7. Failure and edge-case testing

| Case | Evidence |
|---|---|
| Missing credentials | Runner exits 2 with guidance (manual run); browser QA in the no-key state |
| Invalid credentials | Assignment errors → `integration_failed` (test); events 401 → captured → run `failed` (test via SDK error hook); browser → error state (code, not live) |
| Disabled flag / unexpected variant / mismatch / default flag | Tests |
| Network interruption, retries, permanent failure | Tests |
| Slow API | 10 s SDK timeout + retries; 8 s browser connect timeout (code) |
| Event flush failure / ingestion errors | Tests |
| Duplicate trial identity / duplicate outcomes | Tests |
| Browser refresh during recovery | Playback is precomputed; live-trial events are sent before playback; the ledger blocks a second live trial (design; not automated) |
| Interrupted batch, cancellation, resume | Tests |
| Empty dataset, zero conversions, unequal allocation | Tests (verdict `no_data`/`insufficient`, lift null, SRM) |
| Exactly 120 s, >120 s, unresolved secondary failure | Tests |
| Invalid seed / excessive inputs | CLI validation (n allow-list, seed range, concurrency 1–10, rate 0.5–20, `--yes` > 100); UI seed digits only (≤ 9); worker clamps n ≤ 5000; extreme-seed test |

## 8. Statistical validation
- **Wilson interval** matches the reference (50/100 → 40.38–59.62%).
- **Newcombe hybrid interval** matches Newcombe (1998): 56/70 vs 48/80 → 0.0524–0.3339.
- **Denominators** are eligible units only (completed and enrolled).
- **Relative lift** is undefined when the control rate is 0.
- **Medians** are checked for odd/even/empty inputs.
- **SRM:** |z| > 3.29 when n ≥ 100.
- **Labelling.** The UI and docs separate app-side **frequentist confidence intervals** from Flagsmith's **Bayesian credible intervals and win probability**. Win probability is never called significance.
- **Minimum before commenting.** No difference statement below 50 per arm.
- **Scenario cells** are labelled exploratory.
- **No official numbers exist yet.**

## 9. Security assessment
- **Git history:** 1 commit, scanned; no `ser.` keys, `Api-Key` or populated `*_SERVER_KEY`.
- **`.gitignore`:** covers `.env*`, `flagsmith.json`, `flagsmith.env`, `.flagsmith`, `data/ledger.json`.
- **Production bundle (`dist/`):** scanned; contains no server keys, admin tokens or `FLAGSMITH_OFFICIAL/DEMO` variable names. Only `VITE_*` values can enter it, and the demo client key is public by Flagsmith's design.
- **Admin access:** only through the developer's CLI login, which is stored outside the repo. No admin token exists in the project.
- **Public experiment operations:** none. Official batches are CLI-only and guarded. Live visitor trials are opt-in and go to the demo environment only.
- **Rendering:** React escapes all text and there is no `dangerouslySetInnerHTML`. Logs are sanitized (control characters stripped, length capped).
- **Headers:** `vercel.json` sets nosniff, frame-deny, referrer and permissions headers.
- **Dependencies:** production has 0 vulnerabilities. Dev has 6 (D20).
- **Rotation:** if a key leaks, regenerate the server keys in Flagsmith and run `npx flagsmith logout`.

## 10. Test results (actual)
- `npx tsc -b --noEmit`: exit 0
- `npx eslint .`: exit 0, 0 warnings
- `npx vitest run`: **55 passed / 55**. That's 45 original tests (unchanged expectations) plus 10 audit tests.
- `npm run qa:browser`: **65/65**
- `npm ci`: clean install succeeds

## 11. Build and deployment
- **Production build:** VERIFIED.
- **Deployment:** **BLOCKED BY EXTERNAL CONFIGURATION**. `vercel.json` is ready; there is no account, repo or URL.
- **Absolute paths:** none in source or config.

## 12. Official experiment status
**BLOCKED BY EXTERNAL CONFIGURATION.** No exposures or results exist. Nothing in the app or docs presents any number as an official result.

## 13. Mock judging (internal, not a prediction)
47/100: Flagsmith 14, Impact 15, Creativity 18, Video 0. See [docs/MOCK_JUDGING.md](docs/MOCK_JUDGING.md). Most of the gap closes with the live experiment and the video.

## 14. Remaining submission actions (developer), in order
1. Create a Flagsmith Cloud account and project (https://dub.sh/flagsmith). Enable the warehouse in **Development** and **Production** (Environment Settings → Warehouse → Flagsmith → Enable).
2. Copy the keys into `.env` (see `.env.example`). Development = DEMO, Production = OFFICIAL, and `VITE_FLAGSMITH_ENVIRONMENT_KEY` = the Development client key.
3. Run `npx flagsmith login`. Then I can run the setup (demo), the smoke test, the setup (official), and the official 500-unit run, with the code committed first. Then I fetch results and reconcile the local counts with Flagsmith's exposures and conversions.
4. Push to a public GitHub repo, then import it on Vercel with the `VITE_*` variables.
5. Record the demo video following [DEMO_SCRIPT.md](DEMO_SCRIPT.md), well before 8 PM IST on 29 Nov. Then submit and register every team member.
6. Read [docs/BEGINNER_EXPLANATION.md](docs/BEGINNER_EXPLANATION.md) and [docs/JUDGE_QA.md](docs/JUDGE_QA.md) so you can explain the code yourself.
