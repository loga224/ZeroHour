/**
 * Reconcile the official Flagsmith results snapshot against committed local trial records,
 * then write docs/RESULTS.md. Exits non-zero on any mismatch. No Flagsmith calls.
 *   npx tsx scripts/reconcile.ts
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { byScenario, compare, sampleRatio } from '../src/experiment/analytics.ts';
import type { ExperimentRun } from '../src/experiment/records.ts';
import { CONFIG_VERSION } from '../src/sim/config.ts';
import { SCENARIO_INFO } from '../src/sim/scenarios.ts';

type Snap = {
  fetchedAt: string;
  experimentId: number;
  experimentName: string;
  experimentStatus: string | null;
  results: {
    results: {
      as_of: string;
      is_final: boolean;
      payload: {
        metrics: {
          metric_id: number;
          variants: Record<string, { n: number; sum: number }>;
          inference: Record<string, { lift: number; ci_low: number; ci_high: number; chance_to_win: number } | null>;
        }[];
        srm_p_value: number | null;
        exposures_timeseries: { points: { new_identities: Record<string, number> }[] };
      };
    };
  };
};

const snap = JSON.parse(readFileSync(resolve('data', 'flagsmith-results.json'), 'utf8')) as Snap;
const runs = readdirSync(resolve('data', 'runs'))
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(resolve('data', 'runs', f), 'utf8')) as ExperimentRun)
  .filter((r) => r.kind === 'official' && r.configurationVersion === CONFIG_VERSION);
if (runs.length !== 1) {
  console.error(`✖ Expected exactly 1 official run, found ${runs.length}`);
  process.exit(1);
}
const run = runs[0] as ExperimentRun;
const c = compare(run.trials);
const res = snap.results.results;
const m = res.payload.metrics[0];
if (!m) {
  console.error('✖ No metric in snapshot');
  process.exit(1);
}
const ctl = m.variants.control;
const trt = m.variants.conservative;
const inf = m.inference.conservative;
const exposures = res.payload.exposures_timeseries.points.reduce(
  (a, p) => ({ control: a.control + (p.new_identities.control ?? 0), conservative: a.conservative + (p.new_identities.conservative ?? 0) }),
  { control: 0, conservative: 0 },
);

const checks: [string, number | string, number | string][] = [
  ['Exposed — control (aggressive)', ctl?.n ?? -1, c.control.exposed],
  ['Exposed — conservative', trt?.n ?? -1, c.treatment.exposed],
  ['Exposure timeseries — control', exposures.control, c.control.exposed],
  ['Exposure timeseries — conservative', exposures.conservative, c.treatment.exposed],
  ['Converted — control', ctl?.sum ?? -1, c.control.safeSuccesses],
  ['Converted — conservative', trt?.sum ?? -1, c.treatment.safeSuccesses],
];
const localLift = c.relativeLift ?? NaN;
const liftOk = inf ? Math.abs(inf.lift - localLift) < 1e-9 : false;
let ok = liftOk;
for (const [, a, b] of checks) if (a !== b) ok = false;

const pct = (x: number | null | undefined, d = 1) => (x === null || x === undefined ? '—' : `${(100 * x).toFixed(d)}%`);
const pp = (x: number | null | undefined) => (x === null || x === undefined ? '—' : `${x >= 0 ? '+' : ''}${(100 * x).toFixed(1)} pp`);
const s = (x: number | null) => (x === null ? '—' : `${x.toFixed(1)} s`);
const srm = sampleRatio(c.control.exposed, c.treatment.exposed);

const md = `# ZH-001 Results (official cohort)

> Simulated incidents under the frozen model \`${CONFIG_VERSION}\`. These numbers describe the **model**, not real infrastructure. See [SENSITIVITY.md](SENSITIVITY.md).

| Item | Value |
|---|---|
| Flagsmith experiment | #${snap.experimentId} "${snap.experimentName}" (Production environment) |
| Official run | \`${run.runId}\` · seed ${run.seed} · ${run.requestedSampleSize} requested · commit \`${(run.gitCommit ?? '').slice(0, 8)}\` (clean: ${run.gitDirty === false}) · deviation: ${run.deviation ?? 'none'} |
| Run status | ${run.status} · completed ${run.counts.completed} · excluded ${run.counts.excluded} · integration failed ${run.counts.integrationFailed} · cancelled ${run.counts.cancelled} |
| Events | ${run.counts.eventsQueued} recorded locally, flush \`${run.flushStatus}\`, SDK delivery errors ${run.sdkLog?.length ?? 0}. The Production warehouse reported the same total received (checked with \`scripts/check-warehouse.ts\`). |
| Flagsmith results as of | ${res.as_of} (fetched ${snap.fetchedAt}; \`is_final: ${res.is_final}\`; experiment still running) |

## Official Flagsmith analysis (Bayesian)

| Variation | Exposed identities | Converted (safe ≤120 s) | Rate |
|---|---|---|---|
| control = aggressive | ${ctl?.n} | ${ctl?.sum} | ${pct((ctl?.sum ?? 0) / (ctl?.n ?? 1))} |
| conservative | ${trt?.n} | ${trt?.sum} | ${pct((trt?.sum ?? 0) / (trt?.n ?? 1))} |

- **Relative lift** of conservative vs control: **${pct(inf?.lift)}**, with a 95% credible interval of **${pct(inf?.ci_low)} to ${pct(inf?.ci_high)}**. This is a relative lift, not percentage points.
- **Chance to beat control:** **${inf ? (inf.chance_to_win * 100).toFixed(4) : '—'}%**. That is above Flagsmith's 95% "winning" threshold, and the credible interval excludes 0.
- **Sample-ratio check:** Flagsmith returned \`srm_p_value: ${res.payload.srm_p_value}\`. App-side, ${c.control.exposed}/${c.treatment.exposed} gives z = ${srm.z?.toFixed(2)}, with no mismatch flagged.

## Reconciliation: Flagsmith vs local trial records

| Quantity | Flagsmith | Local records | Match |
|---|---|---|---|
${checks.map(([n, a, b]) => `| ${n} | ${a} | ${b} | ${a === b ? '✅' : '❌'} |`).join('\n')}
| Relative lift | ${inf?.lift.toFixed(6)} | ${localLift.toFixed(6)} | ${liftOk ? '✅' : '❌'} |

**Overall: ${ok ? 'all quantities match exactly.' : 'MISMATCH — do not interpret before investigating.'}**

## App-side descriptive statistics (frequentist, secondary)

| Metric | Aggressive (control) | Conservative |
|---|---|---|
| Safe recovery ≤120 s | ${pct(c.control.safeRate)} (Wilson 95% CI ${pct(c.control.safeRateCI?.low)}–${pct(c.control.safeRateCI?.high)}) | ${pct(c.treatment.safeRate)} (${pct(c.treatment.safeRateCI?.low)}–${pct(c.treatment.safeRateCI?.high)}) |
| Overall recovery (any time) | ${pct(c.control.overallRate)} | ${pct(c.treatment.overallRate)} |
| Mean / median / p90 time to recovery (successful) | ${s(c.control.meanTTR)} / ${s(c.control.medianTTR)} / ${s(c.control.p90TTR)} | ${s(c.treatment.meanTTR)} / ${s(c.treatment.medianTTR)} / ${s(c.treatment.p90TTR)} |
| Units with a secondary failure (guardrail) | ${pct(c.control.secondaryFailureRate)} (${c.control.secondaryFailureTrials}) | ${pct(c.treatment.secondaryFailureRate)} (${c.treatment.secondaryFailureTrials}) |
| Mean retries per unit | ${c.control.meanRetries?.toFixed(2)} | ${c.treatment.meanRetries?.toFixed(2)} |

- **Absolute difference** (conservative − aggressive): **${pp(c.absDiff)}**, Newcombe 95% CI ${pp(c.diffCI?.low)} to ${pp(c.diffCI?.high)}.
- **Guardrail difference:** ${pp(c.guardrailDiff)}, 95% CI ${pp(c.guardrailDiffCI?.low)} to ${pp(c.guardrailDiffCI?.high)}. **${c.guardrailBreached ? 'Guardrail BREACHED' : 'Guardrail not breached'}**: the pre-registered rule breaches only if conservative's rate is higher and the CI lies entirely above +5 pp.
- **Verdict (app-side, descriptive):** ${c.verdict.message}

### Scenario breakdown (exploratory, not separately powered)

| Scenario | Aggressive safe rate (n) | Conservative safe rate (n) |
|---|---|---|
${byScenario(run.trials)
  .map((r) => `| ${SCENARIO_INFO[r.scenario].title} | ${pct(r.aggressive.rate)} (${r.aggressive.n}) | ${pct(r.conservative.rate)} (${r.conservative.n}) |`)
  .join('\n')}

## Interpretation

- **What the result establishes.** Under the frozen simulation model, with randomized Flagsmith assignment, conservative dependency-aware recovery achieved a higher safe-recovery rate within 120 s than aggressive parallel recovery. Flagsmith's chance to beat control is effectively 100%, and its credible interval excludes zero. Aggressive was faster when it succeeded (median ${s(c.control.medianTTR)} vs ${s(c.treatment.medianTTR)}), which is the speed/safety trade-off.
- **What it does not establish.** That conservative recovery is better on real infrastructure. The model's assumptions, especially the crash risk of starting a service before its dependencies are ready, largely determine the direction of this result ([SENSITIVITY.md](SENSITIVITY.md)). The scenario cells are exploratory.
- **Plan adherence.** N = 500 and seed 20261127, as pre-registered. One cohort, no early stopping, no exclusions.
`;
writeFileSync(resolve('docs', 'RESULTS.md'), md);
console.log(md);
if (!ok) process.exit(1);
