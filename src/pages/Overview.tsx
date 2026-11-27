import { ArrowRight, FlaskConical, Siren } from 'lucide-react';
import { useState } from 'react';
import { DependencyMap } from '../components/DependencyMap';
import { Card, Empty, Notice, PageHeader, Stat, StateBadge, StrategyPill, Tag } from '../components/ui';
import { useAnalysis } from '../data/useAnalysis';
import { EXPERIMENT_ID, FLAG_KEY, HYPOTHESIS } from '../experiment/constants';
import { isConfigured } from '../experiment/flagsmithBrowser';
import { pct, secs } from '../lib/format';
import { href } from '../lib/router';
import { DEPENDENCIES, SERVICE_LABELS } from '../sim/graph';
import { SCENARIO_INFO } from '../sim/scenarios';
import { SERVICE_IDS, type ServiceId, type ServiceState } from '../sim/types';

const ALL_OK = Object.fromEntries(SERVICE_IDS.map((s) => [s, 'operational'])) as Record<ServiceId, ServiceState>;

export default function Overview() {
  const a = useAnalysis();
  const [sel, setSel] = useState<ServiceId>('gateway');
  const c = a.comparison;
  const total = c.control.exposed + c.treatment.exposed;
  const allTrials = a.eligibleCount;
  const secondaryTrials = c.control.secondaryFailureTrials + c.treatment.secondaryFailureTrials;
  const safeTotal = c.control.safeSuccesses + c.treatment.safeSuccesses;
  const allDur = [...c.control.durations, ...c.treatment.durations];
  const meanAll = allDur.length ? allDur.reduce((x, y) => x + y, 0) / allDur.length : null;
  const recent = [...a.trials]
    .filter((t) => t.completionTimestamp)
    .sort((x, y) => (y.completionTimestamp ?? '').localeCompare(x.completionTimestamp ?? ''))
    .slice(0, 8);

  return (
    <>
      <PageHeader
        title="Recover faster. Prove it's safer."
        subtitle={
          <>
            ZeroHour is a simulated incident-recovery laboratory. It runs a real Flagsmith A/B experiment ({EXPERIMENT_ID}) comparing an{' '}
            <b className="text-warn">aggressive</b> and a <b className="text-accent">conservative</b> recovery algorithm on reproducible service failures —
            before anyone trusts either one in production.
          </>
        }
        actions={
          <>
            <a className="btn-primary" href={href('lab')}>
              <Siren className="h-4 w-4" /> Open Incident Lab
            </a>
            <a className="btn-ghost" href={href('results')}>
              View results <ArrowRight className="h-4 w-4" />
            </a>
          </>
        }
      />

      <ol className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-label="How ZeroHour works">
        {[
          ['1 · The problem', 'Restart everything fast, or recover in dependency order? Speed vs. cascading failures.'],
          ['2 · Two strategies', 'Aggressive (parallel restarts) vs. conservative (dependency-ordered, validated). Same simulated world.'],
          ['3 · Flagsmith decides', `The ${FLAG_KEY} flag assigns each incident a strategy and records exposure + outcome events.`],
          ['4 · The evidence', 'Primary metric: safe recovery within 120 simulated seconds. See Results for the official cohort.'],
        ].map(([t, d]) => (
          <li key={t} className="card p-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-accent">{t}</div>
            <p className="mt-1 text-sm text-slate-300">{d}</p>
          </li>
        ))}
      </ol>

      {!isConfigured() && (
        <div className="mb-4">
          <Notice tone="warn">
            Flagsmith is not configured in this build (<span className="font-mono">VITE_FLAGSMITH_ENVIRONMENT_KEY</span> missing). Official visitor trials are
            disabled; Explore mode still works and is excluded from results.
          </Notice>
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Completed incidents" value={a.loading ? '…' : allTrials} hint={`eligible official units · ${a.pooledRuns.length} run(s)`} />
        <Stat label="Safe recovery rate" value={pct(total ? safeTotal / total : null)} hint="both arms pooled — per-arm in Results" tone="ok" />
        <Stat label="Mean time to recover" value={secs(meanAll)} hint="both arms pooled, simulated s, successes only" tone="accent" />
        <Stat label="Trials w/ secondary failure" value={pct(total ? secondaryTrials / total : null)} hint={`${secondaryTrials} of ${total}`} tone="warn" />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card title="Simulated infrastructure" className="lg:col-span-3" right={<Tag tone="ok">steady state</Tag>}>
          <DependencyMap states={ALL_OK} selected={sel} onSelect={setSel} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-sm">
            <div>
              <span className="font-medium">{SERVICE_LABELS[sel]}</span>{' '}
              <span className="text-muted">
                depends on {DEPENDENCIES[sel].length ? DEPENDENCIES[sel].map((d) => SERVICE_LABELS[d]).join(', ') : 'nothing (foundational)'}
              </span>
            </div>
            <StateBadge state="operational" />
          </div>
        </Card>

        <Card title="Experiment status" className="lg:col-span-2" right={<Tag tone="accent">{EXPERIMENT_ID}</Tag>}>
          <p className="text-sm text-slate-300">{HYPOTHESIS.question}</p>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Flag</dt>
              <dd className="font-mono">{FLAG_KEY}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Control</dt>
              <dd><StrategyPill strategy="aggressive" suffix=" 50%" /></dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Treatment</dt>
              <dd><StrategyPill strategy="conservative" suffix=" 50%" /></dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Units (aggr / cons)</dt>
              <dd className="font-mono">{c.control.exposed} / {c.treatment.exposed}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-muted">Evidence</dt>
              <dd className="text-right">
                <Tag tone={c.verdict.kind === 'difference' ? 'ok' : c.verdict.kind === 'no_data' ? 'muted' : 'warn'}>
                  {c.verdict.kind.replace('_', ' ')}
                </Tag>
              </dd>
            </div>
          </dl>
          <a href={href('experiment')} className="btn-ghost mt-4 w-full">
            <FlaskConical className="h-4 w-4" /> Experiment Center
          </a>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Card title="Incident scenarios">
          <ul className="space-y-2.5">
            {Object.entries(SCENARIO_INFO).map(([k, v]) => (
              <li key={k} className="flex gap-3 text-sm">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded bg-panel font-mono text-xs text-accent">{v.code}</span>
                <div>
                  <div className="font-medium">{v.title}</div>
                  <div className="text-muted">{v.summary}</div>
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Recent experiment activity">
          {recent.length === 0 ? (
            <Empty title="No official trials recorded yet">
              Official trials are produced by the synthetic runner (<span className="font-mono">npm run experiment</span>) using real Flagsmith assignment.
            </Empty>
          ) : (
            <ul className="divide-y divide-line text-sm">
              {recent.map((t) => (
                <li key={t.trialId} className="flex items-center justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs text-muted">{t.trialId}</div>
                    <div>{SCENARIO_INFO[t.scenarioType].title} · {t.severity}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {t.assignedVariant && <StrategyPill strategy={t.assignedVariant} />}
                    <Tag tone={t.safeRecoveryUnder120Seconds ? 'ok' : 'crit'}>{t.safeRecoveryUnder120Seconds ? 'safe' : 'fail'}</Tag>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
