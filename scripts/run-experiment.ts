/**
 * ZH-001 synthetic experiment runner (local only — never exposed publicly).
 *
 *   npm run verify:flagsmith                                   # 10-trial smoke run, DEMO environment
 *   npm run experiment -- --cohort official --yes              # pre-registered 500 units, OFFICIAL environment
 *   npm run experiment -- --cohort official --resume <runId>   # finish an interrupted official run
 *
 * Each unit gets a fresh identity, a scenario generated from (seed, index) BEFORE assignment,
 * a real Flagsmith assignment via getExperimentFlag (which records the exposure), and outcome
 * events sent at most once. Results go to data/runs/<runId>.json/.csv.
 */
import { Flagsmith } from '@flagsmith/nodejs';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { ALLOWED_SAMPLE_SIZES, FLAG_KEY, PREREGISTERED_PLAN } from '../src/experiment/constants.ts';
import { sanitize } from '../src/experiment/integrationLog.ts';
import { EventLedger, type LedgerStorage } from '../src/experiment/ledger.ts';
import type { ExperimentRun } from '../src/experiment/records.ts';
import { runBatch, trialsToCsv, type ExperimentClient } from '../src/experiment/runner.ts';
import { CONFIG_VERSION } from '../src/sim/config.ts';
import { gitInfo, resolveCohort, type Cohort } from './lib/cohort.ts';
import { optionalEnv, parseArgs, redact } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const die = (msg: string): never => {
  console.error(`✖ ${msg}`);
  process.exit(2);
};
const cohort: Cohort = args.cohort === 'official' ? 'official' : 'demo';
const kind = cohort === 'official' ? 'official' : 'smoke';
const deviation = typeof args.deviation === 'string' ? args.deviation.slice(0, 300) : null;
const num = (v: unknown, def: number) => (v === undefined ? def : Number(v));
const n = num(args.n, cohort === 'official' ? PREREGISTERED_PLAN.sampleSize : 10);
const seed = num(args.seed, cohort === 'official' ? PREREGISTERED_PLAN.seed : 777);
const concurrency = num(args.concurrency, 4);
const rate = num(args.rate, 6);

if (!(ALLOWED_SAMPLE_SIZES as readonly number[]).includes(n)) die(`--n must be one of ${ALLOWED_SAMPLE_SIZES.join(', ')}`);
if (!Number.isInteger(seed) || seed < 0 || seed > 2 ** 31) die('--seed must be an integer in [0, 2^31]');
if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 10) die('--concurrency must be an integer 1–10');
if (!Number.isFinite(rate) || rate < 0.5 || rate > 20) die('--rate must be between 0.5 and 20 requests/second');
if (n > 100 && !args.yes) die(`Large batch (${n}). Re-run with --yes to confirm sending ${n} identities to Flagsmith.`);

const keys = resolveCohort(cohort);
if ('error' in keys) die(keys.error);
const { sdkKey } = keys as Exclude<typeof keys, { error: string }>;

const dataDir = resolve('data');
const runsDir = resolve(dataDir, 'runs');
mkdirSync(runsDir, { recursive: true });
const git = gitInfo();

// ---- Resume or new run --------------------------------------------------------------------
const resumeId = typeof args.resume === 'string' ? args.resume : null;
let prior: ExperimentRun | null = null;
if (resumeId) {
  if (!/^[a-z0-9-]{4,64}$/.test(resumeId)) die('Invalid --resume runId');
  const p = resolve(runsDir, `${resumeId}.json`);
  if (!existsSync(p)) die(`No run file data/runs/${resumeId}.json`);
  prior = JSON.parse(readFileSync(p, 'utf8')) as ExperimentRun;
  if (prior.kind !== kind) die(`Run ${resumeId} is a ${prior.kind} run, not ${kind}.`);
  if (prior.configurationVersion !== CONFIG_VERSION) die(`Run ${resumeId} used model ${prior.configurationVersion}; current is ${CONFIG_VERSION}.`);
}

// ---- Pre-registration guards (official only) ----------------------------------------------
if (cohort === 'official' && !prior) {
  const problems: string[] = [];
  if (n !== PREREGISTERED_PLAN.sampleSize) problems.push(`n=${n} differs from pre-registered ${PREREGISTERED_PLAN.sampleSize}`);
  if (seed !== PREREGISTERED_PLAN.seed) problems.push(`seed=${seed} differs from pre-registered ${PREREGISTERED_PLAN.seed}`);
  const existingOfficial = readdirSync(runsDir)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(resolve(runsDir, f), 'utf8')) as ExperimentRun)
    .filter((r) => r.kind === 'official' && r.configurationVersion === CONFIG_VERSION);
  if (existingOfficial.length > 0)
    problems.push(`an official run already exists (${existingOfficial.map((r) => r.runId).join(', ')}) — use --resume to finish it; a second cohort would inflate the sample`);
  if (git.dirty) problems.push('the git working tree has uncommitted changes (the run must be reproducible from a commit)');
  if (problems.length && !deviation)
    die(`Refusing to deviate from docs/PREREGISTRATION.md:\n  - ${problems.join('\n  - ')}\nIf this is intended, pass --deviation "<written reason>" (it is stored in the run record).`);
  if (problems.length) console.warn(`⚠ Documented deviation: ${deviation}\n  (${problems.join('; ')})`);
}

// ---- SDK with captured logger ---------------------------------------------------------------
const deliveryErrors: { level: string; message: string }[] = [];
const otherErrors: { level: string; message: string }[] = [];
const sink = new Writable({
  write(chunk, _enc, cb) {
    try {
      const rec = JSON.parse(String(chunk)) as { level?: number; msg?: string; err?: { message?: string } };
      const level = (rec.level ?? 0) >= 50 ? 'error' : 'warn';
      const message = sanitize(redact(`${rec.msg ?? ''}${rec.err?.message ? `: ${rec.err.message}` : ''}`));
      (/event/i.test(message) ? deliveryErrors : otherErrors).push({ level, message });
      if (args.verbose) console.warn(`  [sdk ${level}] ${message}`);
    } catch {
      /* ignore */
    }
    cb();
  },
});
const apiUrl = optionalEnv('FLAGSMITH_API_URL');
const sdk = new Flagsmith({
  environmentKey: sdkKey,
  ...(apiUrl ? { apiUrl } : {}),
  enableEvents: true,
  requestTimeoutSeconds: 10,
  retries: 2,
  logger: pino({ level: 'warn' }, sink),
});
const client: ExperimentClient = {
  getExperimentFlag: (feature, identifier) => sdk.getExperimentFlag(feature, identifier),
  trackEvent: (event, opts) => sdk.trackEvent(event, opts),
  flush: () => sdk.close(30_000),
};

const fileLedger: LedgerStorage = {
  load: () => {
    const p = resolve(dataDir, 'ledger.json');
    return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as string[]) : [];
  },
  save: (k) => writeFileSync(resolve(dataDir, 'ledger.json'), JSON.stringify(k)),
};
const ledger = new EventLedger(fileLedger);

const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const runId = prior?.runId ?? `${kind === 'smoke' ? 's' : 'r'}${stamp}-${seed}`.toLowerCase();
const size = prior?.requestedSampleSize ?? n;
const runSeed = prior?.seed ?? seed;
const doneIdx = new Set((prior?.trials ?? []).map((t) => t.scenarioIndex));
const indices = Array.from({ length: size }, (_, i) => i).filter((i) => !doneIdx.has(i));
if (prior && indices.length === 0) die(`Run ${runId} has no remaining trials.`);

const controller = new AbortController();
process.on('SIGINT', () => {
  if (controller.signal.aborted) process.exit(130);
  console.log('\n⏹  Cancelling — finishing in-flight trials and flushing events (Ctrl-C again to force quit)…');
  controller.abort();
});

console.log(`ZeroHour ZH-001 runner  cohort=${cohort}  run=${runId}${prior ? ' (resume)' : ''}  trials=${indices.length}/${size}  seed=${runSeed}`);
console.log(`flag=${FLAG_KEY}  model=${CONFIG_VERSION}  commit=${git.commit?.slice(0, 8) ?? 'n/a'}${git.dirty ? ' (dirty)' : ''}  key=${redact(sdkKey).slice(0, 8)}…\n`);

const tally = { aggressive: 0, conservative: 0, excluded: 0, failed: 0 };
try {
  const run = await runBatch(client, ledger, {
    runId,
    seed: runSeed,
    sampleSize: size,
    kind,
    label: cohort,
    concurrency,
    ratePerSecond: rate,
    indices,
    signal: controller.signal,
    gitCommit: git.commit,
    gitDirty: git.dirty,
    deviation: prior?.deviation ?? deviation,
    sdkErrors: () => deliveryErrors,
    onProgress: (done, total, t) => {
      if (t.trialStatus === 'completed' && t.assignedVariant) tally[t.assignedVariant]++;
      else if (t.trialStatus === 'excluded') tally.excluded++;
      else tally.failed++;
      if (kind === 'smoke' || done % 25 === 0 || done === total) {
        const detail =
          t.trialStatus === 'completed'
            ? `${t.assignedVariant} (variant=${t.variantKey}, inExperiment=${t.inExperiment}) ${t.scenarioType}/${t.severity} → ${t.safeRecoveryUnder120Seconds ? 'SAFE' : 'not safe'} ${t.recoveryDuration?.toFixed(1)}s`
            : `${t.trialStatus}: ${t.exclusionReason}`;
        console.log(`[${String(done).padStart(4)}/${total}] ${t.trialId}  ${detail}`);
      }
    },
  });

  // Merge with the interrupted run when resuming.
  if (prior) {
    run.startedAt = prior.startedAt;
    run.trials = [...prior.trials, ...run.trials].sort((a, b) => a.scenarioIndex - b.scenarioIndex);
    run.integrationEvents = [...prior.integrationEvents, ...run.integrationEvents];
    run.sdkLog = [...(prior.sdkLog ?? []), ...(run.sdkLog ?? [])].slice(0, 100);
    const c = (s: string) => run.trials.filter((t) => t.trialStatus === s).length;
    run.counts = {
      completed: c('completed'),
      excluded: c('excluded'),
      integrationFailed: c('integration_failed'),
      cancelled: size - run.trials.length,
      eventsQueued: run.integrationEvents.filter((e) => e.deliveryStatus !== 'skipped_duplicate').length,
      duplicatesBlocked: prior.counts.duplicatesBlocked + run.counts.duplicatesBlocked,
    };
    run.completedSampleSize = run.counts.completed;
    if (run.counts.cancelled > 0 && run.status === 'completed') run.status = 'cancelled';
  }
  run.sdkLog = [...(run.sdkLog ?? []), ...otherErrors.slice(0, 20)];

  const base = resolve(runsDir, runId);
  writeFileSync(`${base}.json`, JSON.stringify(run, null, 2));
  writeFileSync(`${base}.csv`, trialsToCsv(run.trials));
  console.log(`\nRun ${run.status}. completed=${run.counts.completed} excluded=${run.counts.excluded} integrationFailed=${run.counts.integrationFailed} remaining=${run.counts.cancelled}`);
  console.log(`Assignment this session: aggressive=${tally.aggressive} conservative=${tally.conservative}`);
  console.log(`Events: ${run.counts.eventsQueued} recorded, flush=${run.flushStatus}, duplicates blocked=${run.counts.duplicatesBlocked}`);
  if (deliveryErrors.length) console.warn(`⚠ The SDK logged ${deliveryErrors.length} event-delivery problem(s); delivery is UNCONFIRMED:\n  ${deliveryErrors.slice(0, 5).map((e) => e.message).join('\n  ')}`);
  if (otherErrors.length) console.warn(`⚠ ${otherErrors.length} other SDK warning(s), e.g. ${otherErrors[0]?.message}`);
  console.log(`Saved data/runs/${runId}.json and .csv`);
  if (run.counts.cancelled > 0) console.log(`Resume with: npm run experiment -- --cohort ${cohort} --resume ${runId}${cohort === 'official' ? ' --yes' : ''}`);
  if (run.counts.completed === 0) {
    const reasons = [...new Set(run.trials.map((t) => t.exclusionReason))].join(', ');
    console.error(`\n⚠ No completed trials. Reasons: ${reasons}`);
    console.error('  Check: flag exists and is enabled, variation key "conservative", experiment RUNNING in this environment, warehouse connected.');
    process.exitCode = 1;
  }
  if (run.status === 'failed') process.exitCode = 1;
} catch (e) {
  console.error('✖ Runner failed:', redact(e instanceof Error ? e.message : String(e)));
  await sdk.close(5000).catch(() => {});
  process.exitCode = 1;
}
