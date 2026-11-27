import type { Strategy } from '../sim/types';

export const EXPERIMENT_ID = 'ZH-001';
export const EXPERIMENT_NAME = 'ZH-001 Incident Recovery Strategy Optimization';
export const FLAG_KEY = 'recovery_strategy';

/** Flag control value (the flag's own value) and the variation key for the treatment. */
export const CONTROL_VALUE: Strategy = 'aggressive';
export const TREATMENT_KEY: Strategy = 'conservative';

/** Event names — must match the Flagsmith metric definitions exactly (case-sensitive). */
export const EVENTS = {
  primary: 'recovery_success_under_120s',
  guardrail: 'secondary_failure_occurred',
  completed: 'incident_completed',
} as const;

export const HYPOTHESIS = {
  question:
    'Which recovery strategy achieves the highest safe recovery rate within a 120-second simulated recovery objective?',
  null: 'There is no meaningful difference in the primary success rate between the two recovery strategies under the modeled incident distribution.',
  alternative:
    'The recovery strategies produce different primary success rates under the modeled incident distribution.',
  guardrail:
    'Pre-registered guardrail: the treatment (conservative) fails the guardrail if its secondary-failure rate exceeds the control rate and the 95% CI of the difference lies entirely above +5 percentage points.',
};

export const ALLOWED_SAMPLE_SIZES = [10, 50, 100, 250, 500, 1000] as const;

/**
 * Pre-registered official plan (docs/PREREGISTRATION.md). The official runner refuses to
 * deviate (sample size, seed, repeat cohorts) unless a written --deviation reason is given,
 * which is then stored in the run record.
 */
export const PREREGISTERED_PLAN = {
  sampleSize: 500,
  seed: 20261127,
  allocation: '50/50',
  rollout: 100,
} as const;

/**
 * Cohort isolation: the official cohort lives in its own Flagsmith environment ("official",
 * e.g. Production). Smoke tests and the public website use a separate "demo" environment
 * (e.g. Development), so neither can contaminate the official experiment.
 */
export const EXPERIMENT_NAMES = {
  official: EXPERIMENT_NAME,
  demo: `${EXPERIMENT_NAME} [demo + smoke]`,
} as const;
