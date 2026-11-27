import { useEffect, useState } from 'react';
import type { ExperimentRun } from '../experiment/records';

/** Official run files written by scripts/run-experiment.ts and committed to the repo. */
const runLoaders = import.meta.glob<ExperimentRun>('../../data/runs/*.json', { import: 'default' });
const resultLoaders = import.meta.glob<FlagsmithSnapshot>('../../data/flagsmith-results.json', { import: 'default' });

export interface FlagsmithSnapshot {
  source: 'flagsmith';
  fetchedAt: string;
  experimentId: number;
  experimentName: string;
  experimentStatus: string | null;
  results: unknown;
}

export interface OfficialData {
  loading: boolean;
  runs: ExperimentRun[];
  snapshot: FlagsmithSnapshot | null;
  error: string | null;
}

let cache: Promise<{ runs: ExperimentRun[]; snapshot: FlagsmithSnapshot | null }> | null = null;

function isRun(x: unknown): x is ExperimentRun {
  const r = x as ExperimentRun;
  return !!r && typeof r.runId === 'string' && Array.isArray(r.trials) && typeof r.configurationVersion === 'string';
}

export function loadOfficialData() {
  cache ??= (async () => {
    const runs = (await Promise.all(Object.values(runLoaders).map((l) => l()))).filter(isRun);
    runs.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const snapLoader = Object.values(resultLoaders)[0];
    const snapshot = snapLoader ? await snapLoader() : null;
    return { runs, snapshot };
  })();
  return cache;
}

export function useOfficialData(): OfficialData {
  const [s, setS] = useState<OfficialData>({ loading: true, runs: [], snapshot: null, error: null });
  useEffect(() => {
    let alive = true;
    loadOfficialData()
      .then((d) => alive && setS({ loading: false, ...d, error: null }))
      .catch((e) => alive && setS({ loading: false, runs: [], snapshot: null, error: String(e) }));
    return () => {
      alive = false;
    };
  }, []);
  return s;
}
