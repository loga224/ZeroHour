/**
 * Idempotency ledger for experiment events.
 *
 * Key = `${identity}:${eventName}`. One experimental unit (identity) may emit each
 * event at most once, so repeated runs / retries / replays can never inflate the sample
 * or double-count a conversion. Storage is pluggable (memory, localStorage, JSON file).
 */
export interface LedgerStorage {
  load(): string[];
  save(keys: string[]): void;
}

export class EventLedger {
  private keys: Set<string>;
  private duplicates = 0;
  constructor(private readonly storage: LedgerStorage = memoryStorage()) {
    this.keys = new Set(storage.load());
  }
  static key(identity: string, event: string): string {
    return `${identity}:${event}`;
  }
  has(identity: string, event: string): boolean {
    return this.keys.has(EventLedger.key(identity, event));
  }
  /** Returns true if newly recorded (caller may send), false if a duplicate (caller must not send). */
  claim(identity: string, event: string): boolean {
    const k = EventLedger.key(identity, event);
    if (this.keys.has(k)) {
      this.duplicates++;
      return false;
    }
    this.keys.add(k);
    this.storage.save([...this.keys]);
    return true;
  }
  get size(): number {
    return this.keys.size;
  }
  get duplicatesBlocked(): number {
    return this.duplicates;
  }
}

export function memoryStorage(initial: string[] = []): LedgerStorage {
  let data = [...initial];
  return {
    load: () => data,
    save: (k) => {
      data = k;
    },
  };
}

export function localStorageLedger(storageKey: string): LedgerStorage {
  return {
    load: () => {
      try {
        const raw = globalThis.localStorage?.getItem(storageKey);
        const parsed: unknown = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
      } catch {
        return [];
      }
    },
    save: (keys) => {
      try {
        globalThis.localStorage?.setItem(storageKey, JSON.stringify(keys));
      } catch {
        /* storage unavailable — in-memory dedupe still applies for this session */
      }
    },
  };
}
