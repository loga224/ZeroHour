import { SERVICE_IDS, type Condition, type ServiceId } from './types';

/** Directed dependency graph: service -> services it depends on. */
export const DEPENDENCIES: Record<ServiceId, readonly ServiceId[]> = {
  gateway: ['auth', 'payment'],
  auth: ['database', 'cache'],
  payment: ['database'],
  database: [],
  cache: [],
};

export const SERVICE_LABELS: Record<ServiceId, string> = {
  gateway: 'API Gateway',
  auth: 'Authentication',
  payment: 'Payment',
  database: 'Database',
  cache: 'Cache',
};

export function dependentsOf(id: ServiceId): ServiceId[] {
  return SERVICE_IDS.filter((s) => DEPENDENCIES[s].includes(id));
}

/** Throws if the graph has an unknown node or a cycle. */
export function validateGraph(deps: Record<string, readonly string[]> = DEPENDENCIES): void {
  const nodes = new Set(Object.keys(deps));
  for (const [n, ds] of Object.entries(deps)) {
    for (const d of ds) if (!nodes.has(d)) throw new Error(`Unknown dependency ${d} of ${n}`);
  }
  const visiting = new Set<string>();
  const done = new Set<string>();
  const visit = (n: string) => {
    if (done.has(n)) return;
    if (visiting.has(n)) throw new Error(`Dependency cycle at ${n}`);
    visiting.add(n);
    for (const d of deps[n] ?? []) visit(d);
    visiting.delete(n);
    done.add(n);
  };
  for (const n of nodes) visit(n);
}

/**
 * Dependency-aware recovery levels for the affected services.
 * Level of s = 0 if no affected dependency, else 1 + max(level of affected deps).
 */
export function recoveryLevels(initial: Record<ServiceId, Condition>): ServiceId[][] {
  const affected = SERVICE_IDS.filter((s) => initial[s] !== 'ok');
  const memo = new Map<ServiceId, number>();
  const level = (s: ServiceId): number => {
    const cached = memo.get(s);
    if (cached !== undefined) return cached;
    const deps = DEPENDENCIES[s].filter((d) => initial[d] !== 'ok');
    const l = deps.length === 0 ? 0 : 1 + Math.max(...deps.map(level));
    memo.set(s, l);
    return l;
  };
  const levels: ServiceId[][] = [];
  for (const s of affected) {
    const l = level(s);
    (levels[l] ??= []).push(s);
  }
  return levels.filter((g) => g && g.length > 0);
}
