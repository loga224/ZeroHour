# ZeroHour — Demo Script (≈ 2:50)

Record at 1080p. Before you start, deploy the site, collect the official cohort, and have the Flagsmith dashboard open in a second tab on the ZH-001 experiment.

---

**0:00–0:20 · Problem** *(Overview page)*
> "It's 3 a.m. and the database just went down. Do you restart everything at once to cut downtime, or recover in dependency order so nothing cascades? Most teams decide by gut feeling. You can't A/B test during a real outage — but you can in a lab."

**0:20–0:40 · ZeroHour** *(scroll the Overview: dependency map, experiment card)*
> "ZeroHour is an incident-recovery lab. Five simulated services, a dependency graph, four reproducible incident types — and two genuinely different recovery algorithms behind one Flagsmith multivariate flag, `recovery_strategy`. Aggressive is the control, conservative is the treatment, split 50/50."

**0:40–1:20 · Live assignment + recovery** *(Incident Lab)*
- Point at the **Your Flagsmith assignment** card: identity, variant key, "in experiment".
> "Flagsmith just bucketed this anonymous visitor. Nothing in ZeroHour randomizes assignment."
- Click **Run my official trial**.
> "That call records my exposure with getExperimentFlag. My incident was derived from my identity, never from my variant. Watch the virtual clock — 15 simulated seconds per real second."
- Click a red service node to show its actions. Point at the timeline.
> "If it recovers safely within 120 seconds, a conversion event goes to Flagsmith. If not, nothing is sent — a failure is just an exposure without a conversion."

**1:20–1:50 · Alternative strategy + counterfactual** *(same page)*
- Click **Counterfactual replay**, then watch both.
> "Same seed, same random draws — only the algorithm changes. Here, aggressive restarted Authentication before the database was back, and it crashed. That's a cascade. But one incident is an anecdote. Counterfactuals are diagnostic only and never sent to Flagsmith."

**1:50–2:25 · Evidence** *(Results page → Flagsmith dashboard tab)*
> "The real evidence: <N> synthetic units from the runner, each with its own Flagsmith identity and assignment."
- Show the primary interval chart, the guardrail, and the scenario table.
> "Primary metric: safe recovery within 120 seconds. Here are the app-side Wilson intervals, the guardrail on secondary failures — and here is Flagsmith's own Bayesian result: <chance to beat control> with a credible interval of <…>."
- *(Say only what the real results show. If they're inconclusive, say so.)*

**2:25–2:50 · Value + honesty** *(Methodology page)*
> "The model was frozen before collecting data. Scenarios come before assignment, there's an idempotency ledger, exclusions are recorded with reasons, and everything is exportable as CSV. It's a simulation, so the result is conditional on the model — but the method is real, and it's how you'd evaluate any runbook change before production. Flagsmith is the experiment here, not an add-on."

**End card:**
> **ZeroHour — Recover faster. Prove it's safer.**
