import { Activity, BarChart3, BookOpen, FlaskConical, LayoutDashboard, Menu, Siren, X } from 'lucide-react';
import { Suspense, lazy, useEffect, useState, useSyncExternalStore } from 'react';
import { isConfigured } from './experiment/flagsmithBrowser';
import { integration } from './experiment/integrationLog';
import { href, useRoute, type Route } from './lib/router';
import Overview from './pages/Overview';

const IncidentLab = lazy(() => import('./pages/IncidentLab'));
const ExperimentCenter = lazy(() => import('./pages/ExperimentCenter'));
const Results = lazy(() => import('./pages/Results'));
const Diagnostics = lazy(() => import('./pages/Diagnostics'));
const Methodology = lazy(() => import('./pages/Methodology'));

const NAV: { route: Route; label: string; Icon: typeof Activity }[] = [
  { route: 'overview', label: 'Overview', Icon: LayoutDashboard },
  { route: 'lab', label: 'Incident Lab', Icon: Siren },
  { route: 'experiment', label: 'Experiment Center', Icon: FlaskConical },
  { route: 'results', label: 'Results & Intelligence', Icon: BarChart3 },
  { route: 'diagnostics', label: 'Activity & Diagnostics', Icon: Activity },
  { route: 'methodology', label: 'Methodology', Icon: BookOpen },
];

function Logo() {
  return (
    <a href={href('overview')} className="flex items-center gap-2.5" aria-label="ZeroHour home">
      <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden>
        <rect width="32" height="32" rx="7" fill="#151F2E" stroke="#263347" />
        <circle cx="16" cy="16" r="9" fill="none" stroke="#38BDF8" strokeWidth="2.5" />
        <path d="M16 9v7l4.5 3" fill="none" stroke="#F1F5F9" strokeWidth="2.5" strokeLinecap="round" />
      </svg>
      <div className="leading-tight">
        <div className="text-[15px] font-semibold tracking-tight">ZeroHour</div>
        <div className="text-[10.5px] text-muted">Incident Recovery Intelligence</div>
      </div>
    </a>
  );
}

function ConnectionDot() {
  const s = useSyncExternalStore(integration.subscribe, integration.get);
  const map = {
    unconfigured: { c: 'bg-slate-500', t: isConfigured() ? 'Flagsmith idle' : 'Flagsmith not configured' },
    connecting: { c: 'bg-warn zh-pulse', t: 'Connecting to Flagsmith' },
    connected: { c: 'bg-ok', t: 'Flagsmith connected' },
    error: { c: 'bg-crit', t: 'Flagsmith unreachable' },
  }[s.status];
  return (
    <a href={href('diagnostics')} className="flex items-center gap-2 text-xs text-muted hover:text-ink">
      <span className={`h-2 w-2 rounded-full ${map.c}`} aria-hidden />
      {map.t}
    </a>
  );
}

function NavLinks({ route, onNavigate }: { route: Route; onNavigate?: () => void }) {
  return (
    <nav aria-label="Main" className="space-y-0.5">
      {NAV.map(({ route: r, label, Icon }) => {
        const active = r === route;
        return (
          <a
            key={r}
            href={href(r)}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-2.5 rounded-md px-3 py-2 text-sm transition-colors ${
              active ? 'bg-card text-ink shadow-[inset_2px_0_0_#38BDF8]' : 'text-muted hover:bg-card/60 hover:text-ink'
            }`}
          >
            <Icon className={`h-4 w-4 ${active ? 'text-accent' : ''}`} aria-hidden />
            {label}
          </a>
        );
      })}
    </nav>
  );
}

export default function App() {
  const route = useRoute();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const title = NAV.find((n) => n.route === route)?.label ?? 'Overview';
    document.title = `${title} · ZeroHour`;
  }, [route]);

  const Page = {
    overview: Overview,
    lab: IncidentLab,
    experiment: ExperimentCenter,
    results: Results,
    diagnostics: Diagnostics,
    methodology: Methodology,
  }[route];

  return (
    <div className="min-h-screen bg-void text-ink">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded focus:bg-accent focus:px-3 focus:py-2 focus:text-void">
        Skip to content
      </a>
      <aside className="fixed inset-y-0 left-0 hidden w-60 flex-col border-r border-line bg-panel px-3 py-5 lg:flex">
        <div className="px-2">
          <Logo />
        </div>
        <div className="mt-7">
          <NavLinks route={route} />
        </div>
        <div className="mt-auto space-y-3 px-2">
          <ConnectionDot />
          <p className="text-[11px] leading-relaxed text-muted">
            Simulation environment. No real infrastructure is touched.
          </p>
        </div>
      </aside>

      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-panel/95 px-4 py-3 backdrop-blur lg:hidden">
        <Logo />
        <button className="btn-ghost px-2.5" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="mobile-nav" aria-label="Toggle navigation">
          {open ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
        </button>
      </header>
      {open && (
        <div id="mobile-nav" className="border-b border-line bg-panel px-3 py-3 lg:hidden">
          <NavLinks route={route} onNavigate={() => setOpen(false)} />
          <div className="mt-3 px-3">
            <ConnectionDot />
          </div>
        </div>
      )}

      <main id="main" className="px-4 py-6 sm:px-6 lg:ml-60 lg:px-8 lg:py-8">
        <div className="mx-auto max-w-7xl">
          <Suspense fallback={<div className="py-20 text-center text-sm text-muted">Loading…</div>}>
            <Page />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
