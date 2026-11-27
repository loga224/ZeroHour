import type { ScenarioType, Severity, Strategy, TrialStatus } from '../sim/types';

export type DeliveryStatus = 'queued' | 'flushed' | 'skipped_duplicate' | 'not_applicable' | 'failed';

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
  kind: 'official' | 'smoke';
  label: string;
  seed: number;
  requestedSampleSize: number;
  completedSampleSize: number;
  configurationVersion: string;
  flagKey: string;
  startedAt: string;
  completedAt: string | null;
  status: 'running' | 'completed' | 'cancelled' | 'failed';
  flushStatus: 'flushed' | 'failed' | 'pending';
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
