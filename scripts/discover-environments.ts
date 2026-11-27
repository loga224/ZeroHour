/**
 * Discovery: lists the project's environments and checks which .env keys match them.
 * Never prints a full key — only names, ids, lengths and match booleans.
 *   npx tsx scripts/discover-environments.ts
 *   npx tsx scripts/discover-environments.ts --fill-env
 *     fills ONLY EMPTY public client-side keys in .env: Development → FLAGSMITH_DEMO_ENVIRONMENT_KEY
 *     and VITE_FLAGSMITH_ENVIRONMENT_KEY; Production → FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { cli, listOf } from './lib/cli.ts';
import { optionalEnv } from './lib/env.ts';

const fill = process.argv.includes('--fill-env');
const found: Record<string, string> = {};

const projects = cli(['project', 'list', '--json']);
if (!projects.ok) {
  console.error('✖ project list failed:', projects.text.slice(0, 300));
  process.exit(1);
}
const off = optionalEnv('FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY');
const demo = optionalEnv('FLAGSMITH_DEMO_ENVIRONMENT_KEY');
const web = optionalEnv('VITE_FLAGSMITH_ENVIRONMENT_KEY');
for (const p of listOf(projects.json)) {
  console.log(`project id=${String(p.id)} name=${String(p.name)}`);
  const envs = cli(['environment', 'list', '--project', String(p.id), '--json']);
  if (!envs.ok) {
    console.log('  environment list failed:', envs.text.slice(0, 300));
    continue;
  }
  for (const e of listOf(envs.json)) {
    const key = String(e.api_key ?? e.apiKey ?? e.key ?? '');
    if (/^[A-Za-z0-9]{10,40}$/.test(key)) found[String(e.name)] = key;
    console.log(
      `  env id=${String(e.id)} name=${String(e.name)} clientKeyLen=${key.length} = OFFICIAL:${key === off} DEMO:${key === demo} WEBSITE:${key === web}`,
    );
  }
}

if (fill) {
  const targets: [string, string | undefined][] = [
    ['FLAGSMITH_DEMO_ENVIRONMENT_KEY', found.Development],
    ['VITE_FLAGSMITH_ENVIRONMENT_KEY', found.Development],
    ['FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY', found.Production],
  ];
  let text = readFileSync('.env', 'utf8');
  for (const [name, value] of targets) {
    if (!value) {
      console.log(`  ${name}: environment not found, left unchanged`);
      continue;
    }
    const re = new RegExp(`^(${name}\\s*=)[ \\t]*$`, 'm');
    if (re.test(text)) {
      text = text.replace(re, `$1${value}`);
      console.log(`  ${name}: filled (len=${value.length})`);
    } else console.log(`  ${name}: already set or absent — left unchanged`);
  }
  writeFileSync('.env', text);
}
