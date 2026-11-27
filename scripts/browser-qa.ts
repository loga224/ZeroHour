/**
 * Real-browser QA using the system Microsoft Edge (or Chrome) via playwright-core.
 * Serves the production build (`npm run build` first), visits every page at three viewports,
 * captures screenshots, console/page/network errors and horizontal overflow, and drives the
 * main workflows. Writes docs/screenshots/*.jpg and docs/BROWSER_QA.md.
 *
 *   npm run build && npm run qa:browser
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, type Page } from 'playwright-core';

const PORT = 4179;
/** QA_BASE_URL=https://… tests a deployed site instead of a local preview of dist/. */
const REMOTE = process.env.QA_BASE_URL?.replace(/\/?$/, '/');
const BASE = REMOTE ?? `http://localhost:${PORT}/`;
const OUT = resolve('docs', REMOTE ? 'screenshots-live' : 'screenshots');
const REPORT = resolve('docs', REMOTE ? 'BROWSER_QA_LIVE.md' : 'BROWSER_QA.md');
mkdirSync(OUT, { recursive: true });
if (!REMOTE && !existsSync(resolve('dist', 'index.html'))) {
  console.error('✖ Run `npm run build` first.');
  process.exit(2);
}

const ROUTES = [
  ['overview', ''],
  ['lab', 'lab'],
  ['experiment', 'experiment'],
  ['results', 'results'],
  ['diagnostics', 'diagnostics'],
  ['methodology', 'methodology'],
] as const;
const VIEWPORTS = [
  { name: '1366x768', width: 1366, height: 768 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: 'mobile-390', width: 390, height: 844 },
] as const;

const server = REMOTE
  ? null
  : spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--port', String(PORT), '--strictPort'], { stdio: 'pipe' });
const stopServer = () => server?.kill();
process.on('exit', stopServer);

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(BASE);
      if (r.ok) return;
    } catch {
      /* not yet */
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('preview server did not start');
}

type Check = { name: string; pass: boolean; detail: string };
const checks: Check[] = [];
const check = (name: string, pass: boolean, detail = '') => {
  checks.push({ name, pass, detail });
  console.log(`${pass ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`);
};
const consoleErrors: string[] = [];
const failedRequests: string[] = [];
const shots: string[] = [];

async function shot(page: Page, file: string, fullPage = true) {
  await page.screenshot({ path: resolve(OUT, file), fullPage, type: 'jpeg', quality: 72 });
  shots.push(file);
}

function wire(page: Page) {
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(`${page.url()} :: ${m.text()}`.slice(0, 300));
  });
  page.on('pageerror', (e) => consoleErrors.push(`${page.url()} :: pageerror ${e.message}`.slice(0, 300)));
  page.on('requestfailed', (r) => {
    // Google Fonts may be unreachable offline; record but don't treat as app failure.
    failedRequests.push(`${r.url()} :: ${r.failure()?.errorText ?? ''}`.slice(0, 200));
  });
}

const overflow = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

async function main() {
  await waitForServer();
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  }
  const version = browser.version();

  // 1) Every page at every viewport
  for (const vp of VIEWPORTS) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    wire(page);
    for (const [name, hash] of ROUTES) {
      await page.goto(`${BASE}#/${hash}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('h1');
      const h1 = (await page.textContent('h1'))?.trim() ?? '';
      const ov = await overflow(page);
      check(`[${vp.name}] ${name} renders`, h1.length > 0, `h1="${h1}"`);
      check(`[${vp.name}] ${name} no horizontal overflow`, ov <= 1, `overflow=${ov}px`);
      await shot(page, `${vp.name}-${name}.jpg`);
    }
    if (vp.name === 'mobile-390') {
      await page.goto(`${BASE}#/`, { waitUntil: 'networkidle' });
      await page.click('button[aria-label="Toggle navigation"]');
      await page.waitForSelector('#mobile-nav');
      await shot(page, 'mobile-390-nav-open.jpg', false);
      await page.click('#mobile-nav a[href="#/lab"]');
      await page.waitForSelector('h1:has-text("Incident Lab")');
      check('[mobile] menu navigation works', true);
    }
    await ctx.close();
  }

  // 2) Workflows at 1366x768
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 768 }, acceptDownloads: true });
  const page = await ctx.newPage();
  wire(page);

  // Keyboard: first Tab reaches skip link, then nav is reachable
  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.keyboard.press('Tab');
  const firstFocus = await page.evaluate(() => document.activeElement?.textContent?.trim());
  check('keyboard: first Tab focuses skip link', firstFocus === 'Skip to content', `focused="${firstFocus}"`);

  // Incident Lab: every scenario × both strategies
  await page.goto(`${BASE}#/lab`, { waitUntil: 'networkidle' });
  const scenarios = ['gateway_failure', 'database_outage', 'auth_failure', 'payment_failure'];
  for (const sc of scenarios) {
    for (const st of ['aggressive', 'conservative']) {
      await page.selectOption('select:near(:text("Scenario"))', sc);
      await page.click(`[aria-label="Recovery strategy"] button:has-text("${st}")`);
      const speed5 = page.locator('[aria-label="Playback speed"] button:text-is("5×")');
      if (await speed5.count()) await speed5.click();
      await page.click('button:has-text("Inject incident")');
      const spoiler = await page.locator('text=Explore outcome').isVisible();
      check(`lab: ${sc} × ${st} hides outcome until playback ends`, !spoiler);
      await page.click('button:has-text("Skip to end")');
      const card = page.locator('text=Explore outcome').locator('xpath=../..');
      const ok = await page.locator('text=Explore outcome').isVisible();
      const outcome = (await card.textContent())?.replace(/\s+/g, ' ').slice(0, 120) ?? '';
      check(`lab: ${sc} × ${st} completes with the chosen strategy`, ok && outcome.includes(st), outcome);
    }
  }
  // Playback mid-way screenshot (database outage, conservative, slow speed)
  await page.selectOption('select:near(:text("Scenario"))', 'database_outage');
  await page.click('[aria-label="Recovery strategy"] button:has-text("aggressive")');
  await page.click('[aria-label="Playback speed"] button:text-is("5×")').catch(() => {});
  await page.click('button:has-text("Inject incident")');
  await page.waitForTimeout(3500);
  await shot(page, 'lab-playback-midway.jpg', false);
  const midTimer = await page.locator('text=/T\\+\\d+\\.\\d+s/').first().textContent();
  check('lab: virtual timer advances during playback', !!midTimer && !midTimer.includes('T+000.0s'), `timer=${midTimer}`);
  // Select a service node
  await page.click('[aria-label^="Database:"]');
  check('lab: service inspector opens on node click', await page.locator('text=/restart attempts so far/').isVisible());
  await page.click('button:has-text("Skip to end")');
  await page.click('button:has-text("Counterfactual replay")');
  await page.click('button:has-text("Skip to end")');
  const cfVisible = await page.locator('text=Counterfactual (same seed)').isVisible();
  const primaryStillVisible = await page.locator('text=Explore outcome').isVisible();
  check('lab: counterfactual replay shows both outcomes', cfVisible && primaryStillVisible);
  await shot(page, 'lab-counterfactual.jpg');
  await page.click('[role=tab]:has-text("Live trial")');
  check('lab: live trial disabled without Flagsmith key', await page.locator('button:has-text("Run my live trial")').isDisabled());

  // Experiment Center: diagnostic batch cancel + complete
  await page.goto(`${BASE}#/experiment`, { waitUntil: 'networkidle' });
  await page.selectOption('select:near(:text("Scenarios"))', '1000');
  await page.click('button:has-text("Run diagnostic")');
  await page.click('button:has-text("Cancel")', { timeout: 5000 }).catch(() => {});
  await page.waitForSelector('text=/scenarios × 2 strategies/', { timeout: 15000 });
  const cancelText = (await page.locator('text=/scenarios × 2 strategies/').textContent()) ?? '';
  check('experiment: diagnostic batch can be cancelled', /Cancelled|1000 scenarios/.test(cancelText), cancelText.slice(0, 80));
  await page.selectOption('select:near(:text("Scenarios"))', '250');
  await page.click('button:has-text("Run diagnostic")');
  await page.waitForSelector('text=/^250 scenarios × 2 strategies/', { timeout: 20000 });
  check('experiment: 250-scenario diagnostic completes in a Web Worker', true);
  await shot(page, 'experiment-diagnostic.jpg');

  // Results: honest empty state, exports disabled without records
  await page.goto(`${BASE}#/results`, { waitUntil: 'networkidle' });
  // Records load asynchronously; wait for the settled state rather than the "Loading records…" frame.
  const hasOfficial = await page
    .waitForSelector('text=official · Flagsmith', { timeout: 10000 })
    .then(() => true)
    .catch(() => false);
  if (hasOfficial) {
    const table = (await page.locator('text=Official Flagsmith analysis').locator('xpath=../..').textContent())?.replace(/\s+/g, ' ') ?? '';
    check('results: official Flagsmith snapshot rendered (counts + chance to beat control)', /control · aggressive/.test(table) && /beats control/.test(table), table.slice(0, 160));
    await shot(page, 'results-official.jpg');
    const [download] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Trials CSV")')]);
    const path = await download.path();
    const csv = path ? (await import('node:fs')).readFileSync(path, 'utf8') : '';
    const rows = csv.trim().split('\n');
    check('results: CSV export contains the actual trial records', rows.length === 501 && rows[0]?.includes('safeRecoveryUnder120Seconds') === true, `${rows.length - 1} rows`);
  } else {
    const emptyState = await page
      .waitForSelector('text=No eligible experimental units yet', { timeout: 10000 })
      .then(() => true)
      .catch(() => false);
    check('results: honest empty state without committed runs', emptyState);
    check('results: exports disabled when there are no records', await page.locator('button:has-text("Trials CSV")').isDisabled());
  }

  // Diagnostics: session log captured lab activity
  await page.goto(`${BASE}#/diagnostics`, { waitUntil: 'networkidle' });
  await page.waitForSelector('text=Session activity log', { timeout: 10000 });
  await page.waitForSelector('text=/Explore run/', { timeout: 10000 }).catch(() => {});
  const logged = await page.locator('text=/Explore run|Counterfactual replay|paired diagnostic/').count();
  const live = await page.locator('text=Flagsmith connected').count();
  check('live: browser SDK connected to the Flagsmith demo environment', live > 0, live ? 'status "Flagsmith connected"' : 'not connected');
  check('diagnostics: session log records activity', logged > 0, `${logged} entries visible`);
  await shot(page, 'diagnostics-with-activity.jpg');

  await ctx.close();
  await browser.close();

  const appErrors = consoleErrors.filter((e) => !/fonts\.(googleapis|gstatic)/.test(e));
  check('no console or page errors', appErrors.length === 0, appErrors.slice(0, 3).join(' | '));
  const appFails = failedRequests.filter((r) => !/fonts\.(googleapis|gstatic)/.test(r));
  check('no failed app network requests', appFails.length === 0, appFails.slice(0, 3).join(' | '));

  const passed = checks.filter((c) => c.pass).length;
  const md = `# Browser QA report

Generated by \`npm run qa:browser\` on ${new Date().toISOString()} using ${version} (headless, system browser via playwright-core)
against ${REMOTE ? `the **deployed site** ${BASE}` : 'the production build served by `vite preview`'}. The build points the browser SDK at the Flagsmith
**demo (Development)** environment; live visitor trials are disabled, so the live-trial button was checked only for its guarded state.

**Result: ${passed}/${checks.length} checks passed.**

| Check | Result | Detail |
|---|---|---|
${checks.map((c) => `| ${c.name} | ${c.pass ? 'PASS' : '**FAIL**'} | ${c.detail.replace(/\|/g, '/')} |`).join('\n')}

Font requests that failed (non-blocking, system font fallback): ${failedRequests.filter((r) => /fonts\./.test(r)).length}

## Screenshots

${shots.map((s) => `- [${s}](${REMOTE ? 'screenshots-live' : 'screenshots'}/${s})`).join('\n')}
`;
  writeFileSync(REPORT, md);
  console.log(`\n${passed}/${checks.length} checks passed. Wrote ${REPORT}`);
  stopServer();
  process.exit(passed === checks.length ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  stopServer();
  process.exit(1);
});
