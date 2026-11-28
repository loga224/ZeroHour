# ZeroHour — Final submission report

_Updated 28 Nov 2026. Statuses: VERIFIED · COMPLETED · NOT VERIFIED · BLOCKED · MANUAL ACTION REQUIRED._

## Project and deliverables

| Item | Value | Status |
|---|---|---|
| Owner | Loganathan R (@loga224) | — |
| Track | WeMakeDevs × Flagsmith Toggle Wars 2026 · Track 01 — Test Something Real | — |
| Deadline | 29 Nov 2026, 8:00 PM IST; no late submissions | VERIFIED (official rules) |
| GitHub | https://github.com/loga224/ZeroHour: public, `main` + tag `zh001-prereg`; no `.env` files published | VERIFIED (unauthenticated, 28 Nov) |
| Live app | https://zerohour-ochre.vercel.app | VERIFIED (66/66 Chrome checks, 28 Nov) |
| YouTube | https://youtu.be/uEYACNhGpag: Unlisted, playable, 2:37, accurate description and links | VERIFIED (metadata, without login); content not watched end to end by me |
| Registration | — | MANUAL ACTION REQUIRED |
| Submission form | Behind WeMakeDevs login; answers in [SUBMISSION_READY.md](SUBMISSION_READY.md) | NOT VERIFIED (fields) / COMPLETED (answers) |
| Hackathon entry | Not submitted (by design) | MANUAL ACTION REQUIRED |

## Official experiment #1017 (read-only re-check on 28 Nov)

| | Aggressive (control) | Conservative |
|---|---|---|
| Exposed units | 251 | 249 |
| Safe recoveries ≤120 s | 192 (76.5%) | 233 (93.6%) |
| Units with a secondary failure | 53.8% | 19.3% |
| Median recovery time, successful recoveries only | 31.6 s | 47.4 s |

- **Difference:** +17.1 pp (app-side, frequentist Newcombe 95% CI +11.0 to +23.2 pp).
- **Flagsmith (Bayesian):** relative lift +22.3%, 95% credible interval +13.0% to +31.6%, chance to beat control 99.9999%. This refers to the modelled comparison only.
- **Live vs committed:** Flagsmith's **live** results are identical to the committed snapshot and to the local records (`scripts/audit-official.ts`, read-only).
- **Integrity:**
  - The experiment is still `running`. It was not modified or ended.
  - No events have reached Production since the run (last event 2026-11-27 06:45 UTC, total 1,608).
  - The pre-registration tag is intact.
- **Unresolved:** the warehouse still reports `pending_connection`, although it received and analysed every event. The cause is unknown; read-only API data offers no explanation.
- **Exploratory, not pre-registered:** aggressive's speed advantage holds within every incident type, and when failures count as "never recovered" (38.0 s vs 47.5 s median). See [docs/FINAL_PROFESSOR_REVIEW.md](docs/FINAL_PROFESSOR_REVIEW.md).

## Quality checks executed on 28 Nov 2026

| Check | Result |
|---|---|
| `tsc -b --noEmit` | ✅ exit 0 |
| `eslint .` | ✅ exit 0 |
| `vitest run` | ✅ 59/59. One UI test relied on a loading-state race; it was fixed to wait on the real data and then passed 3 runs in a row |
| `npm run build` | ✅ |
| Browser QA on the live site, Google Chrome 158 | ✅ 66/66: 3 viewports, all pages, incident + counterfactual flows, 500-row CSV export, live Flagsmith (demo) connection, no console errors |
| Secret scan | ✅ No server, Production or CLI keys and no private emails in the repo, history, bundle or live JS. The live bundle holds only the public Development client key. |
| Branding audit | ✅ See [docs/FINAL_BRANDING_AUDIT.md](docs/FINAL_BRANDING_AUDIT.md) |
| Dev-only vulnerabilities | Vite 5 / Vitest 2 (dev server and test UI only; not shipped). No upgrade before the deadline. |

All browser automation now uses **Google Chrome** (the scripts were switched from Edge on 28 Nov).

## Internal assessment (not official)
Overall about **76/100** across seven expert lenses ([docs/FINAL_PROFESSOR_REVIEW.md](docs/FINAL_PROFESSOR_REVIEW.md)). An earlier outside evaluation gave 86/100. Our own lower number deliberately penalizes the synthetic outcomes and the model-driven result.
- **Strongest:**
  - a textbook Track 01 experiment
  - exact Flagsmith ↔ local reconciliation
  - contamination control
  - counterfactual replay
  - candid limitations
- **Biggest weakness:** the result is largely implied by the model's assumptions, and the outcomes are simulated.

## Your remaining actions
1. Sign in at https://www.wemakedevs.org/hackathons/flagsmith and confirm that you are **registered**.
2. Open the submission form, select **Track 01**, and paste the answers from [SUBMISSION_READY.md](SUBMISSION_READY.md), using the three verified links.
3. Open each link in a private Chrome window, then submit before **29 Nov, 8:00 PM IST** and save the confirmation.
4. Optional: in YouTube Studio, upload `submission-assets/Subtitles.srt` as accurate English captions. Only auto-generated captions are attached now.
5. Optional: add one genuine screenshot of the Flagsmith dashboard for #1017 to the README.
6. Study: [docs/JUDGE_QUICK_REVISION.md](docs/JUDGE_QUICK_REVISION.md), then [docs/MOCK_INTERVIEW.md](docs/MOCK_INTERVIEW.md).
