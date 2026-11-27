import { RECOVERY_OBJECTIVE_SECONDS } from './config';

export interface OutcomeInputs {
  allServicesRestored: boolean;
  healthChecksPassed: boolean;
  unresolvedSecondaryFailures: number;
  durationSeconds: number;
}

/**
 * Primary metric definition (pre-registered):
 * success = all affected services restored AND health checks passed AND
 *           no unresolved secondary failures AND duration <= 120 s (inclusive).
 */
export function evaluateOutcome(o: OutcomeInputs): { recoverySuccess: boolean; safeRecoveryUnder120s: boolean } {
  const recoverySuccess = o.allServicesRestored && o.healthChecksPassed && o.unresolvedSecondaryFailures === 0;
  return {
    recoverySuccess,
    safeRecoveryUnder120s: recoverySuccess && o.durationSeconds <= RECOVERY_OBJECTIVE_SECONDS,
  };
}
