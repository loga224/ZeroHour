import flagsmith from '@flagsmith/flagsmith';
import { generateScenario, hashSeedForIdentity, simulate } from '../sim/browserApi';
import type { Scenario, TrialResult } from '../sim/types';
import { EVENTS, FLAG_KEY } from './constants';
import { integration, sanitize } from './integrationLog';
import { EventLedger, localStorageLedger } from './ledger';
import { parseAssignment, type Assignment } from './variant';

export const ENV_KEY = (import.meta.env.VITE_FLAGSMITH_ENVIRONMENT_KEY as string | undefined)?.trim() || '';
const API_URL = (import.meta.env.VITE_FLAGSMITH_API_URL as string | undefined)?.trim() || '';
export const EXPERIMENT_URL = (import.meta.env.VITE_FLAGSMITH_EXPERIMENT_URL as string | undefined)?.trim() || '';
export const isConfigured = (): boolean => ENV_KEY.length > 0;
/**
 * Visitor trials send events to the DEMO environment's experiment (the website is never pointed at
 * the official environment). Off by default: public exploration is read-only unless explicitly enabled.
 */
export const VISITOR_TRIALS_ENABLED = (import.meta.env.VITE_ENABLE_VISITOR_TRIALS as string | undefined)?.trim().toLowerCase() === 'on';
const CONNECT_TIMEOUT_MS = 8000;

const ledger = new EventLedger(localStorageLedger('zh.ledger.v1'));
let initPromise: Promise<Assignment> | null = null;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`timed out after ${ms / 1000}s`)), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e) => {
        clearTimeout(id);
        reject(e);
      },
    );
  });
}

/** Identify the visitor and read (without recording exposure) the assigned variant. */
export function connect(identity: string): Promise<Assignment> {
  if (!isConfigured()) {
    integration.update({ status: 'unconfigured' });
    return Promise.resolve({ ok: false, reason: 'not_configured' });
  }
  initPromise ??= (async () => {
    integration.update({ status: 'connecting' });
    try {
      let initError: string | null = null;
      await withTimeout(
        flagsmith.init({
          environmentID: ENV_KEY,
          identity,
          // Events pipeline only when visitor trials are enabled — read-only otherwise.
          ...(VISITOR_TRIALS_ENABLED ? { enableEvents: true } : {}),
          cacheFlags: false,
          ...(API_URL ? { api: API_URL } : {}),
          onError: (e: Error) => {
            initError = sanitize(e.message);
            integration.log('error', 'config', `Flagsmith error: ${initError}`);
          },
        }),
        CONNECT_TIMEOUT_MS,
      );
      const flag = flagsmith.getAllFlags()[FLAG_KEY];
      const a = parseAssignment(flag);
      // "Connected" only if Flagsmith actually returned our flag for this identity.
      if (!flag) throw new Error(initError ?? `flag "${FLAG_KEY}" not returned — invalid key or flag missing in this environment`);
      integration.update({
        status: 'connected',
        lastCheck: new Date().toISOString(),
        lastError: null,
        experimentSeen: flag.experiment ? { id: flag.experiment.id, name: flag.experiment.name } : null,
      });
      integration.log(
        a.ok ? 'success' : 'warn',
        'assignment',
        a.ok ? `Assigned ${a.strategy} (variant key "${a.variantKey}", inExperiment=${a.inExperiment})` : `Assignment unusable: ${a.reason}`,
      );
      return a;
    } catch (e) {
      const msg = sanitize(e instanceof Error ? e.message : e);
      integration.update({ status: 'error', lastError: msg, lastCheck: new Date().toISOString() });
      integration.log('error', 'config', `Could not reach Flagsmith: ${msg}`);
      initPromise = null; // allow retry
      return { ok: false, reason: 'network_error' } as Assignment;
    }
  })();
  return initPromise;
}

export interface OfficialVisitorTrial {
  identity: string;
  scenario: Scenario;
  assignment: Assignment & { ok: true };
  result: TrialResult;
  outcomeSent: boolean;
  /** 'flush_requested' = SDK flush resolved (the SDK does not report per-event delivery). */
  delivery: 'flush_requested' | 'flush_failed';
  at: string;
}

const TRIAL_KEY = 'zh.visitorTrial.v1';
export function loadVisitorTrial(): Pick<OfficialVisitorTrial, 'identity' | 'outcomeSent' | 'at'> & { scenarioId: string; strategy: string; safe: boolean; duration: number } | null {
  try {
    const raw = localStorage.getItem(TRIAL_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

/** The visitor's single official scenario — derived from the identity only (never from the variant). */
export function visitorScenario(identity: string): Scenario {
  return generateScenario(hashSeedForIdentity(identity), 0);
}

/**
 * Run the visitor's ONE official trial: records exposure via getExperimentFlag at the point the
 * strategy is used, simulates, sends outcome events at most once per identity, and flushes.
 */
export async function runOfficialVisitorTrial(identity: string): Promise<OfficialVisitorTrial | { error: string }> {
  if (!VISITOR_TRIALS_ENABLED) return { error: 'Visitor trials are disabled in this deployment (exploration only).' };
  const pre = await connect(identity);
  if (!pre.ok) return { error: `Flagsmith assignment unavailable (${pre.reason}).` };
  if (ledger.has(identity, 'trial')) {
    integration.bump('duplicatesBlocked');
    integration.log('warn', 'dedupe', 'Official trial already completed for this identity — duplicate blocked');
    return { error: 'This visitor identity already contributed its official trial. Use Explore mode for further runs.' };
  }
  if (!pre.inExperiment) {
    integration.log('warn', 'exposure', 'Identity not enrolled in a running experiment — no exposure recorded');
    return { error: 'This identity is not enrolled in a running ZH-001 experiment (is the experiment started?).' };
  }
  // Exposure is recorded here, at the point the assigned strategy is actually used.
  const flag = flagsmith.getExperimentFlag(FLAG_KEY);
  const a = parseAssignment(flag);
  if (!a.ok) return { error: `Invalid assignment from Flagsmith: ${a.reason}` };
  if (!a.inExperiment) return { error: 'Identity is not enrolled in the experiment.' };
  ledger.claim(identity, 'trial');
  integration.bump('exposures');
  integration.log('success', 'exposure', `Exposure recorded for ${FLAG_KEY}=${a.strategy}`);

  const scenario = visitorScenario(identity);
  const result = simulate(scenario, a.strategy);
  const metadata = { scenario: scenario.type, severity: scenario.severity, cohort: 'web-visitor' };
  const send = (name: string, value: number) => {
    if (!ledger.claim(identity, name)) {
      integration.bump('duplicatesBlocked');
      return false;
    }
    flagsmith.trackEvent(name, { value, metadata });
    integration.bump('outcomesQueued');
    integration.log('info', 'outcome', `Queued event ${name} (value=${value})`);
    return true;
  };
  send(EVENTS.completed, result.durationSeconds);
  if (result.secondaryFailureCount > 0) send(EVENTS.guardrail, result.secondaryFailureCount);
  const outcomeSent = result.safeRecoveryUnder120s ? send(EVENTS.primary, 1) : false;
  if (!result.safeRecoveryUnder120s) integration.log('info', 'outcome', 'Recovery not safe within 120s — no success conversion sent (counts as failure)');
  let delivery: OfficialVisitorTrial['delivery'] = 'flush_requested';
  try {
    await flagsmith.flushEvents();
    integration.bump('flushes');
    integration.log('info', 'flush', 'Flush requested — the SDK does not confirm per-event delivery; verify in the Flagsmith dashboard');
  } catch (e) {
    delivery = 'flush_failed';
    integration.bump('flushFailures');
    integration.log('error', 'flush', `Flush failed: ${sanitize(e instanceof Error ? e.message : e)}`);
  }
  const at = new Date().toISOString();
  try {
    localStorage.setItem(
      TRIAL_KEY,
      JSON.stringify({ identity, outcomeSent, at, scenarioId: scenario.id, strategy: a.strategy, safe: result.safeRecoveryUnder120s, duration: result.durationSeconds }),
    );
  } catch {
    /* ignore */
  }
  return { identity, scenario, assignment: a, result, outcomeSent, delivery, at };
}
