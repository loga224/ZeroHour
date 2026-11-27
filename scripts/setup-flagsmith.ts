/**
 * Idempotent Flagsmith setup for ZH-001, following
 * https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent
 *
 * Prereqs (one-time, by the developer):
 *   npx flagsmith login   (browser sign-in; credentials stay outside the repo)
 *   .env: FLAGSMITH_DEMO_ENVIRONMENT_KEY / FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY (client-side keys)
 *
 *   npm run setup:flagsmith -- --cohort demo --start       # demo/smoke environment
 *   npm run setup:flagsmith -- --cohort official            # official environment (start later)
 *   npm run setup:flagsmith -- --cohort official --start
 *
 * Only documented API fields are used. The guardrail is NOT configured as a Flagsmith metric
 * (the API spelling for "decrease" directions is undocumented); it is computed app-side from
 * committed trial records, and the `secondary_failure_occurred` event is still sent so it can
 * be added as a metric in the dashboard if desired.
 */
import { CONTROL_VALUE, EVENTS, EXPERIMENT_NAMES, FLAG_KEY, HYPOTHESIS, TREATMENT_KEY } from '../src/experiment/constants.ts';
import { api, cli, findDeep, listOf } from './lib/cli.ts';
import { resolveCohort, type Cohort } from './lib/cohort.ts';
import { parseArgs } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const cohort = (args.cohort === 'official' ? 'official' : args.cohort === 'demo' ? 'demo' : null) as Cohort | null;
const fail = (s: string, detail?: string): never => {
  console.error(`✖ ${s}${detail ? `\n${detail}` : ''}`);
  process.exit(1);
};
if (!cohort) fail('Pass --cohort demo or --cohort official');
const keys = resolveCohort(cohort as Cohort);
if ('error' in keys) fail(keys.error);
const { environmentKey: env } = keys as Exclude<typeof keys, { error: string }>;
const base = `api/v1/environments/${env}`;
const experimentName = EXPERIMENT_NAMES[cohort as Cohort];
const step = (s: string) => console.log(`\n▶ ${s}`);

console.log(`Cohort: ${cohort}  environment: ${env.slice(0, 4)}…  experiment: "${experimentName}"`);

step('Checking CLI');
const ver = cli(['--version']);
if (!ver.ok) fail('Flagsmith CLI not available. Run `npm install`.', ver.text);
console.log(`  ${ver.text}`);

step('Checking warehouse connection (required before experiments)');
const wh = api(env, 'GET', `${base}/warehouse-connections/`);
if (!wh.ok) fail('Could not query warehouse connections. Are you logged in (`npx flagsmith login`) and is the key correct?', wh.text);
const conns = listOf(wh.json);
if (conns.length === 0) fail(`No warehouse connected for the ${cohort} environment. In Flagsmith: Environment Settings → Warehouse → Flagsmith → Enable.`);
console.log(`  ${conns.length} connection(s): ${conns.map((c) => String(c.status ?? c.state ?? 'unknown')).join(', ')}`);

// Feature commands are project-scoped: derive the project from the environment (no flagsmith.json needed).
const envInfo = api(env, 'GET', `${base}/`);
const projectId = (envInfo.json as Record<string, unknown> | null)?.project;
if (typeof projectId !== 'number') fail('Could not resolve the project for this environment', envInfo.text.slice(0, 300));
const P = ['--project', String(projectId)];
console.log(`\n  environment "${String((envInfo.json as Record<string, unknown>).name)}" in project ${String(projectId)}`);

step(`Ensuring multivariate flag "${FLAG_KEY}" (value "${CONTROL_VALUE}" = control, variation key "${TREATMENT_KEY}")`);
let feat = cli(['feature', 'get', FLAG_KEY, '--json', ...P], { environmentKey: env });
if (!feat.ok) {
  const created = cli(['feature', 'create', FLAG_KEY, '--value', CONTROL_VALUE, '--enabled', ...P], { environmentKey: env });
  if (!created.ok) fail('Feature create failed', created.text);
  feat = cli(['feature', 'get', FLAG_KEY, '--json', ...P], { environmentKey: env });
}
const findVariant = () =>
  findDeep(feat.json, (o) => o.key === TREATMENT_KEY || o.string_value === TREATMENT_KEY || (o.value === TREATMENT_KEY && 'id' in o));
if (!findVariant()) {
  const v = cli(['feature', 'variant', 'add', FLAG_KEY, '--value', TREATMENT_KEY, '--key', TREATMENT_KEY, '--weight', '0', ...P], { environmentKey: env });
  if (!v.ok) fail('Variant add failed', v.text);
  feat = cli(['feature', 'get', FLAG_KEY, '--json', ...P], { environmentKey: env });
}
const featureId = (feat.json as Record<string, unknown> | null)?.id ?? findDeep(feat.json, (o) => o.name === FLAG_KEY && typeof o.id === 'number')?.id;
const option = findVariant();
const optionId = option?.id;
if (typeof featureId !== 'number' || typeof optionId !== 'number')
  fail('Could not read feature / variation ids from `flagsmith feature get --json`. Raw output:', JSON.stringify(feat.json, null, 2).slice(0, 2000));
console.log(`  feature id=${String(featureId)}  variation id=${String(optionId)} (key=${String(option?.key ?? '?')})`);
if (option?.key !== undefined && option.key !== TREATMENT_KEY)
  fail(`Variation key is "${String(option.key)}" — must be "${TREATMENT_KEY}" or exposures are not recorded.`);

step(`Ensuring primary metric (${EVENTS.primary})`);
const existing = listOf(api(env, 'GET', `${base}/experiment-metrics/`).json);
let metricId = existing.find((e) => findDeep(e, (o) => o.event === EVENTS.primary))?.id;
if (typeof metricId !== 'number') {
  // Payload exactly as documented in the coding-agent guide.
  const r = api(env, 'POST', `${base}/experiment-metrics/`, {
    name: 'Safe recovery under 120s',
    aggregation: 'occurrence',
    direction: 'up',
    definition: { version: 1, event: EVENTS.primary },
  });
  if (!r.ok) fail('Metric create failed', r.text);
  metricId = (r.json as Record<string, unknown>)?.id;
}
if (typeof metricId !== 'number') fail('Metric id not returned');
console.log(`  metric id ${String(metricId)}`);

step(`Ensuring experiment "${experimentName}"`);
const expList = api(env, 'GET', `${base}/experiments/`);
if (!expList.ok) fail('Could not list experiments', expList.text);
let exp = listOf(expList.json).find((e) => e.name === experimentName) ?? null;
if (!exp) {
  const r = api(env, 'POST', `${base}/experiments/`, {
    feature: featureId,
    name: experimentName,
    hypothesis: `${HYPOTHESIS.alternative} Primary metric: ${EVENTS.primary} (safe recovery within 120 simulated seconds).`,
    metrics: [{ metric: metricId, expected_direction: 'increase' }],
    experiment_rollout: {
      enabled: true,
      rollout_percentage: 100,
      // Control arm keeps the flag's own value. (The guide's example flag uses "control" as its
      // value; ours is "aggressive" — copying "control" here would break every control trial.)
      feature_state_value: { type: 'string', value: CONTROL_VALUE },
      multivariate_feature_state_values: [{ multivariate_feature_option: optionId, percentage_allocation: 50 }],
    },
  });
  if (!r.ok)
    fail(
      'Experiment create failed',
      `${r.text}\nIf Flagsmith refuses because "${FLAG_KEY}" is already in an active experiment in another environment, end the demo experiment in the dashboard (after the smoke test) and re-run.`,
    );
  exp = r.json as Record<string, unknown>;
}
const expId = exp.id;
console.log(`  experiment id=${String(expId)} status=${String(exp.status ?? 'unknown')}`);

if (args.start) {
  step('Starting experiment');
  if (String(exp.status ?? '').toLowerCase() === 'running') console.log('  already running');
  else {
    const s = api(env, 'POST', `${base}/experiments/${String(expId)}/start/`);
    if (!s.ok) fail('Start failed', s.text);
    console.log(`  started: ${String((s.json as Record<string, unknown>)?.status ?? 'ok')}`);
  }
} else console.log('\nExperiment created but NOT started. Re-run with --start when ready.');

const envVar = cohort === 'official' ? 'FLAGSMITH_OFFICIAL_EXPERIMENT_ID' : 'FLAGSMITH_DEMO_EXPERIMENT_ID';
console.log(`\n✔ Done. Add to .env:  ${envVar}=${String(expId)}`);
