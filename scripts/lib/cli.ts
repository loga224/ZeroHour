import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { redact } from './env.ts';

/**
 * Resolve the native CLI binary exactly as @flagsmith/cli's own launcher does, and run it
 * WITHOUT a shell (npx.cmd/npx.ps1 shims hang or are blocked on some Windows setups).
 */
function cliBinary(): string {
  const map: Record<string, [string, string]> = {
    win32_x64: ['@flagsmith/cli_windows_amd64', 'flagsmith.exe'],
    win32_arm64: ['@flagsmith/cli_windows_arm64', 'flagsmith.exe'],
    darwin_x64: ['@flagsmith/cli_darwin_amd64', 'flagsmith'],
    darwin_arm64: ['@flagsmith/cli_darwin_arm64', 'flagsmith'],
    linux_x64: ['@flagsmith/cli_linux_amd64', 'flagsmith'],
    linux_arm64: ['@flagsmith/cli_linux_arm64', 'flagsmith'],
  };
  const def = map[`${process.platform}_${process.arch}`];
  if (!def) throw new Error(`Unsupported platform for the Flagsmith CLI: ${process.platform}_${process.arch}`);
  const req = createRequire(import.meta.url);
  return join(dirname(req.resolve(`${def[0]}/package.json`)), def[1]);
}

/**
 * Thin wrapper over the official Flagsmith CLI (v2, devDependency @flagsmith/cli).
 * Admin credentials come from `flagsmith login` — never stored in this repo.
 * `environmentKey` is passed explicitly so a script can never act on the wrong environment.
 */
export function cli(args: string[], opts: { environmentKey?: string; input?: unknown } = {}): { ok: boolean; status: number; json: unknown; text: string } {
  const full = [...args, ...(opts.environmentKey ? ['-e', opts.environmentKey] : [])];
  for (const a of full) if (!/^[\w.:/=@,{}"-]+$/.test(a)) throw new Error(`Unsafe CLI argument: ${a}`);
  const r = spawnSync(cliBinary(), [...full, '--no-input'], {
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
