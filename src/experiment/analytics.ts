import { SCENARIO_TYPES, type ScenarioType, type Strategy } from '../sim/types';
import type { ExperimentTrial } from './records';

const Z95 = 1.959963984540054;

export interface Interval {
  low: number;
  high: number;
}

/** Wilson score interval for a binomial proportion. Returns null when n = 0. */
export function wilson(k: number, n: number, z = Z95): Interval | null {
  if (n <= 0) return null;
  if (k < 0 || k > n) throw new Error('k must be within [0, n]');
  const p = k / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** Newcombe hybrid score interval (method 10) for p1 - p2. */
export function newcombeDiff(k1: number, n1: number, k2: number, n2: number): Interval | null {
  const a = wilson(k1, n1);
  const b = wilson(k2, n2);
  if (!a || !b) return null;
  const p1 = k1 / n1;
  const p2 = k2 / n2;
  const d = p1 - p2;
  return {
    low: d - Math.sqrt((p1 - a.low) ** 2 + (b.high - p2) ** 2),
    high: d + Math.sqrt((a.high - p1) ** 2 + (p2 - b.low) ** 2),
  };
}

export function mean(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

export function quantile(xs: number[], q: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return (s[lo] as number) + ((s[hi] as number) - (s[lo] as number)) * (pos - lo);
}

export interface VariantSummary {
  variant: Strategy;
  exposed: number;
  completed: number;
  safeSuccesses: number;
  overallSuccesses: number;
  failures: number;
  safeRate: number | null;
  safeRateCI: Interval | null;
  overallRate: number | null;
  secondaryFailureTrials: number;
  secondaryFailureRate: number | null;
  secondaryFailureCI: Interval | null;
  meanTTR: number | null;
  medianTTR: number | null;
  p90TTR: number | null;
  meanRetries: number | null;
  durations: number[];
}

/** Eligible units = completed trials whose identity was enrolled (exposure recorded). */
export function eligible(trials: ExperimentTrial[]): ExperimentTrial[] {
  return trials.filter((t) => t.trialStatus === 'completed' && t.inExperiment && t.assignedVariant !== null);
}

export function summarize(trials: ExperimentTrial[], variant: Strategy): VariantSummary {
  const ts = eligible(trials).filter((t) => t.assignedVariant === variant);
  const n = ts.length;
  const safe = ts.filter((t) => t.safeRecoveryUnder120Seconds).length;
  const ok = ts.filter((t) => t.recoverySuccess);
  const sec = ts.filter((t) => (t.secondaryFailureCount ?? 0) > 0).length;
  const durations = ok.map((t) => t.recoveryDuration as number);
  return {
    variant,
    exposed: n,
    completed: n,
    safeSuccesses: safe,
    overallSuccesses: ok.length,
    failures: n - safe,
    safeRate: n ? safe / n : null,
    safeRateCI: wilson(safe, n),
    overallRate: n ? ok.length / n : null,
    secondaryFailureTrials: sec,
    secondaryFailureRate: n ? sec / n : null,
    secondaryFailureCI: wilson(sec, n),
    meanTTR: mean(durations),
    medianTTR: median(durations),
    p90TTR: quantile(durations, 0.9),
    meanRetries: mean(ts.map((t) => t.retryCount ?? 0)),
    durations,
  };
}

export type Verdict =
  | { kind: 'no_data'; message: string }
  | { kind: 'insufficient'; message: string }
  | { kind: 'no_difference'; message: string }
  | { kind: 'difference'; message: string; favours: Strategy };

/** Minimum per-arm sample before the app comments on a difference (mirrors Flagsmith's 50-identity threshold). */
export const MIN_PER_ARM = 50;

export interface Comparison {
  control: VariantSummary;
  treatment: VariantSummary;
  absDiff: number | null;
  diffCI: Interval | null;
  relativeLift: number | null;
  guardrailDiff: number | null;
  guardrailDiffCI: Interval | null;
  guardrailBreached: boolean | null;
  verdict: Verdict;
  method: string;
}

/** treatment − control comparisons. Descriptive frequentist statistics only. */
export function compare(trials: ExperimentTrial[]): Comparison {
  const control = summarize(trials, 'aggressive');
  const treatment = summarize(trials, 'conservative');
  const method =
    'App-side descriptive statistics: Wilson 95% score intervals per arm; Newcombe hybrid score 95% interval for the difference in proportions (conservative − aggressive). Not a substitute for the official Flagsmith Bayesian analysis.';
  const c = control;
  const t = treatment;
  const absDiff = c.safeRate !== null && t.safeRate !== null ? t.safeRate - c.safeRate : null;
  const diffCI = newcombeDiff(t.safeSuccesses, t.exposed, c.safeSuccesses, c.exposed);
  const relativeLift = absDiff !== null && c.safeRate ? absDiff / c.safeRate : null;
  const guardrailDiff =
    c.secondaryFailureRate !== null && t.secondaryFailureRate !== null ? t.secondaryFailureRate - c.secondaryFailureRate : null;
  const guardrailDiffCI = newcombeDiff(t.secondaryFailureTrials, t.exposed, c.secondaryFailureTrials, c.exposed);
  const guardrailBreached = guardrailDiffCI ? guardrailDiffCI.low > 0.05 : null;

  let verdict: Verdict;
  if (c.exposed + t.exposed === 0) verdict = { kind: 'no_data', message: 'No eligible experimental units yet.' };
  else if (c.exposed < MIN_PER_ARM || t.exposed < MIN_PER_ARM)
    verdict = {
      kind: 'insufficient',
      message: `Insufficient evidence: each arm needs at least ${MIN_PER_ARM} eligible units (have ${c.exposed} aggressive / ${t.exposed} conservative).`,
    };
  else if (!diffCI || (diffCI.low <= 0 && diffCI.high >= 0))
    verdict = {
      kind: 'no_difference',
      message: 'The 95% interval for the difference includes zero — no reliable difference detected in this sample.',
    };
  else {
    const favours: Strategy = diffCI.low > 0 ? 'conservative' : 'aggressive';
    verdict = {
      kind: 'difference',
      favours,
      message: `The 95% interval for the difference excludes zero, favouring ${favours}. This is conditional on the simulation model; confirm with the official Flagsmith result.`,
    };
  }
  return { control, treatment, absDiff, diffCI, relativeLift, guardrailDiff, guardrailDiffCI, guardrailBreached, verdict, method };
}

export interface ScenarioRow {
  scenario: ScenarioType;
  aggressive: { n: number; safe: number; rate: number | null; ci: Interval | null };
  conservative: { n: number; safe: number; rate: number | null; ci: Interval | null };
}

export function byScenario(trials: ExperimentTrial[]): ScenarioRow[] {
  const el = eligible(trials);
  return SCENARIO_TYPES.map((scenario) => {
    const cell = (v: Strategy) => {
      const ts = el.filter((t) => t.scenarioType === scenario && t.assignedVariant === v);
      const safe = ts.filter((t) => t.safeRecoveryUnder120Seconds).length;
      return { n: ts.length, safe, rate: ts.length ? safe / ts.length : null, ci: wilson(safe, ts.length) };
    };
    return { scenario, aggressive: cell('aggressive'), conservative: cell('conservative') };
  });
}

/** Two-sided chi-square-ish sample-ratio check against 50/50 (normal approximation). */
export function sampleRatio(nA: number, nB: number): { share: number | null; z: number | null; mismatch: boolean } {
  const n = nA + nB;
  if (n === 0) return { share: null, z: null, mismatch: false };
  const z = (nA - n / 2) / Math.sqrt(n / 4);
  return { share: nA / n, z, mismatch: n >= 100 && Math.abs(z) > 3.29 };
}
