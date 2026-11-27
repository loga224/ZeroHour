import { AlertTriangle, CheckCircle2, CircleDot, Flag, RotateCcw, ShieldCheck, Siren, Workflow, XCircle } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { vt } from '../lib/format';
import type { TimelineEntry, TimelineKind } from '../sim/types';

const ICON: Record<TimelineKind, { Icon: typeof CircleDot; color: string }> = {
  incident: { Icon: Siren, color: 'text-crit' },
  detect: { Icon: CircleDot, color: 'text-accent' },
  plan: { Icon: Workflow, color: 'text-accent' },
  action: { Icon: CircleDot, color: 'text-slate-300' },
  success: { Icon: CheckCircle2, color: 'text-ok' },
  failure: { Icon: XCircle, color: 'text-crit' },
  secondary: { Icon: AlertTriangle, color: 'text-crit' },
  retry: { Icon: RotateCcw, color: 'text-warn' },
  validation: { Icon: ShieldCheck, color: 'text-violet-300' },
  outcome: { Icon: Flag, color: 'text-ink' },
};

export function Timeline({ entries, maxHeight = 360 }: { entries: TimelineEntry[]; maxHeight?: number }) {
  const ref = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [entries.length]);
  if (entries.length === 0) return <p className="text-sm text-muted">No events yet. Start a simulation to see the recovery timeline.</p>;
  return (
    <ol ref={ref} className="space-y-1.5 overflow-y-auto pr-1" style={{ maxHeight }} aria-live="polite" aria-label="Recovery timeline">
      {entries.map((e, i) => {
        const { Icon, color } = ICON[e.kind];
        return (
          <li key={i} className="flex items-start gap-2 text-sm">
            <span className="w-[78px] shrink-0 pt-px font-mono text-[11px] text-muted">{vt(e.t)}</span>
            <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${color}`} aria-hidden />
            <span className={e.kind === 'secondary' || e.kind === 'failure' ? 'text-red-200' : 'text-slate-200'}>{e.message}</span>
          </li>
        );
      })}
    </ol>
  );
}
