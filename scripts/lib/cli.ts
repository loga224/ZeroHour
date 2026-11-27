import { spawnSync } from 'node:child_process';
import { redact } from './env.ts';

/**
 * Thin wrapper over the official Flagsmith CLI (v2, devDependency @flagsmith/cli).
 * Admin credentials come from `flagsmith login` — never stored in this repo.
 * `environmentKey` is passed explicitly so a script can never act on the wrong environment.
 */
export function cli(args: string[], opts: { environmentKey?: string; input?: unknown } = {}): { ok: boolean; status: number; json: unknown; text: string } {
  const full = [...args, ...(opts.environmentKey ? ['-e', opts.environmentKey] : [])];
  for (const a of full) if (!/^[\w.:/=@,{}"-]+$/.test(a)) throw new Error(`Unsafe CLI argument: ${a}`);
  const r = spawnSync('npx', ['--no-install', 'flagsmith', ...full], {
    shell: process.platform === 'win32',
    encoding: 'utf8',
    input: opts.input === undefined ? undefined : JSON.stringify(opts.input),
    timeout: 60_000,
  });
  const text = `${r.stdout ?? ''}${r.stderr ? `\n${r.stderr}` : ''}`.trim();
  let json: unknown = null;
  try {
    json = JSON.parse((r.stdout ?? '').trim());
  } catch {
    /* not JSON */
  }
  return { ok: r.status === 0, status: r.status ?? -1, json, text: redact(text) };
}

export function api(environmentKey: string, method: 'GET' | 'POST' | 'PATCH', path: string, body?: unknown) {
  const args = ['api', path, '-X', method, '--json'];
  if (body !== undefined) args.push('--input', '-');
  return cli(args, { environmentKey, input: body });
}

/** Depth-first search for the first object matching a predicate. */
export function findDeep(v: unknown, pred: (o: Record<string, unknown>) => boolean): Record<string, unknown> | null {
  if (v && typeof v === 'object') {
    if (!Array.isArray(v) && pred(v as Record<string, unknown>)) return v as Record<string, unknown>;
    for (const x of Array.isArray(v) ? v : Object.values(v)) {
      const f = findDeep(x, pred);
      if (f) return f;
    }
  }
  return null;
}

export function listOf(v: unknown): Record<string, unknown>[] {
  if (Array.isArray(v)) return v as Record<string, unknown>[];
  if (v && typeof v === 'object' && Array.isArray((v as { results?: unknown }).results))
    return (v as { results: Record<string, unknown>[] }).results;
  return [];
}
