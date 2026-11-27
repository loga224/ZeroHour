import { hashSeed } from './rng';

export { generateScenario } from './scenarios';
export { simulate } from './index';

/** Visitor scenario seed derived from identity only (independent of the assigned variant). */
export function hashSeedForIdentity(identity: string): number {
  return hashSeed('zh-visitor', identity) % 1_000_000_000;
}
