import { AggressiveRun } from './strategies/aggressive';
import { ConservativeRun } from './strategies/conservative';
import type { Scenario, Strategy, TrialResult } from './types';

export * from './types';
export * from './config';
export { generateScenario, affectedServices, SCENARIO_INFO } from './scenarios';
export { DEPENDENCIES, SERVICE_LABELS, recoveryLevels, dependentsOf, validateGraph } from './graph';
export { evaluateOutcome } from './outcome';

/** Run one recovery trial. Pure and deterministic for a given (scenario, strategy). */
export function simulate(scenario: Scenario, strategy: Strategy): TrialResult {
  const run = strategy === 'aggressive' ? new AggressiveRun(scenario, strategy) : new ConservativeRun(scenario, strategy);
  return run.execute();
}
