import { useMemo, useState } from 'react';
import { byScenario, compare, eligible, sampleRatio } from '../experiment/analytics';
import type { ExperimentTrial } from '../experiment/records';
import { CONFIG_VERSION } from '../sim/config';
import { useOfficialData } from './officialData';

export type Cohort = 'official' | 'all';

/** Pools committed run records for analysis. Only runs on the current frozen config version are pooled. */
export function useAnalysis(initialCohort: Cohort = 'official') {
  const data = useOfficialData();
  const [cohort, setCohort] = useState<Cohort>(initialCohort);
  return useMemo(() => {
    const runs = data.runs.filter((r) => r.configurationVersion === CONFIG_VERSION && (cohort === 'all' || r.kind === 'official'));
    const otherVersionRuns = data.runs.filter((r) => r.configurationVersion !== CONFIG_VERSION);
    const trials: ExperimentTrial[] = runs.flatMap((r) => r.trials);
    const el = eligible(trials);
    const cmp = compare(trials);
    const srm = sampleRatio(cmp.control.exposed, cmp.treatment.exposed);
    return {
      ...data,
      cohort,
      setCohort,
      pooledRuns: runs,
      otherVersionRuns,
      trials,
      eligibleCount: el.length,
      comparison: cmp,
      scenarios: byScenario(trials),
      srm,
    };
  }, [data, cohort]);
}
