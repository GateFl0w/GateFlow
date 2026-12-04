import React, { useState } from 'react';
import { markGateEvent } from '../../api/client';
import type { GateLogEntry, GateStep, Load } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { Stepper } from '../../components/ui/Stepper';

export interface GateLogPanelProps {
  gateLogs: GateLogEntry[];
  loads: Load[];
  onUpdated: () => void;
  gateOperatorMode?: boolean;
}

const NEXT_STEP: Record<GateStep, { next: GateStep; label: string } | null> = {
  arrived: { next: 'weighed', label: 'Record weight & advance to Weighed' },
  weighed: { next: 'unloading', label: 'Start Unloading' },
  unloading: { next: 'finished', label: 'Mark Finished' },
  finished: null,
};

export const GateLogPanel: React.FC<GateLogPanelProps> = ({
  gateLogs,
  loads,
  onUpdated,
  gateOperatorMode = false,
}) => {
  const pushToast = useAppStore((s) => s.pushToast);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actualWeights, setActualWeights] = useState<Record<string, string>>({});
  const [rejectedWeights, setRejectedWeights] = useState<Record<string, string>>({});

  const loadsById = Object.fromEntries(loads.map((l) => [l.id, l]));

  const handleAdvance = async (entry: GateLogEntry) => {
    const nextInfo = NEXT_STEP[entry.step];
    if (!nextInfo) return;
    const load = loadsById[entry.loadId];
    setBusyId(entry.loadId);
    try {
      const rawActual = actualWeights[entry.loadId] ?? '';
      const actual = rawActual.trim() === '' ? (load?.tons ?? 0) : Number(rawActual);
      const rawRejected = rejectedWeights[entry.loadId] ?? '';
      const rejected =
        rawRejected.trim() === '' ? 0 : Math.max(0, Number(rawRejected) || 0);
      if (nextInfo.next === 'weighed' && (Number.isNaN(actual) || actual <= 0)) {
        pushToast({ message: 'Enter a valid actual weight in tons before advancing.' });
        return;
      }
      if (nextInfo.next === 'weighed' && rejected >= actual) {
        pushToast({ message: 'Rejected tons must be lower than the actual weight.' });
        return;
      }
      await markGateEvent(
        entry.loadId,
        nextInfo.next,
        nextInfo.next === 'weighed' ? { actualTons: actual, rejectedTons: rejected } : undefined
      );
      pushToast({ message: `${entry.loadId} marked ${nextInfo.next}` });
      onUpdated();
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the gate event.',
      });
    } finally {
      setBusyId(null);
    }
  };

  const allHistoryRows = gateLogs
    .flatMap((entry) =>
      entry.history.map((h, i) => ({
        key: `${entry.loadId}-${h.step}-${i}`,
        loadId: entry.loadId,
        step: h.step,
        timestamp: h.timestamp,
        detail: h.detail ?? '—',
      }))
    )
    .reverse();

  return (
    <div className="flex flex-col gap-4">
      <div className={gateOperatorMode ? 'flex flex-col gap-4' : 'grid grid-cols-1 lg:grid-cols-2 gap-4'}>
        {gateLogs.map((entry) => {
          const load = loadsById[entry.loadId];
          if (!load) return null;
          const nextInfo = NEXT_STEP[entry.step];

          return (
            <Card key={entry.loadId} panel className="flex flex-col gap-3 bg-paper/40">
              <div className="flex items-center justify-between gap-2">
                <div className="text-card-title text-ink tabular-nums" dir="ltr">
                  {load.id} · {load.crop.charAt(0).toUpperCase() + load.crop.slice(1)} · {load.tons} t
                </div>
                <Badge variant={entry.step === 'finished' ? 'ok' : 'surface'}>
                  {entry.step}
                </Badge>
              </div>

              <Stepper currentStep={entry.step} />

              {entry.step === 'arrived' ? (
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <Input
                    label="Actual weight (t)"
                    type="number"
                    min={1}
                    value={actualWeights[entry.loadId] ?? String(load.tons)}
                    onChange={(e) =>
                      setActualWeights((p) => ({ ...p, [entry.loadId]: e.target.value }))
                    }
                  />
                  <Input
                    label="Rejected (t)"
                    type="number"
                    min={0}
                    value={rejectedWeights[entry.loadId] ?? '0'}
                    onChange={(e) =>
                      setRejectedWeights((p) => ({ ...p, [entry.loadId]: e.target.value }))
                    }
                  />
                </div>
              ) : null}

              {nextInfo ? (
                <Button
                  variant="primary"
                  size="lg"
                  loading={busyId === entry.loadId}
                  onClick={() => void handleAdvance(entry)}
                  className="w-full"
                >
                  {nextInfo.label}
                </Button>
              ) : (
                <div className="text-[13px] font-semibold text-ok">Gate cycle complete</div>
              )}
            </Card>
          );
        })}
      </div>

      {/* Log table with timestamps */}
      <div className="overflow-x-auto border border-surface-2 rounded-btn">
        <table className="w-full text-start text-[13px] border-collapse">
          <thead>
            <tr className="bg-surface-2/60">
              <th scope="col" className="p-2 text-start font-semibold">
                Time
              </th>
              <th scope="col" className="p-2 text-start font-semibold">
                Load
              </th>
              <th scope="col" className="p-2 text-start font-semibold">
                Step
              </th>
              <th scope="col" className="p-2 text-start font-semibold">
                Details
              </th>
            </tr>
          </thead>
          <tbody>
            {allHistoryRows.slice(0, 12).map((row) => (
              <tr key={row.key} className="border-t border-surface-2">
                <td className="p-2 tabular-nums" dir="ltr">
                  {row.timestamp}
                </td>
                <td className="p-2 font-semibold">{row.loadId}</td>
                <td className="p-2 capitalize">{row.step}</td>
                <td className="p-2 text-muted">{row.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
