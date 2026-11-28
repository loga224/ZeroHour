/**
 * READ-ONLY audit of the official experiment: GETs experiment metadata and current results from
 * Flagsmith (no refresh, no writes, no events) and compares them with the committed snapshot and the
 * local trial records. Prints counts only — no keys.
 *   npx tsx scripts/audit-official.ts
 */
import { readFileSync } from 'node:fs';
import { summarizeSnapshot, type FlagsmithSnapshot } from '../src/data/snapshot.ts';
import { compare } from '../src/experiment/analytics.ts';
import type { ExperimentRun } from '../src/experiment/records.ts';
import { api, listOf } from './lib/cli.ts';
import { resolveCohort } from './lib/cohort.ts';
import { optionalEnv } from './lib/env.ts';

const k = resolveCohort('official');
if ('error' in k) {
  console.error(k.error);
  process.exit(2);
}
const env = k.environmentKey;
const id = optionalEnv('FLAGSMITH_OFFICIAL_EXPERIMENT_ID') ?? '1017';
const base = `api/v1/environments/${env}`;

const exp = listOf(api(env, 'GET', `${base}/experiments/`).json).find((e) => String(e.id) === id);
console.log(`experiment #${id}: status=${String(exp?.status)} started=${String(exp?.started_at)} ended=${String(exp?.ended_at)}`);
const live = api(env, 'GET', `${base}/experiments/${id}/results/`);
const liveSum = summarizeSnapshot({ results: live.json } as unknown as FlagsmithSnapshot);
const snap = JSON.parse(readFileSync('data/flagsmith-results.json', 'utf8')) as FlagsmithSnapshot;
const snapSum = summarizeSnapshot(snap);
const run = JSON.parse(readFileSync('data/runs/r20261127064411-20261127.json', 'utf8')) as ExperimentRun;
const c = compare(run.trials);

const fmt = (s: ReturnType<typeof summarizeSnapshot>) =>
  s ? `${s.variants.map((v) => `${v.key} ${v.converted}/${v.n}`).join(', ')} · lift ${s.inference?.lift.toFixed(6)} · CI [${s.inference?.ciLow.toFixed(4)}, ${s.inference?.ciHigh.toFixed(4)}] · P(beat) ${s.inference?.chanceToWin} · as_of ${s.asOf}` : 'unparsed';
console.log('LIVE Flagsmith :', fmt(liveSum));
console.log('Committed snap :', fmt(snapSum));
console.log(`Local records  : control ${c.control.safeSuccesses}/${c.control.exposed}, conservative ${c.treatment.safeSuccesses}/${c.treatment.exposed} · lift ${c.relativeLift?.toFixed(6)}`);
const same =
  liveSum &&
  snapSum &&
  JSON.stringify(liveSum.variants) === JSON.stringify(snapSum.variants) &&
  liveSum.inference?.lift === snapSum.inference?.lift;
console.log(same ? '✔ live Flagsmith results identical to the committed snapshot (no new data since)' : '⚠ live results differ from the committed snapshot');

const wh = listOf(api(env, 'GET', `${base}/warehouse-connections/`).json)[0];
console.log(`warehouse: status=${String(wh?.status)} events_received=${String(wh?.total_events_received)} last_event=${String(wh?.last_event_received_at)}`);
