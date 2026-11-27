/**
 * Model sanity sweep (NOT the experiment). Runs both strategies on the same scenarios
 * (paired, counterfactual) to check the model isn't trivially one-sided before the
 * parameters are frozen. No Flagsmith calls; output is diagnostic only.
 *
 *   npm run calibrate -- --n 4000 --seed 7
 */
import { CONFIG_VERSION, SCENARIO_TYPES, STRATEGIES, generateScenario, simulate, type TrialResult } from '../src/sim/index.ts';

const args = process.argv.slice(2);
const arg = (name: string, def: number) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? Number(args[i + 1]) : def;
};
const n = arg('n', 4000);
const seed = arg('seed', 7);

type Agg = { n: number; safe: number; ok: number; sec: number; dur: number[]; retries: number };
const empty = (): Agg => ({ n: 0, safe: 0, ok: 0, sec: 0, dur: [], retries: 0 });
const table = new Map<string, Agg>();
const add = (key: string, r: TrialResult) => {
  const a = table.get(key) ?? empty();
  a.n++;
  if (r.safeRecoveryUnder120s) a.safe++;
  if (r.recoverySuccess) {
    a.ok++;
    a.dur.push(r.durationSeconds);
  }
  if (r.secondaryFailureCount > 0) a.sec++;
  a.retries += r.retryCount;
  table.set(key, a);
};

const t0 = performance.now();
for (let i = 0; i < n; i++) {
  const sc = generateScenario(seed, i);
  for (const st of STRATEGIES) {
    const r = simulate(sc, st);
    add(`${st} | ALL`, r);
    add(`${st} | ${sc.type}`, r);
    add(`${st} | ${sc.type}/${sc.severity}`, r);
  }
}
const ms = performance.now() - t0;

const pct = (x: number, d: number) => (d ? `${((100 * x) / d).toFixed(1)}%` : '—').padStart(7);
const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};
console.log(`ZeroHour calibration ${CONFIG_VERSION}  n=${n} scenarios x 2 strategies  (${ms.toFixed(0)} ms)\n`);
console.log('key'.padEnd(44), '   n', ' safe<120', ' success', ' 2ndFail', ' medianT', ' retries/trial');
const keys = [...table.keys()].sort((a, b) => {
  const [sa, ka] = a.split(' | ');
  const [sb, kb] = b.split(' | ');
  return (ka as string).localeCompare(kb as string) || (sa as string).localeCompare(sb as string);
});
for (const k of keys) {
  const a = table.get(k) as Agg;
  console.log(
    k.padEnd(44),
    String(a.n).padStart(4),
    pct(a.safe, a.n),
    ' ',
    pct(a.ok, a.n),
    pct(a.sec, a.n),
    median(a.dur).toFixed(1).padStart(8),
    (a.retries / a.n).toFixed(2).padStart(8),
  );
}
void SCENARIO_TYPES;
