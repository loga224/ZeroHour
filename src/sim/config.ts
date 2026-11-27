/**
 * Frozen simulation model parameters.
 *
 * Pre-registration rule: these values are fixed BEFORE the official ZH-001 cohort is
 * collected. Any change requires bumping CONFIG_VERSION; runs record the version they
 * used, and analytics only pool runs that share a version.
 */
export const CONFIG_VERSION = 'zh-sim-1.0.0';

/** Primary metric objective (inclusive): recovered within 120 simulated seconds. */
export const RECOVERY_OBJECTIVE_SECONDS = 120;

/** Max restart attempts per service (1 initial + 2 retries). */
export const MAX_RESTARTS_PER_SERVICE = 3;

/** Simulations exceeding this many virtual seconds are aborted as `timeout`. */
export const SIM_HARD_LIMIT_SECONDS = 900;

export const TIMINGS = {
  detect: 2,
  analyze: 4,
  retryBackoff: 2,
  crashBackoff: 3,
  globalValidation: 6,
  finalHealthCheck: 3,
  trafficRestore: 2,
  reconnect: 3,
} as const;

/** Degraded services restarted (rather than failed ones) take this fraction of base time. */
export const DEGRADED_RESTART_FACTOR = 0.6;

/** Conservative reconnect of a degraded service fails if healthU < fragility * this. */
export const RECONNECT_FAIL_FACTOR = 0.5;

export const SEVERITY_DURATION_MULT = { low: 0.8, medium: 1.0, high: 1.3 } as const;
export const SEVERITY_RESTART_FAIL_P = { low: 0.08, medium: 0.15, high: 0.25 } as const;
export const SEVERITY_FRAGILITY_MULT = { low: 0.8, medium: 1.0, high: 1.25 } as const;
export const SEVERITY_WEIGHTS = { low: 0.35, medium: 0.4, high: 0.25 } as const;

/** Base restart durations in seconds [min, max]. */
export const BASE_RESTART_RANGE = {
  gateway: [6, 12],
  auth: [12, 22],
  payment: [12, 22],
  database: [30, 50],
  cache: [8, 14],
} as const;

export const FRAGILITY_RANGE = [0.2, 0.6] as const;
export const VALIDATION_RANGE = [3, 8] as const;
export const JITTER_RANGE = [0.85, 1.25] as const;
export const CONTENTION_K_RANGE = [0.08, 0.2] as const;
export const DECAY_RANGE = [45, 90] as const;
export const CACHE_REBUILD_RANGE = [20, 35] as const;
export const FAILOVER_RANGE = [8, 14] as const;
export const REPLICA_AVAILABLE_P = 0.6;
export const SPLIT_BRAIN_BASE_P = 0.25;
