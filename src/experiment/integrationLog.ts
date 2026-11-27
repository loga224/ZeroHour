/** Tiny observable store for browser-side integration status + event log (Diagnostics page). */
export type ConnectionStatus = 'unconfigured' | 'connecting' | 'connected' | 'error';

export interface LogEntry {
  id: number;
  at: string;
  level: 'info' | 'success' | 'warn' | 'error';
  category: 'assignment' | 'exposure' | 'outcome' | 'dedupe' | 'flush' | 'config' | 'simulation';
  message: string;
}

export interface IntegrationState {
  status: ConnectionStatus;
  lastCheck: string | null;
  lastError: string | null;
  experimentSeen: { id: number; name: string } | null;
  exposures: number;
  outcomesQueued: number;
  flushes: number;
  flushFailures: number;
  duplicatesBlocked: number;
  log: LogEntry[];
}

let state: IntegrationState = {
  status: 'unconfigured',
  lastCheck: null,
  lastError: null,
  experimentSeen: null,
  exposures: 0,
  outcomesQueued: 0,
  flushes: 0,
  flushFailures: 0,
  duplicatesBlocked: 0,
  log: [],
};
const listeners = new Set<() => void>();
let seq = 0;

/** Strip control chars and cap length so arbitrary error text can't break the UI. */
export function sanitize(s: unknown, max = 240): string {
  // eslint-disable-next-line no-control-regex
  return String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, max);
}

export const integration = {
  get: () => state,
  subscribe(fn: () => void) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  update(patch: Partial<IntegrationState>) {
    state = { ...state, ...patch };
    listeners.forEach((l) => l());
  },
  bump(key: 'exposures' | 'outcomesQueued' | 'flushes' | 'flushFailures' | 'duplicatesBlocked') {
    integration.update({ [key]: state[key] + 1 } as Partial<IntegrationState>);
  },
  log(level: LogEntry['level'], category: LogEntry['category'], message: string) {
    const entry: LogEntry = { id: ++seq, at: new Date().toISOString(), level, category, message: sanitize(message) };
    integration.update({ log: [entry, ...state.log].slice(0, 200) });
  },
};
