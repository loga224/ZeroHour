import { FastForward, GitCompareArrows, Pause, Play, RotateCcw, Shuffle, Siren } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { DependencyMap } from '../components/DependencyMap';
import { Timeline } from '../components/Timeline';
import { Card, Notice, PageHeader, StateBadge, StrategyPill, Tag } from '../components/ui';
import { FLAG_KEY } from '../experiment/constants';
import {
  VISITOR_TRIALS_ENABLED,
  connect,
  isConfigured,
  loadVisitorTrial,
  runOfficialVisitorTrial,
  visitorScenario,
  type OfficialVisitorTrial,
} from '../experiment/flagsmithBrowser';
import { getVisitorIdentity } from '../experiment/identity';
import { integration } from '../experiment/integrationLog';
import type { Assignment } from '../experiment/variant';
import { secs, vt } from '../lib/format';
import { statesAt, usePlayback } from '../lib/playback';
import { RECOVERY_OBJECTIVE_SECONDS, generateScenario, simulate } from '../sim/index';
import { SERVICE_LABELS, recoveryLevels } from '../sim/graph';
import { SCENARIO_INFO } from '../sim/scenarios';
import {
  SCENARIO_TYPES,
  SEVERITIES,
  STRATEGIES,
  type Scenario,
  type ScenarioType,
  type ServiceId,
  type Severity,
  type Strategy,
  type TrialResult,
} from '../sim/types';

type Mode = 'official' | 'explore';
const SPEEDS = [5, 15, 40] as const;
const other = (s: Strategy): Strategy => (s === 'aggressive' ? 'conservative' : 'aggressive');

function OutcomeCard({ r, label }: { r: TrialResult; label: string }) {
  return (
    <div className="rounded-md border border-line bg-panel p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="label">{label}</span>
        <StrategyPill strategy={r.strategy} />
      </div>
      <div className={`text-lg font-semibold ${r.safeRecoveryUnder120s ? 'text-ok' : 'text-crit'}`}>
        {r.safeRecoveryUnder120s ? 'Safe recovery ≤120s' : r.recoverySuccess ? 'Recovered — missed 120s objective' : `Recovery failed (${r.status})`}
      </div>
      <dl className="mt-2 grid grid-cols-3 gap-2 text-sm">
        <div>
          <dt className="text-xs text-muted">Duration</dt>
          <dd className="font-mono">{secs(r.durationSeconds)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">2nd failures</dt>
          <dd className={`font-mono ${r.secondaryFailureCount ? 'text-crit' : ''}`}>{r.secondaryFailureCount}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted">Retries</dt>
          <dd className="font-mono">{r.retryCount}</dd>
        </div>
      </dl>
    </div>
  );
}

export default function IncidentLab() {
  const identity = useMemo(() => getVisitorIdentity(), []);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  // Public exploration is the default; live trials are opt-in and go to the DEMO experiment only.
  const [mode, setMode] = useState<Mode>('explore');
  const [delivery, setDelivery] = useState<OfficialVisitorTrial['delivery'] | null>(null);
  const [revealedFor, setRevealedFor] = useState<TrialResult | null>(null);
  const [prior, setPrior] = useState(() => loadVisitorTrial());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [type, setType] = useState<ScenarioType>('database_outage');
  const [severity, setSeverity] = useState<Severity>('medium');
  const [seed, setSeed] = useState(1337);
  const [manualStrategy, setManualStrategy] = useState<Strategy>('aggressive');

  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [primary, setPrimary] = useState<TrialResult | null>(null);
  const [counterfactual, setCounterfactual] = useState<TrialResult | null>(null);
  const [view, setView] = useState<'primary' | 'counterfactual'>('primary');
  const [runKind, setRunKind] = useState<'official' | 'explore'>('explore');
  const [speed, setSpeed] = useState<number>(15);
  const [selected, setSelected] = useState<ServiceId | null>(null);

  useEffect(() => {
    if (isConfigured()) void connect(identity.id).then(setAssignment);
  }, [identity.id]);

  const assigned = assignment?.ok ? assignment.strategy : null;
  const [strategyTouched, setStrategyTouched] = useState(false);
  // Explore defaults to the Flagsmith-assigned strategy but either can be chosen (diagnostic only).
  const exploreStrategy: Strategy = strategyTouched || !assigned ? manualStrategy : assigned;
  const shown = view === 'counterfactual' && counterfactual ? counterfactual : primary;
  const pb = usePlayback(shown, speed);
  // Once the primary run has finished playing, keep its outcome visible (e.g. while a counterfactual plays).
  useEffect(() => {
    if (pb.done && view === 'primary' && primary) setRevealedFor(primary);
  }, [pb.done, view, primary]);
  const primaryRevealed = !!primary && revealedFor === primary;
  const states = shown ? statesAt(shown, pb.t) : null;
  const visible = useMemo(() => (shown ? shown.timeline.filter((e) => e.t <= pb.t) : []), [shown, pb.t]);
  const cascaded = useMemo(
    () => new Set(visible.filter((e) => e.kind === 'secondary' && e.service).map((e) => e.service as ServiceId)),
    [visible],
  );
  const order = useMemo(() => {
    if (!scenario || shown?.strategy !== 'conservative') return undefined;
    const o: Partial<Record<ServiceId, number>> = {};
    recoveryLevels(scenario.initial).forEach((g, i) => g.forEach((s) => (o[s] = i + 1)));
    return o;
  }, [scenario, shown?.strategy]);

  const start = (sc: Scenario, r: TrialResult, kind: 'official' | 'explore') => {
    setScenario(sc);
    setPrimary(r);
    setCounterfactual(null);
    setView('primary');
    setRunKind(kind);
    setSelected(null);
    if (kind === 'explore') setDelivery(null);
  };

  const runOfficial = async () => {
    setBusy(true);
    setError(null);
    const out = await runOfficialVisitorTrial(identity.id);
    setBusy(false);
    if ('error' in out) {
      setError(out.error);
      return;
    }
    start(out.scenario, out.result, 'official');
    setDelivery(out.delivery);
    setPrior(loadVisitorTrial());
  };

  const runExplore = () => {
    const sc = generateScenario(seed, 0, { type, severity });
    integration.log('info', 'simulation', `Explore run ${sc.id} with ${exploreStrategy} (local, excluded from results)`);
    start(sc, simulate(sc, exploreStrategy), 'explore');
  };

  const replayOther = () => {
    if (!scenario || !primary) return;
    const cf = simulate(scenario, other(primary.strategy));
    integration.log('info', 'simulation', `Counterfactual replay of ${scenario.id} with ${cf.strategy} (diagnostic, not sent)`);
    setCounterfactual(cf);
    setView('counterfactual');
  };

  const selActions = shown && selected ? shown.actions.filter((a) => a.serviceId === selected && a.virtualStartTime <= pb.t) : [];
  const activeActions = shown ? shown.actions.filter((a) => a.virtualStartTime <= pb.t && (a.virtualEndTime ?? Infinity) > pb.t) : [];

  return (
    <>
      <PageHeader
        title="Incident Lab"
        subtitle="Inject a simulated incident and watch a recovery algorithm work against the dependency graph in virtual time. Every run is deterministic for its seed."
      />

      <div className="grid gap-4 xl:grid-cols-[340px_1fr]">
        <div className="space-y-4">
          <Card title="Your Flagsmith assignment">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Identity</dt>
                <dd className="truncate font-mono text-xs" title={identity.id}>{identity.id.slice(0, 22)}…</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted">Flag</dt>
                <dd className="font-mono text-xs">{FLAG_KEY}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-muted">Variant</dt>
                <dd>
                  {!isConfigured() ? (
                    <Tag tone="warn">not configured</Tag>
                  ) : assignment === null ? (
                    <span className="text-xs text-muted">resolving…</span>
                  ) : assignment.ok ? (
                    <StrategyPill strategy={assignment.strategy} suffix={` · ${assignment.variantKey}`} />
                  ) : (
                    <Tag tone="crit">{assignment.reason}</Tag>
                  )}
                </dd>
              </div>
              {assignment?.ok && (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted">Enrolled</dt>
                  <dd>{assignment.inExperiment ? <Tag tone="ok">in experiment</Tag> : <Tag tone="warn">not enrolled</Tag>}</dd>
                </div>
              )}
            </dl>
            <p className="mt-3 text-xs text-muted">
              Assignment comes from Flagsmith (demo environment) for this anonymous identity. It is read without recording an exposure; an exposure
              is recorded only if you run a live trial.
            </p>
          </Card>

          <Card>
            <div role="tablist" aria-label="Lab mode" className="mb-4 grid grid-cols-2 gap-1 rounded-md bg-panel p-1">
              {(['explore', 'official'] as const).map((m) => (
                <button
                  key={m}
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => setMode(m)}
                  className={`rounded px-2 py-1.5 text-sm ${mode === m ? 'bg-card text-ink' : 'text-muted hover:text-ink'}`}
                >
                  {m === 'official' ? 'Live trial' : 'Explore'}
                </button>
              ))}
            </div>

            {mode === 'official' ? (
              <div className="space-y-3 text-sm">
                <p className="text-slate-300">
                  Run one real trial in the <b>demo</b> Flagsmith experiment: your scenario is derived from your identity (never from your variant), the
                  exposure is recorded with <span className="font-mono text-xs">getExperimentFlag</span>, and the outcome is sent once.
                </p>
                <Notice tone="accent">
                  The official ZH-001 cohort runs in a separate Flagsmith environment that this website never touches, so live trials cannot
                  contaminate it.
                </Notice>
                <div className="rounded-md border border-line bg-panel p-2.5 text-xs">
                  <div className="text-muted">Your incident</div>
                  <div className="mt-0.5 font-medium">
                    {(() => {
                      const sc = visitorScenario(identity.id);
                      return `${SCENARIO_INFO[sc.type].title} · ${sc.severity}`;
                    })()}
                  </div>
                </div>
                {prior ? (
                  <Notice tone="ok">
                    Live trial already recorded for this identity ({prior.strategy}, {prior.safe ? 'safe' : 'not safe'}, {secs(prior.duration)}). Further runs use
                    Explore mode.
                  </Notice>
                ) : (
                  <button
                    className="btn-primary w-full"
                    disabled={!isConfigured() || !VISITOR_TRIALS_ENABLED || busy || !assignment?.ok || !assignment.inExperiment}
                    onClick={runOfficial}
                  >
                    <Siren className="h-4 w-4" /> {busy ? 'Recording…' : 'Run my live trial'}
                  </button>
                )}
                {!isConfigured() && <Notice tone="warn">Flagsmith key not configured in this build — live trials disabled.</Notice>}
                {isConfigured() && !VISITOR_TRIALS_ENABLED && (
                  <Notice tone="warn">Live trials are switched off in this deployment. Your assignment above is still read live from Flagsmith.</Notice>
                )}
                {assignment?.ok && !assignment.inExperiment && VISITOR_TRIALS_ENABLED && (
                  <Notice tone="warn">Your identity is not enrolled in a running demo experiment, so no exposure can be recorded.</Notice>
                )}
                {delivery === 'flush_failed' && <Notice tone="crit">Events could not be flushed — this trial may not appear in Flagsmith.</Notice>}
                {delivery === 'flush_requested' && (
                  <Notice tone="ok">Events flushed to the demo experiment. The SDK cannot confirm each event; Flagsmith's dashboard is the source of truth.</Notice>
                )}
                {error && <Notice tone="crit">{error}</Notice>}
              </div>
            ) : (
              <div className="space-y-3">
                <Notice tone="warn">Explore runs are local diagnostics — never sent to Flagsmith, excluded from results.</Notice>
                <label className="block">
                  <span className="label">Scenario</span>
                  <select className="input mt-1" value={type} onChange={(e) => setType(e.target.value as ScenarioType)}>
                    {SCENARIO_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {SCENARIO_INFO[t].code} — {SCENARIO_INFO[t].title}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="label">Severity</span>
                    <select className="input mt-1" value={severity} onChange={(e) => setSeverity(e.target.value as Severity)}>
                      {SEVERITIES.map((s) => (
                        <option key={s}>{s}</option>
                      ))}
                    </select>
                  </label>
                  <label className="block">
                    <span className="label">Seed</span>
                    <div className="mt-1 flex gap-1">
                      <input
                        className="input font-mono"
                        inputMode="numeric"
                        value={seed}
                        onChange={(e) => {
                          const v = Number(e.target.value.replace(/\D/g, '').slice(0, 9));
                          setSeed(Number.isFinite(v) ? v : 0);
                        }}
                        aria-label="Scenario seed"
                      />
                      <button className="btn-ghost px-2" onClick={() => setSeed(Math.floor(Math.random() * 1e6))} aria-label="Random seed" title="Random seed (scenario only)">
                        <Shuffle className="h-4 w-4" />
                      </button>
                    </div>
                  </label>
                </div>
                <div>
                  <span className="label">Strategy</span>
                  <div className="mt-1 grid grid-cols-2 gap-1" role="group" aria-label="Recovery strategy">
                    {STRATEGIES.map((s) => (
                      <button
                        key={s}
                        className={`btn-ghost ${exploreStrategy === s ? 'border-accent' : ''}`}
                        aria-pressed={exploreStrategy === s}
                        onClick={() => {
                          setManualStrategy(s);
                          setStrategyTouched(true);
                        }}
                      >
                        {s}
                      </button>
                    ))}
                    <p className="col-span-2 text-xs text-muted">
                      {assigned
                        ? `Defaults to your Flagsmith-assigned strategy (${assigned}). Choosing manually is diagnostic only.`
                        : 'Local simulation mode: no Flagsmith assignment available — strategy chosen manually, never counted.'}
                    </p>
                  </div>
                </div>
                <button className="btn-primary w-full" onClick={runExplore}>
                  <Play className="h-4 w-4" /> Inject incident
                </button>
              </div>
            )}
          </Card>
        </div>

        <div className="space-y-4">
          <Card
            title={
              <span className="flex flex-wrap items-center gap-2">
                {scenario ? `${SCENARIO_INFO[scenario.type].title} · ${scenario.severity}` : 'No active incident'}
                {shown && <StrategyPill strategy={shown.strategy} />}
                {shown && (view === 'counterfactual' ? <Tag tone="warn">counterfactual · diagnostic</Tag> : runKind === 'official' ? <Tag tone="ok">live trial · demo experiment</Tag> : <Tag>explore · local</Tag>)}
              </span>
            }
            right={
              shown && (
                <div className="text-right font-mono">
                  <div className={`text-xl tabular-nums ${pb.t > RECOVERY_OBJECTIVE_SECONDS ? 'text-crit' : 'text-ink'}`}>{vt(pb.t)}</div>
                  <div className="text-[10px] text-muted">simulated · real {(pb.realMs / 1000).toFixed(1)}s</div>
                </div>
              )
            }
          >
            {states ? (
              <>
                <DependencyMap states={states} selected={selected} onSelect={setSelected} cascaded={cascaded} order={order} />
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded bg-panel" aria-hidden>
                  <div className="h-full bg-accent transition-[width]" style={{ width: `${Math.min(100, (pb.t / Math.max(shown!.durationSeconds, RECOVERY_OBJECTIVE_SECONDS)) * 100)}%` }} />
                </div>
                <div className="mt-1 flex justify-between font-mono text-[10px] text-muted">
                  <span>T+0</span>
                  <span>objective {RECOVERY_OBJECTIVE_SECONDS}s</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {pb.playing ? (
                    <button className="btn-ghost" onClick={pb.pause}><Pause className="h-4 w-4" /> Pause</button>
                  ) : pb.done ? (
                    <button className="btn-ghost" onClick={pb.restart}><RotateCcw className="h-4 w-4" /> Replay</button>
                  ) : (
                    <button className="btn-ghost" onClick={pb.resume}><Play className="h-4 w-4" /> Play</button>
                  )}
                  <button className="btn-ghost" onClick={pb.skip} disabled={pb.done}><FastForward className="h-4 w-4" /> Skip to end</button>
                  <div className="ml-auto flex items-center gap-1 text-xs text-muted" role="group" aria-label="Playback speed">
                    {SPEEDS.map((s) => (
                      <button key={s} onClick={() => setSpeed(s)} aria-pressed={speed === s} className={`rounded px-2 py-1 font-mono ${speed === s ? 'bg-panel text-ink' : 'hover:text-ink'}`}>
                        {s}×
                      </button>
                    ))}
                  </div>
                </div>
                {selected && (
                  <div className="mt-3 rounded-md border border-line bg-panel p-3 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="font-medium">{SERVICE_LABELS[selected]}</span>
                      <StateBadge state={states[selected]} />
                    </div>
                    <div className="mt-1 text-xs text-muted">
                      Initial: {scenario?.initial[selected]} · restart attempts so far: {selActions.filter((a) => a.actionType === 'restart').length}
                      {scenario && ` · fragility ${(scenario.fates[selected].fragility * 100).toFixed(0)}%`}
                    </div>
                    <ul className="mt-2 space-y-1 font-mono text-xs">
                      {selActions.length === 0 && <li className="text-muted">No recovery actions yet.</li>}
                      {selActions.map((a) => (
                        <li key={a.actionId} className="flex justify-between gap-2">
                          <span>{a.actionType}{a.attempt ? ` #${a.attempt}` : ''} · deps {a.dependencyStatus}</span>
                          <span className="text-muted">
                            {vt(a.virtualStartTime)} → {a.virtualEndTime !== null && a.virtualEndTime <= pb.t ? `${vt(a.virtualEndTime)} ${a.outcome}` : 'running'}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {activeActions.length > 0 && !pb.done && (
                  <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Active recovery actions">
                    {activeActions.map((a) => (
                      <span key={a.actionId} className="rounded border border-accent/30 px-1.5 py-0.5 font-mono text-[11px] text-accent">
                        {a.serviceId === 'system' ? 'system' : SERVICE_LABELS[a.serviceId]}: {a.actionType}
                      </span>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <div className="py-16 text-center text-sm text-muted">Inject an incident in Explore mode (or run your live trial).</div>
            )}
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="Recovery timeline">
              <Timeline entries={visible} />
            </Card>
            <Card title="Outcome & counterfactual">
              {primary && (primaryRevealed || (pb.done && view === 'primary')) ? (
                <div className="space-y-3">
                  <OutcomeCard r={primary} label={runKind === 'official' ? 'Live trial outcome (demo experiment)' : 'Explore outcome'} />
                  {counterfactual ? (
                    <>
                      <OutcomeCard r={counterfactual} label="Counterfactual (same seed)" />
                      <p className="text-sm text-slate-300">
                        Same scenario and identical random draws; only the algorithm changed.{' '}
                        {counterfactual.safeRecoveryUnder120s === primary.safeRecoveryUnder120s
                          ? 'Both strategies reached the same primary outcome here.'
                          : `${(counterfactual.safeRecoveryUnder120s ? counterfactual : primary).strategy} met the objective; the other did not.`}{' '}
                        One incident is an anecdote, not evidence — see Results for the experiment.
                      </p>
                      <div className="flex gap-2">
                        <button className="btn-ghost flex-1" aria-pressed={view === 'primary'} onClick={() => setView('primary')}>Watch {primary.strategy}</button>
                        <button className="btn-ghost flex-1" aria-pressed={view === 'counterfactual'} onClick={() => setView('counterfactual')}>Watch {counterfactual.strategy}</button>
                      </div>
                    </>
                  ) : (
                    <button className="btn-ghost w-full" onClick={replayOther}>
                      <GitCompareArrows className="h-4 w-4" /> Counterfactual replay with {other(primary.strategy)}
                    </button>
                  )}
                  <p className="text-xs text-muted">Counterfactual replays are diagnostic only and are never sent to Flagsmith.</p>
                </div>
              ) : (
                <p className="text-sm text-muted">{primary ? 'Outcome appears when playback finishes (or skip to end).' : 'No outcome yet.'}</p>
              )}
            </Card>
          </div>
        </div>
      </div>
    </>
  );
}
