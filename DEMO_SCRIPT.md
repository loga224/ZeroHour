# ZeroHour — Demo Script and Shot Plan (target 2:40, hard limit 3:00)

**Before recording** (not in the last hour before the deadline):
- **An automated video already exists:** `submission-assets/ZeroHour_Demo_Final.mp4` (2:37, 1080p). It was recorded from the live site with a synthetic narration voice, and follows this plan closely; see `submission-assets/Video_Recording_Plan.md`. Use this script only if you want to record your own version.
- Done: the official cohort has run (experiment #1017), and the site is deployed at https://zerohour-ochre.vercel.app.
- Tab 1: the deployed site. Set `VITE_ENABLE_VISITOR_TRIALS=on` in Vercel if you want to show shot 3; it only touches the demo experiment #973. Tab 2: the Flagsmith dashboard on the **official** experiment #1017 (Production).
- Use a fresh browser profile so the live trial is available.
- The numbers in shots 6–7 are the real official results ([docs/RESULTS.md](docs/RESULTS.md)). Never say "significant", and don't claim real-world superiority.

| # | Time | Screen / action | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:15 | **Overview** (top). Point at the four "How ZeroHour works" cards. | "When a database dies at 3 a.m., do you restart everything at once, or recover in dependency order? Fast versus safe — teams usually decide by gut feeling." |
| 2 | 0:15–0:30 | Scroll to the dependency map and the Experiment status card. | "ZeroHour is an incident-recovery lab: five simulated services, four incident types, and two real recovery algorithms behind one Flagsmith multivariate flag — aggressive is the control, conservative the treatment, split 50/50." |
| 3 | 0:30–0:50 | **Incident Lab**: show the "Your Flagsmith assignment" card (variant and enrolled tags). Open the **Live trial** tab and click **Run my live trial**. | "Flagsmith just assigned this visitor. ZeroHour never flips its own coin. Running my trial records the exposure with getExperimentFlag — in a demo environment, so judges can't pollute the official data." |
| 4 | 0:50–1:15 | Let the playback run at 15×. Click the red **Database** node, then point at the timeline. | "Virtual clock: fifteen simulated seconds per real second. Here's every action. A success event goes to Flagsmith only if recovery is safe within 120 seconds — a failure sends nothing." |
| 5 | 1:15–1:40 | **Explore**: Database Outage, high severity, seed 1337, **aggressive**. Inject, Skip to end, then **Counterfactual replay**, then **Watch conservative**. | "Same incident, same random draws, only the algorithm changes. Aggressive restarted Authentication before the database was back — it crashed twice and the incident escalated at 76 seconds. Conservative recovered safely in 106 seconds — though even it lost the gateway once while waiting. That's one anecdote — counterfactuals are diagnostic only." *(Verified: seed 1337, Database Outage, high severity.)* |
| 6 | 1:40–2:10 | **Results**: the variant cards, then the primary interval chart and the guardrail chart. | "The evidence: 500 pre-registered synthetic incidents, each with its own Flagsmith identity — 251 aggressive, 249 conservative. Safe recovery: aggressive 76.5% versus conservative 93.6%, about 17 points. Secondary failures fell from 54% to 19%. But aggressive is still faster when it works — median 32 versus 47 seconds. That's the trade-off." |
| 7 | 2:10–2:25 | **Flagsmith dashboard tab** on the official experiment #1017: exposures per variation, chance to beat control, credible interval. (Or the "Official Flagsmith analysis" panel at the bottom of Results.) | "And this is Flagsmith's own Bayesian analysis, which matches our local records exactly: a 22% relative lift, credible interval 13 to 32 percent, and a 99.9999% chance conservative beats control — inside this model." |
| 8 | 2:25–2:40 | **Methodology**, or briefly show docs/SENSITIVITY.md. | "Honest limits: it's a simulation, and our sensitivity analysis shows the result depends mostly on how often early restarts crash. The plan was pre-registered and enforced in code. This is how you'd A/B test a runbook change before production. ZeroHour — recover faster, prove it's safer." |

**End card (2 s):** ZeroHour — Recover faster. Prove it's safer. · https://github.com/loga224/ZeroHour · https://zerohour-ochre.vercel.app

**Recording tips**
- 1920×1080, browser zoom 110%.
- Hide bookmarks.
- Practise shot 5 once: the seed-1337 high-severity outcome is deterministic, so check it beforehand and describe what actually happens.
