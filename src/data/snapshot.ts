/** Pure (Vite-free) helpers for the official Flagsmith results snapshot — usable from Node scripts too. */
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
