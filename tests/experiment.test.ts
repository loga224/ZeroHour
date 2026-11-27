import { describe, expect, it } from 'vitest';
import { byScenario, compare, median, newcombeDiff, sampleRatio, wilson } from '../src/experiment/analytics';
import { EVENTS, FLAG_KEY } from '../src/experiment/constants';
import { EventLedger, memoryStorage } from '../src/experiment/ledger';
import type { ExperimentTrial } from '../src/experiment/records';
import { executeTrial, identityFor, runBatch, trialsToCsv, type ExperimentClient } from '../src/experiment/runner';
import { parseAssignment, type FlagLike } from '../src/experiment/variant';
import { generateScenario, simulate } from '../src/sim/index';
import { hashSeed } from '../src/sim/rng';

const enrolled = (value: string, variant?: string): FlagLike => ({
  enabled: true,
  value,
  variant,
  experiment: { id: 1, name: 'ZH-001', inExperiment: true },
});

/** Fake client emulating Flagsmith's deterministic per-identity bucketing (hash-based, NOT Math.random). */
function fakeClient(opts: { failFirst?: number; invalid?: boolean; notEnrolled?: boolean; flushFails?: boolean } = {}) {
  const calls: { event: string; identifier: string; value?: number }[] = [];
  let failures = opts.failFirst ?? 0;
  const client: ExperimentClient & { calls: typeof calls; flagCalls: string[] } = {
    calls,
    flagCalls: [],
    async getExperimentFlag(feature, identifier) {
      expect(feature).toBe(FLAG_KEY);
      client.flagCalls.push(identifier);
      if (failures > 0) {
        failures--;
        throw new Error('ECONNRESET');
      }
      if (opts.invalid) return enrolled('banana');
      const conservative = hashSeed('bucket', identifier) % 2 === 1;
      const f = conservative ? enrolled('conservative', 'conservative') : enrolled('aggressive', 'control');
      if (opts.notEnrolled) f.experiment = { id: 1, name: 'x', inExperiment: false };
      return f;
    },
    trackEvent(event, o) {
      calls.push({ event, identifier: o.identifier, value: o.value });
    },
    async flush() {
      if (opts.flushFails) throw new Error('events API down');
    },
  };
  return client;
}

const trialOpts = { runId: 'test-run', seed: 5, maxAssignmentAttempts: 3, retryBaseMs: 1, now: () => new Date('2026-11-27T00:00:00Z'), sleep: async () => {} };

describe('variant parsing', () => {
  it('maps control value and conservative variation', () => {
    expect(parseAssignment(enrolled('aggressive', 'control'))).toMatchObject({ ok: true, strategy: 'aggressive', inExperiment: true });
    expect(parseAssignment(enrolled('conservative', 'conservative'))).toMatchObject({ ok: true, strategy: 'conservative' });
  });
  it('rejects invalid, missing, default and inconsistent responses', () => {
    expect(parseAssignment(null)).toEqual({ ok: false, reason: 'flag_missing' });
    expect(parseAssignment(enrolled('banana'))).toMatchObject({ ok: false });
    expect(parseAssignment({ value: 'aggressive', isDefault: true })).toMatchObject({ ok: false, reason: 'flag_default_handler' });
    expect(parseAssignment(enrolled('aggressive', 'conservative'))).toMatchObject({ ok: false, reason: 'variant_value_mismatch' });
    expect(parseAssignment(enrolled('aggressive', 'mystery'))).toMatchObject({ ok: false });
  });
  it('reports not-enrolled identities', () => {
    expect(parseAssignment({ value: 'aggressive' })).toMatchObject({ ok: true, inExperiment: false });
  });
});

describe('event ledger (dedupe)', () => {
  it('allows each identity:event once and counts duplicates', () => {
    const l = new EventLedger();
    expect(l.claim('u1', 'e')).toBe(true);
    expect(l.claim('u1', 'e')).toBe(false);
    expect(l.claim('u2', 'e')).toBe(true);
    expect(l.duplicatesBlocked).toBe(1);
  });
  it('persists through its storage', () => {
    const store = memoryStorage();
    new EventLedger(store).claim('u1', 'e');
    expect(new EventLedger(store).has('u1', 'e')).toBe(true);
  });
});

describe('executeTrial', () => {
  it('generates the scenario independent of the variant and sends a success only for safe recoveries', async () => {
    const c = fakeClient();
    const ledger = new EventLedger();
    for (let i = 0; i < 40; i++) {
      const events: never[] = [];
      const t = await executeTrial(c, ledger, trialOpts, i, events);
      const sc = generateScenario(5, i);
      expect(t.scenarioType).toBe(sc.type);
      expect(t.trialStatus).toBe('completed');
      const expected = simulate(sc, t.assignedVariant!);
      expect(t.safeRecoveryUnder120Seconds).toBe(expected.safeRecoveryUnder120s);
      const mine = c.calls.filter((x) => x.identifier === identityFor('test-run', i));
      expect(mine.filter((x) => x.event === EVENTS.primary).length).toBe(expected.safeRecoveryUnder120s ? 1 : 0);
      expect(mine.filter((x) => x.event === EVENTS.completed).length).toBe(1);
    }
  });

  it('never re-sends events for the same identity (duplicate submissions)', async () => {
    const c = fakeClient();
    const ledger = new EventLedger();
    await executeTrial(c, ledger, trialOpts, 0, []);
    const before = c.calls.length;
    await executeTrial(c, ledger, trialOpts, 0, []);
    expect(c.calls.length).toBe(before);
    expect(ledger.duplicatesBlocked).toBeGreaterThan(0);
  });

  it('retries network interruptions then succeeds', async () => {
    const c = fakeClient({ failFirst: 2 });
    const t = await executeTrial(c, new EventLedger(), trialOpts, 0, []);
    expect(t.trialStatus).toBe('completed');
    expect(t.assignmentAttempts).toBe(3);
  });

  it('records integration failure after exhausting retries and sends nothing', async () => {
    const c = fakeClient({ failFirst: 99 });
    const t = await executeTrial(c, new EventLedger(), trialOpts, 0, []);
    expect(t.trialStatus).toBe('integration_failed');
    expect(t.exclusionReason).toMatch(/assignment_failed/);
    expect(c.calls).toHaveLength(0);
  });

  it('excludes invalid variants and unenrolled identities without events', async () => {
    for (const opts of [{ invalid: true }, { notEnrolled: true }]) {
      const c = fakeClient(opts);
      const t = await executeTrial(c, new EventLedger(), trialOpts, 0, []);
      expect(t.trialStatus).toBe('excluded');
      expect(c.calls).toHaveLength(0);
    }
  });
});

describe('runBatch', () => {
  it('validates inputs', async () => {
    const c = fakeClient();
    await expect(runBatch(c, new EventLedger(), { runId: 'ok-run', seed: 1, sampleSize: 0, kind: 'smoke', label: 'x' })).rejects.toThrow();
    await expect(runBatch(c, new EventLedger(), { runId: 'BAD RUN!', seed: 1, sampleSize: 5, kind: 'smoke', label: 'x' })).rejects.toThrow();
    await expect(runBatch(c, new EventLedger(), { runId: 'ok-run', seed: -1, sampleSize: 5, kind: 'smoke', label: 'x' })).rejects.toThrow();
  });

  it('completes all trials with unique identities and flushes', async () => {
    const c = fakeClient();
    const run = await runBatch(c, new EventLedger(), { runId: 'batch-1', seed: 3, sampleSize: 30, kind: 'smoke', label: 's', ratePerSecond: 20, sleep: async () => {} });
    expect(run.status).toBe('completed');
    expect(run.counts.completed).toBe(30);
    expect(new Set(run.trials.map((t) => t.anonymousIdentity)).size).toBe(30);
    expect(run.flushStatus).toBe('flushed');
    expect(run.integrationEvents.every((e) => e.deliveryStatus === 'flushed')).toBe(true);
  });

  it('supports cancellation and reports incomplete trials', async () => {
    const c = fakeClient();
    const ac = new AbortController();
    const run = await runBatch(c, new EventLedger(), {
      runId: 'batch-2', seed: 3, sampleSize: 50, kind: 'smoke', label: 's', concurrency: 1, signal: ac.signal, sleep: async () => {},
      onProgress: (done) => done === 5 && ac.abort(),
    });
    expect(run.status).toBe('cancelled');
    expect(run.trials.length).toBe(5);
    expect(run.counts.cancelled).toBe(45);
  });

  it('marks events failed when flush fails', async () => {
    const run = await runBatch(fakeClient({ flushFails: true }), new EventLedger(), { runId: 'batch-3', seed: 3, sampleSize: 5, kind: 'smoke', label: 's', sleep: async () => {} });
    expect(run.status).toBe('failed');
    expect(run.integrationEvents.some((e) => e.deliveryStatus === 'failed')).toBe(true);
  });
});

describe('analytics', () => {
  it('computes Wilson intervals and handles zero denominators', () => {
    expect(wilson(0, 0)).toBeNull();
    const w = wilson(50, 100)!;
    expect(w.low).toBeCloseTo(0.4038, 3);
    expect(w.high).toBeCloseTo(0.5962, 3);
    const z = wilson(0, 10)!;
    expect(z.low).toBe(0);
    expect(() => wilson(11, 10)).toThrow();
  });
  it('computes Newcombe difference intervals', () => {
    // Newcombe (1998) example: 56/70 vs 48/80 → 0.2, CI ≈ (0.0524, 0.3339)
    const d = newcombeDiff(56, 70, 48, 80)!;
    expect(d.low).toBeCloseTo(0.0524, 3);
    expect(d.high).toBeCloseTo(0.3339, 3);
    expect(newcombeDiff(0, 0, 1, 2)).toBeNull();
  });
  it('median works for odd/even/empty', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });

  const mk = (i: number, variant: 'aggressive' | 'conservative', safe: boolean, extra: Partial<ExperimentTrial> = {}): ExperimentTrial => ({
    trialId: `t${i}`, runId: 'r', anonymousIdentity: `t${i}`, assignedVariant: variant, variantKey: variant === 'aggressive' ? 'control' : 'conservative',
    inExperiment: true, scenarioType: 'database_outage', scenarioSeed: 1, scenarioIndex: i, severity: 'low', exposureStatus: 'recorded',
    trialStatus: 'completed', exclusionReason: null, recoveryStatus: 'recovered', recoveryDuration: 50, recoverySuccess: true,
    safeRecoveryUnder120Seconds: safe, secondaryFailureCount: 0, retryCount: 0, outcomeEventStatus: 'queued', assignmentAttempts: 1,
    completionTimestamp: null, ...extra,
  });

  it('reports no data and insufficient evidence honestly', () => {
    expect(compare([]).verdict.kind).toBe('no_data');
    const small = [mk(1, 'aggressive', true), mk(2, 'conservative', false)];
    const c = compare(small);
    expect(c.verdict.kind).toBe('insufficient');
    expect(c.absDiff).toBe(-1);
  });

  it('excludes non-completed / unenrolled trials from the denominator', () => {
    const trials = [mk(1, 'aggressive', true), mk(2, 'aggressive', false, { trialStatus: 'excluded' }), mk(3, 'aggressive', false, { inExperiment: false })];
    expect(compare(trials).control.exposed).toBe(1);
  });

  it('declares no difference when the CI spans zero and a difference when it does not', () => {
    const same = [...Array.from({ length: 60 }, (_, i) => mk(i, 'aggressive', i % 2 === 0)), ...Array.from({ length: 60 }, (_, i) => mk(100 + i, 'conservative', i % 2 === 0))];
    expect(compare(same).verdict.kind).toBe('no_difference');
    const diff = [...Array.from({ length: 100 }, (_, i) => mk(i, 'aggressive', i < 50)), ...Array.from({ length: 100 }, (_, i) => mk(200 + i, 'conservative', i < 90))];
    const v = compare(diff).verdict;
    expect(v.kind).toBe('difference');
    if (v.kind === 'difference') expect(v.favours).toBe('conservative');
  });

  it('relative lift is null when control rate is zero', () => {
    const t = [...Array.from({ length: 5 }, (_, i) => mk(i, 'aggressive', false)), mk(9, 'conservative', true)];
    expect(compare(t).relativeLift).toBeNull();
  });

  it('scenario breakdown and sample-ratio check', () => {
    const rows = byScenario([mk(1, 'aggressive', true)]);
    expect(rows.find((r) => r.scenario === 'database_outage')!.aggressive.n).toBe(1);
    expect(sampleRatio(0, 0).mismatch).toBe(false);
    expect(sampleRatio(250, 250).mismatch).toBe(false);
    expect(sampleRatio(400, 200).mismatch).toBe(true);
  });

  it('CSV export neutralises formula injection', () => {
    const csv = trialsToCsv([mk(1, 'aggressive', true, { exclusionReason: '=HYPERLINK("x")' })]);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
    expect(csv.split('\n')[0]).toContain('safeRecoveryUnder120Seconds');
  });
});
