import React, { useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { RadarPoint } from '../../engine/forecast';
import { Button } from '../ui/Button';

export interface RadarChartProps {
  points: RadarPoint[];
  weeks: string[];
  summaryText: string;
}

export const RadarChart: React.FC<RadarChartProps> = ({ points, weeks, summaryText }) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const [showTable, setShowTable] = useState(false);

  const regions = Array.from(new Set(points.map((p) => p.region)));

  // Build Recharts row per week: { week, Batna_pred, Batna_cap, Batna_deficit, ... }
  const chartData = weeks.map((week) => {
    const row: Record<string, string | number | boolean> = { week };
    for (const reg of regions) {
      const pt = points.find((p) => p.week === week && p.region === reg);
      row[`${reg}_pred`] = pt?.predictedTons ?? 0;
      row[`${reg}_cap`] = pt?.capacityTons ?? 0;
      row[`${reg}_diff`] = pt?.differenceTons ?? 0;
      row[`${reg}_deficit`] = Boolean(pt?.isDeficit);
    }
    return row;
  });

  const lineTones = ['#4a5a62', '#6f7e85', '#8b969c', '#5a6870'];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] font-medium text-ink m-0">{summaryText}</p>
        <Button
          variant="secondary"
          onClick={() => setShowTable((v) => !v)}
          aria-expanded={showTable}
        >
          {showTable ? t('actions.hideDataTable') : t('actions.viewDataTable')}
        </Button>
      </div>

      <div className="w-full h-[320px]" dir="ltr">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={chartData} margin={{ top: 12, right: 16, left: 4, bottom: 8 }}>
            <defs>
              <pattern
                id="deficitHatch"
                width="8"
                height="8"
                patternTransform="rotate(45 0 0)"
                patternUnits="userSpaceOnUse"
              >
                <rect width="8" height="8" fill="#7a1f2e" />
                <line x1="0" y1="0" x2="0" y2="8" stroke="#f6f1ea" strokeWidth="2.5" strokeOpacity="0.45" />
              </pattern>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="#d8cdbf" />
            <XAxis dataKey="week" tick={{ fill: '#22333b', fontSize: 13 }} />
            <YAxis tick={{ fill: '#22333b', fontSize: 13 }} unit=" t" />
            <Tooltip
              content={({ active, payload, label }) => {
                if (!active || !payload || payload.length === 0) return null;
                const row = payload[0]?.payload as Record<string, string | number | boolean>;
                return (
                  <div className="bg-surface border border-surface-2 rounded-card p-3 text-[13px] text-ink shadow-md">
                    <div className="font-semibold mb-1.5">{String(label)}</div>
                    <div className="flex flex-col gap-1">
                      {regions.map((reg) => {
                        const pred = Number(row[`${reg}_pred`] ?? 0);
                        const cap = Number(row[`${reg}_cap`] ?? 0);
                        const diff = pred - cap;
                        return (
                          <div key={reg} className="flex items-center justify-between gap-4 tabular-nums">
                            <span className="font-medium">{reg}</span>
                            <span>
                              {pred.toLocaleString('en-US')} / {cap.toLocaleString('en-US')} t (
                              <span className={diff > 0 ? 'text-accent font-semibold' : 'text-muted'}>
                                {diff > 0 ? `+${diff}` : diff} t
                              </span>
                              )
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              }}
            />

            {regions.map((reg) => (
              <Bar
                key={`bar-${reg}`}
                dataKey={`${reg}_pred`}
                name={`${reg} predicted`}
                radius={[4, 4, 0, 0]}
                isAnimationActive={!prefersReduced}
                animationDuration={600}
              >
                {chartData.map((entry, idx) => {
                  const isDeficit = Boolean(entry[`${reg}_deficit`]);
                  return (
                    <Cell
                      key={`cell-${reg}-${idx}`}
                      fill={isDeficit ? 'url(#deficitHatch)' : '#22333b'}
                    />
                  );
                })}
              </Bar>
            ))}

            {regions.map((reg, idx) => (
              <Line
                key={`cap-${reg}`}
                type="monotone"
                dataKey={`${reg}_cap`}
                name={`${reg} capacity`}
                stroke={lineTones[idx % lineTones.length]}
                strokeDasharray="6 4"
                strokeWidth={2}
                dot={{ r: 3 }}
                isAnimationActive={!prefersReduced}
                animationDuration={800}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-[13px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-sm bg-ink inline-block" aria-hidden="true" />
          Within capacity
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="w-3 h-3 rounded-sm bg-accent inline-block"
            style={{
              backgroundImage:
                'repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(246,241,234,.5) 2px, rgba(246,241,234,.5) 4px)',
            }}
            aria-hidden="true"
          />
          Over capacity (hatched)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 border-t-2 border-dashed border-muted inline-block" aria-hidden="true" />
          Regional cold capacity
        </span>
      </div>

      {showTable ? (
        <div className="overflow-x-auto border border-surface-2 rounded-btn">
          <table className="w-full text-start text-[14px] border-collapse">
            <thead>
              <tr className="bg-surface-2/60 text-ink">
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Region
                </th>
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Week
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  Predicted (t)
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  Capacity (t)
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  Difference (t)
                </th>
              </tr>
            </thead>
            <tbody>
              {points.map((pt) => (
                <tr key={`${pt.region}-${pt.week}`} className="border-t border-surface-2">
                  <td className="p-2.5 font-medium">{pt.region}</td>
                  <td className="p-2.5">{pt.week}</td>
                  <td className="p-2.5 text-end tabular-nums" dir="ltr">
                    {pt.predictedTons.toLocaleString('en-US')}
                  </td>
                  <td className="p-2.5 text-end tabular-nums" dir="ltr">
                    {pt.capacityTons.toLocaleString('en-US')}
                  </td>
                  <td
                    className={`p-2.5 text-end tabular-nums font-semibold ${
                      pt.isDeficit ? 'text-accent' : 'text-ink'
                    }`}
                    dir="ltr"
                  >
                    {pt.differenceTons > 0 ? `+${pt.differenceTons}` : pt.differenceTons}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
};
