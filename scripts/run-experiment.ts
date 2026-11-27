/**
 * Official ZH-001 synthetic experiment runner (local / CI only — never exposed publicly).
 *
 *   npm run experiment -- --n 500 --seed 20261127
 *   npm run verify:flagsmith            (10-trial smoke run)
 *
 * Every unit gets a fresh identity, a scenario generated from (seed, index) BEFORE
 * assignment, a real Flagsmith assignment via getExperimentFlag (which records the
 * exposure), and outcome events sent at most once. Results go to data/runs/<runId>.json/.csv.
 */
import { Flagsmith } from '@flagsmith/nodejs';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ALLOWED_SAMPLE_SIZES, FLAG_KEY } from '../src/experiment/constants.ts';
import { EventLedger, type LedgerStorage } from '../src/experiment/ledger.ts';
import { runBatch, trialsToCsv, type ExperimentClient } from '../src/experiment/runner.ts';
import { CONFIG_VERSION } from '../src/sim/config.ts';
import { optionalEnv, parseArgs, redact, requireEnv } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const n = Number(args.n ?? 10);
const seed = Number(args.seed ?? 20261127);
const label = typeof args.label === 'string' ? args.label.replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'official' : 'official';
const kind = label === 'smoke' ? 'smoke' : 'official';
const concurrency = Number(args.concurrency ?? 4);
const rate = Number(args.rate ?? 6);

if (!(ALLOWED_SAMPLE_SIZES as readonly number[]).includes(n)) {
  console.error(`✖ --n must be one of ${ALLOWED_SAMPLE_SIZES.join(', ')}`);
  process.exit(2);
}
if (!Number.isInteger(seed) || seed < 0) {
  console.error('✖ --seed must be a non-negative integer');
  process.exit(2);
}
if (n > 100 && !args.yes) {
  console.error(`✖ Large batch (${n}). Re-run with --yes to confirm you intend to send ${n} identities to Flagsmith.`);
  process.exit(2);
}

const key = optionalEnv('FLAGSMITH_SERVER_KEY') ?? requireEnv('FLAGSMITH_ENVIRONMENT_KEY', 'Set FLAGSMITH_SERVER_KEY (preferred) or FLAGSMITH_ENVIRONMENT_KEY.');
const apiUrl = optionalEnv('VITE_FLAGSMITH_API_URL');

const sdk = new Flagsmith({
  environmentKey: key,
  ...(apiUrl ? { apiUrl } : {}),
  enableEvents: true,
  requestTimeoutSeconds: 10,
  retries: 2,
});

const client: ExperimentClient = {
  getExperimentFlag: (feature, identifier) => sdk.getExperimentFlag(feature, identifier),
  trackEvent: (event, opts) => sdk.trackEvent(event, opts),
  flush: () => sdk.close(30_000),
};

const dataDir = resolve('data');
const runsDir = resolve(dataDir, 'runs');
mkdirSync(runsDir, { recursive: true });
const ledgerPath = resolve(dataDir, 'ledger.json');
const fileLedger: LedgerStorage = {
  load: () => (existsSync(ledgerPath) ? (JSON.parse(readFileSync(ledgerPath, 'utf8')) as string[]) : []),
  save: (keys) => writeFileSync(ledgerPath, JSON.stringify(keys)),
};
const ledger = new EventLedger(fileLedger);

const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
const runId = `${kind === 'smoke' ? 's' : 'r'}${stamp}-${seed}`.toLowerCase();

const controller = new AbortController();
process.on('SIGINT', () => {
  if (controller.signal.aborted) process.exit(130);
  console.log('\n⏹  Cancelling — finishing in-flight trials and flushing events (Ctrl-C again to force quit)…');
  controller.abort();
});

console.log(`ZeroHour ZH-001 runner  run=${runId}  n=${n}  seed=${seed}  flag=${FLAG_KEY}  config=${CONFIG_VERSION}`);
console.log(`Key: ${redact(key)}  concurrency=${concurrency}  rate=${rate}/s\n`);

const tally = { aggressive: 0, conservative: 0, excluded: 0, failed: 0 };
try {
  const run = await runBatch(client, ledger, {
    runId,
    seed,
    sampleSize: n,
    kind,
    label,
    concurrency,
    ratePerSecond: rate,
    signal: controller.signal,
    onProgress: (done, total, t) => {
      if (t.trialStatus === 'completed' && t.assignedVariant) tally[t.assignedVariant]++;
      else if (t.trialStatus === 'excluded') tally.excluded++;
      else tally.failed++;
      if (kind === 'smoke' || done % 25 === 0 || done === total) {
        const detail = t.trialStatus === 'completed'
          ? `${t.assignedVariant} (variant=${t.variantKey}, inExperiment=${t.inExperiment}) ${t.scenarioType}/${t.severity} → ${t.safeRecoveryUnder120Seconds ? 'SAFE' : 'not safe'} ${t.recoveryDuration?.toFixed(1)}s`
          : `${t.trialStatus}: ${t.exclusionReason}`;
        console.log(`[${String(done).padStart(4)}/${total}] ${t.trialId}  ${detail}`);
      }
    },
  });
  const base = resolve(runsDir, runId);
  writeFileSync(`${base}.json`, JSON.stringify(run, null, 2));
  writeFileSync(`${base}.csv`, trialsToCsv(run.trials));
  console.log(`\nRun ${run.status}. completed=${run.counts.completed} excluded=${run.counts.excluded} integrationFailed=${run.counts.integrationFailed} cancelled=${run.counts.cancelled}`);
  console.log(`Assignment: aggressive=${tally.aggressive} conservative=${tally.conservative}`);
  console.log(`Events: ${run.counts.eventsQueued} sent (flush: ${run.flushStatus}), duplicates blocked: ${run.counts.duplicatesBlocked}`);
  console.log(`Saved data/runs/${runId}.json and .csv`);
  if (run.counts.completed === 0) {
    const reasons = [...new Set(run.trials.map((t) => t.exclusionReason))].join(', ');
    console.error(`\n⚠ No completed trials. Reasons: ${reasons}`);
    console.error('  Check the flag exists, has variation key "conservative", and the experiment is RUNNING.');
    process.exitCode = 1;
  }
} catch (e) {
  console.error('✖ Runner failed:', redact(e instanceof Error ? e.message : String(e)));
  await sdk.close(5000).catch(() => {});
  process.exitCode = 1;
}
