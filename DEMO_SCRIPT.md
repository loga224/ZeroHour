# ZeroHour — Demo Script and Shot Plan (target 2:40, hard limit 3:00)

**Before recording** (not in the last hour before the deadline):
- The official cohort has run and the snapshot is committed and deployed.
- Tab 1: the deployed site (built with `VITE_ENABLE_VISITOR_TRIALS=on` for the demo environment). Tab 2: the Flagsmith dashboard on the **official** ZH-001 experiment.
- Use a fresh browser profile so the live trial is available.
- Fill every `<…>` with the real value from the Results page or Flagsmith. Never round in your favour, and never say "significant".

| # | Time | Screen / action | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:15 | **Overview** (top). Point at the four "How ZeroHour works" cards. | "When a database dies at 3 a.m., do you restart everything at once, or recover in dependency order? Fast versus safe — teams usually decide by gut feeling." |
| 2 | 0:15–0:30 | Scroll to the dependency map and the Experiment status card. | "ZeroHour is an incident-recovery lab: five simulated services, four incident types, and two real recovery algorithms behind one Flagsmith multivariate flag — aggressive is the control, conservative the treatment, split 50/50." |
| 3 | 0:30–0:50 | **Incident Lab**: show the "Your Flagsmith assignment" card (variant and enrolled tags). Open the **Live trial** tab and click **Run my live trial**. | "Flagsmith just assigned this visitor. ZeroHour never flips its own coin. Running my trial records the exposure with getExperimentFlag — in a demo environment, so judges can't pollute the official data." |
| 4 | 0:50–1:15 | Let the playback run at 15×. Click the red **Database** node, then point at the timeline. | "Virtual clock: fifteen simulated seconds per real second. Here's every action. A success event goes to Flagsmith only if recovery is safe within 120 seconds — a failure sends nothing." |
| 5 | 1:15–1:40 | **Explore**: Database Outage, high severity, seed 1337, **aggressive**. Inject, Skip to end, then **Counterfactual replay**, then **Watch conservative**. | "Same incident, same random draws, only the algorithm changes. Aggressive restarted Authentication before the database was back — it crashed twice and the incident escalated at 76 seconds. Conservative recovered safely in 106 seconds — though even it lost the gateway once while waiting. That's one anecdote — counterfactuals are diagnostic only." *(Verified: seed 1337, Database Outage, high severity.)* |
| 6 | 1:40–2:10 | **Results**: the variant cards, then the primary interval chart. | "The evidence: <N> synthetic incidents, each with its own Flagsmith identity. Safe recovery: aggressive <x>% versus conservative <y>%, a difference of <d> points. Aggressive is still faster when it works — median <a> versus <b> seconds. That's the trade-off." |
| 7 | 2:10–2:25 | **Flagsmith dashboard tab** on the official experiment: exposures per variation, chance to beat control, credible interval. | "Flagsmith's own Bayesian analysis: <p>% chance conservative beats control, interval <lo> to <hi>." If the interval includes 0: "— the interval still includes zero, so this is inconclusive." |
| 8 | 2:25–2:40 | **Methodology**, or briefly show docs/SENSITIVITY.md. | "Honest limits: it's a simulation, and our sensitivity analysis shows the result depends mostly on how often early restarts crash. The plan was pre-registered and enforced in code. This is how you'd A/B test a runbook change before production. ZeroHour — recover faster, prove it's safer." |

**End card (2 s):** ZeroHour — Recover faster. Prove it's safer. · GitHub URL

**Recording tips**
- 1920×1080, browser zoom 110%.
- Hide bookmarks.
- Practise shot 5 once: the seed-1337 high-severity outcome is deterministic, so check it beforehand and describe what actually happens.
