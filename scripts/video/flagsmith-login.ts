/**
 * Opens a VISIBLE Chrome window on a temporary, isolated browser profile so the developer can log in
 * to the Flagsmith dashboard themselves. No password is ever handled by this script. It waits
 * until the dashboard is reached, then closes; the session stays in the temporary profile so
 * capture-dashboard.ts can take genuine screenshots. Delete the profile afterwards.
 *   $env:FS_PROFILE="…\fs-profile"; npx tsx scripts/video/flagsmith-login.ts
 */
import { chromium } from 'playwright-core';

const profile = process.env.FS_PROFILE;
if (!profile) {
  console.error('Set FS_PROFILE to a temporary directory');
  process.exit(2);
}
const ctx = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: false, viewport: { width: 1600, height: 950 } });
const page = ctx.pages()[0] ?? (await ctx.newPage());
await page.goto('https://app.flagsmith.com/login');
console.log('Waiting for you to log in to Flagsmith in the Chrome window (up to 15 minutes)…');
const deadline = Date.now() + 15 * 60_000;
while (Date.now() < deadline) {
  const url = page.url();
  if (/app\.flagsmith\.com\/(organisation|project|projects)/.test(url)) {
    console.log('Logged in — dashboard reached.');
    await page.waitForTimeout(3000);
    await ctx.close();
    process.exit(0);
  }
  await page.waitForTimeout(2000);
}
console.log('Timed out waiting for login.');
await ctx.close();
process.exit(1);
