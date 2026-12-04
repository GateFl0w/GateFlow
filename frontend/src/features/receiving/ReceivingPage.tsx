import React, { useCallback, useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, CheckCircle2, ChevronDown, ChevronUp } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router-dom';
import { decide, getBoard, setCapacity, setYardTemp } from '../../api/client';
import type { Decision, DecisionAction, Load } from '../../data/types';
import { useAppStore } from '../../store/useAppStore';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { EmptyState } from '../../components/ui/EmptyState';
import { Input } from '../../components/ui/Input';
import { Modal } from '../../components/ui/Modal';
import { RiskBadge } from '../../components/ui/RiskBadge';
import { RiskBar } from '../../components/ui/RiskBar';
import { Select } from '../../components/ui/Select';
import { Skeleton } from '../../components/ui/Skeleton';
import { Stat } from '../../components/ui/Stat';
import { CapacityGauge } from './CapacityGauge';
import { DriverMessageWindow, type DriverMessage } from './DriverMessageWindow';
import { GateLogPanel } from './GateLogPanel';
import { WhatsAppParserPanel } from './WhatsAppParserPanel';

type BoardData = Awaited<ReturnType<typeof getBoard>>;

const ALL_ACTIONS: { key: DecisionAction; label: string }[] = [
  { key: 'PROCESS', label: 'Process' },
  { key: 'COLD_ROOM', label: 'Cold room' },
  { key: 'DELAY', label: 'Delay' },
  { key: 'DIVERT', label: 'Divert' },
];

export const ReceivingPage: React.FC = () => {
  const { t } = useTranslation();
  const prefersReduced = useReducedMotion();
  const [searchParams] = useSearchParams();
  const role = useAppStore((s) => s.role);
  const pushToast = useAppStore((s) => s.pushToast);
  const loadsCount = useAppStore((s) => s.loads.length);
  const yardTempStore = useAppStore((s) => s.settings.yardTempC);

  const [board, setBoard] = useState<BoardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [driverMessage, setDriverMessage] = useState<DriverMessage | null>(null);
  const closeDriverMessage = useCallback(() => setDriverMessage(null), []);

  const [selectedLoadId, setSelectedLoadId] = useState<string | null>(null);
  const [yardTempInput, setYardTempInput] = useState(String(yardTempStore));
  const [stoppedSelect, setStoppedSelect] = useState('2');

  // Approve 8.6 sequence states
  const [approvePhase, setApprovePhase] = useState<
    Record<string, 'spinning' | 'checked' | 'collapsing'>
  >({});
  const [recentApprovedId, setRecentApprovedId] = useState<string | null>(null);
  const [approvedOpen, setApprovedOpen] = useState(true);

  // Change modal state
  const [changeTarget, setChangeTarget] = useState<{ decision: Decision; load: Load } | null>(null);
  const [changeAction, setChangeAction] = useState<DecisionAction>('PROCESS');
  const [changeRoomId, setChangeRoomId] = useState('');
  const [changeNote, setChangeNote] = useState('');
  const [changeDirty, setChangeDirty] = useState(false);
  const [divertConfirmOpen, setDivertConfirmOpen] = useState(false);
  const [divertPendingDirect, setDivertPendingDirect] = useState<{
    decision: Decision;
    load: Load;
  } | null>(null);
  const [submittingChange, setSubmittingChange] = useState(false);

  // Collapsible bottom tools
  const [gateOpen, setGateOpen] = useState(true);
  const [whatsappOpen, setWhatsappOpen] = useState(true);

  const fetchBoard = useCallback(async (isInitial = false) => {
    if (isInitial) setLoading(true);
    setError('');
    try {
      const start = Date.now();
      const res = await getBoard();
      if (isInitial) {
        const elapsed = Date.now() - start;
        if (elapsed < 400) await new Promise((r) => setTimeout(r, 400 - elapsed));
      }
      setBoard(res);
      if (isInitial) setYardTempInput(String(res.settings.yardTempC));
      setSelectedLoadId((prev) => {
        const fromParam = searchParams.get('load');
        if (fromParam && res.loads.some((l) => l.id === fromParam)) return fromParam;
        if (prev && res.loads.some((l) => l.id === prev && l.status !== 'approved')) return prev;
        const firstPending = res.decisions.find((d) => d.status === 'pending');
        return firstPending?.loadId ?? res.loads[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Receiving Board.');
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    void fetchBoard(board === null);
  }, [loadsCount, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Trigger 8.6 Approve Sequence. Returns true when approval fully succeeded.
  const runApproveSequence = async (decision: Decision, load: Load) => {
    if (decision.action === 'DIVERT') {
      setDivertPendingDirect({ decision, load });
      return;
    }
    await executeApprove(decision);
  };

  const executeApprove = async (decision: Decision): Promise<boolean> => {
    const stepDelay = (ms: number) =>
      new Promise((r) => setTimeout(r, prefersReduced ? 40 : ms));

    setApprovePhase((p) => ({ ...p, [decision.id]: 'spinning' }));
    await stepDelay(300);

    try {
      const res = await decide(decision.id, 'approve');

      setApprovePhase((p) => ({ ...p, [decision.id]: 'checked' }));
      await stepDelay(200);

      setApprovePhase((p) => ({ ...p, [decision.id]: 'collapsing' }));
      await stepDelay(350);

      setApprovePhase((p) => {
        const next = { ...p };
        delete next[decision.id];
        return next;
      });

      setRecentApprovedId(decision.id);
      setTimeout(() => setRecentApprovedId(null), 1200);

      pushToast({
        message: `Approved ${res.passport.loadId} · Passport ${res.passport.id} created`,
        actionLabel: t('actions.viewPassport'),
        actionHref: `/passports/${res.passport.id}`,
      });

      const roomName = res.passport.roomId
        ? (board?.rooms ?? []).find((r) => r.id === res.passport.roomId)?.name ??
          res.passport.roomId
        : undefined;
      setDriverMessage({
        loadId: res.passport.loadId,
        crop: res.passport.crop,
        tons: res.passport.tons,
        action: decision.action,
        roomName,
      });

      await fetchBoard(false);
      return true;
    } catch (err) {
      setApprovePhase((p) => {
        const next = { ...p };
        delete next[decision.id];
        return next;
      });
      pushToast({
        message: err instanceof Error ? err.message : 'Approval failed. Please try again.',
      });
      return false;
    }
  };

  const openChangeModal = (decision: Decision, load: Load) => {
    setChangeTarget({ decision, load });
    setChangeAction(decision.action);
    setChangeRoomId(
      decision.roomId ?? board?.rooms.find((r) => r.freeTons >= load.tons)?.id ?? ''
    );
    setChangeNote('');
    setChangeDirty(false);
  };

  const handleConfirmChange = async () => {
    if (!changeTarget) return;
    if (changeAction === 'DIVERT' && !divertConfirmOpen) {
      setDivertConfirmOpen(true);
      return;
    }
    if (changeAction === 'COLD_ROOM' && !changeRoomId) {
      pushToast({ message: 'Select a cold room with enough free space first.' });
      return;
    }

    setSubmittingChange(true);
    try {
      const res = await decide(changeTarget.decision.id, 'change', {
        action: changeAction,
        roomId: changeAction === 'COLD_ROOM' ? changeRoomId : undefined,
        note: changeNote.trim() || undefined,
      });
      setDivertConfirmOpen(false);
      setChangeTarget(null);
      setChangeDirty(false);
      setRecentApprovedId(res.passport.loadId);
      pushToast({
        message: `Changed ${res.passport.loadId} to ${t(`decisions.${changeAction}`)} · Passport ${res.passport.id}`,
        actionLabel: t('actions.viewPassport'),
        actionHref: `/passports/${res.passport.id}`,
      });

      const roomName =
        changeAction === 'COLD_ROOM'
          ? (board?.rooms ?? []).find((r) => r.id === changeRoomId)?.name ?? changeRoomId
          : undefined;
      setDriverMessage({
        loadId: res.passport.loadId,
        crop: res.passport.crop,
        tons: res.passport.tons,
        action: changeAction,
        roomName,
        note: changeNote.trim() || undefined,
      });

      await fetchBoard(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to change the decision.',
      });
    } finally {
      setSubmittingChange(false);
    }
  };

  const handleBreakdown = async () => {
    try {
      await setCapacity(0.4, null);
      await fetchBoard(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the breakdown.',
      });
    }
  };

  const handleLineStopped = async (hoursStr: string) => {
    setStoppedSelect(hoursStr);
    try {
      await setCapacity(1.0, Number(hoursStr));
      await fetchBoard(false);
    } catch (err) {
      setStoppedSelect('');
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the line stop.',
      });
    }
  };

  const handleRestored = async () => {
    try {
      await setCapacity(0, null);
      await fetchBoard(false);
    } catch (err) {
      pushToast({
        message: err instanceof Error ? err.message : 'Failed to record the recovery.',
      });
    }
  };

  const handleTempChange = async (val: string) => {
    setYardTempInput(val);
    const num = Number(val);
    if (!Number.isNaN(num) && num >= 0 && num <= 55) {
      try {
        await setYardTemp(num);
        await fetchBoard(false);
      } catch (err) {
        pushToast({
          message: err instanceof Error ? err.message : 'Failed to update the yard temperature.',
        });
      }
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4">
          <div className="flex flex-col gap-3">
            <Skeleton className="h-36 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (error || !board) {
    return (
      <Card panel className="flex flex-col items-start gap-3">
        <div className="text-card-title text-accent">{error || 'Unable to load Receiving Board.'}</div>
        <Button variant="primary" onClick={() => void fetchBoard(true)}>
          {t('actions.retry')}
        </Button>
      </Card>
    );
  }

  // Gate operator role view (Section 7.4): hide everything except Gate log in single column of large cards
  if (role === 'gate_operator') {
    return (
      <div className="flex flex-col gap-4 max-w-2xl mx-auto">
        <h2 className="text-section-title text-ink m-0">Gate log</h2>
        <GateLogPanel
          gateLogs={board.gateLogs}
          loads={board.loads}
          onUpdated={() => void fetchBoard(false)}
          gateOperatorMode
        />
      </div>
    );
  }

  const loadsById = Object.fromEntries(board.loads.map((l) => [l.id, l]));
  const queuedDecisions = board.decisions.filter(
    (d) => d.status === 'pending' && loadsById[d.loadId]?.status !== 'at_farm'
  );
  const atFarmDecisions = board.decisions.filter(
    (d) => d.status === 'pending' && loadsById[d.loadId]?.status === 'at_farm'
  );
  const approvedDecisions = board.decisions.filter(
    (d) => d.status === 'approved' || d.status === 'changed'
  );

  const activeQueueLoads = board.loads
    .filter((l) => l.status === 'unloading' || l.status === 'queued')
    .sort((a, b) => a.arrivalOrder - b.arrivalOrder);

  const queueTons = activeQueueLoads.reduce((s, l) => s + l.tons, 0);
  const trucksWaiting = activeQueueLoads.filter((l) => l.status === 'queued').length;
  const avgWait =
    trucksWaiting > 0
      ? activeQueueLoads
          .filter((l) => l.status === 'queued')
          .reduce((s, l) => s + (board.loadWaitHours[l.id] ?? 0), 0) / trucksWaiting
      : 0;

  const selectedDecision =
    board.decisions.find((d) => d.loadId === selectedLoadId) ?? queuedDecisions[0] ?? null;
  const selectedLoad = selectedDecision ? loadsById[selectedDecision.loadId] : null;
  const baselineProcessCost = selectedDecision?.costs.PROCESS ?? 0;
  const recommendedCost = selectedDecision
    ? selectedDecision.costs[selectedDecision.action] ?? 0
    : 0;
  const selectedSavingVsQueue = Math.max(0, baselineProcessCost - recommendedCost);

  const isBreakdown = board.fractionDown > 0;

  return (
    <div className="flex flex-col gap-5">
      {/* Sticky Header Strip */}
      <div className="sticky top-16 z-20 bg-paper/95 backdrop-blur-sm py-2 border-b border-surface-2 flex flex-col gap-3">
        <Card className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4">
            <CapacityGauge
              effectiveCapacity={board.effectiveCapacity}
              nominalCapacity={board.settings.nominalTph}
            />

            <div className="flex flex-wrap items-center gap-2">
              {!isBreakdown ? (
                <Button variant="secondary" onClick={() => void handleBreakdown()}>
                  {t('actions.reportBreakdown')}
                </Button>
              ) : (
                <>
                  <Select
                    label="Line stopped for"
                    hideLabel
                    value={stoppedSelect}
                    onChange={(e) => void handleLineStopped(e.target.value)}
                    options={[
                      { value: '1', label: 'Line stopped for 1 h' },
                      { value: '2', label: 'Line stopped for 2 h' },
                      { value: '4', label: 'Line stopped for 4 h' },
                    ]}
                  />
                  <Button variant="primary" onClick={() => void handleRestored()}>
                    {t('actions.lineRestored')}
                  </Button>
                </>
              )}
            </div>
          </div>

          <div className="w-44">
            <Input
              label="Yard temperature (°C)"
              type="number"
              min={0}
              max={55}
              value={yardTempInput}
              onChange={(e) => void handleTempChange(e.target.value)}
            />
          </div>
        </Card>

        {/* Stat Row (4) */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Stat label="Queue tons" value={queueTons} suffix="t" />
          <Stat label="Trucks waiting" value={trucksWaiting} />
          <Stat
            label="Average wait (h)"
            value={board.lineStopped ? 12 : avgWait}
            decimals={1}
            suffix="h"
            subLine={board.lineStopped ? 'Line stopped (12 h cap)' : undefined}
            subLineAccent={board.lineStopped}
          />
          <Stat
            label="Estimated saving"
            value={board.estimatedSavingDzd}
            suffix="DZD"
            subLine={t('common.assumedValues')}
          />
        </div>
      </div>

      {/* Main Two-Column Receiving Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-5 items-start">
        {/* Left: Decisions waiting for you */}
        <div className="flex flex-col gap-4">
          <h2 className="text-section-title text-ink m-0">Decisions waiting for you</h2>

          {queuedDecisions.length === 0 ? (
            <EmptyState
              icon={CheckCircle2}
              title="All queued trucks have been decided."
              help="Check Not yet dispatched below or add a new load."
            />
          ) : (
            <div className="flex flex-col gap-3">
              <AnimatePresence initial={false}>
                {queuedDecisions.map((dec) => {
                  const load = loadsById[dec.loadId];
                  if (!load) return null;
                  const risk = board.loadRisks[load.id] ?? 0;
                  const waitH = board.loadWaitHours[load.id] ?? 0;
                  const phase = approvePhase[dec.id];
                  const isSelected = selectedLoadId === load.id;
                  const roomSuffix = dec.roomId ? ` (${dec.roomId})` : '';

                  return (
                    <motion.div
                      key={dec.id}
                      layout={!prefersReduced}
                      transition={{
                        layout: { type: 'spring', stiffness: 300, damping: 30 },
                        duration: prefersReduced ? 0.12 : 0.35,
                      }}
                      animate={
                        phase === 'collapsing' && !prefersReduced
                          ? { opacity: 0, x: 24, height: 0, marginBottom: 0 }
                          : { opacity: 1, x: 0, height: 'auto' }
                      }
                      style={{ overflow: 'hidden' }}
                    >
                      <Card
                        selected={isSelected}
                        tabIndex={0}
                        onClick={() => setSelectedLoadId(load.id)}
                        onKeyDown={(e) => {
                          if (e.target !== e.currentTarget) return;
                          if (e.key === 'a' || e.key === 'A') {
                            e.preventDefault();
                            void runApproveSequence(dec, load);
                          } else if (e.key === 'c' || e.key === 'C') {
                            e.preventDefault();
                            openChangeModal(dec, load);
                          }
                        }}
                        className={`cursor-pointer flex flex-col gap-2.5 transition-colors duration-300 ${
                          phase === 'checked' || phase === 'collapsing'
                            ? 'bg-ok/12'
                            : ''
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="text-card-title text-ink tabular-nums" dir="ltr">
                            {load.id} · {load.crop.charAt(0).toUpperCase() + load.crop.slice(1)} ·{' '}
                            {load.tons} t
                          </div>
                          <RiskBadge risk={risk} />
                        </div>

                        <div className="text-secondary tabular-nums" dir="ltr">
                          Harvested {load.hoursSinceHarvest} h ago ·{' '}
                          {board.lineStopped
                            ? 'Line stopped (12 h cap)'
                            : `wait if queued ${waitH.toFixed(1)} h`}
                        </div>

                        <RiskBar risk={risk} />

                        <div className="text-[14px] text-ink">
                          Recommended:{' '}
                          <motion.strong
                            key={`${dec.id}-${dec.action}`}
                            initial={prefersReduced ? false : { opacity: 0 }}
                            animate={{ opacity: 1 }}
                            transition={{ duration: prefersReduced ? 0 : 0.2 }}
                          >
                            {t(`decisions.${dec.action}`)}
                            {roomSuffix}
                          </motion.strong>
                          {' — '}
                          <span className="text-muted">{dec.reason}</span>
                        </div>

                        <div
                          className="flex flex-wrap items-center gap-2 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {phase === 'checked' || phase === 'collapsing' ? (
                            <Button
                              variant="primary"
                              className="!bg-ok !text-white pointer-events-none"
                            >
                              <Check className="w-4 h-4" aria-hidden="true" />
                              {t('actions.approved')}
                            </Button>
                          ) : (
                            <Button
                              variant="primary"
                              loading={phase === 'spinning'}
                              onClick={() => void runApproveSequence(dec, load)}
                            >
                              {t('actions.approve')}
                            </Button>
                          )}

                          <Button
                            variant="secondary"
                            onClick={() => openChangeModal(dec, load)}
                          >
                            {t('actions.change')}
                          </Button>
                          <span className="text-[12px] text-muted ms-auto hidden sm:inline">
                            Keys: A approve · C change
                          </span>
                        </div>
                      </Card>
                    </motion.div>
                  );
                })}
              </AnimatePresence>
            </div>
          )}

          {/* Not yet dispatched (at_farm) */}
          {atFarmDecisions.length > 0 ? (
            <div className="flex flex-col gap-2.5 pt-2">
              <h2 className="text-section-title text-ink m-0">Not yet dispatched</h2>
              {atFarmDecisions.map((dec) => {
                const load = loadsById[dec.loadId];
                if (!load) return null;
                const risk = board.loadRisks[load.id] ?? 0;

                return (
                  <Card
                    key={dec.id}
                    selected={selectedLoadId === load.id}
                    tabIndex={0}
                    onClick={() => setSelectedLoadId(load.id)}
                    className="cursor-pointer flex flex-col gap-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-card-title text-ink tabular-nums" dir="ltr">
                        {load.id} · {load.crop.charAt(0).toUpperCase() + load.crop.slice(1)} ·{' '}
                        {load.tons} t
                      </span>
                      <RiskBadge risk={risk} />
                    </div>
                    <div className="text-secondary">
                      At farm · expected in {load.expectedArrivalHours ?? 3} h · Recommended:{' '}
                      <strong className="text-ink">{t(`decisions.${dec.action}`)}</strong> —{' '}
                      {dec.reason}
                    </div>
                    <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                      <Button
                        variant="primary"
                        loading={approvePhase[dec.id] === 'spinning'}
                        onClick={() => void runApproveSequence(dec, load)}
                      >
                        {t('actions.approve')}
                      </Button>
                      <Button variant="secondary" onClick={() => openChangeModal(dec, load)}>
                        {t('actions.change')}
                      </Button>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : null}

          {/* Approved today collapsible list */}
          <Card panel>
            <button
              type="button"
              onClick={() => setApprovedOpen((v) => !v)}
              aria-expanded={approvedOpen}
              className="w-full flex items-center justify-between min-h-[44px] text-start font-semibold text-ink"
            >
              <span>Approved today ({approvedDecisions.length})</span>
              {approvedOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </button>

            {approvedOpen ? (
              approvedDecisions.length === 0 ? (
                <p className="text-secondary m-0 mt-2">No decisions approved yet today.</p>
              ) : (
                <ul className="list-none p-0 m-0 mt-2 flex flex-col gap-2">
                  {approvedDecisions.map((dec) => {
                    const passport = board.passports.find((p) => p.loadId === dec.loadId);
                    const isRecent = recentApprovedId === dec.id || recentApprovedId === dec.loadId;
                    return (
                      <li
                        key={dec.id}
                        className={`p-2.5 rounded-btn border border-surface-2 flex flex-wrap items-center justify-between gap-2 text-[14px] transition-colors duration-1000 ${
                          isRecent ? 'bg-ok/20' : 'bg-paper/60'
                        }`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold">{dec.loadId}</span>
                          <Badge variant="ok">{t(`decisions.${dec.action}`)}</Badge>
                          <span className="text-secondary">
                            by {dec.decidedBy ?? 'Manager'} at {dec.decidedAt ?? '—'}
                          </span>
                          {dec.note ? (
                            <span className="text-secondary italic">“{dec.note}”</span>
                          ) : null}
                        </div>
                        {passport ? (
                          <Link
                            to={`/passports/${passport.id}`}
                            className="text-[13px] font-semibold text-accent underline min-h-[36px] inline-flex items-center"
                          >
                            {passport.id}
                          </Link>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              )
            ) : null}
          </Card>
        </div>

        {/* Right Sticky Column: Options Panel + Queue List */}
        <div className="flex flex-col gap-4 lg:sticky lg:top-[250px]">
          <Card panel>
            <h2 className="text-section-title text-ink m-0 mb-2">
              {selectedLoad ? `Options · ${selectedLoad.id}` : 'Options'}
            </h2>
            {selectedDecision && selectedLoad ? (
              <div className="flex flex-col gap-3">
                <div className="overflow-x-auto">
                  <table className="w-full text-start text-[14px] border-collapse">
                    <thead>
                      <tr className="border-b border-surface-2 text-muted">
                        <th scope="col" className="py-1.5 text-start font-semibold">
                          Option
                        </th>
                        <th scope="col" className="py-1.5 text-end font-semibold">
                          Est. cost (DZD)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {ALL_ACTIONS.map(({ key, label }) => {
                        const cost = selectedDecision.costs[key];
                        const isBest = selectedDecision.action === key && cost !== null;
                        const infeasible = cost === null;
                        const reason = selectedDecision.infeasibleReasons?.[key];

                        return (
                          <tr
                            key={key}
                            className={`border-b border-surface-2 ${
                              infeasible ? 'opacity-55 text-muted' : 'text-ink'
                            }`}
                          >
                            <td className="py-2 pe-2">
                              <div className={isBest ? 'font-bold' : 'font-medium'}>
                                {label}
                                {key === 'COLD_ROOM' && selectedDecision.roomId
                                  ? ` (${selectedDecision.roomId})`
                                  : ''}
                              </div>
                              {infeasible && reason ? (
                                <div className="text-[12px] text-muted">{reason}</div>
                              ) : null}
                            </td>
                            <td
                              className={`py-2 text-end tabular-nums ${
                                isBest ? 'font-bold text-ink' : ''
                              }`}
                              dir="ltr"
                            >
                              {cost !== null ? cost.toLocaleString('en-US') : '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-between text-[14px] pt-1">
                  <span className="text-muted">Saving vs queue order</span>
                  <span className="font-bold text-ok tabular-nums" dir="ltr">
                    {selectedSavingVsQueue.toLocaleString('en-US')} DZD
                  </span>
                </div>
                <div className="text-[12px] text-muted">{t('common.allCostsAssumptions')}</div>
              </div>
            ) : (
              <p className="text-secondary m-0">Select a load card to inspect its four options.</p>
            )}
          </Card>

          {/* Compact Queue List */}
          <Card panel>
            <h2 className="text-section-title text-ink m-0 mb-2">Truck queue</h2>
            <ul className="list-none p-0 m-0 flex flex-col gap-2">
              {activeQueueLoads.map((load) => {
                const ahead = board.queueTonsAhead[load.id] ?? 0;
                const waitH = board.loadWaitHours[load.id] ?? 0;
                return (
                  <li
                    key={load.id}
                    className="flex items-center justify-between text-[13px] py-1.5 border-b border-surface-2 last:border-b-0"
                  >
                    <div>
                      <span className="font-semibold">{load.id}</span> · {load.tons} t{' '}
                      {load.status === 'unloading' ? (
                        <Badge variant="ok" className="ms-1 py-0 text-[11px]">
                          Unloading
                        </Badge>
                      ) : null}
                    </div>
                    <div className="text-muted tabular-nums" dir="ltr">
                      {ahead} t ahead ·{' '}
                      {load.status === 'unloading'
                        ? '0.0 h'
                        : board.lineStopped
                          ? 'Line stopped'
                          : `${waitH.toFixed(1)} h`}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      </div>

      {/* Bottom Collapsible Tools: Gate Log & WhatsApp Parser */}
      <Card panel>
        <button
          type="button"
          onClick={() => setGateOpen((v) => !v)}
          aria-expanded={gateOpen}
          className="w-full flex items-center justify-between min-h-[44px] text-start font-semibold text-ink text-section-title"
        >
          <span>Gate log</span>
          {gateOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </button>
        {gateOpen ? (
          <div className="mt-3">
            <GateLogPanel
              gateLogs={board.gateLogs}
              loads={board.loads}
              onUpdated={() => void fetchBoard(false)}
            />
          </div>
        ) : null}
      </Card>

      <Card panel>
        <button
          type="button"
          onClick={() => setWhatsappOpen((v) => !v)}
          aria-expanded={whatsappOpen}
          className="w-full flex items-center justify-between min-h-[44px] text-start font-semibold text-ink text-section-title"
        >
          <span>WhatsApp message to draft load</span>
          {whatsappOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
        </button>
        {whatsappOpen ? (
          <div className="mt-3">
            <WhatsAppParserPanel onLoadConfirmed={() => void fetchBoard(false)} />
          </div>
        ) : null}
      </Card>

      {/* Change Decision Modal */}
      <Modal
        open={Boolean(changeTarget)}
        onClose={() => setChangeTarget(null)}
        title={changeTarget ? `Change decision · ${changeTarget.load.id}` : 'Change decision'}
        isDirty={changeDirty}
      >
        {changeTarget ? (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-2">
              {ALL_ACTIONS.map(({ key, label }) => {
                const cost = changeTarget.decision.costs[key];
                const disabled = cost === null;
                const reason = changeTarget.decision.infeasibleReasons?.[key];

                return (
                  <label
                    key={key}
                    className={`p-3 rounded-btn border flex items-center justify-between gap-2 ${
                      disabled
                        ? 'opacity-45 cursor-not-allowed border-surface-2 bg-paper/30'
                        : changeAction === key
                          ? 'border-ink bg-paper/70 cursor-pointer'
                          : 'border-surface-2 bg-surface cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <input
                        type="radio"
                        name="change-decision-action"
                        disabled={disabled}
                        checked={changeAction === key}
                        onChange={() => {
                          setChangeAction(key);
                          setChangeDirty(true);
                        }}
                        className="mt-1"
                      />
                      <div>
                        <div className="font-semibold text-ink">{label}</div>
                        {disabled && reason ? (
                          <div className="text-[12px] text-muted">{reason}</div>
                        ) : null}
                      </div>
                    </div>
                    <span className="font-semibold tabular-nums text-[14px]" dir="ltr">
                      {cost !== null ? `${cost.toLocaleString('en-US')} DZD` : 'Infeasible'}
                    </span>
                  </label>
                );
              })}
            </div>

            {changeAction === 'COLD_ROOM' ? (
              <Select
                label="Select cold room"
                value={changeRoomId}
                placeholder="No room selected — pick one with enough free space"
                onChange={(e) => {
                  setChangeRoomId(e.target.value);
                  setChangeDirty(true);
                }}
                options={board.rooms.map((r) => ({
                  value: r.id,
                  label: `${r.name} (${r.freeTons} t free · ${r.tempC}°C)`,
                }))}
              />
            ) : null}

            <div className="flex flex-col gap-1">
              <label htmlFor="change-note-input" className="text-[13px] font-medium text-ink">
                Optional note (max 140 characters)
              </label>
              <input
                id="change-note-input"
                type="text"
                maxLength={140}
                value={changeNote}
                onChange={(e) => {
                  setChangeNote(e.target.value);
                  setChangeDirty(true);
                }}
                placeholder="Reason for overriding recommendation"
                className="min-h-[44px] px-3 rounded-btn bg-surface border border-surface-2 text-[15px]"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="secondary" onClick={() => setChangeTarget(null)}>
                {t('actions.cancel')}
              </Button>
              <Button
                variant="primary"
                loading={submittingChange}
                onClick={() => void handleConfirmChange()}
              >
                {t('actions.confirmChange')}
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

      {/* DIVERT Second Confirm Modal */}
      <Modal
        open={divertConfirmOpen || Boolean(divertPendingDirect)}
        onClose={() => {
          setDivertConfirmOpen(false);
          setDivertPendingDirect(null);
        }}
        title="Confirm batch diversion"
      >
        <div className="flex flex-col gap-3">
          <p className="text-body m-0 font-semibold text-ink">
            Divert{' '}
            {divertPendingDirect?.load.tons ?? changeTarget?.load.tons ?? 0} t? This needs sign-off.
          </p>
          <p className="text-secondary m-0">
            Diversion carries an assumed 50% salvage cost factor and generates a traceability passport.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="secondary"
              onClick={() => {
                setDivertConfirmOpen(false);
                setDivertPendingDirect(null);
              }}
            >
              {t('actions.cancel')}
            </Button>
            <Button
              variant="primary"
              loading={submittingChange}
              onClick={async () => {
                if (divertPendingDirect) {
                  const target = divertPendingDirect;
                  const ok = await executeApprove(target.decision);
                  if (ok) setDivertPendingDirect(null);
                } else {
                  await handleConfirmChange();
                }
              }}
            >
              Sign off &amp; Divert
            </Button>
          </div>
        </div>
      </Modal>

      {/* Small window previewing the dispatch message sent to the driver */}
      <AnimatePresence>
        {driverMessage ? (
          <DriverMessageWindow
            key={driverMessage.loadId + driverMessage.action}
            message={driverMessage}
            onClose={closeDriverMessage}
          />
        ) : null}
      </AnimatePresence>
    </div>
  );
};
