import { CircleStop, Cpu, Terminal } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Card, Code, Empty, Notice, PageHeader, StrategyPill, Tag } from '../components/ui';
import { useAnalysis } from '../data/useAnalysis';
import { ALLOWED_SAMPLE_SIZES, EVENTS, EXPERIMENT_ID, EXPERIMENT_NAME, FLAG_KEY, HYPOTHESIS } from '../experiment/constants';
import { EXPERIMENT_URL, isConfigured } from '../experiment/flagsmithBrowser';
import { integration } from '../experiment/integrationLog';
import { pct, secs } from '../lib/format';
import { CONFIG_VERSION, RECOVERY_OBJECTIVE_SECONDS } from '../sim/config';
import { SCENARIO_INFO } from '../sim/scenarios';
import { STRATEGIES, type ScenarioType } from '../sim/types';
import type { PairedSummary, WorkerResponse } from '../workers/batch.worker';

function DiagnosticBatch() {
  const [n, setN] = useState<number>(250);
  const [seed, setSeed] = useState(7);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<Extract<WorkerResponse, { type: 'done' }> | null>(null);
  const worker = useRef<Worker | null>(null);

  useEffect(() => () => worker.current?.terminate(), []);

  const start = () => {
    worker.current?.terminate();
    const w = new Worker(new URL('../workers/batch.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    setResult(null);
    setProgress({ done: 0, total: n });
    w.onmessage = (e: MessageEvent<WorkerResponse>) => {
      if (e.data.type === 'progress') setProgress({ done: e.data.done, total: e.data.total });
      else {
        setResult(e.data);
        setProgress(null);
        integration.log('info', 'simulation', `Local paired diagnostic ${e.data.cancelled ? 'cancelled' : 'completed'}: ${e.data.done}/${e.data.total} scenarios`);
      }
    };
    w.postMessage({ type: 'start', seed, n });
  };
  const cancel = () => worker.current?.postMessage({ type: 'cancel' });
  const s: PairedSummary | null = result?.summary ?? null;

  return (
    <Card title="Local model diagnostics (paired counterfactual)" right={<Tag tone="warn">local · not in results</Tag>}>
      <p className="text-sm text-slate-300">
        Runs <i>both</i> strategies on the same generated scenarios in a Web Worker to sanity-check the simulation model. There is no assignment and
        nothing is sent to Flagsmith — this is a model diagnostic, not the experiment.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label>
          <span className="label">Scenarios</span>
          <select className="input mt-1 w-28" value={n} onChange={(e) => setN(Number(e.target.value))} disabled={!!progress}>
            {ALLOWED_SAMPLE_SIZES.map((x) => (
              <option key={x} value={x}>{x}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">Seed</span>
          <input className="input mt-1 w-28 font-mono" value={seed} disabled={!!progress} onChange={(e) => setSeed(Number(e.target.value.replace(/\D/g, '').slice(0, 9)) || 0)} />
        </label>
        {progress ? (
          <button className="btn-ghost" onClick={cancel}><CircleStop className="h-4 w-4" /> Cancel</button>
        ) : (
          <button className="btn-primary" onClick={start}><Cpu className="h-4 w-4" /> Run diagnostic</button>
        )}
      </div>
      {progress && (
        <div className="mt-3" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
          <div className="h-1.5 overflow-hidden rounded bg-panel">
            <div className="h-full bg-accent" style={{ width: `${(100 * progress.done) / progress.total}%` }} />
          </div>
          <div className="mt-1 font-mono text-xs text-muted">{progress.done}/{progress.total}</div>
        </div>
      )}
      {s && result && (
        <div className="mt-4 overflow-x-auto">
          <p className="mb-2 text-xs text-muted">
            {result.cancelled ? 'Cancelled — partial: ' : ''}
            {result.done} scenarios × 2 strategies in {result.ms.toFixed(0)} ms.
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1 pr-2 font-medium">Scenario</th>
                {STRATEGIES.map((st) => (
                  <th key={st} className="py-1 pr-2 font-medium">{st} safe / 2nd</th>
                ))}
              </tr>
            </thead>
            <tbody className="font-mono">
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2 font-sans font-medium">All</td>
                {STRATEGIES.map((st) => (
                  <td key={st} className="py-1.5 pr-2">{pct(s[st].safe / s[st].n)} / {pct(s[st].secondary / s[st].n)}</td>
                ))}
              </tr>
              {Object.entries(s.byScenario).map(([k, row]) => (
                <tr key={k} className="border-t border-line">
                  <td className="py-1.5 pr-2 font-sans">{SCENARIO_INFO[k as ScenarioType].title}</td>
                  {STRATEGIES.map((st) => (
                    <td key={st} className="py-1.5 pr-2">{pct(row[st].safe / row[st].n)} / {pct(row[st].secondary / row[st].n)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export default function ExperimentCenter() {
  const a = useAnalysis('all');
  const integ = useSyncExternalStore(integration.subscribe, integration.get);
  return (
    <>
      <PageHeader
        title="Experiment Center"
        subtitle={`${EXPERIMENT_NAME}. Pre-registered design, real Flagsmith assignment, and the record of every official run.`}
        actions={EXPERIMENT_URL ? <a className="btn-ghost" href={EXPERIMENT_URL} target="_blank" rel="noreferrer">Open in Flagsmith ↗</a> : undefined}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Research question & hypotheses" className="lg:col-span-2">
          <p className="text-sm font-medium">{HYPOTHESIS.question}</p>
          <dl className="mt-3 space-y-2 text-sm">
            <div><dt className="label">H₀ (null)</dt><dd className="text-slate-300">{HYPOTHESIS.null}</dd></div>
            <div><dt className="label">H₁ (alternative)</dt><dd className="text-slate-300">{HYPOTHESIS.alternative}</dd></div>
            <div><dt className="label">Guardrail</dt><dd className="text-slate-300">{HYPOTHESIS.guardrail}</dd></div>
          </dl>
        </Card>
        <Card title="Configuration">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between gap-2"><dt className="text-muted">Experiment</dt><dd className="font-mono">{EXPERIMENT_ID}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Flag</dt><dd className="font-mono">{FLAG_KEY}</dd></div>
            <div className="flex items-center justify-between gap-2"><dt className="text-muted">Control (flag value)</dt><dd><StrategyPill strategy="aggressive" suffix=" 50%" /></dd></div>
            <div className="flex items-center justify-between gap-2"><dt className="text-muted">Variation key</dt><dd><StrategyPill strategy="conservative" suffix=" 50%" /></dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Model version</dt><dd className="font-mono">{CONFIG_VERSION}</dd></div>
            <div className="flex justify-between gap-2"><dt className="text-muted">Browser SDK</dt><dd>{isConfigured() ? <Tag tone={integ.status === 'connected' ? 'ok' : integ.status === 'error' ? 'crit' : 'muted'}>{integ.status}</Tag> : <Tag tone="warn">not configured</Tag>}</dd></div>
          </dl>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Primary metric">
          <p className="font-mono text-sm text-accent">{EVENTS.primary}</p>
          <p className="mt-2 text-sm text-slate-300">
            An experimental unit (one anonymous identity = one incident) converts when <b>all</b> hold: required services restored, health checks pass, no
            unresolved secondary failures, and virtual recovery time ≤ {RECOVERY_OBJECTIVE_SECONDS}s (inclusive).
          </p>
          <ul className="mt-3 space-y-1 text-sm text-muted">
            <li>• Denominator: exposed units (Flagsmith records exposure inside <Code>getExperimentFlag</Code>).</li>
            <li>• Failures send <b>no</b> success event. At most one conversion per identity (idempotency ledger).</li>
            <li>• Guardrail event <Code>{EVENTS.guardrail}</Code>; audit event <Code>{EVENTS.completed}</Code> (value = duration).</li>
          </ul>
        </Card>
        <Card title="Official synthetic runner" right={<Tag tone="accent">CLI · protected</Tag>}>
          <p className="text-sm text-slate-300">
            Official batches are run from the command line, never from this public page. Each unit gets a fresh identity, a scenario drawn from
            (seed, index) <i>before</i> assignment, a real Flagsmith variant, and its outcome events.
          </p>
          <pre className="mt-3 overflow-x-auto rounded-md bg-panel p-3 font-mono text-xs text-sky-200">
{`npm run verify:flagsmith          # 10-trial smoke run (DEMO environment)
npm run experiment -- --yes       # pre-registered: 500 units, seed 20261127 (OFFICIAL env)
npm run results:fetch             # official Flagsmith snapshot`}
          </pre>
          <p className="mt-2 flex items-center gap-1.5 text-xs text-muted"><Terminal className="h-3.5 w-3.5" /> Bounded concurrency (4), rate-limited (6/s), retries with backoff, Ctrl-C cancels safely.</p>
        </Card>
      </div>

      <div className="mt-4">
        <Card title="Run history" right={<span className="text-xs text-muted">from committed data/runs/*.json</span>}>
          {a.loading ? (
            <p className="text-sm text-muted">Loading…</p>
          ) : a.runs.length === 0 ? (
            <Empty title="No runs recorded yet">Run the smoke test once Flagsmith is configured; run files appear here after they are committed and deployed.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    {['Run', 'Kind', 'Status', 'Seed', 'Requested', 'Completed', 'Excluded', 'Int. failed', 'Events', 'Flush', 'Model', 'Started'].map((h) => (
                      <th key={h} className="py-1.5 pr-3 font-medium">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="font-mono text-xs">
                  {a.runs.map((r) => (
                    <tr key={r.runId} className="border-t border-line">
                      <td className="py-2 pr-3">{r.runId}</td>
                      <td className="pr-3"><Tag tone={r.kind === 'official' ? 'accent' : 'muted'}>{r.kind}</Tag></td>
                      <td className="pr-3"><Tag tone={r.status === 'completed' ? 'ok' : r.status === 'failed' ? 'crit' : 'warn'}>{r.status}</Tag></td>
                      <td className="pr-3">{r.seed}</td>
                      <td className="pr-3">{r.requestedSampleSize}</td>
                      <td className="pr-3">{r.counts.completed}</td>
                      <td className="pr-3">{r.counts.excluded}</td>
                      <td className="pr-3">{r.counts.integrationFailed}</td>
                      <td className="pr-3">{r.counts.eventsQueued}</td>
                      <td className="pr-3">{r.flushStatus}</td>
                      <td className="pr-3">{r.configurationVersion}</td>
                      <td className="pr-3">{r.startedAt.slice(0, 16).replace('T', ' ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {a.runs.length > 0 && (
            <p className="mt-3 text-xs text-muted">
              Pooled for analysis (model {CONFIG_VERSION}): {a.eligibleCount} eligible units · aggressive {a.comparison.control.exposed} / conservative{' '}
              {a.comparison.treatment.exposed} · safe rates {pct(a.comparison.control.safeRate)} vs {pct(a.comparison.treatment.safeRate)} · median TTR{' '}
              {secs(a.comparison.control.medianTTR)} vs {secs(a.comparison.treatment.medianTTR)}.
            </p>
          )}
        </Card>
      </div>

      <div className="mt-4">
        <DiagnosticBatch />
      </div>
      <div className="mt-4">
        <Notice>
          Why Flagsmith is essential: the strategy each unit runs is decided by the <span className="font-mono">{FLAG_KEY}</span> multivariate flag. Without
          Flagsmith there is no randomized assignment, no exposure record, and no official analysis — ZeroHour cannot produce an experiment result on its own.
        </Notice>
      </div>
    </>
  );
}
