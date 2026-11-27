import 'dotenv/config';

export function requireEnv(name: string, hint: string): string {
  const v = process.env[name]?.trim();
  if (!v) {
    console.error(`\n✖ Missing environment variable ${name}.\n  ${hint}\n  Copy .env.example to .env and fill it in.\n`);
    process.exit(2);
  }
  return v;
}

export function optionalEnv(name: string): string | undefined {
  const v = process.env[name]?.trim();
  return v ? v : undefined;
}

export function parseArgs(argv: string[]): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] as string;
    if (!a.startsWith('--')) continue;
    const key = a.slice(2);
    const nxt = argv[i + 1];
    if (nxt === undefined || nxt.startsWith('--')) out[key] = true;
    else {
      out[key] = nxt;
      i++;
    }
  }
  return out;
}

/** Redact anything that looks like a key before printing. */
export function redact(s: string): string {
  return s.replace(/(ser\.[A-Za-z0-9]{4})[A-Za-z0-9]+/g, '$1…').replace(/(Api-Key\s+)\S+/gi, '$1…');
}
