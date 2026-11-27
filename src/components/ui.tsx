import type { ReactNode } from 'react';
import type { ServiceState, Strategy } from '../sim/types';

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-ink">{title}</h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function Card({ title, children, className = '', right }: { title?: ReactNode; children: ReactNode; className?: string; right?: ReactNode }) {
  return (
    <section className={`card min-w-0 p-4 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex items-center justify-between gap-2">
          {title && <h2 className="text-sm font-semibold text-ink">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function Stat({ label, value, hint, tone = 'default' }: { label: string; value: ReactNode; hint?: ReactNode; tone?: 'default' | 'ok' | 'warn' | 'crit' | 'accent' }) {
  const color = { default: 'text-ink', ok: 'text-ok', warn: 'text-warn', crit: 'text-crit', accent: 'text-accent' }[tone];
  return (
    <div className="card p-4">
      <div className="label">{label}</div>
      <div className={`mt-1.5 text-2xl font-semibold tabular-nums ${color}`}>{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

const STATE_STYLE: Record<ServiceState, { dot: string; text: string; label: string }> = {
  operational: { dot: 'bg-ok', text: 'text-ok', label: 'Operational' },
  restored: { dot: 'bg-ok', text: 'text-ok', label: 'Restored' },
  degraded: { dot: 'bg-warn', text: 'text-warn', label: 'Degraded' },
  failed: { dot: 'bg-crit', text: 'text-crit', label: 'Failed' },
  restarting: { dot: 'bg-accent zh-pulse', text: 'text-accent', label: 'Restarting' },
  recovering: { dot: 'bg-accent zh-pulse', text: 'text-accent', label: 'Recovering' },
  validating: { dot: 'bg-violet-400 zh-pulse', text: 'text-violet-300', label: 'Validating' },
  waiting: { dot: 'bg-slate-400', text: 'text-slate-300', label: 'Waiting for dependency' },
};
export const stateStyle = (s: ServiceState) => STATE_STYLE[s];

export function StateBadge({ state }: { state: ServiceState }) {
  const s = STATE_STYLE[state];
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${s.text}`}>
      <span className={`h-2 w-2 rounded-full ${s.dot}`} aria-hidden />
      {s.label}
    </span>
  );
}

/** Validated categorical series colors (dataviz validator, dark surface #151F2E: all checks pass). */
export const STRATEGY_COLOR: Record<Strategy, string> = { aggressive: '#D4860A', conservative: '#2BA6E0' };

export function StrategyPill({ strategy, suffix }: { strategy: Strategy; suffix?: string }) {
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-xs text-ink"
      style={{ borderColor: STRATEGY_COLOR[strategy] }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: STRATEGY_COLOR[strategy] }} aria-hidden />
      {strategy}
      {suffix && <span className="text-muted">{suffix}</span>}
    </span>
  );
}

export function Tag({ children, tone = 'muted' }: { children: ReactNode; tone?: 'muted' | 'ok' | 'warn' | 'crit' | 'accent' }) {
  const c = {
    muted: 'border-line text-muted',
    ok: 'border-ok/40 text-ok',
    warn: 'border-warn/40 text-warn',
    crit: 'border-crit/40 text-crit',
    accent: 'border-accent/40 text-accent',
  }[tone];
  return <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${c}`}>{children}</span>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-line p-6 text-center">
      <div className="text-sm font-medium text-ink">{title}</div>
      {children && <div className="mx-auto mt-1 max-w-lg text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Notice({ tone = 'accent', children }: { tone?: 'accent' | 'warn' | 'crit' | 'ok'; children: ReactNode }) {
  const c = {
    accent: 'border-accent/30 bg-accent/5',
    warn: 'border-warn/30 bg-warn/5',
    crit: 'border-crit/30 bg-crit/5',
    ok: 'border-ok/30 bg-ok/5',
  }[tone];
  return <div className={`rounded-md border px-3 py-2 text-sm text-ink ${c}`}>{children}</div>;
}

export function Code({ children }: { children: ReactNode }) {
  return <code className="rounded bg-panel px-1.5 py-0.5 font-mono text-[12px] text-sky-200">{children}</code>;
}
