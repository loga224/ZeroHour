/**
 * Fetch the OFFICIAL Flagsmith experiment results and snapshot them for the app.
 *   npm run results:fetch                       (official cohort: refresh, then read)
 *   npm run results:fetch -- --no-refresh
 *   npm run results:fetch -- --cohort demo      (writes data/flagsmith-results-demo.json; not shown as official)
 * Results are computed by Flagsmith on demand; refresh is allowed at most once per 5 minutes.
 */
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { EXPERIMENT_NAMES } from '../src/experiment/constants.ts';
import { api, listOf } from './lib/cli.ts';
import { resolveCohort, type Cohort } from './lib/cohort.ts';
import { optionalEnv, parseArgs } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const cohort: Cohort = args.cohort === 'demo' ? 'demo' : 'official';
const keys = resolveCohort(cohort);
if ('error' in keys) {
  console.error(`✖ ${keys.error}`);
  process.exit(2);
}
const env = keys.environmentKey;
const base = `api/v1/environments/${env}`;

const wantedId = optionalEnv(cohort === 'official' ? 'FLAGSMITH_OFFICIAL_EXPERIMENT_ID' : 'FLAGSMITH_DEMO_EXPERIMENT_ID');
const list = api(env, 'GET', `${base}/experiments/`);
if (!list.ok) {
  console.error('✖ Could not list experiments. Run `npx flagsmith login`.\n' + list.text);
  process.exit(1);
}
const experiment = listOf(list.json).find((e) => (wantedId ? String(e.id) === wantedId : e.name === EXPERIMENT_NAMES[cohort])) ?? null;
if (!experiment) {
  console.error(`✖ Experiment not found (${wantedId ?? EXPERIMENT_NAMES[cohort]}).`);
  process.exit(1);
}
const expId = String(experiment.id);

if (!args['no-refresh']) {
  const r = api(env, 'POST', `${base}/experiments/${expId}/results/refresh/`);
  console.log(r.ok ? '↻ Refresh requested (results are computed on demand; re-run with --no-refresh in a few minutes if they look stale)' : `⚠ Refresh not accepted (one per 5 min): ${r.text.slice(0, 200)}`);
}
const res = api(env, 'GET', `${base}/experiments/${expId}/results/`);
if (!res.ok) {
  console.error('✖ Results fetch failed\n' + res.text);
  process.exit(1);
}
const snapshot = {
  source: 'flagsmith',
  cohort,
  fetchedAt: new Date().toISOString(),
  experimentId: experiment.id,
  experimentName: experiment.name,
  experimentStatus: experiment.status ?? null,
  results: res.json,
};
const out = resolve('data', cohort === 'official' ? 'flagsmith-results.json' : 'flagsmith-results-demo.json');
writeFileSync(out, JSON.stringify(snapshot, null, 2));
console.log(`✔ Saved ${out}`);
console.log(JSON.stringify(res.json, null, 2).slice(0, 4000));
