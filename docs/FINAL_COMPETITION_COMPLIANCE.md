# Final competition compliance — Flagsmith Toggle Wars 2026, Track 01

**Sources** (all read 2026-11-27, HTTP 200):
- https://www.wemakedevs.org/hackathons/flagsmith
- https://www.wemakedevs.org/hackathons/flagsmith/rules
- https://www.wemakedevs.org/hackathons/flagsmith/schedule
- https://www.wemakedevs.org/hackathons/flagsmith/resources
- https://www.wemakedevs.org/blogs/how-to-win-toggle-wars
- https://docs.flagsmith.com/experimentation/set-up-with-a-coding-agent

| Requirement | Official wording (short quote / paraphrase) | ZeroHour evidence | Status |
|---|---|---|---|
| Deadline | "8:00 PM IST on November 29. Late submissions are not accepted." Schedule: "Submissions close." | Everything except the upload and the form is ready on 27 Nov | ⏳ Developer must submit before 29 Nov, 20:00 IST (14:30 UTC) |
| How to submit | Schedule: "Send in your repo, README and demo video before this." No form URL or field list is published. | Paste-ready texts in [SUBMISSION_READY.md](../SUBMISSION_READY.md) | ⏳ Developer completes the WeMakeDevs submission |
| Registration | "Register on this page with a WeMakeDevs account. Every member of the team has to register." | — | ⏳ Developer confirms registration |
| Team | "Teams of 1 to 4" (the blog says "any size"; the rules govern) | Solo | ✅ |
| Track 01 | "Build an app and run a real A/B test on it with Flagsmith Experimentation." | Experiment #1017: 500 units, real assignment, exposures and conversions | ✅ |
| Simulated traffic | "You don't need real users: simulated traffic is fine." | Synthetic runner; disclosed everywhere | ✅ |
| Flagsmith core | "Flagsmith has to be a core part of your project." | The flag decides the algorithm; Flagsmith provides the analysis | ✅ |
| Public repo | "a public GitHub repository" | https://github.com/loga224/ZeroHour (public, verified unauthenticated) | ✅ |
| README | "a README with setup steps and how you used Flagsmith". Blog: environment variables, a real run command, "what should happen when it works". | README: env table, commands, expected smoke output, Flagsmith table | ✅ |
| Keys | Blog: "Keys do not belong in the repo" | History, bundle and live site scanned: no server, official or CLI keys | ✅ |
| Demo video | "a short demo video of the working project". Blog: "two or three minutes is plenty"; "a clear look at the Flagsmith side"; "cannot be recorded in the last hour". | `ZeroHour_Demo_Final.mp4`, 1080p (see the final report for its length) | ✅ file / ⏳ upload |
| Video platform | **Not stated** | YouTube (Unlisted) recommended; any public link works | ⚠ Not specified; use a link that opens without login |
| Video length limit | **Not stated** (2–3 min advised) | Kept under 3:00 | ✅ |
| **Synthetic / AI narration** | **Not stated.** The only AI rule: "AI coding assistants are allowed. You have to understand the code you submit and be able to explain it." | The video uses a Windows text-to-speech voice, disclosed on screen | ⚠ **Ambiguous.** It isn't prohibited, but permission to use AI *coding* tools doesn't automatically extend to narration. **Safest option:** record your own voice over `ZeroHour_Demo_Silent.mp4` using `Narration_Script.txt`. Otherwise keep the on-screen disclosure. |
| Deployment | **Not required** | https://zerohour-ochre.vercel.app (bonus) | ✅ |
| Dashboard or results in the video | Not required. Judging asks whether the video shows "how Flagsmith fits in"; Track 01 asks for "Results you can explain". | App results panel (official API data); real dashboard footage when captured | ✅ / see the final report |
| AI-assisted development | Allowed, with the duty to understand and explain the code | Disclosed. Study material: [BEGINNER_EXPLANATION.md](BEGINNER_EXPLANATION.md), [FINAL_JUDGE_QA.md](FINAL_JUDGE_QA.md), [MOCK_INTERVIEW.md](MOCK_INTERVIEW.md) | ⏳ The developer must be able to explain it unaided |
| Originality | Head start allowed; libraries, APIs and datasets allowed; plagiarism is disqualifying | Built 26–27 Nov 2026 (git history) | ✅ |
| Judging | Use of Flagsmith · Impact · Creativity · Demo video. The video is "a quarter of the scorecard"; no other weights are published. | See [FINAL_PROFESSOR_REVIEW.md](FINAL_PROFESSOR_REVIEW.md) and [FINAL_JUDGE_REVIEW.md](FINAL_JUDGE_REVIEW.md) | — |

**Ambiguities, and the safe choices we made**
1. **Narration.** Not covered by the rules. The final video uses a disclosed synthetic voice, and a matching silent cut plus a timed script are provided so you can record your own voice in about 10 minutes. If you have any doubt, use your own voice.
2. **Video host.** Not specified. Use YouTube (Unlisted) and test the link in a private browser window.
3. **Team size.** The rules say 1–4 and the blog says any size. ZeroHour is solo, so this has no effect.

## Update — 28 Nov 2026 (re-verified)

| Item | Evidence | Status |
|---|---|---|
| Deadline | Rules and schedule: 29 Nov 2026, 8:00 PM IST; late entries not accepted | VERIFIED (published rules) |
| Submission form | Behind the WeMakeDevs sign-in. Logged out, the pages show only "Sign in" / "Register now", so fields and character limits could not be inspected. | NOT VERIFIED — needs your login |
| Registration | Can't be checked without your account | MANUAL ACTION REQUIRED |
| YouTube video | https://youtu.be/uEYACNhGpag: oEmbed HTTP 200, `isUnlisted: true`, `isPrivate: false`, playability OK, 157 s, accurate description with both links and the AI/text-to-speech disclosure. Only YouTube's *auto-generated* English captions exist; the burned-in captions are in the video itself. | VERIFIED without login (metadata and accessibility; I did not watch or listen to it end to end) |
| Repo / live site | Public and reachable without login; `.env`, `.env.local` and the ledger return 404 | VERIFIED |
| AI disclosure | One neutral disclosure in the README and the form answers. The rules don't require naming specific tools. | ✅ |

### Eligibility of a simulation-based experiment — the honest reading
- **Explicitly allowed:** "Build an app and run a real A/B test on it with Flagsmith Experimentation." "You don't need real users: simulated traffic is fine." FAQ: "Script the visits and events, then run the experiment on that data."
- **How ZeroHour fits:** it is an app, and the A/B test runs on Flagsmith Experimentation. The traffic is scripted (synthetic identities), and the events are real Flagsmith events.
- **Uncertain:** the rules talk about simulated *traffic*. In ZeroHour the *outcomes* (recovery successes) are also produced by a simulator, not by users acting on the app. The rules neither allow nor forbid this explicitly. A strict judge could see it as further from "something real" than a scripted visitor on a signup form. We don't consider it disqualifying, because the outcome is a real computation of the app under test, the same as a scripted visit. It is the entry's main *judging* risk, and we disclose it plainly.
