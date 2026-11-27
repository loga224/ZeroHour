import { execSync } from 'node:child_process';
import { optionalEnv } from './env.ts';

export type Cohort = 'official' | 'demo';

export interface CohortKeys {
  cohort: Cohort;
  /** Client-side environment key — the CLI/admin API address environments by it. */
  environmentKey: string;
  /** Server-side key used by the runner SDK (falls back to the client key). */
  sdkKey: string;
}

/**
 * Resolve keys for a cohort. Official and demo MUST be different Flagsmith environments,
 * and the official environment must not be the one baked into the public website.
 */
export function resolveCohort(cohort: Cohort): CohortKeys | { error: string } {
  const prefix = cohort === 'official' ? 'FLAGSMITH_OFFICIAL' : 'FLAGSMITH_DEMO';
  const environmentKey = optionalEnv(`${prefix}_ENVIRONMENT_KEY`);
  const serverKey = optionalEnv(`${prefix}_SERVER_KEY`);
  if (!environmentKey)
    return { error: `Missing ${prefix}_ENVIRONMENT_KEY (client-side key of the ${cohort} environment). See .env.example.` };
  const otherKey = optionalEnv(cohort === 'official' ? 'FLAGSMITH_DEMO_ENVIRONMENT_KEY' : 'FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY');
  if (otherKey && otherKey === environmentKey)
    return { error: 'Official and demo environment keys are identical — they must be different Flagsmith environments.' };
  if (cohort === 'official' && optionalEnv('VITE_FLAGSMITH_ENVIRONMENT_KEY') === environmentKey)
    return {
      error:
        'VITE_FLAGSMITH_ENVIRONMENT_KEY (public website) points at the OFFICIAL environment. Point the website at the demo environment to keep the official cohort clean.',
    };
  return { cohort, environmentKey, sdkKey: serverKey ?? environmentKey };
}

export function gitInfo(): { commit: string | null; dirty: boolean | null } {
  try {
    const commit = execSync('git rev-parse HEAD', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
    const dirty = execSync('git status --porcelain --untracked-files=no', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim().length > 0;
    return { commit, dirty };
  } catch {
    return { commit: null, dirty: null };
  }
}
