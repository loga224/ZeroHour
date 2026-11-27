/**
 * Read-only: print an experiment's stored configuration (no secrets) to verify control value,
 * allocation, rollout, metrics and status.
 *   npx tsx scripts/inspect-experiment.ts --cohort demo|official
 */
import { EXPERIMENT_NAMES, FLAG_KEY } from '../src/experiment/constants.ts';
import { api, cli, listOf } from './lib/cli.ts';
import { resolveCohort, type Cohort } from './lib/cohort.ts';
import { parseArgs } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const cohort: Cohort = args.cohort === 'official' ? 'official' : 'demo';
const k = resolveCohort(cohort);
if ('error' in k) {
  console.error(k.error);
  process.exit(2);
}
const env = k.environmentKey;
const base = `api/v1/environments/${env}`;
const red = (v: unknown) => JSON.stringify(v, null, 2).replace(/[A-Za-z0-9]{20,}/g, '<redacted>');

const exp = listOf(api(env, 'GET', `${base}/experiments/`).json).find((e) => e.name === EXPERIMENT_NAMES[cohort]);
if (!exp) {
  console.log('experiment not found');
  process.exit(1);
}
console.log(red(exp));
const projectId = (api(env, 'GET', `${base}/`).json as Record<string, unknown>)?.project;
const feat = cli(['feature', 'get', FLAG_KEY, '--json', '--project', String(projectId)], { environmentKey: env });
console.log('\nfeature:', red(feat.json).slice(0, 3000));
const metrics = api(env, 'GET', `${base}/experiment-metrics/`);
console.log('\nmetrics:', red(metrics.json).slice(0, 1500));
