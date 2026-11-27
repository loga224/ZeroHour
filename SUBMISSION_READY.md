# ZeroHour — submission package (ready for your review)

**Do not submit until you have reviewed this file and watched the video.** Nothing has been submitted on your behalf.

| Field | Value |
|---|---|
| Project name | ZeroHour — Experimental Incident Recovery Intelligence |
| Hackathon / track | WeMakeDevs × Flagsmith Toggle Wars 2026 · **Track 01 — Test Something Real** |
| Public repository | https://github.com/loga224/ZeroHour |
| Live demo | https://zerohour-ochre.vercel.app |
| Demo video (local file) | `D:\hackathon\submission-assets\ZeroHour_Demo_Final.mp4`: 2:37, 1920×1080, H.264/AAC, English captions burned in plus `Subtitles.srt` |
| Official experiment | Flagsmith experiment **#1017** (Production environment) |
| Deadline | 29 Nov 2026, 8:00 PM IST. Late submissions are not accepted. |

---

## Paste-ready form text

**Short description (one line)**
> ZeroHour A/B tests incident-recovery strategies with Flagsmith: 500 pre-registered simulated outages show conservative, dependency-aware recovery restores service safely within 120 s far more often than aggressive parallel restarts (93.6% vs 76.5%), at the cost of speed.

**Problem**
> When production fails, on-call engineers must choose between restarting everything at once (fast, but prone to cascading failures) and recovering in dependency order (safer, but slower). Teams usually decide by intuition, because you can't run a controlled experiment during a real outage.

**Solution**
> ZeroHour is an incident-recovery lab. A discrete-event simulator models five dependent services and four incident types. Two genuinely different recovery algorithms, aggressive and conservative, sit behind one Flagsmith multivariate flag, `recovery_strategy`. Flagsmith assigns every incident a strategy (50/50), records the exposure with `getExperimentFlag`, and receives a `recovery_success_under_120s` conversion only when the recovery is safe and fast enough. Flagsmith's Bayesian analysis then decides.

**How we used Flagsmith**
> - **Assignment.** The multivariate flag `recovery_strategy` (control value `aggressive`, keyed variation `conservative`) decides which algorithm runs. ZeroHour never randomises on its own.
> - **Events.** The Node SDK's `getExperimentFlag` records the exposure, `trackEvent` sends the primary conversion (plus a guardrail and an audit event), and `close()` flushes. In the browser, the JS SDK reads the visitor's live assignment.
> - **Setup and analysis.** Flagsmith CLI v2 and the documented API create the flag, variation, metric and experiments, and fetch the official results.
> - **Isolation.** There are two environments. Development holds the demo and smoke tests; Production holds only the pre-registered official cohort.
> - **Necessity.** Without Flagsmith there is no assignment, no exposure record and no result.

**Experiment and results (official, Flagsmith #1017)**
> Pre-registered: 500 units, seed 20261127, frozen model, 50/50 split, with no exclusions, integration failures or deviations.
> - Aggressive (control): 192/251 = **76.5%** safe recoveries within 120 s.
> - Conservative: 233/249 = **93.6%**.
> - Flagsmith: relative lift **+22.3%**, 95% credible interval **+13.0% to +31.6%**, chance to beat control **99.9999%**. App-side: +17.1 pp (95% CI +11.0 to +23.2 pp).
> - Guardrail improved: 53.8% → 19.3% of incidents with a secondary failure.
> - Trade-off: aggressive is faster when it works (median 31.6 s vs 47.4 s).
> - All 1,608 events reached Flagsmith, and Flagsmith's counts match our local trial records exactly.

**Innovation**
> - A/B testing applied to incident-response playbooks rather than UI.
> - Common-random-number simulation, so a "counterfactual replay" runs the identical incident under the other strategy.
> - Pre-registration enforced in code: fixed N and seed, refusal of extra cohorts, and git provenance stored in every run record.
> - Exact reconciliation between Flagsmith and local records.

**Limitations (please keep this in)**
> All incidents are simulated. The result holds for this model, and a published sensitivity analysis shows its direction depends mainly on the modeled crash risk of starting a service before its dependencies are ready. It is a randomized evaluation of the model, not proof of real-world superiority. The guardrail is analysed app-side, because the API value for "lower is better" metrics is undocumented.

**Tech stack**
> React 18, Vite, TypeScript (strict), Tailwind, Recharts; Flagsmith Node SDK 9.5, JS SDK 12.6 and CLI 2.0; Vitest (59 tests); Playwright real-browser QA (66/66 on the live site); Vercel.

---

## Uploading the video
1. Upload `ZeroHour_Demo_Final.mp4` to YouTube (*Unlisted* is enough) or to the platform the submission form asks for.
   - On YouTube, under **Subtitles**, upload `Subtitles.srt` (English). They are also burned into the video.
   - Use `ZeroHour_Thumbnail.png` as the thumbnail.
2. Paste the video link into the submission form and into `SUBMISSION.md` (the "Demo video" line).
3. **Disclosure, already on screen:** the narration is a synthetic Windows text-to-speech voice. If you would rather use your own voice, record over `ZeroHour_Demo_Silent.mp4` using `Narration_Script.txt`.
4. Optional, and stronger: add a short clip or screenshot of the **Flagsmith dashboard** for experiment #1017. It needs your login, so hide your email or account menu.

## Compliance checklist

| Requirement | Status |
|---|---|
| Public GitHub repo | ✅ https://github.com/loga224/ZeroHour |
| README with setup steps and how Flagsmith is used | ✅ |
| Short demo video of the working project | ✅ file ready; ⏳ upload |
| Flagsmith is a core part of the project | ✅ assignment, exposures, conversions and analysis all go through Flagsmith |
| Track 01: hypothesis, versions behind a flag, metric from real events, explainable results | ✅ ([docs/RESULTS.md](docs/RESULTS.md)) |
| Simulated traffic allowed | ✅ (stated in the rules) |
| AI assistance allowed; you must be able to explain the code | ⏳ study [docs/BEGINNER_EXPLANATION.md](docs/BEGINNER_EXPLANATION.md) and [docs/JUDGE_QA.md](docs/JUDGE_QA.md) |
| Every team member registered on WeMakeDevs | ⏳ your action |
| Submitted before 8 PM IST, 29 Nov | ⏳ your action |

## Your remaining actions
1. Watch `ZeroHour_Demo_Final.mp4` end to end.
2. Upload the video and copy its link.
3. Make sure you are registered for the hackathon on WeMakeDevs.
4. Fill in the submission form with the fields above, then review and submit.
5. Optional: enable 2FA on Vercel (the CLI recommended it): https://vercel.com/account/settings/authentication
6. Optional: leave experiment #1017 running. Ending it is irreversible and not required.
