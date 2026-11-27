/**
 * Idempotent Flagsmith setup for ZH-001, following
 * https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent
 *
 * Prereqs (one-time, by the developer):
 *   npx flagsmith login          (browser sign-in; stores credentials outside the repo)
 *   npx flagsmith init           (pick project + environment; writes flagsmith.json)
 *   .env: FLAGSMITH_ENVIRONMENT_KEY=<client-side environment key>
 *
 *   npm run setup:flagsmith            # create flag, variation, metrics, experiment (not started)
 *   npm run setup:flagsmith -- --start # also start the experiment
 */
import { CONTROL_VALUE, EVENTS, EXPERIMENT_NAME, FLAG_KEY, HYPOTHESIS, TREATMENT_KEY } from '../src/experiment/constants.ts';
import { api, cli, findDeep, listOf } from './lib/cli.ts';
import { parseArgs, requireEnv } from './lib/env.ts';

const args = parseArgs(process.argv.slice(2));
const env = requireEnv('FLAGSMITH_ENVIRONMENT_KEY', 'Use the CLIENT-SIDE environment key (Flagsmith → SDK Keys).');
const base = `api/v1/environments/${env}`;

const step = (s: string) => console.log(`\n▶ ${s}`);
const fail = (s: string, detail?: string): never => {
  console.error(`✖ ${s}${detail ? `\n${detail}` : ''}`);
  process.exit(1);
};

step('Checking CLI version and login');
const ver = cli(['--version']);
if (!ver.ok) fail('Flagsmith CLI not available. Run `npm install`.', ver.text);
console.log(`  ${ver.text}`);

step('Checking warehouse connection (required before experiments)');
const wh = api('GET', `${base}/warehouse-connections/`);
if (!wh.ok) fail('Could not query warehouse connections. Are you logged in (`npx flagsmith login`)?', wh.text);
const conns = listOf(wh.json);
if (conns.length === 0)
  fail('No warehouse connected. In Flagsmith: Environment Settings → Warehouse → Flagsmith → Enable, then re-run.');
console.log(`  ${conns.length} connection(s): ${conns.map((c) => String(c.status ?? c.state ?? 'unknown')).join(', ')}`);

step(`Ensuring multivariate flag "${FLAG_KEY}" (control value "${CONTROL_VALUE}", variation key "${TREATMENT_KEY}")`);
let feat = cli(['feature', 'get', FLAG_KEY, '--json']);
if (!feat.ok) {
  const created = cli(['feature', 'create', FLAG_KEY, '--value', CONTROL_VALUE, '--enabled']);
  if (!created.ok) fail('Feature create failed', created.text);
  feat = cli(['feature', 'get', FLAG_KEY, '--json']);
}
const hasVariant = () => findDeep(feat.json, (o) => o.key === TREATMENT_KEY || o.string_value === TREATMENT_KEY || o.value === TREATMENT_KEY);
if (!hasVariant()) {
  const v = cli(['feature', 'variant', 'add', FLAG_KEY, '--value', TREATMENT_KEY, '--key', TREATMENT_KEY, '--weight', '0']);
  if (!v.ok) fail('Variant add failed', v.text);
  feat = cli(['feature', 'get', FLAG_KEY, '--json']);
}
const featureId = (feat.json as Record<string, unknown> | null)?.id ?? findDeep(feat.json, (o) => o.name === FLAG_KEY && typeof o.id === 'number')?.id;
const option = hasVariant();
const optionId = option?.id;
if (typeof featureId !== 'number' || typeof optionId !== 'number')
  fail('Could not read feature / variation ids from `flagsmith feature get --json`. Raw output:', JSON.stringify(feat.json, null, 2).slice(0, 2000));
console.log(`  feature id=${featureId}  variation id=${optionId} (key=${String(option?.key ?? '?')})`);
if (option?.key !== undefined && option.key !== TREATMENT_KEY)
  fail(`Variation key is "${String(option.key)}" — must be "${TREATMENT_KEY}" or exposures are not recorded.`);

step('Ensuring experiment metrics');
const metricsRes = api('GET', `${base}/experiment-metrics/`);
const existing = listOf(metricsRes.json);
const wanted = [
  { name: 'Safe recovery under 120s', event: EVENTS.primary, aggregation: 'occurrence', direction: 'up', expected: 'increase', primary: true },
  { name: 'Secondary failure occurred', event: EVENTS.guardrail, aggregation: 'occurrence', direction: 'down', expected: 'decrease', primary: false },
];
const metricIds: { id: number; expected: string; primary: boolean }[] = [];
for (const m of wanted) {
  const found = existing.find((e) => findDeep(e, (o) => o.event === m.event));
  let id = found?.id;
  if (typeof id !== 'number') {
    const r = api('POST', `${base}/experiment-metrics/`, {
      name: m.name,
      aggregation: m.aggregation,
      direction: m.direction,
      definition: { version: 1, event: m.event },
    });
    if (!r.ok) {
      if (m.primary) fail(`Metric "${m.name}" create failed`, r.text);
      console.warn(`  ⚠ Guardrail metric not created (${r.text.slice(0, 200)}). Guardrail will be computed app-side only.`);
      continue;
    }
    id = (r.json as Record<string, unknown>)?.id;
  }
  if (typeof id === 'number') metricIds.push({ id, expected: m.expected, primary: m.primary });
  console.log(`  ${m.event} → metric id ${String(id)}`);
}

step(`Ensuring experiment "${EXPERIMENT_NAME}"`);
const expList = listOf(api('GET', `${base}/experiments/`).json);
let exp = expList.find((e) => e.name === EXPERIMENT_NAME) ?? null;
if (!exp) {
  const body = (metrics: typeof metricIds) => ({
    feature: featureId,
    name: EXPERIMENT_NAME,
    hypothesis: `${HYPOTHESIS.alternative} Primary metric: ${EVENTS.primary}. ${HYPOTHESIS.guardrail}`,
    metrics: metrics.map((m) => ({ metric: m.id, expected_direction: m.expected })),
    experiment_rollout: {
      enabled: true,
      rollout_percentage: 100,
      feature_state_value: { type: 'string', value: 'control' },
      multivariate_feature_state_values: [{ multivariate_feature_option: optionId, percentage_allocation: 50 }],
    },
  });
  let r = api('POST', `${base}/experiments/`, body(metricIds));
  if (!r.ok && metricIds.length > 1) {
    console.warn(`  ⚠ Create with guardrail metric failed (${r.text.slice(0, 200)}); retrying with primary metric only.`);
    r = api('POST', `${base}/experiments/`, body(metricIds.filter((m) => m.primary)));
  }
  if (!r.ok) fail('Experiment create failed', r.text);
  exp = r.json as Record<string, unknown>;
}
const expId = exp.id;
console.log(`  experiment id=${String(expId)} status=${String(exp.status ?? 'unknown')}`);

if (args.start) {
  step('Starting experiment');
  if (String(exp.status ?? '').toLowerCase() === 'running') console.log('  already running');
  else {
    const s = api('POST', `${base}/experiments/${String(expId)}/start/`);
    if (!s.ok) fail('Start failed', s.text);
    console.log(`  started: ${String((s.json as Record<string, unknown>)?.status ?? 'ok')}`);
  }
} else console.log('\nExperiment created but NOT started. Re-run with --start when ready.');

console.log(`\n✔ Done. Add to .env:  FLAGSMITH_EXPERIMENT_ID=${String(expId)}`);
