import type { ReactNode } from 'react';
import { Card, Code, PageHeader } from '../components/ui';
import { EVENTS, EXPERIMENT_ID, FLAG_KEY, HYPOTHESIS } from '../experiment/constants';
import {
  BASE_RESTART_RANGE,
  CONFIG_VERSION,
  MAX_RESTARTS_PER_SERVICE,
  RECOVERY_OBJECTIVE_SECONDS,
  SEVERITY_RESTART_FAIL_P,
  TIMINGS,
} from '../sim/config';

const GITHUB = (import.meta.env.VITE_GITHUB_URL as string | undefined)?.trim();

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card title={title}>
      <div className="space-y-2 text-sm leading-relaxed text-slate-300">{children}</div>
    </Card>
  );
}

export default function Methodology() {
  return (
    <>
      <PageHeader title="Methodology & About" subtitle="How ZeroHour models incidents, assigns strategies, measures outcomes — and what it cannot tell you." />
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="The real-world problem">
          <p>
            When critical infrastructure fails, engineers choose between rapid automated recovery and cautious dependency-aware recovery. Aggressive recovery can
            cut downtime but trigger cascades; conservative recovery is steadier but slower. Teams rarely have controlled evidence for which works better under
            which conditions.
          </p>
          <p>ZeroHour is a decision-support laboratory: it compares the two approaches under controlled, reproducible, <b>simulated</b> failures.</p>
        </Section>
        <Section title="Simulation model">
          <p>
            Five services form a directed dependency graph: Gateway → {'{'}Authentication, Payment{'}'}, Authentication → {'{'}Database, Cache{'}'}, Payment →
            Database. A discrete-event engine advances a virtual clock; no real waiting occurs.
          </p>
          <p>
            Each scenario (A gateway, B database, C authentication, D payment) is generated from <Code>(seed, index)</Code> only. It sets initial conditions,
            severity, restart durations (e.g. database {BASE_RESTART_RANGE.database[0]}–{BASE_RESTART_RANGE.database[1]}s base), restart-failure probability
            ({SEVERITY_RESTART_FAIL_P.low}–{SEVERITY_RESTART_FAIL_P.high} by severity), per-service fragility, resource-contention factor, cache-rebuild need,
            replica availability and degradation-decay time.
          </p>
          <p>
            <b>Common random numbers:</b> all random draws are sampled up front per (service, attempt). Both strategies consume identical draws, so a counterfactual
            replay differs only because of the algorithm.
          </p>
        </Section>
        <Section title="Variant A — aggressive (control)">
          <p>
            Detect ({TIMINGS.detect}s) → restart every affected service in parallel (contention slows concurrent restarts) → immediate replica failover for the
            database when available (risk of replication-lag inconsistency) → attach traffic as dependencies permit → one system-wide health validation (
            {TIMINGS.globalValidation}s) → remediation restarts for damaged services.
          </p>
          <p>
            Services activated before their dependencies are ready may crash (cascading failure) or carry latent damage that fails validation. Up to{' '}
            {MAX_RESTARTS_PER_SERVICE} restarts per service; then escalation.
          </p>
        </Section>
        <Section title="Variant B — conservative (treatment)">
          <p>
            Detect → analyse the dependency graph ({TIMINGS.analyze}s) → recover in dependency levels (foundational services first; safe groups in parallel) →
            reconnect degraded services instead of restarting where possible → validate each service individually → final health check (
            {TIMINGS.finalHealthCheck}s) → restore traffic.
          </p>
          <p>Costs: analysis and validation time, sequential delays, and degraded services left waiting can exhaust their connection pools and fail (a secondary failure).</p>
        </Section>
        <Section title={`Experiment ${EXPERIMENT_ID}`}>
          <p><b>Question.</b> {HYPOTHESIS.question}</p>
          <p><b>H₀.</b> {HYPOTHESIS.null}</p>
          <p><b>H₁.</b> {HYPOTHESIS.alternative}</p>
          <p>
            <b>Assignment.</b> Flagsmith multivariate flag <Code>{FLAG_KEY}</Code>: the flag value <Code>aggressive</Code> is the control; variation key{' '}
            <Code>conservative</Code> is the treatment; 100% rollout, 50/50 split. Bucketing is deterministic per identity inside Flagsmith — ZeroHour never
            randomises assignment itself.
          </p>
          <p>
            <b>Unit.</b> One anonymous identity = one incident = one outcome. Synthetic identities are unique per run; each web visitor contributes at most one
            official trial.
          </p>
        </Section>
        <Section title="Metrics & analysis">
          <p>
            <b>Primary</b> <Code>{EVENTS.primary}</Code> (occurrence): sent only when all affected services are restored, health checks pass, no secondary
            failure is unresolved, and virtual duration ≤ {RECOVERY_OBJECTIVE_SECONDS}s. Failures send nothing; the denominator is exposures.
          </p>
          <p><b>Guardrail</b> <Code>{EVENTS.guardrail}</Code>. {HYPOTHESIS.guardrail}</p>
          <p>
            <b>Secondary (app-side):</b> mean/median/p90 time to recovery, overall success, retries, scenario breakdown. <b>Statistics:</b> Wilson score
            intervals; Newcombe hybrid interval for differences. The official decision uses Flagsmith's Bayesian analysis.
          </p>
        </Section>
        <Section title="Flagsmith integration">
          <ul className="list-disc space-y-1 pl-5">
            <li>Official runner: <Code>@flagsmith/nodejs</Code> with <Code>enableEvents</Code>; <Code>getExperimentFlag(flag, identity)</Code> records the exposure, <Code>trackEvent</Code> sends outcomes, <Code>close()</Code> flushes.</li>
            <li>Browser: <Code>@flagsmith/flagsmith</Code> identifies the visitor, reads the variant via <Code>getAllFlags()</Code> (no exposure), and records the exposure with <Code>getExperimentFlag</Code> only when the official trial runs.</li>
            <li>Setup: idempotent script using the official Flagsmith CLI (<Code>flagsmith feature create</Code>, <Code>feature variant add --key</Code>, experiment & metric APIs).</li>
            <li>Results: snapshot from the official results API, shown verbatim with its timestamp.</li>
          </ul>
        </Section>
        <Section title="Integrity safeguards">
          <ul className="list-disc space-y-1 pl-5">
            <li>Scenario generated before assignment; the variant is never a generator input.</li>
            <li>Idempotency ledger keyed by <Code>identity:event</Code>; duplicate events are blocked and counted.</li>
            <li>Unenrolled identities, invalid variants and failed assignments are excluded with a recorded reason — never silently dropped or retried into a different arm.</li>
            <li>Model parameters frozen as <Code>{CONFIG_VERSION}</Code> before data collection; analysis pools only one version.</li>
            <li>Explore runs and counterfactual replays never reach Flagsmith.</li>
          </ul>
        </Section>
        <Section title="Assumptions & limitations">
          <ul className="list-disc space-y-1 pl-5">
            <li>All incidents and durations are synthetic. Results are conditional on the model and its parameter ranges — they do not prove real-world effectiveness.</li>
            <li>The model was sanity-checked (a paired sweep) before freezing; different plausible parameters could change the answer.</li>
            <li>Five services and four scenario families are a simplification of production systems.</li>
            <li>Scenario sub-groups are exploratory and not separately powered.</li>
            <li>ZeroHour never connects to real infrastructure.</li>
          </ul>
        </Section>
      </div>
      <Card title="Architecture" className="mt-4">
        <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-slate-300">{`  scripts/run-experiment.ts ──► @flagsmith/nodejs ──► Flagsmith (assignment, exposures, events, warehouse, Bayesian results)
         │  generateScenario(seed,i) → getExperimentFlag → simulate(variant) → trackEvent ×≤3 → close()
         ▼
  data/runs/*.json  (committed, trial-level records)  ◄── scripts/fetch-results.ts (official snapshot)
         ▼
  React SPA (Vite, static on Vercel) ── src/sim (pure TS engine, shared with runner) ── @flagsmith/flagsmith (visitor trial)`}</pre>
        {GITHUB && (
          <p className="mt-3 text-sm">
            Source: <a className="text-accent underline-offset-2 hover:underline" href={GITHUB} target="_blank" rel="noreferrer">{GITHUB}</a>
          </p>
        )}
      </Card>
    </>
  );
}
