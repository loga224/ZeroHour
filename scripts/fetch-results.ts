/**
 * Fetch the OFFICIAL Flagsmith experiment results and snapshot them for the app.
 *   npm run results:fetch            (refresh, then read)
 *   npm run results:fetch -- --no-refresh
 * Writes data/flagsmith-results.json. The app displays this snapshot verbatim,
 * labelled "Official — Flagsmith", with its fetch timestamp.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXPERIMENT_NAME } from '../src/experiment/constants.ts';
import { api, listOf } from './lib/cli.ts';
import { optionalEnv, parseArgs, requireEnv } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const env = requireEnv('FLAGSMITH_ENVIRONMENT_KEY', 'Use the client-side environment key.');
const base = `api/v1/environments/${env}`;

let expId = optionalEnv('FLAGSMITH_EXPERIMENT_ID');
let experiment: Record<string, unknown> | null = null;
const list = api('GET', `${base}/experiments/`);
if (!list.ok) {
  console.error('✖ Could not list experiments. Run `npx flagsmith login`.\n' + list.text);
  process.exit(1);
}
experiment = listOf(list.json).find((e) => (expId ? String(e.id) === expId : e.name === EXPERIMENT_NAME)) ?? null;
if (!experiment) {
  console.error(`✖ Experiment not found (${expId ?? EXPERIMENT_NAME}).`);
  process.exit(1);
}
expId = String(experiment.id);

if (!args['no-refresh']) {
  const r = api('POST', `${base}/experiments/${expId}/results/refresh/`);
  console.log(r.ok ? '↻ Refresh requested' : `⚠ Refresh not accepted (Flagsmith allows one per 5 min): ${r.text.slice(0, 200)}`);
}
const res = api('GET', `${base}/experiments/${expId}/results/`);
if (!res.ok) {
  console.error('✖ Results fetch failed\n' + res.text);
  process.exit(1);
}
const snapshot = {
  source: 'flagsmith',
  fetchedAt: new Date().toISOString(),
  experimentId: experiment.id,
  experimentName: experiment.name,
  experimentStatus: experiment.status ?? null,
  results: res.json,
};
const out = resolve('data', 'flagsmith-results.json');
writeFileSync(out, JSON.stringify(snapshot, null, 2));
console.log(`✔ Saved ${out}`);
console.log(JSON.stringify(res.json, null, 2).slice(0, 4000));
