# Architecture

```
src/
  sim/                     pure, deterministic TypeScript (shared by browser + Node)
    types.ts               domain types (services, states, scenarios, results)
    rng.ts                 FNV-1a seed hashing + mulberry32 PRNG (scenarios only — never assignment)
    graph.ts               dependency graph, cycle validation, dependency levels
    config.ts              FROZEN model parameters (CONFIG_VERSION)
    scenarios.ts           generateScenario(seed, index[, overrides]) — common random numbers
    engine.ts              VirtualClock (discrete-event queue) + RecoveryRun base class
    strategies/            aggressive.ts, conservative.ts
    outcome.ts             primary metric definition
  experiment/
    constants.ts           flag key, event names, hypotheses
    variant.ts             parseAssignment(): Flagsmith flag → strategy (strict)
    ledger.ts              idempotency ledger (memory / localStorage / file storage)
    runner.ts              executeTrial(), runBatch(), CSV export — SDK-agnostic
    flagsmithBrowser.ts    browser SDK adapter (visitor trial)
    identity.ts            anonymous persistent visitor identity
    integrationLog.ts      observable integration status + sanitized log
    analytics.ts           Wilson, Newcombe, medians, comparison, SRM, scenario table
    records.ts             ExperimentRun / ExperimentTrial / IntegrationEvent schema
  data/                    loaders for committed run files + official snapshot
  workers/batch.worker.ts  paired model diagnostic off the main thread
  components/, pages/      UI (React + Tailwind; Recharts lazy-loaded)
scripts/
  run-experiment.ts        runner (@flagsmith/nodejs): --cohort demo|official, pre-registration guards,
                           SDK log capture (delivery errors), --resume
  setup-flagsmith.ts       idempotent flag/metric/experiment setup via the Flagsmith CLI (--cohort)
  fetch-results.ts         official results snapshot
  calibrate.ts             paired model sanity sweep (diagnostic)
  sensitivity.ts           assumption sensitivity sweep → docs/SENSITIVITY.md (diagnostic)
  browser-qa.ts            real-browser QA via system Edge/Chrome (playwright-core)
  lib/cohort.ts            environment isolation guards + git provenance
  lib/cli.ts, lib/env.ts   CLI wrapper (explicit environment), env helpers
data/runs/                 committed run records (*.json + *.csv)
```

## Trial lifecycle (official runner)

```mermaid
sequenceDiagram
  participant R as Runner
  participant S as Simulator
  participant F as Flagsmith
  R->>S: generateScenario(seed, i)   (before assignment)
  R->>F: getExperimentFlag("recovery_strategy", identity)
  F-->>R: value + variant + experiment.inExperiment  (exposure recorded)
  alt not enrolled / invalid / failed after retries
    R->>R: record exclusion reason, send nothing
  else enrolled
    R->>S: simulate(scenario, strategy)
    R->>F: trackEvent incident_completed (ledger-guarded)
    opt secondary failure
      R->>F: trackEvent secondary_failure_occurred
    end
    opt safe recovery ≤120s
      R->>F: trackEvent recovery_success_under_120s
    end
  end
  R->>F: close() — flush buffered events
  R->>R: write data/runs/<runId>.json + .csv
```

## Data model

`ExperimentRun` holds `runId`, `experimentId`, `kind`, `seed`, `requestedSampleSize`, `completedSampleSize`, `configurationVersion`, `startedAt`, `completedAt`, `status`, `flushStatus`, `counts`, `trials[]` and `integrationEvents[]`.

`ExperimentTrial` holds:
- `trialId`, `runId`, `anonymousIdentity`
- `assignedVariant`, `variantKey`, `inExperiment`
- `scenarioType`, `scenarioSeed`, `scenarioIndex`, `severity`
- `exposureStatus`, `trialStatus`, `exclusionReason`
- `recoveryDuration`, `recoverySuccess`, `safeRecoveryUnder120Seconds`, `secondaryFailureCount`, `retryCount`
- `outcomeEventStatus`, `assignmentAttempts`, `completionTimestamp`

`RecoveryAction` (in simulation results) holds `actionId`, `serviceId`, `actionType`, `attempt`, `virtualStartTime`, `virtualEndTime`, `outcome` and `dependencyStatus`.

`IntegrationEvent` holds `eventId` (the idempotency key `identity:event`), `trialId`, `eventType`, `deliveryStatus`, `retryCount` and `timestamp`.

## Cohort isolation

```mermaid
flowchart LR
  Web["Public website<br/>(VITE key = DEMO env)"] -->|assignment; live trials only if enabled| Demo[("Flagsmith DEMO env<br/>demo + smoke experiment")]
  Smoke["npm run verify:flagsmith"] --> Demo
  Official["npm run experiment<br/>(pre-registration guards)"] --> Off[("Flagsmith OFFICIAL env<br/>ZH-001 experiment")]
  Off -->|npm run results:fetch| Snap["data/flagsmith-results.json"] --> Web
```

## Security and privacy

- The browser bundle contains only the **demo** environment's public client-side key. The production bundle was scanned and contains no server keys or admin tokens. The server key lives only in local `.env`, and admin access is the developer's CLI login session.
- Official batches can't be started from the public site. The runner validates its inputs (allowed sizes, seed, runId pattern) and requires `--yes` for batches over 100.
- Identities are random anonymous ids, so no personal data is collected or sent.
- Log text is sanitized (control characters stripped, length capped). CSV export neutralises formula injection.
- [`vercel.json`](../vercel.json) sets nosniff, frame-deny, referrer and permissions headers.
- **Credential rotation:** if a server key leaks, regenerate it in Flagsmith (Environment → SDK keys) and update `.env`. Use `npx flagsmith logout` to revoke the CLI session.
