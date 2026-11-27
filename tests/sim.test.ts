import { describe, expect, it } from 'vitest';
import { VirtualClock } from '../src/sim/engine';
import { recoveryLevels, validateGraph } from '../src/sim/graph';
import {
  MAX_RESTARTS_PER_SERVICE,
  RECOVERY_OBJECTIVE_SECONDS,
  SCENARIO_TYPES,
  STRATEGIES,
  evaluateOutcome,
  generateScenario,
  simulate,
  type Scenario,
} from '../src/sim/index';

describe('scenario generation', () => {
  it('is deterministic for the same seed and index', () => {
    expect(generateScenario(42, 7)).toEqual(generateScenario(42, 7));
  });
  it('differs across indices and seeds', () => {
    expect(generateScenario(42, 7)).not.toEqual(generateScenario(42, 8));
    expect(generateScenario(42, 7)).not.toEqual(generateScenario(43, 7));
  });
  it('covers all four scenario types in a modest sample', () => {
    const types = new Set(Array.from({ length: 200 }, (_, i) => generateScenario(1, i).type));
    expect([...types].sort()).toEqual([...SCENARIO_TYPES].sort());
  });
  it('has no variant input — signature takes only seed/index/overrides', () => {
    expect(generateScenario.length).toBeLessThanOrEqual(3);
  });
  it('marks the primary service failed for each type', () => {
    const primary = { gateway_failure: 'gateway', database_outage: 'database', auth_failure: 'auth', payment_failure: 'payment' } as const;
    for (const type of SCENARIO_TYPES) {
      const sc = generateScenario(5, 0, { type });
      expect(sc.initial[primary[type]]).toBe('failed');
    }
  });
});

describe('dependency graph', () => {
  it('is acyclic with known nodes', () => {
    expect(() => validateGraph()).not.toThrow();
  });
  it('detects cycles and missing dependencies', () => {
    expect(() => validateGraph({ a: ['b'], b: ['a'] })).toThrow(/cycle/);
    expect(() => validateGraph({ a: ['zzz'] })).toThrow(/Unknown/);
  });
  it('orders foundational services first', () => {
    const levels = recoveryLevels({ gateway: 'degraded', auth: 'degraded', payment: 'degraded', database: 'failed', cache: 'ok' });
    expect(levels).toEqual([['database'], ['auth', 'payment'], ['gateway']]);
  });
});

describe('virtual clock', () => {
  it('runs events in time order, FIFO on ties, without real waiting', () => {
    const c = new VirtualClock();
    const seen: string[] = [];
    c.schedule(5, () => seen.push('b'));
    c.schedule(1, () => seen.push('a'));
    c.schedule(5, () => seen.push('c'));
    c.schedule(0, () => c.schedule(10, () => seen.push('d')));
    while (c.step());
    expect(seen).toEqual(['a', 'b', 'c', 'd']);
    expect(c.time).toBe(10);
  });
  it('rejects invalid delays', () => {
    expect(() => new VirtualClock().schedule(-1, () => {})).toThrow();
    expect(() => new VirtualClock().schedule(NaN, () => {})).toThrow();
  });
});

describe('outcome evaluation (primary metric)', () => {
  const ok = { allServicesRestored: true, healthChecksPassed: true, unresolvedSecondaryFailures: 0 };
  it('counts exactly 120 s as a success (inclusive)', () => {
    expect(evaluateOutcome({ ...ok, durationSeconds: RECOVERY_OBJECTIVE_SECONDS }).safeRecoveryUnder120s).toBe(true);
  });
  it('fails above 120 s but still counts as overall recovery', () => {
    const r = evaluateOutcome({ ...ok, durationSeconds: 120.01 });
    expect(r.safeRecoveryUnder120s).toBe(false);
    expect(r.recoverySuccess).toBe(true);
  });
  it('fails with unresolved secondary failures, failed health checks, or unrestored services', () => {
    expect(evaluateOutcome({ ...ok, unresolvedSecondaryFailures: 1, durationSeconds: 10 }).safeRecoveryUnder120s).toBe(false);
    expect(evaluateOutcome({ ...ok, healthChecksPassed: false, durationSeconds: 10 }).safeRecoveryUnder120s).toBe(false);
    expect(evaluateOutcome({ ...ok, allServicesRestored: false, durationSeconds: 10 }).safeRecoveryUnder120s).toBe(false);
  });
});

describe('recovery strategies', () => {
  const sample = Array.from({ length: 300 }, (_, i) => generateScenario(99, i));

  it('are reproducible', () => {
    for (const sc of sample.slice(0, 20)) for (const st of STRATEGIES) expect(simulate(sc, st)).toEqual(simulate(sc, st));
  });

  it('produce consistent result invariants', () => {
    for (const sc of sample) {
      for (const st of STRATEGIES) {
        const r = simulate(sc, st);
        expect(r.durationSeconds).toBeGreaterThan(0);
        if (r.recoverySuccess) {
          expect(r.status).toBe('recovered');
          expect(r.allServicesRestored && r.healthChecksPassed).toBe(true);
        }
        if (r.safeRecoveryUnder120s) expect(r.durationSeconds).toBeLessThanOrEqual(120);
        expect(r.unresolvedSecondaryFailures).toBeLessThanOrEqual(r.secondaryFailureCount);
        const ts = r.timeline.map((e) => e.t);
        expect([...ts].sort((a, b) => a - b)).toEqual(ts);
        for (const a of r.actions) if (a.virtualEndTime !== null) expect(a.virtualEndTime).toBeGreaterThanOrEqual(a.virtualStartTime);
        const restarts = r.actions.filter((a) => a.actionType === 'restart');
        for (const s of new Set(restarts.map((a) => a.serviceId)))
          expect(restarts.filter((a) => a.serviceId === s).length).toBeLessThanOrEqual(MAX_RESTARTS_PER_SERVICE);
      }
    }
  });

  it('aggressive runs restarts concurrently; conservative never starts a dependent before its dependencies are restored', () => {
    const sc = generateScenario(3, 0, { type: 'database_outage', severity: 'low' });
    const noReplica: Scenario = { ...sc, replicaAvailable: false };
    const ag = simulate(noReplica, 'aggressive');
    const firstWave = ag.actions.filter((a) => a.actionType === 'restart' && a.attempt === 0);
    expect(new Set(firstWave.map((a) => a.virtualStartTime)).size).toBe(1);
    expect(firstWave.length).toBe(4);

    for (const s of sample) {
      const r = simulate(s, 'conservative');
      for (const a of r.actions) {
        if (a.serviceId !== 'system' && (a.actionType === 'restart' || a.actionType === 'reconnect'))
          expect(a.dependencyStatus).toBe('ready');
      }
    }
  });

  it('neither strategy is always successful nor always faster', () => {
    const results = sample.map((sc) => ({ a: simulate(sc, 'aggressive'), c: simulate(sc, 'conservative') }));
    expect(results.some((r) => !r.a.safeRecoveryUnder120s)).toBe(true);
    expect(results.some((r) => !r.c.safeRecoveryUnder120s)).toBe(true);
    const both = results.filter((r) => r.a.recoverySuccess && r.c.recoverySuccess);
    expect(both.some((r) => r.a.durationSeconds < r.c.durationSeconds)).toBe(true);
    expect(both.some((r) => r.c.durationSeconds < r.a.durationSeconds)).toBe(true);
  });

  it('detects premature-activation secondary failures in aggressive mode', () => {
    const hit = sample.map((sc) => simulate(sc, 'aggressive')).find((r) => r.timeline.some((e) => e.kind === 'secondary'));
    expect(hit).toBeDefined();
    expect(hit!.secondaryFailureCount).toBeGreaterThan(0);
  });

  it('escalates when restart attempts are exhausted', () => {
    const sc = generateScenario(1, 1, { type: 'payment_failure', severity: 'low' });
    const doomed: Scenario = {
      ...sc,
      restartFailP: 1,
    };
    const r = simulate(doomed, 'conservative');
    expect(r.status).toBe('escalated');
    expect(r.recoverySuccess).toBe(false);
    expect(r.retryCount).toBe(MAX_RESTARTS_PER_SERVICE - 1);
  });
});
