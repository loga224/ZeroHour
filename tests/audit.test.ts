import { afterEach, describe, expect, it } from 'vitest';
import { resolveCohort } from '../scripts/lib/cohort';
import { EventLedger } from '../src/experiment/ledger';
import { clampOption, runBatch, type ExperimentClient } from '../src/experiment/runner';
import { parseAssignment } from '../src/experiment/variant';
import { STRATEGIES, generateScenario, simulate } from '../src/sim/index';

const okClient = (): ExperimentClient & { flagCalls: string[] } => {
  const c = {
    flagCalls: [] as string[],
    async getExperimentFlag(_f: string, id: string) {
      c.flagCalls.push(id);
      return { enabled: true, value: 'aggressive', variant: 'control', experiment: { id: 1, name: 'x', inExperiment: true } };
    },
    trackEvent() {},
    async flush() {},
  };
  return c;
};
const base = { seed: 1, kind: 'smoke' as const, label: 's', sleep: async () => {} };

describe('audit: assignment edge cases', () => {
  it('excludes a disabled flag instead of running a strategy', () => {
    expect(parseAssignment({ enabled: false, value: 'aggressive', variant: 'control' })).toEqual({ ok: false, reason: 'flag_disabled' });
  });
});

describe('audit: runner input validation and resume', () => {
  it('NaN / absurd concurrency or rate never yields zero workers', async () => {
    expect(clampOption(NaN, 1, 10, 4)).toBe(4);
    expect(clampOption(undefined, 1, 10, 4)).toBe(4);
    expect(clampOption(999, 1, 10, 4)).toBe(10);
    const run = await runBatch(okClient(), new EventLedger(), { ...base, runId: 'nan-run', sampleSize: 6, concurrency: NaN, ratePerSecond: NaN });
    expect(run.counts.completed).toBe(6);
  });

  it('resume runs only the remaining indices with the same identities', async () => {
    const c = okClient();
    const run = await runBatch(c, new EventLedger(), { ...base, runId: 'resume-run', sampleSize: 10, indices: [7, 8, 9] });
    expect(run.trials.map((t) => t.scenarioIndex)).toEqual([7, 8, 9]);
    expect(c.flagCalls).toEqual(['zh001-resume-run-0007', 'zh001-resume-run-0008', 'zh001-resume-run-0009']);
    expect(run.counts.cancelled).toBe(0);
  });

  it('rejects invalid resume indices', async () => {
    await expect(runBatch(okClient(), new EventLedger(), { ...base, runId: 'bad-idx', sampleSize: 5, indices: [5] })).rejects.toThrow();
    await expect(runBatch(okClient(), new EventLedger(), { ...base, runId: 'bad-idx', sampleSize: 5, indices: [1, 1] })).rejects.toThrow();
  });

  it('SDK-logged delivery errors make the run failed and events unconfirmed (flush never throws)', async () => {
    const run = await runBatch(okClient(), new EventLedger(), {
      ...base,
      runId: 'sdk-err',
      sampleSize: 3,
      sdkErrors: () => [{ level: 'error', message: 'Flagsmith events API refused the environment key with status 401' }],
    });
    expect(run.flushStatus).toBe('flush_errors');
    expect(run.status).toBe('failed');
    expect(run.integrationEvents.every((e) => e.deliveryStatus === 'unconfirmed')).toBe(true);
    expect(run.sdkLog?.[0]?.message).toMatch(/401/);
  });
});

describe('audit: simulation integrity', () => {
  it('no trial ever ends in the fallback "timeout" state (event queue never drains early)', () => {
    for (let i = 0; i < 1500; i++) {
      const sc = generateScenario(4242, i);
      for (const st of STRATEGIES) expect(simulate(sc, st).status).not.toBe('timeout');
    }
  });

  it('handles extreme seeds deterministically with finite durations', () => {
    for (const seed of [0, 1, 2 ** 31, Number.MAX_SAFE_INTEGER]) {
      const sc = generateScenario(seed, 0);
      expect(generateScenario(seed, 0)).toEqual(sc);
      for (const st of STRATEGIES) expect(Number.isFinite(simulate(sc, st).durationSeconds)).toBe(true);
    }
  });

  it('both strategies receive the identical scenario object (shared environment)', () => {
    const sc = generateScenario(9, 3);
    const frozen = JSON.stringify(sc);
    simulate(sc, 'aggressive');
    simulate(sc, 'conservative');
    expect(JSON.stringify(sc)).toBe(frozen); // simulation never mutates the shared scenario
  });
});

describe('audit: cohort isolation guards', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });
  it('refuses identical official/demo environments and a public site pointed at the official environment', () => {
    process.env.FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY = 'OFFKEY';
    process.env.FLAGSMITH_DEMO_ENVIRONMENT_KEY = 'OFFKEY';
    expect(resolveCohort('official')).toHaveProperty('error');
    process.env.FLAGSMITH_DEMO_ENVIRONMENT_KEY = 'DEMOKEY';
    process.env.VITE_FLAGSMITH_ENVIRONMENT_KEY = 'OFFKEY';
    expect(resolveCohort('official')).toHaveProperty('error');
    process.env.VITE_FLAGSMITH_ENVIRONMENT_KEY = 'DEMOKEY';
    process.env.FLAGSMITH_OFFICIAL_SERVER_KEY = 'ser.abc';
    expect(resolveCohort('official')).toEqual({ cohort: 'official', environmentKey: 'OFFKEY', sdkKey: 'ser.abc' });
  });
  it('reports a missing key clearly', () => {
    delete process.env.FLAGSMITH_DEMO_ENVIRONMENT_KEY;
    expect(resolveCohort('demo')).toHaveProperty('error');
  });
});
