import { DEPENDENCIES, SERVICE_LABELS } from '../sim/graph';
import { SERVICE_IDS, type ServiceId, type ServiceState } from '../sim/types';
import { stateStyle } from './ui';

const POS: Record<ServiceId, { x: number; y: number }> = {
  gateway: { x: 260, y: 50 },
  auth: { x: 140, y: 160 },
  payment: { x: 380, y: 160 },
  database: { x: 260, y: 270 },
  cache: { x: 60, y: 270 },
};
const W = 130;
const H = 46;

const FILL: Record<ServiceState, string> = {
  operational: '#22C55E',
  restored: '#22C55E',
  degraded: '#F59E0B',
  failed: '#EF4444',
  restarting: '#38BDF8',
  recovering: '#38BDF8',
  validating: '#A78BFA',
  waiting: '#94A3B8',
};

export interface DependencyMapProps {
  states: Record<ServiceId, ServiceState>;
  selected?: ServiceId | null;
  onSelect?: (s: ServiceId) => void;
  /** Services that suffered a secondary/cascading failure so far. */
  cascaded?: ReadonlySet<ServiceId>;
  /** Recovery order labels, e.g. {database: 1, auth: 2} */
  order?: Partial<Record<ServiceId, number>>;
}

export function DependencyMap({ states, selected, onSelect, cascaded, order }: DependencyMapProps) {
  const edges = SERVICE_IDS.flatMap((s) => DEPENDENCIES[s].map((d) => ({ from: s, to: d })));
  return (
    <svg viewBox="0 0 520 320" className="h-auto w-full" role="group" aria-label="Service dependency graph">
      <defs>
        <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#475569" />
        </marker>
        <marker id="arrow-crit" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#EF4444" />
        </marker>
      </defs>
      {edges.map(({ from, to }) => {
        const a = POS[from];
        const b = POS[to];
        const broken = !['operational', 'restored'].includes(states[to]) && !['operational', 'restored'].includes(states[from]);
        const y1 = a.y + H / 2;
        const y2 = b.y - H / 2 - 2;
        return (
          <line
            key={`${from}-${to}`}
            x1={a.x}
            y1={y1}
            x2={b.x}
            y2={y2}
            stroke={broken ? '#EF4444' : '#334155'}
            strokeWidth={broken ? 2 : 1.5}
            strokeDasharray={broken ? '5 4' : undefined}
            markerEnd={broken ? 'url(#arrow-crit)' : 'url(#arrow)'}
          />
        );
      })}
      {SERVICE_IDS.map((s) => {
        const p = POS[s];
        const st = states[s];
        const isSel = selected === s;
        return (
          <g
            key={s}
            transform={`translate(${p.x - W / 2}, ${p.y - H / 2})`}
            role="button"
            tabIndex={onSelect ? 0 : -1}
            aria-label={`${SERVICE_LABELS[s]}: ${stateStyle(st).label}`}
            aria-pressed={isSel}
            onClick={() => onSelect?.(s)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect?.(s);
              }
            }}
            className={onSelect ? 'cursor-pointer outline-none [&:focus-visible>rect]:stroke-sky-300' : ''}
          >
            <rect
              width={W}
              height={H}
              rx={8}
              fill="#151F2E"
              stroke={isSel ? '#F1F5F9' : FILL[st]}
              strokeWidth={isSel ? 2.5 : 1.5}
            />
            <rect width={5} height={H} rx={2} fill={FILL[st]} className={['restarting', 'recovering', 'validating'].includes(st) ? 'zh-pulse' : ''} />
            <text x={14} y={19} fill="#F1F5F9" fontSize={12.5} fontWeight={600} fontFamily="Inter, sans-serif">
              {SERVICE_LABELS[s]}
            </text>
            <text x={14} y={35} fill={FILL[st]} fontSize={10.5} fontFamily="JetBrains Mono, monospace">
              {st === 'waiting' ? 'waiting' : st}
            </text>
            {order?.[s] !== undefined && (
              <g transform={`translate(${W - 20}, 8)`}>
                <circle cx={6} cy={6} r={8} fill="#0B1220" stroke="#38BDF8" />
                <text x={6} y={9.5} textAnchor="middle" fontSize={10} fill="#38BDF8" fontFamily="JetBrains Mono, monospace">
                  {order[s]}
                </text>
              </g>
            )}
            {cascaded?.has(s) && (
              <text x={W - 10} y={H - 7} textAnchor="end" fontSize={10} fill="#EF4444" fontFamily="JetBrains Mono, monospace">
                ⚠ 2nd
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
