import type { Strategy } from '../sim/types';
import { CONTROL_VALUE, TREATMENT_KEY } from './constants';

/** Minimal shape shared by the browser and Node SDK flag objects. */
export interface FlagLike {
  enabled?: boolean;
  value?: unknown;
  variant?: string;
  isDefault?: boolean;
  experiment?: { id: number; name: string; inExperiment: boolean };
}

export type Assignment =
  | {
      ok: true;
      strategy: Strategy;
      variantKey: string;
      inExperiment: boolean;
      experimentId: number | null;
    }
  | { ok: false; reason: string };

/**
 * Translate a Flagsmith flag into a strategy. Never falls back to a guess:
 * invalid / default / missing values are reported so the trial can be excluded.
 */
export function parseAssignment(flag: FlagLike | null | undefined): Assignment {
  if (!flag) return { ok: false, reason: 'flag_missing' };
  if (flag.isDefault) return { ok: false, reason: 'flag_default_handler' };
  if (flag.enabled === false) return { ok: false, reason: 'flag_disabled' };
  const value = typeof flag.value === 'string' ? flag.value.trim() : flag.value;
  let strategy: Strategy | null = null;
  if (value === CONTROL_VALUE) strategy = CONTROL_VALUE;
  else if (value === TREATMENT_KEY) strategy = TREATMENT_KEY;
  if (!strategy) return { ok: false, reason: `invalid_variant_value:${String(value).slice(0, 40)}` };
  const variantKey = flag.variant ?? (strategy === CONTROL_VALUE ? 'control' : strategy);
  if (flag.variant && !['control', TREATMENT_KEY].includes(flag.variant))
    return { ok: false, reason: `unknown_variant_key:${flag.variant.slice(0, 40)}` };
  if (flag.variant === TREATMENT_KEY && strategy !== TREATMENT_KEY) return { ok: false, reason: 'variant_value_mismatch' };
  if (flag.variant === 'control' && strategy !== CONTROL_VALUE) return { ok: false, reason: 'variant_value_mismatch' };
  return {
    ok: true,
    strategy,
    variantKey,
    inExperiment: flag.experiment?.inExperiment === true,
    experimentId: flag.experiment?.id ?? null,
  };
}
