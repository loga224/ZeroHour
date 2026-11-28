/**
 * Builds the ZeroHour demo video from REAL screen recordings of the deployed site.
 *
 *   $env:SITE_URL="https://…"; $env:GITHUB_URL="https://github.com/…";
 *   $env:FFMPEG_PATH="D:\zerohour-media-tools\node_modules\ffmpeg-static\ffmpeg.exe";
 *   $env:OUT_DIR="D:\hackathon\submission-assets"; npx tsx scripts/video/make-demo-video.ts
 *
 * Pipeline (low memory): Windows SAPI text-to-speech → WAV per scene; Playwright (system Chrome)
 * records each scene at 1920×1080 with burned-in captions and a visible cursor; FFmpeg trims,
 * muxes audio and encodes H.264/AAC; scenes are concatenated. Also writes an SRT, a silent cut,
 * a thumbnail and the narration script. Output stays outside git (submission-assets is ignored).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { SCENES, type SceneText } from './scenes.ts';

const SITE = (process.env.SITE_URL ?? '').replace(/\/$/, '');
const GITHUB = process.env.GITHUB_URL ?? '';
const FFMPEG = process.env.FFMPEG_PATH ?? '';
const OUT = resolve(process.env.OUT_DIR ?? 'submission-assets');
const VOICE = process.env.TTS_VOICE ?? 'Microsoft Zira Desktop';
if (!SITE || !FFMPEG || !existsSync(FFMPEG)) {
  console.error('Set SITE_URL and FFMPEG_PATH (existing ffmpeg.exe).');
  process.exit(2);
}
const WORK = join(OUT, '_work');
mkdirSync(WORK, { recursive: true });
const W = 1920;
const H = 1080;
const PAD = 0.9; // seconds of breathing room after each narration

// ---------- 1. Text-to-speech ----------
function tts(text: string, wav: string) {
  const ps1 = join(WORK, 'tts.ps1');
  writeFileSync(
    ps1,
    `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('${VOICE}')
$s.Rate = 1
$s.SetOutputToWaveFile('${wav}')
$s.Speak([IO.File]::ReadAllText('${wav}.txt'))
$s.Dispose()`,
  );
  writeFileSync(`${wav}.txt`, text);
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps1], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`TTS failed: ${r.stderr}`);
}
function wavSeconds(wav: string): number {
  const b = readFileSync(wav);
  const byteRate = b.readUInt32LE(28);
  // find "data" chunk
  let off = 12;
  while (off < b.length - 8) {
    const id = b.toString('ascii', off, off + 4);
    const size = b.readUInt32LE(off + 4);
    if (id === 'data') return size / byteRate;
    off += 8 + size;
  }
  return (b.length - 44) / byteRate;
}

// ---------- 2. Captions ----------
type Cue = { start: number; end: number; text: string };
function cuesFor(text: string, duration: number): Cue[] {
  // Split into short sentence/phrase chunks; time proportional to characters.
  const parts = text
    .split(/(?<=[.?!:])\s+/)
    .flatMap((s) => (s.length > 110 ? s.split(/(?<=,)\s+/) : [s]))
    .filter(Boolean);
  const total = parts.reduce((a, p) => a + p.length, 0);
  let t = 0;
  return parts.map((p) => {
    const d = (p.length / total) * duration;
    const cue = { start: t, end: t + d, text: p };
    t += d;
    return cue;
  });
}
const srtTime = (s: number) => {
  const ms = Math.round(s * 1000);
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const sec = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};

// ---------- 3. In-page overlay (captions, chip, cursor, highlight, annotation) ----------
const OVERLAY = `
(() => {
  const ready = () => {
    if (document.getElementById('zh-cap')) return;
    const st = document.createElement('style');
    st.textContent = \`
      #main{padding-bottom:300px!important}
      #zh-cap{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);max-width:1400px;padding:14px 26px;border-radius:10px;
        background:rgba(9,14,23,.88);border:1px solid #263347;color:#F1F5F9;font:500 30px/1.35 Inter,Segoe UI,sans-serif;text-align:center;z-index:2147483646;opacity:0;transition:opacity .25s}
      #zh-chip{position:fixed;right:28px;top:22px;padding:8px 14px;border-radius:999px;background:rgba(56,189,248,.12);border:1px solid rgba(56,189,248,.5);
        color:#7DD3FC;font:600 18px Inter,Segoe UI,sans-serif;z-index:2147483646;letter-spacing:.02em}
      #zh-cursor{position:fixed;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(241,245,249,.9);box-shadow:0 0 0 4px rgba(56,189,248,.45);
        z-index:2147483647;pointer-events:none;transition:left .45s ease,top .45s ease,transform .15s}
      .zh-hl{outline:4px solid #38BDF8!important;outline-offset:6px!important;border-radius:10px;box-shadow:0 0 0 12px rgba(56,189,248,.18)!important;transition:outline-color .3s}
      #zh-note{position:fixed;right:28px;top:76px;max-width:560px;padding:16px 20px;border-radius:10px;background:#101827;border:1px solid #38BDF8;color:#F1F5F9;
        font:500 22px/1.4 Inter,Segoe UI,sans-serif;z-index:2147483646;box-shadow:0 10px 30px rgba(0,0,0,.4)}
      #zh-note small{display:block;margin-top:6px;color:#94A3B8;font-size:15px}
    \`;
    document.head.appendChild(st);
    const cap = document.createElement('div'); cap.id='zh-cap'; document.body.appendChild(cap);
    const cur = document.createElement('div'); cur.id='zh-cursor'; cur.style.left='60%'; cur.style.top='55%'; document.body.appendChild(cur);
    document.addEventListener('mousemove', e => { cur.style.left=e.clientX+'px'; cur.style.top=e.clientY+'px'; }, true);
    document.addEventListener('mousedown', () => { cur.style.transform='scale(.7)'; setTimeout(()=>cur.style.transform='',160); }, true);
  };
  window.__zhChip = (t) => { ready(); let c=document.getElementById('zh-chip'); if(!c){c=document.createElement('div');c.id='zh-chip';document.body.appendChild(c);} c.textContent=t; };
  window.__zhCaptions = (cues) => { ready(); const cap=document.getElementById('zh-cap');
    cues.forEach(c => { setTimeout(()=>{cap.textContent=c.text;cap.style.opacity='1';}, c.start*1000); });
    const last = cues[cues.length-1]; if (last) setTimeout(()=>{cap.style.opacity='0';}, last.end*1000+300); };
  window.__zhHighlight = (sel, ms) => { const el=document.querySelector(sel); if(!el) return false; el.classList.add('zh-hl'); setTimeout(()=>el.classList.remove('zh-hl'), ms||2500); return true; };
  window.__zhNote = (html, ms) => { ready(); let n=document.getElementById('zh-note'); if(!n){n=document.createElement('div');n.id='zh-note';document.body.appendChild(n);} n.innerHTML=html; n.style.display='block'; if(ms) setTimeout(()=>{n.style.display='none'}, ms); };
  if (document.readyState !== 'loading') ready(); else document.addEventListener('DOMContentLoaded', ready);
})();`;

// ---------- 4. Title / closing cards (rendered HTML, recorded like any page) ----------
const LOGO = `<svg viewBox="0 0 32 32" width="150" height="150"><rect width="32" height="32" rx="7" fill="#151F2E" stroke="#263347"/><circle cx="16" cy="16" r="9" fill="none" stroke="#38BDF8" stroke-width="2.5"/><path d="M16 9v7l4.5 3" fill="none" stroke="#F1F5F9" stroke-width="2.5" stroke-linecap="round"/></svg>`;
const card = (body: string) => `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;height:100%;background:radial-gradient(1200px 700px at 50% 35%,#101827,#090E17);color:#F1F5F9;font-family:Inter,'Segoe UI',sans-serif}
  .wrap{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;gap:22px}
  h1{font-size:96px;margin:0;letter-spacing:-.02em} .tag{font-size:44px;color:#38BDF8;font-weight:600}
  .sub{font-size:30px;color:#94A3B8;max-width:1300px;line-height:1.4} .row{font:500 30px 'JetBrains Mono',Consolas,monospace;color:#E2E8F0}
  .pill{display:inline-block;padding:10px 22px;border:1px solid #263347;border-radius:999px;font-size:24px;color:#94A3B8}
  .fine{position:fixed;bottom:26px;width:100%;text-align:center;font-size:18px;color:#64748B}
</style></head><body><div class="wrap">${body}</div><div class="fine">Simulation environment — no real infrastructure. Narration: synthetic text-to-speech voice.</div></body></html>`;
const INTRO = card(`${LOGO}<h1>ZeroHour</h1><div class="tag">Recover faster. Prove it's safer.</div>
  <div class="sub">Experimental incident recovery intelligence — an A/B test of recovery strategies, powered by Flagsmith Experimentation.</div>
  <div class="pill">Flagsmith Toggle Wars · Track 01 — Test Something Real</div>`);
const CLOSING = card(`${LOGO}<h1>ZeroHour</h1><div class="tag">Recover faster. Prove it's safer.</div>
  <div class="row">${GITHUB || ''}</div><div class="row">${SITE}</div>
  <div class="pill">Track 01 — Test Something Real · Built with Flagsmith</div>`);

// ---------- 5. Scene actions ----------
type Ctx = { page: Page; at: (s: number) => Promise<void> };
const go = async (page: Page, hash: string) => {
  await page.goto(`${SITE}/#/${hash}`, { waitUntil: 'networkidle' });
  await page.waitForSelector('h1');
};
const moveTo = async (page: Page, selector: string) => {
  const box = await page.locator(selector).first().boundingBox();
  if (box) await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
};
const clickSel = async (page: Page, selector: string) => {
  await moveTo(page, selector);
  await page.waitForTimeout(350);
  await page.locator(selector).first().click();
};
const smoothScrollTo = (page: Page, selector: string, block: 'start' | 'center' = 'start') =>
  page
    .locator(selector)
    .first()
    .evaluate((el, b) => el.scrollIntoView({ behavior: 'smooth', block: b as ScrollLogicalPosition }), block)
    .catch(() => {});
const hl = (page: Page, selector: string, ms: number) =>
  page
    .locator(selector)
    .first()
    .evaluate((el, d) => {
      el.classList.add('zh-hl');
      setTimeout(() => el.classList.remove('zh-hl'), d);
    }, ms)
    .catch(() => {});
const headingCard = (text: string) => `section:has(h2:text-is("${text}"))`;

const ACTIONS: Record<string, { prepare: (p: Page) => Promise<void>; run: (c: Ctx) => Promise<void> }> = {
  '1-intro': { prepare: async (p) => p.setContent(INTRO, { waitUntil: 'load' }), run: async () => {} },
  '8-closing': { prepare: async (p) => p.setContent(CLOSING, { waitUntil: 'load' }), run: async () => {} },
  '2-overview': {
    prepare: (p) => go(p, ''),
    run: async ({ page, at }) => {
      await at(1.5);
      await hl(page, 'ol[aria-label="How ZeroHour works"]', 3500);
      await at(5.5);
      await smoothScrollTo(page, headingCard('Simulated infrastructure'), 'center');
      await at(7);
      await hl(page, 'svg[aria-label="Service dependency graph"]', 4500);
      for (const s of ['API Gateway', 'Authentication', 'Payment', 'Database', 'Cache']) {
        await moveTo(page, `[aria-label^="${s}:"]`);
        await page.waitForTimeout(500);
      }
      await at(13.5);
      await hl(page, 'section:has(h2:text-is("Experiment status"))', 5000);
      await moveTo(page, 'section:has(h2:text-is("Experiment status")) dl');
    },
  },
  '3-incident': {
    prepare: (p) => go(p, 'lab'),
    run: async ({ page, at }) => {
      await page.waitForSelector('text=/Variant/');
      await at(0.8);
      await hl(page, 'section:has(h2:text-is("Your Flagsmith assignment"))', 4500);
      await moveTo(page, 'section:has(h2:text-is("Your Flagsmith assignment")) dl');
      await at(5.5);
      await page.selectOption('select:near(:text("Scenario"))', 'database_outage');
      await page.selectOption('select:near(:text("Severity"))', 'high');
      await page.fill('input[aria-label="Scenario seed"]', '1337');
      await clickSel(page, '[aria-label="Recovery strategy"] button:has-text("aggressive")');
      await at(8);
      await clickSel(page, 'button:has-text("Inject incident")');
      await page.locator('[aria-label="Playback speed"] button:text-is("5×")').click();
      await moveTo(page, 'svg[aria-label="Service dependency graph"]');
      await at(16);
      await clickSel(page, '[aria-label^="Authentication:"]');
    },
  },
  '4-counterfactual': {
    prepare: async (p) => {
      await go(p, 'lab');
      await p.selectOption('select:near(:text("Scenario"))', 'database_outage');
      await p.selectOption('select:near(:text("Severity"))', 'high');
      await p.fill('input[aria-label="Scenario seed"]', '1337');
      await p.locator('[aria-label="Recovery strategy"] button:has-text("aggressive")').click();
      await p.locator('button:has-text("Inject incident")').click();
      await p.locator('button:has-text("Skip to end")').click();
      await p.locator('text=Explore outcome').waitFor();
      await p.locator('[aria-label="Playback speed"] button:text-is("15×")').click();
      await smoothScrollTo(p, 'section:has(h2:text-is("Outcome & counterfactual"))', 'center');
      await p.waitForTimeout(800);
    },
    run: async ({ page, at }) => {
      await at(1);
      await clickSel(page, 'button:has-text("Counterfactual replay")');
      await smoothScrollTo(page, 'svg[aria-label="Service dependency graph"]', 'center');
      await at(11);
      await smoothScrollTo(page, 'section:has(h2:text-is("Outcome & counterfactual"))', 'center');
      await hl(page, 'section:has(h2:text-is("Outcome & counterfactual"))', 6000);
      await moveTo(page, 'text=Counterfactual (same seed)');
    },
  },
  '5-evidence': {
    prepare: async (p) => {
      await go(p, 'results');
      await p.waitForSelector('text=official · Flagsmith', { timeout: 15000 });
    },
    run: async ({ page, at }) => {
      await at(1);
      await hl(page, 'main .grid.gap-4.md\\:grid-cols-2', 5000);
      await moveTo(page, 'text=192/251 units');
      await at(9);
      await smoothScrollTo(page, 'section:has(h2:text-is("Official Flagsmith analysis"))', 'center');
      await at(10.5);
      await hl(page, 'section:has(h2:text-is("Official Flagsmith analysis"))', 14000);
      await moveTo(page, 'text=control · aggressive');
      await at(19);
      await moveTo(page, 'text=/Chance conservative beats control/');
      await at(26);
      await page.evaluate(() =>
        (window as unknown as { __zhNote: (h: string, ms: number) => void }).__zhNote(
          '<b>1,608 events sent = 1,608 received</b><br>Flagsmith exposures 251 / 249 and conversions 192 / 233 match local trial records exactly.<small>Source: docs/RESULTS.md reconciliation · experiment #1017</small>',
          12000,
        ),
      );
    },
  },
  '6-tradeoff': {
    prepare: async (p) => {
      await go(p, 'results');
      await p.waitForSelector('text=official · Flagsmith', { timeout: 15000 });
      await p
        .locator('section:has(h2:text-is("Recovery time distribution (successful recoveries)"))')
        .first()
        .evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await p.waitForTimeout(600);
    },
    run: async ({ page, at }) => {
      await at(1);
      await hl(page, 'section:has(h2:text-is("Recovery time distribution (successful recoveries)"))', 6500);
      await moveTo(page, 'section:has(h2:text-is("Recovery time distribution (successful recoveries)")) svg');
      await at(8);
      await smoothScrollTo(page, 'text=Guardrail: trials with a secondary failure', 'center');
      await at(9.5);
      await moveTo(page, 'text=Guardrail: trials with a secondary failure');
    },
  },
  '7-credibility': {
    prepare: (p) => go(p, 'methodology'),
    run: async ({ page, at }) => {
      await at(1);
      await smoothScrollTo(page, 'section:has(h2:text-is("Integrity safeguards"))', 'center');
      await at(2.5);
      await hl(page, 'section:has(h2:text-is("Integrity safeguards"))', 8000);
      await at(11);
      await smoothScrollTo(page, 'section:has(h2:text-is("Assumptions & limitations"))', 'center');
      await at(12.5);
      await hl(page, 'section:has(h2:text-is("Assumptions & limitations"))', 9000);
    },
  },
};

// ---------- 6. Record one scene ----------
async function recordScene(browser: Browser, s: SceneText, duration: number, cues: Cue[]): Promise<{ webm: string; offset: number }> {
  const dir = join(WORK, `rec-${s.id}`);
  rmSync(dir, { recursive: true, force: true });
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, recordVideo: { dir, size: { width: W, height: H } }, deviceScaleFactor: 1 });
  await ctx.addInitScript(OVERLAY);
  const t0 = Date.now();
  const page = await ctx.newPage();
  const act = ACTIONS[s.id];
  if (!act) throw new Error(`No actions for ${s.id}`);
  await act.prepare(page);
  await page.evaluate(OVERLAY);
  if (!s.id.startsWith('1-') && !s.id.startsWith('8-')) await page.evaluate((t) => (window as unknown as { __zhChip: (t: string) => void }).__zhChip(t), s.chip);
  await page.waitForTimeout(300);
  const start = Date.now();
  await page.evaluate((c) => (window as unknown as { __zhCaptions: (c: Cue[]) => void }).__zhCaptions(c), cues);
  const at = async (sec: number) => {
    const wait = start + sec * 1000 - Date.now();
    if (wait > 0) await page.waitForTimeout(wait);
  };
  await act.run({ page, at });
  await at(duration + 0.3);
  await ctx.close();
  const webm = readdirSync(dir).find((f) => f.endsWith('.webm'));
  if (!webm) throw new Error(`No recording for ${s.id}`);
  return { webm: join(dir, webm), offset: (start - t0) / 1000 };
}

const ff = (args: string[]) => execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['ignore', 'inherit', 'inherit'] });

async function main() {
  const only = process.argv.slice(2);
  // TTS + timings
  const plan = SCENES.map((s) => {
    const wav = join(WORK, `${s.id}.wav`);
    if (!existsSync(wav) || process.env.REDO_TTS) tts(s.narration, wav);
    const speech = wavSeconds(wav);
    const duration = speech + PAD;
    return { s, wav, speech, duration, cues: cuesFor(s.narration, speech) };
  });
  const total = plan.reduce((a, p) => a + p.duration, 0);
  console.log(`Narration total ${total.toFixed(1)} s across ${plan.length} scenes`);

  let browser: Browser;
  try {
    browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--disable-gpu'] });
  } catch {
    browser = await chromium.launch({ channel: 'chrome', headless: true });
  }
  const segs: string[] = [];
  for (const p of plan) {
    const seg = join(WORK, `${p.s.id}.mp4`);
    segs.push(seg);
    if (only.length && !only.includes(p.s.id)) continue;
    console.log(`▶ recording ${p.s.id} (${p.duration.toFixed(1)} s)`);
    const { webm, offset } = await recordScene(browser, p.s, p.duration, p.cues);
    const d = p.duration.toFixed(3);
    const fadeOut = (p.duration - 0.35).toFixed(3);
    ff([
      '-ss', offset.toFixed(3), '-i', webm, '-i', p.wav,
      '-t', d,
      '-vf', `fps=30,scale=${W}:${H}:flags=lanczos,format=yuv420p,fade=t=in:st=0:d=0.35,fade=t=out:st=${fadeOut}:d=0.35`,
      '-af', `apad,afade=t=out:st=${fadeOut}:d=0.35,aresample=48000`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-profile:v', 'high', '-r', '30',
      '-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-movflags', '+faststart', seg,
    ]);
  }
  await browser.close();
  if (only.length) {
    console.log(`Recorded only: ${only.join(', ')} (no final assembly)`);
    return;
  }

  // Concatenate
  const list = join(WORK, 'concat.txt');
  writeFileSync(list, segs.map((s) => `file '${s.replace(/\\/g, '/')}'`).join('\n'));
  const final = join(OUT, 'ZeroHour_Demo_Final.mp4');
  ff(['-f', 'concat', '-safe', '0', '-i', list, '-c', 'copy', '-movflags', '+faststart', final]);
  ff(['-i', final, '-an', '-c:v', 'copy', '-movflags', '+faststart', join(OUT, 'ZeroHour_Demo_Silent.mp4')]);
  // Thumbnail from the intro card (≈2 s in) — a real frame of the video.
  ff(['-ss', '2', '-i', final, '-frames:v', '1', join(OUT, 'ZeroHour_Thumbnail.png')]);

  // SRT + narration script on the global timeline
  let t = 0;
  let n = 1;
  const srt: string[] = [];
  const script: string[] = ['ZeroHour — demo narration (synthetic Windows text-to-speech voice: ' + VOICE + ')', ''];
  for (const p of plan) {
    script.push(`[${srtTime(t).slice(0, 8)}] ${p.s.title}`, p.s.narration, '');
    for (const c of p.cues) srt.push(`${n++}\n${srtTime(t + c.start)} --> ${srtTime(t + c.end)}\n${c.text}\n`);
    t += p.duration;
  }
  writeFileSync(join(OUT, 'Subtitles.srt'), srt.join('\n'));
  writeFileSync(join(OUT, 'Narration_Script.txt'), script.join('\n'));
  console.log(`✔ ${final} (${(statSync(final).size / 1e6).toFixed(1)} MB, planned ${t.toFixed(1)} s)`);
  void renameSync;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
