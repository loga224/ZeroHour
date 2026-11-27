/// <reference lib="webworker" />
import { generateScenario, simulate } from '../sim/index';
import { STRATEGIES, type ScenarioType, type Strategy } from '../sim/types';

export type WorkerRequest = { type: 'start'; seed: number; n: number } | { type: 'cancel' };

export interface PairedCell {
  n: number;
  safe: number;
  secondary: number;
  durSum: number;
  ok: number;
}
export type PairedSummary = Record<Strategy, PairedCell> & { byScenario: Record<string, Record<Strategy, PairedCell>> };

export type WorkerResponse =
  | { type: 'progress'; done: number; total: number }
  | { type: 'done'; summary: PairedSummary; done: number; total: number; cancelled: boolean; ms: number };

let cancelled = false;
const cell = (): PairedCell => ({ n: 0, safe: 0, secondary: 0, durSum: 0, ok: 0 });

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const msg = e.data;
  if (msg.type === 'cancel') {
    cancelled = true;
    return;
  }
  cancelled = false;
  const n = Math.max(1, Math.min(5000, Math.floor(msg.n)));
  const seed = Math.max(0, Math.floor(msg.seed));
  const summary = { aggressive: cell(), conservative: cell(), byScenario: {} } as PairedSummary;
  const t0 = performance.now();
  let i = 0;
  const chunk = () => {
    const stop = Math.min(n, i + 100);
    for (; i < stop; i++) {
      if (cancelled) break;
      const sc = generateScenario(seed, i);
      const row = (summary.byScenario[sc.type as ScenarioType] ??= { aggressive: cell(), conservative: cell() });
      for (const st of STRATEGIES) {
        const r = simulate(sc, st);
        for (const c of [summary[st], row[st]]) {
          c.n++;
          if (r.safeRecoveryUnder120s) c.safe++;
          if (r.secondaryFailureCount > 0) c.secondary++;
          if (r.recoverySuccess) {
            c.ok++;
            c.durSum += r.durationSeconds;
          }
        }
      }
    }
    if (cancelled || i >= n) {
      self.postMessage({ type: 'done', summary, done: i, total: n, cancelled, ms: performance.now() - t0 } satisfies WorkerResponse);
      return;
    }
    self.postMessage({ type: 'progress', done: i, total: n } satisfies WorkerResponse);
    setTimeout(chunk, 0); // yield so a cancel message can be processed
  };
  chunk();
};
