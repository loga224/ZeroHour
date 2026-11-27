import { Download, ExternalLink } from 'lucide-react';
import { DurationHistogram, IntervalChart } from '../components/charts';
import { Card, Empty, Notice, PageHeader, StrategyPill, Tag } from '../components/ui';
import { summarizeSnapshot } from '../data/officialData';
import { useAnalysis } from '../data/useAnalysis';
import { MIN_PER_ARM, type VariantSummary } from '../experiment/analytics';
import { EVENTS, EXPERIMENT_ID, FLAG_KEY, HYPOTHESIS } from '../experiment/constants';
import { EXPERIMENT_URL } from '../experiment/flagsmithBrowser';
import { trialsToCsv } from '../experiment/runner';
import { downloadFile, pct, secs, signedPp } from '../lib/format';
import { CONFIG_VERSION, RECOVERY_OBJECTIVE_SECONDS } from '../sim/config';
import { SCENARIO_INFO } from '../sim/scenarios';

function VariantCard({ s, role }: { s: VariantSummary; role: string }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between">
        <StrategyPill strategy={s.variant} />
        <span className="label">{role}</span>
      </div>
      <div className="mt-3 text-3xl font-semibold tabular-nums">{pct(s.safeRate)}</div>
      <div className="text-xs text-muted">
        safe recovery ≤{RECOVERY_OBJECTIVE_SECONDS}s · {s.safeSuccesses}/{s.exposed} units
        {s.safeRateCI && ` · 95% CI ${pct(s.safeRateCI.low)}–${pct(s.safeRateCI.high)}`}
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <div><dt className="text-xs text-muted">Overall success</dt><dd className="font-mono">{pct(s.overallRate)}</dd></div>
        <div><dt className="text-xs text-muted">Failed (primary)</dt><dd className="font-mono">{s.failures}</dd></div>
        <div><dt className="text-xs text-muted">Mean TTR</dt><dd className="font-mono">{secs(s.meanTTR)}</dd></div>
        <div><dt className="text-xs text-muted">Median / p90 TTR</dt><dd className="font-mono">{secs(s.medianTTR)} / {secs(s.p90TTR)}</dd></div>
        <div><dt className="text-xs text-muted">Secondary-failure rate</dt><dd className="font-mono">{pct(s.secondaryFailureRate)}</dd></div>
        <div><dt className="text-xs text-muted">Mean retries</dt><dd className="font-mono">{s.meanRetries?.toFixed(2) ?? '—'}</dd></div>
      </dl>
    </div>
  );
}

function FlagsmithSnapshot({ snapshot }: { snapshot: ReturnType<typeof useAnalysis>['snapshot'] }) {
  if (!snapshot)
    return (
      <Empty title="No official Flagsmith snapshot committed yet">
        Run <span className="font-mono">npm run results:fetch</span> after the experiment collects data. Until then, rely on the Flagsmith dashboard
        directly.
      </Empty>
    );
  const sum = summarizeSnapshot(snapshot);
  const label = (k: string) => (k === 'control' ? 'control · aggressive' : k);
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2 text-xs text-muted">
        <Tag tone="ok">official · Flagsmith</Tag>
        <span>
          experiment #{snapshot.experimentId} · {snapshot.experimentName} · results as of {(sum?.asOf ?? snapshot.fetchedAt).replace('T', ' ').slice(0, 19)} UTC
          {sum?.isFinal === false && ' · experiment still running (not final)'}
        </span>
      </div>
      {sum ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1 pr-3 font-medium">Variation</th>
                  <th className="py-1 pr-3 font-medium">Exposed</th>
                  <th className="py-1 pr-3 font-medium">Converted</th>
                  <th className="py-1 font-medium">Rate</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                {sum.variants.map((v) => (
                  <tr key={v.key} className="border-t border-line">
                    <td className="py-2 pr-3 font-sans">{label(v.key)}</td>
                    <td className="pr-3">{v.n}</td>
                    <td className="pr-3">{v.converted}</td>
                    <td>{pct(v.n ? v.converted / v.n : null)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sum.inference ? (
            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <dt className="text-xs text-muted">Chance {sum.inference.variant} beats control</dt>
                <dd className="font-mono text-lg">{(sum.inference.chanceToWin * 100).toFixed(4)}%</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Relative lift (Bayesian)</dt>
                <dd className="font-mono text-lg">{pct(sum.inference.lift)}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-xs text-muted">95% credible interval for the relative lift</dt>
                <dd className="font-mono">
                  {pct(sum.inference.ciLow)} to {pct(sum.inference.ciHigh)}{' '}
                  {sum.inference.ciLow > 0 || sum.inference.ciHigh < 0 ? <Tag tone="ok">excludes 0</Tag> : <Tag tone="warn">includes 0 — inconclusive</Tag>}
                </dd>
              </div>
              <p className="col-span-2 text-xs text-muted">
                Win probability is Flagsmith's Bayesian belief given this data and model — not a significance test, and not evidence about real infrastructure.
              </p>
            </dl>
          ) : (
            <Notice tone="warn">Flagsmith has not produced an inference yet (each arm needs ≥50 identities and ≥5 conversions).</Notice>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">Unrecognised results format — raw response below.</p>
      )}
      <details className="mt-3">
        <summary className="cursor-pointer text-xs text-muted hover:text-ink">Raw Flagsmith results response</summary>
        <pre className="mt-2 max-h-96 overflow-auto rounded-md bg-panel p-3 font-mono text-[11px] text-slate-200">{JSON.stringify(snapshot.results, null, 2)}</pre>
      </details>
    </div>
  );
}

export default function Results() {
  const a = useAnalysis();
  const c = a.comparison;
  const total = c.control.exposed + c.treatment.exposed;

  const exportSummary = () => {
    const summary = {
      experiment: EXPERIMENT_ID,
      flag: FLAG_KEY,
      primaryMetric: EVENTS.primary,
      modelVersion: CONFIG_VERSION,
      cohort: a.cohort,
      runs: a.pooledRuns.map((r) => ({ runId: r.runId, kind: r.kind, seed: r.seed, requested: r.requestedSampleSize, completed: r.counts.completed, status: r.status })),
      control: { ...c.control, durations: undefined },
      treatment: { ...c.treatment, durations: undefined },
      absoluteDifference: c.absDiff,
      differenceCI95: c.diffCI,
      relativeLift: c.relativeLift,
      guardrail: { difference: c.guardrailDiff, ci95: c.guardrailDiffCI, breached: c.guardrailBreached, rule: HYPOTHESIS.guardrail },
      verdict: c.verdict,
      method: c.method,
      byScenario: a.scenarios,
      officialFlagsmithSnapshot: a.snapshot,
      generatedAt: new Date().toISOString(),
      limitations: 'Synthetic incidents from a simulation model; conclusions are conditional on the model assumptions and do not prove real-world effectiveness.',
    };
    downloadFile(`zerohour-${EXPERIMENT_ID}-summary.json`, JSON.stringify(summary, null, 2), 'application/json');
  };

  return (
    <>
      <PageHeader
        title="Results & Intelligence"
        subtitle="Every number here is computed from committed trial records produced with real Flagsmith assignment. Simulated results are conditional on the simulation model."
        actions={
          <>
            <div role="group" aria-label="Cohort" className="flex rounded-md border border-line bg-panel p-0.5 text-sm">
              {(['official', 'all'] as const).map((k) => (
                <button key={k} aria-pressed={a.cohort === k} onClick={() => a.setCohort(k)} className={`rounded px-2.5 py-1 ${a.cohort === k ? 'bg-card text-ink' : 'text-muted'}`}>
                  {k === 'official' ? 'Official runs' : 'Official + smoke'}
                </button>
              ))}
            </div>
            <button className="btn-ghost" disabled={a.trials.length === 0} onClick={() => downloadFile(`zerohour-${EXPERIMENT_ID}-trials.csv`, trialsToCsv(a.trials), 'text/csv')}>
              <Download className="h-4 w-4" /> Trials CSV
            </button>
            <button className="btn-ghost" disabled={a.trials.length === 0} onClick={exportSummary}>
              <Download className="h-4 w-4" /> Summary JSON
            </button>
          </>
        }
      />

      {a.loading ? (
        <p className="text-sm text-muted">Loading records…</p>
      ) : total === 0 ? (
        <Empty title="No eligible experimental units yet">
          Results appear once official runs (real Flagsmith assignment) are committed to <span className="font-mono">data/runs/</span>. Nothing on this page
          is ever filled with placeholder numbers.
        </Empty>
      ) : (
        <>
          <Notice tone={c.verdict.kind === 'difference' ? 'ok' : 'warn'}>
            <b className="mr-1">{c.verdict.kind === 'difference' ? 'Descriptive difference observed.' : c.verdict.kind === 'insufficient' ? 'Insufficient evidence.' : 'No reliable difference.'}</b>
            {c.verdict.message}
          </Notice>

          <div className="mt-4 grid gap-4 md:grid-cols-2">
            <VariantCard s={c.control} role="control · flag value" />
            <VariantCard s={c.treatment} role="treatment · variation" />
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-3">
            <Card title="Difference (conservative − aggressive)">
              <dl className="space-y-3 text-sm">
                <div><dt className="text-xs text-muted">Primary: absolute difference</dt><dd className="font-mono text-lg">{signedPp(c.absDiff)}</dd>
                  <dd className="text-xs text-muted">95% CI {c.diffCI ? `${signedPp(c.diffCI.low)} to ${signedPp(c.diffCI.high)}` : '—'}</dd></div>
                <div><dt className="text-xs text-muted">Relative lift vs control</dt><dd className="font-mono">{c.relativeLift === null ? '— (undefined: control rate is 0)' : pct(c.relativeLift)}</dd></div>
                <div><dt className="text-xs text-muted">Guardrail: secondary-failure difference</dt><dd className="font-mono">{signedPp(c.guardrailDiff)}</dd>
                  <dd className="text-xs text-muted">95% CI {c.guardrailDiffCI ? `${signedPp(c.guardrailDiffCI.low)} to ${signedPp(c.guardrailDiffCI.high)}` : '—'} ·{' '}
                    {c.guardrailBreached === null ? 'n/a' : c.guardrailBreached ? <span className="text-crit">guardrail breached</span> : <span className="text-ok">guardrail not breached</span>}</dd></div>
                <div><dt className="text-xs text-muted">Allocation (sample ratio)</dt>
                  <dd className="font-mono">{pct(a.srm.share)} aggressive · z={a.srm.z?.toFixed(2) ?? '—'} {a.srm.mismatch ? <Tag tone="crit">SRM warning</Tag> : <Tag tone="ok">balanced</Tag>}</dd></div>
              </dl>
              <p className="mt-3 text-xs text-muted">{c.method}</p>
            </Card>
            <Card title="Primary metric: safe recovery rate" className="lg:col-span-2">
              <IntervalChart
                label="Safe recovery rate with 95% intervals by strategy"
                rows={[c.control, c.treatment].map((s) => ({ strategy: s.variant, rate: s.safeRate, ci: s.safeRateCI, k: s.safeSuccesses, n: s.exposed }))}
              />
              <div className="mt-4 border-t border-line pt-4">
                <div className="mb-1 text-sm font-semibold">Guardrail: trials with a secondary failure</div>
                <IntervalChart
                  label="Secondary failure rate with 95% intervals by strategy"
                  rows={[c.control, c.treatment].map((s) => ({ strategy: s.variant, rate: s.secondaryFailureRate, ci: s.secondaryFailureCI, k: s.secondaryFailureTrials, n: s.exposed }))}
                />
              </div>
            </Card>
          </div>

          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Card title="Recovery time distribution (successful recoveries)">
              <DurationHistogram aggressive={c.control.durations} conservative={c.treatment.durations} />
              <p className="mt-2 text-xs text-muted">15-second bins in simulated seconds; dashed line marks the 120s objective.</p>
            </Card>
            <Card title="Scenario intelligence" right={<span className="text-xs text-muted">safe rate · n per cell</span>}>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr><th className="py-1 pr-2 font-medium">Scenario</th><th className="py-1 pr-2 font-medium">aggressive</th><th className="py-1 pr-2 font-medium">conservative</th><th className="py-1 font-medium">Evidence</th></tr>
                  </thead>
                  <tbody>
                    {a.scenarios.map((r) => {
                      const enough = r.aggressive.n >= 20 && r.conservative.n >= 20;
                      return (
                        <tr key={r.scenario} className="border-t border-line align-top">
                          <td className="py-2 pr-2">{SCENARIO_INFO[r.scenario].title}</td>
                          {([r.aggressive, r.conservative] as const).map((cell, i) => (
                            <td key={i} className="py-2 pr-2 font-mono text-xs">
                              {pct(cell.rate)} <span className="text-muted">n={cell.n}</span>
                              {cell.ci && <div className="text-muted">{pct(cell.ci.low, 0)}–{pct(cell.ci.high, 0)}</div>}
                            </td>
                          ))}
                          <td className="py-2">{enough ? <Tag tone="muted">descriptive</Tag> : <Tag tone="warn">too few</Tag>}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-xs text-muted">Sub-group cells are exploratory: the experiment was not powered per scenario, and many comparisons inflate false positives.</p>
            </Card>
          </div>
        </>
      )}

      <div className="mt-4">
        <Card
          title="Official Flagsmith analysis"
          right={EXPERIMENT_URL ? <a className="btn-ghost py-1 text-xs" href={EXPERIMENT_URL} target="_blank" rel="noreferrer"><ExternalLink className="h-3.5 w-3.5" /> Open dashboard</a> : undefined}
        >
          <FlagsmithSnapshot snapshot={a.snapshot} />
          <p className="mt-3 text-xs text-muted">
            The decision rests on Flagsmith's own analysis. ZeroHour's app-side numbers above are descriptive and require ≥{MIN_PER_ARM} units per arm before
            commenting on a difference. Pooled model version: {CONFIG_VERSION}
            {a.otherVersionRuns.length > 0 && ` (${a.otherVersionRuns.length} run(s) on other model versions excluded)`}.
          </p>
        </Card>
      </div>
    </>
  );
}
