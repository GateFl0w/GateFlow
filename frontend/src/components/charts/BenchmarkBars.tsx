import React, { useState } from 'react';
import { useReducedMotion } from 'framer-motion';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ErrorBar,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTranslation } from 'react-i18next';
import type { BenchmarkMetric } from '../../data/types';
import { Button } from '../ui/Button';

export interface BenchmarkBarsProps {
  metrics: BenchmarkMetric[];
}

export const BenchmarkBars: React.FC<BenchmarkBarsProps> = ({ metrics }) => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const [showTable, setShowTable] = useState(false);

  // Normalize DZD cost metrics and wait/incident metrics into two clear charts so scales stay readable
  const costMetrics = metrics.filter((m) => m.key === 'spoilageCost' || m.key === 'energyCost');
  const opsMetrics = metrics.filter((m) => m.key !== 'spoilageCost' && m.key !== 'energyCost');

  const toChartRows = (list: BenchmarkMetric[]) =>
    list.map((m) => ({
      name: m.label,
      baseline: m.baselineMean,
      baselineError: [m.baselineMean - m.baselineMin, m.baselineMax - m.baselineMean],
      gateflow: m.gateflowMean,
      gateflowError: [m.gateflowMean - m.gateflowMin, m.gateflowMax - m.gateflowMean],
      unit: m.unit,
    }));

  const costRows = toChartRows(costMetrics);
  const opsRows = toChartRows(opsMetrics);

  const spoilage = metrics.find((m) => m.key === 'spoilageCost');
  const summaryText = spoilage
    ? `Across seeds, GateFlow changes estimated spoilage cost by ${spoilage.changePct > 0 ? '+' : ''}${spoilage.changePct}% compared with nearest room / first come, first served.`
    : 'Comparison across simulated seeds.';

  return (
    <div className="flex flex-col gap-4">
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" dir="ltr">
        <div className="h-[280px] border border-surface-2 rounded-btn p-3 bg-paper/40">
          <div className="text-[13px] font-semibold text-ink mb-2">
            Estimated costs (DZD, assumed) with min–max seed whiskers
          </div>
          <ResponsiveContainer width="100%" height="90%">
            <BarChart data={costRows} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d8cdbf" />
              <XAxis dataKey="name" tick={{ fill: '#22333b', fontSize: 12 }} />
              <YAxis tick={{ fill: '#22333b', fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar
                dataKey="baseline"
                name="Nearest room / FCFS"
                fill="#4a5a62"
                radius={[4, 4, 0, 0]}
                isAnimationActive={!prefersReduced}
                animationDuration={600}
              >
                <ErrorBar dataKey="baselineError" width={6} strokeWidth={2} stroke="#22333b" />
              </Bar>
              <Bar
                dataKey="gateflow"
                name="GateFlow"
                fill="#7a1f2e"
                radius={[4, 4, 0, 0]}
                isAnimationActive={!prefersReduced}
                animationDuration={600}
                animationBegin={60}
              >
                <ErrorBar dataKey="gateflowError" width={6} strokeWidth={2} stroke="#22333b" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="h-[280px] border border-surface-2 rounded-btn p-3 bg-paper/40">
          <div className="text-[13px] font-semibold text-ink mb-2">
            Wait hours &amp; ethylene incidents with min–max seed whiskers
          </div>
          <ResponsiveContainer width="100%" height="90%">
            <BarChart data={opsRows} margin={{ top: 8, right: 12, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#d8cdbf" />
              <XAxis dataKey="name" tick={{ fill: '#22333b', fontSize: 12 }} />
              <YAxis tick={{ fill: '#22333b', fontSize: 12 }} />
              <Tooltip />
              <Legend />
              <Bar
                dataKey="baseline"
                name="Nearest room / FCFS"
                fill="#4a5a62"
                radius={[4, 4, 0, 0]}
                isAnimationActive={!prefersReduced}
                animationDuration={600}
              >
                <ErrorBar dataKey="baselineError" width={6} strokeWidth={2} stroke="#22333b" />
              </Bar>
              <Bar
                dataKey="gateflow"
                name="GateFlow"
                fill="#3f6b4f"
                radius={[4, 4, 0, 0]}
                isAnimationActive={!prefersReduced}
                animationDuration={600}
                animationBegin={60}
              >
                <ErrorBar dataKey="gateflowError" width={6} strokeWidth={2} stroke="#22333b" />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {showTable ? (
        <div className="overflow-x-auto border border-surface-2 rounded-btn">
          <table className="w-full text-start text-[14px] border-collapse">
            <thead>
              <tr className="bg-surface-2/60">
                <th scope="col" className="p-2.5 text-start font-semibold">
                  Metric
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  FCFS mean (min–max)
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  GateFlow mean (min–max)
                </th>
                <th scope="col" className="p-2.5 text-end font-semibold">
                  Change
                </th>
              </tr>
            </thead>
            <tbody>
              {metrics.map((m) => (
                <tr key={m.key} className="border-t border-surface-2">
                  <td className="p-2.5 font-medium">{m.label}</td>
                  <td className="p-2.5 text-end tabular-nums" dir="ltr">
                    {m.baselineMean.toLocaleString('en-US')} ({m.baselineMin.toLocaleString('en-US')}–
                    {m.baselineMax.toLocaleString('en-US')})
                  </td>
                  <td className="p-2.5 text-end tabular-nums" dir="ltr">
                    {m.gateflowMean.toLocaleString('en-US')} ({m.gateflowMin.toLocaleString('en-US')}–
                    {m.gateflowMax.toLocaleString('en-US')})
                  </td>
                  <td className="p-2.5 text-end tabular-nums font-semibold" dir="ltr">
                    {m.changePct > 0 ? `+${m.changePct}%` : `${m.changePct}%`}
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
