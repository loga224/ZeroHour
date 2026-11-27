const KEY = 'zh.identity.v1';

function randomId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/**
 * Stable anonymous identity for this browser (one visitor = one experimental unit).
 * Contains no personal data. Falls back to a session-only id when storage is blocked.
 */
let sessionFallback: string | null = null;
export function getVisitorIdentity(): { id: string; persisted: boolean } {
  try {
    const existing = localStorage.getItem(KEY);
    if (existing && /^zh-web-[a-f0-9-]{16,40}$/.test(existing)) return { id: existing, persisted: true };
    const id = `zh-web-${randomId()}`;
    localStorage.setItem(KEY, id);
    return { id, persisted: true };
  } catch {
    sessionFallback ??= `zh-web-${randomId()}`;
    return { id: sessionFallback, persisted: false };
  }
}
