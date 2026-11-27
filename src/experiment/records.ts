import type { ScenarioType, Severity, Strategy, TrialStatus } from '../sim/types';

/**
 * Delivery status of an event as far as the SDK can tell us.
 * - `flushed`: the SDK flush completed and the SDK logged NO error/warning during the run.
 * - `unconfirmed`: the SDK logged errors (its flush never throws; failed batches are logged/dropped).
 * Final confirmation is only possible by reconciling with the official Flagsmith results.
 */
export type DeliveryStatus = 'queued' | 'flushed' | 'unconfirmed' | 'skipped_duplicate' | 'not_applicable' | 'failed';

/** One experimental unit (one identity = one incident). Persisted in data/runs/*.json. */
export interface ExperimentTrial {
  trialId: string;
  runId: string;
  anonymousIdentity: string;
  assignedVariant: Strategy | null;
  variantKey: string | null;
  inExperiment: boolean;
  scenarioType: ScenarioType;
  scenarioSeed: number;
  scenarioIndex: number;
  severity: Severity;
  exposureStatus: 'recorded' | 'not_enrolled' | 'failed';
  /** 'completed' | excluded reason */
  trialStatus: 'completed' | 'excluded' | 'integration_failed' | 'cancelled';
  exclusionReason: string | null;
  recoveryStatus: TrialStatus | null;
  recoveryDuration: number | null;
  recoverySuccess: boolean | null;
  safeRecoveryUnder120Seconds: boolean | null;
  secondaryFailureCount: number | null;
  retryCount: number | null;
  outcomeEventStatus: DeliveryStatus;
  assignmentAttempts: number;
  completionTimestamp: string | null;
}

export interface IntegrationEvent {
  eventId: string;
  trialId: string;
  eventType: 'exposure' | 'primary' | 'guardrail' | 'completed';
  deliveryStatus: DeliveryStatus;
  retryCount: number;
  timestamp: string;
}

export interface ExperimentRun {
  runId: string;
  experimentId: string;
  /** official = pre-registered cohort in the official Flagsmith environment; smoke = demo/smoke environment. */
  kind: 'official' | 'smoke';
  label: string;
  /** Git commit of the code that produced the run, and whether the tree had uncommitted changes. */
  gitCommit?: string | null;
  gitDirty?: boolean | null;
  /** Documented deviation from the pre-registered plan, if any. */
  deviation?: string | null;
  /** Errors/warnings the Flagsmith SDK logged during the run (sanitized). */
  sdkLog?: { level: string; message: string }[];
  seed: number;
  requestedSampleSize: number;
  completedSampleSize: number;
  configurationVersion: string;
  flagKey: string;
  startedAt: string;
  completedAt: string | null;
  status: 'running' | 'completed' | 'cancelled' | 'failed';
  flushStatus: 'flushed' | 'flush_errors' | 'failed' | 'pending';
  counts: {
    completed: number;
    excluded: number;
    integrationFailed: number;
    cancelled: number;
    eventsQueued: number;
    duplicatesBlocked: number;
  };
  trials: ExperimentTrial[];
  integrationEvents: IntegrationEvent[];
}
