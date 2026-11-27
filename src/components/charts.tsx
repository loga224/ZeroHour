import { Bar, BarChart, CartesianGrid, Legend, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Interval } from '../experiment/analytics';
import { pct } from '../lib/format';
import type { Strategy } from '../sim/types';
import { STRATEGY_COLOR } from './ui';

/** Point + 95% interval per arm on a shared 0–100% axis (forest-plot style). */
export function IntervalChart({
  rows,
  label,
}: {
  rows: { strategy: Strategy; rate: number | null; ci: Interval | null; k: number; n: number }[];
  label: string;
}) {
  const W = 560;
  const left = 110;
  const right = 20;
  const rowH = 40;
  const H = rows.length * rowH + 34;
  const x = (v: number) => left + v * (W - left - right);
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <figure>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={label}>
        {ticks.map((t) => (
          <g key={t}>
            <line x1={x(t)} x2={x(t)} y1={6} y2={H - 26} stroke="#263347" strokeWidth={1} />
            <text x={x(t)} y={H - 10} textAnchor="middle" fill="#94A3B8" fontSize={11} fontFamily="JetBrains Mono, monospace">
              {t * 100}%
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const cy = 6 + i * rowH + rowH / 2;
          const c = STRATEGY_COLOR[r.strategy];
          return (
            <g key={r.strategy}>
              <title>{`${r.strategy}: ${pct(r.rate)} (${r.k}/${r.n})${r.ci ? `, 95% CI ${pct(r.ci.low)}–${pct(r.ci.high)}` : ''}`}</title>
              <rect x={0} y={cy - rowH / 2} width={W} height={rowH} fill="transparent" />
              <text x={0} y={cy + 4} fill="#F1F5F9" fontSize={12.5} fontFamily="Inter, sans-serif">
                {r.strategy}
              </text>
              {r.ci && (
                <>
                  <line x1={x(r.ci.low)} x2={x(r.ci.high)} y1={cy} y2={cy} stroke={c} strokeWidth={2} strokeLinecap="round" />
                  <line x1={x(r.ci.low)} x2={x(r.ci.low)} y1={cy - 6} y2={cy + 6} stroke={c} strokeWidth={2} />
                  <line x1={x(r.ci.high)} x2={x(r.ci.high)} y1={cy - 6} y2={cy + 6} stroke={c} strokeWidth={2} />
                </>
              )}
              {r.rate !== null && <circle cx={x(r.rate)} cy={cy} r={6} fill={c} stroke="#151F2E" strokeWidth={2} />}
              {r.rate !== null && (
                <text x={x(r.rate)} y={cy - 11} textAnchor="middle" fill="#F1F5F9" fontSize={11} fontFamily="JetBrains Mono, monospace">
                  {pct(r.rate)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 text-xs text-muted">Dot = observed rate; whiskers = Wilson 95% interval. Hover a row for exact counts.</figcaption>
    </figure>
  );
}

export function DurationHistogram({ aggressive, conservative }: { aggressive: number[]; conservative: number[] }) {
  const bin = 15;
  const maxT = Math.max(150, ...aggressive, ...conservative);
  const nb = Math.ceil(maxT / bin);
  const data = Array.from({ length: nb }, (_, i) => ({
    bin: `${i * bin}–${(i + 1) * bin}`,
    start: i * bin,
    aggressive: aggressive.filter((d) => d >= i * bin && d < (i + 1) * bin).length,
    conservative: conservative.filter((d) => d >= i * bin && d < (i + 1) * bin).length,
  }));
  const objectiveBin = data.find((d) => d.start <= 120 && d.start + bin > 120)?.bin ?? data.find((d) => d.start === 120)?.bin;
  return (
    <div className="h-64 w-full" role="img" aria-label="Recovery duration distribution by strategy (successful recoveries)">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }} barGap={2} barCategoryGap="18%">
          <CartesianGrid stroke="#263347" strokeDasharray="0" vertical={false} />
          <XAxis dataKey="bin" tick={{ fill: '#94A3B8', fontSize: 10 }} tickLine={false} axisLine={{ stroke: '#263347' }} interval={1} />
          <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: 'rgba(148,163,184,0.08)' }}
            contentStyle={{ background: '#101827', border: '1px solid #263347', borderRadius: 6, color: '#F1F5F9', fontSize: 12 }}
            labelFormatter={(l) => `${l} simulated seconds`}
          />
          <Legend wrapperStyle={{ fontSize: 12, color: '#F1F5F9' }} />
          {objectiveBin && <ReferenceLine x={objectiveBin} stroke="#94A3B8" strokeDasharray="4 3" label={{ value: '120s', fill: '#94A3B8', fontSize: 10, position: 'top' }} />}
          <Bar dataKey="aggressive" fill={STRATEGY_COLOR.aggressive} radius={[4, 4, 0, 0]} isAnimationActive={false} />
          <Bar dataKey="conservative" fill={STRATEGY_COLOR.conservative} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
