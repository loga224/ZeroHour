import { RefreshCw } from 'lucide-react';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { Card, Empty, PageHeader, Stat, Tag } from '../components/ui';
import { useAnalysis } from '../data/useAnalysis';
import { FLAG_KEY } from '../experiment/constants';
import { ENV_KEY, EXPERIMENT_URL, VISITOR_TRIALS_ENABLED, connect, isConfigured } from '../experiment/flagsmithBrowser';
import { getVisitorIdentity } from '../experiment/identity';
import { integration, type LogEntry } from '../experiment/integrationLog';
import { CONFIG_VERSION } from '../sim/config';

const LEVEL_TONE: Record<LogEntry['level'], 'muted' | 'ok' | 'warn' | 'crit'> = { info: 'muted', success: 'ok', warn: 'warn', error: 'crit' };

export default function Diagnostics() {
  const s = useSyncExternalStore(integration.subscribe, integration.get);
  const a = useAnalysis('all');
  const [filter, setFilter] = useState<LogEntry['category'] | 'all'>('all');
  const log = s.log.filter((e) => filter === 'all' || e.category === filter);

  const official = useMemo(() => {
    const ev = a.runs.flatMap((r) => r.integrationEvents);
    const trials = a.runs.flatMap((r) => r.trials);
    return {
      runs: a.runs.length,
      exposures: ev.filter((e) => e.eventType === 'exposure').length,
      flushed: ev.filter((e) => e.deliveryStatus === 'flushed').length,
      failedEvents: ev.filter((e) => e.deliveryStatus === 'failed').length,
      // counts.duplicatesBlocked already includes every skipped_duplicate event — don't double count.
      duplicates: a.runs.reduce((n, r) => n + r.counts.duplicatesBlocked, 0),
      unconfirmed: ev.filter((e) => e.deliveryStatus === 'unconfirmed').length,
      sdkWarnings: a.runs.reduce((n, r) => n + (r.sdkLog?.length ?? 0), 0),
      excluded: trials.filter((t) => t.trialStatus === 'excluded'),
      intFailed: trials.filter((t) => t.trialStatus === 'integration_failed'),
      retried: trials.filter((t) => t.assignmentAttempts > 1).length,
      cancelled: a.runs.reduce((n, r) => n + r.counts.cancelled, 0),
    };
  }, [a.runs]);

  const reasons = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of [...official.excluded, ...official.intFailed]) m.set(t.exclusionReason ?? 'unknown', (m.get(t.exclusionReason ?? 'unknown') ?? 0) + 1);
    return [...m.entries()];
  }, [official]);

  return (
    <>
      <PageHeader
        title="Activity & Diagnostics"
        subtitle="Integration health, event delivery and deduplication for this browser session and for every committed official run."
        actions={
          <button className="btn-ghost" disabled={!isConfigured()} onClick={() => void connect(getVisitorIdentity().id)}>
            <RefreshCw className="h-4 w-4" /> Check connection
          </button>
        }
      />

      <h2 className="mb-2 text-sm font-semibold text-muted">All committed runs — official + smoke (from run records)</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Exposures recorded" value={official.exposures} hint={`${official.runs} run(s)`} />
        <Stat
          label="Events flushed (no SDK errors)"
          value={official.flushed}
          hint={`${official.unconfirmed} unconfirmed · ${official.failedEvents} failed · ${official.sdkWarnings} SDK warnings`}
          tone={official.failedEvents || official.unconfirmed ? 'warn' : 'ok'}
        />
        <Stat label="Duplicates blocked" value={official.duplicates} hint="idempotency ledger" />
        <Stat label="Excluded / failed / cancelled" value={`${official.excluded.length} / ${official.intFailed.length} / ${official.cancelled}`} hint={`${official.retried} assignment(s) needed retries`} tone={official.intFailed.length ? 'crit' : 'default'} />
      </div>
      {reasons.length > 0 && (
        <Card title="Exclusion & failure reasons" className="mt-3">
          <ul className="font-mono text-xs">
            {reasons.map(([r, n]) => (
              <li key={r} className="flex justify-between border-t border-line py-1.5 first:border-0"><span>{r}</span><span>{n}</span></li>
            ))}
          </ul>
        </Card>
      )}

      <h2 className="mb-2 mt-6 text-sm font-semibold text-muted">This browser session</h2>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Integration status">
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted">Connection</dt><dd><Tag tone={s.status === 'connected' ? 'ok' : s.status === 'error' ? 'crit' : 'muted'}>{s.status}</Tag></dd></div>
            <div className="flex justify-between"><dt className="text-muted">Experiment seen</dt><dd className="text-right font-mono text-xs">{s.experimentSeen ? `#${s.experimentSeen.id}` : 'none'}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Exposures</dt><dd className="font-mono">{s.exposures}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Outcome events queued</dt><dd className="font-mono">{s.outcomesQueued}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Flushes ok / failed</dt><dd className="font-mono">{s.flushes} / {s.flushFailures}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Duplicates blocked</dt><dd className="font-mono">{s.duplicatesBlocked}</dd></div>
            <div className="flex justify-between"><dt className="text-muted">Last check</dt><dd className="font-mono text-xs">{s.lastCheck?.slice(11, 19) ?? '—'}</dd></div>
            {s.lastError && <div className="text-xs text-crit">{s.lastError}</div>}
          </dl>
        </Card>
        <Card title="Configuration diagnostics" className="lg:col-span-2">
          <ul className="space-y-1.5 text-sm">
            {[
              ['VITE_FLAGSMITH_ENVIRONMENT_KEY', ENV_KEY ? `set (${ENV_KEY.slice(0, 4)}…)` : 'missing', !!ENV_KEY],
              ['VITE_FLAGSMITH_EXPERIMENT_URL', EXPERIMENT_URL ? 'set' : 'not set (optional)', true],
              ['Live visitor trials (demo experiment)', VISITOR_TRIALS_ENABLED ? 'enabled' : 'disabled — read-only exploration', true],
              ['Website Flagsmith environment', 'demo (official cohort uses a separate environment)', true],
              ['Flag key', FLAG_KEY, true],
              ['Simulation model version', CONFIG_VERSION, true],
              ['Server/admin secrets in bundle', 'none — runner & admin scripts are CLI-only', true],
              ['Identity storage', getVisitorIdentity().persisted ? 'localStorage (anonymous)' : 'session only (storage blocked)', true],
            ].map(([k, v, ok]) => (
              <li key={k as string} className="flex flex-wrap justify-between gap-2 border-t border-line pt-1.5 first:border-0 first:pt-0">
                <span className="font-mono text-xs">{k as string}</span>
                <span className={`text-xs ${ok ? 'text-slate-300' : 'text-warn'}`}>{v as string}</span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card
        title="Session activity log"
        className="mt-4"
        right={
          <select className="input w-40 py-1 text-xs" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter log category">
            {['all', 'assignment', 'exposure', 'outcome', 'dedupe', 'flush', 'config', 'simulation'].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        }
      >
        {log.length === 0 ? (
          <Empty title="No activity in this session yet">Visit the Incident Lab to connect, run trials, or replay incidents.</Empty>
        ) : (
          <ol className="max-h-96 space-y-1 overflow-y-auto font-mono text-xs">
            {log.map((e) => (
              <li key={e.id} className="flex gap-2 border-t border-line py-1 first:border-0">
                <span className="shrink-0 text-muted">{e.at.slice(11, 19)}</span>
                <Tag tone={LEVEL_TONE[e.level]}>{e.category}</Tag>
                <span className="break-all text-slate-200">{e.message}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </>
  );
}
