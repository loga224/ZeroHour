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

export interface OfficialSummary {
  asOf: string | null;
  isFinal: boolean | null;
  srmPValue: number | null;
  variants: { key: string; n: number; converted: number }[];
  inference: { variant: string; lift: number; ciLow: number; ciHigh: number; chanceToWin: number } | null;
}

/**
 * Extract the documented-by-example fields of Flagsmith's results payload. Returns null if the
 * shape is not recognised (the UI then shows only the raw response).
 */
export function summarizeSnapshot(snap: FlagsmithSnapshot | null): OfficialSummary | null {
  try {
    const r = (snap?.results as { results?: Record<string, unknown> } | null)?.results as
      | { as_of?: string; is_final?: boolean; payload?: { srm_p_value?: number | null; metrics?: unknown[] } }
      | undefined;
    const m = r?.payload?.metrics?.[0] as
      | { variants?: Record<string, { n?: number; sum?: number }>; inference?: Record<string, Record<string, number> | null> }
      | undefined;
    if (!m?.variants) return null;
    const variants = Object.entries(m.variants).map(([key, v]) => ({ key, n: Number(v.n ?? 0), converted: Number(v.sum ?? 0) }));
    const infEntry = Object.entries(m.inference ?? {}).find(([, v]) => v && typeof v.lift === 'number');
    const inference = infEntry
      ? {
          variant: infEntry[0],
          lift: Number(infEntry[1]?.lift),
          ciLow: Number(infEntry[1]?.ci_low),
          ciHigh: Number(infEntry[1]?.ci_high),
          chanceToWin: Number(infEntry[1]?.chance_to_win),
        }
      : null;
    return { asOf: r?.as_of ?? null, isFinal: r?.is_final ?? null, srmPValue: r?.payload?.srm_p_value ?? null, variants, inference };
  } catch {
    return null;
  }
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
