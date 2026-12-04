import React, { useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowDown, ArrowUp, Minus, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { runBenchmark } from '../../api/client';
import type { BenchmarkResult, BenchmarkScenario } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { HONEST_LIMITATIONS, SCENARIO_BATCH_COUNT } from '../../engine/simulate';
import { BenchmarkBars } from '../../components/charts/BenchmarkBars';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';

export const BenchmarkPage: React.FC = () => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();

  const [scenario, setScenario] = useState<BenchmarkScenario>('batches_30');
  const [seeds, setSeeds] = useState('50');
  const [initialLoading, setInitialLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [progressBatch, setProgressBatch] = useState(0);
  const [result, setResult] = useState<BenchmarkResult | null>(null);
  const [error, setError] = useState('');
  const pushToast = useAppStore((s) => s.pushToast);

  const totalBatches = SCENARIO_BATCH_COUNT[scenario];

  useEffect(() => {
    let active = true;
    const init = async () => {
      try {
        const start = Date.now();
        const res = await runBenchmark('batches_30', 50);
        const elapsed = Date.now() - start;
        if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
        if (active) setResult(res);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Unable to run the benchmark.');
        }
      } finally {
        if (active) setInitialLoading(false);
      }
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleRun = async () => {
    setRunning(true);
    setError('');
    setProgressBatch(1);

    const totalDuration = prefersReduced ? 300 : 2500;
    const steps = 10;
    const stepMs = totalDuration / steps;

    // Drive real simulate() alongside progress replay
    const simPromise = runBenchmark(scenario, Number(seeds));

    try {
      for (let i = 1; i <= steps; i++) {
        await new Promise((r) => setTimeout(r, stepMs));
        setProgressBatch(Math.max(1, Math.round((i / steps) * totalBatches)));
      }

      const res = await simPromise;
      setResult(res);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Benchmark run failed.';
      setError(message);
      pushToast({ message });
    } finally {
      setRunning(false);
    }
  };

  if (initialLoading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error && !result) {
    return (
      <Card panel className="flex flex-col items-start gap-3">
        <div className="text-card-title text-accent">{error}</div>
        <Button
          variant="primary"
          onClick={() => {
            setInitialLoading(true);
            setError('');
            void runBenchmark('batches_30', 50)
              .then((res) => setResult(res))
              .catch((err) =>
                setError(err instanceof Error ? err.message : 'Unable to run the benchmark.')
              )
              .finally(() => setInitialLoading(false));
          }}
        >
          {t('actions.retry')}
        </Button>
      </Card>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-body text-muted m-0">Is it actually better?</p>

      {/* Controls card */}
      <Card panel className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-wrap items-end gap-3">
          <Select
            label="Scenario"
            value={scenario}
            onChange={(e) => setScenario(e.target.value as BenchmarkScenario)}
            options={[
              { value: 'batches_30', label: '30 synthetic batches' },
              { value: 'synthetic_season', label: 'Synthetic season' },
              { value: 'over_capacity', label: 'Line permanently over capacity' },
              { value: 'single_crop_room', label: 'Single crop, single room' },
            ]}
          />
          <Select
            label="Seeds"
            value={seeds}
            onChange={(e) => setSeeds(e.target.value)}
            options={[
              { value: '10', label: '10 seeds' },
              { value: '50', label: '50 seeds' },
              { value: '200', label: '200 seeds' },
            ]}
          />
        </div>

        <Button variant="primary" loading={running} onClick={() => void handleRun()}>
          <Play className="w-4 h-4" aria-hidden="true" />
          {t('actions.runSimulation')}
        </Button>
      </Card>

      {error && result ? (
        <div className="text-[13px] font-semibold text-accent" aria-live="polite">
          {error}
        </div>
      ) : null}

      {/* Progress bar while running */}
      {running ? (
        <Card panel className="flex flex-col gap-2">
          <motion.div
            key={progressBatch}
            initial={prefersReduced ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.12 }}
            className="text-[14px] font-semibold text-ink tabular-nums"
          >
            Replaying batch {progressBatch} of {totalBatches}
          </motion.div>
          <div className="h-2.5 bg-surface-2 rounded-chip overflow-hidden">
            <motion.div
              className="h-full bg-accent rounded-chip"
              animate={{ width: `${(progressBatch / totalBatches) * 100}%` }}
              transition={{ duration: 0.2 }}
            />
          </div>
        </Card>
      ) : null}

      {/* Comparison Table */}
      {result && !running ? (
        <>
          <Card panel>
            <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
              <h2 className="text-section-title text-ink m-0">Simulation results</h2>
              <span className="text-secondary tabular-nums">
                {result.seeds} seeded runs · values in DZD are assumptions
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-start text-[14px] border-collapse">
                <thead>
                  <tr className="border-b border-surface-2 text-muted">
                    <th scope="col" className="p-2.5 text-start font-semibold">
                      Metric
                    </th>
                    <th scope="col" className="p-2.5 text-end font-semibold">
                      Nearest room / first come, first served
                    </th>
                    <th scope="col" className="p-2.5 text-end font-semibold">
                      GateFlow
                    </th>
                    <th scope="col" className="p-2.5 text-end font-semibold">
                      Change
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {result.metrics.map((m, idx) => {
                    const isReduction = m.changePct < 0;
                    const isIncrease = m.changePct > 0;
                    return (
                      <motion.tr
                        key={m.key}
                        initial={prefersReduced ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{
                          duration: prefersReduced ? 0 : 0.26,
                          delay: prefersReduced ? 0 : Math.min(idx, 9) * 0.05,
                        }}
                        className="border-b border-surface-2"
                      >
                        <td className="p-2.5 font-semibold">{m.label}</td>
                        <td className="p-2.5 text-end tabular-nums" dir="ltr">
                          {m.baselineMean.toLocaleString('en-US')}
                        </td>
                        <td className="p-2.5 text-end tabular-nums font-semibold" dir="ltr">
                          {m.gateflowMean.toLocaleString('en-US')}
                        </td>
                        <td className="p-2.5 text-end tabular-nums font-semibold" dir="ltr">
                          <span
                            className={`inline-flex items-center gap-1 ${
                              isReduction ? 'text-ok' : isIncrease ? 'text-accent' : 'text-muted'
                            }`}
                          >
                            {isReduction ? (
                              <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : isIncrease ? (
                              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                            {m.changePct > 0 ? `+${m.changePct}%` : `${m.changePct}%`}
                          </span>
                        </td>
                      </motion.tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>

          {/* Grouped Bars Chart */}
          <Card panel>
            <h2 className="text-section-title text-ink m-0 mb-3">
              Metric distributions across seeds
            </h2>
            <BenchmarkBars metrics={result.metrics} />
          </Card>
        </>
      ) : null}

      {/* Always visible: Where GateFlow does not help */}
      <Card panel>
        <h2 className="text-section-title text-ink m-0 mb-3">Where GateFlow does not help</h2>
        <div className="flex flex-col gap-2.5">
          {HONEST_LIMITATIONS.map((item) => (
            <div
              key={item.scenario}
              className="p-3 rounded-btn bg-paper/60 border border-surface-2 flex flex-wrap items-center justify-between gap-2"
            >
              <div>
                <div className="font-semibold text-ink">{item.scenario}</div>
                <div className="text-secondary">{item.explanation}</div>
              </div>
              <span className="text-[13px] font-semibold text-muted tabular-nums" dir="ltr">
                Change: {item.changePct > 0 ? `+${item.changePct}%` : `${item.changePct}%`}
              </span>
            </div>
          ))}
        </div>
      </Card>

      <footer className="text-secondary">
        Synthetic simulation. It shows the logic works. It is not evidence about a real site.
      </footer>
    </div>
  );
};
