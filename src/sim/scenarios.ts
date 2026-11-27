import {
  BASE_RESTART_RANGE,
  CACHE_REBUILD_RANGE,
  CONTENTION_K_RANGE,
  DECAY_RANGE,
  FAILOVER_RANGE,
  FRAGILITY_RANGE,
  JITTER_RANGE,
  MAX_RESTARTS_PER_SERVICE,
  REPLICA_AVAILABLE_P,
  SEVERITY_DURATION_MULT,
  SEVERITY_FRAGILITY_MULT,
  SEVERITY_RESTART_FAIL_P,
  SEVERITY_WEIGHTS,
  SPLIT_BRAIN_BASE_P,
  VALIDATION_RANGE,
} from './config';
import { Rng, hashSeed } from './rng';
import {
  SCENARIO_TYPES,
  SERVICE_IDS,
  SEVERITIES,
  type Condition,
  type Scenario,
  type ScenarioType,
  type ServiceFate,
  type ServiceId,
  type Severity,
} from './types';

export const SCENARIO_INFO: Record<ScenarioType, { code: string; title: string; summary: string }> = {
  gateway_failure: {
    code: 'A',
    title: 'API Gateway Failure',
    summary: 'Edge gateway becomes unavailable; in-flight requests are interrupted and downstream checks are required.',
  },
  database_outage: {
    code: 'B',
    title: 'Database Outage',
    summary: 'Primary database fails; Authentication and Payment degrade and may cascade. A replica may be available.',
  },
  auth_failure: {
    code: 'C',
    title: 'Authentication Failure',
    summary: 'Authentication service crashes; token cache may be invalidated and the gateway degrades.',
  },
  payment_failure: {
    code: 'D',
    title: 'Payment Service Failure',
    summary: 'Payment processing stops; recovery depends on database readiness.',
  },
};

export interface ScenarioOverrides {
  type?: ScenarioType;
  severity?: Severity;
}

function initialConditions(type: ScenarioType, severity: Severity, rng: Rng): {
  initial: Record<ServiceId, Condition>;
  cacheRebuild: boolean;
} {
  const initial: Record<ServiceId, Condition> = {
    gateway: 'ok',
    auth: 'ok',
    payment: 'ok',
    database: 'ok',
    cache: 'ok',
  };
  let cacheRebuild = false;
  // Draw all values unconditionally so the RNG stream shape is independent of branches.
  const u1 = rng.next();
  const u2 = rng.next();
  switch (type) {
    case 'gateway_failure':
      initial.gateway = 'failed';
      if (severity === 'high' && u1 < 0.5) initial.auth = 'degraded';
      break;
    case 'database_outage':
      initial.database = 'failed';
      initial.auth = 'degraded';
      initial.payment = 'degraded';
      initial.gateway = 'degraded';
      if (severity === 'high') {
        initial.cache = 'failed';
        cacheRebuild = true;
      } else if (severity === 'medium' && u1 < 0.4) {
        initial.cache = 'degraded';
        cacheRebuild = true;
      }
      break;
    case 'auth_failure':
      initial.auth = 'failed';
      initial.gateway = 'degraded';
      if (severity !== 'low' && u1 < 0.6) {
        initial.cache = 'degraded';
        cacheRebuild = u2 < 0.5;
      }
      if (severity === 'high') initial.database = 'degraded';
      break;
    case 'payment_failure':
      initial.payment = 'failed';
      initial.gateway = 'degraded';
      if (severity === 'high') initial.database = 'degraded';
      break;
  }
  return { initial, cacheRebuild };
}

function sampleFate(rng: Rng, service: ServiceId, severity: Severity): ServiceFate {
  const [lo, hi] = BASE_RESTART_RANGE[service];
  const n = MAX_RESTARTS_PER_SERVICE + 2;
  const draws = (f: () => number) => Array.from({ length: n }, f);
  return {
    baseRestartSeconds: rng.range(lo, hi) * SEVERITY_DURATION_MULT[severity],
    jitter: draws(() => rng.range(JITTER_RANGE[0], JITTER_RANGE[1])),
    restartFailU: draws(() => rng.next()),
    prematureU: draws(() => rng.next()),
    healthU: draws(() => rng.next()),
    fragility: Math.min(0.95, rng.range(FRAGILITY_RANGE[0], FRAGILITY_RANGE[1]) * SEVERITY_FRAGILITY_MULT[severity]),
    validationSeconds: rng.range(VALIDATION_RANGE[0], VALIDATION_RANGE[1]),
  };
}

/**
 * Generate an incident scenario purely from (seed, index).
 * The experiment variant is NEVER an input — scenario difficulty cannot depend on assignment.
 */
export function generateScenario(seed: number, index: number, overrides: ScenarioOverrides = {}): Scenario {
  const rng = new Rng(hashSeed('zh-scenario', seed, index));
  const drawnType = rng.pick(SCENARIO_TYPES);
  const drawnSeverity = rng.weighted(SEVERITIES, SEVERITIES.map((s) => SEVERITY_WEIGHTS[s]));
  const type = overrides.type ?? drawnType;
  const severity = overrides.severity ?? drawnSeverity;
  const { initial, cacheRebuild } = initialConditions(type, severity, rng);

  const fates = {} as Record<ServiceId, ServiceFate>;
  for (const s of SERVICE_IDS) fates[s] = sampleFate(rng, s, severity);

  return {
    id: `${type}:${seed}:${index}`,
    seed,
    index,
    type,
    severity,
    initial,
    cacheRebuild,
    cacheRebuildSeconds: rng.range(CACHE_REBUILD_RANGE[0], CACHE_REBUILD_RANGE[1]),
    replicaAvailable: type === 'database_outage' && rng.chance(REPLICA_AVAILABLE_P),
    failoverSeconds: rng.range(FAILOVER_RANGE[0], FAILOVER_RANGE[1]),
    failoverU: rng.next(),
    splitBrainP: SPLIT_BRAIN_BASE_P * SEVERITY_FRAGILITY_MULT[severity],
    restartFailP: SEVERITY_RESTART_FAIL_P[severity],
    contentionK: rng.range(CONTENTION_K_RANGE[0], CONTENTION_K_RANGE[1]),
    decaySeconds: rng.range(DECAY_RANGE[0], DECAY_RANGE[1]),
    fates,
  };
}

export function affectedServices(sc: Scenario): ServiceId[] {
  return SERVICE_IDS.filter((s) => sc.initial[s] !== 'ok');
}
