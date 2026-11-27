export const SERVICE_IDS = ['gateway', 'auth', 'payment', 'database', 'cache'] as const;
export type ServiceId = (typeof SERVICE_IDS)[number];

export type ServiceState =
  | 'operational'
  | 'degraded'
  | 'failed'
  | 'restarting'
  | 'waiting'
  | 'recovering'
  | 'validating'
  | 'restored';

/** Logical condition used by recovery logic (separate from the displayed state). */
export type Condition = 'ok' | 'degraded' | 'failed';

export const STRATEGIES = ['aggressive', 'conservative'] as const;
export type Strategy = (typeof STRATEGIES)[number];

export const SCENARIO_TYPES = ['gateway_failure', 'database_outage', 'auth_failure', 'payment_failure'] as const;
export type ScenarioType = (typeof SCENARIO_TYPES)[number];

export const SEVERITIES = ['low', 'medium', 'high'] as const;
export type Severity = (typeof SEVERITIES)[number];

/**
 * Pre-sampled random draws for one service ("common random numbers").
 * Both strategies consume the same draws for the same (service, attempt), so a
 * counterfactual replay differs only because of the algorithm, never because of luck.
 */
export interface ServiceFate {
  baseRestartSeconds: number;
  jitter: number[];
  restartFailU: number[];
  prematureU: number[];
  healthU: number[];
  fragility: number;
  validationSeconds: number;
}

export interface Scenario {
  /** Stable id: `${type}:${seed}:${index}` */
  id: string;
  seed: number;
  index: number;
  type: ScenarioType;
  severity: Severity;
  initial: Record<ServiceId, Condition>;
  cacheRebuild: boolean;
  cacheRebuildSeconds: number;
  replicaAvailable: boolean;
  failoverSeconds: number;
  failoverU: number;
  splitBrainP: number;
  restartFailP: number;
  contentionK: number;
  decaySeconds: number;
  fates: Record<ServiceId, ServiceFate>;
}

export type ActionType =
  | 'detect'
  | 'analyze'
  | 'restart'
  | 'failover'
  | 'reconnect'
  | 'validate'
  | 'health_check'
  | 'traffic_restore';

export type ActionOutcome = 'success' | 'failed' | 'premature' | 'cascade';

export interface RecoveryAction {
  actionId: string;
  serviceId: ServiceId | 'system';
  actionType: ActionType;
  attempt: number;
  virtualStartTime: number;
  virtualEndTime: number | null;
  outcome: ActionOutcome | null;
  /** Dependency readiness at the moment the action started. */
  dependencyStatus: 'ready' | 'not_ready' | 'n/a';
}

export type TimelineKind =
  | 'incident'
  | 'detect'
  | 'plan'
  | 'action'
  | 'success'
  | 'failure'
  | 'secondary'
  | 'retry'
  | 'validation'
  | 'outcome';

export interface TimelineEntry {
  t: number;
  kind: TimelineKind;
  service?: ServiceId;
  message: string;
}

export interface Transition {
  t: number;
  service: ServiceId;
  state: ServiceState;
}

export type TrialStatus = 'recovered' | 'escalated' | 'timeout';

export interface TrialResult {
  strategy: Strategy;
  scenarioId: string;
  status: TrialStatus;
  /** Virtual seconds until traffic restored, escalation, or timeout. */
  durationSeconds: number;
  allServicesRestored: boolean;
  healthChecksPassed: boolean;
  secondaryFailureCount: number;
  unresolvedSecondaryFailures: number;
  retryCount: number;
  recoverySuccess: boolean;
  safeRecoveryUnder120s: boolean;
  timeline: TimelineEntry[];
  transitions: Transition[];
  actions: RecoveryAction[];
}
