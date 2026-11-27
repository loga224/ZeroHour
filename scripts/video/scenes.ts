/**
 * Demo video narration. Every number here comes from docs/RESULTS.md (official experiment #1017).
 * Narration is synthesized locally with a Windows text-to-speech voice and disclosed as such on screen.
 */
export interface SceneText {
  id: string;
  title: string;
  /** Short on-screen chip describing what the viewer is looking at. */
  chip: string;
  narration: string;
}

export const SCENES: SceneText[] = [
  {
    id: '1-intro',
    title: 'Introduction',
    chip: 'ZeroHour',
    narration:
      'Production is down. Do you restart everything at once to recover fast, or recover in dependency order so nothing cascades? ZeroHour turns that judgment call into a controlled experiment, run with Flagsmith.',
  },
  {
    id: '2-overview',
    title: 'Application overview',
    chip: 'Live deployed site · Overview',
    narration:
      'ZeroHour simulates five dependent services: a gateway, authentication, payments, a database and a cache. One Flagsmith multivariate flag, recovery strategy, decides how each incident is handled. Aggressive is the control. Conservative is the treatment. The split is fifty-fifty.',
  },
  {
    id: '3-incident',
    title: 'Live incident',
    chip: 'Incident Lab · Flagsmith demo environment',
    narration:
      'In the Incident Lab, Flagsmith assigns each visitor a strategy. ZeroHour never flips its own coin. Here is a high severity database outage, recovered aggressively: every service restarts in parallel. Authentication comes up before the database is ready, crashes twice, and the incident escalates at seventy six simulated seconds.',
  },
  {
    id: '4-counterfactual',
    title: 'Counterfactual replay',
    chip: 'Diagnostic replay · never sent to Flagsmith',
    narration:
      'Now the counterfactual: the same incident and the same random draws. Only the algorithm changes. Conservative recovery restores the database first, validates each step, and recovers safely in one hundred and six seconds. This replay is a diagnostic. It is never part of the official experiment.',
  },
  {
    id: '5-evidence',
    title: 'Official experiment evidence',
    chip: 'Official Flagsmith experiment #1017',
    narration:
      'The real evidence is a pre-registered experiment: five hundred synthetic incidents, each with its own Flagsmith identity. Flagsmith assigned two hundred and fifty one to aggressive, and two hundred and forty nine to conservative. Safe recovery within one hundred and twenty seconds: seventy six point five percent, versus ninety three point six percent. Flagsmith reports a twenty two percent relative lift, a credible interval of thirteen to thirty two percent, and a ninety nine point nine nine nine nine percent chance to beat control. All sixteen hundred and eight events arrived, matching our records exactly.',
  },
  {
    id: '6-tradeoff',
    title: 'Speed versus safety',
    chip: 'Results · speed vs safety',
    narration:
      'But there is a trade-off. When aggressive recovery works, it is faster: a median of thirty two simulated seconds, versus forty seven. It simply fails more often. Fifty four percent of aggressive incidents had a secondary failure, versus nineteen percent for conservative.',
  },
  {
    id: '7-credibility',
    title: 'Scientific credibility',
    chip: 'Methodology · limitations',
    narration:
      'The plan was pre-registered and enforced in code: a fixed seed, a frozen model, and separate Flagsmith environments for demos and the official run. And the limits are stated plainly. This measures a simulated infrastructure model, and its dependency assumptions drive the result. It does not prove anything about real production servers.',
  },
  {
    id: '8-closing',
    title: 'Closing',
    chip: 'ZeroHour',
    narration: 'ZeroHour. Test your recovery playbooks before production needs them. Recover faster. Prove it is safer.',
  },
];
