/**
 * Sensitivity analysis (DIAGNOSTIC — separate from the official experiment, no Flagsmith calls).
 *
 * Paired counterfactual: both strategies run on the same scenarios, each scenario perturbed
 * identically for both arms. Shows whether the speed/safety trade-off survives reasonable changes
 * to contention, dependency delay, fragility, decay and severity. Uses its own seed (not the
 * pre-registered official seed). Writes docs/SENSITIVITY.md.
 *
 *   npm run sensitivity -- --n 2000
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { CONFIG_VERSION, STRATEGIES, generateScenario, simulate, type Scenario, type Severity } from '../src/sim/index.ts';
import { median } from '../src/experiment/analytics.ts';
import { SERVICE_IDS } from '../src/sim/types.ts';
import { parseArgs } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const n = Math.min(10000, Math.max(100, Number(args.n ?? 2000) || 2000));
const SEED = 11;

type Variant = { name: string; note: string; severity?: Severity; tf?: (s: Scenario) => Scenario };
const scaleFates = (s: Scenario, f: (fate: Scenario['fates'][keyof Scenario['fates']], id: string) => Partial<Scenario['fates'][keyof Scenario['fates']]>) => ({
  ...s,
  fates: Object.fromEntries(SERVICE_IDS.map((id) => [id, { ...s.fates[id], ...f(s.fates[id], id) }])) as Scenario['fates'],
});

const variants: Variant[] = [
  { name: 'Baseline (frozen zh-sim-1.0.0)', note: 'no change' },
  { name: 'Contention ×0.5', note: 'less resource contention between concurrent restarts', tf: (s) => ({ ...s, contentionK: s.contentionK * 0.5 }) },
  { name: 'Contention ×1.5', note: 'more contention', tf: (s) => ({ ...s, contentionK: s.contentionK * 1.5 }) },
  { name: 'Dependency delay ×0.7', note: 'database restarts 30% faster', tf: (s) => scaleFates(s, (f, id) => (id === 'database' ? { baseRestartSeconds: f.baseRestartSeconds * 0.7 } : {})) },
  { name: 'Dependency delay ×1.3', note: 'database restarts 30% slower', tf: (s) => scaleFates(s, (f, id) => (id === 'database' ? { baseRestartSeconds: f.baseRestartSeconds * 1.3 } : {})) },
  { name: 'Fragility ×0.5', note: 'services far less likely to crash when started early', tf: (s) => scaleFates(s, (f) => ({ fragility: f.fragility * 0.5 })) },
  { name: 'Fragility ×1.5', note: 'services more likely to crash when started early', tf: (s) => scaleFates(s, (f) => ({ fragility: Math.min(0.95, f.fragility * 1.5) })) },
  { name: 'Decay ×0.6', note: 'degraded services fail sooner while waiting (hurts sequential recovery)', tf: (s) => ({ ...s, decaySeconds: s.decaySeconds * 0.6 }) },
  { name: 'Validation ×2', note: 'per-service validation takes twice as long', tf: (s) => scaleFates(s, (f) => ({ validationSeconds: f.validationSeconds * 2 })) },
  { name: 'Severity: all low', note: 'every incident low severity', severity: 'low' },
  { name: 'Severity: all high', note: 'every incident high severity', severity: 'high' },
];

const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
const rows: string[] = [];
const diffs: { name: string; diff: number; fasterAggr: boolean }[] = [];
console.log(`Sensitivity (diagnostic) n=${n} paired scenarios, seed ${SEED}, model ${CONFIG_VERSION}\n`);
for (const v of variants) {
  const acc = { aggressive: { safe: 0, sec: 0, dur: [] as number[] }, conservative: { safe: 0, sec: 0, dur: [] as number[] } };
  for (let i = 0; i < n; i++) {
    let sc = generateScenario(SEED, i, v.severity ? { severity: v.severity } : {});
    if (v.tf) sc = v.tf(sc);
    for (const st of STRATEGIES) {
      const r = simulate(sc, st);
      if (r.safeRecoveryUnder120s) acc[st].safe++;
      if (r.secondaryFailureCount > 0) acc[st].sec++;
      if (r.recoverySuccess) acc[st].dur.push(r.durationSeconds);
    }
  }
  const a = acc.aggressive;
  const c = acc.conservative;
  const diff = (c.safe - a.safe) / n;
  const line = `| ${v.name} | ${pct(a.safe / n)} | ${pct(c.safe / n)} | ${diff >= 0 ? '+' : ''}${(100 * diff).toFixed(1)} pp | ${median(a.dur)?.toFixed(1)}s / ${median(c.dur)?.toFixed(1)}s | ${pct(a.sec / n)} / ${pct(c.sec / n)} | ${v.note} |`;
  rows.push(line);
  diffs.push({ name: v.name, diff, fasterAggr: (median(a.dur) ?? 0) < (median(c.dur) ?? 0) });
  console.log(line);
}
const positive = diffs.filter((d) => d.diff > 0).length;
const minD = diffs.reduce((m, d) => (d.diff < m.diff ? d : m));
const maxD = diffs.reduce((m, d) => (d.diff > m.diff ? d : m));
const fasterAll = diffs.every((d) => d.fasterAggr);
const finding = `- Conservative had the higher safe-recovery rate in **${positive} of ${diffs.length}** perturbations. The gap ranged from **${(100 * minD.diff).toFixed(1)} pp** (${minD.name}) to **${(100 * maxD.diff).toFixed(1)} pp** (${maxD.name}).
- Aggressive had the lower median time-to-recovery in ${fasterAll ? '**every**' : 'not every'} perturbation.
- **Honest implication:** within this model family the *direction* of the result is largely determined by the modeled mechanisms — chiefly the chance that a service started before its dependencies crashes ("fragility"). When that risk is halved, the strategies are nearly tied on safety. No success probability is assigned to either strategy directly, but a reader should treat the experiment as quantifying the trade-off *implied by these assumptions*, not as evidence about real infrastructure.`;

const md = `# Sensitivity analysis (diagnostic only)

> **Not experiment data.** This is a paired counterfactual sweep of the simulation model: each
> scenario is run under *both* strategies with no Flagsmith involvement, using seed ${SEED} (not the
> pre-registered official seed). It exists to show which model assumptions drive the trade-off.
> The official ZH-001 result comes only from the Flagsmith-assigned cohort.

Generated by \`npm run sensitivity -- --n ${n}\` on ${new Date().toISOString().slice(0, 10)} with model \`${CONFIG_VERSION}\`.
Each row perturbs the generated scenarios identically for both strategies.

| Perturbation | Aggressive safe ≤120s | Conservative safe ≤120s | Diff (cons − aggr) | Median TTR aggr / cons | Trials w/ secondary failure aggr / cons | What changes |
|---|---|---|---|---|---|---|
${rows.join('\n')}

## Findings

${finding}

## How to read this

- Fragility drives the aggressive strategy's cascades; decay and validation time are the
  conservative strategy's main costs — those rows move the gap most.
- None of these runs touches the official dataset, and none was used to choose the frozen parameters
  after seeing official results (no official results existed when this was generated).
`;
writeFileSync(resolve('docs', 'SENSITIVITY.md'), md);
console.log('\nWrote docs/SENSITIVITY.md');
