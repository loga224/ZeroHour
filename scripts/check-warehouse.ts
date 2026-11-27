/**
 * Read-only: warehouse connection status for the demo and official environments.
 *   npx tsx scripts/check-warehouse.ts
 * Prints status fields only (any long token-like strings are redacted).
 */
import { api, listOf } from './lib/cli.ts';
import { resolveCohort, type Cohort } from './lib/cohort.ts';

const red = (v: unknown) => JSON.stringify(v).replace(/[A-Za-z0-9_-]{24,}/g, '<redacted>');
for (const cohort of ['demo', 'official'] as Cohort[]) {
  const k = resolveCohort(cohort);
  if ('error' in k) {
    console.log(`${cohort}: ${k.error}`);
    continue;
  }
  const env = api(k.environmentKey, 'GET', `api/v1/environments/${k.environmentKey}/`);
  const envJson = env.json as Record<string, unknown> | null;
  const r = api(k.environmentKey, 'GET', `api/v1/environments/${k.environmentKey}/warehouse-connections/`);
  console.log(`${cohort}: environment "${String(envJson?.name)}" project=${String(envJson?.project)}`);
  if (!r.ok) console.log('  warehouse query failed:', r.text.slice(0, 300));
  for (const c of listOf(r.json)) {
    const x = c as Record<string, unknown>;
    console.log(
      `  connection id=${String(x.id)} warehouse=${String(x.warehouse_type)} status=${String(x.status)} created=${String(x.created_at)}`,
    );
    console.log(
      `  status_detail=${red(x.status_detail)} events_received=${String(x.total_events_received)} unique=${String(x.unique_events_count)} last_event=${String(x.last_event_received_at)}`,
    );
  }
}
