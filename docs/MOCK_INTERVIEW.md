# Presentation scripts, mock interview and 60-minute prep plan

## 30-second introduction
"I'm Loganathan. In incident response, engineers must choose between restarting everything fast and recovering carefully in dependency order. ZeroHour turns that choice into a real Flagsmith A/B experiment. A recovery-strategy flag assigns each simulated outage to one approach, and Flagsmith measures which one recovers safely within two minutes. Across 500 pre-registered trials, careful recovery was safe 93.6% of the time versus 76.5%, while fast recovery stayed quicker when it worked. The incidents are simulated, so the result describes our model, not real servers."

## 1-minute elevator pitch
The 30-second version, plus:

"What makes it more than a dashboard: Flagsmith genuinely decides which algorithm runs. Every incident is a separate identity, exposures and conversions go to Flagsmith, and Flagsmith's own analysis gives a 99.9999% chance that conservative beats control. Its counts matched our local records exactly. We pre-registered the plan, kept demo traffic in a separate environment, and published a sensitivity analysis that shows which assumptions drive the result."

## 3-minute demonstration (live site)
1. **0:00 · Overview.** Read the four "How it works" cards and point at the dependency map.
2. **0:30 · Incident Lab.**
   - Show "Your Flagsmith assignment" (a live variant from the demo environment).
   - In Explore, choose *Database Outage, high, seed 1337, aggressive*, then Inject.
   - Narrate Authentication crashing early (⚠ 2nd) and the escalation at 75.8 s.
3. **1:20 · Counterfactual replay.** "Same incident, same random draws. Conservative recovers safely in 105.9 s. This is diagnostic only, never sent to Flagsmith."
4. **1:50 · Results.** Point at 76.5% vs 93.6% and the guardrail chart, then scroll to the *Official Flagsmith analysis* panel: 99.9999%, credible interval 13.0–31.6%.
5. **2:30 · Methodology.** Integrity safeguards and limitations. Close: "Real experiment, simulated world, and we say so."

## 5-minute technical presentation
1. **Problem and question (30 s).**
2. **Simulator (60 s):**
   - a virtual clock and event queue
   - the dependency graph
   - common random numbers
   - the two strategies, and what each risks
3. **Flagsmith architecture (60 s):**
   - the flag, identities, `getExperimentFlag`
   - `trackEvent` only on success
   - two environments; CLI setup
4. **Method (60 s):**
   - pre-registration enforced in code
   - N = 500, 120 s objective, exclusions, reconciliation
5. **Results (45 s):** both kinds of interval, the guardrail, the speed trade-off.
6. **Limits (45 s):** model bias, the sensitivity range, the selection check, the warehouse status.

## 10-minute detailed presentation
The 5-minute deck, plus:
- a live demo (3 min)
- a walkthrough of `executeTrial` in [src/experiment/runner.ts](../src/experiment/runner.ts) (1 min)
- the sensitivity table (1 min)
- Q&A buffer

## Mock interview — three levels
Each answer has a short and a detailed version, the key terms, a common wrong answer, the source, and a likely follow-up.

**Level 1 — basic**
1. *What does ZeroHour do?*
   - Short: it compares two outage-recovery strategies with a Flagsmith A/B test.
   - Detail: a simulator generates incidents; Flagsmith assigns each to a strategy; we measure safe recovery within 120 s.
   - Terms: A/B test, strategy, simulation.
   - Wrong answer: "It fixes real servers." It doesn't.
   - Source: README.
   - Follow-up: "Who would use it?" SRE teams evaluating a runbook change before production.
2. *What's the difference between the two strategies?*
   - Short: parallel restarts vs dependency-ordered recovery.
   - Detail: aggressive skips analysis and validation but risks early-start crashes; conservative pays time and waiting services can decay.
   - Source: `aggressive.ts`, `conservative.ts`.
   - Follow-up: "Which is better?" It depends on conditions; in our model, conservative is safer and aggressive is faster.
3. *What is Flagsmith's role?*
   - Short: it assigns the strategy and measures the result.
   - Wrong answer: "It just toggles a UI." It decides the algorithm and analyses the outcome.

**Level 2 — technical**
1. *How does an exposure get recorded?*
   - Answer: `sdk.getExperimentFlag('recovery_strategy', identity)` evaluates the flag and records the exposure in one call, if the identity is enrolled.
   - Wrong answer: "We send an exposure event ourselves."
   - Source: `runner.ts`.
   - Follow-up: "What if Flagsmith is down?" We retry three times, then exclude the unit as `integration_failed` and send nothing.
2. *Why generate the scenario before asking Flagsmith?*
   - Answer: so incident difficulty can't depend on the assigned arm.
   - Source: `executeTrial`.
3. *How do you stop duplicate conversions?*
   - Answer: `EventLedger.claim(identity, event)` blocks a second send. Flagsmith also counts each identity once.
4. *What is counterfactual replay, and why is it fair?*
   - Answer: it re-simulates the same scenario object with the other strategy. Both read the same pre-drawn random numbers, so only the algorithm differs.

**Level 3 — critical**
1. *Did you program conservative to win?*
   - Answer: no success rate is assigned to either strategy. But we wrote the rule that early starts can crash, and that rule drives the result. Sensitivity analysis: +1.3 to +21.1 pp.
   - Wrong answer: "No, the result is objective."
   - Follow-up: "Then what did the experiment add?" It showed that a randomized, correctly instrumented pipeline measures the model's trade-off, with real exposures and conversions; that is the workflow a team would reuse with calibrated data.
2. *Credible interval vs confidence interval?*
   - Answer: credible means "95% belief given the data and prior" (Flagsmith, on relative lift); confidence means "the method covers the true value 95% of the time" (ours, in percentage points).
   - Wrong answer: treating them as the same thing.
3. *Doesn't the median of successes bias the speed comparison?*
   - Answer: partly, because aggressive's successes lean toward easier incidents. But it is faster within every incident type, and still faster with failures counted as never recovered (38.0 vs 47.5 s). That check is exploratory.
4. *Can this be applied to real servers?*
   - Answer: not directly. You'd need parameters calibrated from postmortems and traces, and staging experiments with fault injection.

## 60-minute preparation plan

| Minutes | Do this |
|---|---|
| 0–10 | Read [JUDGE_QUICK_REVISION.md](JUDGE_QUICK_REVISION.md) twice; say the numbers aloud |
| 10–20 | Run the 3-minute demo on the live site twice |
| 20–35 | Read [COMPLETE_TECHNICAL_GUIDE.md](COMPLETE_TECHNICAL_GUIDE.md) Levels 3–5; open `runner.ts`, `aggressive.ts` and `conservative.ts` and find the functions named there |
| 35–50 | Answer the adversarial section of [FINAL_JUDGE_QA.md](FINAL_JUDGE_QA.md) aloud, without reading |
| 50–55 | Practise the 30-second intro and the AI-disclosure sentence |
| 55–60 | Review the limitations; decide what you'll say about the `pending_connection` status ("unknown; events were received and analysed") |
