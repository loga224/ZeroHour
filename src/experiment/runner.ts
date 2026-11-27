import { CONFIG_VERSION, generateScenario, simulate } from '../sim/index';
import { EVENTS, EXPERIMENT_ID, FLAG_KEY } from './constants';
import type { EventLedger } from './ledger';
import type { ExperimentRun, ExperimentTrial, IntegrationEvent } from './records';
import { parseAssignment, type FlagLike } from './variant';

/** The subset of the official Flagsmith SDK (Node or browser adapter) the runner uses. */
export interface ExperimentClient {
  getExperimentFlag(featureName: string, identifier: string): Promise<FlagLike>;
  trackEvent(event: string, opts: { identifier: string; value?: number; metadata?: Record<string, unknown> }): void;
  flush(): Promise<void>;
}

export interface RunOptions {
  runId: string;
  seed: number;
  sampleSize: number;
  kind: 'official' | 'smoke';
  label: string;
  concurrency?: number;
  /** Max trial starts per second. */
  ratePerSecond?: number;
  maxAssignmentAttempts?: number;
  retryBaseMs?: number;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number, trial: ExperimentTrial) => void;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Resume support: only these trial indices are executed (default: 0..sampleSize-1). */
  indices?: number[];
  /** Returns SDK-logged errors/warnings so far (the SDK flush never throws). */
  sdkErrors?: () => { level: string; message: string }[];
  gitCommit?: string | null;
  gitDirty?: boolean | null;
  deviation?: string | null;
}

/** Clamp a numeric option; NaN/undefined fall back to the default (never 0 workers). */
export function clampOption(v: number | undefined, min: number, max: number, def: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, v)) : def;
}

export function identityFor(runId: string, index: number): string {
  return `zh001-${runId}-${String(index).padStart(4, '0')}`;
}

const defaultSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Execute one experimental unit:
 *  1. scenario generated from (seed, index) BEFORE assignment
 *  2. real Flagsmith assignment via getExperimentFlag (records the exposure)
 *  3. simulate with the assigned strategy
 *  4. send outcome events at most once per identity (ledger), success only on success
 */
export async function executeTrial(
  client: ExperimentClient,
  ledger: EventLedger,
  opts: Required<Pick<RunOptions, 'runId' | 'seed' | 'maxAssignmentAttempts' | 'retryBaseMs' | 'now' | 'sleep'>>,
  index: number,
  events: IntegrationEvent[],
): Promise<ExperimentTrial> {
  const scenario = generateScenario(opts.seed, index);
  const identity = identityFor(opts.runId, index);
  const base: ExperimentTrial = {
    trialId: identity,
    runId: opts.runId,
    anonymousIdentity: identity,
    assignedVariant: null,
    variantKey: null,
    inExperiment: false,
    scenarioType: scenario.type,
    scenarioSeed: opts.seed,
    scenarioIndex: index,
    severity: scenario.severity,
    exposureStatus: 'failed',
    trialStatus: 'integration_failed',
    exclusionReason: null,
    recoveryStatus: null,
    recoveryDuration: null,
    recoverySuccess: null,
    safeRecoveryUnder120Seconds: null,
    secondaryFailureCount: null,
    retryCount: null,
    outcomeEventStatus: 'not_applicable',
    assignmentAttempts: 0,
    completionTimestamp: null,
  };

  let flag: FlagLike | null = null;
  let lastError = '';
  for (let attempt = 1; attempt <= opts.maxAssignmentAttempts; attempt++) {
    base.assignmentAttempts = attempt;
    try {
      flag = await client.getExperimentFlag(FLAG_KEY, identity);
      break;
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      if (attempt < opts.maxAssignmentAttempts) await opts.sleep(opts.retryBaseMs * 2 ** (attempt - 1));
    }
  }
  if (!flag) {
    base.exclusionReason = `assignment_failed:${lastError.slice(0, 120)}`;
    return base;
  }

  const a = parseAssignment(flag);
  if (!a.ok) {
    base.trialStatus = 'excluded';
    base.exclusionReason = a.reason;
    return base;
  }
  base.assignedVariant = a.strategy;
  base.variantKey = a.variantKey;
  base.inExperiment = a.inExperiment;
  if (!a.inExperiment) {
    // Not enrolled: SDK records no exposure; unit is not part of the experiment.
    base.exposureStatus = 'not_enrolled';
    base.trialStatus = 'excluded';
    base.exclusionReason = 'not_in_experiment';
    return base;
  }
  base.exposureStatus = 'recorded';
  events.push({ eventId: `${identity}:exposure`, trialId: identity, eventType: 'exposure', deliveryStatus: 'queued', retryCount: base.assignmentAttempts - 1, timestamp: opts.now().toISOString() });

  const r = simulate(scenario, a.strategy);
  Object.assign(base, {
    trialStatus: 'completed',
    recoveryStatus: r.status,
    recoveryDuration: r.durationSeconds,
    recoverySuccess: r.recoverySuccess,
    safeRecoveryUnder120Seconds: r.safeRecoveryUnder120s,
    secondaryFailureCount: r.secondaryFailureCount,
    retryCount: r.retryCount,
    completionTimestamp: opts.now().toISOString(),
  } satisfies Partial<ExperimentTrial>);

  const metadata = { run_id: opts.runId, scenario: scenario.type, severity: scenario.severity, config: CONFIG_VERSION };
  const send = (type: IntegrationEvent['eventType'], name: string, value: number) => {
    const fresh = ledger.claim(identity, name);
    if (fresh) client.trackEvent(name, { identifier: identity, value, metadata });
    events.push({ eventId: `${identity}:${name}`, trialId: identity, eventType: type, deliveryStatus: fresh ? 'queued' : 'skipped_duplicate', retryCount: 0, timestamp: opts.now().toISOString() });
    return fresh;
  };
  send('completed', EVENTS.completed, r.durationSeconds);
  if (r.secondaryFailureCount > 0) send('guardrail', EVENTS.guardrail, r.secondaryFailureCount);
  // Primary conversion ONLY for a safe recovery. Failures send nothing; the denominator is exposures.
  if (r.safeRecoveryUnder120s) base.outcomeEventStatus = send('primary', EVENTS.primary, 1) ? 'queued' : 'skipped_duplicate';
  return base;
}

/** Run a batch with bounded concurrency, rate limiting, cancellation, retries and a final flush. */
export async function runBatch(client: ExperimentClient, ledger: EventLedger, o: RunOptions): Promise<ExperimentRun> {
  if (!Number.isInteger(o.sampleSize) || o.sampleSize < 1 || o.sampleSize > 1000) throw new Error('sampleSize must be an integer in [1, 1000]');
  if (!Number.isInteger(o.seed) || o.seed < 0) throw new Error('seed must be a non-negative integer');
  if (!/^[a-z0-9-]{4,64}$/.test(o.runId)) throw new Error('runId must match [a-z0-9-]{4,64}');
  const now = o.now ?? (() => new Date());
  const sleep = o.sleep ?? defaultSleep;
  const concurrency = Math.floor(clampOption(o.concurrency, 1, 10, 4));
  const minGapMs = 1000 / clampOption(o.ratePerSecond, 0.5, 20, 6);
  const indices = o.indices ?? Array.from({ length: o.sampleSize }, (_, i) => i);
  if (indices.some((i) => !Number.isInteger(i) || i < 0 || i >= o.sampleSize) || new Set(indices).size !== indices.length)
    throw new Error('indices must be unique integers in [0, sampleSize)');
  const dupBefore = ledger.duplicatesBlocked;
  const run: ExperimentRun = {
    runId: o.runId,
    experimentId: EXPERIMENT_ID,
    kind: o.kind,
    label: o.label,
    seed: o.seed,
    requestedSampleSize: o.sampleSize,
    completedSampleSize: 0,
    configurationVersion: CONFIG_VERSION,
    flagKey: FLAG_KEY,
    gitCommit: o.gitCommit ?? null,
    gitDirty: o.gitDirty ?? null,
    deviation: o.deviation ?? null,
    sdkLog: [],
    startedAt: now().toISOString(),
    completedAt: null,
    status: 'running',
    flushStatus: 'pending',
    counts: { completed: 0, excluded: 0, integrationFailed: 0, cancelled: 0, eventsQueued: 0, duplicatesBlocked: 0 },
    trials: [],
    integrationEvents: [],
  };
  const trialOpts = { runId: o.runId, seed: o.seed, maxAssignmentAttempts: o.maxAssignmentAttempts ?? 3, retryBaseMs: o.retryBaseMs ?? 500, now, sleep };

  let cursor = 0;
  let lastStart = 0;
  let done = 0;
  const results = new Map<number, ExperimentTrial>();
  const worker = async () => {
    while (true) {
      if (o.signal?.aborted) return;
      const i = indices[cursor++];
      if (i === undefined) return;
      const wait = lastStart + minGapMs - Date.now();
      lastStart = Math.max(Date.now(), lastStart + minGapMs);
      if (wait > 0) await sleep(wait);
      if (o.signal?.aborted) return;
      const t = await executeTrial(client, ledger, trialOpts, i, run.integrationEvents);
      results.set(i, t);
      done++;
      o.onProgress?.(done, indices.length, t);
    }
  };
  await Promise.all(Array.from({ length: concurrency }, worker));

  for (const i of [...results.keys()].sort((a, b) => a - b)) run.trials.push(results.get(i) as ExperimentTrial);
  const cancelled = indices.length - run.trials.length;
  run.counts.completed = run.trials.filter((t) => t.trialStatus === 'completed').length;
  run.counts.excluded = run.trials.filter((t) => t.trialStatus === 'excluded').length;
  run.counts.integrationFailed = run.trials.filter((t) => t.trialStatus === 'integration_failed').length;
  run.counts.cancelled = cancelled;
  run.completedSampleSize = run.counts.completed;

  try {
    await client.flush();
    run.sdkLog = (o.sdkErrors?.() ?? []).slice(0, 50);
    // The SDK flush resolves even when batches were dropped; logged SDK errors make delivery unconfirmed.
    run.flushStatus = run.sdkLog.length > 0 ? 'flush_errors' : 'flushed';
    const st = run.flushStatus === 'flushed' ? 'flushed' : 'unconfirmed';
    for (const e of run.integrationEvents) if (e.deliveryStatus === 'queued') e.deliveryStatus = st;
  } catch {
    run.flushStatus = 'failed';
    for (const e of run.integrationEvents) if (e.deliveryStatus === 'queued') e.deliveryStatus = 'failed';
  }
  run.counts.eventsQueued = run.integrationEvents.filter((e) => e.deliveryStatus !== 'skipped_duplicate').length;
  run.counts.duplicatesBlocked = ledger.duplicatesBlocked - dupBefore;
  run.completedAt = now().toISOString();
  run.status = o.signal?.aborted ? 'cancelled' : run.flushStatus === 'flushed' ? 'completed' : 'failed';
  return run;
}

export function trialsToCsv(trials: ExperimentTrial[]): string {
  const cols: (keyof ExperimentTrial)[] = [
    'trialId', 'runId', 'anonymousIdentity', 'assignedVariant', 'variantKey', 'inExperiment', 'scenarioType', 'scenarioSeed',
    'scenarioIndex', 'severity', 'exposureStatus', 'trialStatus', 'exclusionReason', 'recoveryStatus', 'recoveryDuration',
    'recoverySuccess', 'safeRecoveryUnder120Seconds', 'secondaryFailureCount', 'retryCount', 'outcomeEventStatus',
    'assignmentAttempts', 'completionTimestamp',
  ];
  const esc = (v: unknown) => {
    const s = v === null || v === undefined ? '' : String(v);
    // Neutralise spreadsheet formula injection and quote when needed.
    const safe = /^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return [cols.join(','), ...trials.map((t) => cols.map((c) => esc(t[c])).join(','))].join('\n') + '\n';
}
