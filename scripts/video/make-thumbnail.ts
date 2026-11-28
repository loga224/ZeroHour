/**
 * 1280×720 thumbnail: ZeroHour branding + a GENUINE screenshot of the live site's official results.
 *   $env:SHOT=…\live-results-official.jpg; $env:OUT=…\ZeroHour_Thumbnail.png; npx tsx scripts/video/make-thumbnail.ts
 */
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';

const shot = process.env.SHOT ?? '';
const out = process.env.OUT ?? 'ZeroHour_Thumbnail.png';
const img = `data:image/jpeg;base64,${readFileSync(shot).toString('base64')}`;
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
html,body{margin:0;width:1280px;height:720px;overflow:hidden;background:#090E17;font-family:Inter,'Segoe UI',sans-serif;color:#F1F5F9}
.shot{position:absolute;right:-60px;top:70px;width:760px;height:560px;border-radius:14px;border:2px solid #263347;
  background:url(${img}) 62% 86%/1450px auto no-repeat;box-shadow:0 30px 80px rgba(0,0,0,.6);transform:perspective(1400px) rotateY(-9deg)}
.fade{position:absolute;inset:0;background:linear-gradient(90deg,#090E17 38%,rgba(9,14,23,.55) 62%,rgba(9,14,23,0) 85%)}
.l{position:absolute;left:64px;top:70px;width:640px}
.logo{display:flex;align-items:center;gap:18px}
h1{font-size:104px;line-height:1;margin:28px 0 6px;letter-spacing:-.03em;font-weight:800}
.sub{font-size:34px;color:#94A3B8;font-weight:600}
.stat{margin-top:46px;display:flex;gap:18px}
.card{padding:16px 22px;border-radius:12px;background:#151F2E;border:1px solid #263347}
.k{font:600 16px Inter,'Segoe UI';color:#94A3B8;letter-spacing:.06em;text-transform:uppercase}
.v{font-size:52px;font-weight:800;margin-top:4px}
.a{color:#E6A23C}.c{color:#38BDF8}
.foot{position:absolute;left:64px;bottom:52px;font:600 26px Inter,'Segoe UI';color:#CBD5E1}
.foot b{color:#38BDF8}
</style></head><body>
<div class="shot"></div><div class="fade"></div>
<div class="l">
 <div class="logo"><svg viewBox="0 0 32 32" width="76" height="76"><rect width="32" height="32" rx="7" fill="#151F2E" stroke="#263347"/><circle cx="16" cy="16" r="9" fill="none" stroke="#38BDF8" stroke-width="2.5"/><path d="M16 9v7l4.5 3" fill="none" stroke="#F1F5F9" stroke-width="2.5" stroke-linecap="round"/></svg>
 <div class="sub" style="font-size:28px">Incident Recovery Intelligence</div></div>
 <h1>ZEROHOUR</h1>
 <div class="sub">Aggressive vs conservative recovery — a real A/B test</div>
 <div class="stat">
  <div class="card"><div class="k">Aggressive</div><div class="v a">76.5%</div></div>
  <div class="card"><div class="k">Conservative</div><div class="v c">93.6%</div></div>
 </div>
</div>
<div class="foot"><b>500</b> pre-registered trials · safe recovery ≤120 s · built with Flagsmith</div>
</body></html>`;

const b = await chromium.launch({ channel: 'chrome', headless: true });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
await p.setContent(html, { waitUntil: 'load' });
await p.screenshot({ path: out });
await b.close();
console.log('saved', out);
