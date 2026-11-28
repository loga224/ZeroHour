/**
 * Captures GENUINE screenshots of the Flagsmith dashboard using the developer's logged-in temporary
 * profile (see flagsmith-login.ts). Before every screenshot it masks e-mail addresses and anything
 * that looks like an API key or token, and it never opens SDK-key pages.
 *   $env:FS_PROFILE=…; $env:OUT_DIR=…\evidence; npx tsx scripts/video/capture-dashboard.ts <url> <file.png> [--full]
 * With no URL it prints the links visible on the current dashboard page (for navigation).
 */
import 'dotenv/config';
import { chromium, type Page } from 'playwright-core';
import { join } from 'node:path';

const profile = process.env.FS_PROFILE;
const out = process.env.OUT_DIR ?? '.';
const [rawUrl, file, ...rest] = process.argv.slice(2);
// {OFFICIAL}/{DEMO} are replaced with the client-side environment keys from .env, so keys never appear in logs.
const url = rawUrl
  ?.replace('{OFFICIAL}', process.env.FLAGSMITH_OFFICIAL_ENVIRONMENT_KEY?.trim() ?? '')
  .replace('{DEMO}', process.env.FLAGSMITH_DEMO_ENVIRONMENT_KEY?.trim() ?? '');
if (!profile) {
  console.error('Set FS_PROFILE');
  process.exit(2);
}

async function mask(page: Page) {
  await page.evaluate(() => {
    const email = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
    const keyish = /\b(?:ser\.)?[A-Za-z0-9]{20,}\b/g;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n: Node | null;
    while ((n = walker.nextNode())) {
      const t = n.nodeValue ?? '';
      if (email.test(t) || keyish.test(t)) n.nodeValue = t.replace(email, '[email hidden]').replace(keyish, '[key hidden]');
    }
    for (const el of Array.from(document.querySelectorAll('input'))) {
      const v = (el as HTMLInputElement).value;
      if (email.test(v) || keyish.test(v)) (el as HTMLInputElement).value = '[hidden]';
    }
    // Avatar / account initials areas commonly show the user name; blur them.
    for (const el of Array.from(document.querySelectorAll('[class*="avatar" i],[class*="Avatar"],[data-test*="account" i]')))
      (el as HTMLElement).style.filter = 'blur(8px)';
  });
}

const ctx = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 });
const page = ctx.pages()[0] ?? (await ctx.newPage());
try {
  await page.goto(url ?? 'https://app.flagsmith.com/', { waitUntil: 'networkidle', timeout: 60000 });
  await page.waitForTimeout(2500);
  if (/sdk-keys|api-keys|account\/|tokens/i.test(page.url())) throw new Error('Refusing to capture a credentials page');
  console.log('URL path:', new URL(page.url()).pathname.replace(/[A-Za-z0-9]{20,}/g, '<key>'));
  if (!file) {
    const links = await page.$$eval('a[href]', (as) => as.map((a) => `${(a.textContent ?? '').trim().slice(0, 40)} -> ${(a as HTMLAnchorElement).pathname}`));
    console.log([...new Set(links)].map((l) => l.replace(/[A-Za-z0-9]{20,}/g, '<key>')).join('\n'));
  } else {
    await mask(page);
    await page.screenshot({ path: join(out, file), fullPage: rest.includes('--full') });
    console.log('saved', file);
  }
} finally {
  await ctx.close();
}
