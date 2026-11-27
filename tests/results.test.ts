import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { summarizeSnapshot, type FlagsmithSnapshot } from '../src/data/officialData';
import { compare } from '../src/experiment/analytics';
import type { ExperimentRun } from '../src/experiment/records';

const snap = JSON.parse(readFileSync('data/flagsmith-results.json', 'utf8')) as FlagsmithSnapshot;
const run = JSON.parse(readFileSync('data/runs/r20261127064411-20261127.json', 'utf8')) as ExperimentRun;

describe('committed official snapshot', () => {
  it('parses the Flagsmith results payload', () => {
    const s = summarizeSnapshot(snap);
    expect(s).not.toBeNull();
    expect(s!.variants.map((v) => v.key).sort()).toEqual(['conservative', 'control']);
    expect(s!.inference?.variant).toBe('conservative');
    expect(s!.inference!.ciLow).toBeLessThan(s!.inference!.ciHigh);
  });

  it('reconciles exactly with the committed official run records', () => {
    const s = summarizeSnapshot(snap)!;
    const c = compare(run.trials);
    const ctl = s.variants.find((v) => v.key === 'control')!;
    const trt = s.variants.find((v) => v.key === 'conservative')!;
    expect([ctl.n, ctl.converted]).toEqual([c.control.exposed, c.control.safeSuccesses]);
    expect([trt.n, trt.converted]).toEqual([c.treatment.exposed, c.treatment.safeSuccesses]);
    expect(s.inference!.lift).toBeCloseTo(c.relativeLift!, 9);
  });

  it('official run followed the pre-registered plan', () => {
    expect(run.kind).toBe('official');
    expect(run.requestedSampleSize).toBe(500);
    expect(run.seed).toBe(20261127);
    expect(run.deviation).toBeNull();
    expect(run.gitDirty).toBe(false);
    expect(run.counts.completed + run.counts.excluded + run.counts.integrationFailed + run.counts.cancelled).toBe(500);
  });

  it('returns null for an unrecognised payload instead of guessing', () => {
    expect(summarizeSnapshot({ ...snap, results: { foo: 1 } })).toBeNull();
    expect(summarizeSnapshot(null)).toBeNull();
  });
});
